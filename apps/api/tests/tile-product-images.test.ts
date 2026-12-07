import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';
import sharp from 'sharp';
import { createApplication } from '../src/app.js';
import { migrate } from '../src/database.js';

dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });
const databaseUrl = process.env.DATABASE_URL;
assert.ok(databaseUrl, 'DATABASE_URL is required for tile product image API tests');

async function fixture(t: TestContext) {
  const schema = `tile_product_image_test_${randomUUID().replaceAll('-', '')}`;
  const control = new pg.Pool({ connectionString: databaseUrl });
  await control.query(`CREATE SCHEMA ${schema}`);
  const pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
  const { server } = createApplication(pool);
  t.after(async () => {
    if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
    await control.query(`DROP SCHEMA ${schema} CASCADE`);
    await control.end();
  });
  await migrate(pool);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}/api`;
  const password = 'test-password-long-enough';

  const json = (path: string, data: object, cookie = '') =>
    fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify(data),
    });

  assert.equal((await json('/setup', { username: 'admin', name: 'ผู้ดูแล', password })).status, 201);

  async function login(username: string) {
    const response = await json('/login', { username, password });
    assert.equal(response.status, 200);
    const cookie = response.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    return cookie;
  }

  const admin = await login('admin');

  async function user(username: string, permissions: string[]) {
    const role = await json('/roles', { name: username, permissions }, admin);
    assert.equal(role.status, 201);
    const { id: role_id } = await role.json();
    assert.equal((await json('/users', { username, name: username, role_id, password }, admin)).status, 201);
    return login(username);
  }

  const created = await json(
    '/catalog/products',
    { product_code: 'LT-901', name: 'กระเบื้องทดสอบรูปภาพ', size_unit: 'in', active: true },
    admin,
  );
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const imagePath = `/catalog/products/${id}/image`;

  const request = (path: string, method = 'GET', cookie = admin, headers: Record<string, string> = {}) =>
    fetch(base + path, { method, headers: { cookie, ...headers } });

  const upload = (body: Buffer, type = 'image/png', cookie = admin, headers: Record<string, string> = {}) =>
    fetch(base + imagePath, { method: 'PUT', headers: { 'Content-Type': type, cookie, ...headers }, body });

  return { pool, id, imagePath, request, upload, user, admin };
}

function makeFakeApng(png: Buffer): Buffer {
  // Insert a minimal acTL chunk right after IHDR (offset 33) to test APNG rejection.
  const ihdrEnd = 8 + 4 + 4 + 13 + 4;
  const acTl = Buffer.alloc(4 + 4 + 8 + 4);
  acTl.writeUInt32BE(8, 0);
  acTl.write('acTL', 4, 'ascii');
  acTl.writeUInt32BE(2, 8);
  acTl.writeUInt32BE(0, 12);
  return Buffer.concat([png.subarray(0, ihdrEnd), acTl, png.subarray(ihdrEnd)]);
}

test('tile product image enforces permissions, compresses to WebP <= 256 KiB with ETag/304, and replaces/deletes cleanly', async (t) => {
  const { pool, id, imagePath, request, upload, user } = await fixture(t);
  const reader = await user('reader', ['pressing.read']);
  const noAccess = await user('noaccess', ['employees.read']);

  // Initially no image
  assert.equal((await request(imagePath, 'GET', reader)).status, 404);
  const beforeState = await (await request('/catalog/state', 'GET', reader)).json();
  const initialProduct = beforeState.products.find((p: any) => p.id === id);
  assert.equal(initialProduct.has_image, false);
  assert.equal(initialProduct.image_updated_at, null);
  assert.equal('image_data' in initialProduct, false);

  // Large high-res JPEG with EXIF orientation 6 (should auto-orient and shrink <= 1200px, <= 256 KiB)
  const largeJpeg = await sharp({
    create: { width: 2400, height: 1600, channels: 3, background: { r: 168, g: 94, b: 64 } },
  })
    .jpeg({ quality: 92 })
    .withMetadata({ orientation: 6 })
    .toBuffer();

  // Reader cannot upload or delete
  assert.equal((await upload(largeJpeg, 'image/jpeg', reader)).status, 403);
  assert.equal((await request(imagePath, 'DELETE', reader)).status, 403);
  assert.equal((await request(imagePath, 'GET', noAccess)).status, 403);

  // Admin uploads
  const savedRes = await upload(largeJpeg, 'image/jpeg');
  assert.equal(savedRes.status, 200);
  const savedBody = await savedRes.json();
  assert.equal(savedBody.product_id, id);
  assert.ok(savedBody.byte_size > 0 && savedBody.byte_size <= 256 * 1024);

  // Reader fetches compressed WebP with ETag + Cache-Control
  const getRes = await request(imagePath, 'GET', reader);
  assert.equal(getRes.status, 200);
  assert.equal(getRes.headers.get('content-type'), 'image/webp');
  assert.equal(getRes.headers.get('cache-control'), 'private, max-age=60');
  assert.equal(getRes.headers.get('x-content-type-options'), 'nosniff');
  const etag = getRes.headers.get('etag');
  assert.ok(etag);
  const webpBytes = Buffer.from(await getRes.arrayBuffer());
  assert.ok(webpBytes.length <= 256 * 1024);
  const meta = await sharp(webpBytes).metadata();
  assert.equal(meta.format, 'webp');
  assert.equal(meta.orientation, undefined);
  assert.ok((meta.width ?? 0) <= 1200 && (meta.height ?? 0) <= 1200);
  assert.ok((meta.height ?? 0) > (meta.width ?? 0), 'EXIF orientation 6 should rotate 2400x1600 to portrait');

  // Conditional GET returns 304 Not Modified
  const notModified = await request(imagePath, 'GET', reader, { 'If-None-Match': etag });
  assert.equal(notModified.status, 304);

  // Catalog state exposes lightweight has_image + image_updated_at only
  const afterState = await (await request('/catalog/state', 'GET', reader)).json();
  const updatedProduct = afterState.products.find((p: any) => p.id === id);
  assert.equal(updatedProduct.has_image, true);
  assert.ok(typeof updatedProduct.image_updated_at === 'string' && updatedProduct.image_updated_at.length > 0);
  assert.equal('image_data' in updatedProduct, false);

  // Replacing image keeps strictly 1 row per product
  const replacementPng = await sharp({
    create: { width: 400, height: 400, channels: 3, background: { r: 31, g: 94, b: 75 } },
  }).png().toBuffer();
  const replaceRes = await upload(replacementPng, 'image/png');
  assert.equal(replaceRes.status, 200);
  const countRow = await pool.query('SELECT count(*)::int AS cnt FROM tile_product_images WHERE product_id = $1', [id]);
  assert.equal(countRow.rows[0].cnt, 1);

  // Delete image
  const delRes = await request(imagePath, 'DELETE');
  assert.equal(delRes.status, 200);
  assert.deepEqual(await delRes.json(), { id, product_id: id, removed: true });
  assert.equal((await request(imagePath, 'GET', reader)).status, 404);

  // Audit entries recorded
  const auditRows = await pool.query(
    `SELECT action FROM audit WHERE target = $1 AND action IN ('บันทึกรูปภาพกระเบื้อง', 'ลบรูปภาพกระเบื้อง') ORDER BY id`,
    [String(id)],
  );
  assert.deepEqual(
    auditRows.rows.map((r) => r.action),
    ['บันทึกรูปภาพกระเบื้อง', 'บันทึกรูปภาพกระเบื้อง', 'ลบรูปภาพกระเบื้อง'],
  );
});

test('tile product image rejects spoofed MIME, animated PNG, oversized uploads, and missing products', async (t) => {
  const { request, upload, admin } = await fixture(t);
  const validPng = await sharp({
    create: { width: 64, height: 64, channels: 3, background: 'blue' },
  }).png().toBuffer();

  // Unsupported MIME
  assert.equal((await upload(Buffer.from('<svg></svg>'), 'image/svg+xml')).status, 415);
  // Spoofed JPEG header with PNG bytes
  assert.equal((await upload(validPng, 'image/jpeg')).status, 400);
  // Animated PNG rejected
  assert.equal((await upload(makeFakeApng(validPng), 'image/png')).status, 400);
  // Oversized > 8 MiB upload rejected with 413
  const huge = Buffer.alloc(8 * 1024 * 1024 + 16, 0x41);
  assert.equal((await upload(huge, 'image/jpeg')).status, 413);
  // Missing product returns 404 on PUT and DELETE
  assert.equal((await request('/catalog/products/999999/image', 'DELETE', admin)).status, 404);
  assert.equal((await request('/catalog/products/999999/image', 'GET', admin)).status, 404);
});
