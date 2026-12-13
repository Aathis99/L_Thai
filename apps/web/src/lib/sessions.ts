export interface SessionMeta {
  id: number;
  created_at: string;
  last_seen_at: string;
  expires_at: number;
  absolute_expires_at: number;
  remember_me: boolean;
  device_label: string;
  ip_address: string;
  idle_timeout_minutes: number;
  warning_before_minutes: number;
}

export interface SessionPolicy {
  idle_timeout_minutes: number;
  absolute_timeout_hours: number;
  remember_me_enabled: boolean;
  remember_me_days: number;
  remember_me_idle_hours: number;
  max_sessions_per_user: number;
  warning_before_minutes: number;
  updated_by: string;
  updated_at: string;
}

export interface OwnSessionItem {
  id: number;
  is_current: boolean;
  created_at: string;
  last_seen_at: string;
  expires_at: number;
  absolute_expires_at: number;
  remember_me: boolean;
  device_label: string;
  ip_address: string;
}

export interface AdminSessionItem extends OwnSessionItem {
  user_id: number;
  username: string;
  user_name: string;
  role_name: string;
}

export interface AdminSessionsSummary {
  activeSessions: number;
  onlineUsers: number;
  rememberMeSessions: number;
  standardSessions: number;
}

export interface AdminSessionsResponse {
  items: AdminSessionItem[];
  summary: AdminSessionsSummary;
  policy: SessionPolicy;
}

export interface DemoAccountInfo {
  username: string;
  password: string;
  roleLabel: string;
  description: string;
}

export interface LoginConfig {
  required: boolean;
  remember_me_enabled: boolean;
  remember_me_days: number;
  demo_mode?: boolean;
  demo_accounts?: DemoAccountInfo[];
}

export function normalizeDemoLoginConfig(config: Partial<LoginConfig> | null | undefined): {
  demoMode: boolean;
  demoAccounts: DemoAccountInfo[];
} {
  const demoMode = config?.demo_mode === true;
  if (!demoMode) {
    return { demoMode: false, demoAccounts: [] };
  }
  const accounts = Array.isArray(config?.demo_accounts)
    ? config.demo_accounts.filter(
        (item): item is DemoAccountInfo =>
          Boolean(
            item &&
              typeof item.username === 'string' &&
              item.username.trim() &&
              typeof item.password === 'string' &&
              item.password.trim() &&
              typeof item.roleLabel === 'string',
          ),
      )
    : [];
  return { demoMode: true, demoAccounts: accounts };
}

export interface AuthNotice {
  tone: 'info' | 'warning' | 'error';
  title: string;
  detail: string;
}

const BANGKOK_24H_FORMATTER = new Intl.DateTimeFormat('th-TH', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const BANGKOK_TIME_ONLY_FORMATTER = new Intl.DateTimeFormat('th-TH', {
  timeZone: 'Asia/Bangkok',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatBangkokDateTime24h(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const date = typeof value === 'number' ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${BANGKOK_24H_FORMATTER.format(date)} น.`;
}

export function formatBangkokTime24h(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const date = typeof value === 'number' ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${BANGKOK_TIME_ONLY_FORMATTER.format(date)} น.`;
}

export function formatCountdownMmSs(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatDurationThai(minutes: number): string {
  if (minutes < 60) return `${minutes} นาที`;
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem === 0 ? `${hours} ชั่วโมง` : `${hours} ชม. ${rem} นาที`;
}

export function authNoticeFromCode(code?: string, fallbackDetail?: string): AuthNotice | null {
  switch (code) {
    case 'session_idle_expired':
      return {
        tone: 'warning',
        title: 'เซสชันหมดอายุเนื่องจากไม่มีการใช้งาน',
        detail: fallbackDetail || 'ไม่มีการใช้งานเกินเวลาที่กำหนด กรุณาเข้าสู่ระบบใหม่เพื่อทำงานต่อ',
      };
    case 'session_absolute_expired':
      return {
        tone: 'warning',
        title: 'ครบระยะเวลาการเข้าสู่ระบบสูงสุดแล้ว',
        detail: fallbackDetail || 'เพื่อความปลอดภัย กรุณาเข้าสู่ระบบใหม่อีกครั้ง',
      };
    case 'admin_revoked':
      return {
        tone: 'error',
        title: 'เซสชันถูกยกเลิกโดยผู้ดูแลระบบ',
        detail: fallbackDetail || 'ผู้ดูแลระบบได้สั่งออกจากระบบสำหรับอุปกรณ์นี้ กรุณาเข้าสู่ระบบใหม่',
      };
    case 'user_revoked':
      return {
        tone: 'info',
        title: 'ออกจากระบบจากอุปกรณ์อื่นแล้ว',
        detail: fallbackDetail || 'มีการสั่งยกเลิกเซสชันนี้จากอุปกรณ์อื่นของบัญชีคุณ',
      };
    case 'evicted_max_sessions':
      return {
        tone: 'warning',
        title: 'เกินจำนวนอุปกรณ์สูงสุดที่อนุญาต',
        detail: fallbackDetail || 'บัญชีนี้เข้าสู่ระบบครบจำนวนอุปกรณ์สูงสุดแล้ว ระบบจึงออกจากอุปกรณ์นี้โดยอัตโนมัติ',
      };
    case 'password_changed':
      return {
        tone: 'info',
        title: 'รหัสผ่านถูกเปลี่ยนแปลง',
        detail: fallbackDetail || 'กรุณาเข้าสู่ระบบใหม่ด้วยรหัสผ่านล่าสุด',
      };
    case 'account_disabled':
      return {
        tone: 'error',
        title: 'บัญชีผู้ใช้ถูกปิดใช้งาน',
        detail: fallbackDetail || 'บัญชีนี้ไม่สามารถใช้งานได้ กรุณาติดต่อผู้ดูแลระบบ',
      };
    case 'cross_tab_logout':
      return {
        tone: 'info',
        title: 'ออกจากระบบแล้วจากแท็บอื่น',
        detail: 'มีการออกจากระบบในอีกแท็บของเบราว์เซอร์นี้',
      };
    default:
      if (!fallbackDetail) return null;
      return {
        tone: 'warning',
        title: 'กรุณาเข้าสู่ระบบใหม่',
        detail: fallbackDetail,
      };
  }
}

export function isNearAbsoluteExpiry(session: SessionMeta, now = Date.now()): boolean {
  const remainingToAbsolute = session.absolute_expires_at - now;
  const remainingToIdle = session.expires_at - now;
  // If extending by idle timeout would add less than 60s, the session is hitting its absolute ceiling.
  return remainingToAbsolute - remainingToIdle < 60_000;
}
