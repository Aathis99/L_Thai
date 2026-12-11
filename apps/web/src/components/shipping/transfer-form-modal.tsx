"use client";

import { memo, useCallback, useMemo, useRef, useState, type FormEvent } from "react";
import { splitAlertCopy } from "../../lib/alerts";
import { count } from "../../lib/pressing";
import {
  computeBoxesFromPieces,
  computePiecesFromBoxes,
  createEmptyManualDraftLine,
  createShippingRequestKey,
  formatBoxFraction,
  orderQueueToDraftLine,
  packingMarketLabels,
  resolvePiecesPerBox,
  shippingSourceLabels,
  stockQueueKey,
  stockQueueToDraftLine,
  type PackingMarket,
  type ShippingOverviewResponse,
  type ShippingProductOption,
  type ShippingTransferDetail,
  type ShippingTransferDraftLine,
} from "../../lib/shipping";
import { compose24hIso, split24hLocal, type Clock24hParts } from "../../lib/stock";
import type { Api } from "../../lib/types";
import { InlineAlert } from "../alert/inline-alert";
import { scrollFormToAlert } from "../alert/provider";
import { Clock24hField } from "../clock-24h";
import { Field } from "../fields";
import { Modal } from "../pressing/shared";
import { EmployeePicker } from "../ui/employee-picker";
import { normalizeEmployeeOption } from "../../lib/employee-selection";

interface LineRowProps {
  index: number;
  total: number;
  line: ShippingTransferDraftLine;
  packingMarket: PackingMarket;
  products: ShippingProductOption[];
  onPatch: (key: string, patch: Partial<ShippingTransferDraftLine>) => void;
  onRemove: (key: string) => void;
}

