"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { globalAlertStore, type AlertStore, type ToastItem } from "../../lib/alerts";
import { AlertIcon, CloseIcon } from "./icons";

export function findTopmostModalDialog(
  doc: Document | null = typeof document !== "undefined" ? document : null,
): HTMLDialogElement | null {
  if (!doc) return null;
  try {
    const modals = doc.querySelectorAll<HTMLDialogElement>("dialog:modal");
    if (modals.length > 0) return modals[modals.length - 1];
  } catch {
    const openDialogs = doc.querySelectorAll<HTMLDialogElement>("dialog[open]");
    if (openDialogs.length > 0) return openDialogs[openDialogs.length - 1];
  }
  return null;
}

export function promotePopoverTopLayer(el: HTMLElement | null): void {
  if (!el) return;
  const candidate = el as HTMLElement & {
    showPopover?: () => void;
    hidePopover?: () => void;
  };
  if (typeof candidate.showPopover !== "function") return;
  try {
    if (typeof candidate.matches === "function" && candidate.matches(":popover-open")) {
      candidate.hidePopover?.();
    }
    candidate.showPopover();
  } catch {
    // Graceful fallback: fixed positioning + z-index still displays the viewport.
  }
}

function hidePopoverTopLayer(el: HTMLElement | null): void {
  if (!el) return;
  const candidate = el as HTMLElement & { hidePopover?: () => void };
  if (typeof candidate.hidePopover !== "function") return;
  try {
    if (typeof candidate.matches === "function" && candidate.matches(":popover-open")) {
      candidate.hidePopover();
    }
  } catch {
    // Ignore browser popover state errors.
  }
}

function ToastCard({
  item,
  onDismiss,
}: {
  item: ToastItem;
  onDismiss: (id: number) => void;
}) {
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(1);
  const remainingRef = useRef(item.durationMs);
  const startedAtRef = useRef(0);

  useEffect(() => {
    remainingRef.current = item.durationMs;
    setProgress(1);
  }, [item.durationMs, item.updatedAt, item.count]);

  useEffect(() => {
    if (item.durationMs <= 0 || paused) return;
    startedAtRef.current = performance.now();
    let rafId = 0;
    const tick = (now: number) => {
      const elapsed = now - startedAtRef.current;
      const left = Math.max(0, remainingRef.current - elapsed);
      setProgress(left / item.durationMs);
      if (left <= 0) {
        onDismiss(item.id);
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      remainingRef.current = Math.max(
        0,
        remainingRef.current - (performance.now() - startedAtRef.current),
      );
    };
  }, [item.id, item.durationMs, item.updatedAt, item.count, paused, onDismiss]);

  const isError = item.tone === "error";

  return (
    <div
      className="lt-alert lt-toast"
      data-tone={item.tone}
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setPaused(false);
        }
      }}
    >
      <span className="lt-alert-icon" aria-hidden="true">
        <AlertIcon tone={item.tone} />
      </span>
      <div className="lt-alert-content">
        <div className="lt-alert-head">
          <p className="lt-alert-title">{item.title}</p>
          {item.count > 1 && <span className="lt-alert-count">×{item.count}</span>}
        </div>
        {item.detail && <p className="lt-alert-detail">{item.detail}</p>}
        {item.actionLabel && (
          <div className="lt-alert-actions">
            <button
              type="button"
              className="lt-alert-action-btn"
              onClick={() => {
                item.onAction?.();
                onDismiss(item.id);
              }}
            >
              {item.actionLabel}
            </button>
          </div>
        )}
      </div>
      <button
        type="button"
        className="lt-alert-close"
        aria-label="ปิดการแจ้งเตือน"
        onClick={() => onDismiss(item.id)}
      >
        <CloseIcon />
      </button>
      {item.durationMs > 0 && (
        <div className="lt-progress-track" aria-hidden="true">
          <div
            className="lt-progress-fill"
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>
      )}
    </div>
  );
}

export function ToastViewport({ store = globalAlertStore }: { store?: AlertStore }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [modalHost, setModalHost] = useState<HTMLDialogElement | null>(null);
  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );

  // Portal into the active topmost modal <dialog> so browsers never mark the
  // Top-Layer toast popover inert while a modal dialog is open.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const syncHost = () => {
      const next = findTopmostModalDialog(document);
      setModalHost((prev) => (prev === next ? prev : next));
    };
    syncHost();
    if (typeof MutationObserver === "undefined" || !document.body) return;
    const observer = new MutationObserver(syncHost);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") {
      const next = findTopmostModalDialog(document);
      setModalHost((prev) => (prev === next ? prev : next));
    }
  }, [snapshot.topLayerTick]);

  useEffect(() => {
    if (snapshot.toasts.length > 0) {
      promotePopoverTopLayer(viewportRef.current);
    } else {
      hidePopoverTopLayer(viewportRef.current);
    }
  }, [snapshot.toasts.length, snapshot.topLayerTick, modalHost]);

  const viewportNode = (
    <div
      ref={viewportRef}
      className="lt-toast-viewport"
      popover="manual"
      role="region"
      aria-label="การแจ้งเตือนของระบบ"
    >
      <div className="lt-toast-stack">
        {snapshot.toasts.map((item) => (
          <ToastCard
            key={item.id}
            item={item}
            onDismiss={store.dismissToast}
          />
        ))}
      </div>
    </div>
  );

  if (modalHost && modalHost.isConnected) {
    return createPortal(viewportNode, modalHost);
  }
  return viewportNode;
}
