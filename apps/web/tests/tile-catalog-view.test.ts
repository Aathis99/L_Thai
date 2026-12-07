import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatImageByteSize,
  tileProductImageUrl,
  validateTileImageFile,
} from "../src/lib/image-upload.ts";
import {
  isBodyProductionReady,
  type CatalogBody,
  type CatalogProduct,
  type CatalogProfile,
} from "../src/lib/tile-catalog.ts";
import {
  DEFAULT_CATALOG_FILTERS,
  SHAPE_NONE_FILTER,
  catalogSummaryStats,
  compactSecondaryLine,
  filterAndSortCatalogProducts,
  groupProfilesByBody,
  hasActiveCatalogFilters,
  indexBodiesById,
  normalizeCatalogSearchText,
  productSetupSummary,
} from "../src/lib/tile-catalog-view.ts";

function makeProduct(overrides: Partial<CatalogProduct> = {}): CatalogProduct {
  return {
    id: 1,
    product_code: "LT-411",
    name: "กระเบื้องสี่เหลี่ยมจัตุรัส 1*1",
    shape: "สี่เหลี่ยมจัตุรัส",
    size_1: 1,
    size_2: 1,
    size_unit: "in",
    thickness_mm: null,
    mounting_type: null,
    body_id: null,
    active: true,
    description_raw: "1*1",
    notes: null,
    source_row: 1,
    ...overrides,
  };
}

function makeBody(overrides: Partial<CatalogBody> = {}): CatalogBody {
  return {
    id: 1,
    name: "แบบ 1x1",
    shape: "สี่เหลี่ยมจัตุรัส",
    size_1: 1,
    size_2: 1,
    size_unit: "in",
    thickness_mm: null,
    pieces_per_rack: 50,
    rest_days: 0,
    pieces_per_sqm: 6.45,
    destination: "color",
    ...overrides,
  };
}

function makeProfile(overrides: Partial<CatalogProfile> = {}): CatalogProfile {
  return {
    id: 10,
    body_id: 1,
    width: 1,
    length: 1,
    clay: "แดง",
    clay_type_id: 1,
    clay_color: null,
    clay_color_id: null,
    name: "แบบ 1x1",
    pieces_per_rack: 50,
    rest_days: 3,
    destination: "color",
    pieces_per_sqm: 144,
    active: true,
    ...overrides,
  };
}

test("isBodyProductionReady requires positive pieces_per_rack, pieces_per_sqm, non-negative rest_days, and valid destination", () => {
  assert.equal(isBodyProductionReady(makeBody()), true);
  assert.equal(isBodyProductionReady(makeBody({ rest_days: 3, destination: "kiln" })), true);
  assert.equal(isBodyProductionReady(makeBody({ pieces_per_rack: null })), false);
  assert.equal(isBodyProductionReady(makeBody({ pieces_per_sqm: null })), false);
  assert.equal(isBodyProductionReady(makeBody({ rest_days: null })), false);
  assert.equal(isBodyProductionReady(makeBody({ destination: null })), false);
  assert.equal(isBodyProductionReady(null), false);
});

test("productSetupSummary reads body-level standard rates and formats concise rate summary without clay count", () => {
  const bodiesById = indexBodiesById([
    makeBody({ id: 5, pieces_per_rack: 50, rest_days: 0, pieces_per_sqm: 6.45, destination: "color" }),
    makeBody({ id: 6, pieces_per_rack: 40, rest_days: 2, pieces_per_sqm: 90, destination: "kiln" }),
  ]);
  const emptyProfiles = new Map<number, CatalogProfile[]>();

  const p1 = makeProduct({ id: 1, body_id: 5, active: true });
  const s1 = productSetupSummary(p1, bodiesById, emptyProfiles);
  assert.equal(s1.configured, true);
  assert.equal(s1.piecesPerRack, 50);
  assert.equal(s1.restDays, 0);
  assert.equal(s1.piecesPerSqm, 6.45);
  assert.equal(s1.destination, "color");
  assert.equal(s1.rateSummary, "50/ไม้ · 6.45/ตร.ม.");

  const p2 = makeProduct({ id: 2, body_id: 6, active: false });
  const s2 = productSetupSummary(p2, bodiesById, emptyProfiles);
  assert.equal(s2.configured, true);
  assert.equal(s2.rateSummary, "40/ไม้ · 90/ตร.ม. · พัก 2 วัน");

  const unlinked = makeProduct({ id: 3, body_id: null });
  const s3 = productSetupSummary(unlinked, bodiesById, emptyProfiles);
  assert.equal(s3.configured, false);
  assert.equal(s3.rateSummary, "");

  // Legacy fallback if body exists without rate columns yet but has a ready profile
  const legacyBodies = indexBodiesById([makeBody({ id: 9, pieces_per_rack: null, rest_days: null, pieces_per_sqm: null, destination: null })]);
  const { readyByBody } = groupProfilesByBody([makeProfile({ body_id: 9, pieces_per_rack: 60, rest_days: 0, pieces_per_sqm: 100 })]);
  const sLegacy = productSetupSummary(makeProduct({ id: 4, body_id: 9 }), legacyBodies, readyByBody);
  assert.equal(sLegacy.configured, true);
  assert.equal(sLegacy.rateSummary, "60/ไม้ · 100/ตร.ม.");
});

