import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';
import { migrate } from '../src/database.js';
import {
  applyProductionSettingsImport,
  formatProductionBodyName,
  loadCatalogProductionState,
  parseProductionSettingsMarkdown,
  planProductionSettingsImport,
  type CatalogBodyRow,
  type CatalogProductDetailRow,
} from '../src/tile-catalog/import-production-settings.js';

dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

const SAMPLE_MD = `## ข้อมูลตั้งค่ากระเบื้อง
| Unnamed: 0 | Unnamed: 1 | Unnamed: 2 | Unnamed: 3 |
| --- | --- | --- | --- |
| รหัส | ขนาด | จำนวนไม้ต่อแผ่น | จำนวนแผ่นต่อตรม |
| NaN | NaN | NaN | NaN |
| LT-411 | 1\\*1 | 750 | 1053 |
| LT-428 | 2\\*8 | 40 | 90 |
| LT-428 | 2\\*8 หนา 2 cm. | 40 | 64 |
| LT-F01 | ใบพัด3" | 80 | 260 |
| LT-411 | 1\\*1(ติดตาข่าย) | - | 1053 |
| LT-F01 | ใบพัด3"(ติดตาข่าย) | 100 | 260 |
| LT-477 | 7\\*7 | - | 30 |
`;

test('parseProductionSettingsMarkdown parses MarkItDown table rows, unescapes asterisks, and flags missing dashes', () => {
  const rows = parseProductionSettingsMarkdown(SAMPLE_MD);
  assert.equal(rows.length, 7);

  assert.deepEqual(rows[0], {
    rowNumber: 1,
    productCode: 'LT-411',
    sizeLabel: '1*1',
    rawPiecesPerRack: '750',
    rawPiecesPerSqm: '1053',
    piecesPerRack: 750,
    piecesPerSqm: 1053,
    invalidReason: null,
  });

  assert.equal(rows[2].productCode, 'LT-428');
  assert.equal(rows[2].sizeLabel, '2*8 หนา 2 cm.');
  assert.equal(rows[2].piecesPerRack, 40);
  assert.equal(rows[2].piecesPerSqm, 64);

  assert.equal(rows[4].productCode, 'LT-411');
  assert.equal(rows[4].sizeLabel, '1*1(ติดตาข่าย)');
  assert.equal(rows[4].piecesPerRack, null);
  assert.equal(rows[4].piecesPerSqm, 1053);
  assert.equal(rows[4].invalidReason, null);

  assert.equal(rows[5].productCode, 'LT-F01');
  assert.equal(rows[5].piecesPerRack, 100);
  assert.equal(rows[5].piecesPerSqm, 260);

  assert.equal(rows[6].piecesPerRack, null);
  assert.equal(rows[6].piecesPerSqm, 30);
});

test('parseProductionSettingsMarkdown flags non-integer rack or non-positive numbers as invalid', () => {
  const badMd = `## ข้อมูลตั้งค่ากระเบื้อง
| รหัส | ขนาด | จำนวนไม้ต่อแผ่น | จำนวนแผ่นต่อตรม |
| --- | --- | --- | --- |
| LT-422 | 2\\*2 | 12.5 | 360 |
| LT-433 | 3\\*3 | 0 | 160 |
| LT-444 | 4\\*4 | 60 | abc |
`;
  const rows = parseProductionSettingsMarkdown(badMd);
  assert.equal(rows.length, 3);
  assert.ok(rows[0].invalidReason);
  assert.ok(rows[1].invalidReason);
  assert.ok(rows[2].invalidReason);
});

