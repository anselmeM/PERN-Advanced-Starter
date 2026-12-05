const express = require('express');
const { z } = require('zod');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const draftSchema = z.object({
  customerId: z.uuid(),
  notes: z.string().trim().max(2000).optional().default(''),
  items: z.array(z.object({
    productId: z.uuid(),
    quantity: z.number().int().min(1).max(1000000)
  })).min(1).max(100)
    .refine(items => new Set(items.map(item => item.productId)).size === items.length, {
      message: 'Each product may appear only once.'
    })
});

router.use(requireAuth);

router.get('/', async (req, res) => {
  const status = z.enum(['draft', 'confirmed', 'fulfilled', 'cancelled']).optional()
    .safeParse(req.query.status);
  if (!status.success) {
    return res.status(422).json({ error: 'Invalid order status filter.' });
  }

  const orders = await db.any(
    `SELECT o.id, o.order_number, o.status, o.subtotal_cents, o.notes,
            o.confirmed_at, o.fulfilled_at, o.cancelled_at,
            o.created_at, o.updated_at,
            c.id AS customer_id, c.name AS customer_name,
            count(i.id)::integer AS item_count
     FROM sales_orders o
     JOIN customers c ON c.id = o.customer_id
     LEFT JOIN sales_order_items i ON i.order_id = o.id
     WHERE o.organization_id = $1
       AND ($2::text IS NULL OR o.status = $2)
     GROUP BY o.id, c.id
     ORDER BY o.created_at DESC`,
    [req.auth.organization_id, status.data || null]
  );

  return res.json(orders);
});

