import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  buildAlertItems,
  compose24hIso,
  computeStockKpi,
  filterStockItems,
  finishedStockTotals,
  formatStockTime,
  itemStockStatus,
  split24hLocal,
  visibleStockTabs,
} from "../src/lib/stock.ts";

test("stock tabs follow the existing read permissions independently", () => {
  assert.deepEqual(visibleStockTabs(["pressing.read", "finishing.read"]).map(tab => tab.id), ["pressed", "finished"]);
  assert.deepEqual(visibleStockTabs(["pressing.read"]).map(tab => tab.id), ["pressed"]);
  assert.deepEqual(visibleStockTabs(["finishing.read"]).map(tab => tab.id), ["finished"]);
  assert.deepEqual(visibleStockTabs(["pressing.issue", "finishing.stock"]), []);
});

test("stock tabs expand into centralized hub when stock.read is granted", () => {
  const categories = [
    { id: 2, code: "SUPPLIES", name: "อุปกรณ์และของใช้", description: "", sort_order: 20, active: true, total_items: 2, active_items: 2 },
    { id: 1, code: "FUEL", name: "น้ำมันและเชื้อเพลิง", description: "", sort_order: 10, active: true, total_items: 1, active_items: 1 },
    { id: 3, code: "OLD", name: "หมวดปิดใช้งาน", description: "", sort_order: 30, active: false, total_items: 0, active_items: 0 },
  ];
  assert.deepEqual(
    visibleStockTabs(["stock.read"], categories).map(tab => tab.id),
    ["overview", "finished", "category:1", "category:2", "history"],
  );
  assert.deepEqual(
    visibleStockTabs(["stock.read", "pressing.read"], categories).map(tab => tab.id),
    ["overview", "finished", "pressed", "category:1", "category:2", "history"],
  );
});

test("itemStockStatus, computeStockKpi, buildAlertItems and filterStockItems follow active-only and mutually exclusive rules", () => {
  const items = [
    { id: 1, category_id: 1, code: "FUEL-001", name: "น้ำมันดีเซล", tags: "เชื้อเพลิง", unit: "ลิตร", quantity: 100, min_quantity: 20, location: "ถัง A", note: "", active: true, has_image: false, image_updated_at: null, movement_count: 1 },
    { id: 2, category_id: 2, code: "SUP-001", name: "ไม้กวาดดอกหญ้า", tags: "ทำความสะอาด", unit: "ด้าม", quantity: 3, min_quantity: 5, location: "ห้องเก็บของ", note: "", active: true, has_image: false, image_updated_at: null, movement_count: 1 },
    { id: 3, category_id: 2, code: "SUP-002", name: "ถุงมือผ้า", tags: "เซฟตี้", unit: "คู่", quantity: 0, min_quantity: 10, location: "ชั้น B2", note: "", active: true, has_image: false, image_updated_at: null, movement_count: 2 },
    { id: 4, category_id: 2, code: "SUP-003", name: "ของเลิกใช้", tags: "", unit: "ชิ้น", quantity: 0, min_quantity: 5, location: "", note: "", active: false, has_image: false, image_updated_at: null, movement_count: 1 },
    { id: 5, category_id: 1, code: "FUEL-002", name: "น้ำมันเครื่อง", tags: "", unit: "ลิตร", quantity: 5, min_quantity: 0, location: "ชั้น C", note: "", active: true, has_image: false, image_updated_at: null, movement_count: 0 },
  ];

  assert.equal(itemStockStatus(items[0]), "ok");
  assert.equal(itemStockStatus(items[1]), "low");
  assert.equal(itemStockStatus(items[2]), "out");
  assert.equal(itemStockStatus(items[3]), "inactive");
  assert.equal(itemStockStatus(items[4]), "ok");

  assert.deepEqual(computeStockKpi(items, 7), {
    activeItems: 4,
    lowStockCount: 1,
    outOfStockCount: 1,
    todayMovements: 7,
  });

  // Alert items sort out-of-stock first, then low-stock, excluding inactive
  assert.deepEqual(buildAlertItems(items).map(i => i.code), ["SUP-002", "SUP-001"]);

  // Search by name, code, tags, location & status filters
  assert.deepEqual(filterStockItems(items, { query: "ไม้กวาด" }).map(i => i.code), ["SUP-001"]);
  assert.deepEqual(filterStockItems(items, { query: "ชั้น b2" }).map(i => i.code), ["SUP-002"]);
  assert.deepEqual(filterStockItems(items, { query: "เซฟตี้" }).map(i => i.code), ["SUP-002"]);
  assert.deepEqual(filterStockItems(items, { status: "inactive" }).map(i => i.code), ["SUP-003"]);
  assert.deepEqual(filterStockItems(items, { categoryId: 2, status: "all" }).map(i => i.code), ["SUP-001", "SUP-002"]);
  assert.deepEqual(filterStockItems(items, { categoryId: 2, status: "low" }).map(i => i.code), ["SUP-001"]);
  assert.deepEqual(filterStockItems(items, { categoryId: 2, status: "out" }).map(i => i.code), ["SUP-002"]);
});

