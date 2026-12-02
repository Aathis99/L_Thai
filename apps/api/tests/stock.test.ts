import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';
import { createApplication } from '../src/app.js';
import { migrate } from '../src/database.js';
import { stockPermissions } from '../src/stock/schema.js';
import {
  dbNumericToMillis,
  millisToNumber,
  millisToNumericString,
  parseMillis,
} from '../src/stock/numbers.js';

dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });
const databaseUrl = process.env.DATABASE_URL;
assert.ok(databaseUrl, 'DATABASE_URL is required for stock API tests');

async function fixture(t: TestContext) {
  const schema = `stock_test_${randomUUID().replaceAll('-', '')}`;
  const control = new pg.Pool({ connectionString: databaseUrl });
  const dbCheck = await control.query('SELECT current_database() AS db');
  assert.notEqual(dbCheck.rows[0]?.db, 'lthai', 'Refusing to run stock tests directly against production lthai database');
  await control.query(`CREATE SCHEMA ${schema}`);
  const pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
  const { server } = createApplication(pool);
  t.after(async () => {
    if (server.listening) await new Promise<void>(resolve => server.close(() => resolve()));
    await pool.end();
    await control.query(`DROP SCHEMA ${schema} CASCADE`);
    await control.end();
  });
  await migrate(pool);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}/api`;
  const password = 'test-password-long-enough';

  async function call(path: string, method = 'GET', data?: unknown, cookie = '') {
    const response = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', cookie },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    const text = await response.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    return {
      status: response.status,
      body,
      headers: response.headers,
      cookie: response.headers.get('set-cookie')?.split(';')[0] || '',
    };
  }

  assert.equal((await call('/setup', 'POST', { username: 'admin', name: 'ผู้ดูแล', password })).status, 201);
  async function login(username: string) {
    const response = await call('/login', 'POST', { username, password });
    assert.equal(response.status, 200);
    assert.ok(response.cookie);
    return response.cookie;
  }
  const admin = await login('admin');
  async function user(username: string, permissions: string[]) {
    const role = await call('/roles', 'POST', { name: `role-${username}`, permissions }, admin);
    assert.equal(role.status, 201);
    const created = await call('/users', 'POST', { username, name: username, role_id: role.body.id, password }, admin);
    assert.equal(created.status, 201);
    return login(username);
  }
  return { pool, base, call, login, admin, user, password };
}

test('milli-unit arithmetic prevents float drift and rejects >3 decimal places or invalid numbers', () => {
  const a = parseMillis(0.1, 'จำนวน');
  const b = parseMillis(0.2, 'จำนวน');
  assert.equal(millisToNumber(a + b), 0.3);
  assert.equal(millisToNumericString(a + b), '0.300');

  const whole = parseMillis(1, 'จำนวน');
  const third = parseMillis(0.333, 'จำนวน');
  assert.equal(millisToNumber(whole - third), 0.667);
  assert.equal(dbNumericToMillis('12.500'), 12500);
  assert.equal(dbNumericToMillis('0.000'), 0);

  assert.equal(parseMillis(0, 'จำนวน', { allowZero: true }), 0);
  assert.throws(() => parseMillis(0, 'จำนวน'));
  assert.throws(() => parseMillis(-0.5, 'จำนวน'));
  assert.throws(() => parseMillis(1.2345, 'จำนวน'));
  assert.throws(() => parseMillis('1.2345', 'จำนวน'));
  assert.throws(() => parseMillis(Number.NaN, 'จำนวน'));
  assert.throws(() => parseMillis(Number.POSITIVE_INFINITY, 'จำนวน'));
});

test('stock schema migrates 5 tables, seeds 4 default categories once, and grants admin stock permissions', async t => {
  const { pool, call, admin } = await fixture(t);
  const tables = (await pool.query(`
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = current_schema()
      AND table_name IN ('stock_categories','stock_items','stock_item_images','stock_movements','finished_stock_movements')
    ORDER BY table_name
  `)).rows.map(r => r.table_name);
  assert.deepEqual(tables, [
    'finished_stock_movements',
    'stock_categories',
    'stock_item_images',
    'stock_items',
    'stock_movements',
  ]);

  const categories = (await pool.query('SELECT code, name, sort_order, active FROM stock_categories ORDER BY sort_order, id')).rows;
  assert.deepEqual(categories, [
    { code: 'FUEL', name: 'น้ำมันและเชื้อเพลิง', sort_order: 10, active: true },
    { code: 'SUPPLIES', name: 'อุปกรณ์และของใช้', sort_order: 20, active: true },
    { code: 'CHEMICALS', name: 'น้ำยาและสารเคมี', sort_order: 30, active: true },
    { code: 'PARTS', name: 'อะไหล่และซ่อมบำรุง', sort_order: 40, active: true },
  ]);

  // Deleting a seeded category and re-running migrate must NOT re-seed it (guarded by data_migrations).
  await pool.query("DELETE FROM stock_categories WHERE code = 'PARTS'");
  await migrate(pool);
  const afterRemigrate = (await pool.query('SELECT code FROM stock_categories ORDER BY sort_order')).rows.map(r => r.code);
  assert.deepEqual(afterRemigrate, ['FUEL', 'SUPPLIES', 'CHEMICALS']);

  const me = await call('/me', 'GET', undefined, admin);
  assert.equal(me.status, 200);
  for (const perm of Object.keys(stockPermissions)) {
    assert.ok(me.body.user.permissions.includes(perm), `admin should have ${perm}`);
  }
});

import sharp from 'sharp';
import { removeType } from '../src/pressing/catalog.js';
import { saveWorkflow } from '../src/kiln-workflow/store.js';

function solidPng(width = 64, height = 64, background = { r: 31, g: 94, b: 75 }) {
  return sharp({ create: { width, height, channels: 3, background } }).png().toBuffer();
}

test('categories CRUD, item auto-code skipping custom suffixes, opening quantity movement, delete guard, and soft deactivate', async t => {
  const { call, admin } = await fixture(t);

  // Create custom category and test duplicate guard
  const cat = await call('/stock/categories', 'POST', { code: 'TESTCAT', name: 'หมวดทดสอบ', description: 'รายละเอียด', sort_order: 50 }, admin);
  assert.equal(cat.status, 201);
  const catId = cat.body.id;
  assert.equal((await call('/stock/categories', 'POST', { code: 'testcat', name: 'ชื่อใหม่' }, admin)).status, 409);
  assert.equal((await call('/stock/categories', 'POST', { code: 'OTHER', name: 'หมวดทดสอบ' }, admin)).status, 409);
  assert.equal((await call(`/stock/categories/${catId}`, 'PUT', { code: 'TESTCAT', name: 'หมวดทดสอบปรับชื่อ', description: 'อัปเดต', sort_order: 55, active: true }, admin)).status, 200);

  // Empty category can be deleted
  const emptyCat = await call('/stock/categories', 'POST', { code: 'TEMP', name: 'ชั่วคราว' }, admin);
  assert.equal(emptyCat.status, 201);
  assert.equal((await call(`/stock/categories/${emptyCat.body.id}`, 'DELETE', undefined, admin)).status, 200);

  // Auto-code sequence: FUEL-001, custom FUEL-CUSTOM, manual FUEL-009 -> next auto-code must be FUEL-010
  const state0 = await call('/stock/state', 'GET', undefined, admin);
  assert.equal(state0.status, 200);
  const fuelCat = state0.body.categories.find((c: any) => c.code === 'FUEL');
  assert.ok(fuelCat);

  const item1 = await call('/stock/items', 'POST', {
    category_id: fuelCat.id,
    code: '',
    name: 'น้ำมันดีเซล',
    tags: 'ดีเซล, เชื้อเพลิง',
    unit: 'ลิตร',
    opening_quantity: 100.5,
    min_quantity: 20,
    location: 'ถังใหญ่ A',
  }, admin);
  assert.equal(item1.status, 201);
  assert.equal(item1.body.code, 'FUEL-001');

  const itemCustom = await call('/stock/items', 'POST', {
    category_id: fuelCat.id,
    code: 'FUEL-CUSTOM',
    name: 'น้ำมันเครื่องพิเศษ',
    unit: 'แกลลอน',
    opening_quantity: 0,
    min_quantity: 2,
  }, admin);
  assert.equal(itemCustom.status, 201);

  const item9 = await call('/stock/items', 'POST', {
    category_id: fuelCat.id,
    code: 'FUEL-009',
    name: 'จารบีทนร้อน',
    unit: 'กระป๋อง',
    opening_quantity: 0,
    min_quantity: 1,
  }, admin);
  assert.equal(item9.status, 201);

  const item10 = await call('/stock/items', 'POST', {
    category_id: fuelCat.id,
    code: '',
    name: 'น้ำมันไฮดรอลิก',
    unit: 'ลิตร',
    opening_quantity: 0,
    min_quantity: 5,
  }, admin);
  assert.equal(item10.status, 201);
  assert.equal(item10.body.code, 'FUEL-010');

  // Category with items cannot be deleted
  assert.equal((await call(`/stock/categories/${fuelCat.id}`, 'DELETE', undefined, admin)).status, 409);

  // Item with opening_quantity > 0 has movement_count=1 (ยอดตั้งต้น) and cannot be hard-deleted -> soft deactivate instead
  const state1 = await call('/stock/state', 'GET', undefined, admin);
  const diesel = state1.body.items.find((i: any) => i.id === item1.body.id);
  assert.equal(diesel.quantity, 100.5);
  assert.equal(diesel.movement_count, 1);
  const openingMove = state1.body.movements.find((m: any) => m.item_id === item1.body.id);
  assert.equal(openingMove.movement_type, 'in');
  assert.equal(openingMove.quantity_delta, 100.5);
  assert.equal(openingMove.employee_id, null);
  assert.equal(openingMove.reference, 'ยอดตั้งต้น');

  assert.equal((await call(`/stock/items/${item1.body.id}`, 'DELETE', undefined, admin)).status, 409);
  assert.equal((await call(`/stock/items/${item1.body.id}`, 'PUT', {
    category_id: fuelCat.id,
    code: 'FUEL-001',
    name: 'น้ำมันดีเซล B7',
    unit: 'ลิตร',
    min_quantity: 25,
    active: false,
  }, admin)).status, 200);

  // Item with 0 movements CAN be hard-deleted
  assert.equal((await call(`/stock/items/${item10.body.id}`, 'DELETE', undefined, admin)).status, 200);
});

test('general stock movements enforce 3-decimal math, non-negative out/void guards, mandatory adjust note and server search', async t => {
  const { call, admin } = await fixture(t);
  const emp = await call('/employees', 'POST', {
    code: 'EMP-01',
    prefix: 'นาย',
    first_name: 'สมชาย',
    last_name: 'ช่างซ่อม',
    department: 'ซ่อมบำรุง',
    social_security_number: '1234567890123',
    taxpayer_id: '3210987654321',
  }, admin);
  assert.equal(emp.status, 201);

  const state0 = await call('/stock/state', 'GET', undefined, admin);
  const chemCat = state0.body.categories.find((c: any) => c.code === 'CHEMICALS');
  const item = await call('/stock/items', 'POST', {
    category_id: chemCat.id,
    name: 'น้ำยาล้างคราบ',
    unit: 'ลิตร',
    opening_quantity: 0,
    min_quantity: 0.5,
  }, admin);
  assert.equal(item.status, 201);
  const itemId = item.body.id;

  // 0.1 + 0.2 = 0.3 exact
  const in1 = await call('/stock/movements', 'POST', {
    item_id: itemId,
    movement_type: 'in',
    quantity: 0.1,
    employee_id: emp.body.id,
    reference: 'PO-001',
  }, admin);
  assert.equal(in1.status, 201);
  assert.equal(in1.body.balance_after, 0.1);

  const in2 = await call('/stock/movements', 'POST', {
    item_id: itemId,
    movement_type: 'in',
    quantity: 0.9,
    employee_id: emp.body.id,
    reference: 'PO-002',
  }, admin);
  assert.equal(in2.status, 201);
  assert.equal(in2.body.balance_after, 1);

  // 1 - 0.333 = 0.667 exact; department auto-filled from employee
  const out1 = await call('/stock/movements', 'POST', {
    item_id: itemId,
    movement_type: 'out',
    quantity: 0.333,
    employee_id: emp.body.id,
    reference: 'ล้างเตา 2',
  }, admin);
  assert.equal(out1.status, 201);
  assert.equal(out1.body.balance_after, 0.667);

  // Over-withdrawal blocked 409
  const overOut = await call('/stock/movements', 'POST', {
    item_id: itemId,
    movement_type: 'out',
    quantity: 0.668,
    employee_id: emp.body.id,
  }, admin);
  assert.equal(overOut.status, 409);

  // Voiding in2 (0.9) when balance is 0.667 would make balance -0.233 -> blocked 409!
  const badVoid = await call(`/stock/movements/${in2.body.id}/void`, 'POST', { reason: 'คีย์ผิด' }, admin);
  assert.equal(badVoid.status, 409);

  // Voiding out1 (0.333) restores balance to 1.000
  assert.equal((await call(`/stock/movements/${out1.body.id}/void`, 'POST', { reason: '' }, admin)).status, 400);
  const goodVoid = await call(`/stock/movements/${out1.body.id}/void`, 'POST', { reason: 'เบิกผิดรายการ' }, admin);
  assert.equal(goodVoid.status, 200);
  assert.equal(goodVoid.body.balance_after, 1);
  // Voiding again -> 409
  assert.equal((await call(`/stock/movements/${out1.body.id}/void`, 'POST', { reason: 'ซ้ำ' }, admin)).status, 409);

  // Adjust requires note and rejects 0 delta
  assert.equal((await call('/stock/movements', 'POST', {
    item_id: itemId, movement_type: 'adjust', actual_quantity: 0.8, note: '',
  }, admin)).status, 400);
  assert.equal((await call('/stock/movements', 'POST', {
    item_id: itemId, movement_type: 'adjust', actual_quantity: 1, note: 'ตรวจนับตรง',
  }, admin)).status, 400);
  const adj = await call('/stock/movements', 'POST', {
    item_id: itemId, movement_type: 'adjust', actual_quantity: 0.8, employee_id: emp.body.id, note: 'ระเหย 0.2 ลิตร',
  }, admin);
  assert.equal(adj.status, 201);
  assert.equal(adj.body.balance_after, 0.8);

  // Server search movements
  const activeOnly = await call('/stock/movements?scope=general&q=น้ำยาล้างคราบ', 'GET', undefined, admin);
  assert.equal(activeOnly.status, 200);
  assert.equal(activeOnly.body.items.length, 3); // in1, in2, adj (out1 voided excluded by default)
  const withVoided = await call('/stock/movements?scope=general&include_voided=true&q=น้ำยาล้างคราบ', 'GET', undefined, admin);
  assert.equal(withVoided.status, 200);
  assert.equal(withVoided.body.items.length, 4);
  const voidedRow = withVoided.body.items.find((m: any) => m.id === out1.body.id);
  assert.equal(voidedRow.department, 'ซ่อมบำรุง');
  assert.equal(voidedRow.void_reason, 'เบิกผิดรายการ');
});

test('stock item image upload encodes WebP with ETag/304, rejects invalid/animated uploads, and serves color swatch', async t => {
  const { base, call, admin } = await fixture(t);
  const state0 = await call('/stock/state', 'GET', undefined, admin);
  const suppliesCat = state0.body.categories.find((c: any) => c.code === 'SUPPLIES');
  const item = await call('/stock/items', 'POST', {
    category_id: suppliesCat.id,
    name: 'ไม้กวาดดอกหญ้า',
    unit: 'ด้าม',
    opening_quantity: 5,
    min_quantity: 2,
  }, admin);
  assert.equal(item.status, 201);
  const imgUrl = `${base}/stock/items/${item.body.id}/image`;

  // Before upload -> 404
  assert.equal((await fetch(imgUrl, { headers: { cookie: admin } })).status, 404);

  // Invalid MIME -> 415
  const badMime = await fetch(imgUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain', cookie: admin },
    body: Buffer.from('not an image'),
  });
  assert.equal(badMime.status, 415);

  // Non-identity content-encoding -> 415
  const png = await solidPng(1400, 700);
  const badEnc = await fetch(imgUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/png', 'Content-Encoding': 'gzip', cookie: admin },
    body: png,
  });
  assert.equal(badEnc.status, 415);

  // Animated WebP -> 400
  const animWebp = await sharp(Buffer.from([255, 0, 0, 0, 255, 0]), {
    raw: { width: 1, height: 2, channels: 3, pageHeight: 1 },
  }).webp().toBuffer();
  const badAnim = await fetch(imgUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/webp', cookie: admin },
    body: animWebp,
  });
  assert.equal(badAnim.status, 400);

  // Valid PNG -> resized to max 1200x1200 WebP <= 512 KiB
  const uploaded = await fetch(imgUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/png', cookie: admin },
    body: png,
  });
  assert.equal(uploaded.status, 200);

  const got = await fetch(imgUrl, { headers: { cookie: admin } });
  assert.equal(got.status, 200);
  assert.equal(got.headers.get('content-type'), 'image/webp');
  assert.equal(got.headers.get('cache-control'), 'private, max-age=60');
  const etag = got.headers.get('etag');
  assert.ok(etag);
  const bytes = Buffer.from(await got.arrayBuffer());
  const meta = await sharp(bytes).metadata();
  assert.equal(meta.format, 'webp');
  assert.equal(meta.width, 1200);
  assert.equal(meta.height, 600);
  assert.ok(bytes.length <= 512 * 1024);

  // ETag conditional 304
  const notMod = await fetch(imgUrl, { headers: { cookie: admin, 'If-None-Match': etag! } });
  assert.equal(notMod.status, 304);

  // Delete image
  const del = await call(`/stock/items/${item.body.id}/image`, 'DELETE', undefined, admin);
  assert.equal(del.status, 200);
  assert.equal((await fetch(imgUrl, { headers: { cookie: admin } })).status, 404);

  // Color swatch endpoint
  const color = await call('/color-chart', 'POST', { name: 'เขียวศิลาดล' }, admin);
  assert.equal(color.status, 201);
  const uploadColor = await fetch(`${base}/color-chart/${color.body.id}/image`, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/png', cookie: admin },
    body: await solidPng(120, 60),
  });
  assert.equal(uploadColor.status, 200);
  const swatch = await fetch(`${base}/stock/color-swatch/${color.body.id}`, { headers: { cookie: admin } });
  assert.equal(swatch.status, 200);
  assert.equal(swatch.headers.get('cache-control'), 'private, max-age=60');
  const swatchEtag = swatch.headers.get('etag');
  assert.ok(swatchEtag);
  const swatch304 = await fetch(`${base}/stock/color-swatch/${color.body.id}`, {
    headers: { cookie: admin, 'If-None-Match': swatchEtag! },
  });
  assert.equal(swatch304.status, 304);
});

test('finished tile stock opening/out/adjust/void, QC negative-stock guard, and removeType soft-deactivate guard', async t => {
  const { pool, base, call, admin } = await fixture(t);

  // Create pressing type & color with image
  const typeRes = await call('/pressing/types', 'POST', {
    width: 4, length: 4, clay: 'ขาว', name: '4x4 เรียบ', pieces_per_rack: 100, rest_days: 0, destination: 'color', pieces_per_sqm: 100,
  }, admin);
  assert.equal(typeRes.status, 201);
  const typeId = typeRes.body.id;

  const colorRes = await call('/color-chart', 'POST', { name: 'ฟ้าคราม' }, admin);
  assert.equal(colorRes.status, 201);
  const colorId = colorRes.body.id;
  assert.equal((await fetch(`${base}/color-chart/${colorId}/image`, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/png', cookie: admin },
    body: await solidPng(80, 40),
  })).status, 200);

  // Opening with non-existent color -> 400/404
  assert.equal((await call('/stock/finished/movements', 'POST', {
    type_id: typeId, clay: 'ขาว', color_id: 999999, grade: 'A+', movement_type: 'opening', pieces: 50,
  }, admin)).status, 400);

  // Valid opening 50 pieces
  const openRes = await call('/stock/finished/movements', 'POST', {
    type_id: typeId, clay: 'ขาว', color_id: colorId, grade: 'A+', movement_type: 'opening', pieces: 50, reference: 'ยกมาต้นปี',
  }, admin);
  assert.equal(openRes.status, 201);
  assert.equal(openRes.body.balance_after, 50);

  // Withdraw 30 -> balance 20
  const outRes = await call('/stock/finished/movements', 'POST', {
    type_id: typeId, clay: 'ขาว', color_id: colorId, color_name: 'ฟ้าคราม', grade: 'A+', movement_type: 'out', pieces: 30, reference: 'ส่งลูกค้า A',
  }, admin);
  assert.equal(outRes.status, 201);
  assert.equal(outRes.body.balance_after, 20);

  // Over-withdraw 21 -> 409
  assert.equal((await call('/stock/finished/movements', 'POST', {
    type_id: typeId, clay: 'ขาว', color_id: colorId, color_name: 'ฟ้าคราม', grade: 'A+', movement_type: 'out', pieces: 21,
  }, admin)).status, 409);

  // Voiding opening (50) while 30 withdrawn -> 409
  assert.equal((await call(`/stock/finished/movements/${openRes.body.id}/void`, 'POST', { reason: 'ผิด' }, admin)).status, 409);

  // Adjust to 25 (requires note)
  assert.equal((await call('/stock/finished/movements', 'POST', {
    type_id: typeId, clay: 'ขาว', color_id: colorId, color_name: 'ฟ้าคราม', grade: 'A+', movement_type: 'adjust', actual_pieces: 25, note: '',
  }, admin)).status, 400);
  const adjRes = await call('/stock/finished/movements', 'POST', {
    type_id: typeId, clay: 'ขาว', color_id: colorId, color_name: 'ฟ้าคราม', grade: 'A+', movement_type: 'adjust', actual_pieces: 25, note: 'นับจริงเจอเพิ่ม 5 แผ่น',
  }, admin);
  assert.equal(adjRes.status, 201);
  assert.equal(adjRes.body.balance_after, 25);

  // State shows finished_balances with has_color_image=true & color_image_etag
  const state = await call('/stock/state', 'GET', undefined, admin);
  assert.equal(state.status, 200);
  const row = state.body.finished_balances.find((b: any) => b.type_id === typeId && b.color_id === colorId && b.grade === 'A+');
  assert.ok(row);
  assert.equal(row.pieces, 25);
  assert.equal(row.has_color_image, true);
  assert.ok(typeof row.color_image_etag === 'string' && row.color_image_etag.length > 0);

  // removeType soft-deactivates instead of failing FK when referenced by finished_stock_movements
  const referenced = await removeType(pool, typeId);
  assert.equal(referenced, true);
  const typeRow = (await pool.query('SELECT active FROM pressing_types WHERE id=$1', [typeId])).rows[0];
  assert.equal(typeRow.active, false);

  // QC saveWorkflow negative-stock guard: simulate a kiln workflow allocation to stock of 40, withdraw 40, then try to reduce allocation to 10
  const type2Res = await call('/pressing/types', 'POST', {
    width: 6, length: 6, clay: 'แดง', name: '6x6', pieces_per_rack: 50, rest_days: 0, destination: 'kiln', pieces_per_sqm: 50,
  }, admin);
  assert.equal(type2Res.status, 201);
  const order2 = await call('/pressing/orders', 'POST', {
    type_id: type2Res.body.id, purpose: 'stock', target_pieces: 40,
  }, admin);
  assert.equal(order2.status, 201);
  // Seed a workflow state with 1 allocation to stock of 40 pieces and withdraw 35 via finished_stock_movements
  const workflowState = {
    plans: [],
    reservations: [],
    rounds: [
      {
        id: 1,
        kilnId: 1,
        rail: 1,
        startedAt: '2026-12-01T08:00:00Z',
        stoppedAt: '2026-12-01T14:00:00Z',
        withdrawnAt: '2026-12-01T15:00:00Z',
        unloadedAt: '2026-12-01T16:00:00Z',
        logs: [],
        loads: [{ id: 1, reservationId: 1, sourceId: `order:${order2.body.id}`, pieces: 40 }],
      },
    ],
    qcs: [{
      id: 1,
      loadId: 1,
      at: '2026-12-01T17:00:00Z',
      counts: { 'A+': 40, 'A-': 0, B: 0, waste: 0, underfired: 0, touchup: 0 },
      defects: [],
      note: 'คัดครบ',
    }],
    allocations: [{ id: 1, qcId: 1, grade: 'A+', destination: 'stock', pieces: 40, at: '2026-12-01T18:00:00Z' }],
    repairReady: [],
    stockGrades: ['A+'],
    qcDocuments: [],
    nextId: 10,
  };
  await pool.query('UPDATE kiln_workflow_state SET state=$1::jsonb, revision=1 WHERE id=1', [JSON.stringify(workflowState)]);
  await pool.query(
    `INSERT INTO kiln_workflow_allocations(id,qc_id,order_id,type_id,clay,color_id,color_name,grade,destination,pieces,recorded_at,recorded_by)
     VALUES(1,1,$1,$2,'แดง',NULL,NULL,'A+','stock',40,now(),1)`,
    [order2.body.id, type2Res.body.id],
  );
  // Withdraw 35 pieces from that SKU -> balance is 5
  const out2 = await call('/stock/finished/movements', 'POST', {
    type_id: type2Res.body.id, clay: 'แดง', color_id: null, color_name: null, grade: 'A+', movement_type: 'out', pieces: 35,
  }, admin);
  assert.equal(out2.status, 201);
  assert.equal(out2.body.balance_after, 5);

  // Now attempt to reduce QC allocation from 40 to 10 (net would become 10 - 35 = -25) -> must fail 409!
  const kilnState = await call('/kiln/state', 'GET', undefined, admin);
  assert.equal(kilnState.status, 200);
  await assert.rejects(
    saveWorkflow(pool, {
      request_id: randomUUID(),
      revision: kilnState.body.revision,
      catalog_version: kilnState.body.catalogVersion,
      command: { op: 'correct', allocations: [{ id: 1, pieces: 10 }] },
    }, { id: 1, username: 'admin' }),
    (err: any) => err?.status === 409 && /ไม่สามารถลดยอดรับเข้าสต็อกได้/.test(err?.message ?? ''),
  );
});

test('2-level permission matrix, finishing.read redaction, pressing_summary gating, and employee PII protection', async t => {
  const { base, call, admin, user } = await fixture(t);

  // Add employee with sensitive PII
  const emp = await call('/employees', 'POST', {
    code: 'SEC-01',
    prefix: 'นาง',
    first_name: 'สมศรี',
    last_name: 'คลังสินค้า',
    department: 'คลังสินค้า',
    phone: '081-999-9999',
    social_security_number: '1111111111111',
    taxpayer_id: '2222222222222',
  }, admin);
  assert.equal(emp.status, 201);

  const color = await call('/color-chart', 'POST', { name: 'ขาวครีม' }, admin);
  assert.equal(color.status, 201);
  assert.equal((await fetch(`${base}/color-chart/${color.body.id}/image`, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/png', cookie: admin },
    body: await solidPng(40, 40),
  })).status, 200);

  const nobody = await user('nobody', ['employees.read']);
  const stockReader = await user('stock_reader', ['stock.read']);
  const stockManagerOnly = await user('stock_manager_only', ['stock.manage']);
  const stockFull = await user('stock_full', ['stock.read', 'stock.manage']);
  const finishingOnly = await user('finishing_only', ['finishing.read']);
  const stockAndPressing = await user('stock_pressing', ['stock.read', 'pressing.read']);

  // Unauthenticated -> 401
  assert.equal((await call('/stock/state')).status, 401);

  // Nobody & stock.manage without stock.read -> 403
  assert.equal((await call('/stock/state', 'GET', undefined, nobody)).status, 403);
  assert.equal((await call('/stock/state', 'GET', undefined, stockManagerOnly)).status, 403);
  assert.equal((await call('/stock/categories', 'POST', { code: 'NOPE', name: 'ไม่ได้' }, stockManagerOnly)).status, 403);

  // stock.read alone can read state & movements, cannot mutate, gets no pressing_summary, and no employee PII
  const readState = await call('/stock/state', 'GET', undefined, stockReader);
  assert.equal(readState.status, 200);
  assert.ok(Array.isArray(readState.body.categories));
  assert.ok(Array.isArray(readState.body.items));
  assert.equal(readState.body.pressing_summary, undefined);
  assert.equal(readState.body.employees.length, 1);
  assert.deepEqual(Object.keys(readState.body.employees[0]).sort(), [
    'code', 'department', 'first_name', 'id', 'last_name', 'prefix',
  ]);
  assert.equal((await call('/stock/movements', 'GET', undefined, stockReader)).status, 200);
  assert.equal((await call('/stock/categories', 'POST', { code: 'NOPE', name: 'ไม่ได้' }, stockReader)).status, 403);

  // stock.read + pressing.read includes pressing_summary
  const spState = await call('/stock/state', 'GET', undefined, stockAndPressing);
  assert.equal(spState.status, 200);
  assert.ok(spState.body.pressing_summary);
  assert.equal(typeof spState.body.pressing_summary.total_pieces, 'number');

  // finishing.read only gets redacted state (finished_* only) + color swatch, 403 on movements & mutations
  const finState = await call('/stock/state', 'GET', undefined, finishingOnly);
  assert.equal(finState.status, 200);
  assert.ok(Array.isArray(finState.body.finished_balances));
  assert.ok(Array.isArray(finState.body.finished_receipts));
  assert.ok(Array.isArray(finState.body.finished_movements));
  assert.ok(Array.isArray(finState.body.tile_types));
  assert.ok(Array.isArray(finState.body.color_chart_options));
  assert.ok(Array.isArray(finState.body.tile_products));
  assert.equal(finState.body.categories, undefined);
  assert.equal(finState.body.items, undefined);
  assert.equal(finState.body.employees, undefined);
  assert.equal(finState.body.movements, undefined);
  assert.equal(finState.body.summary, undefined);
  assert.equal((await fetch(`${base}/stock/color-swatch/${color.body.id}`, { headers: { cookie: finishingOnly } })).status, 200);
  assert.equal((await call('/stock/movements', 'GET', undefined, finishingOnly)).status, 403);

  // stock.read + stock.manage can mutate
  const created = await call('/stock/categories', 'POST', { code: 'TOOLS', name: 'เครื่องมือช่าง' }, stockFull);
  assert.equal(created.status, 201);
});
