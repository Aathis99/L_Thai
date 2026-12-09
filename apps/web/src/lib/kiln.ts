export type KilnStatus = 'available' | 'firing' | 'paused' | 'disabled';
export type FiringStage = 'bisque' | 'glaze' | 'unglazed';

export interface KilnLike {
  id: number;
  name: string;
  capacitySqm: number;
  rails: number;
  active: boolean;
  paused?: { since: string; reason: string; by: string };
}

export interface RoundLike {
  id: number;
  kilnId: number;
  rail: number;
  startedAt: string;
  unloadedAt?: string;
  loads: { id: number; sourceId: string; pieces: number }[];
}

export interface SourceLike {
  sourceId: string;
  reference: string;
  name: string;
  color: string;
  stage?: FiringStage;
  intendedColor?: string;
  rate: number;
  colorTempMin?: number | null;
  colorTempMax?: number | null;
  atmosphere?: 'O' | 'R' | null;
}

export interface RailDisplayEntry {
  sourceId: string;
  reference: string;
  name: string;
  color: string;
  stage?: FiringStage;
  intendedColor?: string;
  pieces: number;
  rate: number;
  colorTempMin?: number | null;
  colorTempMax?: number | null;
  atmosphere?: 'O' | 'R' | null;
  planId?: number;
  reservationId?: number;
  loadId?: number;
  date?: string;
}

export interface RailAnalysis {
  totalPieces: number;
  totalSqm: number;
  overCapacity: boolean;
  missingRate: boolean;
  tempLabels: string[];
  atmospheres: ('O' | 'R')[];
  tempMismatch: boolean;
  atmosphereMismatch: boolean;
  warnings: string[];
}

export const KILN_STATUS_META: Record<KilnStatus, { label: string; shortLabel: string; tone: 'green' | 'gray' | 'yellow' | 'red' }> = {
  available: { label: 'ว่างพร้อมใช้งาน', shortLabel: 'ว่าง', tone: 'green' },
  firing: { label: 'กำลังเข้าเตาเผา', shortLabel: 'กำลังเผา', tone: 'gray' },
  paused: { label: 'หยุดเตา / เช็กการเปลี่ยนแปลง', shortLabel: 'หยุดเช็ก', tone: 'yellow' },
  disabled: { label: 'ปิดเตาไม่ใช้งาน', shortLabel: 'ปิดใช้งาน', tone: 'red' },
};

export const UNLOAD_OVERALL_LABELS: Record<'good' | 'fair' | 'issue', string> = {
  good: 'ดี',
  fair: 'พอใช้',
  issue: 'มีปัญหา',
};

export const UNLOAD_COLOR_LABELS: Record<'match' | 'slight' | 'mismatch', string> = {
  match: 'ตรงชาร์ตสี',
  slight: 'สีเพี้ยนเล็กน้อย',
  mismatch: 'สีเพี้ยนมาก',
};

export const ATMOSPHERE_LABELS: Record<'O' | 'R', string> = {
  O: 'O ออกซิเจน',
  R: 'R รีดักชัน',
};

export const MAX_UNLOAD_IMAGES = 3;
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function getKilnStatus(kiln: KilnLike, rounds: RoundLike[]): KilnStatus {
  if (!kiln.active) return 'disabled';
  if (kiln.paused) return 'paused';
  if (rounds.some((r) => r.kilnId === kiln.id && !r.unloadedAt)) return 'firing';
  return 'available';
}

export function partitionKilns<T extends KilnLike>(kilns: T[]): { active: T[]; disabled: T[] } {
  const active: T[] = [];
  const disabled: T[] = [];
  for (const kiln of kilns) {
    if (kiln.active) active.push(kiln);
    else disabled.push(kiln);
  }
  active.sort((a, b) => a.id - b.id);
  disabled.sort((a, b) => a.id - b.id);
  return { active, disabled };
}

export function formatColorTemp(min?: number | null, max?: number | null): string {
  if (typeof min !== 'number' || !Number.isFinite(min) || min <= 0) return 'ไม่ระบุอุณหภูมิ';
  if (typeof max === 'number' && Number.isFinite(max) && max > min) return `${min}–${max} °C`;
  return `${min} °C`;
}

export function formatSqm(sqm: number): string {
  return sqm.toLocaleString('th-TH', { maximumFractionDigits: 2 });
}

export function isBisqueSource(entry: { sourceId?: string; stage?: FiringStage }): boolean {
  return entry.stage === 'bisque' || Boolean(entry.sourceId?.startsWith('bisque:'));
}

