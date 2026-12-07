import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';
import type pg from 'pg';
import { all, audit, one, transaction } from '../database.js';
import { deleteTileProductImage, encodeTileProductImage, saveTileProductImage } from './images.js';

export interface ScannedTileImageFile {
  fullPath: string;
  relativePath: string;
  folder: string;
  fileName: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  bytes: number;
  sha256: string;
}

export interface CatalogProductRow {
  id: number;
  product_code: string;
  name: string;
  active: boolean;
}

export interface ParsedTileImageFilename {
  rawCode: string;
  normalizedCode: string;
  isCopy: boolean;
  variant: string;
}

export interface PlannedTileImageSelection {
  productId: number;
  productCode: string;
  productName: string;
  fullPath: string;
  relativePath: string;
  folder: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  bytes: number;
  sha256: string;
  alternatives: string[];
}

export interface SkippedDuplicateFile {
  relativePath: string;
  selectedPath: string;
  productCode: string;
  sameContent: boolean;
  reason: string;
}

export interface UnmatchedImageFile {
  relativePath: string;
  parsedCode: string;
  reason: string;
}

export interface AmbiguousProductMatch {
  relativePath: string;
  parsedCode: string;
  matchingProducts: Array<{ id: number; productCode: string; name: string }>;
}

export interface TileImageImportPlan {
  totalFiles: number;
  selected: PlannedTileImageSelection[];
  skippedDuplicates: SkippedDuplicateFile[];
  unmatchedFiles: UnmatchedImageFile[];
  ambiguousProducts: AmbiguousProductMatch[];
  productsWithoutImage: Array<{ id: number; productCode: string; name: string }>;
}

export interface TileImageImportResult {
  database: string;
  importedCount: number;
  clearedCount: number;
  skippedDuplicateCount: number;
  unmatchedFileCount: number;
  ambiguousProductCount: number;
  productsWithoutImageCount: number;
  totalSourceBytes: number;
  totalEncodedBytes: number;
  maxEncodedBytes: number;
  averageEncodedBytes: number;
}

const MIME_BY_EXT: Record<string, 'image/jpeg' | 'image/png' | 'image/webp'> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const FOLDER_PRIORITY: Record<string, number> = {
  'special collection': 0,
  'glass glazed wall tile': 1,
  'glazed wall tile': 2,
  'unglazed wall tile': 3,
};

const PREFERRED_VARIANT = 'white blue green';

export function normalizeTileCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function parseTileImageFilename(fileName: string): ParsedTileImageFilename {
  const withoutExt = fileName.slice(0, fileName.length - extname(fileName).length).trim();
  const copyMatch = withoutExt.match(/^(.*?)\s*\(\d+\)\s*$/);
  const isCopy = Boolean(copyMatch);
  const base = (copyMatch ? copyMatch[1] : withoutExt).trim();

  const codeMatch = base.match(/^(LT[\s-]*[A-Z]*[\s-]*\d+(?:[A-Z](?=$|[\s_-]))?)(.*)$/i);
  if (codeMatch) {
    const rawCode = codeMatch[1].trim();
    const variant = codeMatch[2].trim();
    return {
      rawCode,
      normalizedCode: normalizeTileCode(rawCode),
      isCopy,
      variant,
    };
  }

  return {
    rawCode: base,
    normalizedCode: normalizeTileCode(base),
    isCopy,
    variant: '',
  };
}

function folderRank(folder: string): number {
  const key = normalizeText(folder);
  return key in FOLDER_PRIORITY ? FOLDER_PRIORITY[key] : 4;
}

function variantRank(variant: string): number {
  const normalized = normalizeText(variant);
  if (!normalized) return 0;
  if (normalized === PREFERRED_VARIANT) return 1;
  return 2;
}

interface CandidateEntry {
  file: ScannedTileImageFile;
  parsed: ParsedTileImageFilename;
}

function compareCandidates(a: CandidateEntry, b: CandidateEntry): number {
  const folderDiff = folderRank(a.file.folder) - folderRank(b.file.folder);
  if (folderDiff !== 0) return folderDiff;

  const copyDiff = Number(a.parsed.isCopy) - Number(b.parsed.isCopy);
  if (copyDiff !== 0) return copyDiff;

  const variantDiff = variantRank(a.parsed.variant) - variantRank(b.parsed.variant);
  if (variantDiff !== 0) return variantDiff;

  return a.file.relativePath.localeCompare(b.file.relativePath, 'en');
}

