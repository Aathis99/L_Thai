import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createAlertStore,
  MAX_VISIBLE_TOASTS,
  resolveToastDuration,
  splitAlertCopy,
} from "../src/lib/alerts.ts";

test("resolveToastDuration follows spec timing per tone and actionable warning stickiness", () => {
  assert.equal(resolveToastDuration({ tone: "success" }), 3800);
  assert.equal(resolveToastDuration({ tone: "info" }), 3800);
  assert.equal(resolveToastDuration({ tone: "warning" }), 6000);
  assert.equal(resolveToastDuration({ tone: "warning", actionLabel: "โหลดล่าสุด" }), 0);
  assert.equal(resolveToastDuration({ tone: "error" }), 0);
});

test("deduplicates identical toasts by incrementing count, refreshing updatedAt, and bumping topLayerTick", () => {
  let t = 1000;
  const store = createAlertStore(() => (t += 100));
  const id1 = store.pushToast({ tone: "warning", title: "กรุณากรอกเลขบิล", detail: "ห้ามเว้นว่าง", scope: "clay" });
  const tick1 = store.getSnapshot().topLayerTick;
  const id2 = store.pushToast({ tone: "warning", title: "กรุณากรอกเลขบิล", detail: "ห้ามเว้นว่าง", scope: "clay" });
  assert.equal(id2, id1);
  const snap = store.getSnapshot();
  assert.equal(snap.toasts.length, 1);
  assert.equal(snap.toasts[0].count, 2);
  assert.equal(snap.toasts[0].scope, "clay");
  assert.ok(snap.topLayerTick > tick1);
});

test("caps visible toasts at 3 and evicts auto-dismiss toasts before sticky errors", () => {
  const store = createAlertStore();
  assert.equal(MAX_VISIBLE_TOASTS, 3);
  store.pushToast({ tone: "error", title: "Err 1" });
  store.pushToast({ tone: "info", title: "Info 1" });
  store.pushToast({ tone: "success", title: "Ok 1" });
  store.pushToast({ tone: "error", title: "Err 2" });
  assert.deepEqual(store.getSnapshot().toasts.map((x) => x.title), ["Err 1", "Ok 1", "Err 2"]);

  store.clearToasts();
  store.pushToast({ tone: "error", title: "E1" });
  store.pushToast({ tone: "error", title: "E2" });
  store.pushToast({ tone: "error", title: "E3" });
  store.pushToast({ tone: "error", title: "E4" });
  assert.deepEqual(store.getSnapshot().toasts.map((x) => x.title), ["E2", "E3", "E4"]);
});

test("clearToasts clears only matching scope or all when omitted", () => {
  const store = createAlertStore();
  store.pushToast({ tone: "error", title: "Form err", scope: "qc-form" });
  store.pushToast({ tone: "success", title: "Saved" });
  store.clearToasts("qc-form");
  assert.deepEqual(store.getSnapshot().toasts.map((x) => x.title), ["Saved"]);
  store.clearToasts();
  assert.equal(store.getSnapshot().toasts.length, 0);
});

test("confirm queues overlapping requests sequentially and resolves false on cancel", async () => {
  const store = createAlertStore();
  const p1 = store.confirm({ tone: "danger", title: "ลบสี", detail: "ยืนยัน?", confirmLabel: "ยืนยันลบ" });
  const p2 = store.confirm({ tone: "warning", title: "ปิดฟอร์ม", detail: "ยังไม่บันทึก", confirmLabel: "ปิด" });
  assert.equal(store.getSnapshot().confirm?.title, "ลบสี");
  assert.equal(store.getSnapshot().confirm?.cancelLabel, "ยกเลิก");
  store.resolveConfirm(false);
  assert.equal(await p1, false);
  assert.equal(store.getSnapshot().confirm?.title, "ปิดฟอร์ม");
  store.resolveConfirm(true);
  assert.equal(await p2, true);
  assert.equal(store.getSnapshot().confirm, null);
});

test("splitAlertCopy separates Thai colon titles and protects against empty messages", () => {
  assert.deepEqual(splitAlertCopy("เวลาไม่สัมพันธ์กัน: เวลาคัดต้องไม่ก่อนเอาของลง", "ไม่สามารถทำรายการได้"), {
    title: "เวลาไม่สัมพันธ์กัน",
    detail: "เวลาคัดต้องไม่ก่อนเอาของลง",
  });
  assert.deepEqual(splitAlertCopy("บันทึกข้อมูลเรียบร้อยแล้ว", "สำเร็จ"), {
    title: "บันทึกข้อมูลเรียบร้อยแล้ว",
  });
  assert.deepEqual(splitAlertCopy("   ", "ไม่สามารถทำรายการได้"), {
    title: "ไม่สามารถทำรายการได้",
  });
});
