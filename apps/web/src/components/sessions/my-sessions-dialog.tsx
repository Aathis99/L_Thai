"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Api } from "../../lib/types";
import {
  formatBangkokDateTime24h,
  type OwnSessionItem,
} from "../../lib/sessions";
import { InlineAlert } from "../alert/inline-alert";
import { useAlert } from "../alert/provider";

export default function MySessionsDialog({
  api,
  onClose,
  onCurrentRevoked,
}: {
  api: Api;
  onClose: () => void;
  onCurrentRevoked: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { confirm, toast } = useAlert();
  const [items, setItems] = useState<OwnSessionItem[]>([]);
  const [maxSessions, setMaxSessions] = useState<number>(3);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | "others" | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api<{ items: OwnSessionItem[]; max_sessions_per_user: number }>("/sessions/mine");
      setItems(res.items);
      setMaxSessions(res.max_sessions_per_user);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "โหลดรายการอุปกรณ์ไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      try {
        dialog.showModal();
      } catch {
        dialog.setAttribute("open", "");
      }
    }
    void load();
  }, [load]);

  const otherCount = items.filter((item) => !item.is_current).length;

  async function revokeOne(item: OwnSessionItem) {
    const ok = await confirm({
      tone: "warning",
      title: item.is_current ? "ออกจากระบบเครื่องนี้?" : "ยกเลิกการเข้าสู่ระบบอุปกรณ์นี้?",
      detail: `${item.device_label} (${item.ip_address || "ไม่ระบุ IP"})`,
      confirmLabel: item.is_current ? "ออกจากระบบ" : "ยกเลิกเซสชัน",
    });
    if (!ok) return;
    setBusyId(item.id);
    try {
      const res = await api<{ ok: boolean; revoked_current: boolean }>(`/sessions/mine/${item.id}`, "DELETE");
      if (res.revoked_current) {
        onCurrentRevoked();
        return;
      }
      toast.success("ยกเลิกเซสชันแล้ว", item.device_label);
      await load();
    } catch (cause) {
      toast.error("ยกเลิกเซสชันไม่สำเร็จ", cause instanceof Error ? cause.message : undefined);
    } finally {
      setBusyId(null);
    }
  }

  async function revokeOthers() {
    const ok = await confirm({
      tone: "warning",
      title: "ออกจากระบบทุกอุปกรณ์อื่น?",
      detail: `จะยกเลิกอีก ${otherCount} อุปกรณ์ที่เข้าสู่ระบบอยู่ โดยคงเครื่องปัจจุบันไว้`,
      confirmLabel: "ออกจากระบบทุกเครื่องอื่น",
    });
    if (!ok) return;
    setBusyId("others");
    try {
      const res = await api<{ ok: boolean; revoked_count: number }>("/sessions/mine/others", "DELETE");
      toast.success("ออกจากระบบอุปกรณ์อื่นแล้ว", `ยกเลิกทั้งหมด ${res.revoked_count} อุปกรณ์`);
      await load();
    } catch (cause) {
      toast.error("ดำเนินการไม่สำเร็จ", cause instanceof Error ? cause.message : undefined);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="modal modal-wide"
      aria-labelledby="my-sessions-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="modal-head">
        <div>
          <span className="section-tag">ACTIVE DEVICES</span>
          <h3 id="my-sessions-title">อุปกรณ์ที่เข้าสู่ระบบของฉัน</h3>
        </div>
        <button type="button" className="icon-button" aria-label="ปิดหน้าต่าง" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="modal-body">
        <div className="session-dialog-toolbar">
          <p className="text-factory-muted">
            กำลังใช้งานอยู่ <strong>{items.length}</strong> อุปกรณ์
            {maxSessions > 0 ? ` (นโยบายสูงสุด ${maxSessions} อุปกรณ์ต่อบัญชี)` : " (ไม่จำกัดจำนวนอุปกรณ์)"}
          </p>
          {otherCount > 0 && (
            <button
              type="button"
              className="button secondary"
              disabled={busyId !== null}
              onClick={() => void revokeOthers()}
            >
              {busyId === "others" ? "กำลังดำเนินการ…" : `ออกจากระบบทุกอุปกรณ์อื่น (${otherCount})`}
            </button>
          )}
        </div>
        {error && <InlineAlert tone="error" title="โหลดรายการไม่สำเร็จ" detail={error} />}
        {loading ? (
          <p role="status" className="text-factory-muted">กำลังโหลดรายการอุปกรณ์…</p>
        ) : items.length === 0 ? (
          <p className="text-factory-muted">ไม่พบเซสชันที่กำลังใช้งาน</p>
        ) : (
          <div className="session-device-list">
            {items.map((item) => (
              <article
                key={item.id}
                className={`session-device-card${item.is_current ? " is-current" : ""}`}
              >
                <div className="session-device-main">
                  <div className="session-device-title">
                    <strong>{item.device_label}</strong>
                    {item.is_current && <span className="session-badge is-current">เครื่องนี้</span>}
                    <span className={`session-badge ${item.remember_me ? "is-remember" : "is-standard"}`}>
                      {item.remember_me ? "จดจำอุปกรณ์" : "โหมดปกติ"}
                    </span>
                  </div>
                  <div className="session-device-meta">
                    <span>IP: {item.ip_address || "ไม่ระบุ"}</span>
                    <span>เข้าสู่ระบบ: {formatBangkokDateTime24h(item.created_at)}</span>
                    <span>ใช้งานล่าสุด: {formatBangkokDateTime24h(item.last_seen_at)}</span>
                    <span>หมดอายุ: {formatBangkokDateTime24h(item.expires_at)}</span>
                  </div>
                </div>
                <div className="session-device-actions">
                  <button
                    type="button"
                    className="button secondary"
                    disabled={busyId !== null}
                    onClick={() => void revokeOne(item)}
                  >
                    {busyId === item.id ? "กำลังยกเลิก…" : item.is_current ? "ออกจากระบบ" : "ยกเลิก"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      <div className="modal-foot">
        <button type="button" className="button secondary" onClick={() => void load()} disabled={loading}>
          โหลดใหม่
        </button>
        <button type="button" className="button primary" onClick={onClose}>
          ปิด
        </button>
      </div>
    </dialog>
  );
}
