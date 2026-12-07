import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';
import sharp from 'sharp';
import { migrate } from '../src/database.js';
import {
  applyTileImageImport,
  normalizeTileCode,
  parseTileImageFilename,
  planTileImageImport,
  scanTileImageDirectory,
  type CatalogProductRow,
  type ScannedTileImageFile,
} from '../src/tile-catalog/import-images.js';

dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

function makeScanned(overrides: Partial<ScannedTileImageFile> & { relativePath: string }): ScannedTileImageFile {
  const parts = overrides.relativePath.split(/[\\/]/);
  const folder = parts.length > 1 ? parts[0] : '';
  const fileName = parts[parts.length - 1];
  return {
    fullPath: join('C:\\mock', overrides.relativePath),
    folder,
    fileName,
    contentType: 'image/jpeg',
    bytes: 50_000,
    sha256: `sha-${overrides.relativePath}`,
    ...overrides,
  };
}

test('normalizeTileCode and parseTileImageFilename handle spaces, copies, and color variants', () => {
  assert.equal(normalizeTileCode('LT-W 32'), 'LTW32');
  assert.equal(normalizeTileCode('lt-g 001'), 'LTG001');
  assert.equal(normalizeTileCode('LT-SP 02'), 'LTSP02');

  assert.deepEqual(parseTileImageFilename('LT-W 33.jpg'), {
    rawCode: 'LT-W 33',
    normalizedCode: 'LTW33',
    isCopy: false,
    variant: '',
  });
  assert.deepEqual(parseTileImageFilename('LT-G 411 (2).jpg'), {
    rawCode: 'LT-G 411',
    normalizedCode: 'LTG411',
    isCopy: true,
    variant: '',
  });
  assert.deepEqual(parseTileImageFilename('LT-G 400 White Blue Green.jpg'), {
    rawCode: 'LT-G 400',
    normalizedCode: 'LTG400',
    isCopy: false,
    variant: 'White Blue Green',
  });
  assert.deepEqual(parseTileImageFilename('LT-426M.png'), {
    rawCode: 'LT-426M',
    normalizedCode: 'LT426M',
    isCopy: false,
    variant: '',
  });
});