const TransferLineRow = memo(function TransferLineRow({
  index,
  total,
  line,
  packingMarket,
  products,
  onPatch,
  onRemove,
}: LineRowProps) {
  const piecesNum = Number(line.pieces) || 0;
  const overMax = line.max_available != null && piecesNum > line.max_available;
  const perBox = line.pieces_per_box;

  const handlePiecesChange = (raw: string) => {
    const num = /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : 0;
    if (perBox && perBox > 0 && num > 0) {
      const calc = computeBoxesFromPieces(num, perBox);
      onPatch(line.key, { pieces: raw, boxes: String(calc.boxes), loose_pieces: String(calc.loosePieces) });
    } else {
      onPatch(line.key, { pieces: raw });
    }
  };

  const handleBoxChange = (nextBoxes: string, nextLoose: string) => {
    const b = /^\d+$/.test(nextBoxes.trim()) ? Number(nextBoxes.trim()) : 0;
    const l = /^\d+$/.test(nextLoose.trim()) ? Number(nextLoose.trim()) : 0;
    if (perBox && perBox > 0) {
      const calcPieces = computePiecesFromBoxes(b, l, perBox);
      onPatch(line.key, {
        boxes: nextBoxes,
        loose_pieces: nextLoose,
        ...(calcPieces > 0 ? { pieces: String(calcPieces) } : {}),
      });
    } else {
      onPatch(line.key, { boxes: nextBoxes, loose_pieces: nextLoose });
    }
  };

  const handleManualProductPick = (productIdStr: string) => {
    if (!productIdStr) {
      onPatch(line.key, {
        product_id: null,
        box_type_id: null,
        box_label_snapshot: "",
        pieces_per_box_domestic: null,
        pieces_per_box_export: null,
        pieces_per_box: null,
        packing_note: null,
      });
      return;
    }
    const prod = products.find((p) => p.id === Number(productIdStr));
    if (!prod) return;
    const nextPerBox = resolvePiecesPerBox(packingMarket, prod.pieces_per_box_domestic, prod.pieces_per_box_export);
    const calc = piecesNum > 0 && nextPerBox ? computeBoxesFromPieces(piecesNum, nextPerBox) : null;
    onPatch(line.key, {
      product_id: prod.id,
      product_label: line.product_label || `${prod.name}`,
      box_type_id: prod.box_type_id,
      box_label_snapshot: prod.box_code ?? "",
      pieces_per_box_domestic: prod.pieces_per_box_domestic,
      pieces_per_box_export: prod.pieces_per_box_export,
      pieces_per_box: nextPerBox,
      packing_note: prod.packing_note,
      ...(calc ? { boxes: String(calc.boxes), loose_pieces: String(calc.loosePieces) } : {}),
    });
  };

  return (
    <article className={`shipping-line-card${overMax ? " is-over" : ""}`}>
      <header className="shipping-line-head">
        <div className="shipping-line-title">
          <span className="order-draft-num">รายการที่ {index + 1}</span>
          <span className="badge neutral">{shippingSourceLabels[line.source_kind]}</span>
          {line.box_label_snapshot ? (
            <span className="badge info">
              กล่อง {line.box_label_snapshot}
              {perBox ? ` (${count(perBox)} แผ่น/กล่อง)` : ""}
            </span>
          ) : null}
          {line.max_available != null ? (
            <span className={`badge ${overMax ? "danger" : "good"}`}>
              คงเหลือ {count(line.max_available)} แผ่น
            </span>
          ) : null}
        </div>
        {total > 1 ? (
          <button
            type="button"
            className="button danger-soft order-draft-icon-btn"
            onClick={() => onRemove(line.key)}
          >
            ลบ
          </button>
        ) : null}
      </header>

      {line.packing_note ? (
        <p className="helper" style={{ margin: "0 0 8px" }}>
          หมายเหตุบรรจุมาตรฐาน: {line.packing_note}
        </p>
      ) : null}

      <div className="shipping-line-grid">
        <Field
          label="คลังต้นทาง"
          value={line.source_warehouse}
          onChange={(e) => onPatch(line.key, { source_warehouse: e.target.value })}
          required
        />
        {line.source_kind === "manual" ? (
          <label className="field">
            <span>ดึงข้อมูลสินค้าจากทะเบียน (ไม่บังคับ)</span>
            <select
              value={line.product_id != null ? String(line.product_id) : ""}
              onChange={(e) => handleManualProductPick(e.target.value)}
            >
              <option value="">— พิมพ์รายการอิสระ —</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.product_code} · {p.name}
                  {p.pieces_per_box_domestic ? ` (${p.pieces_per_box_domestic}/กล่อง)` : ""}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <Field
          label="รายการ (ขนาด/สินค้า)"
          value={line.product_label}
          onChange={(e) => onPatch(line.key, { product_label: e.target.value })}
          required
        />
        <Field
          label="สี / รายละเอียด / ติดตาข่าย"
          value={line.detail_label}
          onChange={(e) => onPatch(line.key, { detail_label: e.target.value })}
        />
        <Field
          label="จำนวนกล่องเต็ม"
          type="number"
          min={0}
          step={1}
          value={line.boxes}
          onChange={(e) => handleBoxChange(e.target.value, line.loose_pieces)}
        />
        <Field
          label="เศษชิ้น"
          type="number"
          min={0}
          step={1}
          value={line.loose_pieces}
          onChange={(e) => handleBoxChange(line.boxes, e.target.value)}
        />
        <Field
          label="จำนวนชิ้นรวม (ตัดยอด)"
          type="number"
          min={1}
          step={1}
          required
          value={line.pieces}
          onChange={(e) => handlePiecesChange(e.target.value)}
        />
        <Field
          label="JOB NO"
          value={line.job_no}
          placeholder="เช่น J690602, S690002, SAMPLE"
          onChange={(e) => onPatch(line.key, { job_no: e.target.value })}
        />
        <Field
          label="ลูกค้า"
          value={line.customer_name}
          placeholder="เช่น บจ.กรณิศ ก่อสร้าง"
          onChange={(e) => onPatch(line.key, { customer_name: e.target.value })}
        />
        <Field
          label="หมายเหตุรายการ (เช่น มาบางส่วน)"
          value={line.line_note}
          onChange={(e) => onPatch(line.key, { line_note: e.target.value })}
        />
      </div>
      <div className="shipping-line-foot">
        <span>
          แสดงในใบโอน: <strong>{formatBoxFraction(Number(line.boxes) || 0, Number(line.loose_pieces) || 0)}</strong> กล่อง ·{" "}
          <strong>{count(piecesNum)}</strong> ชิ้น
        </span>
      </div>
    </article>
  );
});

export default function TransferFormModal({
  api,
  overview,
  editing,
  initialLines,
  onSaved,
  onClose,
}: {
  api: Api;
  overview: ShippingOverviewResponse;
  editing?: ShippingTransferDetail | null;
  initialLines?: ShippingTransferDraftLine[];
  onSaved: (message: string) => Promise<void>;
  onClose: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const nextKeyRef = useRef(100);
  const requestIdRef = useRef(createShippingRequestKey());

  const [docPrefix, setDocPrefix] = useState(editing?.doc_prefix ?? overview.nextNumber.prefix ?? "T-B1");
  const [transferNo, setTransferNo] = useState(editing?.transfer_no ?? overview.nextNumber.transfer_no ?? "");
  const [packingMarket, setPackingMarket] = useState<PackingMarket>(editing?.packing_market ?? "domestic");
  const [clock, setClock] = useState<Clock24hParts>(() =>
    split24hLocal(editing?.transfer_at ? new Date(editing.transfer_at) : new Date()),
  );
  const [sourceWarehouse, setSourceWarehouse] = useState(editing?.source_warehouse ?? "TJ1");
  const [destinationName, setDestinationName] = useState(editing?.destination_name ?? "สำนักงานกรุงเทพฯ PLANT 1");
  const [carrierName, setCarrierName] = useState(editing?.carrier_name ?? "");
  const [destinationProvince, setDestinationProvince] = useState(editing?.destination_province ?? "");
  const [shippingCost, setShippingCost] = useState(editing?.shipping_cost != null ? String(editing.shipping_cost) : "");
  const [note, setNote] = useState(editing?.note ?? "");

  const [requesterEmpId, setRequesterEmpId] = useState(editing?.requester_employee_id != null ? String(editing.requester_employee_id) : "");
  const [approverEmpId, setApproverEmpId] = useState(editing?.approver_employee_id != null ? String(editing.approver_employee_id) : "");
  const [lampangAccEmpId, setLampangAccEmpId] = useState(editing?.lampang_account_employee_id != null ? String(editing.lampang_account_employee_id) : "");
  const [senderEmpId, setSenderEmpId] = useState(editing?.sender_employee_id != null ? String(editing.sender_employee_id) : "");
  const [receiverName, setReceiverName] = useState(editing?.receiver_name ?? "");
  const [bkkAccountName, setBkkAccountName] = useState(editing?.bkk_account_name ?? "");

  const [lines, setLines] = useState<ShippingTransferDraftLine[]>(() => {
    if (editing) {
      return editing.items.map((item, idx) => ({
        key: `edit-${item.id}-${idx}`,
        source_warehouse: item.source_warehouse,
        source_kind: item.source_kind,
        order_id: item.order_id,
        product_id: item.product_id,
        type_id: item.type_id,
        clay: item.clay,
        color_id: item.color_id,
        color_name: item.color_name,
        grade: item.grade,
        product_label: item.product_label,
        detail_label: item.detail_label,
        box_type_id: item.box_type_id,
        box_label_snapshot: item.box_label_snapshot ?? "",
        pieces_per_box_domestic: item.pieces_per_box_domestic ?? item.pieces_per_box_snapshot ?? null,
        pieces_per_box_export: item.pieces_per_box_export ?? null,
        packing_note: item.packing_note ?? null,
        pieces_per_box: item.pieces_per_box_snapshot ?? null,
        boxes: String(item.boxes),
        loose_pieces: String(item.loose_pieces),
        pieces: String(item.pieces),
        job_no: item.job_no ?? "",
        customer_name: item.customer_name ?? "",
        line_note: item.line_note ?? "",
        max_available: null,
      }));
    }
    if (initialLines && initialLines.length > 0) return initialLines;
    return [createEmptyManualDraftLine("line-1", "TJ1")];
  });

  const [pickerOrderId, setPickerOrderId] = useState("");
  const [pickerStockKey, setPickerStockKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handlePatch = useCallback((key: string, patch: Partial<ShippingTransferDraftLine>) => {
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }, []);

  const handleRemove = useCallback((key: string) => {
    setLines((prev) => (prev.length <= 1 ? prev : prev.filter((line) => line.key !== key)));
  }, []);

  const handleMarketChange = (nextMarket: PackingMarket) => {
    setPackingMarket(nextMarket);
    setLines((prev) =>
      prev.map((line) => {
        const nextPerBox = resolvePiecesPerBox(nextMarket, line.pieces_per_box_domestic, line.pieces_per_box_export);
        const piecesNum = Number(line.pieces) || 0;
        if (nextPerBox && piecesNum > 0) {
          const calc = computeBoxesFromPieces(piecesNum, nextPerBox);
          return {
            ...line,
            pieces_per_box: nextPerBox,
            boxes: String(calc.boxes),
            loose_pieces: String(calc.loosePieces),
          };
        }
        return { ...line, pieces_per_box: nextPerBox };
      }),
    );
  };

  const refreshNextNumber = async (prefix: string, nextClock: Clock24hParts) => {
    if (editing) return;
    try {
      const iso = compose24hIso(nextClock.date, nextClock.hour, nextClock.minute);
      const res = await api<{ prefix: string; transfer_no: string }>(
        `/shipping/next-number?prefix=${encodeURIComponent(prefix)}&transfer_at=${encodeURIComponent(iso)}`,
      );
      setTransferNo(res.transfer_no);
    } catch {
      // Keep user input if offline/error
    }
  };

  const addOrderLine = () => {
    const item = overview.orderQueue.find((o) => o.order_id === Number(pickerOrderId));
    if (!item) return;
    const key = `line-${nextKeyRef.current++}`;
    setLines((prev) => [...prev, orderQueueToDraftLine(item, key, sourceWarehouse, packingMarket)]);
    setPickerOrderId("");
  };

  const addStockLine = () => {
    const item = overview.stockQueue.find((s) => stockQueueKey(s) === pickerStockKey);
    if (!item) return;
    const key = `line-${nextKeyRef.current++}`;
    setLines((prev) => [...prev, stockQueueToDraftLine(item, key, sourceWarehouse, packingMarket)]);
    setPickerStockKey("");
  };

  const addManualLine = () => {
    const key = `line-${nextKeyRef.current++}`;
    setLines((prev) => [...prev, createEmptyManualDraftLine(key, sourceWarehouse)]);
  };

  const totals = useMemo(() => {
    let boxes = 0;
    let loose = 0;
    let pieces = 0;
    for (const line of lines) {
      boxes += Number(line.boxes) || 0;
      loose += Number(line.loose_pieces) || 0;
      pieces += Number(line.pieces) || 0;
    }
    return { boxes, loose, pieces };
  }, [lines]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");

    let transferAtIso = "";
    try {
      transferAtIso = compose24hIso(clock.date, clock.hour, clock.minute);
    } catch {
      setError("กรุณาระบุวันเวลาจัดส่งให้ครบถ้วน");
      scrollFormToAlert(formRef.current);
      return;
    }

    const builtItems = lines.map((line) => ({
      source_warehouse: line.source_warehouse.trim() || sourceWarehouse.trim() || "TJ1",
      source_kind: line.source_kind,
      order_id: line.order_id,
      product_id: line.product_id,
      type_id: line.type_id,
      clay: line.clay,
      color_id: line.color_id,
      color_name: line.color_name,
      grade: line.grade,
      product_label: line.product_label.trim(),
      detail_label: line.detail_label.trim(),
      box_type_id: line.box_type_id,
      box_label_snapshot: line.box_label_snapshot || null,
      pieces_per_box_snapshot: line.pieces_per_box,
      boxes: Number(line.boxes) || 0,
      loose_pieces: Number(line.loose_pieces) || 0,
      pieces: Number(line.pieces) || 0,
      job_no: line.job_no.trim() || null,
      customer_name: line.customer_name.trim() || null,
      line_note: line.line_note.trim() || null,
    }));

    const payload = {
      ...(editing ? {} : { request_id: requestIdRef.current }),
      doc_prefix: docPrefix.trim() || "T-B1",
      transfer_no: transferNo.trim() || null,
      packing_market: packingMarket,
      transfer_at: transferAtIso,
      source_warehouse: sourceWarehouse.trim() || "TJ1",
      destination_name: destinationName.trim() || "สำนักงานกรุงเทพฯ PLANT 1",
      carrier_name: carrierName.trim() || null,
      destination_province: destinationProvince.trim() || null,
      shipping_cost: shippingCost.trim() ? Number(shippingCost.trim()) : null,
      note: note.trim() || null,
      requester_employee_id: requesterEmpId ? Number(requesterEmpId) : null,
      approver_employee_id: approverEmpId ? Number(approverEmpId) : null,
      lampang_account_employee_id: lampangAccEmpId ? Number(lampangAccEmpId) : null,
      sender_employee_id: senderEmpId ? Number(senderEmpId) : null,
      receiver_name: receiverName.trim() || null,
      bkk_account_name: bkkAccountName.trim() || null,
      items: builtItems,
    };

    setBusy(true);
    try {
      if (editing) {
        const res = await api<{ id: number; transfer_no: string }>(`/shipping/transfers/${editing.id}`, "PUT", payload);
        await onSaved(`บันทึกการแก้ไขใบร่าง ${res.transfer_no} แล้ว`);
      } else {
        const res = await api<{ id: number; transfer_no: string }>("/shipping/transfers", "POST", payload);
        await onSaved(`สร้างใบร่างโอนจัดส่ง ${res.transfer_no} แล้ว (${builtItems.length} รายการ)`);
      }
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "บันทึกใบโอนจัดส่งไม่สำเร็จ");
      scrollFormToAlert(formRef.current);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={editing ? `แก้ไขใบร่างโอนจัดส่ง ${editing.transfer_no}` : "สร้างใบร่างโอนจัดส่ง"}
      size="lg"
      busy={busy}
      onClose={onClose}
    >
      <form ref={formRef} onSubmit={(e) => void handleSubmit(e)} noValidate>
        <div className="modal-body order-group-form-body">
          {error ? <InlineAlert tone="error" {...splitAlertCopy(error, "บันทึกใบโอนจัดส่งไม่สำเร็จ")} /> : null}

          <fieldset disabled={busy} className="pressing-fieldset">
            <section className="form-section">
              <span className="form-section-title">1. หัวใบโอนจัดส่งและข้อมูลขนส่ง</span>
              <div className="form-grid">
                <label className="field">
                  <span>ชุดเลขที่เอกสาร (Prefix)</span>
                  <input
                    type="text"
                    list="shipping-prefix-list"
                    value={docPrefix}
                    onChange={(e) => {
                      const next = e.target.value;
                      setDocPrefix(next);
                      if (next.trim()) void refreshNextNumber(next.trim(), clock);
                    }}
                  />
                  <datalist id="shipping-prefix-list">
                    {overview.presets.prefixes.map((p) => <option key={p} value={p} />)}
                  </datalist>
                </label>
                <Field
                  label="เลขที่ใบโอน"
                  value={transferNo}
                  placeholder="เช่น T-B1-6912001"
                  onChange={(e) => setTransferNo(e.target.value)}
                  required
                />
                <label className="field">
                  <span>มาตรฐานการบรรจุ</span>
                  <select
                    value={packingMarket}
                    onChange={(e) => handleMarketChange(e.target.value as PackingMarket)}
                  >
                    <option value="domestic">{packingMarketLabels.domestic}</option>
                    <option value="export">{packingMarketLabels.export}</option>
                  </select>
                </label>
                <label className="field">
                  <span>คลังต้นทางหลัก</span>
                  <input
                    type="text"
                    list="shipping-warehouse-list"
                    value={sourceWarehouse}
                    onChange={(e) => setSourceWarehouse(e.target.value)}
                    required
                  />
                  <datalist id="shipping-warehouse-list">
                    {overview.presets.warehouses.map((w) => <option key={w} value={w} />)}
                  </datalist>
                </label>
                <label className="field">
                  <span>ปลายทาง (Customer from)</span>
                  <input
                    type="text"
                    list="shipping-destination-list"
                    value={destinationName}
                    onChange={(e) => setDestinationName(e.target.value)}
                    required
                  />
                  <datalist id="shipping-destination-list">
                    {overview.presets.destinations.map((d) => <option key={d} value={d} />)}
                  </datalist>
                </label>
                <label className="field">
                  <span>ผู้ขนส่ง / ประเภทรถ (ไม่บังคับ)</span>
                  <input
                    type="text"
                    list="shipping-carrier-list"
                    placeholder="เช่น วสันต์, รถ 6 ล้อ, นิ่มExpress, ลูกค้ารับเอง"
                    value={carrierName}
                    onChange={(e) => setCarrierName(e.target.value)}
                  />
                  <datalist id="shipping-carrier-list">
                    {overview.presets.carriers.map((c) => <option key={c} value={c} />)}
                  </datalist>
                </label>
                <Field
                  label="จังหวัด / พื้นที่ส่ง (ไม่บังคับ)"
                  value={destinationProvince}
                  placeholder="เช่น กรุงเทพฯ, จ.เชียงใหม่"
                  onChange={(e) => setDestinationProvince(e.target.value)}
                />
                <Field
                  label="ค่าขนส่ง (บาท — ไม่บังคับ)"
                  type="number"
                  min={0}
                  step="0.01"
                  value={shippingCost}
                  onChange={(e) => setShippingCost(e.target.value)}
                />
              </div>

              <div style={{ marginTop: 10 }}>
                <Clock24hField
                  label="วันเวลาใบโอนจัดส่ง"
                  value={clock}
                  onChange={(next) => {
                    setClock(next);
                    if (next.date !== clock.date) void refreshNextNumber(docPrefix, next);
                  }}
                />
              </div>

              <label className="field" style={{ marginTop: 10 }}>
                <span>หมายเหตุใบโอน (ไม่บังคับ)</span>
                <input
                  type="text"
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
            </section>

            <section className="form-section">
              <div className="order-draft-section-head">
                <span className="form-section-title">
                  2. รายการสินค้าในใบโอน ({count(lines.length)} รายการ)
                </span>
                <button type="button" className="button secondary" onClick={addManualLine}>
                  + เพิ่มรายการอิสระ / ตัวอย่าง
                </button>
              </div>

              <div className="shipping-quick-add">
                {overview.orderQueue.length > 0 ? (
                  <div className="shipping-quick-add-row">
                    <select value={pickerOrderId} onChange={(e) => setPickerOrderId(e.target.value)}>
                      <option value="">+ เพิ่มจากคิวออเดอร์พร้อมส่ง ({count(overview.orderQueue.length)})…</option>
                      {overview.orderQueue.map((o) => (
                        <option key={o.order_id} value={o.order_id}>
                          {o.job_no || `#${o.order_id}`} · {o.customer_name || "ไม่ระบุลูกค้า"} · {o.product_name} ({o.detail_label}) — เหลือ {count(o.available_pieces)} แผ่น
                        </option>
                      ))}
                    </select>
                    <button type="button" className="button secondary" disabled={!pickerOrderId} onClick={addOrderLine}>
                      เพิ่ม
                    </button>
                  </div>
                ) : null}

                {overview.stockQueue.length > 0 ? (
                  <div className="shipping-quick-add-row">
                    <select value={pickerStockKey} onChange={(e) => setPickerStockKey(e.target.value)}>
                      <option value="">+ เพิ่มจากสต็อกสินค้าสำเร็จ ({count(overview.stockQueue.length)})…</option>
                      {overview.stockQueue.map((s) => {
                        const k = stockQueueKey(s);
                        return (
                          <option key={k} value={k}>
                            {s.product_name || s.type_name} · ดิน{s.clay}{s.color_name ? ` · ${s.color_name}` : ""} — คงเหลือ {count(s.balance)} แผ่น
                          </option>
                        );
                      })}
                    </select>
                    <button type="button" className="button secondary" disabled={!pickerStockKey} onClick={addStockLine}>
                      เพิ่ม
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="order-draft-list">
                {lines.map((line, index) => (
                  <TransferLineRow
                    key={line.key}
                    index={index}
                    total={lines.length}
                    line={line}
                    packingMarket={packingMarket}
                    products={overview.products}
                    onPatch={handlePatch}
                    onRemove={handleRemove}
                  />
                ))}
              </div>
            </section>

            <section className="form-section">
              <span className="form-section-title">3. ผู้ลงชื่อบนใบโอน (ไม่บังคับ — เว้นว่างเพื่อเซ็นมือบนกระดาษได้)</span>
              <p className="helper" style={{ marginBottom: 10 }}>
                รายชื่อพนักงานแต่ละช่องคัดกรองอัตโนมัติตามนโยบายที่กำหนดในเมนู ตั้งค่าเลือกพนักงาน
              </p>
              <div className="form-grid">
                <EmployeePicker
                  label="ผู้ขอเบิก"
                  options={(overview.selectableEmployees?.requester ?? overview.employees).map((e) => normalizeEmployeeOption(e))}
                  rule={overview.slotRules?.requester ?? null}
                  value={requesterEmpId}
                  onChange={(id) => setRequesterEmpId(id ? String(id) : "")}
                  emptyLabel="— เว้นว่าง (เซ็นกระดาษ) —"
                  allowClear
                  historicalFallback={editing?.requester_employee_id ? { name: editing.requester_employee_name } : undefined}
                />
                <EmployeePicker
                  label="ผู้อนุมัติ"
                  options={(overview.selectableEmployees?.approver ?? overview.employees).map((e) => normalizeEmployeeOption(e))}
                  rule={overview.slotRules?.approver ?? null}
                  value={approverEmpId}
                  onChange={(id) => setApproverEmpId(id ? String(id) : "")}
                  emptyLabel="— เว้นว่าง (เซ็นกระดาษ) —"
                  allowClear
                  historicalFallback={editing?.approver_employee_id ? { name: editing.approver_employee_name } : undefined}
                />
                <EmployeePicker
                  label="บัญชี-ลำปาง"
                  options={(overview.selectableEmployees?.lampang_account ?? overview.employees).map((e) => normalizeEmployeeOption(e))}
                  rule={overview.slotRules?.lampang_account ?? null}
                  value={lampangAccEmpId}
                  onChange={(id) => setLampangAccEmpId(id ? String(id) : "")}
                  emptyLabel="— เว้นว่าง (เซ็นกระดาษ) —"
                  allowClear
                  historicalFallback={editing?.lampang_account_employee_id ? { name: editing.lampang_account_employee_name } : undefined}
                />
                <EmployeePicker
                  label="ผู้ส่งของ"
                  options={(overview.selectableEmployees?.sender ?? overview.employees).map((e) => normalizeEmployeeOption(e))}
                  rule={overview.slotRules?.sender ?? null}
                  value={senderEmpId}
                  onChange={(id) => setSenderEmpId(id ? String(id) : "")}
                  emptyLabel="— เว้นว่าง (เซ็นกระดาษ) —"
                  allowClear
                  historicalFallback={editing?.sender_employee_id ? { name: editing.sender_employee_name } : undefined}
                />
                <Field
                  label="ผู้รับของ (ปลายทาง — ไม่บังคับ)"
                  value={receiverName}
                  onChange={(e) => setReceiverName(e.target.value)}
                />
                <Field
                  label="บัญชี-กรุงเทพฯ (ไม่บังคับ)"
                  value={bkkAccountName}
                  onChange={(e) => setBkkAccountName(e.target.value)}
                />
              </div>
            </section>
          </fieldset>
        </div>

        <div className="modal-foot">
          <div className="shipping-modal-totals">
            รวม <strong>{count(lines.length)}</strong> รายการ ·{" "}
            <strong>{count(totals.boxes)}</strong> กล่อง
            {totals.loose > 0 ? ` เศษ ${count(totals.loose)} ชิ้น` : ""} ·{" "}
            <strong>{count(totals.pieces)}</strong> ชิ้น
          </div>
          <div className="row-actions">
            <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
              ยกเลิก
            </button>
            <button type="submit" className="button primary" disabled={busy}>
              {busy ? "กำลังบันทึก…" : editing ? "บันทึกใบร่าง" : "สร้างใบร่างโอนจัดส่ง"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
