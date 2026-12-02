"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { splitAlertCopy } from "../../lib/alerts";
import {
  buildEmployeeMap,
  colorSwatchImageUrl,
  compose24hIso,
  formatStockEmployee,
  formatStockQty,
  split24hLocal,
  STOCK_CLAY_OPTIONS,
  STOCK_UNIT_PRESETS,
  stockItemImageUrl,
  type Clock24hParts,
  type ColorChartOption,
  type FinishedBalance,
  type StockCategory,
  type StockEmployee,
  type StockItem,
  type TileProductOption,
  type TileTypeOption,
} from "../../lib/stock";
import type { Api } from "../../lib/types";
import { InlineAlert } from "../alert/inline-alert";
import { scrollFormToAlert, useAlert } from "../alert/provider";
import { Clock24hField } from "../clock-24h";
import { Field } from "../fields";
import { Modal } from "../pressing/shared";

export interface ImagePreviewTarget {
  src: string;
  title: string;
  subtitle?: string;
}

export function StockMoveDialog({
  api,
  item,
  mode,
  employees,
  onClose,
  onSaved,
}: {
  api: Api;
  item: StockItem;
  mode: "in" | "out" | "adjust";
  employees: readonly StockEmployee[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { toast } = useAlert();
  const employeeMap = useMemo(() => buildEmployeeMap(employees), [employees]);
  const [amount, setAmount] = useState(mode === "adjust" ? String(item.quantity) : "");
  const [employeeId, setEmployeeId] = useState("");
  const [department, setDepartment] = useState("");
  const [occurredAt, setOccurredAt] = useState<Clock24hParts>(() => split24hLocal());
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const parsed = Number(amount);
  const hasValidNumber = amount.trim() !== "" && Number.isFinite(parsed) && parsed >= 0;
  const previewBalance = useMemo(() => {
    if (!hasValidNumber) return null;
    if (mode === "in") return Math.round((item.quantity + parsed) * 1000) / 1000;
    if (mode === "out") return Math.round((item.quantity - parsed) * 1000) / 1000;
    return Math.round(parsed * 1000) / 1000;
  }, [hasValidNumber, item.quantity, mode, parsed]);

  const titles = {
    in: `รับเข้าสต็อก · ${item.name}`,
    out: `เบิกออกสต็อก · ${item.name}`,
    adjust: `ปรับยอดตรวจนับ · ${item.name}`,
  };
  const submitLabels = {
    in: "ยืนยันรับเข้า",
    out: "ยืนยันเบิกออก",
    adjust: "ยืนยันปรับยอด",
  };

  function handleEmployeeChange(nextId: string) {
    setEmployeeId(nextId);
    if (nextId) {
      const emp = employeeMap.get(Number(nextId));
      if (emp?.department) setDepartment(emp.department);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (!hasValidNumber) {
      setError("กรุณาระบุจำนวนเป็นตัวเลขที่ถูกต้อง");
      scrollFormToAlert(formRef.current);
      return;
    }
    if (mode === "adjust" && !note.trim()) {
      setError("กรุณาระบุเหตุผลในการปรับยอด");
      scrollFormToAlert(formRef.current);
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        item_id: item.id,
        movement_type: mode,
        occurred_at: compose24hIso(occurredAt.date, occurredAt.hour, occurredAt.minute),
        employee_id: employeeId ? Number(employeeId) : null,
        department: department.trim(),
        reference: reference.trim(),
        note: note.trim(),
      };
      if (mode === "adjust") payload.actual_quantity = parsed;
      else payload.quantity = parsed;

      await api("/stock/movements", "POST", payload);
      onClose();
      await onSaved(`${titles[mode]} เรียบร้อยแล้ว`);
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "บันทึกไม่สำเร็จ";
      const copy = splitAlertCopy(msg, "บันทึกไม่สำเร็จ");
      setError(msg);
      scrollFormToAlert(formRef.current);
      toast.error(copy.title, copy.detail);
      setBusy(false);
    }
  }

  return (
    <Modal title={titles[mode]} onClose={onClose} busy={busy} size="md">
      <form ref={formRef} onSubmit={(event) => void submit(event)}>
        <div className="modal-body">
          {error ? <InlineAlert tone="error" {...splitAlertCopy(error, "บันทึกไม่สำเร็จ")} /> : null}
          <div className="stock-dialog-summary">
            <div>
              <strong>{item.name}</strong>
              <span className="subtext">รหัส {item.code}{item.location ? ` · ${item.location}` : ""}</span>
            </div>
            <div className="stock-dialog-balance">
              <span>คงเหลือปัจจุบัน</span>
              <strong>{formatStockQty(item.quantity)} {item.unit}</strong>
            </div>
          </div>

          <fieldset className="pressing-fieldset" disabled={busy}>
            <Field
              label={
                mode === "in"
                  ? `จำนวนรับเข้า (${item.unit})`
                  : mode === "out"
                    ? `จำนวนเบิกออก (${item.unit})`
                    : `ยอดตรวจนับจริง (${item.unit})`
              }
              type="number"
              inputMode="decimal"
              step="any"
              min={mode === "adjust" ? "0" : "0.001"}
              required
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder={mode === "adjust" ? String(item.quantity) : "เช่น 5 หรือ 2.5"}
            />

            {previewBalance !== null ? (
              <InlineAlert
                tone={previewBalance < 0 ? "error" : "info"}
                title={
                  previewBalance < 0
                    ? `ยอดเบิกเกินคงเหลือ (${formatStockQty(previewBalance)} ${item.unit})`
                    : `ยอดคงเหลือหลังบันทึก: ${formatStockQty(previewBalance)} ${item.unit}`
                }
              />
            ) : null}

            <label className="field">
              <span>{mode === "in" ? "ผู้นำเข้า / ผู้รับของ" : mode === "out" ? "ผู้ขอเบิก" : "ผู้ตรวจนับ"}</span>
              <select value={employeeId} onChange={(event) => handleEmployeeChange(event.target.value)}>
                <option value="">ไม่ระบุพนักงาน</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {formatStockEmployee(emp)}
                  </option>
                ))}
              </select>
            </label>

            <Field
              label="แผนก"
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
              placeholder="ดึงจากพนักงานอัตโนมัติ หรือพิมพ์เพิ่ม"
            />
            <Clock24hField
              label="วันเวลาทำรายการ"
              value={occurredAt}
              onChange={setOccurredAt}
              disabled={busy}
            />

            <Field
              label={mode === "in" ? "อ้างอิง / ร้านค้า / เลขบิล" : "วัตถุประสงค์ / งานที่นำไปใช้"}
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder={mode === "in" ? "เช่น ร้านค้า A, บิล #1024" : "เช่น เติมรถโฟล์คลิฟท์, ล้างเตา 2"}
            />

            <label className="field">
              <span>
                {mode === "adjust" ? "เหตุผลการปรับยอด" : "หมายเหตุเพิ่มเติม"}
                {mode === "adjust" ? <b> *</b> : null}
              </span>
              <textarea
                rows={2}
                required={mode === "adjust"}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder={mode === "adjust" ? "ระบุสาเหตุที่ยอดต่างจากในระบบ" : "ไม่บังคับ"}
              />
            </label>
          </fieldset>
        </div>
        <div className="modal-foot">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
            ยกเลิก
          </button>
          <button
            type="submit"
            className={`button ${mode === "adjust" ? "warning" : "primary"}`}
            disabled={busy || (previewBalance !== null && previewBalance < 0)}
          >
            {busy ? "กำลังบันทึก…" : submitLabels[mode]}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function StockItemDialog({
  api,
  item,
  defaultCategoryId,
  categories,
  onClose,
  onSaved,
}: {
  api: Api;
  item?: StockItem;
  defaultCategoryId?: number;
  categories: readonly StockCategory[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { toast, confirm } = useAlert();
  const isEdit = Boolean(item);
  const activeCategories = categories.filter((c) => c.active || c.id === item?.category_id);

  const [categoryId, setCategoryId] = useState(
    String(item?.category_id ?? defaultCategoryId ?? activeCategories[0]?.id ?? ""),
  );
  const [code, setCode] = useState(item?.code ?? "");
  const [name, setName] = useState(item?.name ?? "");
  const [tags, setTags] = useState(item?.tags ?? "");
  const [unit, setUnit] = useState(item?.unit ?? "ชิ้น");
  const [openingQty, setOpeningQty] = useState("0");
  const [minQty, setMinQty] = useState(String(item?.min_quantity ?? 0));
  const [location, setLocation] = useState(item?.location ?? "");
  const [note, setNote] = useState(item?.note ?? "");
  const [active, setActive] = useState(item?.active ?? true);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removeExistingImage, setRemoveExistingImage] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const currentImageSrc = previewUrl
    ?? (item?.has_image && !removeExistingImage ? stockItemImageUrl(item) : null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      let savedId = item?.id ?? 0;
      if (isEdit && item) {
        await api(`/stock/items/${item.id}`, "PUT", {
          category_id: Number(categoryId),
          code: code.trim(),
          name: name.trim(),
          tags: tags.trim(),
          unit: unit.trim(),
          min_quantity: Number(minQty || 0),
          location: location.trim(),
          note: note.trim(),
          active,
        });
        savedId = item.id;
      } else {
        const created = await api<{ id: number; code: string }>("/stock/items", "POST", {
          category_id: Number(categoryId),
          code: code.trim(),
          name: name.trim(),
          tags: tags.trim(),
          unit: unit.trim(),
          opening_quantity: Number(openingQty || 0),
          min_quantity: Number(minQty || 0),
          location: location.trim(),
          note: note.trim(),
          active: true,
        });
        savedId = created.id;
      }

      if (selectedFile && savedId) {
        await api(`/stock/items/${savedId}/image`, "PUT", selectedFile);
      } else if (isEdit && item?.has_image && removeExistingImage && savedId) {
        await api(`/stock/items/${savedId}/image`, "DELETE");
      }

      onClose();
      await onSaved(isEdit ? `แก้ไขรายการ "${name.trim()}" เรียบร้อยแล้ว` : `เพิ่มรายการ "${name.trim()}" เรียบร้อยแล้ว`);
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "บันทึกรายการสินค้าไม่สำเร็จ";
      const copy = splitAlertCopy(msg, "บันทึกรายการสินค้าไม่สำเร็จ");
      setError(msg);
      scrollFormToAlert(formRef.current);
      toast.error(copy.title, copy.detail);
      setBusy(false);
    }
  }

  async function handlePermanentDelete() {
    if (!item || busy) return;
    const ok = await confirm({
      tone: "danger",
      title: `ลบรายการ "${item.name}" ถาวร?`,
      detail: "รายการนี้ยังไม่เคยมีประวัติรับ–เบิก สามารถลบถาวรออกจากทะเบียนได้และไม่สามารถกู้คืนได้",
      confirmLabel: "ยืนยันลบถาวร",
      cancelLabel: "ยกเลิก",
    });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await api(`/stock/items/${item.id}`, "DELETE");
      onClose();
      await onSaved(`ลบรายการ "${item.name}" แล้ว`);
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "ลบรายการไม่สำเร็จ";
      const copy = splitAlertCopy(msg, "ลบรายการไม่สำเร็จ");
      setError(msg);
      toast.error(copy.title, copy.detail);
      setBusy(false);
    }
  }

  return (
    <Modal title={isEdit ? `แก้ไขรายการ · ${item?.name}` : "เพิ่มรายการสินค้าใหม่"} onClose={onClose} busy={busy} size="lg">
      <form ref={formRef} onSubmit={(event) => void submit(event)}>
        <div className="modal-body">
          {error ? <InlineAlert tone="error" {...splitAlertCopy(error, "บันทึกรายการสินค้าไม่สำเร็จ")} /> : null}
          <fieldset className="pressing-fieldset" disabled={busy}>
            <div className="form-grid">
              <label className="field">
                <span>หมวดหมู่ <b>*</b></span>
                <select value={categoryId} onChange={(event) => setCategoryId(event.target.value)} required>
                  {activeCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name} ({cat.code})
                    </option>
                  ))}
                </select>
              </label>
              <Field
                label={isEdit ? "รหัสสินค้า" : "รหัสสินค้า (เว้นว่างให้ระบบสร้างอัตโนมัติ)"}
                required={isEdit}
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="เช่น FUEL-001"
              />
            </div>

            <div className="form-grid">
              <Field
                label="ชื่อสินค้า"
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="เช่น น้ำมันดีเซล, ไม้กวาดดอกหญ้า, น้ำยาล้างคราบ"
              />
              <Field
                label="หมวดย่อย / คำค้นหา"
                value={tags}
                onChange={(event) => setTags(event.target.value)}
                placeholder="เช่น ทำความสะอาด, เซฟตี้, รถโฟล์คลิฟท์"
              />
            </div>

            <div className="form-grid">
              <div className="field">
                <span>หน่วยนับ <b>*</b></span>
                <input
                  type="text"
                  required
                  value={unit}
                  onChange={(event) => setUnit(event.target.value)}
                  placeholder="เช่น ชิ้น, ลิตร, ด้าม"
                  maxLength={40}
                />
                <div className="stock-unit-presets" aria-label="หน่วยนับแนะนำ">
                  {STOCK_UNIT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`stock-unit-chip${unit === preset ? " is-active" : ""}`}
                      onClick={() => setUnit(preset)}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
              <Field
                label="จุดเก็บ / ชั้นวาง"
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                placeholder="เช่น โกดัง 1 ชั้น B2"
              />
            </div>

            <div className="form-grid">
              {!isEdit ? (
                <Field
                  label={`ยอดตั้งต้น (${unit || "หน่วย"})`}
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  value={openingQty}
                  onChange={(event) => setOpeningQty(event.target.value)}
                />
              ) : (
                <div className="field">
                  <span>ยอดคงเหลือปัจจุบัน</span>
                  <input type="text" value={`${formatStockQty(item!.quantity)} ${item!.unit}`} readOnly disabled />
                </div>
              )}
              <Field
                label={`จุดแจ้งเตือนใกล้หมด (${unit || "หน่วย"}, ใส่ 0 หากไม่แจ้งเตือน)`}
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={minQty}
                onChange={(event) => setMinQty(event.target.value)}
              />
            </div>

            <div className="stock-image-upload-box">
              <div className="stock-image-preview-frame">
                {currentImageSrc ? (
                  <img src={currentImageSrc} alt={name || "ภาพตัวอย่างสินค้า"} />
                ) : (
                  <span className="stock-thumb-placeholder" aria-hidden="true">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                      <rect x="3" y="3" width="18" height="18" rx="3" />
                      <circle cx="8.5" cy="8.5" r="1.5" />
                      <path d="m21 15-5-5L5 21" />
                    </svg>
                  </span>
                )}
              </div>
              <div className="stock-image-upload-controls">
                <strong>รูปภาพสินค้า (ไม่บังคับ · 0–1 รูป)</strong>
                <p className="helper">รองรับ JPEG, PNG, WebP ขนาดไม่เกิน 8 MiB ระบบจะย่อและบีบอัดเป็น WebP อัตโนมัติ</p>
                <div className="pressing-actions">
                  <label className="button secondary stock-file-btn">
                    เลือกรูปภาพ
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(event) => {
                        const file = event.target.files?.[0] ?? null;
                        setSelectedFile(file);
                        if (file) setRemoveExistingImage(false);
                      }}
                    />
                  </label>
                  {currentImageSrc ? (
                    <button
                      type="button"
                      className="button danger-soft"
                      onClick={() => {
                        setSelectedFile(null);
                        setRemoveExistingImage(true);
                      }}
                    >
                      ลบรูปภาพ
                    </button>
                  ) : null}
                </div>
              </div>
            </div>

            <Field
              label="หมายเหตุ"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="รายละเอียดเพิ่มเติม เช่น รุ่น ยี่ห้อ หรือวิธีเก็บรักษา"
            />

            {isEdit ? (
              <label className="check-line">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(event) => setActive(event.target.checked)}
                />
                <span>เปิดใช้งานรายการนี้ (หากปิดใช้งานจะซ่อนจากแจ้งเตือนและคงประวัติเดิมไว้)</span>
              </label>
            ) : null}
          </fieldset>
        </div>
        <div className="modal-foot stock-modal-foot-split">
          <div>
            {isEdit && item && item.movement_count === 0 ? (
              <button type="button" className="button danger-soft" disabled={busy} onClick={() => void handlePermanentDelete()}>
                ลบรายการถาวร
              </button>
            ) : isEdit ? (
              <span className="helper">รายการนี้มีประวัติแล้ว ({item?.movement_count} ครั้ง) ใช้การปิดใช้งานแทนลบถาวร</span>
            ) : null}
          </div>
          <div className="pressing-actions">
            <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
              ยกเลิก
            </button>
            <button type="submit" className="button primary" disabled={busy}>
              {busy ? "กำลังบันทึก…" : isEdit ? "บันทึกการแก้ไข" : "เพิ่มรายการสินค้า"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

export function StockCategoryDialog({
  api,
  categories,
  onClose,
  onSaved,
}: {
  api: Api;
  categories: readonly StockCategory[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { toast, confirm } = useAlert();
  const [editing, setEditing] = useState<StockCategory | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sortOrder, setSortOrder] = useState("50");
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function startCreate() {
    setEditing(null);
    setCode("");
    setName("");
    setDescription("");
    setSortOrder(String((categories.length + 1) * 10));
    setActive(true);
    setError("");
  }

  function startEdit(cat: StockCategory) {
    setEditing(cat);
    setCode(cat.code);
    setName(cat.name);
    setDescription(cat.description);
    setSortOrder(String(cat.sort_order));
    setActive(cat.active);
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const payload = {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        description: description.trim(),
        sort_order: Number(sortOrder || 100),
        active,
      };
      if (editing) {
        await api(`/stock/categories/${editing.id}`, "PUT", payload);
        await onSaved(`แก้ไขหมวดหมู่ "${payload.name}" เรียบร้อยแล้ว`);
        startCreate();
      } else {
        await api("/stock/categories", "POST", payload);
        await onSaved(`เพิ่มหมวดหมู่ "${payload.name}" เรียบร้อยแล้ว`);
        startCreate();
      }
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "บันทึกหมวดหมู่ไม่สำเร็จ";
      const copy = splitAlertCopy(msg, "บันทึกหมวดหมู่ไม่สำเร็จ");
      setError(msg);
      scrollFormToAlert(formRef.current);
      toast.error(copy.title, copy.detail);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(cat: StockCategory) {
    if (busy) return;
    const ok = await confirm({
      tone: "danger",
      title: `ลบหมวดหมู่ "${cat.name}"?`,
      detail: "หมวดนี้ยังไม่มีรายการสินค้าผูกอยู่ ยืนยันลบถาวรหรือไม่",
      confirmLabel: "ยืนยันลบหมวดหมู่",
      cancelLabel: "ยกเลิก",
    });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await api(`/stock/categories/${cat.id}`, "DELETE");
      if (editing?.id === cat.id) startCreate();
      await onSaved(`ลบหมวดหมู่ "${cat.name}" แล้ว`);
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "ลบหมวดหมู่ไม่สำเร็จ";
      setError(msg);
      toast.error("ลบหมวดหมู่ไม่สำเร็จ", msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="จัดการหมวดหมู่คลังทั่วไป" onClose={onClose} busy={busy} size="md">
      <div className="modal-body">
        {error ? <InlineAlert tone="error" {...splitAlertCopy(error, "จัดการหมวดหมู่ไม่สำเร็จ")} /> : null}
        <div className="stock-cat-list">
          {categories.map((cat) => (
            <div key={cat.id} className={`stock-cat-row${editing?.id === cat.id ? " is-editing" : ""}`}>
              <div>
                <strong>{cat.name}</strong>
                <span className="subtext">
                  {cat.code} · ลำดับ {cat.sort_order} · {cat.active_items} รายการเปิดใช้งาน
                  {!cat.active ? " · ปิดใช้งาน" : ""}
                </span>
              </div>
              <div className="pressing-actions">
                <button type="button" className="button secondary" disabled={busy} onClick={() => startEdit(cat)}>
                  แก้ไข
                </button>
                {cat.total_items === 0 ? (
                  <button type="button" className="button danger-soft" disabled={busy} onClick={() => void handleDelete(cat)}>
                    ลบ
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>

        <form ref={formRef} className="stock-cat-form" onSubmit={(event) => void submit(event)}>
          <h3>{editing ? `แก้ไขหมวด: ${editing.name}` : "เพิ่มหมวดหมู่ใหม่"}</h3>
          <fieldset className="pressing-fieldset" disabled={busy}>
            <div className="form-grid">
              <Field
                label="รหัสหมวด (อังกฤษ/ตัวเลข)"
                required
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                placeholder="เช่น PACKAGING"
              />
              <Field
                label="ลำดับแสดงผล"
                type="number"
                min="0"
                value={sortOrder}
                onChange={(event) => setSortOrder(event.target.value)}
              />
            </div>
            <Field
              label="ชื่อหมวดหมู่"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="เช่น กล่องและบรรจุภัณฑ์"
            />
            <Field
              label="คำอธิบายสั้น ๆ"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="ตัวอย่างสิ่งของในหมวดนี้"
            />
            {editing ? (
              <label className="check-line">
                <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
                <span>เปิดใช้งานหมวดหมู่นี้ในแถบแท็บ</span>
              </label>
            ) : null}
            <div className="pressing-actions">
              <button type="submit" className="button primary" disabled={busy}>
                {busy ? "กำลังบันทึก…" : editing ? "บันทึกการแก้ไขหมวด" : "+ เพิ่มหมวดหมู่"}
              </button>
              {editing ? (
                <button type="button" className="button secondary" disabled={busy} onClick={startCreate}>
                  ยกเลิกการแก้ไข
                </button>
              ) : null}
            </div>
          </fieldset>
        </form>
      </div>
      <div className="modal-foot">
        <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
          ปิดหน้าต่าง
        </button>
      </div>
    </Modal>
  );
}

export function FinishedMoveDialog({
  api,
  mode,
  balance,
  tileTypes,
  colorOptions,
  tileProducts,
  employees,
  onClose,
  onSaved,
}: {
  api: Api;
  mode: "opening" | "out" | "adjust";
  balance?: FinishedBalance;
  tileTypes: readonly TileTypeOption[];
  colorOptions: readonly ColorChartOption[];
  tileProducts: readonly TileProductOption[];
  employees: readonly StockEmployee[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { toast } = useAlert();
  const employeeMap = useMemo(() => buildEmployeeMap(employees), [employees]);
  const activeTypes = tileTypes.filter((t) => t.active || t.id === balance?.type_id);

  const [typeId, setTypeId] = useState(String(balance?.type_id ?? activeTypes[0]?.id ?? ""));
  const [productId, setProductId] = useState(balance?.product_id ? String(balance.product_id) : "");
  const [clay, setClay] = useState(balance?.clay ?? activeTypes[0]?.clay ?? "ขาว");
  const [colorId, setColorId] = useState(balance?.color_id ? String(balance.color_id) : "");
  const [grade, setGrade] = useState(balance?.grade ?? "A+");
  const [pieces, setPieces] = useState(mode === "adjust" && balance ? String(balance.pieces) : "");
  const [employeeId, setEmployeeId] = useState("");
  const [department, setDepartment] = useState("");
  const [occurredAt, setOccurredAt] = useState<Clock24hParts>(() => split24hLocal());
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function handleTypeChange(nextId: string) {
    setTypeId(nextId);
    const chosen = tileTypes.find((t) => t.id === Number(nextId));
    if (chosen && STOCK_CLAY_OPTIONS.includes(chosen.clay as any)) {
      setClay(chosen.clay);
    }
  }

  function handleEmployeeChange(nextId: string) {
    setEmployeeId(nextId);
    if (nextId) {
      const emp = employeeMap.get(Number(nextId));
      if (emp?.department) setDepartment(emp.department);
    }
  }

  const parsedPieces = Number(pieces);
  const validPieces = pieces.trim() !== "" && Number.isInteger(parsedPieces) && parsedPieces >= 0;
  const previewAfter =
    balance && validPieces
      ? mode === "out"
        ? balance.pieces - parsedPieces
        : mode === "adjust"
          ? parsedPieces
          : balance.pieces + parsedPieces
      : null;

  const titles = {
    opening: "ตั้งยอดยกมาสต็อกกระเบื้อง",
    out: "เบิกออกสต็อกกระเบื้อง",
    adjust: "ปรับยอดตรวจนับสต็อกกระเบื้อง",
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (!validPieces || (mode !== "adjust" && parsedPieces <= 0)) {
      setError("กรุณาระบุจำนวนแผ่นเป็นจำนวนเต็มที่ถูกต้อง");
      scrollFormToAlert(formRef.current);
      return;
    }
    if (mode === "adjust" && !note.trim()) {
      setError("กรุณาระบุเหตุผลในการปรับยอด");
      scrollFormToAlert(formRef.current);
      return;
    }
    setBusy(true);
    try {
      const selectedColor = colorId ? colorOptions.find((c) => c.id === Number(colorId)) : null;
      const payload: Record<string, unknown> = {
        movement_type: mode,
        type_id: balance ? balance.type_id : Number(typeId),
        product_id: balance ? balance.product_id : productId ? Number(productId) : null,
        clay: balance ? balance.clay : clay,
        color_id: balance ? balance.color_id : colorId ? Number(colorId) : null,
        color_name: balance ? balance.color_name : selectedColor?.name ?? null,
        grade: balance ? balance.grade : grade.trim() || null,
        occurred_at: compose24hIso(occurredAt.date, occurredAt.hour, occurredAt.minute),
        employee_id: employeeId ? Number(employeeId) : null,
        department: department.trim(),
        reference: reference.trim(),
        note: note.trim(),
      };
      if (mode === "adjust") payload.actual_pieces = parsedPieces;
      else payload.pieces = parsedPieces;

      await api("/stock/finished/movements", "POST", payload);
      onClose();
      await onSaved(`${titles[mode]} เรียบร้อยแล้ว`);
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "บันทึกสต็อกกระเบื้องไม่สำเร็จ";
      const copy = splitAlertCopy(msg, "บันทึกสต็อกกระเบื้องไม่สำเร็จ");
      setError(msg);
      scrollFormToAlert(formRef.current);
      toast.error(copy.title, copy.detail);
      setBusy(false);
    }
  }

  return (
    <Modal title={titles[mode]} onClose={onClose} busy={busy} size="md">
      <form ref={formRef} onSubmit={(event) => void submit(event)}>
        <div className="modal-body">
          {error ? <InlineAlert tone="error" {...splitAlertCopy(error, "บันทึกสต็อกกระเบื้องไม่สำเร็จ")} /> : null}
          {balance ? (
            <div className="stock-dialog-summary">
              <div className="stock-dialog-sku">
                {balance.has_color_image && balance.color_id ? (
                  <img
                    className="stock-thumb-sm"
                    src={colorSwatchImageUrl(balance.color_id, balance.color_image_etag)}
                    alt={balance.color_name ?? "สีกระเบื้อง"}
                  />
                ) : null}
                <div>
                  <strong>
                    {balance.product_name
                      ? `${balance.product_code ?? ""} · ${balance.product_name}`
                      : `${balance.type_width ?? ""}×${balance.type_length ?? ""} ${balance.type_name ?? ""}`.trim()}
                  </strong>
                  <span className="subtext">
                    ดิน{balance.clay} · {balance.color_name ?? "บรีส"} · เกรด {balance.grade ?? "ยังไม่ระบุ"}
                  </span>
                </div>
              </div>
              <div className="stock-dialog-balance">
                <span>คงเหลือปัจจุบัน</span>
                <strong>{formatStockQty(balance.pieces)} แผ่น</strong>
              </div>
            </div>
          ) : null}

          <fieldset className="pressing-fieldset" disabled={busy}>
            {!balance ? (
              <>
                <label className="field">
                  <span>ประเภทกระเบื้อง <b>*</b></span>
                  <select value={typeId} onChange={(event) => handleTypeChange(event.target.value)} required>
                    {activeTypes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {[t.width && t.length ? `${t.width}×${t.length}` : null, t.name, `ดิน${t.clay}`, t.clay_color]
                          .filter(Boolean)
                          .join(" · ")}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="form-grid">
                  <label className="field">
                    <span>ประเภทดิน <b>*</b></span>
                    <select value={clay} onChange={(event) => setClay(event.target.value)} required>
                      {STOCK_CLAY_OPTIONS.map((c) => (
                        <option key={c} value={c}>ดิน{c}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>สีเคลือบ (ชาร์ตสี)</span>
                    <select value={colorId} onChange={(event) => setColorId(event.target.value)}>
                      <option value="">บรีส / ไม่ระบุสี</option>
                      {colorOptions.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="form-grid">
                  <label className="field">
                    <span>แบบกระเบื้อง (ไม่บังคับ)</span>
                    <select value={productId} onChange={(event) => setProductId(event.target.value)}>
                      <option value="">ไม่ระบุรหัสแบบกระเบื้อง</option>
                      {tileProducts.filter((p) => p.active).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.product_code} · {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Field
                    label="เกรด"
                    value={grade}
                    onChange={(event) => setGrade(event.target.value)}
                    placeholder="เช่น A+"
                  />
                </div>
              </>
            ) : null}

            <Field
              label={
                mode === "opening"
                  ? "จำนวนแผ่นยกมา (แผ่น)"
                  : mode === "out"
                    ? "จำนวนแผ่นที่เบิกออก (แผ่น)"
                    : "ยอดตรวจนับจริง (แผ่น)"
              }
              type="number"
              inputMode="numeric"
              step="1"
              min={mode === "adjust" ? "0" : "1"}
              required
              value={pieces}
              onChange={(event) => setPieces(event.target.value)}
            />

            {previewAfter !== null ? (
              <InlineAlert
                tone={previewAfter < 0 ? "error" : "info"}
                title={
                  previewAfter < 0
                    ? `จำนวนเบิกเกินยอดคงเหลือ (${formatStockQty(previewAfter)} แผ่น)`
                    : `ยอดคงเหลือหลังบันทึก: ${formatStockQty(previewAfter)} แผ่น`
                }
              />
            ) : null}

            <label className="field">
              <span>{mode === "out" ? "ผู้ขอเบิก" : "ผู้ตรวจนับ / ผู้รับผิดชอบ"}</span>
              <select value={employeeId} onChange={(event) => handleEmployeeChange(event.target.value)}>
                <option value="">ไม่ระบุพนักงาน</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>{formatStockEmployee(emp)}</option>
                ))}
              </select>
            </label>

            <Field
              label="แผนก"
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
              placeholder="เช่น จัดส่ง, ขาย, คลังสินค้า"
            />
            <Clock24hField
              label="วันเวลาทำรายการ"
              value={occurredAt}
              onChange={setOccurredAt}
              disabled={busy}
            />

            <Field
              label="อ้างอิง / ลูกค้า / วัตถุประสงค์"
              value={reference}
              onChange={(event) => setReference(event.target.value)}
              placeholder="เช่น ส่งลูกค้า, เบิกตัวอย่าง, นับสต็อกต้นปี"
            />

            <label className="field">
              <span>
                {mode === "adjust" ? "เหตุผลการปรับยอด" : "หมายเหตุเพิ่มเติม"}
                {mode === "adjust" ? <b> *</b> : null}
              </span>
              <textarea
                rows={2}
                required={mode === "adjust"}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
          </fieldset>
        </div>
        <div className="modal-foot">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
            ยกเลิก
          </button>
          <button
            type="submit"
            className={`button ${mode === "adjust" ? "warning" : "primary"}`}
            disabled={busy || (previewAfter !== null && previewAfter < 0)}
          >
            {busy ? "กำลังบันทึก…" : "บันทึกรายการ"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function VoidMovementDialog({
  api,
  scope,
  movementId,
  summary,
  onClose,
  onSaved,
}: {
  api: Api;
  scope: "general" | "finished";
  movementId: number;
  summary: string;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { toast } = useAlert();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!reason.trim()) {
      setError("กรุณาระบุเหตุผลในการยกเลิกรายการ");
      scrollFormToAlert(formRef.current);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const endpoint = scope === "general"
        ? `/stock/movements/${movementId}/void`
        : `/stock/finished/movements/${movementId}/void`;
      await api(endpoint, "POST", { reason: reason.trim() });
      onClose();
      await onSaved("ยกเลิกรายการและคืนยอดเรียบร้อยแล้ว");
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "ยกเลิกรายการไม่สำเร็จ";
      const copy = splitAlertCopy(msg, "ยกเลิกรายการไม่สำเร็จ");
      setError(msg);
      scrollFormToAlert(formRef.current);
      toast.error(copy.title, copy.detail);
      setBusy(false);
    }
  }

  return (
    <Modal title="ยืนยันยกเลิกรายการเคลื่อนไหว" onClose={onClose} busy={busy} size="md">
      <form ref={formRef} onSubmit={(event) => void submit(event)}>
        <div className="modal-body">
          {error ? <InlineAlert tone="error" {...splitAlertCopy(error, "ยกเลิกรายการไม่สำเร็จ")} /> : null}
          <InlineAlert
            tone="warning"
            title="ระบบจะคืนยอดคงเหลือกลับและเก็บประวัติการยกเลิกไว้"
            detail={summary}
          />
          <fieldset className="pressing-fieldset" disabled={busy}>
            <label className="field">
              <span>เหตุผลในการยกเลิก <b>*</b></span>
              <textarea
                rows={3}
                required
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="เช่น คีย์จำนวนผิด, เลือกรายการผิด"
              />
            </label>
          </fieldset>
        </div>
        <div className="modal-foot">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
            ไม่ยกเลิก
          </button>
          <button type="submit" className="button destructive" disabled={busy}>
            {busy ? "กำลังยกเลิก…" : "ยืนยันยกเลิกรายการ"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ImagePreviewDialog({
  target,
  onClose,
}: {
  target: ImagePreviewTarget;
  onClose: () => void;
}) {
  return (
    <Modal title={target.title} onClose={onClose} size="md">
      <div className="modal-body stock-lightbox-body">
        {target.subtitle ? <p className="helper">{target.subtitle}</p> : null}
        <div className="stock-lightbox-frame">
          <img src={target.src} alt={target.title} />
        </div>
      </div>
      <div className="modal-foot">
        <button type="button" className="button secondary" onClick={onClose}>
          ปิดภาพ
        </button>
      </div>
    </Modal>
  );
}
