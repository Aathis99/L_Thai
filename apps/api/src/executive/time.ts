import { fail } from '../auth.js';

export const executivePermissions = {
  'executive.read': 'ดูภาพรวมผู้บริหาร (รุ่นทดลอง)',
} as const;

export type ExecutivePreset = 'today' | 'week' | 'month' | 'quarter' | 'year' | 'custom';
export type TimeMode = 'full-day' | 'intraday';
export type IntradayFallbackStage = 'pressing' | 'glazing';

export interface ResolvedTimeRange {
  preset: ExecutivePreset;
  from: string;
  to: string;
  fromMs: number;
  toMs: number;
  fromDay: string;
  toDay: string;
  previousFrom: string;
  previousTo: string;
  previousFromMs: number;
  previousToMs: number;
  previousFromDay: string;
  previousToDay: string;
  timeMode: TimeMode;
  intradayFallbackStages: IntradayFallbackStage[];
}

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const ALLOWED_PRESETS = new Set<ExecutivePreset>(['today', 'week', 'month', 'quarter', 'year', 'custom']);
const BANGKOK_ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?\+07:00$/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function pad3(n: number): string {
  return String(n).padStart(3, '0');
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function formatBangkokIso(ms: number, includeMillis = false): string {
  const shifted = new Date(ms + BANGKOK_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = pad2(shifted.getUTCMonth() + 1);
  const d = pad2(shifted.getUTCDate());
  const hh = pad2(shifted.getUTCHours());
  const mm = pad2(shifted.getUTCMinutes());
  const ss = pad2(shifted.getUTCSeconds());
  const mmm = shifted.getUTCMilliseconds();
  const frac = includeMillis || mmm !== 0 ? `.${pad3(mmm)}` : '';
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}${frac}+07:00`;
}

export function bangkokDateParts(ms: number): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
  dayStr: string;
} {
  const shifted = new Date(ms + BANGKOK_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  return {
    year,
    month,
    day,
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
    millisecond: shifted.getUTCMilliseconds(),
    dayStr: `${year}-${pad2(month)}-${pad2(day)}`,
  };
}

function bangkokDayStartMs(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day, 0, 0, 0, 0) - BANGKOK_OFFSET_MS;
}

function bangkokDayEndMs(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day, 23, 59, 59, 999) - BANGKOK_OFFSET_MS;
}

function parseBangkokIso(value: unknown, label: string): number {
  if (typeof value !== 'string') fail(`กรุณาระบุ${label}เป็นรูปแบบวันเวลาไทย (+07:00)`);
  const match = BANGKOK_ISO_PATTERN.exec(value.trim());
  if (!match) fail(`${label}ต้องเป็นรูปแบบวันเวลา 24 ชม. เขตเวลาไทย (+07:00)`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? '0');
  const milli = Number((match[7] ?? '0').padEnd(3, '0'));
  if (!isValidCalendarDate(year, month, day) || hour > 23 || minute > 59 || second > 59) {
    fail(`${label}ไม่ถูกต้อง`);
  }
  return Date.UTC(year, month - 1, day, hour, minute, second, milli) - BANGKOK_OFFSET_MS;
}

function isFullDayBounds(fromMs: number, toMs: number): boolean {
  const start = bangkokDateParts(fromMs);
  const end = bangkokDateParts(toMs);
  const startsAtMidnight = start.hour === 0 && start.minute === 0 && start.second === 0 && start.millisecond === 0;
  const endsAtDayEnd = end.hour === 23 && end.minute === 59 && (end.second === 0 || end.second === 59);
  return startsAtMidnight && endsAtDayEnd;
}

function addDaysBangkok(year: number, month: number, day: number, delta: number): { year: number; month: number; day: number } {
  const dt = new Date(Date.UTC(year, month - 1, day + delta));
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
}

function presetBounds(preset: Exclude<ExecutivePreset, 'custom'>, anchorMs: number): {
  fromMs: number;
  toMs: number;
  prevFromMs: number;
  prevToMs: number;
} {
  const { year, month, day } = bangkokDateParts(anchorMs);
  if (preset === 'today') {
    const prev = addDaysBangkok(year, month, day, -1);
    return {
      fromMs: bangkokDayStartMs(year, month, day),
      toMs: bangkokDayEndMs(year, month, day),
      prevFromMs: bangkokDayStartMs(prev.year, prev.month, prev.day),
      prevToMs: bangkokDayEndMs(prev.year, prev.month, prev.day),
    };
  }
  if (preset === 'week') {
    const utcDow = new Date(Date.UTC(year, month - 1, day)).getUTCDay(); // 0=Sun..6=Sat
    const daysSinceMon = utcDow === 0 ? 6 : utcDow - 1;
    const mon = addDaysBangkok(year, month, day, -daysSinceMon);
    const sun = addDaysBangkok(mon.year, mon.month, mon.day, 6);
    const prevMon = addDaysBangkok(mon.year, mon.month, mon.day, -7);
    const prevSun = addDaysBangkok(mon.year, mon.month, mon.day, -1);
    return {
      fromMs: bangkokDayStartMs(mon.year, mon.month, mon.day),
      toMs: bangkokDayEndMs(sun.year, sun.month, sun.day),
      prevFromMs: bangkokDayStartMs(prevMon.year, prevMon.month, prevMon.day),
      prevToMs: bangkokDayEndMs(prevSun.year, prevSun.month, prevSun.day),
    };
  }
  if (preset === 'month') {
    const prevYear = month === 1 ? year - 1 : year;
    const prevMonth = month === 1 ? 12 : month - 1;
    return {
      fromMs: bangkokDayStartMs(year, month, 1),
      toMs: bangkokDayEndMs(year, month, daysInMonth(year, month)),
      prevFromMs: bangkokDayStartMs(prevYear, prevMonth, 1),
      prevToMs: bangkokDayEndMs(prevYear, prevMonth, daysInMonth(prevYear, prevMonth)),
    };
  }
  if (preset === 'quarter') {
    const q = Math.floor((month - 1) / 3); // 0..3
    const qStartMonth = q * 3 + 1;
    const qEndMonth = qStartMonth + 2;
    const prevYear = q === 0 ? year - 1 : year;
    const prevQStartMonth = q === 0 ? 10 : qStartMonth - 3;
    const prevQEndMonth = prevQStartMonth + 2;
    return {
      fromMs: bangkokDayStartMs(year, qStartMonth, 1),
      toMs: bangkokDayEndMs(year, qEndMonth, daysInMonth(year, qEndMonth)),
      prevFromMs: bangkokDayStartMs(prevYear, prevQStartMonth, 1),
      prevToMs: bangkokDayEndMs(prevYear, prevQEndMonth, daysInMonth(prevYear, prevQEndMonth)),
    };
  }
  // year
  return {
    fromMs: bangkokDayStartMs(year, 1, 1),
    toMs: bangkokDayEndMs(year, 12, 31),
    prevFromMs: bangkokDayStartMs(year - 1, 1, 1),
    prevToMs: bangkokDayEndMs(year - 1, 12, 31),
  };
}

export function resolveExecutiveRange(
  query: { preset?: unknown; from?: unknown; to?: unknown },
  now: Date = new Date(),
): ResolvedTimeRange {
  const rawPreset = query.preset === undefined || query.preset === '' ? 'today' : String(query.preset);
  if (!ALLOWED_PRESETS.has(rawPreset as ExecutivePreset)) {
    fail('ช่วงเวลาที่เลือกไม่ถูกต้อง (ต้องเป็น today, week, month, quarter, year หรือ custom)');
  }
  const preset = rawPreset as ExecutivePreset;
  const hasFrom = query.from !== undefined && query.from !== null && String(query.from).trim() !== '';
  const hasTo = query.to !== undefined && query.to !== null && String(query.to).trim() !== '';

  let fromMs: number;
  let toMs: number;
  let prevFromMs: number;
  let prevToMs: number;

  if (preset === 'custom') {
    if (!hasFrom || !hasTo) fail('ช่วงเวลากำหนดเองต้องระบุทั้งวันเวลาเริ่มต้นและสิ้นสุด');
    fromMs = parseBangkokIso(query.from, 'วันเวลาเริ่มต้น');
    toMs = parseBangkokIso(query.to, 'วันเวลาสิ้นสุด');
    if (fromMs > toMs) fail('วันเวลาเริ่มต้นต้องไม่ช้ากว่าวันเวลาสิ้นสุด');

    const startParts = bangkokDateParts(fromMs);
    const endParts = bangkokDateParts(toMs);
    if (startParts.dayStr === endParts.dayStr && toMs - fromMs < DAY_MS) {
      prevFromMs = fromMs - DAY_MS;
      prevToMs = toMs - DAY_MS;
    } else {
      const durationMs = toMs - fromMs + 1;
      prevToMs = fromMs - 1;
      prevFromMs = prevToMs - durationMs + 1;
    }
  } else if (hasFrom && hasTo) {
    fromMs = parseBangkokIso(query.from, 'วันเวลาเริ่มต้น');
    toMs = parseBangkokIso(query.to, 'วันเวลาสิ้นสุด');
    if (fromMs > toMs) fail('วันเวลาเริ่มต้นต้องไม่ช้ากว่าวันเวลาสิ้นสุด');
    const derived = presetBounds(preset, fromMs);
    // Use calendar-aligned previous period when bounds match the preset, else exact shift.
    if (derived.fromMs === fromMs && Math.abs(derived.toMs - toMs) <= 1000) {
      prevFromMs = derived.prevFromMs;
      prevToMs = derived.prevToMs;
    } else {
      const durationMs = toMs - fromMs + 1;
      prevToMs = fromMs - 1;
      prevFromMs = prevToMs - durationMs + 1;
    }
  } else if (hasFrom || hasTo) {
    fail('กรุณาระบุทั้งวันเวลาเริ่มต้นและสิ้นสุด');
  } else {
    const derived = presetBounds(preset, now.getTime());
    fromMs = derived.fromMs;
    toMs = derived.toMs;
    prevFromMs = derived.prevFromMs;
    prevToMs = derived.prevToMs;
  }

  const timeMode: TimeMode = isFullDayBounds(fromMs, toMs) ? 'full-day' : 'intraday';
  const intradayFallbackStages: IntradayFallbackStage[] = timeMode === 'intraday' ? ['pressing', 'glazing'] : [];

  return {
    preset,
    from: formatBangkokIso(fromMs),
    to: formatBangkokIso(toMs),
    fromMs,
    toMs,
    fromDay: bangkokDateParts(fromMs).dayStr,
    toDay: bangkokDateParts(toMs).dayStr,
    previousFrom: formatBangkokIso(prevFromMs),
    previousTo: formatBangkokIso(prevToMs),
    previousFromMs: prevFromMs,
    previousToMs: prevToMs,
    previousFromDay: bangkokDateParts(prevFromMs).dayStr,
    previousToDay: bangkokDateParts(prevToMs).dayStr,
    timeMode,
    intradayFallbackStages,
  };
}
