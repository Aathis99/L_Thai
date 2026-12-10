import type { AuthNotice } from './sessions';

const CHANNEL_NAME = 'lthai-auth-v1';
const STORAGE_EVENT_KEY = 'lthai.auth.event.v1';
const RETURN_TO_KEY = 'lthai.returnTo.v1';
const NOTICE_KEY = 'lthai.authNotice.v1';

export type AuthSyncPayload =
  | { type: 'logout'; userId?: number; reason?: string }
  | { type: 'login'; userId?: number }
  | { type: 'session-extended'; userId: number; expiresAt: number; absoluteExpiresAt: number }
  | { type: 'session-expired'; userId?: number; code?: string; detail?: string };

export type AuthSyncMessage = AuthSyncPayload & { ts: number };

export interface ReturnLocation {
  userId: number;
  view: string;
  tab?: string;
  savedAt: number;
}

const RETURN_TO_TTL_MS = 12 * 60 * 60 * 1000;

export function broadcastAuthEvent(event: AuthSyncPayload): void {
  if (typeof window === 'undefined') return;
  const payload: AuthSyncMessage = { ...event, ts: Date.now() } as AuthSyncMessage;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(CHANNEL_NAME);
      channel.postMessage(payload);
      channel.close();
    }
  } catch {
    // ignore channel errors
  }
  try {
    window.localStorage.setItem(STORAGE_EVENT_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

export function subscribeAuthEvents(onMessage: (message: AuthSyncMessage) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  let lastSeenTs = 0;
  const deliver = (raw: unknown) => {
    if (!raw || typeof raw !== 'object') return;
    const msg = raw as AuthSyncMessage;
    if (typeof msg.ts !== 'number' || msg.ts <= lastSeenTs) return;
    lastSeenTs = msg.ts;
    onMessage(msg);
  };

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event) => deliver(event.data);
    }
  } catch {
    channel = null;
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_EVENT_KEY || !event.newValue) return;
    try {
      deliver(JSON.parse(event.newValue));
    } catch {
      // ignore malformed payload
    }
  };
  window.addEventListener('storage', onStorage);

  return () => {
    window.removeEventListener('storage', onStorage);
    try {
      channel?.close();
    } catch {
      // ignore close errors
    }
  };
}

export function saveReturnTo(userId: number, view: string, tab?: string): void {
  if (typeof window === 'undefined' || !view) return;
  try {
    const payload: ReturnLocation = { userId, view, tab, savedAt: Date.now() };
    window.sessionStorage.setItem(RETURN_TO_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export function consumeReturnTo(userId: number): { view: string; tab?: string } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(RETURN_TO_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(RETURN_TO_KEY);
    const parsed = JSON.parse(raw) as ReturnLocation;
    if (
      !parsed ||
      parsed.userId !== userId ||
      typeof parsed.view !== 'string' ||
      Date.now() - Number(parsed.savedAt || 0) > RETURN_TO_TTL_MS
    ) {
      return null;
    }
    return { view: parsed.view, tab: parsed.tab };
  } catch {
    return null;
  }
}

export function clearReturnTo(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(RETURN_TO_KEY);
  } catch {
    // ignore
  }
}

export function saveAuthNotice(notice: AuthNotice): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(NOTICE_KEY, JSON.stringify(notice));
  } catch {
    // ignore
  }
}

export function consumeAuthNotice(): AuthNotice | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(NOTICE_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(NOTICE_KEY);
    const parsed = JSON.parse(raw) as AuthNotice;
    if (!parsed || typeof parsed.title !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}
