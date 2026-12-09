import { bangkokDate } from "./pressing.ts";

export type FinishingTile = { id: number; width: number | null; length: number | null; clay: string; name: string | null; clay_color?: string | null };
export type FinishingProduct = { product_code?: string | null; product_name?: string | null; production_clay_color?: string | null };

export type GlazingIssueLike = FinishingProduct & {
  id: number;
  source_kind?: "issue" | "bisque";
  bisque_output_id?: number | null;
  bisque_round_id?: number | null;
  type_id: number;
  clay: string;
  order_id: number;
  purpose?: "customer" | "stock";
  customer_reference: string;
  destination: "color" | "bisque" | "kiln";
  color_id?: number | null;
  color_name: string | null;
  finishing_ready: boolean;
  customer_pieces: number | null;
  net_pieces: number;
  unglazed_pieces: number;
  issued_at?: string;
};

export type GlazingBatchLike = FinishingProduct & {
  id: number;
  issue_id: number | null;
  bisque_output_id?: number | null;
  bisque_round_id?: number | null;
  from_bisque?: boolean;
  worked_on: string;
  pieces: number;
  pressing_waste: number;
  glazing_waste: number;
  good_pieces: number;
  pieces_per_sqm: number | null;
  workers: string[];
  customer_reference: string;
  color_name: string;
};

export type GlazingIssueStatus = "ready" | "needs_confirm" | "needs_order" | "done";
export type GlazingIssueFilter = "active" | "all" | "ready" | "pending_prep" | "done";

export function finishingProductName(product: FinishingProduct): string {
  return [product.product_code, product.product_name, product.production_clay_color ? `สีที่ผสม ${product.production_clay_color}` : null].filter(Boolean).join(" · ");
}

export function pendingQcLoads<T extends { unsorted_pieces: number }>(round: {
  finished_on: string | null; loads: readonly T[];
}): T[] {
  return round.finished_on ? round.loads.filter(load => load.unsorted_pieces > 0) : [];
}

export function finishingTileName(types: readonly FinishingTile[], id: number, clay: string, product?: FinishingProduct) {
  const tile = types.find(item => item.id === id);
  const dimensions = tile && ([tile.width, tile.length].filter(value => value !== null).join(" × ") || "ไม่ระบุขนาด");
  const profileColor = product && "production_clay_color" in product ? null : tile?.clay_color;
  const profile = tile ? `${dimensions} ดิน${clay}${profileColor ? ` · สีที่ผสม ${profileColor}` : ""}${tile.name ? ` · ${tile.name}` : ""}` : `ประเภท #${id} · ดิน${clay}`;
  return [product ? finishingProductName(product) : null, profile].filter(Boolean).join(" · ");
}

export function glazingIssueStatus(
  issue: Pick<GlazingIssueLike, "finishing_ready" | "customer_pieces" | "unglazed_pieces" | "color_name" | "purpose">,
): GlazingIssueStatus {
  const hasOrderInfo = Boolean(issue.color_name) && (Boolean(issue.customer_pieces) || issue.purpose === "stock");
  if (!hasOrderInfo) return "needs_order";
  if (!issue.finishing_ready) return "needs_confirm";
  return issue.unglazed_pieces > 0 ? "ready" : "done";
}

const issueStatusRank: Record<GlazingIssueStatus, number> = {
  ready: 0,
  needs_confirm: 1,
  needs_order: 2,
  done: 3,
};

export function glazingKpi(
  issues: readonly GlazingIssueLike[],
  batches: readonly GlazingBatchLike[],
  today: string = bangkokDate(),
) {
  let readyIssues = 0;
  let pendingPrepIssues = 0;
  let totalUnglazedPieces = 0;
  for (const issue of issues) {
    if (issue.destination !== "color" || issue.net_pieces <= 0) continue;
    const status = glazingIssueStatus(issue);
    if (status === "ready") {
      readyIssues += 1;
      totalUnglazedPieces += issue.unglazed_pieces;
    } else if (status === "needs_confirm" || status === "needs_order") {
      pendingPrepIssues += 1;
    }
  }

  let todayGoodPieces = 0;
  let todayPieces = 0;
  let todayBatches = 0;
  let totalGoodPieces = 0;
  for (const batch of batches) {
    totalGoodPieces += batch.good_pieces;
    if (batch.worked_on === today) {
      todayGoodPieces += batch.good_pieces;
      todayPieces += batch.pieces;
      todayBatches += 1;
    }
  }

  return {
    readyIssues,
    pendingPrepIssues,
    totalUnglazedPieces,
    todayGoodPieces,
    todayPieces,
    todayBatches,
    totalBatches: batches.length,
    totalGoodPieces,
  };
}

