"use client";

import { useState } from "react";
import { splitAlertCopy } from "../../lib/alerts";
import { count } from "../../lib/pressing";
import {
  formatBoxFraction,
  formatShippingDateTime,
  formatThaiDate,
  packingMarketLabels,
  shippingSourceLabels,
  shippingStatusLabels,
  type ShippingTransferDetail,
} from "../../lib/shipping";
import { compose24hIso, split24hLocal, type Clock24hParts } from "../../lib/stock";
import type { Api } from "../../lib/types";
import { InlineAlert } from "../alert/inline-alert";
import { useAlert } from "../alert/provider";
import { Clock24hField } from "../clock-24h";
import { Field } from "../fields";
import { Facts, Modal } from "../pressing/shared";

interface LineFollowupDraft {
  id: number;
  sales_bill_date: string;
  sales_bill_no: string;
  received_on: string;
}

export default function TransferDetailModal({
  api,
  transfer,
  canCreate,
  canConfirm,
  canVoid,
  onEditDraft,
  onPrint,
  onSaved,
  onClose,
}: {
  api: Api;
  transfer: ShippingTransferDetail;
  canCreate: boolean;
  canConfirm: boolean;
  canVoid: boolean;
  onEditDraft: (detail: ShippingTransferDetail) => void;
  onPrint: (detail: ShippingTransferDetail) => void;
  onSaved: (message: string) => Promise<void>;
  onClose: () => void;
}) {
  const { confirm } = useAlert();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"view" | "confirm" | "followup" | "void">("view");

  const [dispatchClock, setDispatchClock] = useState<Clock24hParts>(() =>
    split24hLocal(transfer.transfer_at ? new Date(transfer.transfer_at) : new Date()),
  );
  const [receiveClock, setReceiveClock] = useState<Clock24hParts>(() => split24hLocal());
  const [voidReason, setVoidReason] = useState("");

  const [carrierName, setCarrierName] = useState(transfer.carrier_name ?? "");
  const [destinationProvince, setDestinationProvince] = useState(transfer.destination_province ?? "");
  const [shippingCost, setShippingCost] = useState(transfer.shipping_cost != null ? String(transfer.shipping_cost) : "");
  const [receiverName, setReceiverName] = useState(transfer.receiver_name ?? "");
  const [bkkAccountName, setBkkAccountName] = useState(transfer.bkk_account_name ?? "");
  const [followupLines, setFollowupLines] = useState<LineFollowupDraft[]>(() =>
    transfer.items.map((item) => ({
      id: item.id,
      sales_bill_date: item.sales_bill_date ?? "",
      sales_bill_no: item.sales_bill_no ?? "",
      received_on: item.received_on ?? "",
    })),
  );

  const totalBoxes = transfer.items.reduce((sum, i) => sum + i.boxes, 0);
  const totalLoose = transfer.items.reduce((sum, i) => sum + i.loose_pieces, 0);
  const totalPieces = transfer.items.reduce((sum, i) => sum + i.pieces, 0);

  const statusTone =
    transfer.status === "received"
      ? "good"
      : transfer.status === "dispatched"
        ? "info"
        : transfer.status === "voided"
          ? "danger"
          : "warning";

  async function handleConfirmDispatch() {
    setBusy(true);
    setError("");
    try {
      const dispatchedAt = compose24hIso(dispatchClock.date, dispatchClock.hour, dispatchClock.minute);
      await api(`/shipping/transfers/${transfer.id}/confirm`, "POST", { dispatched_at: dispatchedAt });
      await onSaved(`ยืนยันจัดส่งใบโอน ${transfer.transfer_no} และตัดยอดเรียบร้อยแล้ว`);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ยืนยันจัดส่งไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteDraft() {
    const ok = await confirm({
      tone: "danger",
      title: `ลบใบร่าง ${transfer.transfer_no}?`,
      detail: "ใบร่างนี้ยังไม่ตัดยอดสต็อก เมื่อลบแล้วจะไม่สามารถกู้คืนได้",
      confirmLabel: "ยืนยันลบใบร่าง",
      cancelLabel: "ยกเลิก",
    });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await api(`/shipping/transfers/${transfer.id}`, "DELETE");
      await onSaved(`ลบใบร่าง ${transfer.transfer_no} แล้ว`);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ลบใบร่างไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveFollowup(markAllReceived = false) {
    setBusy(true);
    setError("");
    try {
      const receivedAtIso = compose24hIso(receiveClock.date, receiveClock.hour, receiveClock.minute);
      await api(`/shipping/transfers/${transfer.id}/followup`, "PATCH", {
        carrier_name: carrierName.trim() || null,
        destination_province: destinationProvince.trim() || null,
        shipping_cost: shippingCost.trim() ? Number(shippingCost.trim()) : null,
        receiver_name: receiverName.trim() || null,
        bkk_account_name: bkkAccountName.trim() || null,
        items: followupLines.map((line) => ({
          id: line.id,
          sales_bill_date: line.sales_bill_date.trim() || null,
          sales_bill_no: line.sales_bill_no.trim() || null,
          received_on: line.received_on.trim() || null,
        })),
        ...(markAllReceived
          ? { mark_all_received: true, received_on: receiveClock.date, received_at: receivedAtIso }
          : {}),
      });
      await onSaved(
        markAllReceived
          ? `บันทึกยืนยันรับสินค้าครบทั้งใบ ${transfer.transfer_no} แล้ว`
          : `บันทึกบิลขาย/วันที่รับสินค้าของ ${transfer.transfer_no} แล้ว`,
      );
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "บันทึกข้อมูลติดตามไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function handleVoid() {
    if (!voidReason.trim()) {
      setError("กรุณาระบุเหตุผลในการยกเลิกใบโอน");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api(`/shipping/transfers/${transfer.id}/void`, "POST", { reason: voidReason.trim() });
      await onSaved(`ยกเลิกใบโอน ${transfer.transfer_no} และคืนยอดสต็อกเรียบร้อยแล้ว`);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ยกเลิกใบโอนไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`ใบโอนจัดส่ง ${transfer.transfer_no}`} size="lg" busy={busy} onClose={onClose}>
      <div className="modal-body order-group-form-body">
        {error ? <InlineAlert tone="error" {...splitAlertCopy(error, "ดำเนินการใบโอนไม่สำเร็จ")} /> : null}

        <div className="pressing-actions">
          <span className={`badge ${statusTone}`}>
            <i aria-hidden="true" />
            {shippingStatusLabels[transfer.status]}
          </span>
          <span className="badge neutral">บรรจุ: {packingMarketLabels[transfer.packing_market]}</span>
          <span className="badge info">
            รวม {count(transfer.items.length)} รายการ · {formatBoxFraction(totalBoxes, totalLoose)} กล่อง · {count(totalPieces)} ชิ้น
          </span>
        </div>

        <Facts
          values={{
            "เลขที่ใบโอน": transfer.transfer_no,
            "วันเวลาจัดส่ง (24 ชม.)": formatShippingDateTime(transfer.transfer_at),
            "คลังต้นทางหลัก": transfer.source_warehouse,
            "ปลายทาง (Customer from)": transfer.destination_name,
            "ผู้ขนส่ง / รถ": transfer.carrier_name,
            "จังหวัด / พื้นที่ส่ง": transfer.destination_province,
            "ค่าขนส่ง (บาท)": transfer.shipping_cost != null ? count(transfer.shipping_cost) : null,
            "หมายเหตุ": transfer.note,
            "ผู้สร้าง / เวลา": transfer.created_by_username ? `${transfer.created_by_username} · ${formatShippingDateTime(transfer.created_at)}` : null,
            "ยืนยันจัดส่งเมื่อ": transfer.dispatched_at ? `${transfer.dispatched_by_username ?? ""} · ${formatShippingDateTime(transfer.dispatched_at)}` : null,
            "รับสินค้าครบเมื่อ": transfer.received_at ? `${transfer.received_by_username ?? ""} · ${formatShippingDateTime(transfer.received_at)}` : null,
            "ยกเลิกเมื่อ / เหตุผล": transfer.voided_at ? `${formatShippingDateTime(transfer.voided_at)} · ${transfer.void_reason ?? ""}` : null,
          }}
        />

        {mode === "confirm" ? (
          <section className="form-section">
            <span className="form-section-title">ยืนยันจัดส่งและตัดยอดสินค้า</span>
            <p className="helper" style={{ marginBottom: 10 }}>
              เมื่อยืนยันแล้ว ระบบจะตัดยอดคงเหลือรอจัดส่งของใบสั่งผลิต และสร้างรายการเบิกออกจากสต็อกสินค้าสำเร็จอัตโนมัติ
            </p>
            <Clock24hField label="วันเวลายืนยันปล่อยของ" value={dispatchClock} onChange={setDispatchClock} />
            <div className="row-actions" style={{ marginTop: 12 }}>
              <button type="button" className="button primary" disabled={busy} onClick={() => void handleConfirmDispatch()}>
                {busy ? "กำลังยืนยัน…" : "ยืนยันจัดส่งและตัดยอดจริง"}
              </button>
              <button type="button" className="button secondary" disabled={busy} onClick={() => setMode("view")}>
                ยกเลิก
              </button>
            </div>
          </section>
        ) : null}

        {mode === "void" ? (
          <section className="form-section">
            <span className="form-section-title">ยกเลิกใบโอนจัดส่ง (Void)</span>
            <p className="helper" style={{ marginBottom: 10 }}>
              ระบบจะเก็บประวัติใบโอนนี้ไว้ในสถานะ "ยกเลิก" และคืนยอดพร้อมส่งออเดอร์กับสต็อกสินค้าสำเร็จที่ตัดไปโดยอัตโนมัติ
            </p>
            <Field
              label="เหตุผลในการยกเลิก"
              required
              value={voidReason}
              placeholder="เช่น เปลี่ยนคันรถ, ยกเลิกเที่ยวส่ง, ออกเลขใบโอนผิด"
              onChange={(e) => setVoidReason(e.target.value)}
            />
            <div className="row-actions" style={{ marginTop: 12 }}>
              <button type="button" className="button danger" disabled={busy} onClick={() => void handleVoid()}>
                {busy ? "กำลังยกเลิก…" : "ยืนยันยกเลิกใบโอนและคืนยอด"}
              </button>
              <button type="button" className="button secondary" disabled={busy} onClick={() => setMode("view")}>
                กลับ
              </button>
            </div>
          </section>
        ) : null}

        {mode === "followup" ? (
          <section className="form-section">
            <span className="form-section-title">บันทึกบิลขาย / วันที่รับสินค้า / ข้อมูลขนส่งย้อนหลัง</span>
            <div className="form-grid" style={{ marginBottom: 10 }}>
              <Field label="ผู้ขนส่ง / รถ" value={carrierName} onChange={(e) => setCarrierName(e.target.value)} />
              <Field label="จังหวัด / พื้นที่ส่ง" value={destinationProvince} onChange={(e) => setDestinationProvince(e.target.value)} />
              <Field label="ค่าขนส่ง (บาท)" type="number" min={0} step="0.01" value={shippingCost} onChange={(e) => setShippingCost(e.target.value)} />
              <Field label="ผู้รับของ (ปลายทาง)" value={receiverName} onChange={(e) => setReceiverName(e.target.value)} />
              <Field label="บัญชี-กรุงเทพฯ" value={bkkAccountName} onChange={(e) => setBkkAccountName(e.target.value)} />
            </div>

            <div className="table-wrap" style={{ marginBottom: 12 }}>
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>รายการ / JOB NO</th>
                    <th>วันที่บิลขาย</th>
                    <th>เลขที่บิลขาย</th>
                    <th>วันที่รับสินค้า</th>
                  </tr>
                </thead>
                <tbody>
                  {transfer.items.map((item, idx) => {
                    const draft = followupLines[idx];
                    return (
                      <tr key={item.id}>
                        <td>{item.line_no}</td>
                        <td>
                          <strong>{item.product_label}</strong>
                          <span className="subtext">{item.job_no || "—"} · {item.customer_name || "—"}</span>
                        </td>
                        <td>
                          <input
                            type="date"
                            value={draft?.sales_bill_date ?? ""}
                            onChange={(e) =>
                              setFollowupLines((prev) =>
                                prev.map((l) => (l.id === item.id ? { ...l, sales_bill_date: e.target.value } : l)),
                              )
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            placeholder="เลขที่บิล"
                            value={draft?.sales_bill_no ?? ""}
                            onChange={(e) =>
                              setFollowupLines((prev) =>
                                prev.map((l) => (l.id === item.id ? { ...l, sales_bill_no: e.target.value } : l)),
                              )
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="date"
                            value={draft?.received_on ?? ""}
                            onChange={(e) =>
                              setFollowupLines((prev) =>
                                prev.map((l) => (l.id === item.id ? { ...l, received_on: e.target.value } : l)),
                              )
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <Clock24hField label="วันเวลารับสินค้า (กรณีรับครบทั้งใบ)" value={receiveClock} onChange={setReceiveClock} />

            <div className="row-actions" style={{ marginTop: 12 }}>
              <button type="button" className="button primary" disabled={busy} onClick={() => void handleSaveFollowup(false)}>
                {busy ? "กำลังบันทึก…" : "บันทึกข้อมูลรายบรรทัด"}
              </button>
              <button type="button" className="button info-soft" disabled={busy} onClick={() => void handleSaveFollowup(true)}>
                ยืนยันรับสินค้าครบทั้งใบ
              </button>
              <button type="button" className="button secondary" disabled={busy} onClick={() => setMode("view")}>
                ยกเลิก
              </button>
            </div>
          </section>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>คลัง</th>
                  <th>รายการ / แหล่งที่มา</th>
                  <th className="num-col">กล่อง</th>
                  <th className="num-col">ชิ้น</th>
                  <th>JOB NO / ลูกค้า</th>
                  <th>บิลขาย</th>
                  <th>รับสินค้า</th>
                </tr>
              </thead>
              <tbody>
                {transfer.items.map((item) => (
                  <tr key={item.id}>
                    <td>{item.line_no}</td>
                    <td>{item.source_warehouse}</td>
                    <td>
                      <strong>{item.product_label}</strong>
                      <span className="subtext">
                        {item.detail_label || "—"} · {shippingSourceLabels[item.source_kind]}
                        {item.box_label_snapshot ? ` · กล่อง ${item.box_label_snapshot}` : ""}
                      </span>
                    </td>
                    <td className="num-col">{formatBoxFraction(item.boxes, item.loose_pieces)}</td>
                    <td className="num-col"><strong>{count(item.pieces)}</strong></td>
                    <td>
                      <strong>{item.job_no || "—"}</strong>
                      <span className="subtext">
                        {item.customer_name || "—"}
                        {item.line_note ? ` (${item.line_note})` : ""}
                      </span>
                    </td>
                    <td>
                      {item.sales_bill_no || item.sales_bill_date ? (
                        <>
                          <strong>{item.sales_bill_no || "—"}</strong>
                          <span className="subtext">{item.sales_bill_date ? formatThaiDate(item.sales_bill_date) : ""}</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{item.received_on ? formatThaiDate(item.received_on) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="modal-foot">
        <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
          ปิด
        </button>
        <div className="row-actions">
          <button type="button" className="button info-soft" disabled={busy} onClick={() => onPrint(transfer)}>
            พิมพ์ใบโอน A4
          </button>
          {transfer.status === "draft" && canCreate ? (
            <>
              <button type="button" className="button warning" disabled={busy} onClick={() => onEditDraft(transfer)}>
                แก้ไขใบร่าง
              </button>
              <button type="button" className="button danger-soft" disabled={busy} onClick={() => void handleDeleteDraft()}>
                ลบใบร่าง
              </button>
            </>
          ) : null}
          {transfer.status === "draft" && canConfirm && mode !== "confirm" ? (
            <button type="button" className="button primary" disabled={busy} onClick={() => setMode("confirm")}>
              ยืนยันจัดส่ง
            </button>
          ) : null}
          {(transfer.status === "dispatched" || transfer.status === "received") && canConfirm && mode !== "followup" ? (
            <button type="button" className="button primary" disabled={busy} onClick={() => setMode("followup")}>
              บันทึกบิลขาย / รับสินค้า
            </button>
          ) : null}
          {(transfer.status === "dispatched" || transfer.status === "received") && canVoid && mode !== "void" ? (
            <button type="button" className="button danger-soft" disabled={busy} onClick={() => setMode("void")}>
              ยกเลิกใบโอน
            </button>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