test('finished stock keeps grades and unnamed colors separate and excludes reversed receipts',()=>{
 const base={type_id:1,clay:'ขาว',color_id:2,color_name:'ฟ้า'};
 const totals=finishedStockTotals([{...base,grade:'A+',pieces:10},{...base,grade:'A-',pieces:5},{...base,grade:'A+',pieces:2},
  {...base,grade:null,pieces:7},{...base,grade:'A+',pieces:100,voided_at:'2026-11-20'},
  {...base,color_id:null,color_name:'เขียว',grade:'A+',pieces:3},{...base,color_id:null,color_name:'แดง',grade:'A+',pieces:4}]);
 assert.deepEqual(totals.map(x=>[x.color_name,x.grade,x.pieces]),[['ฟ้า','A+',12],['ฟ้า','A-',5],['ฟ้า',null,7],['เขียว','A+',3],['แดง','A+',4]]);
});

test("finished stock preserves separate sales products that share one production profile", () => {
 const base = { type_id: 1, clay: "ขาว", color_id: 2, color_name: "ฟ้า", grade: "A+" };
 const receipts = [{ ...base, product_id: 10, pieces: 5 }, { ...base, product_id: 11, pieces: 7 },
  { ...base, product_id: 10, pieces: 2 }, { ...base, product_id: null, pieces: 3 }];
 assert.deepEqual(finishedStockTotals(receipts).map(item => [item.product_id, item.pieces]), [[10, 7], [11, 7], [null, 3]]);
 assert.equal(receipts[0].pieces, 5);
});

test("finished stock combines QC receipts with opening/out/adjust movements and ignores voided rows", () => {
  const base = { type_id: 1, product_id: 10, clay: "ขาว", color_id: 2, color_name: "ฟ้า", grade: "A+" };
  const receipts = [
    { ...base, pieces: 40, voided_at: null },
    { ...base, pieces: 100, voided_at: "2026-12-01T10:00:00Z" },
  ];
  const movements = [
    { ...base, pieces_delta: 10, voided_at: null },
    { ...base, pieces_delta: -15, voided_at: null },
    { ...base, pieces_delta: -999, voided_at: "2026-12-01T11:00:00Z" },
  ];
  const totals = finishedStockTotals(receipts, movements);
  assert.equal(totals.length, 1);
  assert.equal(totals[0].pieces, 35);
});

test("24-hour time rule: compose24hIso, split24hLocal, and formatStockTime enforce strict 00:00-23:59 Bangkok time", () => {
  assert.equal(compose24hIso("2026-12-02", "00", "05"), "2026-12-02T00:05:00+07:00");
  assert.equal(compose24hIso("2026-12-02", "14", "30"), "2026-12-02T14:30:00+07:00");
  assert.equal(compose24hIso("2026-12-02", "23", "59"), "2026-12-02T23:59:00+07:00");
  assert.throws(() => compose24hIso("2026-12-02", "24", "00"));
  assert.throws(() => compose24hIso("2026-12-02", "12", "60"));
  assert.throws(() => compose24hIso("2026-02-30", "10", "00"));

  assert.deepEqual(split24hLocal(new Date("2026-12-02T07:05:00Z")), {
    date: "2026-12-02",
    hour: "14",
    minute: "05",
  });
  assert.deepEqual(split24hLocal(new Date("2026-12-02T17:09:00Z")), {
    date: "2026-12-03",
    hour: "00",
    minute: "09",
  });

  const formattedAfternoon = formatStockTime("2026-12-02T14:05:00+07:00");
  assert.match(formattedAfternoon, /14:05/);
  assert.doesNotMatch(formattedAfternoon, /AM|PM/i);
  const formattedMidnight = formatStockTime("2026-12-02T00:07:00+07:00");
  assert.match(formattedMidnight, /00:07/);
});

test("24-hour time rule static guard: no native datetime-local or time inputs exist in apps/web/src", () => {
  const root = fileURLToPath(new URL("../src", import.meta.url));
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = `${dir}/${entry}`;
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(full)) files.push(full);
    }
  };
  walk(root);

  const violations: string[] = [];
  for (const file of files) {
    const content = readFileSync(file, "utf8");
    if (/type\s*=\s*["'](datetime-local|time)["']/.test(content)) {
      violations.push(file);
    }
  }
  assert.deepEqual(violations, []);
});
