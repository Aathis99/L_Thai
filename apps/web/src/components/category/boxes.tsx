"use client";

import { useState, type FormEvent } from "react";
import { splitAlertCopy } from "../../lib/alerts";
import { count } from "../../lib/pressing";
import type { CatalogBoxType } from "../../lib/tile-catalog";
import type { Api } from "../../lib/types";
import { InlineAlert } from "../alert/inline-alert";
import { useAlert } from "../alert/provider";
import { Field } from "../fields";
import { Modal, Section } from "../pressing/shared";
import type { CategoryRecordsProps } from "./records";

export interface BoxTypesResponse {
  items: CatalogBoxType[];
}

export async function loadBoxes(api: Api): Promise<BoxTypesResponse> {
  return api<BoxTypesResponse>("/catalog/boxes");
}

export default function BoxTypesPanel({ data, api, user, onSaved, loading }: CategoryRecordsProps<BoxTypesResponse>) {
  const manage = user.permissions.includes("pressing.manage");
  const { confirm, toast } = useAlert();
  const [editing, setEditing] = useState<CatalogBoxType | "create" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const items = data.items ?? [];
  const activeCount = items.filter((b) => b.active).length;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const form = new FormData(event.currentTarget);
    const code = String(form.get("code") ?? "").trim();
    const name = String(form.get("name") ?? "").trim() || code;
    const widthRaw = String(form.get("width_cm") ?? "").trim();
    const lengthRaw = String(form.get("length_cm") ?? "").trim();
    const heightRaw = String(form.get("height_cm") ?? "").trim();
    const note = String(form.get("note") ?? "").trim();
    const active = String(form.get("active") ?? "true") === "true";

    if (!code) {
      setError("กรุณาระบุรหัสขนาดกล่อง (เช่น 4*4, 6*6, 8*8)");
      return;
    }

    const payload = {
      code,
      name,
      width_cm: widthRaw ? Number(widthRaw) : null,
      length_cm: lengthRaw ? Number(lengthRaw) : null,
      height_cm: heightRaw ? Number(heightRaw) : null,
      note: note || null,
      active,
    };

    setBusy(true);
    try {
      if (editing && editing !== "create") {
        await api(`/catalog/boxes/${editing.id}`, "PUT", payload);
        await onSaved(`บันทึกขนาดกล่องบรรจุ "${code}" แล้ว`);
      } else {
        await api("/catalog/boxes", "POST", payload);
        await onSaved(`เพิ่มขนาดกล่องบรรจุ "${code}" แล้ว`);
      }
      setEditing(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "บันทึกขนาดกล่องบรรจุไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleOrDelete(box: CatalogBoxType) {
    const used = (box.product_count ?? 0) > 0;
    const approved = await confirm({
      tone: used ? "warning" : "danger",
      title: used ? (box.active ? `ปิดใช้งานกล่อง "${box.code}"?` : `เปิดใช้งานกล่อง "${box.code}"?`) : `ลบขนาดกล่อง "${box.code}"?`,
      detail: used
        ? `กล่องนี้ถูกผูกอยู่กับสินค้า ${count(box.product_count ?? 0)} รายการ จึงจะสลับสถานะใช้งานแทนการลบ`
        : "กล่องนี้ยังไม่ได้ผูกกับสินค้าใด สามารถลบออกจากทะเบียนได้",
      confirmLabel: used ? (box.active ? "ปิดใช้งาน" : "เปิดใช้งาน") : "ยืนยันลบ",
      cancelLabel: "ยกเลิก",
    });
    if (!approved) return;
    setBusy(true);
    try {
      if (used) {
        await api(`/catalog/boxes/${box.id}`, "PUT", { active: !box.active });
        await onSaved(box.active ? `ปิดใช้งานกล่อง "${box.code}" แล้ว` : `เปิดใช้งานกล่อง "${box.code}" แล้ว`);
      } else {
        await api(`/catalog/boxes/${box.id}`, "DELETE");
        await onSaved(`ลบขนาดกล่อง "${box.code}" แล้ว`);
      }
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "ดำเนินการไม่สำเร็จ";
      toast.error("จัดการขนาดกล่องบรรจุไม่สำเร็จ", msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Section
        title={`ทะเบียนขนาดกล่องบรรจุ (${count(items.length)} ขนาด · ใช้งาน ${count(activeCount)})`}
        action={
          manage ? (
            <button
              type="button"
              className="button primary"
              onClick={() => {
                setError("");
                setEditing("create");
              }}
            >
              + เพิ่มขนาดกล่องบรรจุ
            </button>
          ) : null
        }
      >
        <p className="helper" style={{ marginBottom: 12 }}>
          กำหนดขนาดกล่องกระดาษมาตรฐานของโรงงาน (กว้าง × ยาว × สูง ซม.) เพื่อใช้ร่วมกันในทะเบียนกระเบื้องและหน้างานจัดส่ง
        </p>

        {loading && items.length === 0 ? (
          <p className="helper">กำลังโหลดทะเบียนขนาดกล่องบรรจุ…</p>
        ) : items.length === 0 ? (
          <p className="helper">ยังไม่มีขนาดกล่องบรรจุในระบบ กด "เพิ่มขนาดกล่องบรรจุ" หรือนำเข้าจากไฟล์มาตรฐานได้เลย</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>รหัสกล่อง</th>
                  <th>ชื่อขนาดกล่อง</th>
                  <th>มิติ กว้าง × ยาว × สูง (ซม.)</th>
                  <th>สินค้าที่ใช้กล่องนี้</th>
                  <th>หมายเหตุ</th>
                  <th>สถานะ</th>
                  {manage ? <th>จัดการ</th> : null}
                </tr>
              </thead>
              <tbody>
                {items.map((box) => (
                  <tr key={box.id}>
                    <td><strong>{box.code}</strong></td>
                    <td>{box.name}</td>
                    <td>{box.dimensions_label || "—"}</td>
                    <td>{count(box.product_count ?? 0)} รายการ</td>
                    <td>{box.note || "—"}</td>
                    <td>
                      <span className={`badge ${box.active ? "good" : "neutral"}`}>
                        <i aria-hidden="true" />
                        {box.active ? "ใช้งาน" : "หยุดใช้"}
                      </span>
                    </td>
                    {manage ? (
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="button secondary"
                            disabled={busy}
                            onClick={() => {
                              setError("");
                              setEditing(box);
                            }}
                          >
                            แก้ไข
                          </button>
                          <button
                            type="button"
                            className={`button ${(box.product_count ?? 0) > 0 ? "secondary" : "danger-soft"}`}
                            disabled={busy}
                            onClick={() => void handleToggleOrDelete(box)}
                          >
                            {(box.product_count ?? 0) > 0 ? (box.active ? "ปิดใช้" : "เปิดใช้") : "ลบ"}
                          </button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {editing ? (
        <Modal
          title={editing === "create" ? "เพิ่มขนาดกล่องบรรจุ" : `แก้ไขขนาดกล่อง "${editing.code}"`}
          busy={busy}
          onClose={() => setEditing(null)}
        >
          <form onSubmit={(event) => void handleSubmit(event)} noValidate>
            <div className="modal-body">
              {error ? <InlineAlert tone="error" {...splitAlertCopy(error, "บันทึกขนาดกล่องบรรจุไม่สำเร็จ")} /> : null}
              <div className="form-grid">
                <Field
                  label="รหัสขนาดกล่อง (เช่น 4*4, 6*6, 8*8)"
                  name="code"
                  required
                  defaultValue={editing === "create" ? "" : editing.code}
                />
                <Field
                  label="ชื่อขนาดกล่อง"
                  name="name"
                  required
                  defaultValue={editing === "create" ? "" : editing.name}
                />
                <Field
                  label="ความกว้าง (ซม.)"
                  name="width_cm"
                  type="number"
                  step="0.1"
                  min={0.1}
                  defaultValue={editing === "create" ? "" : (editing.width_cm ?? "")}
                />
                <Field
                  label="ความยาว (ซม.)"
                  name="length_cm"
                  type="number"
                  step="0.1"
                  min={0.1}
                  defaultValue={editing === "create" ? "" : (editing.length_cm ?? "")}
                />
                <Field
                  label="ความสูง (ซม.)"
                  name="height_cm"
                  type="number"
                  step="0.1"
                  min={0.1}
                  defaultValue={editing === "create" ? "" : (editing.height_cm ?? "")}
                />
                <label className="field">
                  <span>สถานะการใช้งาน</span>
                  <select name="active" defaultValue={editing === "create" ? "true" : String(editing.active)}>
                    <option value="true">ใช้งาน</option>
                    <option value="false">หยุดใช้</option>
                  </select>
                </label>
              </div>
              <label className="field" style={{ marginTop: 10 }}>
                <span>หมายเหตุ (ไม่บังคับ)</span>
                <input
                  type="text"
                  name="note"
                  maxLength={300}
                  defaultValue={editing === "create" ? "" : (editing.note ?? "")}
                />
              </label>
            </div>
            <div className="modal-foot">
              <button type="button" className="button secondary" disabled={busy} onClick={() => setEditing(null)}>
                ยกเลิก
              </button>
              <button type="submit" className="button primary" disabled={busy}>
                {busy ? "กำลังบันทึก…" : "บันทึกขนาดกล่อง"}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}
    </>
  );
}
