import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  buildCustomRange,
  buildExecutiveCsv,
  buildPresetRange,
  formatDeltaBadge,
  formatExecutiveDateTime24h,
  formatKgWithTon,
  formatPiecesAndSqm,
  shiftPresetAnchor,
  type ExecutiveOverviewResponse,
} from "../src/lib/executive.ts";

test("buildPresetRange and shiftPresetAnchor resolve 24h Bangkok ranges for today, week, month, quarter, and year", () => {
  const today = buildPresetRange("today", "2026-12-02");
  assert.deepEqual(today, {
    from: "2026-12-02T00:00:00+07:00",
    to: "2026-12-02T23:59:59.999+07:00",
  });
  assert.equal(shiftPresetAnchor("today", "2026-12-02", -1), "2026-12-01");
  assert.equal(shiftPresetAnchor("today", "2026-12-02", 1), "2026-12-03");

  // 2026-12-02 is Wednesday -> Mon 2026-11-30 .. Sun 2026-12-06
  const week = buildPresetRange("week", "2026-12-02");
  assert.equal(week.from, "2026-11-30T00:00:00+07:00");
  assert.equal(week.to, "2026-12-06T23:59:59.999+07:00");
  assert.equal(shiftPresetAnchor("week", "2026-12-02", -1), "2026-11-25");

  // Month rollover: March 31 -> Feb 28 (2026 not leap)
  const month = buildPresetRange("month", "2026-03-31");
  assert.equal(month.from, "2026-03-01T00:00:00+07:00");
  assert.equal(month.to, "2026-03-31T23:59:59.999+07:00");
  assert.equal(shiftPresetAnchor("month", "2026-03-31", -1), "2026-02-01");

  const quarter = buildPresetRange("quarter", "2026-12-02");
  assert.equal(quarter.from, "2026-10-01T00:00:00+07:00");
  assert.equal(quarter.to, "2026-12-31T23:59:59.999+07:00");
  assert.equal(shiftPresetAnchor("quarter", "2026-12-02", -1), "2026-07-01");

  const year = buildPresetRange("year", "2026-12-02");
  assert.equal(year.from, "2026-01-01T00:00:00+07:00");
  assert.equal(year.to, "2026-12-31T23:59:59.999+07:00");
  assert.equal(shiftPresetAnchor("year", "2026-12-02", -1), "2025-01-01");
});

test("buildCustomRange and formatExecutiveDateTime24h enforce strict 24-hour +07:00 output", () => {
  const custom = buildCustomRange(
    { date: "2026-12-02", hour: "08", minute: "05" },
    { date: "2026-12-02", hour: "17", minute: "30" },
  );
  assert.equal(custom.from, "2026-12-02T08:05:00+07:00");
  assert.equal(custom.to, "2026-12-02T17:30:59.999+07:00");

  const formatted = formatExecutiveDateTime24h("2026-12-02T23:45:00+07:00");
  assert.match(formatted, /23:45/);
  assert.doesNotMatch(formatted, /AM|PM/i);
});

test("formatKgWithTon, formatPiecesAndSqm, and formatDeltaBadge format cleanly", () => {
  assert.deepEqual(formatKgWithTon(999), { primary: "999 กก.", secondary: null });
  assert.deepEqual(formatKgWithTon(1250), { primary: "1,250 กก.", secondary: "1.25 ตัน" });
  assert.deepEqual(formatPiecesAndSqm(500, 20), { primary: "500 แผ่น", secondary: "20 ตร.ม." });
  assert.deepEqual(formatPiecesAndSqm(500, 0), { primary: "500 แผ่น", secondary: null });

  assert.deepEqual(formatDeltaBadge(null), { label: "ใหม่", direction: "new" });
  assert.deepEqual(formatDeltaBadge(12.5), { label: "+12.5%", direction: "up" });
  assert.deepEqual(formatDeltaBadge(-4), { label: "-4.0%", direction: "down" });
  assert.deepEqual(formatDeltaBadge(0), { label: "0.0%", direction: "flat" });
});

