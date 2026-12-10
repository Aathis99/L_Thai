"use client";

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";

export const DEFAULT_STATE_TTL_MS = 120 * 60 * 1000;
const TRANSIENT_PREFIX = "lthai.ws.v1.u";
const PREFS_PREFIX = "lthai.prefs.v1.u";

interface ScopedEnvelope {
  data: unknown;
  updatedAt: number;
}

type TransientBucket = Record<string, ScopedEnvelope>;

interface PrefsBucket {
  pageSizes?: Record<string, number>;
  sidebarCollapsed?: Record<string, boolean>;
}

const transientCache = new Map<string, TransientBucket>();
const prefsCache = new Map<string, PrefsBucket>();

function transientKey(userId: number): string {
  return `${TRANSIENT_PREFIX}${userId}`;
}

function prefsKey(userId: number): string {
  return `${PREFS_PREFIX}${userId}`;
}

export function resetWorkspaceMemoryCaches(): void {
  transientCache.clear();
  prefsCache.clear();
}

function loadTransientBucket(userId: number): TransientBucket {
  const key = transientKey(userId);
  const cached = transientCache.get(key);
  if (cached) return cached;
  let bucket: TransientBucket = {};
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          bucket = parsed as TransientBucket;
        }
      }
    } catch {
      bucket = {};
    }
  }
  transientCache.set(key, bucket);
  return bucket;
}

function saveTransientBucket(userId: number, bucket: TransientBucket): void {
  const key = transientKey(userId);
  transientCache.set(key, bucket);
  if (typeof window === "undefined") return;
  try {
    if (Object.keys(bucket).length === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(bucket));
    }
  } catch {
    // ignore storage quota/privacy errors
  }
}

function loadPrefsBucket(userId: number): PrefsBucket {
  const key = prefsKey(userId);
  const cached = prefsCache.get(key);
  if (cached) return cached;
  let bucket: PrefsBucket = {};
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          bucket = parsed as PrefsBucket;
        }
      }
    } catch {
      bucket = {};
    }
  }
  prefsCache.set(key, bucket);
  return bucket;
}

function savePrefsBucket(userId: number, bucket: PrefsBucket): void {
  const key = prefsKey(userId);
  prefsCache.set(key, bucket);
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(bucket));
  } catch {
    // ignore storage errors
  }
}

function shallowEqualRecords<T extends object>(a: T, b: T): boolean {
  const recA = a as Record<string, unknown>;
  const recB = b as Record<string, unknown>;
  const keysA = Object.keys(recA);
  const keysB = Object.keys(recB);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.is(recA[key], recB[key])) return false;
  }
  return true;
}

export function readScopedState<T extends object>(
  userId: number | null,
  scope: string,
  defaultValue: T,
  ttlMs = DEFAULT_STATE_TTL_MS,
  now = Date.now(),
): { value: T; restored: boolean } {
  if (userId === null || userId <= 0) {
    return { value: defaultValue, restored: false };
  }
  const bucket = loadTransientBucket(userId);
  const entry = bucket[scope];
  if (!entry || typeof entry !== "object" || typeof entry.updatedAt !== "number") {
    return { value: defaultValue, restored: false };
  }
  if (now - entry.updatedAt > Math.max(60_000, ttlMs)) {
    const next = { ...bucket };
    delete next[scope];
    saveTransientBucket(userId, next);
    return { value: defaultValue, restored: false };
  }
  if (!entry.data || typeof entry.data !== "object" || Array.isArray(entry.data)) {
    return { value: defaultValue, restored: false };
  }
  const merged = { ...defaultValue, ...(entry.data as Partial<T>) };
  const isDifferent = !shallowEqualRecords(merged, defaultValue);
  return { value: merged, restored: isDifferent };
}

export function writeScopedState<T extends object>(
  userId: number | null,
  scope: string,
  value: T,
  defaultValue?: T,
  now = Date.now(),
): void {
  if (userId === null || userId <= 0) return;
  const bucket = loadTransientBucket(userId);
  if (defaultValue && shallowEqualRecords(value, defaultValue)) {
    if (scope in bucket) {
      const next = { ...bucket };
      delete next[scope];
      saveTransientBucket(userId, next);
    }
    return;
  }
  const next: TransientBucket = {
    ...bucket,
    [scope]: { data: value, updatedAt: now },
  };
  saveTransientBucket(userId, next);
}

export function clearScopedState(userId: number | null, scope: string): void {
  if (userId === null || userId <= 0) return;
  const bucket = loadTransientBucket(userId);
  if (!(scope in bucket)) return;
  const next = { ...bucket };
  delete next[scope];
  saveTransientBucket(userId, next);
}