test('planTileImageImport resolves folder priority, copies, color variants, unmatched, and ambiguous products', () => {
  const products: CatalogProductRow[] = [
    { id: 1, product_code: 'LT-411', name: '1*1', active: true },
    { id: 62, product_code: 'LT-411', name: '1*1 (ติดตาข่าย)', active: true },
    { id: 72, product_code: 'LT-W33', name: 'ปิระมิด', active: true },
    { id: 75, product_code: 'LT-W36', name: 'ลายกุญเจ', active: true },
    { id: 91, product_code: 'LT-G400', name: 'กระจกเรียบ', active: true },
    { id: 113, product_code: 'LT-G411', name: 'ลีลาวดี 4*4', active: true },
    { id: 114, product_code: 'LT-G511', name: 'ลีลาวดี 5*5', active: true },
    { id: 135, product_code: 'LT-SP22', name: 'ดอกลีลาวดี', active: true },
  ];

  const files: ScannedTileImageFile[] = [
    // Ambiguous duplicate product_code in DB -> must NOT auto-guess
    makeScanned({ relativePath: 'Plain\\LT-411.jpg' }),
    // Glazed beats Unglazed for LT-W33
    makeScanned({ relativePath: 'Unglazed Wall Tile\\LT-W 33.jpg', sha256: 'unglazed-33' }),
    makeScanned({ relativePath: 'Glazed Wall Tile\\LT-W 33.jpg', sha256: 'glazed-33' }),
    // Unglazed-only LT-W36 still selected
    makeScanned({ relativePath: 'Unglazed Wall Tile\\LT-W 36.jpg' }),
    // LT-W 31 has no product row -> unmatched
    makeScanned({ relativePath: 'Unglazed Wall Tile\\LT-W 31.jpg' }),
    // White Blue Green beats White Blue / White Green
    makeScanned({ relativePath: 'Glass Glazed Wall Tile\\LT-G 400 White Blue.jpg' }),
    makeScanned({ relativePath: 'Glass Glazed Wall Tile\\LT-G 400 White Green.jpg' }),
    makeScanned({ relativePath: 'Glass Glazed Wall Tile\\LT-G 400 White Blue Green.jpg' }),
    // Non-copy beats (2)
    makeScanned({ relativePath: 'Glass Glazed Wall Tile\\LT-G 411 (2).jpg', sha256: 'copy-411' }),
    makeScanned({ relativePath: 'Glass Glazed Wall Tile\\LT-G 411.jpg', sha256: 'orig-411' }),
    // Special Collection beats Glass Glazed for identical duplicate LT-SP 22
    makeScanned({ relativePath: 'Glass Glazed Wall Tile\\LT-SP 22.jpg', sha256: 'same-sp22' }),
    makeScanned({ relativePath: 'Special Collection\\LT-SP 22.jpg', sha256: 'same-sp22' }),
  ];

  const plan = planTileImageImport(files, products);

  assert.equal(plan.totalFiles, files.length);
  assert.deepEqual(
    plan.selected.map((s) => [s.productCode, s.relativePath]),
    [
      ['LT-W33', 'Glazed Wall Tile\\LT-W 33.jpg'],
      ['LT-W36', 'Unglazed Wall Tile\\LT-W 36.jpg'],
      ['LT-G400', 'Glass Glazed Wall Tile\\LT-G 400 White Blue Green.jpg'],
      ['LT-G411', 'Glass Glazed Wall Tile\\LT-G 411.jpg'],
      ['LT-SP22', 'Special Collection\\LT-SP 22.jpg'],
    ],
  );
  assert.equal(plan.skippedDuplicates.length, 5);
  assert.equal(
    plan.skippedDuplicates.find((d) => d.relativePath === 'Glass Glazed Wall Tile\\LT-SP 22.jpg')?.sameContent,
    true,
  );
  assert.deepEqual(
    plan.unmatchedFiles.map((u) => u.relativePath),
    ['Unglazed Wall Tile\\LT-W 31.jpg'],
  );
  assert.equal(plan.ambiguousProducts.length, 1);
  assert.equal(plan.ambiguousProducts[0].relativePath, 'Plain\\LT-411.jpg');
  assert.deepEqual(
    plan.productsWithoutImage.map((p) => p.productCode),
    ['LT-411', 'LT-411', 'LT-G511'],
  );
});