function describeSkipReason(winner: CandidateEntry, skipped: CandidateEntry): string {
  if (winner.file.sha256 === skipped.file.sha256) {
    return 'ไฟล์ซ้ำเนื้อหาเดียวกัน 100%';
  }
  if (skipped.parsed.isCopy && !winner.parsed.isCopy) {
    return 'ไฟล์สำเนา (2)';
  }
  if (folderRank(winner.file.folder) < folderRank(skipped.file.folder)) {
    return `ใช้ภาพจากโฟลเดอร์ ${winner.file.folder} เป็นหลักแทน ${skipped.file.folder}`;
  }
  if (variantRank(winner.parsed.variant) < variantRank(skipped.parsed.variant)) {
    return `เลือกภาพตัวแทน (${winner.parsed.variant || 'ไฟล์หลัก'})`;
  }
  return 'มีไฟล์หลักที่เลือกไว้แล้ว';
}

export async function scanTileImageDirectory(rootDir: string): Promise<ScannedTileImageFile[]> {
  const results: ScannedTileImageFile[] = [];

  async function walk(currentDir: string): Promise<void> {
    const entries = await readdir(currentDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name, 'en'));
    for (const entry of entries) {
      const fullPath = join(currentDir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
        continue;
      }
      if (!entry.isFile()) continue;
      const contentType = MIME_BY_EXT[extname(entry.name).toLowerCase()];
      if (!contentType) continue;
      const relativePath = relative(rootDir, fullPath);
      const parts = relativePath.split(sep);
      const folder = parts.length > 1 ? parts[0] : '';
      const buffer = await readFile(fullPath);
      const sha256 = createHash('sha256').update(buffer).digest('hex');
      results.push({
        fullPath,
        relativePath,
        folder,
        fileName: entry.name,
        contentType,
        bytes: buffer.length,
        sha256,
      });
    }
  }

  await walk(rootDir);
  return results;
}

export function planTileImageImport(
  files: ScannedTileImageFile[],
  products: CatalogProductRow[],
): TileImageImportPlan {
  const productsByCode = new Map<string, CatalogProductRow[]>();
  for (const product of products) {
    const key = normalizeTileCode(product.product_code);
    const list = productsByCode.get(key) ?? [];
    list.push(product);
    productsByCode.set(key, list);
  }

  const groupedByProductId = new Map<number, { product: CatalogProductRow; candidates: CandidateEntry[] }>();
  const unmatchedFiles: UnmatchedImageFile[] = [];
  const ambiguousProducts: AmbiguousProductMatch[] = [];

  for (const file of files) {
    const parsed = parseTileImageFilename(file.fileName);
    const matches = productsByCode.get(parsed.normalizedCode) ?? [];

    if (matches.length === 0) {
      unmatchedFiles.push({
        relativePath: file.relativePath,
        parsedCode: parsed.rawCode,
        reason: 'ไม่พบรหัสสินค้านี้ในทะเบียนกระเบื้อง',
      });
      continue;
    }

    if (matches.length > 1) {
      ambiguousProducts.push({
        relativePath: file.relativePath,
        parsedCode: parsed.rawCode,
        matchingProducts: matches.map((m) => ({ id: m.id, productCode: m.product_code, name: m.name })),
      });
      continue;
    }

    const product = matches[0];
    const bucket = groupedByProductId.get(product.id) ?? { product, candidates: [] };
    bucket.candidates.push({ file, parsed });
    groupedByProductId.set(product.id, bucket);
  }

  const selected: PlannedTileImageSelection[] = [];
  const skippedDuplicates: SkippedDuplicateFile[] = [];

  for (const { product, candidates } of groupedByProductId.values()) {
    candidates.sort(compareCandidates);
    const [winner, ...rest] = candidates;
    selected.push({
      productId: product.id,
      productCode: product.product_code,
      productName: product.name,
      fullPath: winner.file.fullPath,
      relativePath: winner.file.relativePath,
      folder: winner.file.folder,
      contentType: winner.file.contentType,
      bytes: winner.file.bytes,
      sha256: winner.file.sha256,
      alternatives: rest.map((entry) => entry.file.relativePath),
    });
    for (const skipped of rest) {
      skippedDuplicates.push({
        relativePath: skipped.file.relativePath,
        selectedPath: winner.file.relativePath,
        productCode: product.product_code,
        sameContent: winner.file.sha256 === skipped.file.sha256,
        reason: describeSkipReason(winner, skipped),
      });
    }
  }

  selected.sort((a, b) => a.productId - b.productId);
  skippedDuplicates.sort((a, b) => a.productCode.localeCompare(b.productCode, 'en') || a.relativePath.localeCompare(b.relativePath, 'en'));
  unmatchedFiles.sort((a, b) => a.relativePath.localeCompare(b.relativePath, 'en'));
  ambiguousProducts.sort((a, b) => a.relativePath.localeCompare(b.relativePath, 'en'));

  const selectedIds = new Set(selected.map((item) => item.productId));
  const productsWithoutImage = products
    .filter((product) => !selectedIds.has(product.id))
    .sort((a, b) => a.id - b.id)
    .map((product) => ({ id: product.id, productCode: product.product_code, name: product.name }));

  return {
    totalFiles: files.length,
    selected,
    skippedDuplicates,
    unmatchedFiles,
    ambiguousProducts,
    productsWithoutImage,
  };
}

