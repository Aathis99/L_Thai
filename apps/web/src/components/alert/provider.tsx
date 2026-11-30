"use client";

import type { ReactNode } from "react";
import {
  globalAlertStore,
  type AlertStore,
  type ConfirmOptions,
  type ToastInput,
} from "../../lib/alerts";
import { ConfirmDialogHost } from "./confirm-dialog";
import { ToastViewport } from "./toast-viewport";

export interface AlertApi {
  toast: {
    show(input: ToastInput): number;
    success(title: string, detail?: string, extra?: Partial<ToastInput>): number;
    info(title: string, detail?: string, extra?: Partial<ToastInput>): number;
    warning(title: string, detail?: string, extra?: Partial<ToastInput>): number;
    error(title: string, detail?: string, extra?: Partial<ToastInput>): number;
  };
  dismissToast(id: number): void;
  clearToasts(scope?: string): void;
  confirm(options: ConfirmOptions): Promise<boolean>;
}

function createAlertApi(store: AlertStore): AlertApi {
  return {
    toast: {
      show: (input) => store.pushToast(input),
      success: (title, detail, extra) =>
        store.pushToast({ ...extra, tone: "success", title, detail }),
      info: (title, detail, extra) =>
        store.pushToast({ ...extra, tone: "info", title, detail }),
      warning: (title, detail, extra) =>
        store.pushToast({ ...extra, tone: "warning", title, detail }),
      error: (title, detail, extra) =>
        store.pushToast({ ...extra, tone: "error", title, detail }),
    },
    dismissToast: (id) => store.dismissToast(id),
    clearToasts: (scope) => store.clearToasts(scope),
    confirm: (options) => store.confirm(options),
  };
}

const defaultAlertApi = createAlertApi(globalAlertStore);

// Returns a stable API bound to globalAlertStore without calling React useContext,
// so direct-call component unit tests and SSR remain crash-free.
export function useAlert(): AlertApi {
  return defaultAlertApi;
}

export function scrollFormToAlert(formOrContainer: HTMLElement | null): void {
  if (!formOrContainer || typeof window === "undefined") return;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const behavior: ScrollBehavior = reduced ? "auto" : "smooth";
  const body =
    formOrContainer.querySelector<HTMLElement>(".modal-body") ??
    formOrContainer.closest<HTMLElement>(".modal-body");
  if (body) {
    body.scrollTo({ top: 0, behavior });
    return;
  }
  const alertEl = formOrContainer.querySelector<HTMLElement>('[role="alert"], .lt-alert');
  alertEl?.scrollIntoView?.({ behavior, block: "nearest" });
}

export function AlertProvider({
  children,
  store = globalAlertStore,
}: {
  children: ReactNode;
  store?: AlertStore;
}) {
  return (
    <>
      {children}
      <ToastViewport store={store} />
      <ConfirmDialogHost store={store} />
    </>
  );
}
