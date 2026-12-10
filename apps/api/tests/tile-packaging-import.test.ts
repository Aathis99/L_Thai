import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  parsePackagingMarkdown,
  planPackagingImport,
  STANDARD_BOX_SPECS,
  type CatalogPackagingProductRow,
} from '../src/tile-catalog/import-packaging.js';

const SAMPLE_MD = `## รายละเอียดการบรรจุสินค้า
| รายละเอียดการบรรจุสินค้า | Unnamed: 1 | Unnamed: 2 | Unnamed: 3 | Unnamed: 4 | Unnamed: 5 |
| --- | --- | --- | --- | --- | --- |
| รหัส | ขนาด | จำนวนแผ่นต่อกล่อง | NaN | ขนาดกล่อง | ขนาดกล่อง |
| NaN | NaN | ในประเทศ | นอกประเทศ | NaN | NaN |
| LT-411 | 1\\*1 | 1500 | 1500 | 8\\*8 | 21.2\\*36.1\\*22.0 ซม. |
| LT-411 | 1\\*1(ติดตาข่าย) | 1053 | 1053 | 13\\*13 | 34.0\\*34.0\\*16.2 ซม. |
| LT-428 | 2\\*8 | 90 | 75 | 8\\*8 | 21.2\\*36.1\\*22.0 ซม. |
| LT-428 | 2\\*8 หนา 2 cm. | 64 | NaN | NaN | NaN |
| LT-W54 | เรือใบ3\\*6 | กล่องละ59,58 แผ่น (117 แผ่น/ตรม.) | 42 | 8\\*8 | 21.2\\*36.1\\*22.0 ซม. |
| LT-SP32 | ดอกกุหลาบ 2\\*2 | 300 | 301 | 4\\*4 | 30.5\\*33.5\\*12.5 ซม. |
| LT-SP33 | ดอกกุหลาบ 2\\*2 | 300 | 302 | 4\\*4 | 30.5\\*33.5\\*12.5 ซม. |
| LT-SP34 | ดอกกุหลาบ 2\\*2 | 300 | 303 | 4\\*4 | 30.5\\*33.5\\*12.5 ซม. |

## 4-4
| รายละเอียดการบรรจุสินค้า 4\\*4 | Unnamed: 1 | Unnamed: 2 | Unnamed: 3 | Unnamed: 4 | Unnamed: 5 |
| --- | --- | --- | --- | --- | --- |
| LT-SP32 | ดอกกุหลาบ 2\\*2 | 300 | 301 | 4\\*4 | 30.5\\*33.5\\*12.5 ซม. |

## สี่เหลี่ยมด้านไม่เท่า
| รายละเอียดการบรรจุสินค้า 22.5\\*31.5\\*20.0 ซม. | Unnamed: 1 | Unnamed: 2 | Unnamed: 3 | Unnamed: 4 |
| --- | --- | --- | --- | --- |
| รหัส | ขนาด | จำนวนแผ่นต่อกล่อง | NaN | ขนาดกล่อง |
| LT-M0002 | สี่เหลี่ยมด้านไม่เท่า | 102 | NaN | 22.5\\*31.5\\*20.0 |
`;

test('parsePackagingMarkdown ignores duplicate per-box sheets, applies LT-SP32..34 override to 300, and parses special notes', () => {
  const rows = parsePackagingMarkdown(SAMPLE_MD);
  assert.equal(rows.length, 9);

  const boat = rows.find((r) => r.productCode === 'LT-W54')!;
  assert.equal(boat.piecesPerBoxDomestic, 59);
  assert.equal(boat.piecesPerBoxExport, 42);
  assert.equal(boat.boxCode, '8*8');
  assert.match(boat.packingNote ?? '', /59,58/);

  for (const code of ['LT-SP32', 'LT-SP33', 'LT-SP34']) {
    const sp = rows.find((r) => r.productCode === code)!;
    assert.equal(sp.piecesPerBoxDomestic, 300);
    assert.equal(sp.piecesPerBoxExport, 300);
    assert.ok(sp.overrideNote);
  }

  const special = rows.find((r) => r.productCode === 'LT-M0002')!;
  assert.equal(special.piecesPerBoxDomestic, 102);
  assert.equal(special.boxCode, '22.5*31.5*20.0');
});

