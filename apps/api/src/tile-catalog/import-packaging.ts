import type pg from 'pg';
import { all, audit, one, transaction } from '../database.js';
import { normalizeTileCode } from './import-images.js';

export interface BoxSpecSeed {
  code: string;
  name: string;
  widthCm: number;
  lengthCm: number;
  heightCm: number;
  note: string | null;
}

export const STANDARD_BOX_SPECS: readonly BoxSpecSeed[] = [
  { code: '4*4', name: 'กล่อง 4*4', widthCm: 30.5, lengthCm: 33.5, heightCm: 12.5, note: 'กล่องมาตรฐาน 4*4' },
  { code: '6*6', name: 'กล่อง 6*6', widthCm: 21.0, lengthCm: 31.7, heightCm: 16.5, note: 'กล่องมาตรฐาน 6*6' },
  { code: '8*8', name: 'กล่อง 8*8', widthCm: 21.2, lengthCm: 36.1, heightCm: 22.0, note: 'กล่องมาตรฐาน 8*8' },
  { code: '12*12', name: 'กล่อง 12*12', widthCm: 25.0, lengthCm: 31.0, heightCm: 32.5, note: 'กล่องมาตรฐาน 12*12' },
  { code: '13*13', name: 'กล่อง 13*13', widthCm: 34.0, lengthCm: 34.0, heightCm: 16.2, note: 'กล่องมาตรฐาน 13*13' },
  { code: '22.5*31.5*20.0', name: 'กล่องสี่เหลี่ยมด้านไม่เท่า', widthCm: 22.5, lengthCm: 31.5, heightCm: 20.0, note: 'กล่องเฉพาะรุ่นสี่เหลี่ยมด้านไม่เท่า' },
];

// User-approved corrections for autofill typos in source Excel (LT-SP32..34 export 301/302/303 -> 300)
const EXPORT_COUNT_OVERRIDES = new Map<string, number>([
  ['LTSP32', 300],
  ['LTSP33', 300],
  ['LTSP34', 300],
]);

export interface ParsedPackagingRow {
  rowNumber: number;
  section: string;
  productCode: string;
  sizeLabel: string;
  rawDomestic: string;
  rawExport: string;
  rawBoxCode: string;
  rawBoxDimensions: string;
  piecesPerBoxDomestic: number | null;
  piecesPerBoxExport: number | null;
  boxCode: string | null;
  packingNote: string | null;
  overrideNote: string | null;
  invalidReason: string | null;
}

export interface CatalogPackagingProductRow {
  id: number;
  product_code: string;
  name: string;
  thickness_mm: number | null;
  mounting_type: string | null;
  box_type_id: number | null;
  box_code: string | null;
  pieces_per_box_domestic: number | null;
  pieces_per_box_export: number | null;
  packing_note: string | null;
}

export interface CatalogBoxTypeRow {
  id: number;
  code: string;
  name: string;
  width_cm: number | null;
  length_cm: number | null;
  height_cm: number | null;
  note: string | null;
  active: boolean;
}

export interface PlannedPackagingItem {
  action: 'update' | 'unchanged';
  rowNumber: number;
  productId: number;
  productCode: string;
  productName: string;
  boxCode: string | null;
  piecesPerBoxDomestic: number | null;
  piecesPerBoxExport: number | null;
  packingNote: string | null;
  overrideNote: string | null;
}

export interface PackagingImportPlan {
  totalRows: number;
  boxesToEnsure: BoxSpecSeed[];
  toUpdate: PlannedPackagingItem[];
  unchanged: PlannedPackagingItem[];
  overridesApplied: Array<{ rowNumber: number; productCode: string; note: string }>;
  invalidRows: Array<{ rowNumber: number; productCode: string; sizeLabel: string; reason: string }>;
  unmatchedRows: Array<{ rowNumber: number; productCode: string; sizeLabel: string; reason: string }>;
  ambiguousRows: Array<{
    rowNumber: number;
    productCode: string;
    sizeLabel: string;
    matchingProducts: Array<{ id: number; productCode: string; name: string }>;
  }>;
  duplicateTargetRows: Array<{ rowNumber: number; productCode: string; sizeLabel: string; productId: number }>;
}

const MISSING_MARKERS = new Set(['', '-', '–', '—', 'nan', 'n/a', 'null']);
const IMPORT_SECTIONS = new Set(['รายละเอียดการบรรจุสินค้า', 'สี่เหลี่ยมด้านไม่เท่า']);