test("catalogSummaryStats computes KPI totals and shape counts using body-level readiness", () => {
  const products = [
    makeProduct({ id: 1, shape: "สี่เหลี่ยมจัตุรัส", mounting_type: "mesh", body_id: 1, active: true }),
    makeProduct({ id: 2, shape: "สี่เหลี่ยมจัตุรัส", body_id: null, active: true }),
    makeProduct({ id: 3, shape: "สี่เหลี่ยมผืนผ้า", body_id: null, active: false }),
    makeProduct({ id: 4, shape: null, body_id: null, active: true }),
    makeProduct({ id: 5, shape: "  ", body_id: null, active: true }),
  ];
  const bodiesById = indexBodiesById([makeBody({ id: 1 })]);
  const stats = catalogSummaryStats(products, bodiesById, new Map());

  assert.equal(stats.total, 5);
  assert.equal(stats.active, 4);
  assert.equal(stats.inactive, 1);
  assert.equal(stats.mesh, 1);
  assert.equal(stats.configured, 1);
  assert.equal(stats.unconfigured, 4);
  assert.deepEqual(stats.shapes, [
    { value: "สี่เหลี่ยมจัตุรัส", label: "สี่เหลี่ยมจัตุรัส", count: 2 },
    { value: SHAPE_NONE_FILTER, label: "ยังไม่ระบุรูปทรง", count: 2 },
    { value: "สี่เหลี่ยมผืนผ้า", label: "สี่เหลี่ยมผืนผ้า", count: 1 },
  ]);
});

test("filterAndSortCatalogProducts supports smart dimension search, multi-filters, and unit-aware sorting", () => {
  const p1 = makeProduct({ id: 10, product_code: "LT-424", name: "ผืนผ้า 2*4", shape: "สี่เหลี่ยมผืนผ้า", size_1: 2, size_2: 4, mounting_type: "mesh", body_id: 1, notes: "พิเศษขอบมน" });
  const p2 = makeProduct({ id: 2, product_code: "LT-411", name: "จัตุรัส 1*1", shape: "สี่เหลี่ยมจัตุรัส", size_1: 1, size_2: 1, body_id: null, active: false });
  const p3 = makeProduct({ id: 5, product_code: "LT-900", name: "ลายเฉพาะ", shape: null, size_1: 6, size_2: 6, body_id: null, description_raw: "แบบพิเศษโบราณ" });
  const products = [p1, p2, p3];
  const bodiesById = indexBodiesById([makeBody({ id: 1 })]);
  const emptyProfiles = new Map<number, CatalogProfile[]>();

  for (const query of ["2x4", "2*4", "2×4", "2 4", "2 X 4", "#10", "ขอบมน"]) {
    const matched = filterAndSortCatalogProducts(products, bodiesById, emptyProfiles, { ...DEFAULT_CATALOG_FILTERS, search: query });
    assert.deepEqual(matched.map((p) => p.id), [10], `query "${query}" should match p1`);
  }
  assert.equal(normalizeCatalogSearchText("2 × 4"), "2x4");

  assert.deepEqual(
    filterAndSortCatalogProducts(products, bodiesById, emptyProfiles, { ...DEFAULT_CATALOG_FILTERS, shape: SHAPE_NONE_FILTER }).map((p) => p.id),
    [5],
  );
  assert.deepEqual(
    filterAndSortCatalogProducts(products, bodiesById, emptyProfiles, { ...DEFAULT_CATALOG_FILTERS, mounting: "mesh" }).map((p) => p.id),
    [10],
  );
  assert.deepEqual(
    filterAndSortCatalogProducts(products, bodiesById, emptyProfiles, { ...DEFAULT_CATALOG_FILTERS, setup: "configured" }).map((p) => p.id),
    [10],
  );
  assert.deepEqual(
    filterAndSortCatalogProducts(products, bodiesById, emptyProfiles, { ...DEFAULT_CATALOG_FILTERS, setup: "unconfigured" }).map((p) => p.id),
    [2, 5],
  );
  assert.deepEqual(
    filterAndSortCatalogProducts(products, bodiesById, emptyProfiles, { ...DEFAULT_CATALOG_FILTERS, status: "inactive" }).map((p) => p.id),
    [2],
  );
  assert.deepEqual(
    filterAndSortCatalogProducts(products, bodiesById, emptyProfiles, { ...DEFAULT_CATALOG_FILTERS, sort: "code-asc" }).map((p) => p.product_code),
    ["LT-411", "LT-424", "LT-900"],
  );
  const mmTile = makeProduct({ id: 20, size_1: 100, size_2: 100, size_unit: "mm" });
  const inTile = makeProduct({ id: 21, size_1: 6, size_2: 6, size_unit: "in" });
  assert.deepEqual(
    filterAndSortCatalogProducts([inTile, mmTile], bodiesById, emptyProfiles, { ...DEFAULT_CATALOG_FILTERS, sort: "size-asc" }).map((p) => p.id),
    [20, 21],
  );
  assert.equal(hasActiveCatalogFilters(DEFAULT_CATALOG_FILTERS), false);
  assert.equal(hasActiveCatalogFilters({ ...DEFAULT_CATALOG_FILTERS, setup: "configured" }), true);
});