export function filterAndSortGlazingIssues<T extends GlazingIssueLike>(
  issues: readonly T[],
  types: readonly FinishingTile[],
  { search = "", status = "active" }: { search?: string; status?: GlazingIssueFilter } = {},
): T[] {
  const query = search.trim().toLowerCase();
  return issues
    .filter((issue) => {
      if (issue.destination !== "color" || issue.net_pieces <= 0) return false;
      const itemStatus = glazingIssueStatus(issue);
      if (status === "active" && itemStatus === "done") return false;
      if (status === "ready" && itemStatus !== "ready") return false;
      if (status === "pending_prep" && itemStatus !== "needs_confirm" && itemStatus !== "needs_order") return false;
      if (status === "done" && itemStatus !== "done") return false;
      if (!query) return true;
      const haystack = [
        issue.source_kind === "bisque" ? `บรีส รอบ #${issue.bisque_round_id ?? ""}` : `#${issue.id}`,
        String(Math.abs(issue.id)),
        issue.customer_reference,
        issue.color_name ?? "",
        finishingTileName(types, issue.type_id, issue.clay, issue),
      ].join(" ").toLowerCase();
      return haystack.includes(query);
    })
    .sort((a, b) => {
      const rankDiff = issueStatusRank[glazingIssueStatus(a)] - issueStatusRank[glazingIssueStatus(b)];
      if (rankDiff !== 0) return rankDiff;
      if (b.issued_at && a.issued_at && b.issued_at !== a.issued_at) {
        return b.issued_at.localeCompare(a.issued_at);
      }
      return b.id - a.id;
    });
}

export function filterGlazingBatches<T extends GlazingBatchLike>(
  batches: readonly T[],
  { search = "", from = "", to = "" }: { search?: string; from?: string; to?: string } = {},
): T[] {
  const query = search.trim().toLowerCase();
  return batches.filter((batch) => {
    if (from && batch.worked_on < from) return false;
    if (to && batch.worked_on > to) return false;
    if (!query) return true;
    const haystack = [
      `#${batch.id}`,
      String(batch.id),
      batch.issue_id != null ? `#${batch.issue_id}` : "",
      batch.from_bisque ? `ผ่านบรีสแล้ว รอบ #${batch.bisque_round_id ?? ""}` : "",
      batch.customer_reference,
      batch.color_name,
      finishingProductName(batch),
      batch.workers.join(" "),
    ].join(" ").toLowerCase();
    return haystack.includes(query);
  });
}

function parseNonNegativeInt(raw: string, blankValue?: number): number | null {
  const text = raw.trim();
  if (!text) return blankValue ?? null;
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) ? value : null;
}

export function computeAutoGoodPieces(piecesText: string, pressingWasteText: string, glazingWasteText: string): string {
  const pieces = parseNonNegativeInt(piecesText);
  if (pieces === null) return "";
  const pressingWaste = parseNonNegativeInt(pressingWasteText, 0);
  const glazingWaste = parseNonNegativeInt(glazingWasteText, 0);
  if (pressingWaste === null || glazingWaste === null) return "";
  return String(Math.max(0, pieces - pressingWaste - glazingWaste));
}

export interface GlazingCountPreview {
  parsed: boolean;
  pieces: number;
  pressingWaste: number;
  glazingWaste: number;
  goodPieces: number;
  sum: number;
  diff: number;
  belowMin: boolean;
  exceedsMax: boolean;
  remainingAfter: number | null;
  squareMeters: number | null;
  valid: boolean;
}

export function previewGlazingCounts({
  piecesText,
  pressingWasteText,
  glazingWasteText,
  goodPiecesText,
  maxPieces,
  minPieces = 1,
  piecesPerSqm = null,
}: {
  piecesText: string;
  pressingWasteText: string;
  glazingWasteText: string;
  goodPiecesText: string;
  maxPieces?: number;
  minPieces?: number;
  piecesPerSqm?: number | null;
}): GlazingCountPreview {
  const pieces = parseNonNegativeInt(piecesText);
  const pressingWaste = parseNonNegativeInt(pressingWasteText, 0);
  const glazingWaste = parseNonNegativeInt(glazingWasteText, 0);
  const goodPieces = parseNonNegativeInt(goodPiecesText, 0);

  if (pieces === null || pressingWaste === null || glazingWaste === null || goodPieces === null) {
    return {
      parsed: false,
      pieces: 0,
      pressingWaste: 0,
      glazingWaste: 0,
      goodPieces: 0,
      sum: 0,
      diff: 0,
      belowMin: false,
      exceedsMax: false,
      remainingAfter: null,
      squareMeters: null,
      valid: false,
    };
  }

  const sum = pressingWaste + glazingWaste + goodPieces;
  const diff = pieces - sum;
  const belowMin = pieces < minPieces;
  const exceedsMax = maxPieces !== undefined && pieces > maxPieces;
  const remainingAfter = maxPieces !== undefined ? maxPieces - pieces : null;
  const squareMeters = piecesPerSqm && pieces > 0 ? pieces / piecesPerSqm : null;

  return {
    parsed: true,
    pieces,
    pressingWaste,
    glazingWaste,
    goodPieces,
    sum,
    diff,
    belowMin,
    exceedsMax,
    remainingAfter,
    squareMeters,
    valid: !belowMin && !exceedsMax && diff === 0,
  };
}

export function filterGlazingWorkers<T extends { code: string }>(
  workers: readonly T[],
  search: string,
  formatName: (worker: T) => string,
): T[] {
  const query = search.trim().toLowerCase();
  if (!query) return [...workers];
  return workers.filter((worker) =>
    `${worker.code} ${formatName(worker)}`.toLowerCase().includes(query),
  );
}
