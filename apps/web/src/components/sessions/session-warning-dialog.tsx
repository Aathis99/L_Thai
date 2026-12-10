"use client";

import { useEffect, useRef, useState } from "react";
import {
  formatBangkokTime24h,
  formatCountdownMmSs,
  isNearAbsoluteExpiry,
  type SessionMeta,
} from "../../lib/sessions";

export default function SessionWarningDialog({
  session,
  extending,
  onExtend,
  onLogout,
  onExpired,
}: {
  session: SessionMeta | null;
  extending: boolean;
  onExtend: () => Promise<void>;
  onLogout: () => Promise<void>;
  onExpired: (code: "session_idle_expired" | "session_absolute_expired") => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [warningOpen, setWarningOpen] = useState(false);
  const [remainingMs, setRemainingMs] = useState(0);
  const expiredNotifiedRef = useRef(false);

  const expiresAt = session?.expires_at ?? 0;
  const absoluteExpiresAt = session?.absolute_expires_at ?? 0;
  const warningMs = (session?.warning_before_minutes ?? 5) * 60_000;

  useEffect(() => {
    expiredNotifiedRef.current = false;
    if (!session || !expiresAt) {
      setWarningOpen(false);
      return;
    }

    const effectiveExpiry = Math.min(expiresAt, absoluteExpiresAt || expiresAt);
    const now = Date.now();
    const untilExpiry = effectiveExpiry - now;

    if (untilExpiry <= 0) {
      setWarningOpen(false);
      if (!expiredNotifiedRef.current) {
        expiredNotifiedRef.current = true;
        onExpired(now >= absoluteExpiresAt ? "session_absolute_expired" : "session_idle_expired");
      }
      return;
    }

    const untilWarning = untilExpiry - warningMs;
    if (untilWarning <= 0) {
      setRemainingMs(untilExpiry);
      setWarningOpen(true);
      return;
    }

    setWarningOpen(false);
    // Single timer wakes up exactly when entering the warning window (avoids ticking every second for 120 minutes).
    const timer = window.setTimeout(() => {
      setRemainingMs(Math.max(0, effectiveExpiry - Date.now()));
      setWarningOpen(true);
    }, untilWarning);

    return () => window.clearTimeout(timer);
  }, [session, expiresAt, absoluteExpiresAt, warningMs, onExpired]);

  useEffect(() => {
    if (!warningOpen || !session) return;
    const effectiveExpiry = Math.min(session.expires_at, session.absolute_expires_at || session.expires_at);
    const tick = () => {
      const left = effectiveExpiry - Date.now();
      setRemainingMs(Math.max(0, left));
      if (left <= 0 && !expiredNotifiedRef.current) {
        expiredNotifiedRef.current = true;
        setWarningOpen(false);
        onExpired(Date.now() >= session.absolute_expires_at ? "session_absolute_expired" : "session_idle_expired");
      }
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [warningOpen, session, onExpired]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (warningOpen) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute("open", "");
        }
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [warningOpen]);

  if (!session) return null;

  const nearAbsolute = isNearAbsoluteExpiry(session);

  return (
    <dialog
      ref={dialogRef}
      className="modal session-warning-modal"
      aria-labelledby="session-warning-title"
      onCancel={(event) => {
        event.preventDefault();
      }}
    >
      <div className="modal-head">
        <div>
          <span className="section-tag">SESSION TIMEOUT</span>
          <h3 id="session-warning-title">
            {nearAbsolute ? "ใกล้ครบอายุการเข้าสู่ระบบสูงสุด" : "เซสชันกำลังจะหมดอายุ"}
          </h3>
        </div>
      </div>
      <div className="modal-body session-warning-body">
        <div className="session-countdown-box" role="status" aria-live="polite">
          <span className="session-countdown-label">เหลือเวลาอีก</span>
          <strong className="session-countdown-value">{formatCountdownMmSs(remainingMs)}</strong>
          <span className="session-countdown-sub">
            หมดเวลาประมาณ {formatBangkokTime24h(Math.min(session.expires_at, session.absolute_expires_at))}
          </span>
        </div>
        <p className="session-warning-copy">
          {nearAbsolute
            ? "การเข้าสู่ระบบรอบนี้ใกล้ครบระยะเวลาสูงสุดตามนโยบายแล้ว กรุณาบันทึกข้อมูลที่กำลังทำอยู่ก่อนระบบพากลับหน้าเข้าสู่ระบบ"
            : "คุณไม่ได้ใช้งานระบบมาระยะหนึ่ง หากไม่ต่อเวลา ระบบจะออกจากระบบอัตโนมัติ (หน้าต่างฟอร์มที่เปิดอยู่ยังคงเปิดค้างไว้เมื่อกดต่อเวลา)"}
        </p>
      </div>
      <div className="modal-foot">
        <button
          type="button"
          className="button secondary"
          disabled={extending}
          onClick={() => void onLogout()}
        >
          ออกจากระบบตอนนี้
        </button>
        {!nearAbsolute && (
          <button
            type="button"
            className="button primary"
            disabled={extending}
            onClick={() => void onExtend()}
          >
            {extending ? "กำลังต่อเวลา…" : "ต่อเวลาใช้งานต่อ"}
          </button>
        )}
      </div>
    </dialog>
  );
}
