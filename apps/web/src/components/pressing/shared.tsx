import {
  useEffect, useId, useRef, useState, type FormEvent, type ReactNode,
} from "react";
import { splitAlertCopy } from "../../lib/alerts";
import { createPressingRequestKey } from "../../lib/pressing";
import type { Api } from "../../lib/types";
import { InlineAlert } from "../alert/inline-alert";
import { scrollFormToAlert, useAlert } from "../alert/provider";

export interface PressingActions {
  api: Api;
  can: (permission: string) => boolean;
  refresh: () => Promise<void>;
  onSaved: (message: string) => Promise<void>;
}

export function Section({
  title, action, className, children,
}: { title: string; action?: ReactNode; className?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className={className ? `panel pressing-section ${className}` : "panel pressing-section"} aria-labelledby={id}>
      <div className="panel-toolbar pressing-toolbar">
        <h2 id={id}>{title}</h2>
        {action}
      </div>
      <div className="pressing-section-body">{children}</div>
    </section>
  );
}

export function Card({
  title, meta, children, actions,
}: { title: ReactNode; meta?: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  return (
    <article className="pressing-card">
      <div className="pressing-card-head">
        <h3>{title}</h3>
        {meta}
      </div>
      {children}
      {actions && <div className="pressing-actions">{actions}</div>}
    </article>
  );
}

export function Facts({ values }: { values: Record<string, ReactNode> }) {
  return (
    <dl className="pressing-facts">
      {Object.entries(values).map(([label, value]) => {
        const wide = typeof value === "string" && (value.length > 60 || value.includes("\n"));
        return (
          <div key={label} className={wide ? "fact-wide" : undefined}>
            <dt>{label}</dt>
            <dd>{value ?? "—"}</dd>
          </div>
        );
      })}
    </dl>
  );
}

export function Choice({
  label, name, options, empty, defaultValue, value, onChange,
}: {
  label: string;
  name: string;
  options: { value: string | number; label: string }[];
  empty?: string;
  defaultValue?: string | number;
  value?: string | number;
  onChange?: (value: string) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select
        name={name}
        defaultValue={value === undefined ? (defaultValue ?? "") : undefined}
        value={value}
        onChange={onChange && ((event) => onChange(event.target.value))}
        required={!empty}
      >
        <option value="" disabled={!empty}>{empty ?? "กรุณาเลือก"}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  );
}

export function Check({
  label, name, required, defaultChecked, value,
}: { label: ReactNode; name: string; required?: boolean; defaultChecked?: boolean; value?: number }) {
  return (
    <label className="check-line">
      <input type="checkbox" name={name} required={required} defaultChecked={defaultChecked} value={value} />
      <span>{label}</span>
    </label>
  );
}

export function Modal({
  title, onClose, busy, guardDismissal, size = "md", children,
}: { title: string; onClose: () => void; busy?: boolean; guardDismissal?: boolean; size?: "md" | "lg"; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`pressing-dialog${size === "lg" ? " dialog-lg" : ""}`}
      aria-labelledby={id}
      closedby={guardDismissal ? "none" : undefined}
      onKeyDown={(event) => {
        if (!guardDismissal || event.key !== "Escape") return;
        event.preventDefault();
        if (!busy && !event.repeat) onClose();
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="modal-head">
        <h2 id={id}>{title}</h2>
        <button type="button" className="icon-button" aria-label="ปิด" onClick={onClose} disabled={busy}>×</button>
      </div>
      {children}
    </dialog>
  );
}

type RequestBody = Record<string, unknown>;

export function FormDialog({
  api, title, path, scope = "pressing", method = "POST", intent, size = "md", keyField, submitLabel, submitDisabled, build, afterSave, onSaved, onClose, onStale, children,
}: {
  api: Api;
  title: string;
  path: string;
  scope?: "pressing" | "finishing" | "catalog";
  method?: "POST" | "PUT" | "DELETE";
  intent?: "success" | "warning";
  size?: "md" | "lg";
  keyField?: "request_id" | "source_key";
  submitLabel: string;
  submitDisabled?: boolean;
  build?: (form: FormData, key: string) => RequestBody;
  afterSave?: (id: number) => Promise<string | void>;
  onSaved: (message: string) => Promise<void>;
  onClose: () => void;
  onStale?: () => Promise<void>;
  children: ReactNode;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { toast, clearToasts, confirm } = useAlert();
  const formScope = "pressing-form-dialog";
  const inFlight = useRef(false);
  const key = useRef("");
  const [pending, setPending] = useState<RequestBody | null>(null);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  const guardNavigation = Boolean(keyField && (busy || pending));

  useEffect(() => () => clearToasts(formScope), [clearToasts]);

  useEffect(() => {
    if (!guardNavigation) return;
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [guardNavigation]);

  async function dismiss() {
    if (inFlight.current) return;
    if (pending) {
      const ok = await confirm({
        tone: "warning",
        title: "ปิดหน้าต่างทั้งที่ยังไม่ทราบผลการบันทึก?",
        detail: "หากปิดหน้าต่างนี้จะส่งคำขอเดิมซ้ำไม่ได้ กรุณาโหลดรายการใหม่และตรวจสอบก่อนบันทึกใหม่เพื่อป้องกันยอดซ้ำ",
        confirmLabel: "ปิดเพื่อตรวจสอบรายการ",
        cancelLabel: "อยู่ต่อเพื่อลองส่งซ้ำ",
      });
      if (!ok) return;
    }
    clearToasts(formScope);
    onClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitDisabled || inFlight.current || (uncertain && !pending)) return;
    clearToasts(formScope);
    let body: RequestBody;
    try {
      if (keyField === "request_id" && !key.current) key.current = createPressingRequestKey();
      body = pending ?? build?.(new FormData(event.currentTarget), key.current) ?? {};
      if (keyField === "request_id") body.request_id = key.current;
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : "กรุณาตรวจข้อมูลที่กรอก";
      const copy = splitAlertCopy(msg, "กรุณาตรวจข้อมูลที่กรอก");
      setError(msg);
      scrollFormToAlert(formRef.current);
      toast.error(copy.title, copy.detail, { scope: formScope });
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError("");
    let savedId: number;
    try {
      const result = await api<{ id: number }>(`/${scope}${path}`, method, body);
      if (!Number.isInteger(result?.id)) throw new Error("รูปแบบคำตอบไม่ถูกต้อง");
      savedId = result.id;
    } catch (cause) {
      const status = (cause as { status?: number } | null)?.status;
      const unknown = status === undefined || status === 408 || status >= 500;
      setUncertain(unknown);
      setPending(unknown && keyField ? body : null);
      if (!unknown && pending) key.current = "";
      const msg = unknown
        ? keyField
          ? "ยังไม่ทราบผลการบันทึก: ลองส่งข้อมูลเดิมอีกครั้งเมื่อเชื่อมต่อได้"
          : "ยังไม่ทราบผลการบันทึก: ปิดหน้าต่างแล้วโหลดรายการใหม่เพื่อตรวจสอบ"
        : cause instanceof Error ? cause.message : "ไม่สามารถทำรายการได้";
      const copy = splitAlertCopy(msg, "ไม่สามารถทำรายการได้");
      setError(msg);
      scrollFormToAlert(formRef.current);
      toast.error(copy.title, copy.detail, { scope: formScope });
      if (status === 404 || status === 409) await onStale?.();
      inFlight.current = false;
      setBusy(false);
      return;
    }
    let savedMessage = "บันทึกข้อมูลเรียบร้อยแล้ว";
    if (afterSave) {
      try {
        const customMessage = await afterSave(savedId);
        if (customMessage) savedMessage = customMessage;
      } catch (cause) {
        const detail = cause instanceof Error ? cause.message : "กรุณาลองอัปโหลดรูปใหม่อีกครั้ง";
        clearToasts(formScope);
        onClose();
        toast.warning("บันทึกข้อมูลแล้ว แต่อัปเดตรูปภาพไม่สำเร็จ", detail);
        await onSaved("บันทึกข้อมูลแล้ว");
        return;
      }
    }
    clearToasts(formScope);
    onClose();
    await onSaved(savedMessage);
  }

  return (
    <Modal title={title} onClose={() => void dismiss()} busy={busy} guardDismissal={guardNavigation} size={size}>
      <form ref={formRef} onSubmit={(event) => void submit(event)}>
        <div className="modal-body">
          {error && <InlineAlert tone="error" {...splitAlertCopy(error, "ไม่สามารถทำรายการได้")} />}
          <fieldset className="pressing-fieldset" disabled={busy || uncertain}>{children}</fieldset>
        </div>
        <div className="modal-foot">
          <button type="button" className="button secondary" disabled={busy} onClick={() => void dismiss()}>
            {pending ? "ปิดเพื่อตรวจสอบรายการ" : uncertain ? "ปิด" : "ยกเลิก"}
          </button>
          <button type="submit" className={`button ${method === "DELETE" ? "destructive" : intent ?? (method === "PUT" ? "warning" : "success")}`} disabled={submitDisabled || busy || (uncertain && !pending)}>
            {busy ? "กำลังบันทึก…" : pending ? "ลองส่งอีกครั้ง" : submitLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function HistoryDialog<T extends { id: number }>({
  api, title, path, onClose, render,
}: {
  api: Api; title: string; path: string; onClose: () => void; render: (item: T) => ReactNode;
}) {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void api<{ items: T[] }>(`/pressing${path}`).then(
      (result) => { if (active) setItems(result.items); },
      () => { if (active) setError("โหลดประวัติไม่สำเร็จ"); },
    );
    return () => { active = false; };
  }, [api, path, attempt]);
  return (
    <Modal title={title} onClose={onClose} size="lg">
      <div className="modal-body">
        {error ? (
          <InlineAlert
            tone="error"
            title="โหลดประวัติไม่สำเร็จ"
            detail={error}
            action={
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setError("");
                  setAttempt((current) => current + 1);
                }}
              >
                ลองใหม่
              </button>
            }
          />
        ) : items === null ? (
          <p role="status">กำลังโหลดประวัติ…</p>
        ) : items.length ? (
          <div className="pressing-stack">
            {items.map((item) => <div key={item.id}>{render(item)}</div>)}
          </div>
        ) : (
          <p>ยังไม่มีประวัติ</p>
        )}
      </div>
      <div className="modal-foot">
        <button className="button secondary" onClick={onClose}>ปิดประวัติ</button>
      </div>
    </Modal>
  );
}