test("compactSecondaryLine hides redundant dimension-only raw descriptions and surfaces notes or extra descriptions", () => {
  assert.equal(compactSecondaryLine(makeProduct({ size_1: 1, size_2: 1, description_raw: "1*1", notes: null })), null);
  assert.equal(compactSecondaryLine(makeProduct({ size_1: 2, size_2: 4, description_raw: "2 x 4", notes: null })), null);
  assert.equal(
    compactSecondaryLine(makeProduct({ description_raw: "รายละเอียดเดิมจากไฟล์", notes: "หมายเหตุจากต้นทาง" })),
    "หมายเหตุจากต้นทาง · รายละเอียดเดิมจากไฟล์",
  );
});

test("catalog image summary, filter, URL cache-busting, and client file validation work cleanly", () => {
  const withImg = makeProduct({ id: 1, has_image: true, image_updated_at: "2026-12-07T08:00:00.000Z" });
  const withoutImg = makeProduct({ id: 2, has_image: false, image_updated_at: null });
  const bodiesById = indexBodiesById([]);
  const emptyProfiles = new Map<number, CatalogProfile[]>();

  const stats = catalogSummaryStats([withImg, withoutImg], bodiesById, emptyProfiles);
  assert.equal(stats.withImage, 1);

  assert.deepEqual(
    filterAndSortCatalogProducts([withImg, withoutImg], bodiesById, emptyProfiles, {
      ...DEFAULT_CATALOG_FILTERS,
      image: "with-image",
    }).map((p) => p.id),
    [1],
  );
  assert.deepEqual(
    filterAndSortCatalogProducts([withImg, withoutImg], bodiesById, emptyProfiles, {
      ...DEFAULT_CATALOG_FILTERS,
      image: "without-image",
    }).map((p) => p.id),
    [2],
  );
  assert.equal(hasActiveCatalogFilters({ ...DEFAULT_CATALOG_FILTERS, image: "with-image" }), true);

  assert.equal(tileProductImageUrl(42), "/api/catalog/products/42/image");
  assert.equal(
    tileProductImageUrl(42, "2026-12-07T08:00:00.000Z"),
    "/api/catalog/products/42/image?v=2026-12-07T08%3A00%3A00.000Z",
  );
  assert.equal(validateTileImageFile({ type: "image/jpeg", size: 1024 }), null);
  assert.match(validateTileImageFile({ type: "image/gif", size: 1024 }) ?? "", /JPEG, PNG และ WebP/);
  assert.match(validateTileImageFile({ type: "image/png", size: 0 }) ?? "", /เลือกไฟล์ภาพ/);
  assert.match(validateTileImageFile({ type: "image/png", size: 26 * 1024 * 1024 }) ?? "", /25 MiB/);
  assert.equal(formatImageByteSize(150 * 1024), "150 KB");
  assert.equal(formatImageByteSize(3 * 1024 * 1024), "3.0 MB");
});