export async function loadCatalogProducts(pool: pg.Pool): Promise<CatalogProductRow[]> {
  const rows = await all(
    pool,
    'SELECT id, product_code, name, active FROM tile_products ORDER BY id',
  );
  return rows.map((row) => ({
    id: Number(row.id),
    product_code: String(row.product_code),
    name: String(row.name),
    active: Boolean(row.active),
  }));
}

export async function applyTileImageImport(
  pool: pg.Pool,
  plan: TileImageImportPlan,
  options: {
    actor: string;
    confirmDb: string;
    clearProductIds?: number[];
  },
): Promise<TileImageImportResult> {
  const actor = options.actor.trim() || 'system-import';
  const confirmDb = options.confirmDb.trim();
  if (!confirmDb) {
    throw new Error('โหมด --apply ต้องระบุ --confirm-db <ชื่อฐานข้อมูล> เพื่อป้องกันการเขียนผิดฐาน');
  }

  const targetCheck = await one(
    pool,
    `SELECT current_database() AS db, to_regclass('tile_product_images')::text AS image_table`,
  );
  const currentDb = String(targetCheck?.db ?? '');
  if (currentDb !== confirmDb) {
    throw new Error(`ฐานข้อมูลเป้าหมายคือ "${currentDb}" ไม่ตรงกับ --confirm-db "${confirmDb}" (ยกเลิกเพื่อความปลอดภัย)`);
  }
  if (!targetCheck?.image_table) {
    throw new Error(`ฐานข้อมูล "${currentDb}" ยังไม่มีตาราง tile_product_images กรุณารัน migration ก่อน`);
  }

  const clearIds = Array.from(new Set(options.clearProductIds ?? [])).filter(
    (id) => Number.isSafeInteger(id) && id > 0,
  );

  // Encode all images outside the DB transaction so sharp CPU work never holds DB locks.
  const encodedItems: Array<{ productId: number; sourceBytes: number; webpBytes: Buffer }> = [];
  let totalSourceBytes = 0;
  let totalEncodedBytes = 0;
  let maxEncodedBytes = 0;

  for (const item of plan.selected) {
    const rawBytes = await readFile(item.fullPath);
    const webpBytes = await encodeTileProductImage(rawBytes, item.contentType);
    encodedItems.push({ productId: item.productId, sourceBytes: rawBytes.length, webpBytes });
    totalSourceBytes += rawBytes.length;
    totalEncodedBytes += webpBytes.length;
    if (webpBytes.length > maxEncodedBytes) maxEncodedBytes = webpBytes.length;
  }

  const selectedIdSet = new Set(encodedItems.map((item) => item.productId));
  const idsToClearOnly = clearIds.filter((id) => !selectedIdSet.has(id));

  let clearedCount = 0;
  await transaction(pool, async (db) => {
    for (const id of idsToClearOnly) {
      if (await deleteTileProductImage(db, id)) clearedCount += 1;
    }
    for (const item of encodedItems) {
      await saveTileProductImage(db, item.productId, item.webpBytes);
    }
    const summaryParts = [`นำเข้า ${encodedItems.length} รายการ`];
    if (clearedCount > 0) summaryParts.push(`ล้างภาพทดสอบ ${clearedCount} รายการ`);
    await audit(db, actor, 'นำเข้ารูปภาพกระเบื้องแบบชุด', summaryParts.join(', '));
  });

  return {
    database: currentDb,
    importedCount: encodedItems.length,
    clearedCount,
    skippedDuplicateCount: plan.skippedDuplicates.length,
    unmatchedFileCount: plan.unmatchedFiles.length,
    ambiguousProductCount: plan.ambiguousProducts.length,
    productsWithoutImageCount: plan.productsWithoutImage.length,
    totalSourceBytes,
    totalEncodedBytes,
    maxEncodedBytes,
    averageEncodedBytes: encodedItems.length > 0 ? Math.round(totalEncodedBytes / encodedItems.length) : 0,
  };
}
