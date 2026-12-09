import type pg from 'pg';
import { all, audit, one, transaction } from '../database.js';
import { saveProductProduction } from './catalog.js';
import { normalizeTileCode } from './import-images.js';

export type ProductionDestination = 'color' | 'kiln';

export interface ParsedProductionRow {
  rowNumber: number;
  productCode: string;
  sizeLabel: string;
  rawPiecesPerRack: string;
  rawPiecesPerSqm: string;
  piecesPerRack: number | null;
  piecesPerSqm: number | null;
  invalidReason: string | null;
}

export interface CatalogProductDetailRow {
  id: number;
  product_code: string;
  name: string;
  shape: string | null;
  size_1: number | null;
  size_2: number | null;
  size_unit: string;
  thickness_mm: number | null;
  mounting_type: string | null;
  body_id: number | null;
  active: boolean;
}

export interface CatalogBodyRow {
  id: number;
  name: string;
  pieces_per_rack: number | null;
  rest_days: number | null;
  pieces_per_sqm: number | null;
  destination: ProductionDestination | null;
}

export interface PlannedProductionSetting {
  action: 'create' | 'update' | 'unchanged';
  rowNumber: number;
  productId: number;
  productCode: string;
  productName: string;
  mountingType: string | null;
  existingBodyId: number | null;
  bodyName: string;
  piecesPerRack: number;
  piecesPerSqm: number;
  restDays: number;
  destination: ProductionDestination;
}

export interface SkippedIncompleteRow {
  rowNumber: number;
  productId: number;
  productCode: string;
  productName: string;
  sizeLabel: string;
  rawPiecesPerRack: string;
  rawPiecesPerSqm: string;
  reason: string;
}

export interface UnmatchedProductionRow {
  rowNumber: number;
  productCode: string;
  sizeLabel: string;
  reason: string;
}

export interface AmbiguousProductionRow {
  rowNumber: number;
  productCode: string;
  sizeLabel: string;
  matchingProducts: Array<{ id: number; productCode: string; name: string; mountingType: string | null; thicknessMm: number | null }>;
}

export interface DuplicateTargetRow {
  rowNumber: number;
  productId: number;
  productCode: string;
  sizeLabel: string;
  firstRowNumber: number;
}

export interface InvalidProductionRow {
  rowNumber: number;
  productCode: string;
  sizeLabel: string;
  rawPiecesPerRack: string;
  rawPiecesPerSqm: string;
  reason: string;
}

export interface ProductionSettingsImportPlan {
  totalRows: number;
  restDays: number;
  destination: ProductionDestination;
  toCreate: PlannedProductionSetting[];
  toUpdate: PlannedProductionSetting[];
  unchanged: PlannedProductionSetting[];
  skippedIncomplete: SkippedIncompleteRow[];
  invalidRows: InvalidProductionRow[];
  unmatchedRows: UnmatchedProductionRow[];
  ambiguousRows: AmbiguousProductionRow[];
  duplicateTargetRows: DuplicateTargetRow[];
}

export interface ProductionSettingsImportResult {
  database: string;
  createdCount: number;
  updatedCount: number;
  unchangedCount: number;
  skippedIncompleteCount: number;
  totalConfiguredTargets: number;
}

const MISSING_MARKERS = new Set(['', '-', '–', '—', 'nan', 'null', 'n/a']);

