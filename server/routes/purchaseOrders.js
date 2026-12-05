const express = require('express');
const { z } = require('zod');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
const draftSchema = z.object({
  supplierId: z.uuid(),
  notes: z.string().trim().max(2000).optional().default(''),
  items: z.array(z.object({
    productId: z.uuid(),
    quantity: z.number().int().min(1).max(1000000),
    unitCostCents: z.number().int().min(0).max(100000000)
  })).min(1).max(100)
    .refine(items => new Set(items.map(item => item.productId)).size === items.length, {
      message: 'Each product may appear only once.'
    })
});

router.use(requireAuth);

router.get('/', async (req, res) => {
  const status = z.enum(['draft', 'ordered', 'received', 'cancelled']).optional()
    .safeParse(req.query.status);
  if (!status.success) {
    return res.status(422).json({ error: 'Invalid purchase order status filter.' });
  }

  const orders = await db.any(
    `SELECT o.id, o.order_number, o.status, o.subtotal_cents, o.notes,
            o.ordered_at, o.received_at, o.cancelled_at, o.created_at, o.updated_at,
            s.id AS supplier_id, s.name AS supplier_name,
            count(i.id)::integer AS item_count
     FROM purchase_orders o
     JOIN suppliers s ON s.id = o.supplier_id
     LEFT JOIN purchase_order_items i ON i.order_id = o.id
     WHERE o.organization_id = $1
       AND ($2::text IS NULL OR o.status = $2)
     GROUP BY o.id, s.id
     ORDER BY o.created_at DESC`,
    [req.auth.organization_id, status.data || null]
  );
  return res.json(orders);
});

router.get('/:orderId', async (req, res) => {
  const orderId = z.uuid().safeParse(req.params.orderId);
  if (!orderId.success) {
    return res.status(422).json({ error: 'Invalid purchase order ID.' });
  }

  const order = await db.oneOrNone(
    `SELECT o.*, s.name AS supplier_name, s.email AS supplier_email
     FROM purchase_orders o
     JOIN suppliers s ON s.id = o.supplier_id
     WHERE o.id = $1::uuid AND o.organization_id = $2`,
    [orderId.data, req.auth.organization_id]
  );
  if (!order) {
    return res.status(404).json({ error: 'Purchase order not found.' });
  }

  const [items, events] = await Promise.all([
    db.any(
      `SELECT i.*, p.stock_quantity AS current_stock
       FROM purchase_order_items i
       JOIN products p ON p.id = i.product_id
       WHERE i.order_id = $1
       ORDER BY i.product_name`,
      order.id
    ),
    db.any(
      `SELECT e.id, e.action, e.details, e.created_at, a.name AS account_name
       FROM purchase_order_events e
       JOIN accounts a ON a.id = e.account_id
       WHERE e.order_id = $1
       ORDER BY e.created_at DESC`,
      order.id
    )
  ]);
  return res.json({ order, items, events });
});

router.post('/', requireRole('owner', 'manager'), async (req, res) => {
  const parsed = draftSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(422).json({ error: 'Invalid purchase order details.', fields: parsed.error.flatten() });
  }

  const input = parsed.data;
  try {
    const order = await db.tx(async t => {
      const supplier = await t.oneOrNone(
        'SELECT id FROM suppliers WHERE id = $1::uuid AND organization_id = $2',
        [input.supplierId, req.auth.organization_id]
      );
      if (!supplier) {
        const error = new Error('Supplier not found.');
        error.status = 404;
        throw error;
      }

      const productIds = input.items.map(item => item.productId);
      const products = await t.any(
        `SELECT id, sku, name
         FROM products
         WHERE organization_id = $1 AND archived_at IS NULL
           AND id IN ($2:csv)`,
        [req.auth.organization_id, productIds]
      );
      if (products.length !== input.items.length) {
        const error = new Error('One or more products are unavailable.');
        error.status = 422;
        throw error;
      }

      const byId = new Map(products.map(product => [product.id, product]));
      const lines = input.items.map(item => {
        const product = byId.get(item.productId);
        return {
          ...item,
          sku: product.sku,
          name: product.name,
          lineTotalCents: item.unitCostCents * item.quantity
        };
      });
      const subtotal = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
      const created = await t.one(
        `INSERT INTO purchase_orders (
           organization_id, supplier_id, notes, subtotal_cents, created_by
         ) VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [req.auth.organization_id, supplier.id, input.notes, subtotal, req.auth.account_id]
      );

      for (const line of lines) {
        await t.none(
          `INSERT INTO purchase_order_items (
             order_id, product_id, sku, product_name, quantity,
             unit_cost_cents, line_total_cents
           ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            created.id,
            line.productId,
            line.sku,
            line.name,
            line.quantity,
            line.unitCostCents,
            line.lineTotalCents
          ]
        );
      }

      await t.none(
        `INSERT INTO purchase_order_events (
           organization_id, order_id, account_id, action, details
         ) VALUES ($1, $2, $3, 'created', $4::jsonb)`,
        [
          req.auth.organization_id,
          created.id,
          req.auth.account_id,
          JSON.stringify({ subtotal_cents: subtotal, item_count: lines.length })
        ]
      );
      return created;
    });
    return res.status(201).json(order);
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    throw error;
  }
});

