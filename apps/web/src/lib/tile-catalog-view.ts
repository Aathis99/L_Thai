import { count, type Destination } from "./pressing.ts";
import {
  geometryLabel,
  isBodyProductionReady,
  readyProductionProfiles,
  type CatalogBody,
  type CatalogProduct,
  type CatalogProfile,
} from "./tile-catalog.ts";

export const SHAPE_NONE_FILTER = "__none__";

export type CatalogMountingFilter = "" | "mesh" | "standard";
export type CatalogSetupFilter = "" | "configured" | "unconfigured";
export type CatalogStatusFilter = "" | "active" | "inactive";
export type CatalogImageFilter = "" | "with-image" | "without-image";
export type CatalogSortOption = "id-asc" | "code-asc" | "name-asc" | "size-asc";

export interface CatalogFilterState {
  search: string;
  shape: string;
  mounting: CatalogMountingFilter;
  setup: CatalogSetupFilter;
  status: CatalogStatusFilter;
  image?: CatalogImageFilter;
  sort: CatalogSortOption;
}

export const DEFAULT_CATALOG_FILTERS: CatalogFilterState = {
  search: "",
  shape: "",
  mounting: "",
  setup: "",
  status: "",
  image: "",
  sort: "id-asc",
};

export interface CatalogProfileGroups {
  allByBody: Map<number, CatalogProfile[]>;
  readyByBody: Map<number, CatalogProfile[]>;
}

export interface ProductSetupSummary {
  configured: boolean;
  piecesPerRack: number | null;
  restDays: number | null;
  piecesPerSqm: number | null;
  destination: Destination | null;
  recommendBisque: boolean;
  rateSummary: string;
}

export interface CatalogShapeBucket {
  value: string;
  label: string;
  count: number;
}

export interface CatalogSummaryStats {
  total: number;
  active: number;
  inactive: number;
  mesh: number;
  configured: number;
  unconfigured: number;
  withImage: number;
  shapes: CatalogShapeBucket[];
}

export function indexBodiesById(bodies: readonly CatalogBody[]): Map<number, CatalogBody> {
  const map = new Map<number, CatalogBody>();
  for (const body of bodies) {
    map.set(body.id, body);
  }
  return map;
}

export function groupProfilesByBody(profiles: readonly CatalogProfile[]): CatalogProfileGroups {
  const allByBody = new Map<number, CatalogProfile[]>();
  const readyByBody = new Map<number, CatalogProfile[]>();
  const readyIds = new Set(readyProductionProfiles(profiles).map((profile) => profile.id));

  for (const profile of profiles) {
    if (profile.body_id == null) continue;
    const existingAll = allByBody.get(profile.body_id);
    if (existingAll) existingAll.push(profile);
    else allByBody.set(profile.body_id, [profile]);

    if (readyIds.has(profile.id)) {
      const existingReady = readyByBody.get(profile.body_id);
      if (existingReady) existingReady.push(profile);
      else readyByBody.set(profile.body_id, [profile]);
    }
  }

  return { allByBody, readyByBody };
}

function formatRateSummary(piecesPerRack: number, piecesPerSqm: number, restDays: number): string {
  const parts = [`${count(piecesPerRack)}/ไม้`, `${count(piecesPerSqm)}/ตร.ม.`];
  if (restDays > 0) parts.push(`พัก ${count(restDays)} วัน`);
  return parts.join(" · ");
}

function hasConfiguredProduction(
  product: CatalogProduct,
  bodiesById: ReadonlyMap<number, CatalogBody>,
  readyByBody: ReadonlyMap<number, readonly CatalogProfile[]>,
): boolean {
  if (product.body_id == null) return false;
  if (isBodyProductionReady(bodiesById.get(product.body_id))) return true;
  return (readyByBody.get(product.body_id)?.length ?? 0) > 0;
}