test('planProductionSettingsImport disambiguates mesh and 2cm thick variants, detects unchanged, and skips dashes', () => {
  const products: CatalogProductDetailRow[] = [
    { id: 1, product_code: 'LT-411', name: 'กระเบื้องสี่เหลี่ยมจัตุรัส 1*1', shape: 'สี่เหลี่ยมจัตุรัส', size_1: 1, size_2: 1, size_unit: 'in', thickness_mm: 1, mounting_type: null, body_id: 1, active: true },
    { id: 7, product_code: 'LT-477', name: 'กระเบื้องสี่เหลี่ยมจัตุรัส 7*7', shape: 'สี่เหลี่ยมจัตุรัส', size_1: 7, size_2: 7, size_unit: 'in', thickness_mm: null, mounting_type: null, body_id: null, active: true },
    { id: 14, product_code: 'LT-428', name: 'กระเบื้องสี่เหลี่ยมผืนผ้า 2*8', shape: 'สี่เหลี่ยมผืนผ้า', size_1: 2, size_2: 8, size_unit: 'in', thickness_mm: null, mounting_type: null, body_id: null, active: true },
    { id: 19, product_code: 'LT-428', name: 'กระเบื้องสี่เหลี่ยมผืนผ้า 2*8 หนา 2 ซม.', shape: 'สี่เหลี่ยมผืนผ้า', size_1: 2, size_2: 8, size_unit: 'in', thickness_mm: 20, mounting_type: null, body_id: null, active: true },
    { id: 48, product_code: 'LT-F01', name: 'ใบพัด', shape: 'ใบพัด', size_1: 3, size_2: null, size_unit: 'in', thickness_mm: null, mounting_type: null, body_id: null, active: true },
    { id: 62, product_code: 'LT-411', name: 'กระเบื้องสี่เหลี่ยมจัตุรัส 1*1 (ติดตาข่าย)', shape: 'สี่เหลี่ยมจัตุรัส', size_1: 1, size_2: 1, size_unit: 'in', thickness_mm: null, mounting_type: 'mesh', body_id: null, active: true },
    { id: 67, product_code: 'LT-F01', name: 'ใบพัด', shape: 'ใบพัด', size_1: 3, size_2: null, size_unit: 'in', thickness_mm: null, mounting_type: 'mesh', body_id: null, active: true },
  ];

  const bodies: CatalogBodyRow[] = [
    { id: 1, name: 'LT-411 · กระเบื้องสี่เหลี่ยมจัตุรัส 1*1', pieces_per_rack: 750, rest_days: 0, pieces_per_sqm: 1053, destination: 'color' },
  ];

  const rows = parseProductionSettingsMarkdown(SAMPLE_MD);
  const plan = planProductionSettingsImport(rows, products, bodies);

  assert.equal(plan.totalRows, 7);
  assert.equal(plan.invalidRows.length, 0);
  assert.equal(plan.unmatchedRows.length, 0);
  assert.equal(plan.ambiguousRows.length, 0);
  assert.equal(plan.duplicateTargetRows.length, 0);

  assert.equal(plan.unchanged.length, 1);
  assert.equal(plan.unchanged[0].productId, 1);

  assert.equal(plan.toCreate.length, 4);
  assert.deepEqual(
    plan.toCreate.map((item) => [item.productId, item.bodyName, item.piecesPerRack, item.piecesPerSqm, item.restDays, item.destination]),
    [
      [14, 'LT-428 · กระเบื้องสี่เหลี่ยมผืนผ้า 2*8', 40, 90, 0, 'color'],
      [19, 'LT-428 · กระเบื้องสี่เหลี่ยมผืนผ้า 2*8 หนา 2 ซม.', 40, 64, 0, 'color'],
      [48, 'LT-F01 · ใบพัด', 80, 260, 0, 'color'],
      [67, 'LT-F01 · ใบพัด (ติดตาข่าย)', 100, 260, 0, 'color'],
    ],
  );

  assert.equal(plan.toUpdate.length, 0);
  assert.deepEqual(
    plan.skippedIncomplete.map((item) => item.productId),
    [62, 7],
  );
  assert.equal(formatProductionBodyName(products[5]), 'LT-411 · กระเบื้องสี่เหลี่ยมจัตุรัส 1*1 (ติดตาข่าย)');
  assert.equal(formatProductionBodyName(products[6]), 'LT-F01 · ใบพัด (ติดตาข่าย)');
});