function unescapeCell(raw: string): string {
  return raw
    .replace(/\u00a0/g, ' ')
    .replace(/\\([*_])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSeparatorRow(cells: string[]): boolean {
  return cells.every((cell) => /^:?-{2,}:?$/.test(cell));
}

function isIgnorableHeaderOrBlank(cells: string[]): boolean {
  if (cells.length < 4) return true;
  if (cells.every((cell) => /^unnamed:\s*\d+$/i.test(cell))) return true;
  if (cells.every((cell) => MISSING_MARKERS.has(cell.toLowerCase()))) return true;
  if (cells[0] === 'รหัส' && cells[1].includes('ขนาด')) return true;
  return false;
}

function parseOptionalPositiveInt(raw: string): { value: number | null; error: string | null } {
  const cleaned = raw.replace(/,/g, '').trim();
  if (MISSING_MARKERS.has(cleaned.toLowerCase())) return { value: null, error: null };
  const value = Number(cleaned);
  if (!Number.isInteger(value) || value <= 0) {
    return { value: null, error: `จำนวนแผ่นต่อไม้ไม่ถูกต้อง: "${raw}"` };
  }
  return { value, error: null };
}

function parseOptionalPositiveNumber(raw: string): { value: number | null; error: string | null } {
  const cleaned = raw.replace(/,/g, '').trim();
  if (MISSING_MARKERS.has(cleaned.toLowerCase())) return { value: null, error: null };
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0) {
    return { value: null, error: `จำนวนแผ่นต่อ ตร.ม. ไม่ถูกต้อง: "${raw}"` };
  }
  return { value, error: null };
}

export function parseProductionSettingsMarkdown(markdown: string): ParsedProductionRow[] {
  const rows: ParsedProductionRow[] = [];
  const lines = markdown.split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) continue;
    const cells = trimmed
      .slice(1, -1)
      .split('|')
      .map((cell) => unescapeCell(cell));

    if (isSeparatorRow(cells) || isIgnorableHeaderOrBlank(cells)) continue;

    const [productCode, sizeLabel, rawPiecesPerRack, rawPiecesPerSqm] = cells;
    const rack = parseOptionalPositiveInt(rawPiecesPerRack);
    const sqm = parseOptionalPositiveNumber(rawPiecesPerSqm);
    const errors = [rack.error, sqm.error].filter((item): item is string => Boolean(item));

    rows.push({
      rowNumber: rows.length + 1,
      productCode,
      sizeLabel,
      rawPiecesPerRack,
      rawPiecesPerSqm,
      piecesPerRack: rack.value,
      piecesPerSqm: sqm.value,
      invalidReason: errors.length > 0 ? errors.join('; ') : null,
    });
  }

  return rows;
}

export function formatProductionBodyName(
  product: Pick<CatalogProductDetailRow, 'product_code' | 'name' | 'mounting_type'>,
): string {
  const base = `${product.product_code} · ${product.name}`;
  if (product.mounting_type === 'mesh' && !product.name.includes('ติดตาข่าย')) {
    return `${base} (ติดตาข่าย)`;
  }
  return base;
}

function isMeshLabel(sizeLabel: string): boolean {
  return sizeLabel.includes('ติดตาข่าย');
}

function isThick2cmLabel(sizeLabel: string): boolean {
  return /หนา\s*2\s*(?:cm\.?|ซม\.?)/i.test(sizeLabel);
}

function isProductThick2cm(product: CatalogProductDetailRow): boolean {
  return product.thickness_mm === 20 || /หนา\s*2\s*(?:cm\.?|ซม\.?)/i.test(product.name);
}

