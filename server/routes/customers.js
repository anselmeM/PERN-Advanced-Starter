const express = require('express');
const { z } = require('zod');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const customerSchema = z.object({
  name: z.string().trim().min(2).max(160),
  email: z.union([z.email().max(254), z.literal('')]).optional().default(''),
  phone: z.string().trim().max(80).optional().default(''),
  notes: z.string().trim().max(2000).optional().default('')
});

router.use(requireAuth);

router.get('/', async (req, res) => {
  const customers = await db.any(
    `SELECT id, name, email, phone, notes, created_at, updated_at
     FROM customers
     WHERE organization_id = $1
     ORDER BY lower(name)`,
    req.auth.organization_id
  );
  return res.json(customers);
});

router.post('/', requireRole('owner', 'manager'), async (req, res) => {
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(422).json({ error: 'Invalid customer details.', fields: parsed.error.flatten() });
  }

  const customer = await db.one(
    `INSERT INTO customers (organization_id, name, email, phone, notes)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, name, email, phone, notes, created_at, updated_at`,
    [
      req.auth.organization_id,
      parsed.data.name,
      parsed.data.email,
      parsed.data.phone,
      parsed.data.notes
    ]
  );

  return res.status(201).json(customer);
});

module.exports = router;