test('planPackagingImport disambiguates mesh and 2cm thickness products and detects unchanged rows', () => {
  const rows = parsePackagingMarkdown(SAMPLE_MD);
  const products: CatalogPackagingProductRow[] = [
    { id: 1, product_code: 'LT-411', name: '1*1', thickness_mm: null, mounting_type: null, box_type_id: null, box_code: null, pieces_per_box_domestic: null, pieces_per_box_export: null, packing_note: null },
    { id: 2, product_code: 'LT-411', name: '1*1 ติดตาข่าย', thickness_mm: null, mounting_type: 'mesh', box_type_id: null, box_code: null, pieces_per_box_domestic: null, pieces_per_box_export: null, packing_note: null },
    { id: 3, product_code: 'LT-428', name: '2*8', thickness_mm: 10, mounting_type: null, box_type_id: null, box_code: null, pieces_per_box_domestic: null, pieces_per_box_export: null, packing_note: null },
    { id: 4, product_code: 'LT-428', name: '2*8 หนา 2 cm.', thickness_mm: 20, mounting_type: null, box_type_id: null, box_code: null, pieces_per_box_domestic: null, pieces_per_box_export: null, packing_note: null },
    { id: 5, product_code: 'LT-W54', name: 'เรือใบ', thickness_mm: null, mounting_type: null, box_type_id: null, box_code: null, pieces_per_box_domestic: null, pieces_per_box_export: null, packing_note: null },
    { id: 6, product_code: 'LT-SP32', name: 'ดอกกุหลาบ', thickness_mm: null, mounting_type: null, box_type_id: 1, box_code: '4*4', pieces_per_box_domestic: 300, pieces_per_box_export: 300, packing_note: null },
    { id: 7, product_code: 'LT-SP33', name: 'ดอกกุหลาบ', thickness_mm: null, mounting_type: null, box_type_id: null, box_code: null, pieces_per_box_domestic: null, pieces_per_box_export: null, packing_note: null },
    { id: 8, product_code: 'LT-SP34', name: 'ดอกกุหลาบ', thickness_mm: null, mounting_type: null, box_type_id: null, box_code: null, pieces_per_box_domestic: null, pieces_per_box_export: null, packing_note: null },
    { id: 9, product_code: 'LT-M0002', name: 'สี่เหลี่ยมด้านไม่เท่า', thickness_mm: null, mounting_type: null, box_type_id: null, box_code: null, pieces_per_box_domestic: null, pieces_per_box_export: null, packing_note: null },
  ];

  const plan = planPackagingImport(rows, products, []);
  assert.equal(plan.boxesToEnsure.length, STANDARD_BOX_SPECS.length);
  assert.equal(plan.toUpdate.length, 8);
  assert.equal(plan.unchanged.length, 1);
  assert.equal(plan.unchanged[0].productId, 6);
  assert.equal(plan.overridesApplied.length, 3);
  assert.equal(plan.invalidRows.length, 0);
  assert.equal(plan.ambiguousRows.length, 0);
  assert.equal(plan.unmatchedRows.length, 0);

  const normal1x1 = plan.toUpdate.find((u) => u.productId === 1)!;
  const mesh1x1 = plan.toUpdate.find((u) => u.productId === 2)!;
  assert.equal(normal1x1.boxCode, '8*8');
  assert.equal(normal1x1.piecesPerBoxDomestic, 1500);
  assert.equal(mesh1x1.boxCode, '13*13');
  assert.equal(mesh1x1.piecesPerBoxDomestic, 1053);

  const thick2x8 = plan.toUpdate.find((u) => u.productId === 4)!;
  assert.equal(thick2x8.piecesPerBoxDomestic, 64);
  assert.equal(thick2x8.boxCode, null);
});