function unescapeCell(raw: string): string {
  return raw
    .replace(/\u00A0/g, ' ')
    .replace(/\\([\\|*_{}[\]()#+\-.!])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSeparatorRow(cells: string[]): boolean {
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell.replace(/\s+/g, '')));
}

function isHeaderOrBlank(cells: string[]): boolean {
  const joined = cells.join(' ').trim();
  if (!joined) return true;
  const first = (cells[0] ?? '').trim();
  if (!first || first.toLowerCase() === 'nan') return true;
  if (first === 'รหัส' || first.startsWith('รายละเอียดการบรรจุสินค้า')) return true;
  return false;
}

function parseCountCell(raw: string, label: string): { value: number | null; note: string | null; error: string | null } {
  const cleaned = raw.trim();
  if (MISSING_MARKERS.has(cleaned.toLowerCase())) {
    return { value: null, note: null, error: null };
  }
  const pureNumeric = cleaned.replace(/,/g, '');
  if (/^\d+$/.test(pureNumeric)) {
    const num = Number(pureNumeric);
    if (!Number.isSafeInteger(num) || num <= 0) {
      return { value: null, note: null, error: `${label}ต้องมากกว่า 0: "${raw}"` };
    }
    return { value: num, note: null, error: null };
  }
  // Descriptive packing rule like "กล่องละ59,58 แผ่น (117 แผ่น/ตรม.)"
  const match = cleaned.match(/(\d+)/);
  if (match) {
    const num = Number(match[1]);
    if (Number.isSafeInteger(num) && num > 0) {
      return { value: num, note: cleaned, error: null };
    }
  }
  return { value: null, note: null, error: `${label}ไม่ถูกต้อง: "${raw}"` };
}

function normalizeBoxCode(rawCode: string, rawDimensions: string): string | null {
  const cleaned = rawCode.replace(/\s+/g, '').replace(/[xX×]/g, '*');
  if (!MISSING_MARKERS.has(cleaned.toLowerCase())) {
    const matched = STANDARD_BOX_SPECS.find((s) => s.code.toLowerCase() === cleaned.toLowerCase());
    if (matched) return matched.code;
  }
  const dim = rawDimensions.replace(/\s+/g, '').replace(/[xX×]/g, '*').replace(/ซม\.?/g, '');
  if (!MISSING_MARKERS.has(dim.toLowerCase())) {
    const matchedByDim = STANDARD_BOX_SPECS.find((s) => {
      const fmt = (n: number) => (Number.isInteger(n) ? `${n}.0` : String(n));
      return `${fmt(s.widthCm)}*${fmt(s.lengthCm)}*${fmt(s.heightCm)}` === dim
        || `${s.widthCm}*${s.lengthCm}*${s.heightCm}` === dim
        || s.code === dim;
    });
    if (matchedByDim) return matchedByDim.code;
  }
  return MISSING_MARKERS.has(cleaned.toLowerCase()) ? null : cleaned;
}

export function parsePackagingMarkdown(markdown: string): ParsedPackagingRow[] {
  const rows: ParsedPackagingRow[] = [];
  const lines = markdown.split(/\r?\n/);
  let currentSection = '';

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('## ')) {
      currentSection = trimmed.slice(3).trim();
      continue;
    }
    if (currentSection && !IMPORT_SECTIONS.has(currentSection)) continue;
    if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) continue;

    const cells = trimmed
      .slice(1, -1)
      .split('|')
      .map((cell) => unescapeCell(cell));
    if (isSeparatorRow(cells) || isHeaderOrBlank(cells)) continue;

    const productCode = cells[0] ?? '';
    const sizeLabel = cells[1] ?? '';
    const rawDomestic = cells[2] ?? '';
    const rawExport = cells[3] ?? '';
    const rawBoxCode = cells[4] ?? '';
    const rawBoxDimensions = cells[5] ?? '';

    const domestic = parseCountCell(rawDomestic, 'จำนวนแผ่น/กล่อง (ในประเทศ)');
    const exp = parseCountCell(rawExport, 'จำนวนแผ่น/กล่อง (นอกประเทศ)');
    const boxCode = normalizeBoxCode(rawBoxCode, rawBoxDimensions);

    const codeKey = normalizeTileCode(productCode);
    let exportValue = exp.value;
    let overrideNote: string | null = null;
    const overrideExport = EXPORT_COUNT_OVERRIDES.get(codeKey);
    if (overrideExport !== undefined && exportValue !== overrideExport) {
      overrideNote = `ปรับค่านอกประเทศจาก ${exportValue ?? '-'} เป็น ${overrideExport} ตามข้อยุติผู้ใช้`;
      exportValue = overrideExport;
    }

    const noteParts: string[] = [];
    if (domestic.note) noteParts.push(`ในประเทศ: ${domestic.note}`);
    if (exp.note) noteParts.push(`นอกประเทศ: ${exp.note}`);
    const packingNote = noteParts.length > 0 ? noteParts.join(' | ') : null;

    const errors = [domestic.error, exp.error].filter((item): item is string => Boolean(item));
    rows.push({
      rowNumber: rows.length + 1,
      section: currentSection || 'รายละเอียดการบรรจุสินค้า',
      productCode,
      sizeLabel,
      rawDomestic,
      rawExport,
      rawBoxCode,
      rawBoxDimensions,
      piecesPerBoxDomestic: domestic.value,
      piecesPerBoxExport: exportValue,
      boxCode,
      packingNote,
      overrideNote,
      invalidReason: errors.length > 0 ? errors.join('; ') : null,
    });
  }

  return rows;
}