export function formatSourceStageLabel(entry: {
  sourceId?: string;
  stage?: FiringStage;
  color?: string | null;
}): string {
  if (isBisqueSource(entry)) return 'เผาบรีส รอบ 1';
  if (entry.stage === 'unglazed' || !entry.color) return 'ไม่เคลือบ (เผาตรง)';
  return entry.color;
}

export function analyzeRailItems(entries: RailDisplayEntry[], capacitySqm: number): RailAnalysis {
  let totalPieces = 0;
  let totalSqm = 0;
  let missingRate = false;
  const tempKeys = new Set<string>();
  const tempLabels: string[] = [];
  const atmSet = new Set<'O' | 'R'>();
  let hasColored = false;
  let hasBisque = false;
  let hasUnglazed = false;

  for (const entry of entries) {
    if (entry.pieces <= 0) continue;
    totalPieces += entry.pieces;
    if (entry.rate > 0) {
      totalSqm += entry.pieces / entry.rate;
    } else {
      missingRate = true;
    }
    if (isBisqueSource(entry)) {
      hasBisque = true;
    } else if (entry.stage !== 'unglazed' && entry.color) {
      hasColored = true;
      const key = `${entry.colorTempMin ?? 'none'}:${entry.colorTempMax ?? 'none'}`;
      if (!tempKeys.has(key)) {
        tempKeys.add(key);
        tempLabels.push(formatColorTemp(entry.colorTempMin, entry.colorTempMax));
      }
      if (entry.atmosphere === 'O' || entry.atmosphere === 'R') {
        atmSet.add(entry.atmosphere);
      }
    } else {
      hasUnglazed = true;
    }
  }

  totalSqm = Math.round(totalSqm * 1000) / 1000;
  const overCapacity = capacitySqm > 0 && totalSqm > capacitySqm;
  const tempMismatch = tempKeys.size > 1 || (hasColored && (hasBisque || hasUnglazed));
  const atmosphereMismatch = atmSet.size > 1;
  const atmospheres = [...atmSet];
  const warnings: string[] = [];

  if (overCapacity) {
    warnings.push(`พื้นที่รวม ${formatSqm(totalSqm)} ตร.ม. เกินความจุราง ${formatSqm(capacitySqm)} ตร.ม.`);
  }
  if (missingRate) {
    warnings.push('มีรายการที่ยังไม่กำหนดอัตราแผ่น/ตร.ม. สำหรับคำนวณความจุ');
  }
  if (tempMismatch) {
    warnings.push(
      hasColored && hasBisque
        ? 'มีงานเผาบรีส (รอบ 1) รวมกับงานเผาเคลือบสีในรางเดียวกัน กรุณาตรวจความเหมาะสม'
        : hasColored && hasUnglazed
          ? 'มีงานไม่เคลือบ (เผาตรง) รวมกับงานเผาเคลือบสีในรางเดียวกัน กรุณาตรวจความเหมาะสม'
          : `อุณหภูมิต่างกันในรางเดียวกัน (${tempLabels.join(' / ')})`,
    );
  }
  if (atmosphereMismatch) {
    warnings.push('บรรยากาศการเผาต่างกันในรางเดียวกัน (O ออกซิเจน และ R รีดักชัน)');
  }

  return {
    totalPieces,
    totalSqm,
    overCapacity,
    missingRate,
    tempLabels,
    atmospheres,
    tempMismatch,
    atmosphereMismatch,
    warnings,
  };
}

export interface OverviewRailSelection {
  mode: 'firing' | 'reserved' | 'today-plans' | 'future-preview' | 'empty';
  dateLabel?: string;
  entries: RailDisplayEntry[];
  upcomingPlanCount: number;
  activeRound?: RoundLike;
}

