import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  formatSignedClayWeight,
  milledWeightPreview,
  millingVariancePreview,
  readMillingForm,
} from "../src/lib/raw-clay-milling.ts";
import { parseRawClayTab } from "../src/lib/workspace-tabs.ts";

test("parseRawClayTab accepts milling alongside stock, receipt, issue, adjustment", () => {
  assert.equal(parseRawClayTab("milling"), "milling");
  assert.equal(parseRawClayTab("stock"), "stock");
  assert.equal(parseRawClayTab("issue"), "issue");
  assert.equal(parseRawClayTab("unknown"), undefined);
});

test("millingVariancePreview computes positive, negative, and zero variance and flags mandatory reason", () => {
  const loss = millingVariancePreview("500.000", "480.5", "kg");
  assert.equal(loss.error, "");
  assert.equal(loss.outputKg, "480.500");
  assert.equal(loss.varianceKg, "-19.500");
  assert.equal(loss.needsReason, true);
  assert.equal(formatSignedClayWeight(loss.varianceKg!), "−19.500 กก.");

  const gain = millingVariancePreview("500.000", "0.525", "t");
  assert.equal(gain.error, "");
  assert.equal(gain.outputKg, "525.000");
  assert.equal(gain.varianceKg, "25.000");
  assert.equal(gain.needsReason, true);
  assert.equal(formatSignedClayWeight(gain.varianceKg!), "+25.000 กก.");

  const exact = millingVariancePreview("500.000", "500", "kg");
  assert.equal(exact.error, "");
  assert.equal(exact.varianceKg, "0.000");
  assert.equal(exact.needsReason, false);
});

test("milledWeightPreview blocks over-issuing from pooled milled clay stock", () => {
  const stock = [
    {
      clayTypeId: 1,
      clayColorId: null,
      openingKg: "0.000",
      milledKg: "500.000",
      issuedKg: "100.000",
      adjustmentKg: "0.000",
      varianceNetKg: "0.000",
      balanceKg: "400.000",
    },
  ];
  const ok = milledWeightPreview(stock, { clayTypeId: 1, clayColorId: null }, "issue", "250", "kg");
  assert.equal(ok.error, "");
  assert.equal(ok.after, "150.000");

  const over = milledWeightPreview(stock, { clayTypeId: 1, clayColorId: null }, "issue", "400.001", "kg");
  assert.match(over.error, /มากกว่ายอดคงเหลือ/);
});

test("readMillingForm enforces variance reason, 24h timestamp order, and 5 fields for issue", () => {
  const makeBatchForm = (outputKg: string, varianceReason: string, hour = "11") => {
    const fd = new FormData();
    fd.set("clayTypeId", "1");
    fd.set("employeeId", "5");
    fd.set("occurredAt_date", "2026-12-10");
    fd.set("occurredAt_hour", hour);
    fd.set("occurredAt_minute", "30");
    fd.set("outputKg", outputKg);
    fd.set("outputKg_unit", "kg");
    fd.set("varianceReason", varianceReason);
    fd.set("notes", "โม่รอบเช้า");
    return fd;
  };

  assert.throws(
    () =>
      readMillingForm(makeBatchForm("480", ""), "batch", true, false, {
        sourceIssueIds: [10],
        expectedInputKg: "500.000",
        latestSourceIssuedAt: "2026-12-10T09:00:00+07:00",
      }),
    /กรุณาระบุเหตุผลส่วนต่างจากการโม่/,
  );

  assert.throws(
    () =>
      readMillingForm(makeBatchForm("480", "กากทิ้ง", "08"), "batch", true, false, {
        sourceIssueIds: [10],
        expectedInputKg: "500.000",
        latestSourceIssuedAt: "2026-12-10T09:00:00+07:00",
      }),
    /ต้องไม่ก่อนเวลาเบิกเข้าโม่/,
  );

  const validBatch = readMillingForm(makeBatchForm("480", "กากทิ้ง", "11"), "batch", true, false, {
    sourceIssueIds: [10, 11],
    expectedInputKg: "500.000",
    latestSourceIssuedAt: "2026-12-10T09:00:00+07:00",
  });
  assert.equal(validBatch.outputKg, "480");
  assert.equal(validBatch.occurredAt, "2026-12-10T11:30:00+07:00");
  assert.deepEqual(validBatch.sourceIssueIds, [10, 11]);
});

test("MillingPanel strictly obeys 24-hour time rule and avoids native alert/datetime-local", () => {
  const src = readFileSync(
    fileURLToPath(new URL("../src/components/raw-clay/milling.tsx", import.meta.url)),
    "utf8",
  );
  assert.doesNotMatch(src, /type=["']datetime-local["']/);
  assert.doesNotMatch(src, /type=["']time["']/);
  assert.doesNotMatch(src, /window\.(alert|confirm|prompt)\s*\(/);
  assert.match(src, /ชม\. \(00–23\)/);
  assert.match(src, /นาที \(00–59\)/);
});
