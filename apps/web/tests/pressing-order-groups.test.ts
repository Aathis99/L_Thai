import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createEmptyLineDraft,
  duplicateLineDraft,
  findDuplicateDraftLines,
  orderGroupProgressStatus,
  orderGroupTitle,
  orderLineBadge,
  orderName,
  type ProductionOrder,
  type ProductionOrderGroup,
} from "../src/lib/pressing.ts";

const baseOrder: ProductionOrder = {
  id: 12,
  group_id: 4,
  line_no: 2,
  group_line_count: 5,
  type_id: 1,
  purpose: "customer",
  customer_reference: "OD-6901",
  target_pieces: 550,
  pressed_pieces: 250,
  short_pieces: 300,
  over_pieces: 0,
  has_entries: true,
  has_issues: false,
};

test("orderLineBadge and orderName show line numbers only for multi-item order groups", () => {
  assert.equal(orderLineBadge(baseOrder), "รายการที่ 2/5");
  assert.equal(orderName(baseOrder), "ใบสั่ง #12 · OD-6901 · รายการที่ 2/5");

  const singleLine: ProductionOrder = { ...baseOrder, line_no: 1, group_line_count: 1 };
  assert.equal(orderLineBadge(singleLine), "");
  assert.equal(orderName(singleLine), "ใบสั่ง #12 · OD-6901");

  const legacy: ProductionOrder = { ...baseOrder, group_id: null, line_no: null, group_line_count: undefined };
  assert.equal(orderLineBadge(legacy), "");
  assert.equal(orderName(legacy), "ใบสั่ง #12 · OD-6901");
});

test("orderGroupTitle and orderGroupProgressStatus summarize grouped and standalone orders", () => {
  const group: ProductionOrderGroup = {
    group_key: 4,
    group_id: 4,
    purpose: "customer",
    customer_reference: "OD-6901",
    note: "โครงการ A",
    created_at: "2026-12-08T03:00:00Z",
    latest_order_id: 16,
    line_count: 5,
    short_lines: 3,
    complete_lines: 2,
    over_lines: 0,
    completed_lines: 2,
    total_target_pieces: 2000,
    total_pressed_pieces: 900,
    total_short_pieces: 1100,
    total_over_pieces: 0,
    total_target_sqm: 25.5,
    has_entries: true,
    has_issues: false,
    has_mesh: false,
    can_delete: false,
    can_edit_reference: false,
    lines: [baseOrder],
  };

  assert.equal(orderGroupTitle(group), "ใบสั่ง #G4 · OD-6901");
  assert.equal(orderGroupProgressStatus(group), "short");
  assert.equal(orderGroupProgressStatus({ short_lines: 0, over_lines: 0 }), "complete");
  assert.equal(orderGroupProgressStatus({ short_lines: 0, over_lines: 1 }), "over");

  const stockNoRef = { ...group, purpose: "stock" as const, customer_reference: null };
  assert.equal(orderGroupTitle(stockNoRef), "ใบสั่ง #G4 · เก็บสต็อก");

  const standalone = { ...group, group_id: null, lines: [{ ...baseOrder, group_line_count: 1 }] };
  assert.equal(orderGroupTitle(standalone), "ใบสั่ง #12 · OD-6901");
});

test("findDuplicateDraftLines flags identical product+clay+color combinations without false positives", () => {
  const line1 = {
    ...createEmptyLineDraft("l1"),
    productId: "2",
    clayTypeId: "1",
    colorId: "10",
    quantity: "500",
  };
  // Same product and clay, DIFFERENT glaze color -> NOT duplicate
  const line2 = { ...duplicateLineDraft(line1, "l2"), colorId: "11" };
  // Identical to line1 -> DUPLICATE (indices 0 and 2)
  const line3 = duplicateLineDraft(line1, "l3");
  // Incomplete draft -> ignored
  const line4 = createEmptyLineDraft("l4");

  const dups = findDuplicateDraftLines([line1, line2, line3, line4], "customer");
  assert.deepEqual(Array.from(dups).sort(), [0, 2]);

  // Stock preform duplicate check
  const p1 = { ...createEmptyLineDraft("p1", "preform"), typeId: "6", colorId: "" };
  const p2 = { ...createEmptyLineDraft("p2", "preform"), typeId: "6", colorId: "" };
  const p3 = { ...createEmptyLineDraft("p3", "preform"), typeId: "7", colorId: "" };
  const stockDups = findDuplicateDraftLines([p1, p2, p3], "stock");
  assert.deepEqual(Array.from(stockDups).sort(), [0, 1]);
});
