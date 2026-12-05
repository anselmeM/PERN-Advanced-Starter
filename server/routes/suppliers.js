const express = require('express');
const { z } = require('zod');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
const supplierSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z.union([z.email().max(254), z.literal('')]).optional().default(''),
  phone: z.string().trim().max(80).optional().default(''),
  leadTimeDays: z.number().int().min(0).max(3650).optional().default(0),
  notes: z.string().trim().max(2000).optional().default('')
});

router.use(requireAuth);

router.get('/', async (req, res) => {
  const suppliers = await db.any(
    `SELECT id, name, email, phone, lead_time_days, notes, created_at, updated_at
     FROM suppliers
     WHERE organization_id = $1
     ORDER BY lower(name)`,
    req.auth.organization_id
  );
  return res.json(suppliers);
});

router.post('/', requireRole('owner', 'manager'), async (req, res) => {
  const parsed = supplierSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(422).json({ error: 'Invalid supplier details.', fields: parsed.error.flatten() });
  }

  const supplier = await db.one(
    `INSERT INTO suppliers (organization_id, name, email, phone, lead_time_days, notes)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [
      req.auth.organization_id,
      parsed.data.name,
      parsed.data.email,
      parsed.data.phone,
      parsed.data.leadTimeDays,
      parsed.data.notes
    ]
  );
  return res.status(201).json(supplier);
});

module.exports = router;