export function productSetupSummary(
  product: CatalogProduct,
  bodiesById: ReadonlyMap<number, CatalogBody>,
  readyByBody: ReadonlyMap<number, readonly CatalogProfile[]>,
): ProductSetupSummary {
  if (product.body_id == null) {
    return {
      configured: false,
      piecesPerRack: null,
      restDays: null,
      piecesPerSqm: null,
      destination: null,
      recommendBisque: false,
      rateSummary: "",
    };
  }

  const body = bodiesById.get(product.body_id);
  if (isBodyProductionReady(body)) {
    return {
      configured: true,
      piecesPerRack: body.pieces_per_rack,
      restDays: body.rest_days,
      piecesPerSqm: body.pieces_per_sqm,
      destination: body.destination,
      recommendBisque: Boolean(body.recommend_bisque),
      rateSummary: formatRateSummary(body.pieces_per_rack, body.pieces_per_sqm, body.rest_days),
    };
  }

  const fallback = readyByBody.get(product.body_id)?.[0];
  if (fallback && fallback.pieces_per_sqm != null) {
    return {
      configured: true,
      piecesPerRack: fallback.pieces_per_rack,
      restDays: fallback.rest_days,
      piecesPerSqm: fallback.pieces_per_sqm,
      destination: fallback.destination,
      recommendBisque: Boolean(body?.recommend_bisque),
      rateSummary: formatRateSummary(fallback.pieces_per_rack, fallback.pieces_per_sqm, fallback.rest_days),
    };
  }

  return {
    configured: false,
    piecesPerRack: null,
    restDays: null,
    piecesPerSqm: null,
    destination: null,
    recommendBisque: Boolean(body?.recommend_bisque),
    rateSummary: "",
  };
}

export function catalogSummaryStats(
  products: readonly CatalogProduct[],
  bodiesById: ReadonlyMap<number, CatalogBody>,
  readyByBody: ReadonlyMap<number, readonly CatalogProfile[]>,
): CatalogSummaryStats {
  let active = 0;
  let inactive = 0;
  let mesh = 0;
  let configured = 0;
  let unconfigured = 0;
  let withImage = 0;
  const shapeCounts = new Map<string, number>();

  for (const product of products) {
    if (product.active) active++;
    else inactive++;
    if (product.mounting_type === "mesh") mesh++;
    if (hasConfiguredProduction(product, bodiesById, readyByBody)) configured++;
    else unconfigured++;
    if (product.has_image) withImage++;

    const normalizedShape = product.shape?.trim() || SHAPE_NONE_FILTER;
    shapeCounts.set(normalizedShape, (shapeCounts.get(normalizedShape) ?? 0) + 1);
  }

  const shapes: CatalogShapeBucket[] = Array.from(shapeCounts.entries())
    .map(([value, bucketCount]) => ({
      value,
      label: value === SHAPE_NONE_FILTER ? "ยังไม่ระบุรูปทรง" : value,
      count: bucketCount,
    }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (a.value === SHAPE_NONE_FILTER) return 1;
      if (b.value === SHAPE_NONE_FILTER) return -1;
      return a.label.localeCompare(b.label, "th");
    });

  return {
    total: products.length,
    active,
    inactive,
    mesh,
    configured,
    unconfigured,
    withImage,
    shapes,
  };
}

export function normalizeCatalogSearchText(text: string): string {
  return text
    .trim()
    .toLocaleLowerCase("th")
    .replace(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)/g, "$1x$2")
    .replace(/\s+/g, " ");
}

const UNIT_TO_MM: Record<string, number> = {
  mm: 1,
  cm: 10,
  in: 25.4,
};

function sizeSortKey(product: CatalogProduct): number {
  const factor = UNIT_TO_MM[product.size_unit] ?? 1;
  const primary = product.size_1 ?? product.size_2;
  if (primary == null || !Number.isFinite(primary)) return Number.POSITIVE_INFINITY;
  const secondary = product.size_1 != null && product.size_2 != null ? product.size_2 : primary;
  return primary * factor * (secondary * factor);
}

