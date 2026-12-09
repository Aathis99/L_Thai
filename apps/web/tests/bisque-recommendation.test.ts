import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { evaluateBisqueRecommendation } from "../src/lib/bisque-recommendation.ts";
import { analyzeRailItems, formatSourceStageLabel, isBisqueSource, type RailDisplayEntry } from "../src/lib/kiln.ts";

test("evaluateBisqueRecommendation matches red clay, clear glaze, and body recommend_bisque flag", () => {
  assert.deepEqual(
    evaluateBisqueRecommendation({ clay: "ขาว", colorName: "ขาวครีม", recommendBisque: false }),
    { recommended: false, reasons: [] },
  );

  assert.deepEqual(
    evaluateBisqueRecommendation({ clay: "แดง", colorName: "ขาวครีม", recommendBisque: false }),
    { recommended: true, reasons: ["ดินแดง"] },
  );

  assert.deepEqual(
    evaluateBisqueRecommendation({ clay: "ขาว", colorName: "ดินขาวเคลือบใส", recommendBisque: false }),
    { recommended: true, reasons: ["สีเคลือบใส"] },
  );

  assert.deepEqual(
    evaluateBisqueRecommendation({ clay: "ศิลาแลง", colorName: "เทาด้าน", recommendBisque: true }),
    { recommended: true, reasons: ["แบบกระเบื้องแนะนำให้เผาบรีส"] },
  );

  assert.deepEqual(
    evaluateBisqueRecommendation({ clay: "ดินแดง", colorName: "ดินแดงเคลือบใส", recommendBisque: true }),
    {
      recommended: true,
      reasons: ["ดินแดง", "สีเคลือบใส", "แบบกระเบื้องแนะนำให้เผาบรีส"],
    },
  );
});

test("kiln helpers distinguish bisque Round 1 vs unglazed direct fire and warn when mixing bisque with glazed loads", () => {
  const bisqueEntry: RailDisplayEntry = {
    sourceId: "bisque:10",
    reference: "OD-BISQUE",
    name: "เรือใบ",
    color: "",
    stage: "bisque",
    intendedColor: "ดินแดงเคลือบใส",
    pieces: 300,
    rate: 50,
  };
  const glazeEntry: RailDisplayEntry = {
    sourceId: "order:11",
    reference: "OD-GLAZE",
    name: "2×8",
    color: "ขาวครีม",
    stage: "glaze",
    pieces: 300,
    rate: 50,
    colorTempMin: 1200,
    colorTempMax: null,
    atmosphere: "O",
  };
  const unglazedEntry: RailDisplayEntry = {
    sourceId: "order:12",
    reference: "OD-RAW",
    name: "6×6",
    color: "",
    stage: "unglazed",
    pieces: 200,
    rate: 50,
  };

  assert.equal(isBisqueSource(bisqueEntry), true);
  assert.equal(isBisqueSource(glazeEntry), false);
  assert.equal(isBisqueSource(unglazedEntry), false);

  assert.equal(formatSourceStageLabel(bisqueEntry), "เผาบรีส รอบ 1");
  assert.equal(formatSourceStageLabel(glazeEntry), "ขาวครีม");
  assert.equal(formatSourceStageLabel(unglazedEntry), "ไม่เคลือบ (เผาตรง)");

  const bisqueOnly = analyzeRailItems([bisqueEntry], 30);
  assert.equal(bisqueOnly.tempMismatch, false);
  assert.equal(bisqueOnly.warnings.length, 0);

  const mixedBisqueGlaze = analyzeRailItems([bisqueEntry, glazeEntry], 30);
  assert.equal(mixedBisqueGlaze.tempMismatch, true);
  assert.ok(mixedBisqueGlaze.warnings.some((w) => w.includes("เผาบรีส (รอบ 1)")));

  const mixedUnglazedGlaze = analyzeRailItems([unglazedEntry, glazeEntry], 30);
  assert.equal(mixedUnglazedGlaze.tempMismatch, true);
  assert.ok(mixedUnglazedGlaze.warnings.some((w) => w.includes("ไม่เคลือบ (เผาตรง)")));
});

test("PressingPanel loads all recent orders without status=active so completed orders remain selectable in IssueForm", () => {
  const panelSrc = readFileSync(
    join(import.meta.dirname, "..", "src", "components", "pressing", "panel.tsx"),
    "utf8",
  );
  assert.doesNotMatch(panelSrc, /\/pressing\/orders\?[^"']*status=active/);
  assert.match(panelSrc, /\/pressing\/orders\?page=1&pageSize=100/);
});