test('applyProductionSettingsImport creates 1:1 bodies, keeps existing matching body and legacy unlinked types, audits, and is idempotent', async (t: TestContext) => {
  const databaseUrl = process.env.DATABASE_URL;
  assert.ok(databaseUrl, 'DATABASE_URL is required for production settings import integration test');

  const schema = `tile_prod_import_test_${randomUUID().replaceAll('-', '')}`;
  const control = new pg.Pool({ connectionString: databaseUrl });
  await control.query(`CREATE SCHEMA ${schema}`);
  const pool = new pg.Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });

  t.after(async () => {
    await pool.end();
    await control.query(`DROP SCHEMA ${schema} CASCADE`);
    await control.end();
  });

  await migrate(pool);
  const currentDb = String((await pool.query('SELECT current_database() AS db')).rows[0].db);

  // Seed existing body for LT-411 matching MD values
  const existingBodyId = Number(
    (
      await pool.query(
        `INSERT INTO tile_bodies(name, shape, size_1, size_2, size_unit, thickness_mm, pieces_per_rack, rest_days, pieces_per_sqm, destination)
         VALUES('LT-411 · กระเบื้องสี่เหลี่ยมจัตุรัส 1*1', 'สี่เหลี่ยมจัตุรัส', 1, 1, 'in', 1, 750, 0, 1053, 'color') RETURNING id`,
      )
    ).rows[0].id,
  );

  // Seed legacy unlinked pressing_type (must stay untouched)
  const legacyTypeId = Number(
    (
      await pool.query(
        `INSERT INTO pressing_types(width, length, clay, name, pieces_per_rack, rest_days, destination, pieces_per_sqm, body_id, active)
         VALUES(2, 8, 'แดง', 'ดินแดง2*8', 40, 0, 'color', 90, NULL, true) RETURNING id`,
      )
    ).rows[0].id,
  );

  await pool.query(
    `INSERT INTO tile_products(product_code, name, shape, size_1, size_2, size_unit, thickness_mm, mounting_type, body_id)
     VALUES
       ('LT-411', 'กระเบื้องสี่เหลี่ยมจัตุรัส 1*1', 'สี่เหลี่ยมจัตุรัส', 1, 1, 'in', 1, NULL, $1),
       ('LT-477', 'กระเบื้องสี่เหลี่ยมจัตุรัส 7*7', 'สี่เหลี่ยมจัตุรัส', 7, 7, 'in', NULL, NULL, NULL),
       ('LT-428', 'กระเบื้องสี่เหลี่ยมผืนผ้า 2*8', 'สี่เหลี่ยมผืนผ้า', 2, 8, 'in', NULL, NULL, NULL),
       ('LT-428', 'กระเบื้องสี่เหลี่ยมผืนผ้า 2*8 หนา 2 ซม.', 'สี่เหลี่ยมผืนผ้า', 2, 8, 'in', 20, NULL, NULL),
       ('LT-F01', 'ใบพัด', 'ใบพัด', 3, NULL, 'in', NULL, NULL, NULL),
       ('LT-411', 'กระเบื้องสี่เหลี่ยมจัตุรัส 1*1 (ติดตาข่าย)', 'สี่เหลี่ยมจัตุรัส', 1, 1, 'in', NULL, 'mesh', NULL),
       ('LT-F01', 'ใบพัด', 'ใบพัด', 3, NULL, 'in', NULL, 'mesh', NULL)`,
    [existingBodyId],
  );

  const rows = parseProductionSettingsMarkdown(SAMPLE_MD);
  const stateBefore = await loadCatalogProductionState(pool);
  const plan = planProductionSettingsImport(rows, stateBefore.products, stateBefore.bodies);

  assert.equal(plan.toCreate.length, 4);
  assert.equal(plan.unchanged.length, 1);
  assert.equal(plan.skippedIncomplete.length, 2);

  // Guard: reject mismatched confirmDb
  await assert.rejects(
    applyProductionSettingsImport(pool, plan, { actor: 'tester', confirmDb: 'wrong_db' }),
    /ไม่ตรงกับ --confirm-db/,
  );

  // Apply cleanly
  const first = await applyProductionSettingsImport(pool, plan, { actor: 'tester', confirmDb: currentDb });
  assert.equal(first.createdCount, 4);
  assert.equal(first.updatedCount, 0);
  assert.equal(first.unchangedCount, 1);
  assert.equal(first.skippedIncompleteCount, 2);

  const bodiesAfter = (await pool.query('SELECT id, name, pieces_per_rack, rest_days, pieces_per_sqm, destination FROM tile_bodies ORDER BY id')).rows;
  assert.equal(bodiesAfter.length, 5);
  assert.equal(bodiesAfter.find((b) => b.name === 'LT-F01 · ใบพัด')?.pieces_per_rack, 80);
  assert.equal(bodiesAfter.find((b) => b.name === 'LT-F01 · ใบพัด (ติดตาข่าย)')?.pieces_per_rack, 100);
  assert.equal(bodiesAfter.find((b) => b.name === 'LT-428 · กระเบื้องสี่เหลี่ยมผืนผ้า 2*8 หนา 2 ซม.')?.pieces_per_sqm, 64);

  // Skipped products remain body_id IS NULL
  const unlinked = (await pool.query('SELECT product_code, mounting_type FROM tile_products WHERE body_id IS NULL ORDER BY id')).rows;
  assert.equal(unlinked.length, 2);
  assert.deepEqual(
    unlinked.map((r) => [r.product_code, r.mounting_type]),
    [
      ['LT-477', null],
      ['LT-411', 'mesh'],
    ],
  );

  // Legacy unlinked pressing_type stays untouched
  const legacyAfter = (await pool.query('SELECT body_id, pieces_per_rack, pieces_per_sqm FROM pressing_types WHERE id = $1', [legacyTypeId])).rows[0];
  assert.equal(legacyAfter.body_id, null);
  assert.equal(legacyAfter.pieces_per_rack, 40);

  // Re-running is idempotent (0 created, 0 updated, 5 unchanged)
  const stateAfter = await loadCatalogProductionState(pool);
  const secondPlan = planProductionSettingsImport(rows, stateAfter.products, stateAfter.bodies);
  assert.equal(secondPlan.toCreate.length, 0);
  assert.equal(secondPlan.toUpdate.length, 0);
  assert.equal(secondPlan.unchanged.length, 5);

  const second = await applyProductionSettingsImport(pool, secondPlan, { actor: 'tester', confirmDb: currentDb });
  assert.equal(second.createdCount, 0);
  assert.equal(second.updatedCount, 0);
  assert.equal(second.unchangedCount, 5);

  // Audit recorded only when changes were made (first run) or check exact audit rows
  const audits = (await pool.query(`SELECT actor, action, target FROM audit WHERE action = 'นำเข้าตั้งค่าผลิตกระเบื้องแบบชุด' ORDER BY id`)).rows;
  assert.equal(audits.length, 1);
  assert.equal(audits[0].actor, 'tester');
  assert.match(audits[0].target, /สร้างใหม่ 4 รายการ/);
  assert.match(audits[0].target, /ข้ามไม่ครบ 2 รายการ/);
});