router.post('/:orderId/order', requireRole('owner', 'manager'), async (req, res) => {
  const result = await transitionOrder(req, 'ordered');
  return res.status(result.status).json(result.body);
});

router.post('/:orderId/receive', requireRole('owner', 'manager'), async (req, res) => {
  const result = await transitionOrder(req, 'received');
  return res.status(result.status).json(result.body);
});

router.post('/:orderId/cancel', requireRole('owner', 'manager'), async (req, res) => {
  const result = await transitionOrder(req, 'cancelled');
  return res.status(result.status).json(result.body);
});

async function transitionOrder(req, targetStatus) {
  const orderId = z.uuid().safeParse(req.params.orderId);
  if (!orderId.success) return { status: 422, body: { error: 'Invalid purchase order ID.' } };

  try {
    const order = await db.tx(async t => {
      const current = await t.oneOrNone(
        `SELECT *
         FROM purchase_orders
         WHERE id = $1::uuid AND organization_id = $2
         FOR UPDATE`,
        [orderId.data, req.auth.organization_id]
      );
      if (!current) {
        const error = new Error('Purchase order not found.');
        error.status = 404;
        throw error;
      }

      const valid =
        (targetStatus === 'ordered' && current.status === 'draft')
        || (targetStatus === 'received' && current.status === 'ordered')
        || (targetStatus === 'cancelled' && ['draft', 'ordered'].includes(current.status));
      if (!valid) {
        const error = new Error(`Cannot change a purchase order from ${current.status} to ${targetStatus}.`);
        error.status = 409;
        throw error;
      }

      if (targetStatus === 'received') {
        const productRows = await t.any(
          `SELECT p.id, i.quantity
           FROM products p
           JOIN purchase_order_items i ON i.product_id = p.id
           WHERE i.order_id = $1 AND p.organization_id = $2
           ORDER BY p.id
           FOR UPDATE OF p`,
          [current.id, req.auth.organization_id]
        );
        for (const product of productRows) {
          await t.none(
            `UPDATE products
             SET stock_quantity = stock_quantity + $1, updated_at = now()
             WHERE id = $2 AND organization_id = $3`,
            [product.quantity, product.id, req.auth.organization_id]
          );
          await t.none(
            `INSERT INTO inventory_movements (
               organization_id, product_id, account_id,
               quantity_change, reason, purchase_order_id
             ) VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              req.auth.organization_id,
              product.id,
              req.auth.account_id,
              product.quantity,
              `Received purchase order PO-${current.order_number}`,
              current.id
            ]
          );
        }
      }

      const timestampColumn = targetStatus === 'ordered'
        ? 'ordered_at'
        : targetStatus === 'received'
          ? 'received_at'
          : 'cancelled_at';
      const updated = await t.one(
        `UPDATE purchase_orders
         SET status = $1, ${timestampColumn} = now(), updated_at = now()
         WHERE id = $2 AND organization_id = $3
         RETURNING *`,
        [targetStatus, current.id, req.auth.organization_id]
      );
      await t.none(
        `INSERT INTO purchase_order_events (
           organization_id, order_id, account_id, action, details
         ) VALUES ($1, $2, $3, $4, $5::jsonb)`,
        [
          req.auth.organization_id,
          current.id,
          req.auth.account_id,
          targetStatus,
          JSON.stringify({ previous_status: current.status })
        ]
      );
      return updated;
    });
    return { status: 200, body: order };
  } catch (error) {
    if (error.status) return { status: error.status, body: { error: error.message } };
    throw error;
  }
}

module.exports = router;
