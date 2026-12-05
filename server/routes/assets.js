const express = require('express');
const { z } = require('zod');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { parsePhoto, redactSensitiveText } = require('../lib/assetPhoto');

const router = express.Router();

const optionalText = max => z.string().trim().max(max).optional().default('');
const assetSchema = z.object({
  name: z.string().trim().min(1).max(160),
  manufacturer: optionalText(120),
  model: optionalText(120),
  serialNumber: optionalText(160),
  macAddress: optionalText(32).refine(
    value => !value || /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(value),
    'Invalid MAC address.'
  ),
  barcode: optionalText(512),
  assetType: optionalText(80).refine(value => Boolean(value)),
  location: optionalText(160),
  assignee: optionalText(160),
  status: z.enum(['available', 'deployed', 'in_repair', 'retired']).default('available'),
  notes: z.string().trim().max(4000).optional().default(''),
  photo: z.string().max(7000000).optional()
});

router.use(requireAuth);

router.get('/', async (req, res) => {
  const parsedStatus = z.enum(['available', 'deployed', 'in_repair', 'retired']).optional()
    .safeParse(req.query.status);
  if (!parsedStatus.success) {
    return res.status(422).json({ error: 'Invalid asset status filter.' });
  }

  const search = typeof req.query.search === 'string'
    ? req.query.search.trim().slice(0, 160)
    : '';

  const assets = await db.any(
    `SELECT id, name, manufacturer, model, serial_number, mac_address, barcode,
            asset_type, location, assignee, status, notes,
            photo_size IS NOT NULL AS has_photo, created_at, updated_at
     FROM assets
     WHERE organization_id = $1
       AND ($2::text IS NULL OR status = $2)
       AND (
         $3 = ''
         OR name ILIKE '%' || $3 || '%'
         OR manufacturer ILIKE '%' || $3 || '%'
         OR model ILIKE '%' || $3 || '%'
         OR serial_number ILIKE '%' || $3 || '%'
         OR barcode ILIKE '%' || $3 || '%'
         OR location ILIKE '%' || $3 || '%'
       )
     ORDER BY updated_at DESC, name`,
    [req.auth.organization_id, parsedStatus.data || null, search]
  );

  return res.json(assets);
});

router.post('/', requireRole('owner', 'manager'), async (req, res) => {
  const parsed = assetSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(422).json({ error: 'Invalid asset details.', fields: parsed.error.flatten() });
  }

  const input = parsed.data;
  const photo = parsePhoto(input.photo);

  try {
    const asset = await db.tx(async t => {
      const created = await t.one(
        `INSERT INTO assets (
           organization_id, name, manufacturer, model, serial_number,
           mac_address, barcode, asset_type, location, assignee, status,
           notes, photo_data, photo_mime, photo_size, created_by
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
           $12, $13, $14, $15, $16
         )
         RETURNING id, name, manufacturer, model, serial_number, mac_address,
                   barcode, asset_type, location, assignee, status, notes,
                   photo_size IS NOT NULL AS has_photo, created_at, updated_at`,
        [
          req.auth.organization_id,
          input.name,
          input.manufacturer,
          input.model,
          input.serialNumber,
          input.macAddress,
          redactSensitiveText(input.barcode),
          input.assetType,
          input.location,
          input.assignee,
          input.status,
          redactSensitiveText(input.notes),
          photo?.data || null,
          photo?.mime || null,
          photo?.size || null,
          req.auth.account_id
        ]
      );

      await t.none(
        `INSERT INTO asset_events (organization_id, asset_id, account_id, action, details)
         VALUES ($1, $2, $3, 'created', $4::jsonb)`,
        [
          req.auth.organization_id,
          created.id,
          req.auth.account_id,
          JSON.stringify({
            status: created.status,
            photo: Boolean(photo)
          })
        ]
      );

      return created;
    });

    return res.status(201).json(asset);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'An asset with that serial number already exists.' });
    }
    throw error;
  }
});

router.get('/:assetId/photo', async (req, res) => {
  const assetId = z.uuid().safeParse(req.params.assetId);
  if (!assetId.success) {
    return res.status(422).json({ error: 'Invalid asset ID.' });
  }

  const asset = await db.oneOrNone(
    `SELECT photo_data, photo_mime, photo_size
     FROM assets
     WHERE id = $1::uuid AND organization_id = $2 AND photo_data IS NOT NULL`,
    [assetId.data, req.auth.organization_id]
  );

  if (!asset) {
    return res.status(404).json({ error: 'Asset photo not found.' });
  }

  res.set({
    'Cache-Control': 'private, no-store',
    'Content-Type': asset.photo_mime,
    'Content-Length': asset.photo_size
  });
  return res.send(asset.photo_data);
});

module.exports = router;