test('applyTileImageImport compresses to WebP <= 256 KiB, clears test IDs, audits, and guards confirmDb', async (t: TestContext) => {
  const databaseUrl = process.env.DATABASE_URL;
  assert.ok(databaseUrl, 'DATABASE_URL is required for tile image import integration test');

  const schema = `tile_img_import_test_${randomUUID().replaceAll('-', '')}`;
  const control = new pg.Pool({ connectionString: databaseUrl });
  await control.query(`CREATE SCHEMA ${schema}`);
  const pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
  const tempRoot = await mkdtemp(join(tmpdir(), 'lthai-tile-import-'));

  t.after(async () => {
    await rm(tempRoot, { recursive: true, force: true });
    await pool.end();
    await control.query(`DROP SCHEMA ${schema} CASCADE`);
    await control.end();
  });

  await migrate(pool);
  const currentDb = String((await pool.query('SELECT current_database() AS db')).rows[0].db);

  // Create 3 products: #1 (has stale test image to clear), #2 (matched JPEG), #3 (unmatched)
  const p1 = Number((await pool.query(`INSERT INTO tile_products(product_code, name) VALUES('LT-411', '1*1') RETURNING id`)).rows[0].id);
  const p2 = Number((await pool.query(`INSERT INTO tile_products(product_code, name) VALUES('LT-W33', 'ปิระมิด') RETURNING id`)).rows[0].id);
  const p3 = Number((await pool.query(`INSERT INTO tile_products(product_code, name) VALUES('LT-G511', 'ลีลาวดี 5*5') RETURNING id`)).rows[0].id);

  // Seed stale test image on p1
  const tinyWebp = await sharp({
    create: { width: 32, height: 32, channels: 3, background: { r: 200, g: 50, b: 50 } },
  }).webp().toBuffer();
  await pool.query(
    `INSERT INTO tile_product_images(product_id, content_type, image_data, byte_size) VALUES($1, 'image/webp', $2, $3)`,
    [p1, tinyWebp, tinyWebp.length],
  );

  // Create mock folder with a real JPEG for LT-W 33 and an unmatched LT-W 31
  const glazedDir = join(tempRoot, 'Glazed Wall Tile');
  const unglazedDir = join(tempRoot, 'Unglazed Wall Tile');
  await import('node:fs/promises').then(async ({ mkdir }) => {
    await mkdir(glazedDir, { recursive: true });
    await mkdir(unglazedDir, { recursive: true });
  });
  const sampleJpeg = await sharp({
    create: { width: 600, height: 600, channels: 3, background: { r: 45, g: 165, b: 175 } },
  }).jpeg({ quality: 90 }).toBuffer();
  await writeFile(join(glazedDir, 'LT-W 33.jpg'), sampleJpeg);
  await writeFile(join(unglazedDir, 'LT-W 31.jpg'), sampleJpeg);

  const scanned = await scanTileImageDirectory(tempRoot);
  const products: CatalogProductRow[] = [
    { id: p1, product_code: 'LT-411', name: '1*1', active: true },
    { id: p2, product_code: 'LT-W33', name: 'ปิระมิด', active: true },
    { id: p3, product_code: 'LT-G511', name: 'ลีลาวดี 5*5', active: true },
  ];
  const plan = planTileImageImport(scanned, products);
  assert.equal(plan.selected.length, 1);
  assert.equal(plan.unmatchedFiles.length, 1);

  // Reject wrong confirmDb
  await assert.rejects(
    applyTileImageImport(pool, plan, { actor: 'tester', confirmDb: 'wrong_db_name', clearProductIds: [p1] }),
    /ไม่ตรงกับ --confirm-db/,
  );

  // Apply with matching confirmDb
  const result = await applyTileImageImport(pool, plan, {
    actor: 'tester',
    confirmDb: currentDb,
    clearProductIds: [p1],
  });
  assert.equal(result.importedCount, 1);
  assert.equal(result.clearedCount, 1);
  assert.ok(result.totalEncodedBytes > 0 && result.maxEncodedBytes <= 256 * 1024);

  const rows = (await pool.query('SELECT product_id, content_type, byte_size FROM tile_product_images ORDER BY product_id')).rows;
  assert.equal(rows.length, 1);
  assert.equal(Number(rows[0].product_id), p2);
  assert.equal(rows[0].content_type, 'image/webp');
  assert.ok(Number(rows[0].byte_size) <= 256 * 1024);

  // Re-running is idempotent (keeps 1 row, clearedCount becomes 0)
  const second = await applyTileImageImport(pool, plan, {
    actor: 'tester',
    confirmDb: currentDb,
    clearProductIds: [p1],
  });
  assert.equal(second.importedCount, 1);
  assert.equal(second.clearedCount, 0);
  const countAfter = Number((await pool.query('SELECT count(*)::int AS cnt FROM tile_product_images')).rows[0].cnt);
  assert.equal(countAfter, 1);

  const audits = (await pool.query(`SELECT actor, action, target FROM audit WHERE action = 'นำเข้ารูปภาพกระเบื้องแบบชุด' ORDER BY id`)).rows;
  assert.equal(audits.length, 2);
  assert.equal(audits[0].actor, 'tester');
  assert.match(audits[0].target, /นำเข้า 1 รายการ/);
  assert.match(audits[0].target, /ล้างภาพทดสอบ 1 รายการ/);
});
