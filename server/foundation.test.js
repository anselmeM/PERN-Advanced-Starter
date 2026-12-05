const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

process.env.NODE_ENV = 'test';
const app = require('./index');
const db = require('./db');

test('tenant can register, manage inventory, and register a photographed asset', async t => {
  const email = `foundation-${Date.now()}@example.com`;
  const agent = request.agent(app);
  const cleanup = [];

  t.after(async () => {
    for (const ids of cleanup) {
      await db.none('DELETE FROM purchase_orders WHERE organization_id = $1', ids.organizationId);
      await db.none('DELETE FROM sales_orders WHERE organization_id = $1', ids.organizationId);
      await db.none('DELETE FROM organizations WHERE id = $1', ids.organizationId);
      await db.none('DELETE FROM accounts WHERE id = $1', ids.accountId);
    }
    await db.$pool.end();
  });

  const registration = await agent.post('/api/auth/register').send({
    name: 'Foundation Test',
    email,
    password: 'correct-horse-battery-staple',
    organizationName: 'Foundation Test Workspace'
  });

  assert.equal(registration.status, 201);
  assert.match(registration.headers['set-cookie'][0], /HttpOnly/);
  cleanup.push({
    accountId: registration.body.account.id,
    organizationId: registration.body.organization.id
  });

  const created = await agent.post('/api/inventory/products').send({
    sku: `SKU-${Date.now()}`,
    name: 'Starter Product',
    description: 'Integration test product',
    unitPriceCents: 1250,
    stockQuantity: 4,
    reorderLevel: 2
  });

  assert.equal(created.status, 201);
  assert.equal(created.body.stock_quantity, 4);

  const adjusted = await agent
    .post(`/api/inventory/products/${created.body.id}/adjust`)
    .send({ quantityChange: -3, reason: 'Test fulfillment' });

  assert.equal(adjusted.status, 200);
  assert.equal(adjusted.body.stock_quantity, 1);

  const customer = await agent.post('/api/customers').send({
    name: 'Operations Test Customer',
    email: `customer-${Date.now()}@example.com`
  });
  assert.equal(customer.status, 201);

  const draft = await agent.post('/api/orders').send({
    customerId: customer.body.id,
    notes: 'Integration workflow',
    items: [{ productId: created.body.id, quantity: 2 }]
  });
  assert.equal(draft.status, 201);
  assert.equal(draft.body.status, 'draft');
  assert.equal(Number(draft.body.subtotal_cents), 2500);

  const oversell = await agent.post(`/api/orders/${draft.body.id}/confirm`);
  assert.equal(oversell.status, 409);

  const restocked = await agent
    .post(`/api/inventory/products/${created.body.id}/adjust`)
    .send({ quantityChange: 2, reason: 'Incoming stock for test' });
  assert.equal(restocked.body.stock_quantity, 3);

  const confirmed = await agent.post(`/api/orders/${draft.body.id}/confirm`);
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.body.status, 'confirmed');

  const fulfilled = await agent.post(`/api/orders/${draft.body.id}/fulfill`);
  assert.equal(fulfilled.status, 200);
  assert.equal(fulfilled.body.status, 'fulfilled');

  const cancellationDraft = await agent.post('/api/orders').send({
    customerId: customer.body.id,
    items: [{ productId: created.body.id, quantity: 1 }]
  });
  await agent.post(`/api/orders/${cancellationDraft.body.id}/confirm`);
  const cancelled = await agent.post(`/api/orders/${cancellationDraft.body.id}/cancel`);
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.status, 'cancelled');

  const details = await agent.get(`/api/orders/${cancellationDraft.body.id}`);
  assert.equal(details.status, 200);
  assert.deepEqual(details.body.events.map(event => event.action), ['cancelled', 'confirmed', 'created']);

  const supplier = await agent.post('/api/suppliers').send({
    name: 'Network Parts Supplier',
    email: `supplier-${Date.now()}@example.com`,
    leadTimeDays: 5
  });
  assert.equal(supplier.status, 201);

  const purchaseOrder = await agent.post('/api/purchase-orders').send({
    supplierId: supplier.body.id,
    notes: 'Restock starter product',
    items: [{
      productId: created.body.id,
      quantity: 5,
      unitCostCents: 1000
    }]
  });
  assert.equal(purchaseOrder.status, 201);
  assert.equal(purchaseOrder.body.status, 'draft');

  const receiveEarly = await agent.post(`/api/purchase-orders/${purchaseOrder.body.id}/receive`);
  assert.equal(receiveEarly.status, 409);

  const ordered = await agent.post(`/api/purchase-orders/${purchaseOrder.body.id}/order`);
  assert.equal(ordered.status, 200);
  assert.equal(ordered.body.status, 'ordered');

  const received = await agent.post(`/api/purchase-orders/${purchaseOrder.body.id}/receive`);
  assert.equal(received.status, 200);
  assert.equal(received.body.status, 'received');

  const receivedAgain = await agent.post(`/api/purchase-orders/${purchaseOrder.body.id}/receive`);
  assert.equal(receivedAgain.status, 409);

  const productAfterReceipt = await agent.get('/api/inventory/products');
  const stockedProduct = productAfterReceipt.body.find(product => product.id === created.body.id);
  assert.equal(stockedProduct.stock_quantity, 6);

  const denied = await request(app).get('/api/inventory/products');
  assert.equal(denied.status, 401);

  const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z8Z0AAAAASUVORK5CYII=';
  const registeredAsset = await agent.post('/api/assets').send({
    name: 'Nokia Beacon 3.1',
    manufacturer: 'Nokia',
    model: 'Beacon 3.1',
    serialNumber: `NOK-${Date.now()}`,
    macAddress: 'AA:BB:CC:DD:EE:FF',
    barcode: 'WIFI:T:WPA;S:Office;P:supersecret;;',
    assetType: 'network',
    location: 'Main office',
    assignee: 'Network team',
    status: 'deployed',
    notes: 'QR code reviewed from label photo.',
    photo: tinyPng
  });

  assert.equal(registeredAsset.status, 201);
  assert.equal(registeredAsset.body.has_photo, true);
  assert.match(registeredAsset.body.barcode, /\[redacted\]/);

  const photo = await agent.get(`/api/assets/${registeredAsset.body.id}/photo`);
  assert.equal(photo.status, 200);
  assert.match(photo.headers['content-type'], /^image\/png/);

  const invalidPhoto = await agent.post('/api/assets').send({
    name: 'Invalid Photo Asset',
    assetType: 'equipment',
    photo: 'data:image/png;base64,bm90LWFuLWltYWdl'
  });
  assert.equal(invalidPhoto.status, 422);

  const otherEmail = `foundation-other-${Date.now()}@example.com`;
  const otherAgent = request.agent(app);
  const other = await otherAgent.post('/api/auth/register').send({
    name: 'Other Tenant',
    email: otherEmail,
    password: 'correct-horse-battery-staple',
    organizationName: 'Other Tenant Workspace'
  });
  cleanup.push({
    accountId: other.body.account.id,
    organizationId: other.body.organization.id
  });

  const isolatedPhoto = await otherAgent.get(`/api/assets/${registeredAsset.body.id}/photo`);
  assert.equal(isolatedPhoto.status, 404);
});