export function selectOverviewRailItems(
  state: {
    rounds: RoundLike[];
    reservations: { id: number; planId: number; sourceId: string; kilnId: number; rail: number; pieces: number; status: string }[];
    plans: { id: number; sourceId: string; kilnId: number; rail: number; date: string; pieces: number; cancelled?: boolean }[];
  },
  sourceMap: Map<string, SourceLike>,
  kilnId: number,
  rail: number,
  todayIso: string,
): OverviewRailSelection {
  const toEntry = (
    sourceId: string,
    pieces: number,
    extra: Partial<RailDisplayEntry> = {},
  ): RailDisplayEntry => {
    const src = sourceMap.get(sourceId);
    return {
      sourceId,
      reference: src?.reference ?? sourceId,
      name: src?.name ?? '',
      color: src?.color ?? '',
      stage: src?.stage,
      intendedColor: src?.intendedColor,
      pieces,
      rate: src?.rate ?? 0,
      colorTempMin: src?.colorTempMin ?? null,
      colorTempMax: src?.colorTempMax ?? null,
      atmosphere: src?.atmosphere ?? null,
      ...extra,
    };
  };

  const activeRound = state.rounds.find((r) => r.kilnId === kilnId && r.rail === rail && !r.unloadedAt);
  if (activeRound) {
    return {
      mode: 'firing',
      entries: activeRound.loads.map((l) => toEntry(l.sourceId, l.pieces, { loadId: l.id })),
      upcomingPlanCount: 0,
      activeRound,
    };
  }

  const reservedByPlan = new Map<number, number>();
  const reservedOnRail: typeof state.reservations = [];
  for (const r of state.reservations) {
    if (r.status !== 'cancelled') {
      reservedByPlan.set(r.planId, (reservedByPlan.get(r.planId) ?? 0) + r.pieces);
    }
    if (r.kilnId === kilnId && r.rail === rail && r.status === 'reserved') {
      reservedOnRail.push(r);
    }
  }

  const openPlans = state.plans
    .filter((p) => !p.cancelled && p.kilnId === kilnId && p.rail === rail)
    .map((p) => ({ plan: p, remaining: p.pieces - (reservedByPlan.get(p.id) ?? 0) }))
    .filter((x) => x.remaining > 0);

  if (reservedOnRail.length > 0) {
    return {
      mode: 'reserved',
      entries: reservedOnRail.map((r) => toEntry(r.sourceId, r.pieces, { reservationId: r.id, planId: r.planId })),
      upcomingPlanCount: openPlans.length,
    };
  }

  const duePlans = openPlans.filter((x) => x.plan.date <= todayIso);
  const futurePlans = openPlans.filter((x) => x.plan.date > todayIso);

  if (duePlans.length > 0) {
    return {
      mode: 'today-plans',
      dateLabel: todayIso,
      entries: duePlans.map((x) => toEntry(x.plan.sourceId, x.remaining, { planId: x.plan.id, date: x.plan.date })),
      upcomingPlanCount: futurePlans.length,
    };
  }

  if (futurePlans.length > 0) {
    const earliestDate = futurePlans.map((x) => x.plan.date).sort()[0];
    const earliestGroup = futurePlans.filter((x) => x.plan.date === earliestDate);
    return {
      mode: 'future-preview',
      dateLabel: earliestDate,
      entries: earliestGroup.map((x) => toEntry(x.plan.sourceId, x.remaining, { planId: x.plan.id, date: x.plan.date })),
      upcomingPlanCount: futurePlans.length - earliestGroup.length,
    };
  }

  return { mode: 'empty', entries: [], upcomingPlanCount: 0 };
}

export interface DayColumn {
  iso: string;
  weekday: string;
  shortDate: string;
}

export function shiftIsoDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function buildWeekDays(startIso: string, count = 7): DayColumn[] {
  const days: DayColumn[] = [];
  for (let i = 0; i < count; i++) {
    const iso = shiftIsoDate(startIso, i);
    const dt = new Date(`${iso}T12:00:00+07:00`);
    days.push({
      iso,
      weekday: dt.toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'short' }),
      shortDate: dt.toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short' }),
    });
  }
  return days;
}

export function formatThaiDate(iso?: string): string {
  if (!iso) return '—';
  const dt = new Date(`${iso}T12:00:00+07:00`);
  if (!Number.isFinite(dt.getTime())) return iso;
  return dt.toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: '2-digit' });
}

export function validateUploadFiles(
  files: { type: string; size: number }[],
  existingCount: number,
): string | null {
  if (existingCount + files.length > MAX_UNLOAD_IMAGES) {
    return `แนบรูปภาพหลังเผาได้สูงสุด ${MAX_UNLOAD_IMAGES} รูป`;
  }
  for (const file of files) {
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      return 'รองรับเฉพาะไฟล์ภาพ JPEG, PNG และ WebP';
    }
    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      return 'ไฟล์ภาพแต่ละรูปต้องมีขนาดไม่เกิน 8 MiB';
    }
  }
  return null;
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ภาพได้'));
    reader.readAsDataURL(file);
  });
}