export function filterAndSortCatalogProducts(
  products: readonly CatalogProduct[],
  bodiesById: ReadonlyMap<number, CatalogBody>,
  readyByBody: ReadonlyMap<number, readonly CatalogProfile[]>,
  filters: CatalogFilterState,
): CatalogProduct[] {
  const query = normalizeCatalogSearchText(filters.search);

  const filtered = products.filter((product) => {
    if (filters.shape) {
      const normalizedShape = product.shape?.trim() || SHAPE_NONE_FILTER;
      if (normalizedShape !== filters.shape) return false;
    }
    if (filters.mounting === "mesh" && product.mounting_type !== "mesh") return false;
    if (filters.mounting === "standard" && product.mounting_type === "mesh") return false;
    if (filters.status === "active" && !product.active) return false;
    if (filters.status === "inactive" && product.active) return false;
    if (filters.image === "with-image" && !product.has_image) return false;
    if (filters.image === "without-image" && product.has_image) return false;
    if (filters.setup) {
      const isConfigured = hasConfiguredProduction(product, bodiesById, readyByBody);
      if (filters.setup === "configured" && !isConfigured) return false;
      if (filters.setup === "unconfigured" && isConfigured) return false;
    }
    if (!query) return true;

    const dims = [product.size_1, product.size_2].filter((value) => value !== null);
    const dimensionAliases = dims.length === 2
      ? [`${dims[0]}x${dims[1]}`, `${dims[0]} ${dims[1]}`]
      : dims.length === 1
        ? [`${dims[0]}`]
        : [];

    const haystack = normalizeCatalogSearchText([
      product.product_code,
      product.name,
      `#${product.id}`,
      geometryLabel(product),
      ...dimensionAliases,
      product.mounting_type === "mesh" ? "ติดตาข่าย" : "",
      product.description_raw ?? "",
      product.notes ?? "",
      product.source_row != null ? String(product.source_row) : "",
    ].join(" "));

    return haystack.includes(query);
  });

  return filtered.sort((a, b) => {
    switch (filters.sort) {
      case "code-asc": {
        const cmp = a.product_code.localeCompare(b.product_code, "th", { numeric: true });
        return cmp !== 0 ? cmp : a.id - b.id;
      }
      case "name-asc": {
        const cmp = a.name.localeCompare(b.name, "th", { numeric: true });
        return cmp !== 0 ? cmp : a.id - b.id;
      }
      case "size-asc": {
        const diff = sizeSortKey(a) - sizeSortKey(b);
        if (diff !== 0) return diff;
        const wDiff = (a.size_1 ?? Number.POSITIVE_INFINITY) - (b.size_1 ?? Number.POSITIVE_INFINITY);
        return wDiff !== 0 ? wDiff : a.id - b.id;
      }
      case "id-asc":
      default:
        return a.id - b.id;
    }
  });
}

export function compactSecondaryLine(product: CatalogProduct): string | null {
  const parts: string[] = [];
  const notes = product.notes?.trim();
  if (notes) parts.push(notes);

  const raw = product.description_raw?.trim();
  if (raw) {
    const normalizedRaw = normalizeCatalogSearchText(raw);
    const dims = [product.size_1, product.size_2].filter((value) => value !== null);
    const dimensionOnly = dims.length === 2
      ? `${dims[0]}x${dims[1]}`
      : dims.length === 1
        ? `${dims[0]}`
        : "";
    if (!dimensionOnly || normalizedRaw !== dimensionOnly) {
      parts.push(raw);
    }
  }

  return parts.length ? parts.join(" · ") : null;
}

export function hasActiveCatalogFilters(filters: CatalogFilterState): boolean {
  return Boolean(
    filters.search.trim()
      || filters.shape
      || filters.mounting
      || filters.setup
      || filters.status
      || filters.image
      || filters.sort !== DEFAULT_CATALOG_FILTERS.sort,
  );
}
