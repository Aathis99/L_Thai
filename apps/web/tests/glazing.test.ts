import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeAutoGoodPieces,
  filterAndSortGlazingIssues,
  filterGlazingBatches,
  filterGlazingWorkers,
  glazingIssueStatus,
  glazingKpi,
  previewGlazingCounts,
  type FinishingTile,
  type GlazingBatchLike,
  type GlazingIssueLike,
} from "../src/lib/finishing.ts";

const tiles: FinishingTile[] = [
  { id: 1, width: 10, length: 10, clay: "ขาว", name: "หกเหลี่ยม 4 นิ้ว" },
  { id: 2, width: 15, length: 15, clay: "แดง", name: "สี่เหลี่ยม 6 นิ้ว" },
];

const issues: GlazingIssueLike[] = [
  {
    id: 10, type_id: 1, clay: "ขาว", order_id: 1, customer_reference: "OD-101",
    destination: "color", color_name: "ขาวครีม", finishing_ready: true,
    customer_pieces: 500, net_pieces: 500, unglazed_pieces: 0,
    product_code: "LT-411", product_name: "หกเหลี่ยม 4\"",
  },
  {
    id: 11, type_id: 1, clay: "ขาว", order_id: 2, customer_reference: "OD-102",
    destination: "color", color_name: "ฟ้าอมเทา", finishing_ready: false,
    customer_pieces: 300, net_pieces: 300, unglazed_pieces: 0,
    product_code: "LT-411", product_name: "หกเหลี่ยม 4\"",
  },
  {
    id: 12, type_id: 2, clay: "แดง", order_id: 3, customer_reference: "OD-103",
    destination: "color", color_name: null, finishing_ready: false,
    customer_pieces: null, net_pieces: 200, unglazed_pieces: 0,
  },
  {
    id: 13, type_id: 1, clay: "ขาว", order_id: 4, customer_reference: "OD-104",
    destination: "color", color_name: "เขียวไข่กา", finishing_ready: true,
    customer_pieces: 600, net_pieces: 600, unglazed_pieces: 250,
    product_code: "LT-411", product_name: "หกเหลี่ยม 4\"",
  },
  {
    id: 14, type_id: 2, clay: "แดง", order_id: 5, customer_reference: "OD-105",
    destination: "kiln", color_name: null, finishing_ready: true,
    customer_pieces: 400, net_pieces: 400, unglazed_pieces: 400,
  },
  {
    id: 15, type_id: 2, clay: "แดง", order_id: 6, customer_reference: "OD-106",
    destination: "color", color_name: "ขาวเงา", finishing_ready: true,
    customer_pieces: 400, net_pieces: 400, unglazed_pieces: 400,
    product_code: "LT-205", product_name: "สี่เหลี่ยม 6\"",
  },
];

const batches: GlazingBatchLike[] = [
  {
    id: 21, issue_id: 13, worked_on: "2026-11-30", pieces: 350,
    pressing_waste: 5, glazing_waste: 10, good_pieces: 335,
    pieces_per_sqm: 50, workers: ["สมชาย ใจดี", "วิไล รักงาน"],
    customer_reference: "OD-104", color_name: "เขียวไข่กา",
    product_code: "LT-411", product_name: "หกเหลี่ยม 4\"",
  },
  {
    id: 20, issue_id: 10, worked_on: "2026-11-29", pieces: 500,
    pressing_waste: 0, glazing_waste: 20, good_pieces: 480,
    pieces_per_sqm: 100, workers: ["มานะ ตั้งใจ"],
    customer_reference: "OD-101", color_name: "ขาวครีม",
    product_code: "LT-411", product_name: "หกเหลี่ยม 4\"",
  },
];

test("glazingIssueStatus distinguishes ready, needs_confirm, needs_order, and done", () => {
  assert.equal(glazingIssueStatus(issues[3]), "ready");
  assert.equal(glazingIssueStatus(issues[1]), "needs_confirm");
  assert.equal(glazingIssueStatus(issues[2]), "needs_order");
  assert.equal(glazingIssueStatus(issues[0]), "done");
  // Stock issue missing glaze color must show needs_order even if finishing_ready is true
  assert.equal(
    glazingIssueStatus({
      finishing_ready: true,
      purpose: "stock",
      customer_pieces: null,
      color_name: null,
      unglazed_pieces: 40,
    }),
    "needs_order",
  );
  // Stock issue with glaze color and finishing_ready is ready even when customer_pieces is null
  assert.equal(
    glazingIssueStatus({
      finishing_ready: true,
      purpose: "stock",
      customer_pieces: null,
      color_name: "ขาวครีม",
      unglazed_pieces: 40,
    }),
    "ready",
  );
});