function isMeshLabel(sizeLabel: string): boolean {
  return sizeLabel.includes('ติดตาข่าย');
}

function isThick2cmLabel(sizeLabel: string): boolean {
  return /หนา\s*2\s*(?:cm\.?|ซม\.?)/i.test(sizeLabel);
}

function isProductThick2cm(product: CatalogPackagingProductRow): boolean {
  return product.thickness_mm === 20 || /หนา\s*2\s*(?:cm\.?|ซม\.?)/i.test(product.name);
}

function matchProduct(
  row: ParsedPackagingRow,
  productsByCode: Map<string, CatalogPackagingProductRow[]>,
): { product: CatalogPackagingProductRow | null; candidates: CatalogPackagingProductRow[] } {
  const codeKey = normalizeTileCode(row.productCode);
  const byCode = productsByCode.get(codeKey) ?? [];
  if (byCode.length <= 1) {
    return { product: byCode[0] ?? null, candidates: byCode };
  }

  const rowMesh = isMeshLabel(row.sizeLabel);
  const narrowedByMesh = byCode.filter((item) => (item.mounting_type === 'mesh') === rowMesh);
  if (narrowedByMesh.length === 1) {
    return { product: narrowedByMesh[0], candidates: narrowedByMesh };
  }
  const poolAfterMesh = narrowedByMesh.length > 0 ? narrowedByMesh : byCode;

  const rowThick = isThick2cmLabel(row.sizeLabel);
  const narrowedByThick = poolAfterMesh.filter((item) => isProductThick2cm(item) === rowThick);
  if (narrowedByThick.length === 1) {
    return { product: narrowedByThick[0], candidates: narrowedByThick };
  }

  return { product: null, candidates: narrowedByThick.length > 0 ? narrowedByThick : poolAfterMesh };
}

export function planPackagingImport(
  rows: ParsedPackagingRow[],
  products: CatalogPackagingProductRow[],
  existingBoxes: CatalogBoxTypeRow[],
): PackagingImportPlan {
  const productsByCode = new Map<string, CatalogPackagingProductRow[]>();
  for (const product of products) {
    const key = normalizeTileCode(product.product_code);
    const list = productsByCode.get(key) ?? [];
    list.push(product);
    productsByCode.set(key, list);
  }

  const existingBoxCodes = new Set(existingBoxes.map((b) => b.code.trim().toLowerCase()));
  const boxesToEnsure = STANDARD_BOX_SPECS.filter((spec) => !existingBoxCodes.has(spec.code.toLowerCase()));

  const plan: PackagingImportPlan = {
    totalRows: rows.length,
    boxesToEnsure,
    toUpdate: [],
    unchanged: [],
    overridesApplied: [],
    invalidRows: [],
    unmatchedRows: [],
    ambiguousRows: [],
    duplicateTargetRows: [],
  };

  const seenProductIds = new Set<number>();

  for (const row of rows) {
    if (row.overrideNote) {
      plan.overridesApplied.push({ rowNumber: row.rowNumber, productCode: row.productCode, note: row.overrideNote });
    }
    if (row.invalidReason) {
      plan.invalidRows.push({
        rowNumber: row.rowNumber,
        productCode: row.productCode,
        sizeLabel: row.sizeLabel,
        reason: row.invalidReason,
      });
      continue;
    }

    const { product, candidates } = matchProduct(row, productsByCode);
    if (!product) {
      if (candidates.length > 1) {
        plan.ambiguousRows.push({
          rowNumber: row.rowNumber,
          productCode: row.productCode,
          sizeLabel: row.sizeLabel,
          matchingProducts: candidates.map((c) => ({ id: c.id, productCode: c.product_code, name: c.name })),
        });
      } else {
        plan.unmatchedRows.push({
          rowNumber: row.rowNumber,
          productCode: row.productCode,
          sizeLabel: row.sizeLabel,
          reason: 'ไม่พบรหัสสินค้านี้ในทะเบียนกระเบื้อง',
        });
      }
      continue;
    }

    if (seenProductIds.has(product.id)) {
      plan.duplicateTargetRows.push({
        rowNumber: row.rowNumber,
        productCode: row.productCode,
        sizeLabel: row.sizeLabel,
        productId: product.id,
      });
      continue;
    }
    seenProductIds.add(product.id);

    const isSame =
      (product.box_code ?? null) === row.boxCode &&
      (product.pieces_per_box_domestic ?? null) === row.piecesPerBoxDomestic &&
      (product.pieces_per_box_export ?? null) === row.piecesPerBoxExport &&
      (product.packing_note ?? null) === row.packingNote;

    const item: PlannedPackagingItem = {
      action: isSame ? 'unchanged' : 'update',
      rowNumber: row.rowNumber,
      productId: product.id,
      productCode: product.product_code,
      productName: product.name,
      boxCode: row.boxCode,
      piecesPerBoxDomestic: row.piecesPerBoxDomestic,
      piecesPerBoxExport: row.piecesPerBoxExport,
      packingNote: row.packingNote,
      overrideNote: row.overrideNote,
    };
    if (isSame) plan.unchanged.push(item);
    else plan.toUpdate.push(item);
  }

  return plan;
}