router.get('/:orderId', async (req, res) => {
  const orderId = z.uuid().safeParse(req.params.orderId);
  if (!orderId.success) {
    return res.status(422).json({ error: 'Invalid order ID.' });
  }

  const order = await db.oneOrNone(
    `SELECT o.*, c.name AS customer_name, c.email AS customer_email
     FROM sales_orders o
     JOIN customers c ON c.id = o.customer_id
     WHERE o.id = $1::uuid AND o.organization_id = $2`,
    [orderId.data, req.auth.organization_id]
  );

  if (!order) {
    return res.status(404).json({ error: 'Order not found.' });
  }

  const [items, events] = await Promise.all([
    db.any(
      `SELECT i.*, p.stock_quantity AS current_stock
       FROM sales_order_items i
       JOIN products p ON p.id = i.product_id
       WHERE i.order_id = $1
       ORDER BY i.product_name`,
      order.id
    ),
    db.any(
      `SELECT e.id, e.action, e.details, e.created_at, a.name AS account_name
       FROM sales_order_events e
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
    return res.status(422).json({ error: 'Invalid order details.', fields: parsed.error.flatten() });
  }

  const input = parsed.data;
  try {
    const order = await db.tx(async t => {
      const customer = await t.oneOrNone(
        'SELECT id FROM customers WHERE id = $1::uuid AND organization_id = $2',
        [input.customerId, req.auth.organization_id]
      );
      if (!customer) {
        const error = new Error('Customer not found.');
        error.status = 404;
        throw error;
      }

      const productIds = input.items.map(item => item.productId);
      const products = await t.any(
        `SELECT id, sku, name, unit_price_cents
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
          unitPriceCents: product.unit_price_cents,
          lineTotalCents: product.unit_price_cents * item.quantity
        };
      });
      const subtotal = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);

      const created = await t.one(
        `INSERT INTO sales_orders (
           organization_id, customer_id, notes, subtotal_cents, created_by
         ) VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [req.auth.organization_id, customer.id, input.notes, subtotal, req.auth.account_id]
      );

      for (const line of lines) {
        await t.none(
          `INSERT INTO sales_order_items (
             order_id, product_id, sku, product_name, quantity,
             unit_price_cents, line_total_cents
           ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            created.id,
            line.productId,
            line.sku,
            line.name,
            line.quantity,
            line.unitPriceCents,
            line.lineTotalCents
          ]
        );
      }

      await t.none(
        `INSERT INTO sales_order_events (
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
    if (error.status) {
      return res.status(error.status).json({ error: error.message });
    }
    throw error;
  }
});

router.post('/:orderId/confirm', requireRole('owner', 'manager'), async (req, res) => {
  const result = await transitionOrder(req, 'confirmed');
  return res.status(result.status).json(result.body);
});

router.post('/:orderId/fulfill', requireRole('owner', 'manager'), async (req, res) => {
  const result = await transitionOrder(req, 'fulfilled');
  return res.status(result.status).json(result.body);
});

router.post('/:orderId/cancel', requireRole('owner', 'manager'), async (req, res) => {
  const result = await transitionOrder(req, 'cancelled');
  return res.status(result.status).json(result.body);
});

async function transitionOrder(req, targetStatus) {
  const orderId = z.uuid().safeParse(req.params.orderId);
  if (!orderId.success) {
    return { status: 422, body: { error: 'Invalid order ID.' } };
  }

  try {
    const order = await db.tx(async t => {
      const current = await t.oneOrNone(
        `SELECT *
         FROM sales_orders
         WHERE id = $1::uuid AND organization_id = $2
         FOR UPDATE`,
        [orderId.data, req.auth.organization_id]
      );

      if (!current) {
        const error = new Error('Order not found.');
        error.status = 404;
        throw error;
      }

      const validTransition =
        (targetStatus === 'confirmed' && current.status === 'draft')
        || (targetStatus === 'fulfilled' && current.status === 'confirmed')
        || (targetStatus === 'cancelled' && ['draft', 'confirmed'].includes(current.status));

      if (!validTransition) {
        const error = new Error(`Cannot change an order from ${current.status} to ${targetStatus}.`);
        error.status = 409;
        throw error;
      }

      if (targetStatus === 'confirmed' || (targetStatus === 'cancelled' && current.status === 'confirmed')) {
        const productRows = await t.any(
          `SELECT p.id, p.stock_quantity, i.quantity
           FROM products p
           JOIN sales_order_items i ON i.product_id = p.id
           WHERE i.order_id = $1 AND p.organization_id = $2
           ORDER BY p.id
           FOR UPDATE OF p`,
          [current.id, req.auth.organization_id]
        );
        const restoring = targetStatus === 'cancelled';

        if (!restoring) {
          const unavailable = productRows.find(product => product.stock_quantity < product.quantity);
          if (unavailable) {
            const error = new Error('Order cannot be confirmed because stock is insufficient.');
            error.status = 409;
            throw error;
          }
        }

        for (const product of productRows) {
          const quantityChange = restoring ? product.quantity : -product.quantity;
          await t.none(
            `UPDATE products
             SET stock_quantity = stock_quantity + $1, updated_at = now()
             WHERE id = $2 AND organization_id = $3`,
            [quantityChange, product.id, req.auth.organization_id]
          );
          await t.none(
            `INSERT INTO inventory_movements (
               organization_id, product_id, account_id,
               quantity_change, reason, sales_order_id
             ) VALUES ($1, $2, $3, $4, $5, $6)`,
            [
              req.auth.organization_id,
              product.id,
              req.auth.account_id,
              quantityChange,
              restoring
                ? `Cancelled sales order SO-${current.order_number}`
                : `Confirmed sales order SO-${current.order_number}`,
              current.id
            ]
          );
        }
      }

      const timestampColumn = targetStatus === 'confirmed'
        ? 'confirmed_at'
        : targetStatus === 'fulfilled'
          ? 'fulfilled_at'
          : 'cancelled_at';
      const updated = await t.one(
        `UPDATE sales_orders
         SET status = $1, ${timestampColumn} = now(), updated_at = now()
         WHERE id = $2 AND organization_id = $3
         RETURNING *`,
        [targetStatus, current.id, req.auth.organization_id]
      );

      await t.none(
        `INSERT INTO sales_order_events (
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
    if (error.status) {
      return { status: error.status, body: { error: error.message } };
    }
    throw error;
  }
}

module.exports = router;
