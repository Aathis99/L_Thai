"use client";

import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { globalAlertStore, type AlertStore } from "../../lib/alerts";
import { AlertIcon } from "./icons";

export function handleUnexpectedDialogClose(
  store: AlertStore,
  closingFromStore: boolean,
): void {
  if (!closingFromStore && store.getSnapshot().confirm) {
    store.resolveConfirm(false);
  }
}

export function ConfirmDialogHost({ store = globalAlertStore }: { store?: AlertStore }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const closingFromStoreRef = useRef(false);
  const titleId = useId();
  const detailId = useId();

  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
  const request = snapshot.confirm;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (request) {
      if (!dialog.open) {
        openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        dialog.showModal();
      }
      // Safe default focus on Cancel prevents accidental deletion via Enter.
      cancelRef.current?.focus();
    } else if (dialog.open) {
      closingFromStoreRef.current = true;
      dialog.close();
      closingFromStoreRef.current = false;
      openerRef.current?.focus?.();
      openerRef.current = null;
    }
  }, [request]);

  return (
    <dialog
      ref={dialogRef}
      className="lt-confirm-dialog"
      data-tone={request?.tone ?? "warning"}
      aria-labelledby={titleId}
      aria-describedby={detailId}
      onCancel={(event) => {
        event.preventDefault();
        store.resolveConfirm(false);
      }}
      onClose={() => handleUnexpectedDialogClose(store, closingFromStoreRef.current)}
    >
      {request && (
        <>
          <div className="lt-confirm-body">
            <span className="lt-confirm-icon" aria-hidden="true">
              <AlertIcon tone={request.tone === "danger" ? "error" : "warning"} size={20} />
            </span>
            <div className="lt-alert-content">
              <h2 id={titleId} className="lt-confirm-title">
                {request.title}
              </h2>
              <p id={detailId} className="lt-confirm-detail">
                {request.detail}
              </p>
            </div>
          </div>
          <div className="modal-foot">
            <button
              ref={cancelRef}
              type="button"
              className="button secondary"
              onClick={() => store.resolveConfirm(false)}
            >
              {request.cancelLabel}
            </button>
            <button
              type="button"
              className={`button ${request.tone === "danger" ? "destructive" : "warning"}`}
              onClick={() => store.resolveConfirm(true)}
            >
              {request.confirmLabel}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