test("glazingKpi counts only color issues with positive net_pieces and matches Bangkok today", () => {
  const kpi = glazingKpi(issues, batches, "2026-11-30");
  assert.equal(kpi.readyIssues, 2);
  assert.equal(kpi.pendingPrepIssues, 2);
  assert.equal(kpi.totalUnglazedPieces, 650);
  assert.equal(kpi.todayGoodPieces, 335);
  assert.equal(kpi.todayPieces, 350);
  assert.equal(kpi.todayBatches, 1);
  assert.equal(kpi.totalBatches, 2);
  assert.equal(kpi.totalGoodPieces, 815);
});

test("filterAndSortGlazingIssues defaults to active issues sorted by workflow priority then newest", () => {
  const active = filterAndSortGlazingIssues(issues, tiles);
  assert.deepEqual(active.map((item) => item.id), [15, 13, 11, 12]);

  const all = filterAndSortGlazingIssues(issues, tiles, { status: "all" });
  assert.deepEqual(all.map((item) => item.id), [15, 13, 11, 12, 10]);

  const done = filterAndSortGlazingIssues(issues, tiles, { status: "done" });
  assert.deepEqual(done.map((item) => item.id), [10]);

  const byColor = filterAndSortGlazingIssues(issues, tiles, { status: "all", search: "เขียวไข่กา" });
  assert.deepEqual(byColor.map((item) => item.id), [13]);
});

test("filterGlazingBatches filters by search text and date range", () => {
  assert.deepEqual(filterGlazingBatches(batches, { search: "วิไล" }).map((b) => b.id), [21]);
  assert.deepEqual(filterGlazingBatches(batches, { search: "#10" }).map((b) => b.id), [20]);
  assert.deepEqual(filterGlazingBatches(batches, { from: "2026-11-30" }).map((b) => b.id), [21]);
  assert.deepEqual(filterGlazingBatches(batches, { to: "2026-11-29" }).map((b) => b.id), [20]);
});

test("computeAutoGoodPieces calculates non-negative good pieces from total and wastes", () => {
  assert.equal(computeAutoGoodPieces("200", "5", "10"), "185");
  assert.equal(computeAutoGoodPieces("200", "", ""), "200");
  assert.equal(computeAutoGoodPieces("10", "8", "5"), "0");
  assert.equal(computeAutoGoodPieces("", "0", "0"), "");
});

test("previewGlazingCounts validates exact sum, bounds, remaining pieces, and square meters", () => {
  const ok = previewGlazingCounts({
    piecesText: "200",
    pressingWasteText: "5",
    glazingWasteText: "10",
    goodPiecesText: "185",
    maxPieces: 250,
    piecesPerSqm: 50,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.diff, 0);
  assert.equal(ok.remainingAfter, 50);
  assert.equal(ok.squareMeters, 4);

  const mismatch = previewGlazingCounts({
    piecesText: "200",
    pressingWasteText: "5",
    glazingWasteText: "10",
    goodPiecesText: "180",
    maxPieces: 250,
  });
  assert.equal(mismatch.valid, false);
  assert.equal(mismatch.diff, 5);

  const overMax = previewGlazingCounts({
    piecesText: "300",
    pressingWasteText: "0",
    glazingWasteText: "0",
    goodPiecesText: "300",
    maxPieces: 250,
  });
  assert.equal(overMax.valid, false);
  assert.equal(overMax.exceedsMax, true);
  assert.equal(overMax.remainingAfter, -50);

  const zeroCorrection = previewGlazingCounts({
    piecesText: "0",
    pressingWasteText: "0",
    glazingWasteText: "0",
    goodPiecesText: "0",
    minPieces: 0,
  });
  assert.equal(zeroCorrection.valid, true);
});

test("filterGlazingWorkers matches employee code and formatted name case-insensitively", () => {
  const workers = [
    { id: 1, code: "E001", name: "สมชาย ใจดี" },
    { id: 2, code: "E012", name: "วิไล รักงาน" },
  ];
  assert.deepEqual(
    filterGlazingWorkers(workers, "e012", (w) => w.name).map((w) => w.id),
    [2],
  );
  assert.deepEqual(
    filterGlazingWorkers(workers, "สมชาย", (w) => w.name).map((w) => w.id),
    [1],
  );
});
