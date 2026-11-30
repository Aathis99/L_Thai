"use client";

import type { ReactNode, Ref } from "react";
import type { AlertTone } from "../../lib/alerts";
import { AlertIcon, CloseIcon } from "./icons";

export function InlineAlert({
  tone,
  title,
  detail,
  action,
  onDismiss,
  className,
  children,
  focusRef,
}: {
  tone: AlertTone;
  title?: string;
  detail?: string;
  action?: ReactNode;
  onDismiss?: () => void;
  className?: string;
  children?: ReactNode;
  focusRef?: Ref<HTMLDivElement>;
}) {
  const isError = tone === "error";
  return (
    <div
      ref={focusRef}
      className={className ? `lt-alert ${className}` : "lt-alert"}
      data-tone={tone}
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
    >
      <span className="lt-alert-icon" aria-hidden="true">
        <AlertIcon tone={tone} />
      </span>
      <div className="lt-alert-content">
        {title && <p className="lt-alert-title">{title}</p>}
        {detail && <p className="lt-alert-detail">{detail}</p>}
        {children && <div className="lt-alert-body">{children}</div>}
        {action && <div className="lt-alert-actions">{action}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          className="lt-alert-close"
          aria-label="ปิดการแจ้งเตือน"
          onClick={onDismiss}
        >
          <CloseIcon />
        </button>
      )}
    </div>
  );
}
