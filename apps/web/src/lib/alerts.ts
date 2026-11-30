export type AlertTone = "success" | "info" | "warning" | "error";
export type ConfirmTone = "danger" | "warning";

export interface ToastInput {
  tone: AlertTone;
  title: string;
  detail?: string;
  dedupeKey?: string;
  scope?: string;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

export interface ToastItem {
  id: number;
  key: string;
  tone: AlertTone;
  title: string;
  detail?: string;
  scope?: string;
  actionLabel?: string;
  onAction?: () => void;
  count: number;
  durationMs: number;
  updatedAt: number;
}

export interface ConfirmOptions {
  tone: ConfirmTone;
  title: string;
  detail: string;
  confirmLabel: string;
  cancelLabel?: string;
}

export interface ConfirmRequest extends ConfirmOptions {
  id: number;
  cancelLabel: string;
}

export interface AlertSnapshot {
  toasts: readonly ToastItem[];
  confirm: ConfirmRequest | null;
  topLayerTick: number;
}

export interface AlertStore {
  getSnapshot(): AlertSnapshot;
  subscribe(listener: () => void): () => void;
  pushToast(input: ToastInput): number;
  dismissToast(id: number): void;
  clearToasts(scope?: string): void;
  confirm(options: ConfirmOptions): Promise<boolean>;
  resolveConfirm(accepted: boolean): void;
  reset(): void;
}

export const MAX_VISIBLE_TOASTS = 3;

export const TOAST_DURATIONS: Record<AlertTone, number> = {
  success: 3800,
  info: 3800,
  warning: 6000,
  error: 0,
};

export function resolveToastDuration(
  input: Pick<ToastInput, "tone" | "actionLabel" | "durationMs">,
): number {
  if (typeof input.durationMs === "number") return Math.max(0, input.durationMs);
  if (input.tone === "warning" && input.actionLabel) return 0;
  return TOAST_DURATIONS[input.tone];
}

export function splitAlertCopy(
  message: string,
  fallbackTitle: string,
): { title: string; detail?: string } {
  const cleaned = message.trim();
  if (!cleaned) return { title: fallbackTitle };
  const sep = cleaned.indexOf(":");
  if (sep > 0 && sep < cleaned.length - 1) {
    const head = cleaned.slice(0, sep).trim();
    const rest = cleaned.slice(sep + 1).trim();
    // Avoid splitting timestamps like "18:00" or URLs like "http://".
    if (head && rest && !/\d$/.test(head) && !rest.startsWith("//")) {
      return { title: head, detail: rest };
    }
  }
  return { title: cleaned };
}

interface PendingConfirm {
  request: ConfirmRequest;
  resolve: (accepted: boolean) => void;
}

export function createAlertStore(now: () => number = () => Date.now()): AlertStore {
  let nextToastId = 1;
  let nextConfirmId = 1;
  let toasts: ToastItem[] = [];
  let confirmQueue: PendingConfirm[] = [];
  let topLayerTick = 0;
  const listeners = new Set<() => void>();

  let snapshot: AlertSnapshot = {
    toasts,
    confirm: null,
    topLayerTick,
  };

  function emit() {
    snapshot = {
      toasts,
      confirm: confirmQueue[0]?.request ?? null,
      topLayerTick,
    };
    for (const listener of listeners) listener();
  }

  return {
    getSnapshot() {
      return snapshot;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    pushToast(input) {
      const title = input.title.trim();
      const detail = input.detail?.trim() || undefined;
      const key = input.dedupeKey ?? `${input.tone}:${title}:${detail ?? ""}`;
      const durationMs = resolveToastDuration(input);
      const timestamp = now();
      const existingIndex = toasts.findIndex((item) => item.key === key);

      if (existingIndex !== -1) {
        const current = toasts[existingIndex];
        const updated: ToastItem = {
          ...current,
          title,
          detail,
          scope: input.scope ?? current.scope,
          actionLabel: input.actionLabel ?? current.actionLabel,
          onAction: input.onAction ?? current.onAction,
          durationMs,
          count: current.count + 1,
          updatedAt: timestamp,
        };
        toasts = toasts.map((item, idx) => (idx === existingIndex ? updated : item));
        topLayerTick += 1;
        emit();
        return current.id;
      }

      const nextList = [...toasts];
      while (nextList.length >= MAX_VISIBLE_TOASTS) {
        const autoIndex = nextList.findIndex((item) => item.durationMs > 0);
        nextList.splice(autoIndex !== -1 ? autoIndex : 0, 1);
      }

      const id = nextToastId++;
      nextList.push({
        id,
        key,
        tone: input.tone,
        title,
        detail,
        scope: input.scope,
        actionLabel: input.actionLabel,
        onAction: input.onAction,
        count: 1,
        durationMs,
        updatedAt: timestamp,
      });
      toasts = nextList;
      topLayerTick += 1;
      emit();
      return id;
    },

    dismissToast(id) {
      if (!toasts.some((item) => item.id === id)) return;
      toasts = toasts.filter((item) => item.id !== id);
      emit();
    },

    clearToasts(scope) {
      const nextList = scope ? toasts.filter((item) => item.scope !== scope) : [];
      if (nextList.length === toasts.length) return;
      toasts = nextList;
      emit();
    },

    confirm(options) {
      return new Promise<boolean>((resolve) => {
        const request: ConfirmRequest = {
          ...options,
          id: nextConfirmId++,
          cancelLabel: options.cancelLabel?.trim() || "ยกเลิก",
        };
        confirmQueue = [...confirmQueue, { request, resolve }];
        emit();
      });
    },

    resolveConfirm(accepted) {
      if (confirmQueue.length === 0) return;
      const [current, ...rest] = confirmQueue;
      confirmQueue = rest;
      emit();
      current.resolve(accepted);
    },

    reset() {
      const pending = confirmQueue;
      toasts = [];
      confirmQueue = [];
      emit();
      for (const item of pending) item.resolve(false);
    },
  };
}

export const globalAlertStore: AlertStore = createAlertStore();
