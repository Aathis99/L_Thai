"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { splitAlertCopy } from "../lib/alerts";
import { editorPayload, type EditableView } from "../lib/model";
import { customEmployeePrefix, employeePrefixSelection, formatEmployeeName, standardEmployeePrefixes } from "../lib/employee-names";
import {
  labels,
  type Account,
  type Api,
  type EditableRecord,
  type Employee,
  type Records,
  type Role,
} from "../lib/types";
import { InlineAlert } from "./alert/inline-alert";
import { scrollFormToAlert, useAlert } from "./alert/provider";
import { DigitField, Field, SelectField, StatusField } from "./fields";

export type DialogState =
  | { kind: "editor"; view: EditableView; item?: EditableRecord }
  | { kind: "delete"; view: EditableView; item: EditableRecord }
  | { kind: "password" };

export default function Dialog({
  state,
  records,
  permissions,
  api,
  onClose,
  onSaved,
  onPasswordChanged,
}: {
  state: DialogState;
  records: Records;
  permissions: Record<string, string>;
  api: Api;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
  onPasswordChanged: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const { toast, clearToasts } = useAlert();
  const formScope = "workspace-dialog";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    ref.current?.showModal();
    return () => clearToasts(formScope);
  }, [clearToasts]);
  const title =
    state.kind === "password"
      ? "เปลี่ยนรหัสผ่าน"
      : state.kind === "delete"
        ? "ยืนยันการลบ"
        : `${state.item ? "แก้ไข" : "เพิ่ม"}${state.view === "roles" ? "บทบาท" : labels[state.view]}`;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    clearToasts(formScope);
    try {
      if (state.kind === "password") {
        if (form.get("password") !== form.get("confirm"))
          throw new Error("รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน");
        await api("/password", "POST", {
          current: form.get("current"),
          password: form.get("password"),
        });
        onPasswordChanged();
      } else if (state.kind === "delete") {
        await api(`/${state.view}/${state.item.id}`, "DELETE");
        await onSaved("ลบรายการเรียบร้อยแล้ว");
      } else {
        await api(
          `/${state.view}${state.item ? `/${state.item.id}` : ""}`,
          state.item ? "PUT" : "POST",
          editorPayload(state.view, form, Boolean(state.item)),
        );
        await onSaved("บันทึกข้อมูลเรียบร้อยแล้ว");
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "ไม่สามารถทำรายการได้";
      const copy = splitAlertCopy(message, "ไม่สามารถทำรายการได้");
      setError(message);
      scrollFormToAlert(formRef.current);
      toast.error(copy.title, copy.detail, { scope: formScope });
    } finally {
      setBusy(false);
    }
  }
  const isWide = state.kind === "editor" && state.view !== "positions";
  return (
    <dialog
      ref={ref}
      className={isWide ? "dialog-lg" : undefined}
      aria-labelledby="modal-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) {
          clearToasts(formScope);
          onClose();
        }
      }}
    >
      <form ref={formRef} onSubmit={submit}>
        <div className="modal-head">
          <div>
            <p className="eyebrow">LTHAI WORKSPACE</p>
            <h2 id="modal-title">{title}</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="ปิด"
            onClick={() => {
              clearToasts(formScope);
              onClose();
            }}
            disabled={busy}
          >
            ×
          </button>
        </div>
        <div className="modal-body">
          {error && (
            <InlineAlert
              tone="error"
              {...splitAlertCopy(error, "ไม่สามารถทำรายการได้")}
            />
          )}
          {state.kind === "password" ? (
            <>
              <Field
                name="current"
                label="รหัสผ่านเดิม"
                type="password"
                required
                autoComplete="current-password"
              />
              <Field
                name="password"
                label="รหัสผ่านใหม่"
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
                placeholder="อย่างน้อย 10 ตัวอักษร"
              />
              <Field
                name="confirm"
                label="ยืนยันรหัสผ่านใหม่"
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
              />
              <p className="helper">เปลี่ยนแล้วต้องเข้าสู่ระบบใหม่ทุกอุปกรณ์</p>
            </>
          ) : state.kind === "delete" ? (
            <>
              <p>
                ต้องการลบ <strong>{"first_name" in state.item ? formatEmployeeName(state.item) : state.item.name}</strong> ใช่หรือไม่?
              </p>
              <p className="helper">
                {state.view === "employees"
                  ? "จะเก็บทะเบียนไว้ใน “รายการที่ลบแล้ว” และปิดบัญชีที่เชื่อมโยง เพื่อไม่ให้ข้อมูลอ้างอิงสูญหาย"
                  : state.view === "users"
                    ? "บัญชีนี้จะเข้าสู่ระบบไม่ได้อีก ประวัติการทำรายการยังคงอยู่"
                    : "หากยังมีรายการอ้างอิงอยู่ ระบบจะไม่อนุญาตให้ลบ"}
              </p>
            </>
          ) : (
            <EditorFields
              view={state.view}
              item={state.item}
              records={records}
              permissions={permissions}
            />
          )}
        </div>
        <div className="modal-foot">
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              clearToasts(formScope);
              onClose();
            }}
            disabled={busy}
          >
            ยกเลิก
          </button>
          <button
            className={`button ${state.kind === "delete" ? "destructive" : "success"}`}
            disabled={busy}
          >
            {busy
              ? "กำลังดำเนินการ…"
              : state.kind === "delete"
                ? "ยืนยันลบ"
                : state.kind === "password"
                  ? "เปลี่ยนรหัสผ่าน"
                  : "บันทึกข้อมูล"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function EditorFields({
  view,
  item,
  records,
  permissions,
}: {
  view: EditableView;
  item?: EditableRecord;
  records: Records;
  permissions: Record<string, string>;
}) {
  if (view === "employees") {
    const employee = item as Employee | undefined;
    return (
      <>
        <div className="form-grid">
          <Field
            name="code"
            label="รหัสพนักงาน"
            defaultValue={employee?.code}
            required
          />
          <EmployeeNameFields employee={employee} />
          <Field
            name="department"
            label="แผนก"
            defaultValue={employee?.department}
          />
          <SelectField
            name="position_id"
            label="ตำแหน่งงาน"
            value={employee?.position_id}
            options={records.positions}
          />
          <DigitField
            name="phone"
            label="เบอร์โทร"
            defaultValue={employee?.phone?.replace(/[\s()-]/g, "")}
            digits={10}
          />
          <DigitField
            name="social_security_number"
            label="เลขประกันสังคม"
            defaultValue={employee?.social_security_number}
            digits={13}
          />
          <DigitField
            name="taxpayer_id"
            label="เลขประจำตัวประชาชนผู้เสียภาษีอากร"
            defaultValue={employee?.taxpayer_id}
            digits={13}
          />
        </div>
        <StatusField active={employee?.active} />
        <p className="helper">
          ทะเบียนพนักงานไม่ใช่บัญชีเข้าสู่ระบบ
          สร้างบัญชีแยกได้ที่เมนูบัญชีผู้ใช้
        </p>
      </>
    );
  }
  if (view === "positions")
    return (
      <>
        <Field
          name="name"
          label="ชื่อตำแหน่งงาน"
          defaultValue={item && "name" in item ? item.name : undefined}
          required
        />
        <p className="helper">
          ตำแหน่งบอกหน้าที่ในโรงงาน ไม่ได้กำหนดสิทธิ์การใช้งานโปรแกรม
        </p>
      </>
    );
  if (view === "users") {
    const account = item as Account | undefined;
    const employees = records.employees
      .filter((employee) => !employee.archived)
      .map((employee) => ({
        id: employee.id,
        name: `${employee.code} · ${formatEmployeeName(employee)}`,
      }));
    if (
      account?.employee_id &&
      !employees.some((employee) => employee.id === account.employee_id)
    ) {
      const linked = records.employees.find(employee => employee.id === account.employee_id);
      employees.push({
        id: account.employee_id,
        name: linked ? `${linked.code} · ${formatEmployeeName(linked)}` : `พนักงาน #${account.employee_id}`,
      });
    }
    return (
      <>
        <div className="form-grid">
          <Field
            name="username"
            label="ชื่อผู้ใช้"
            defaultValue={account?.username}
            required
            autoComplete="off"
          />
          <Field
            name="name"
            label="ชื่อที่แสดง"
            defaultValue={account?.name}
            required
          />
          <SelectField
            name="role_id"
            label="บทบาทสิทธิ์"
            value={
              account?.role_id ??
              records.roles.find((role) => role.id !== 1)?.id ??
              1
            }
            options={records.roles}
            empty={null}
          />
          <SelectField
            name="employee_id"
            label="เชื่อมโยงกับพนักงาน"
            value={account?.employee_id}
            options={employees}
            empty="ไม่เชื่อมโยง"
          />
          <Field
            name="password"
            label={
              item ? "ตั้งรหัสผ่านใหม่ (เว้นว่างเพื่อใช้เดิม)" : "รหัสผ่าน"
            }
            type="password"
            required={!item}
            minLength={10}
            autoComplete="new-password"
            placeholder="อย่างน้อย 10 ตัวอักษร"
          />
        </div>
        <StatusField active={account?.active} />
        <p className="helper">
          เมื่อปิดบัญชีหรือเปลี่ยนรหัสผ่าน เซสชันเดิมของบัญชีนี้จะสิ้นสุดทันที
        </p>
      </>
    );
  }
  const role = item as Role | undefined;
  return (
    <>
      <Field name="name" label="ชื่อบทบาท" defaultValue={role?.name} required />
      <p className="field-caption">สิทธิ์ที่อนุญาต</p>
      <div className="permission-grid">
        {Object.entries(permissions).map(([permission, label]) => (
          <label className="check-line" key={permission}>
            <input
              type="checkbox"
              name="permissions"
              value={permission}
              defaultChecked={role?.permissions.includes(permission)}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
      <p className="helper">
        เลือกเฉพาะสิทธิ์ที่ต้องใช้ การเปลี่ยนแปลงมีผลกับทุกบัญชีในบทบาทนี้ทันที
      </p>
    </>
  );
}

function EmployeeNameFields({ employee }: { employee?: Employee }) {
  const [selection, setSelection] = useState(() => employeePrefixSelection(employee?.prefix ?? ""));
  const [customPrefix, setCustomPrefix] = useState(() =>
    selection === customEmployeePrefix ? employee?.prefix ?? "" : "");
  return <>
    <label className="field">
      <span>คำนำหน้า</span>
      <select name="prefix_selection" value={selection} onChange={event => {
        const value = event.currentTarget.value;
        setSelection(value);
        if (value !== customEmployeePrefix) setCustomPrefix("");
      }}>
        <option value="">ไม่ระบุ</option>
        {standardEmployeePrefixes.map(prefix => <option key={prefix} value={prefix}>{prefix}</option>)}
        <option value={customEmployeePrefix}>อื่น ๆ</option>
      </select>
    </label>
    {selection === customEmployeePrefix && <Field name="prefix_custom" label="คำนำหน้าอื่น ๆ"
      maxLength={40} value={customPrefix} onChange={event => setCustomPrefix(event.currentTarget.value)} required />}
    <Field name="first_name" label="ชื่อ" defaultValue={employee?.first_name} maxLength={120} required />
    <Field name="last_name" label="นามสกุล" defaultValue={employee?.last_name} maxLength={120} />
  </>;
}