export function clearAllTransientStates(userId: number | null): void {
  if (userId === null || userId <= 0) return;
  const key = transientKey(userId);
  transientCache.delete(key);
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function readPageSizePref<T extends number>(
  userId: number | null,
  scope: string,
  fallback: T,
  allowedOptions: readonly T[],
): T {
  if (userId === null || userId <= 0) return fallback;
  const bucket = loadPrefsBucket(userId);
  const stored = bucket.pageSizes?.[scope];
  if (typeof stored === "number" && (allowedOptions as readonly number[]).includes(stored)) {
    return stored as T;
  }
  return fallback;
}

export function writePageSizePref(
  userId: number | null,
  scope: string,
  size: number,
): void {
  if (userId === null || userId <= 0) return;
  const bucket = loadPrefsBucket(userId);
  savePrefsBucket(userId, {
    ...bucket,
    pageSizes: {
      ...(bucket.pageSizes ?? {}),
      [scope]: size,
    },
  });
}

export function readSidebarPref(userId: number | null): Record<string, boolean> | null {
  if (userId === null || userId <= 0) return null;
  const bucket = loadPrefsBucket(userId);
  return bucket.sidebarCollapsed ?? null;
}

export function writeSidebarPref(userId: number | null, value: Record<string, boolean>): void {
  if (userId === null || userId <= 0) return;
  const bucket = loadPrefsBucket(userId);
  savePrefsBucket(userId, {
    ...bucket,
    sidebarCollapsed: value,
  });
}

// URL location helpers (?view=...&tab=...)
export interface UrlWorkspaceLocation {
  view: string | null;
  tab: string | null;
}

export function parseUrlWorkspaceLocation(search: string): UrlWorkspaceLocation {
  const params = new URLSearchParams(search);
  const view = params.get("view")?.trim() || null;
  const tab = params.get("tab")?.trim() || null;
  return { view, tab };
}

export function readUrlWorkspaceLocation(): UrlWorkspaceLocation {
  if (typeof window === "undefined") return { view: null, tab: null };
  return parseUrlWorkspaceLocation(window.location.search);
}

export function buildUrlWithLocation(
  currentSearch: string,
  pathname: string,
  view: string | null,
  tab?: string | null,
): string {
  const params = new URLSearchParams(currentSearch);
  if (view) params.set("view", view);
  else params.delete("view");
  if (tab) params.set("tab", tab);
  else params.delete("tab");
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

export function writeUrlWorkspaceLocation(
  view: string | null,
  tab?: string | null,
  mode: "push" | "replace" = "replace",
): void {
  if (typeof window === "undefined") return;
  try {
    const nextUrl = buildUrlWithLocation(window.location.search, window.location.pathname, view, tab);
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (nextUrl === currentUrl) return;
    if (mode === "push") {
      window.history.pushState({ view, tab: tab ?? null }, "", nextUrl);
    } else {
      window.history.replaceState({ view, tab: tab ?? null }, "", nextUrl);
    }
  } catch {
    // ignore history API errors
  }
}

interface WorkspaceStateContextValue {
  userId: number | null;
  ttlMs: number;
}

const DEFAULT_CONTEXT: WorkspaceStateContextValue = {
  userId: null,
  ttlMs: DEFAULT_STATE_TTL_MS,
};

let activeWorkspaceContext: WorkspaceStateContextValue = DEFAULT_CONTEXT;

const WorkspaceStateContext = createContext<WorkspaceStateContextValue>(DEFAULT_CONTEXT);

export function WorkspaceStateProvider({
  userId,
  ttlMs,
  children,
}: {
  userId: number | null;
  ttlMs: number;
  children: ReactNode;
}) {
  activeWorkspaceContext = { userId, ttlMs };
  return createElement(
    WorkspaceStateContext.Provider,
    { value: activeWorkspaceContext },
    children,
  );
}

export function getActiveWorkspaceContext(): WorkspaceStateContextValue {
  return activeWorkspaceContext;
}

export function useWorkspaceStateContext(): WorkspaceStateContextValue {
  try {
    return useContext(WorkspaceStateContext);
  } catch {
    // Safe fallback for direct-call component unit tests outside a React render tree.
    return activeWorkspaceContext;
  }
}

export function usePersistedScopeState<T extends object>(
  scope: string,
  defaultValue: T,
): {
  state: T;
  setState: Dispatch<SetStateAction<T>>;
  restored: boolean;
  clear: () => void;
} {
  const { userId, ttlMs } = useWorkspaceStateContext();
  const defaultRef = useRef(defaultValue);
  defaultRef.current = defaultValue;

  const [initial] = useState(() => readScopedState(userId, scope, defaultValue, ttlMs));
  const [state, setStateRaw] = useState<T>(initial.value);
  const [restored, setRestored] = useState<boolean>(initial.restored);
  const lastUserIdRef = useRef<number | null>(userId);

  useEffect(() => {
    if (lastUserIdRef.current === userId) return;
    lastUserIdRef.current = userId;
    const loaded = readScopedState(userId, scope, defaultRef.current, ttlMs);
    setStateRaw(loaded.value);
    setRestored(loaded.restored);
  }, [userId, scope, ttlMs]);

  const setState: Dispatch<SetStateAction<T>> = useCallback(
    (updater) => {
      setStateRaw((previous) => {
        const next = typeof updater === "function" ? (updater as (prev: T) => T)(previous) : updater;
        writeScopedState(userId, scope, next, defaultRef.current);
        if (shallowEqualRecords(next, defaultRef.current)) {
          setRestored(false);
        }
        return next;
      });
    },
    [userId, scope],
  );

  const clear = useCallback(() => {
    clearScopedState(userId, scope);
    setStateRaw(defaultRef.current);
    setRestored(false);
  }, [userId, scope]);

  return { state, setState, restored, clear };
}

export function usePersistedPageSize<T extends number = number>(
  scope: string,
  fallback: T,
  allowedOptions: readonly number[],
): [T, (next: number) => void] {
  const { userId } = useWorkspaceStateContext();
  const allowedRef = useRef(allowedOptions);
  allowedRef.current = allowedOptions;

  const [size, setSizeRaw] = useState<T>(() =>
    readPageSizePref(userId, scope, fallback as number, allowedOptions) as T,
  );
  const lastUserIdRef = useRef<number | null>(userId);

  useEffect(() => {
    if (lastUserIdRef.current === userId) return;
    lastUserIdRef.current = userId;
    setSizeRaw(readPageSizePref(userId, scope, fallback as number, allowedRef.current) as T);
  }, [userId, scope, fallback]);

  const setSize = useCallback(
    (next: number) => {
      if (!(allowedRef.current as readonly number[]).includes(next)) return;
      setSizeRaw(next as T);
      writePageSizePref(userId, scope, next);
    },
    [userId, scope],
  );

  return [size, setSize];
}
