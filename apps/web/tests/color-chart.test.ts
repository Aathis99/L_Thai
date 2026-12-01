import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildPaginationSlots,
  canManageColorChart,
  canOpenColorChart,
  colorAtmosphereCode,
  filterColorChart,
  paginateColorChart,
  splitColorChartName,
  type ColorChartItem,
} from "../src/lib/color-chart.ts";

const items: ColorChartItem[] = [
  { id: 12, display_order: 1, name: "ดินแดง (TERRA COTTA)", note: null, reference_temperature_c: null, reference_temperature_max_c: null, atmosphere_code: "O", atmosphere_name_th: "ออกซิเจน", has_image: false },
  { id: 5, display_order: 2, name: "ดินแดงเคลือบใส (GLOOSSY GLAZED TERRA  COTTA)", note: null, reference_temperature_c: null, reference_temperature_max_c: null, atmosphere_code: "R", atmosphere_name_th: "รีดักชัน", has_image: false },
  { id: 9, display_order: 6, name: "ขาวฟ้า", note: "แยกตอนเผา", reference_temperature_c: null, reference_temperature_max_c: null, atmosphere_name_th: null, has_image: true },
];

test("searches full names case-insensitively and keeps the chart order despite extra spaces", () => {
  assert.deepEqual(filterColorChart(items, "  terra  cotta ").map((item) => item.id), [12, 5]);
});

test("searches Thai names without changing the name shown to the reader", () => {
  assert.deepEqual(filterColorChart(items, "เคลือบใส").map((item) => item.name), ["ดินแดงเคลือบใส (GLOOSSY GLAZED TERRA  COTTA)"]);
});

test("an empty search keeps all entries in chart order", () => {
  assert.deepEqual(filterColorChart(items, " \t ").map((item) => item.id), [12, 5, 9]);
});

test("filters by firing atmosphere code cleanly alongside search query", () => {
  assert.deepEqual(filterColorChart(items, "", "O").map((item) => item.id), [12]);
  assert.deepEqual(filterColorChart(items, "", "R").map((item) => item.id), [5]);
  assert.deepEqual(filterColorChart(items, "terra", "R").map((item) => item.id), [5]);
  assert.equal(colorAtmosphereCode({ atmosphere_code: undefined, atmosphere_name_th: "รีดักชัน" }), "R");
  assert.equal(colorAtmosphereCode({ atmosphere_code: undefined, atmosphere_name_th: "ออกซิเจน" }), "O");
  assert.equal(colorAtmosphereCode({ atmosphere_code: null, atmosphere_name_th: null }), null);
});

test("splits Thai primary name and parenthetical English secondary name cleanly", () => {
  assert.deepEqual(splitColorChartName("ดินสีสีแกรนิตเคลือบใส  (GLOOSSY GLAZED GRANITE)"), {
    primary: "ดินสีสีแกรนิตเคลือบใส",
    secondary: "GLOOSSY GLAZED GRANITE",
  });
  assert.deepEqual(splitColorChartName("วาดลาย"), {
    primary: "วาดลาย",
    secondary: null,
  });
});

test("paginates slices accurately and clamps out-of-range pages", () => {
  const ninety = Array.from({ length: 90 }, (_, index) => index + 1);
  const first = paginateColorChart(ninety, 1, 15);
  assert.equal(first.page, 1);
  assert.equal(first.totalPages, 6);
  assert.equal(first.start, 1);
  assert.equal(first.end, 15);
  assert.equal(first.items.length, 15);

  const clamped = paginateColorChart(ninety, 99, 15);
  assert.equal(clamped.page, 6);
  assert.equal(clamped.start, 76);
  assert.equal(clamped.end, 90);

  const empty = paginateColorChart([], 2, 15);
  assert.equal(empty.page, 1);
  assert.equal(empty.totalPages, 1);
  assert.equal(empty.start, 0);
  assert.equal(empty.end, 0);
  assert.deepEqual(empty.items, []);
});

test("builds compact ideal pagination slots with smart ellipses", () => {
  assert.deepEqual(buildPaginationSlots(1, 1), [1]);
  assert.deepEqual(buildPaginationSlots(3, 6), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(buildPaginationSlots(1, 10), [1, 2, 3, 4, "ellipsis", 10]);
  assert.deepEqual(buildPaginationSlots(5, 10), [1, "ellipsis", 4, 5, 6, "ellipsis", 10]);
  assert.deepEqual(buildPaginationSlots(9, 10), [1, "ellipsis", 7, 8, 9, 10]);
});

test("reading requires view permission and editing requires both permissions", () => {
  assert.equal(canOpenColorChart(["color_chart.manage"]), false);
  assert.equal(canOpenColorChart(["color_chart.read"]), true);
  assert.equal(canManageColorChart(["color_chart.read"]), false);
  assert.equal(canManageColorChart(["color_chart.manage"]), false);
  assert.equal(canManageColorChart(["color_chart.read", "color_chart.manage"]), true);
});