test("buildExecutiveCsv outputs UTF-8 BOM, experimental notice, 8 stages, milling batches, and neutralizes formula injection", () => {
  const sample: ExecutiveOverviewResponse = {
    meta: {
      experimental: true,
      version: "1.1",
      notice: "ส่วนงานผู้บริหาร (รุ่นทดลอง 1.1)",
      generatedAt: "2026-12-02T15:00:00+07:00",
      clay: "all",
      missingSqmItems: 0,
      range: {
        preset: "today",
        from: "2026-12-02T00:00:00+07:00",
        to: "2026-12-02T23:59:59.999+07:00",
        previousFrom: "2026-12-01T00:00:00+07:00",
        previousTo: "2026-12-01T23:59:59.999+07:00",
        timeMode: "full-day",
        intradayFallbackStages: [],
      },
    },
    kpis: {
      rawClayReceivedKg: { value: 1200, prev: 1000, deltaPct: 20 },
      pressedPieces: { value: 500, sqm: 20, prev: 400, deltaPct: 25 },
      qcPassedGood: { value: 450, aPlus: 450, sqm: 18, passRatePct: 95, prev: 400, deltaPct: 12.5 },
      finishedDelivered: { value: 300, orderAllocated: 250, stockDispatched: 50, sqm: 12, prev: 200, deltaPct: 50 },
    },
    charts: {
      granularity: "hour",
      trend: [{ key: "09", label: "09:00", rawClayKg: 1200, pressedPieces: 500, qcPassedPieces: 450, deliveredPieces: 300 }],
      qcQuality: {
        total: 470,
        passRatePct: 95.7,
        slices: [
          { key: "passedGood", label: "ผ่านคัดดี (A+/อื่น)", value: 450, pct: 95.7 },
          { key: "waste", label: "เสียเตา", value: 10, pct: 2.1 },
          { key: "underfired", label: "ไม่สุก (เผาซ้ำ)", value: 6, pct: 1.3 },
          { key: "touchup", label: "แต้มซ่อม", value: 4, pct: 0.9 },
        ],
      },
      clayMix: {
        basis: "pressed",
        total: 500,
        slices: [
          { key: "แดง", label: "ดินแดง", value: 400, pct: 80 },
          { key: "ขาว", label: "ดินขาว", value: 100, pct: 20 },
          { key: "ศิลาแลง", label: "ศิลาแลง", value: 0, pct: 0 },
          { key: "สี", label: "ดินสี", value: 0, pct: 0 },
        ],
      },
    },
    stages: {
      rawClay: { unit: "kg", opening: 800, received: 1200, deducted: 0, transferred: 400, closing: 1600, liveBalance: 1600, sqm: null, comparison: { receivedPrev: 1000, receivedDeltaPct: 20, transferredPrev: 300, transferredDeltaPct: 33.3 }, breakdown: { adjustmentNetKg: 0, receiptDocs: 1, issueDocs: 1 } },
      milling: { unit: "kg", opening: 100, received: 400, deducted: 15, transferred: 350, closing: 135, liveBalance: 135, sqm: null, comparison: { receivedPrev: 300, receivedDeltaPct: 33.3, transferredPrev: 250, transferredDeltaPct: 40 }, breakdown: { pendingMillingKg: 35, milledReadyKg: 100, closingPendingKg: 35, closingMilledKg: 100, batchInputKg: 365, batchOutputKg: 350, varianceNetKg: -15, adjustmentNetKg: 0, batchDocs: 1, issueToPressingDocs: 1, pendingIssueDocs: 1 }, gapNote: "เบิกดินโม่ไปปั๊มเป็น กก. — เริ่มนับเป็นแผ่นที่งานปั๊ม (ไม่แปลง กก. ↔ แผ่นอัตโนมัติ)" },
      pressing: { unit: "pieces", opening: 100, received: 500, deducted: 0, transferred: 300, closing: 300, liveBalance: 300, sqm: { opening: 4, received: 20, deducted: 0, transferred: 12, closing: 12, liveBalance: 12 }, comparison: { receivedPrev: 400, receivedDeltaPct: 25, transferredPrev: 250, transferredDeltaPct: 20 }, breakdown: { pressedOnly: 500, openingAdded: 0, toGlazing: 250, toKilnBreeze: 50, liveResting: 100, liveReady: 200 } },
      glazing: { unit: "pieces", opening: 50, received: 250, deducted: 10, transferred: 200, closing: 90, liveBalance: 90, sqm: null, comparison: { receivedPrev: 200, receivedDeltaPct: 25, transferredPrev: 180, transferredDeltaPct: 11.1 }, breakdown: { issuedGross: 250, reversed: 0, pressingWaste: 6, glazingWaste: 4, glazedGood: 220, waitingGlaze: 20, waitingKiln: 70, waitingConfirmPieces: 0 } },
      kiln: { unit: "pieces", opening: 0, received: 250, deducted: 0, transferred: 200, closing: 50, liveBalance: 50, sqm: null, comparison: { receivedPrev: 200, receivedDeltaPct: 25, transferredPrev: 200, transferredDeltaPct: 0 }, breakdown: { fromGlazing: 200, fromBreeze: 50, fromRepair: 0, breezeWaiting: 0, repairWaiting: 10, kilnStatus: { idle: 4, firing: 2, paused: 0, disabled: 2 } } },
      qc: { unit: "pieces", opening: 0, received: 200, deducted: 20, transferred: 150, closing: 30, liveBalance: 30, sqm: null, comparison: { receivedPrev: 200, receivedDeltaPct: 0, transferredPrev: 150, transferredDeltaPct: 0 }, breakdown: { passedGood: 180, aPlus: 180, otherGrades: 0, waste: 10, underfired: 6, touchup: 4, toOrder: 100, toStock: 50, draftPieces: 0, passRatePct: 90, meshCompleted: 0, meshWaiting: 0 } },
      finishedStock: { unit: "pieces", opening: 100, received: 50, deducted: 0, transferred: 50, closing: 100, liveBalance: 100, sqm: null, comparison: { receivedPrev: 50, receivedDeltaPct: 0, transferredPrev: 50, transferredDeltaPct: 0 }, breakdown: { fromQc: 50, opening: 0, adjustNet: 0, dispatched: 50 } },
      shipping: { unit: "pieces", opening: 0, received: 100, deducted: 0, transferred: 80, closing: 20, liveBalance: 20, sqm: null, comparison: { receivedPrev: 80, receivedDeltaPct: 25, transferredPrev: 60, transferredDeltaPct: 33.3 }, breakdown: { transferDocs: 1, receivedDocs: 1, pendingReceiveDocs: 0, totalBoxes: 4, fromOrderPieces: 80, fromStockPieces: 0, manualPieces: 0, directStockOutPieces: 50, shippingCostTotal: 0 } },
    },
    drilldowns: {
      rawClay: [{ key: "1", clay: "แดง", supplierName: '=HYPERLINK("http://evil","บ่อดิน, 1")', openingKg: 800, receivedKg: 1200, adjustmentNetKg: 0, issuedKg: 400, closingKg: 1600, liveBalanceKg: 1600 }],
      milling: {
        piles: [],
        batches: [{ batchId: 1, batchNumber: "MB-2569-000001", occurredAt: "2026-12-02T11:00:00+07:00", clay: "แดง", clayColorName: null, sourceIssueNumbers: ["RI-2569-000001"], sourceSuppliers: ["บ่อดิน A"], sourceIssuers: ["สมชาย"], millerName: "สมชาย", inputKg: 365, outputKg: 350, varianceKg: -15, varianceReason: "กากตะกอนทิ้ง" }],
      },
      pressing: [],
      glazing: [],
      kiln: [],
      qc: [],
      finishedStock: [],
      shipping: [],
    },
    alerts: {
      wasteSummary: [{ stageKey: "qc_waste", label: "เสียเตา", pieces: 10, basePieces: 200, ratePct: 5 }],
      topDefects: [{ name: "+SUM(A1:A2)", pieces: 7, sharePct: 70 }],
      openOrders: [],
    },
    generalStock: {
      categories: [{ id: 1, code: "FUEL", name: "น้ำมันและเชื้อเพลิง", activeItems: 3, lowStockCount: 1, outOfStockCount: 0, inEvents: 1, outEvents: 2, adjustEvents: 0 }],
      lowStockItems: [],
      topMovements: [],
    },
  };

  const csv = buildExecutiveCsv(sample);
  assert.equal(csv.startsWith("\uFEFF"), true);
  assert.match(csv, /รุ่นทดลอง/);
  assert.match(csv, /1\. วัตถุดิบดิน/);
  assert.match(csv, /2\. งานโม่ดิน & ดินโม่แล้ว/);
  assert.match(csv, /7\. สต็อกสินค้าสำเร็จ/);
  assert.match(csv, /8\. งานจัดส่ง/);
  assert.match(csv, /MB-2569-000001/);
  assert.match(csv, /กากตะกอนทิ้ง/);
  // Formula prefixes must be neutralized with leading single quote
  assert.match(csv, /"'=HYPERLINK\(""http:\/\/evil"",""บ่อดิน, 1""\)"/);
  assert.match(csv, /'\+SUM\(A1:A2\)/);
});

test("executive components obey 24-hour time rule, System-Wide Alert, and forbidden clay guard", () => {
  const execDir = fileURLToPath(new URL("../src/components/executive", import.meta.url));
  if (!existsSync(execDir)) return;
  for (const file of readdirSync(execDir).filter((f) => f.endsWith(".tsx") || f.endsWith(".ts"))) {
    const src = readFileSync(join(execDir, file), "utf8");
    assert.doesNotMatch(src, /type=["']datetime-local["']/, `${file} must not use datetime-local`);
    assert.doesNotMatch(src, /type=["']time["']/, `${file} must not use input type=time`);
    assert.doesNotMatch(src, /window\.(alert|confirm|prompt)\s*\(/, `${file} must not use native alerts`);
    assert.doesNotMatch(src, /จ้อ/, `${file} must use ศิลาแลง instead of จ้อ`);
  }
});

test("Executive React components render 6-stage equation, milled-clay gap, intraday fallback notice, pre-kiln queues, and locked finance roadmap", async () => {
  const { registerHooks } = await import("node:module");
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { loadBindings, transformSync } = await import("next/dist/build/swc/index.js");

  await loadBindings();
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier) && context.parentURL) {
        for (const suffix of [".tsx", ".ts"]) {
          const url = new URL(`${specifier}${suffix}`, context.parentURL);
          if (existsSync(url)) return nextResolve(url.href, context);
        }
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url.endsWith(".tsx")) {
        return {
          format: "module",
          shortCircuit: true,
          source: transformSync(readFileSync(fileURLToPath(url), "utf8"), {
            filename: fileURLToPath(url),
            jsc: { parser: { syntax: "typescript", tsx: true }, transform: { react: { runtime: "automatic" } } },
            module: { type: "es6" },
          }).code,
        };
      }
      return nextLoad(url, context);
    },
  });

  const { TimeBar } = await import("../src/components/executive/time-bar.tsx");
  const { ChartsSection, MiniSparkline } = await import("../src/components/executive/charts-section.tsx");
  const { PipelineSection } = await import("../src/components/executive/pipeline-section.tsx");
  const { InsightsSection, FinanceRoadmapCard } = await import("../src/components/executive/insights-section.tsx");

  const timeHtml = renderToStaticMarkup(
    createElement(TimeBar, {
      preset: "custom",
      clay: "all",
      customFrom: { date: "2026-12-02", hour: "08", minute: "00" },
      customTo: { date: "2026-12-02", hour: "12", minute: "00" },
      rangeMeta: {
        preset: "custom",
        from: "2026-12-02T08:00:00+07:00",
        to: "2026-12-02T12:00:59.999+07:00",
        previousFrom: "2026-12-01T08:00:00+07:00",
        previousTo: "2026-12-01T12:00:59.999+07:00",
        timeMode: "intraday",
        intradayFallbackStages: ["pressing", "glazing"],
      },
      loading: false,
      onPresetChange() {},
      onShift() {},
      onClayChange() {},
      onCustomFromChange() {},
      onCustomToChange() {},
      onApplyCustom() {},
    }),
  );
  assert.match(timeHtml, /ชม\. \(00–23\)/);
  assert.match(timeHtml, /เวลาที่บันทึกรายการ/);

  const overview: ExecutiveOverviewResponse = {
    meta: {
      experimental: true,
      version: "1.1",
      notice: "ส่วนงานผู้บริหาร (รุ่นทดลอง 1.1)",
      generatedAt: "2026-12-02T15:00:00+07:00",
      clay: "all",
      missingSqmItems: 0,
      range: {
        preset: "today",
        from: "2026-12-02T00:00:00+07:00",
        to: "2026-12-02T23:59:59.999+07:00",
        previousFrom: "2026-12-01T00:00:00+07:00",
        previousTo: "2026-12-01T23:59:59.999+07:00",
        timeMode: "full-day",
        intradayFallbackStages: [],
      },
    },
    kpis: {
      rawClayReceivedKg: { value: 1200, prev: 1000, deltaPct: 20 },
      pressedPieces: { value: 500, sqm: 20, prev: 400, deltaPct: 25 },
      qcPassedGood: { value: 450, aPlus: 450, sqm: 18, passRatePct: 95, prev: 400, deltaPct: 12.5 },
      finishedDelivered: { value: 300, orderAllocated: 250, stockDispatched: 50, sqm: 12, prev: 200, deltaPct: 50 },
    },
    charts: {
      granularity: "hour",
      trend: [{ key: "09", label: "09:00", rawClayKg: 1200, pressedPieces: 500, qcPassedPieces: 450, deliveredPieces: 300 }],
      qcQuality: {
        total: 470,
        passRatePct: 95.7,
        slices: [
          { key: "passedGood", label: "ผ่านคัดดี (A+/อื่น)", value: 450, pct: 95.7 },
          { key: "waste", label: "เสียเตา", value: 10, pct: 2.1 },
          { key: "underfired", label: "ไม่สุก (เผาซ้ำ)", value: 6, pct: 1.3 },
          { key: "touchup", label: "แต้มซ่อม", value: 4, pct: 0.9 },
        ],
      },
      clayMix: {
        basis: "pressed",
        total: 500,
        slices: [
          { key: "แดง", label: "ดินแดง", value: 400, pct: 80 },
          { key: "ขาว", label: "ดินขาว", value: 100, pct: 20 },
          { key: "ศิลาแลง", label: "ศิลาแลง", value: 0, pct: 0 },
          { key: "สี", label: "ดินสี", value: 0, pct: 0 },
        ],
      },
    },
    stages: {
      rawClay: { unit: "kg", opening: 800, received: 1200, deducted: 0, transferred: 400, closing: 1600, liveBalance: 1600, sqm: null, comparison: { receivedPrev: 1000, receivedDeltaPct: 20, transferredPrev: 300, transferredDeltaPct: 33.3 }, breakdown: { adjustmentNetKg: 0, receiptDocs: 1, issueDocs: 1 } },
      milling: { unit: "kg", opening: 0, received: 400, deducted: 10, transferred: 300, closing: 90, liveBalance: 90, sqm: null, comparison: { receivedPrev: 300, receivedDeltaPct: 33.3, transferredPrev: 250, transferredDeltaPct: 20 }, breakdown: { pendingMillingKg: 40, milledReadyKg: 50, closingPendingKg: 40, closingMilledKg: 50, batchInputKg: 360, batchOutputKg: 350, varianceNetKg: -10, adjustmentNetKg: 0, batchDocs: 1, issueToPressingDocs: 1, pendingIssueDocs: 1 }, gapNote: "เบิกดินโม่ไปปั๊มเป็น กก. — เริ่มนับเป็นแผ่นที่งานปั๊ม (ไม่แปลง กก. ↔ แผ่นอัตโนมัติ)" },
      pressing: { unit: "pieces", opening: 100, received: 500, deducted: 0, transferred: 300, closing: 300, liveBalance: 300, sqm: { opening: 4, received: 20, deducted: 0, transferred: 12, closing: 12, liveBalance: 12 }, comparison: { receivedPrev: 400, receivedDeltaPct: 25, transferredPrev: 250, transferredDeltaPct: 20 }, breakdown: { pressedOnly: 500, openingAdded: 0, toGlazing: 250, toKilnBreeze: 50, liveResting: 100, liveReady: 200 } },
      glazing: { unit: "pieces", opening: 50, received: 250, deducted: 10, transferred: 200, closing: 90, liveBalance: 90, sqm: null, comparison: { receivedPrev: 200, receivedDeltaPct: 25, transferredPrev: 180, transferredDeltaPct: 11.1 }, breakdown: { issuedGross: 250, reversed: 0, pressingWaste: 6, glazingWaste: 4, glazedGood: 220, waitingGlaze: 20, waitingKiln: 70, waitingConfirmPieces: 0 } },
      kiln: { unit: "pieces", opening: 0, received: 250, deducted: 0, transferred: 200, closing: 50, liveBalance: 50, sqm: null, comparison: { receivedPrev: 200, receivedDeltaPct: 25, transferredPrev: 200, transferredDeltaPct: 0 }, breakdown: { fromGlazing: 200, fromBreeze: 50, fromRepair: 0, breezeWaiting: 15, repairWaiting: 10, kilnStatus: { idle: 4, firing: 2, paused: 0, disabled: 2 } } },
      qc: { unit: "pieces", opening: 0, received: 200, deducted: 20, transferred: 150, closing: 30, liveBalance: 30, sqm: null, comparison: { receivedPrev: 200, receivedDeltaPct: 0, transferredPrev: 150, transferredDeltaPct: 0 }, breakdown: { passedGood: 180, aPlus: 180, otherGrades: 0, waste: 10, underfired: 6, touchup: 4, toOrder: 100, toStock: 50, draftPieces: 0, passRatePct: 90, meshCompleted: 0, meshWaiting: 0 } },
      finishedStock: { unit: "pieces", opening: 100, received: 50, deducted: 0, transferred: 50, closing: 100, liveBalance: 100, sqm: null, comparison: { receivedPrev: 50, receivedDeltaPct: 0, transferredPrev: 50, transferredDeltaPct: 0 }, breakdown: { fromQc: 50, opening: 0, adjustNet: 0, dispatched: 50 } },
    },
    drilldowns: { rawClay: [], pressing: [], glazing: [], kiln: [], qc: [], finishedStock: [] },
    alerts: { wasteSummary: [], topDefects: [], openOrders: [] },
    generalStock: { categories: [], lowStockItems: [], topMovements: [] },
  };

  const chartsHtml = renderToStaticMarkup(
    createElement(ChartsSection, {
      charts: overview.charts,
      activeClay: "all",
      onSelectClay() {},
    }),
  );
  assert.match(chartsHtml, /กราฟเส้นแนวโน้มการผลิต/);
  assert.match(chartsHtml, /สัดส่วนผลคัดคุณภาพ \(QC\)/);
  assert.match(chartsHtml, /สัดส่วนตามประเภทดิน/);
  const sparkHtml = renderToStaticMarkup(createElement(MiniSparkline, { values: [0, 100, 250], tone: "green" }));
  assert.match(sparkHtml, /exec-spark-line/);

  const pipeHtml = renderToStaticMarkup(createElement(PipelineSection, { data: overview }));
  assert.match(pipeHtml, /ยกมาต้นช่วง/);
  assert.match(pipeHtml, /ดินโม่แล้ว/);
  assert.match(pipeHtml, /บรีสรอเข้าเตา/);
  assert.match(pipeHtml, /งานซ่อมรอเผาซ้ำ/);

  const insightsHtml = renderToStaticMarkup(createElement(InsightsSection, { data: overview }));
  assert.match(insightsHtml, /สัดส่วนของเสียแต่ละขั้น/);
  assert.match(insightsHtml, /สรุปคลังทั่วไปของโรงงาน/);

  const financeHtml = renderToStaticMarkup(createElement(FinanceRoadmapCard));
  assert.match(financeHtml, /เตรียมรองรับระยะถัดไป/);
  assert.doesNotMatch(financeHtml, /<input/i);
});

test("Final Review Important #2 & #3: PipelineSection formats negative reversals/positive adjustments cleanly without double signs and nav-beta-pill meets min font size", async () => {
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { PipelineSection } = await import("../src/components/executive/pipeline-section.tsx");

  const reversalOverview: ExecutiveOverviewResponse = {
    meta: {
      experimental: true,
      version: "1.1",
      notice: "รุ่นทดลอง 1.1",
      generatedAt: "2026-12-02T15:00:00+07:00",
      clay: "all",
      missingSqmItems: 0,
      range: {
        preset: "today",
        from: "2026-12-02T00:00:00+07:00",
        to: "2026-12-02T23:59:59.999+07:00",
        previousFrom: "2026-12-01T00:00:00+07:00",
        previousTo: "2026-12-01T23:59:59.999+07:00",
        timeMode: "full-day",
        intradayFallbackStages: [],
      },
    },
    kpis: {
      rawClayReceivedKg: { value: 0, prev: 0, deltaPct: 0 },
      pressedPieces: { value: 0, sqm: 0, prev: 0, deltaPct: 0 },
      qcPassedGood: { value: 0, aPlus: 0, sqm: 0, passRatePct: null, prev: 0, deltaPct: 0 },
      finishedDelivered: { value: 0, orderAllocated: 0, stockDispatched: 0, sqm: 0, prev: 0, deltaPct: 0 },
    },
    charts: {
      granularity: "hour",
      trend: [],
      qcQuality: { total: 0, passRatePct: null, slices: [] },
      clayMix: { basis: "pressed", total: 0, slices: [] },
    },
    stages: {
      rawClay: { unit: "kg", opening: 100, received: 0, deducted: -50, transferred: 0, closing: 150, liveBalance: 150, sqm: null, comparison: { receivedPrev: 0, receivedDeltaPct: 0, transferredPrev: 0, transferredDeltaPct: 0 }, breakdown: { adjustmentNetKg: 50, receiptDocs: 0, issueDocs: 0 } },
      pressing: { unit: "pieces", opening: 100, received: 0, deducted: -50, transferred: -30, closing: 180, liveBalance: 180, sqm: { opening: 4, received: 0, deducted: -2, transferred: -1.2, closing: 7.2, liveBalance: 7.2 }, comparison: { receivedPrev: 0, receivedDeltaPct: 0, transferredPrev: 0, transferredDeltaPct: 0 }, breakdown: { pressedOnly: 0, openingAdded: 0, toGlazing: -30, toKilnBreeze: 0, liveResting: 0, liveReady: 180 } },
      glazing: { unit: "pieces", opening: 100, received: -30, deducted: 0, transferred: 0, closing: 70, liveBalance: 70, sqm: { opening: 4, received: -1.2, deducted: 0, transferred: 0, closing: 2.8, liveBalance: 2.8 }, comparison: { receivedPrev: 0, receivedDeltaPct: 0, transferredPrev: 0, transferredDeltaPct: 0 }, breakdown: { issuedGross: 0, reversed: 30, pressingWaste: 0, glazingWaste: 0, glazedGood: 0, waitingGlaze: 70, waitingKiln: 0, waitingConfirmPieces: 0 } },
      kiln: { unit: "pieces", opening: 0, received: 0, deducted: 0, transferred: 0, closing: 0, liveBalance: 0, sqm: null, comparison: { receivedPrev: 0, receivedDeltaPct: 0, transferredPrev: 0, transferredDeltaPct: 0 }, breakdown: { fromGlazing: 0, fromBreeze: 0, fromRepair: 0, breezeWaiting: 0, repairWaiting: 0, kilnStatus: { idle: 6, firing: 0, paused: 0, disabled: 2 } } },
      qc: { unit: "pieces", opening: 0, received: 0, deducted: 0, transferred: 0, closing: 0, liveBalance: 0, sqm: null, comparison: { receivedPrev: 0, receivedDeltaPct: 0, transferredPrev: 0, transferredDeltaPct: 0 }, breakdown: { passedGood: 0, aPlus: 0, otherGrades: 0, waste: 0, underfired: 0, touchup: 0, toOrder: 0, toStock: 0, draftPieces: 0, passRatePct: null, meshCompleted: 0, meshWaiting: 0 } },
      finishedStock: { unit: "pieces", opening: 0, received: 0, deducted: 0, transferred: 0, closing: 0, liveBalance: 0, sqm: null, comparison: { receivedPrev: 0, receivedDeltaPct: 0, transferredPrev: 0, transferredDeltaPct: 0 }, breakdown: { fromQc: 0, opening: 0, adjustNet: 0, dispatched: 0 } },
    },
    drilldowns: { rawClay: [], pressing: [], glazing: [], kiln: [], qc: [], finishedStock: [] },
    alerts: { wasteSummary: [], topDefects: [], openOrders: [] },
    generalStock: { categories: [], lowStockItems: [], topMovements: [] },
  };

  const html = renderToStaticMarkup(createElement(PipelineSection, { data: reversalOverview }));
  assert.doesNotMatch(html, /\+-/);
  assert.doesNotMatch(html, /−-/);
  assert.doesNotMatch(html, /-2 ตร\.ม\./);
  assert.match(html, /\+50 แผ่น/);
  assert.match(html, /2 ตร\.ม\./);
  // Positive upward adjustment in deducted column should use positive (green) tone, not negative (red)
  assert.match(html, /class="exec-eq-cell positive"><span class="exec-eq-label">± ปรับยอด<\/span><strong class="exec-eq-val">\+50 กก\.<\/strong>/);
  assert.doesNotMatch(html, /class="exec-eq-cell negative"><span class="exec-eq-label">± ปรับยอด<\/span><strong class="exec-eq-val">\+50 กก\.<\/strong>/);

  // Re-graded Important #3: MASTER.md disallows readable text <= 12px
  const css = readFileSync(fileURLToPath(new URL("../src/app/globals.css", import.meta.url)), "utf8");
  const pillBlock = css.match(/\.nav-beta-pill\s*\{[^}]+\}/)?.[0] ?? "";
  assert.doesNotMatch(pillBlock, /font-size:\s*12px/);
});

test("ExecutivePanel renders Excel Download inline SVG icon and compact 'ส่งออก Excel (CSV)' label", async () => {
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { default: ExecutivePanel } = await import("../src/components/executive/panel.tsx");

  const html = renderToStaticMarkup(
    createElement(ExecutivePanel, {
      api: (async () => {
        throw new Error("not called in SSR");
      }) as never,
    }),
  );

  assert.match(html, /class="button primary exec-export-btn"/);
  assert.match(html, /<span>ส่งออก Excel \(CSV\)<\/span>/);
  assert.match(html, /class="exec-export-icon"[^>]*aria-hidden="true"/);
  assert.match(html, /d="M7\.5 11\.5l5 6"/);
  assert.match(html, /d="M15 18\.5 18 21\.5 21 18\.5"/);
  assert.doesNotMatch(html, /<span>ส่งออก CSV สรุปช่วงนี้<\/span>/);
});
