const express = require('express');
const { z } = require('zod');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const productSchema = z.object({
  sku: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).optional().default(''),
  unitPriceCents: z.number().int().min(0).max(100000000),
  stockQuantity: z.number().int().min(0).max(100000000).optional().default(0),
  reorderLevel: z.number().int().min(0).max(100000000).optional().default(0)
});

const adjustmentSchema = z.object({
  quantityChange: z.number().int().min(-100000000).max(100000000).refine(value => value !== 0),
  reason: z.string().trim().min(2).max(200)
});

router.use(requireAuth);

router.get('/products', async (req, res) => {
  const products = await db.any(
    `SELECT id, sku, name, description, unit_price_cents, stock_quantity,
            reorder_level, archived_at, created_at, updated_at
     FROM products
     WHERE organization_id = $1 AND archived_at IS NULL
     ORDER BY name`,
    req.auth.organization_id
  );
  return res.json(products);
});

router.post('/products', requireRole('owner', 'manager'), async (req, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(422).json({ error: 'Invalid product details.', fields: parsed.error.flatten() });
  }

  const input = parsed.data;
  const product = await db.tx(async t => {
    let created;
    try {
      created = await t.one(
        `INSERT INTO products (
           organization_id, sku, name, description, unit_price_cents,
           stock_quantity, reorder_level
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [
          req.auth.organization_id,
          input.sku,
          input.name,
          input.description,
          input.unitPriceCents,
          input.stockQuantity,
          input.reorderLevel
        ]
      );
    } catch (error) {
      if (error.code === '23505') {
        const conflict = new Error('A product with that SKU already exists.');
        conflict.status = 409;
        throw conflict;
      }
      throw error;
    }

    if (input.stockQuantity > 0) {
      await t.none(
        `INSERT INTO inventory_movements (
           organization_id, product_id, account_id, quantity_change, reason
         ) VALUES ($1, $2, $3, $4, 'Initial stock')`,
        [req.auth.organization_id, created.id, req.auth.account_id, input.stockQuantity]
      );
    }

    return created;
  });

  return res.status(201).json(product);
});

router.post('/products/:productId/adjust', requireRole('owner', 'manager'), async (req, res) => {
  const productId = z.uuid().safeParse(req.params.productId);
  if (!productId.success) {
    return res.status(422).json({ error: 'Invalid product ID.' });
  }

  const parsed = adjustmentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(422).json({ error: 'Invalid stock adjustment.', fields: parsed.error.flatten() });
  }

  const result = await db.tx(async t => {
    const product = await t.oneOrNone(
      `SELECT id, stock_quantity
       FROM products
       WHERE id = $1::uuid AND organization_id = $2 AND archived_at IS NULL
       FOR UPDATE`,
      [productId.data, req.auth.organization_id]
    );

    if (!product) {
      return null;
    }

    const nextQuantity = product.stock_quantity + parsed.data.quantityChange;
    if (nextQuantity < 0) {
      const error = new Error('Stock cannot be reduced below zero.');
      error.status = 409;
      throw error;
    }

    await t.none(
      `INSERT INTO inventory_movements (
         organization_id, product_id, account_id, quantity_change, reason
       ) VALUES ($1, $2, $3, $4, $5)`,
      [
        req.auth.organization_id,
        product.id,
        req.auth.account_id,
        parsed.data.quantityChange,
        parsed.data.reason
      ]
    );

    return t.one(
      `UPDATE products
       SET stock_quantity = $1, updated_at = now()
       WHERE id = $2 AND organization_id = $3
       RETURNING *`,
      [nextQuantity, product.id, req.auth.organization_id]
    );
  });

  if (!result) {
    return res.status(404).json({ error: 'Product not found.' });
  }
  return res.json(result);
});

module.exports = router;