function matchProduct(
  row: ParsedProductionRow,
  productsByCode: Map<string, CatalogProductDetailRow[]>,
): { product: CatalogProductDetailRow | null; candidates: CatalogProductDetailRow[] } {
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

export function planProductionSettingsImport(
  rows: ParsedProductionRow[],
  products: CatalogProductDetailRow[],
  bodies: CatalogBodyRow[],
  options?: {
    restDays?: number;
    destination?: ProductionDestination;
  },
): ProductionSettingsImportPlan {
  const restDays = options?.restDays ?? 0;
  const destination: ProductionDestination = options?.destination ?? 'color';
  if (!Number.isInteger(restDays) || restDays < 0) {
    throw new Error('จำนวนวันพักต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป');
  }
  if (destination !== 'color' && destination !== 'kiln') {
    throw new Error('ปลายทางเบิกต้องเป็น color หรือ kiln');
  }

  const productsByCode = new Map<string, CatalogProductDetailRow[]>();
  for (const product of products) {
    const key = normalizeTileCode(product.product_code);
    const list = productsByCode.get(key) ?? [];
    list.push(product);
    productsByCode.set(key, list);
  }

  const bodiesById = new Map<number, CatalogBodyRow>();
  for (const body of bodies) {
    bodiesById.set(body.id, body);
  }

  const seenProductRows = new Map<number, number>();
  const toCreate: PlannedProductionSetting[] = [];
  const toUpdate: PlannedProductionSetting[] = [];
  const unchanged: PlannedProductionSetting[] = [];
  const skippedIncomplete: SkippedIncompleteRow[] = [];
  const invalidRows: InvalidProductionRow[] = [];
  const unmatchedRows: UnmatchedProductionRow[] = [];
  const ambiguousRows: AmbiguousProductionRow[] = [];
  const duplicateTargetRows: DuplicateTargetRow[] = [];

  for (const row of rows) {
    const { product, candidates } = matchProduct(row, productsByCode);
    if (!product) {
      if (candidates.length === 0) {
        unmatchedRows.push({
          rowNumber: row.rowNumber,
          productCode: row.productCode,
          sizeLabel: row.sizeLabel,
          reason: 'ไม่พบรหัสสินค้านี้ในทะเบียนกระเบื้อง',
        });
      } else {
        ambiguousRows.push({
          rowNumber: row.rowNumber,
          productCode: row.productCode,
          sizeLabel: row.sizeLabel,
          matchingProducts: candidates.map((item) => ({
            id: item.id,
            productCode: item.product_code,
            name: item.name,
            mountingType: item.mounting_type,
            thicknessMm: item.thickness_mm,
          })),
        });
      }
      continue;
    }

    const previousRowNumber = seenProductRows.get(product.id);
    if (previousRowNumber !== undefined) {
      duplicateTargetRows.push({
        rowNumber: row.rowNumber,
        productId: product.id,
        productCode: product.product_code,
        sizeLabel: row.sizeLabel,
        firstRowNumber: previousRowNumber,
      });
      continue;
    }
    seenProductRows.set(product.id, row.rowNumber);

    if (row.invalidReason) {
      invalidRows.push({
        rowNumber: row.rowNumber,
        productCode: row.productCode,
        sizeLabel: row.sizeLabel,
        rawPiecesPerRack: row.rawPiecesPerRack,
        rawPiecesPerSqm: row.rawPiecesPerSqm,
        reason: row.invalidReason,
      });
      continue;
    }

    if (row.piecesPerRack === null || row.piecesPerSqm === null) {
      const missingFields: string[] = [];
      if (row.piecesPerRack === null) missingFields.push('จำนวนแผ่นต่อไม้');
      if (row.piecesPerSqm === null) missingFields.push('จำนวนแผ่นต่อ ตร.ม.');
      skippedIncomplete.push({
        rowNumber: row.rowNumber,
        productId: product.id,
        productCode: product.product_code,
        productName: product.name,
        sizeLabel: row.sizeLabel,
        rawPiecesPerRack: row.rawPiecesPerRack,
        rawPiecesPerSqm: row.rawPiecesPerSqm,
        reason: `ข้อมูลไม่ครบ (${missingFields.join(', ')})`,
      });
      continue;
    }

    const existingBody = product.body_id != null ? bodiesById.get(product.body_id) ?? null : null;
    const baseItem = {
      rowNumber: row.rowNumber,
      productId: product.id,
      productCode: product.product_code,
      productName: product.name,
      mountingType: product.mounting_type,
      existingBodyId: existingBody?.id ?? null,
      bodyName: existingBody ? existingBody.name : formatProductionBodyName(product),
      piecesPerRack: row.piecesPerRack,
      piecesPerSqm: row.piecesPerSqm,
      restDays,
      destination,
    };

    if (
      existingBody &&
      existingBody.pieces_per_rack === row.piecesPerRack &&
      existingBody.pieces_per_sqm === row.piecesPerSqm &&
      existingBody.rest_days === restDays &&
      existingBody.destination === destination
    ) {
      unchanged.push({ action: 'unchanged', ...baseItem });
    } else if (existingBody) {
      toUpdate.push({ action: 'update', ...baseItem });
    } else {
      toCreate.push({ action: 'create', ...baseItem });
    }
  }

  return {
    totalRows: rows.length,
    restDays,
    destination,
    toCreate,
    toUpdate,
    unchanged,
    skippedIncomplete,
    invalidRows,
    unmatchedRows,
    ambiguousRows,
    duplicateTargetRows,
  };
}

export async function loadCatalogProductionState(pool: pg.Pool): Promise<{
  products: CatalogProductDetailRow[];
  bodies: CatalogBodyRow[];
}> {
  const [productRows, bodyRows] = await Promise.all([
    all(
      pool,
      `SELECT id, product_code, name, shape, size_1, size_2, size_unit, thickness_mm, mounting_type, body_id, active
       FROM tile_products ORDER BY id`,
    ),
    all(
      pool,
      `SELECT id, name, pieces_per_rack, rest_days, pieces_per_sqm, destination
       FROM tile_bodies ORDER BY id`,
    ),
  ]);

  return {
    products: productRows.map((row) => ({
      id: Number(row.id),
      product_code: String(row.product_code),
      name: String(row.name),
      shape: row.shape == null ? null : String(row.shape),
      size_1: row.size_1 == null ? null : Number(row.size_1),
      size_2: row.size_2 == null ? null : Number(row.size_2),
      size_unit: String(row.size_unit ?? 'in'),
      thickness_mm: row.thickness_mm == null ? null : Number(row.thickness_mm),
      mounting_type: row.mounting_type == null ? null : String(row.mounting_type),
      body_id: row.body_id == null ? null : Number(row.body_id),
      active: Boolean(row.active),
    })),
    bodies: bodyRows.map((row) => ({
      id: Number(row.id),
      name: String(row.name),
      pieces_per_rack: row.pieces_per_rack == null ? null : Number(row.pieces_per_rack),
      rest_days: row.rest_days == null ? null : Number(row.rest_days),
      pieces_per_sqm: row.pieces_per_sqm == null ? null : Number(row.pieces_per_sqm),
      destination:
        row.destination === 'color' || row.destination === 'kiln'
          ? (row.destination as ProductionDestination)
          : null,
    })),
  };
}

export async function applyProductionSettingsImport(
  pool: pg.Pool,
  plan: ProductionSettingsImportPlan,
  options: {
    actor: string;
    confirmDb: string;
  },
): Promise<ProductionSettingsImportResult> {
  const actor = options.actor.trim() || 'system-import';
  const confirmDb = options.confirmDb.trim();
  if (!confirmDb) {
    throw new Error('โหมด --apply ต้องระบุ --confirm-db <ชื่อฐานข้อมูล> เพื่อป้องกันการเขียนผิดฐาน');
  }

  const targetCheck = await one(
    pool,
    `SELECT current_database() AS db,
            to_regclass('tile_bodies')::text AS bodies_table,
            EXISTS(
              SELECT 1 FROM pg_attribute
              WHERE attrelid = to_regclass('tile_bodies')
                AND attname = 'pieces_per_rack'
                AND NOT attisdropped
            ) AS has_rate_cols`,
  );
  const currentDb = String(targetCheck?.db ?? '');
  if (currentDb !== confirmDb) {
    throw new Error(`ฐานข้อมูลเป้าหมายคือ "${currentDb}" ไม่ตรงกับ --confirm-db "${confirmDb}" (ยกเลิกเพื่อความปลอดภัย)`);
  }
  if (!targetCheck?.bodies_table || !targetCheck?.has_rate_cols) {
    throw new Error(`ฐานข้อมูล "${currentDb}" ยังไม่มีคอลัมน์ค่าผลิตบน tile_bodies กรุณารัน migration ก่อน`);
  }

  const blockers: string[] = [];
  if (plan.invalidRows.length > 0) blockers.push(`ตัวเลขไม่ถูกต้อง ${plan.invalidRows.length} แถว`);
  if (plan.unmatchedRows.length > 0) blockers.push(`ไม่พบในทะเบียน ${plan.unmatchedRows.length} แถว`);
  if (plan.ambiguousRows.length > 0) blockers.push(`รหัสซ้ำจับคู่ไม่ได้ ${plan.ambiguousRows.length} แถว`);
  if (plan.duplicateTargetRows.length > 0) blockers.push(`ซ้ำสินค้าเดียวกันในไฟล์ ${plan.duplicateTargetRows.length} แถว`);
  if (blockers.length > 0) {
    throw new Error(`พบรายการที่ต้องตรวจสอบก่อนนำเข้า: ${blockers.join(', ')}`);
  }

  const changes = [...plan.toCreate, ...plan.toUpdate];
  if (changes.length > 0) {
    await transaction(pool, async (db) => {
      for (const item of changes) {
        await saveProductProduction(db, item.productId, {
          expected_body_id: item.existingBodyId,
          body_id: item.existingBodyId,
          new_body_name: item.bodyName,
          production: {
            pieces_per_rack: item.piecesPerRack,
            rest_days: item.restDays,
            pieces_per_sqm: item.piecesPerSqm,
            destination: item.destination,
          },
        });
      }

      const summaryParts = [
        `สร้างใหม่ ${plan.toCreate.length} รายการ`,
        `อัปเดต ${plan.toUpdate.length} รายการ`,
        `คงเดิม ${plan.unchanged.length} รายการ`,
        `ข้ามไม่ครบ ${plan.skippedIncomplete.length} รายการ`,
        `วันพัก ${plan.restDays} วัน`,
        `ปลายทาง ${plan.destination === 'color' ? 'ชุบ/เคลือบสี' : 'เข้าเตา (บรีส)'}`,
      ];
      await audit(db, actor, 'นำเข้าตั้งค่าผลิตกระเบื้องแบบชุด', summaryParts.join(', '));
    });
  }

  return {
    database: currentDb,
    createdCount: plan.toCreate.length,
    updatedCount: plan.toUpdate.length,
    unchangedCount: plan.unchanged.length,
    skippedIncompleteCount: plan.skippedIncomplete.length,
    totalConfiguredTargets: plan.toCreate.length + plan.toUpdate.length + plan.unchanged.length,
  };
}
