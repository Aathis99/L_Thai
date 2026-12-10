import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeBoxesFromPieces,
  computePiecesFromBoxes,
  formatBoxFraction,
  formatShippingDateTime,
  resolvePiecesPerBox,
} from "../src/lib/shipping.ts";

test("box and loose piece calculations support domestic and export markets", () => {
  assert.equal(resolvePiecesPerBox("domestic", 90, 75), 90);
  assert.equal(resolvePiecesPerBox("export", 90, 75), 75);
  assert.equal(resolvePiecesPerBox("export", 64, null), 64);

  assert.deepEqual(computeBoxesFromPieces(900, 90), { boxes: 10, loosePieces: 0 });
  assert.deepEqual(computeBoxesFromPieces(906, 90), { boxes: 10, loosePieces: 6 });
  assert.deepEqual(computeBoxesFromPieces(6, null), { boxes: 0, loosePieces: 6 });

  assert.equal(computePiecesFromBoxes(10, 6, 90), 906);
  assert.equal(computePiecesFromBoxes(0, 6, null), 6);
});

test("box fraction formatting matches transfer sheet convention (boxes/00)", () => {
  assert.equal(formatBoxFraction(182, 0), "182/00");
  assert.equal(formatBoxFraction(0, 6), "0/06");
  assert.equal(formatBoxFraction(12, 15), "12/15");
});

test("shipping timestamps format strictly in 24-hour Asia/Bangkok time", () => {
  const formatted = formatShippingDateTime("2026-12-03T16:30:00.000Z"); // 23:30 Bangkok
  assert.match(formatted, /23:30/);
  assert.doesNotMatch(formatted, /AM|PM/i);
});