export async function loadCatalogPackagingState(pool: pg.Pool) {
  const [dbRow, products, boxes] = await Promise.all([
    one(pool, 'SELECT current_database() AS name'),
    all(
      pool,
      `SELECT p.id, p.product_code, p.name, p.thickness_mm, p.mounting_type,
        p.box_type_id, b.code AS box_code, p.pieces_per_box_domestic, p.pieces_per_box_export, p.packing_note
       FROM tile_products p
       LEFT JOIN box_types b ON b.id = p.box_type_id
       ORDER BY p.id`,
    ),
    all(pool, 'SELECT id, code, name, width_cm, length_cm, height_cm, note, active FROM box_types ORDER BY id'),
  ]);
  return {
    database: String(dbRow?.name ?? ''),
    products: products as CatalogPackagingProductRow[],
    boxes: boxes as CatalogBoxTypeRow[],
  };
}

export async function applyPackagingImport(
  pool: pg.Pool,
  plan: PackagingImportPlan,
  options: { confirmDb: string; actor: string; sourceFile: string },
) {
  return transaction(pool, async (db) => {
    const dbRow = await one(db, 'SELECT current_database() AS name');
    const actualDb = String(dbRow?.name ?? '');
    if (actualDb !== options.confirmDb) {
      throw new Error(`ฐานข้อมูลปลายทางไม่ตรงกัน: ปัจจุบันคือ "${actualDb}" แต่ --confirm-db ระบุ "${options.confirmDb}"`);
    }

    let createdBoxes = 0;
    const boxIdByCode = new Map<string, number>();

    const existingBoxes = await all(db, 'SELECT id, code FROM box_types');
    for (const row of existingBoxes) {
      boxIdByCode.set(String(row.code).trim().toLowerCase(), Number(row.id));
    }

    for (const spec of STANDARD_BOX_SPECS) {
      const key = spec.code.toLowerCase();
      if (!boxIdByCode.has(key)) {
        const inserted = await one(
          db,
          `INSERT INTO box_types(code, name, width_cm, length_cm, height_cm, note, active)
           VALUES($1, $2, $3, $4, $5, $6, true) RETURNING id`,
          [spec.code, spec.name, spec.widthCm, spec.lengthCm, spec.heightCm, spec.note],
        );
        boxIdByCode.set(key, Number(inserted.id));
        createdBoxes += 1;
      }
    }

    let updatedProducts = 0;
    for (const item of plan.toUpdate) {
      const boxTypeId = item.boxCode ? (boxIdByCode.get(item.boxCode.toLowerCase()) ?? null) : null;
      await db.query(
        `UPDATE tile_products
         SET box_type_id = $1, pieces_per_box_domestic = $2, pieces_per_box_export = $3, packing_note = $4
         WHERE id = $5`,
        [boxTypeId, item.piecesPerBoxDomestic, item.piecesPerBoxExport, item.packingNote, item.productId],
      );
      updatedProducts += 1;
    }

    if (createdBoxes > 0 || updatedProducts > 0) {
      await audit(
        db,
        options.actor,
        'นำเข้าข้อมูลการบรรจุและขนาดกล่อง',
        `กล่องใหม่ ${createdBoxes} · อัปเดตสินค้า ${updatedProducts} · คงเดิม ${plan.unchanged.length} (${options.sourceFile})`,
      );
    }

    return {
      database: actualDb,
      createdBoxes,
      updatedProducts,
      unchangedProducts: plan.unchanged.length,
    };
  });
}
