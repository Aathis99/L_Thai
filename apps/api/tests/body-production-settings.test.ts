import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tileFixture, productInput } from './tile-test-helpers.js';

test('body-level production settings require no clay selection and auto-create pressing_types per clay when creating orders', async (t) => {
  const f = await tileFixture(t);
  const state0 = await f.state();
  const red = state0.clay_types.find((c: any) => c.code === 'RED');
  const white = state0.clay_types.find((c: any) => c.code === 'WHITE');
  const colored = state0.clay_types.find((c: any) => c.code === 'COLORED');
  assert.ok(red && white && colored);

  const clayColor = (await f.call('/catalog/clay-colors', 'POST', { code: 'C01', name: 'คราม' })).body.id;
  const glazeColor = (await f.call('/color-chart', 'POST', { name: 'เขียวหยก' })).body.id;

  const productId = (await f.call('/catalog/products', 'POST', {
    ...productInput,
    product_code: 'LT-422',
    name: 'สี่เหลี่ยมจัตุรัส 2*2',
    size_1: 2,
    size_2: 2,
  })).body.id;

  // Save body-level production settings ONCE without clay_type_id
  const saveRes = await f.call(`/catalog/products/${productId}/production-settings`, 'POST', {
    expected_body_id: null,
    body_id: null,
    new_body_name: 'LT-422 · 2x2',
    production: {
      pieces_per_rack: 50,
      rest_days: 0,
      pieces_per_sqm: 100,
      destination: 'color',
    },
  });
  assert.equal(saveRes.status, 201);

  const state1 = await f.state();
  const product1 = state1.products.find((p: any) => p.id === productId);
  const body1 = state1.bodies.find((b: any) => b.id === product1.body_id);
  assert.ok(body1);
  assert.equal(body1.pieces_per_rack, 50);
  assert.equal(body1.rest_days, 0);
  assert.equal(body1.pieces_per_sqm, 100);
  assert.equal(body1.destination, 'color');
  assert.equal(state1.profiles.length, 0, 'saving body settings should not pre-create empty clay rows');

  // Create order with RED clay without pre-creating pressing_types
  const orderRed = await f.call('/pressing/orders', 'POST', {
    product_id: productId,
    clay_type_id: red.id,
    clay_color_id: null,
    purpose: 'customer',
    customer_reference: 'OD-RED-1',
    customer_pieces: 100,
    allowance_percent: 10,
    color_id: glazeColor,
  });
  assert.equal(orderRed.status, 201);

  // Create order with WHITE clay — separate pressing_type is auto-created for stock separation
  const orderWhite = await f.call('/pressing/orders', 'POST', {
    product_id: productId,
    clay_type_id: white.id,
    clay_color_id: null,
    purpose: 'customer',
    customer_reference: 'OD-WHITE-1',
    customer_pieces: 200,
    allowance_percent: 10,
    color_id: glazeColor,
  });
  assert.equal(orderWhite.status, 201);

  // Create order with COLORED clay + clay_color_id
  const orderColored = await f.call('/pressing/orders', 'POST', {
    product_id: productId,
    clay_type_id: colored.id,
    clay_color_id: clayColor,
    purpose: 'customer',
    customer_reference: 'OD-COLOR-1',
    customer_pieces: 150,
    allowance_percent: 10,
    color_id: glazeColor,
  });
  assert.equal(orderColored.status, 201);

  const state2 = await f.state();
  assert.equal(state2.profiles.length, 3, 'three distinct clay profiles auto-created');
  const typeIds = new Set(state2.profiles.map((p: any) => p.id));
  assert.equal(typeIds.size, 3);

  // Repeating RED clay reuses existing pressing_type rather than duplicating
  const orderRed2 = await f.call('/pressing/orders', 'POST', {
    product_id: productId,
    clay_type_id: red.id,
    clay_color_id: null,
    purpose: 'customer',
    customer_reference: 'OD-RED-2',
    customer_pieces: 50,
    allowance_percent: 10,
    color_id: glazeColor,
  });
  assert.equal(orderRed2.status, 201);
  assert.equal((await f.state()).profiles.length, 3);

  // Editing body-level settings updates future orders and syncs profiles without mutating old order snapshots
  const updateRes = await f.call(`/catalog/products/${productId}/production-settings`, 'POST', {
    expected_body_id: body1.id,
    body_id: body1.id,
    production: {
      pieces_per_rack: 60,
      rest_days: 2,
      pieces_per_sqm: 120,
      destination: 'kiln',
    },
  });
  assert.equal(updateRes.status, 201);

  const oldOrderRow = (await f.pool.query(
    'SELECT production_pieces_per_rack, production_rest_days, pieces_per_sqm, production_destination FROM pressing_orders WHERE id=$1',
    [orderRed.body.id],
  )).rows[0];
  assert.equal(oldOrderRow.production_pieces_per_rack, 50);
  assert.equal(oldOrderRow.production_rest_days, 0);
  assert.equal(oldOrderRow.pieces_per_sqm, 100);
  assert.equal(oldOrderRow.production_destination, 'color');

  // New order gets updated standard rates and kiln destination (no glaze color needed)
  const orderNewKiln = await f.call('/pressing/orders', 'POST', {
    product_id: productId,
    clay_type_id: red.id,
    clay_color_id: null,
    purpose: 'customer',
    customer_reference: 'OD-RED-KILN',
    customer_pieces: 80,
    allowance_percent: 10,
    color_id: null,
  });
  assert.equal(orderNewKiln.status, 201);
  const newOrderRow = (await f.pool.query(
    'SELECT production_pieces_per_rack, production_rest_days, pieces_per_sqm, production_destination FROM pressing_orders WHERE id=$1',
    [orderNewKiln.body.id],
  )).rows[0];
  assert.equal(newOrderRow.production_pieces_per_rack, 60);
  assert.equal(newOrderRow.production_rest_days, 2);
  assert.equal(newOrderRow.pieces_per_sqm, 120);
  assert.equal(newOrderRow.production_destination, 'kiln');
});
