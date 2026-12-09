// Kiln workflow domain model (shared by production kiln-workflow and legacy QA prototype).
import { fail } from '../auth.js';
import { calendarDate, integer } from '../pressing/catalog.js';
import type { QcDocument } from '../qc-documents/types.js';

export const grades = ['A+', 'A-', 'B'] as const;
export type Grade = typeof grades[number];
export const outcomes = [...grades, 'waste', 'underfired', 'touchup'] as const;
export type Counts = Record<typeof outcomes[number], number>;
export type Range = [number, number];
export type UnloadOverall = 'good' | 'fair' | 'issue';
export type UnloadColorResult = 'match' | 'slight' | 'mismatch';

export interface KilnPauseInfo {
  since: string;
  reason: string;
  by: string;
}
export interface Kiln {
  id: number;
  name: string;
  capacitySqm: number;
  rails: number;
  active: boolean;
  paused?: KilnPauseInfo;
}
export interface BisqueUnloadResult {
  loadId: number;
  goodPieces: number;
  wastePieces: number;
}
export interface UnloadSummary {
  overall: UnloadOverall;
  colorResult: UnloadColorResult;
  note: string;
  imageIds: number[];
  recordedAt: string;
  recordedBy: string;
  bisqueResults?: BisqueUnloadResult[];
}
export interface Item {
  id: string; orderKey: string; reference: string; name: string; clay: string; color: string;
  stage?: 'bisque' | 'glaze' | 'unglazed';
  intendedColor?: string;
  purpose: 'customer' | 'stock'; target: number; rate: number; ready: number; readyOn: string;
  clayRange?: Range; colorRange?: Range; shapeRange?: Range; accepted: Grade[]; synthetic: boolean;
  colorTempMin?: number | null; colorTempMax?: number | null; atmosphere?: 'O' | 'R' | null;
  productId?: number | null; productName?: string | null; productCode?: string | null; requiresMesh?: boolean; clayColor?: string | null;
  typeId?: number; colorId?: number | null; clayTypeId?: number | null; clayColorId?: number | null;
}
export interface Plan { id: number; sourceId: string; kilnId: number; rail: number; date: string; pieces: number; unit: string; input: number; temperature: number; cancelled?: boolean }
export interface Reservation { id: number; planId: number; sourceId: string; kilnId: number; rail: number; pieces: number; status: 'reserved' | 'loaded' | 'cancelled' }
export interface Load {
  id: number; reservationId: number; sourceId: string; pieces: number;
  criteria: Pick<Item, 'clayRange' | 'colorRange' | 'shapeRange' | 'colorTempMin' | 'colorTempMax' | 'atmosphere'>;
}
export interface Round {
  id: number; kilnId: number; rail: number; temperature?: number | null; atmosphere?: 'O' | 'R' | 'mixed' | null; startedAt: string;
  stoppedAt?: string; withdrawnAt?: string; unloadedAt?: string;
  unloadSummary?: UnloadSummary;
  logs: { id: number; at: string; temperature: number; cone: string; note: string }[]; loads: Load[];
}
export interface Qc { id: number; loadId: number; at: string; counts: Counts; defects: { name: string; pieces: number }[]; note: string }
export interface Allocation { id: number; qcId: number; grade: Grade; pieces: number; destination: 'order' | 'stock'; at: string }
export interface Model {
  qcDocuments?: QcDocument[];
  version: 1; nextId: number; items: Item[]; kilns: Kiln[];
  plans: Plan[]; reservations: Reservation[]; rounds: Round[]; qcs: Qc[];
  repairReady: { qcId: number; kind: 'underfired' | 'touchup'; pieces: number }[];
  allocations: Allocation[]; stockGrades: Grade[];
  railsReady: { kilnId: number; rail: number }[];
}
export type Command = { op: string; [key: string]: any };
export interface TransitionContext {
  actor?: string;
  now?: string;
  imageIds?: number[];
}

const DEFAULT_KILN_IDS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const DEFAULT_DISABLED_KILNS = new Set([5, 7]);
const DEFAULT_CAPACITY_SQM = 30;
const DEFAULT_RAILS = 2;
const OVERALL_VALUES = new Set<UnloadOverall>(['good', 'fair', 'issue']);
const COLOR_RESULTS = new Set<UnloadColorResult>(['match', 'slight', 'mismatch']);

const total = (values: number[]) => values.reduce((a, b) => a + b, 0);
const find = <T>(items: T[], predicate: (item: T) => boolean, label: string): T => items.find(predicate) ?? fail(`ไม่พบ${label}`, 404);
const id = (s: Model) => s.nextId++;
const count = (value: unknown, label = 'จำนวน', min = 0) => integer(value, label, min);
function timestamp(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value))) fail('วันเวลาต้องถูกต้องและมีเขตเวลา');
  calendarDate(value.slice(0, 10), 'วันที่');
  const time = value.slice(11, 19).split(':').map(Number);
  if (time[0] > 23 || time[1] > 59 || (time[2] ?? 0) > 59) fail('เวลาไม่ถูกต้อง');
  return value;
}
const after = (at: string, min: string) => { if (Date.parse(at) < Date.parse(min)) fail('วันเวลาต้องตรงกับหรือหลังเหตุการณ์ก่อนหน้า'); };
const bangkokDay = (at: string) => new Date(Date.parse(at) + 7 * 3600000).toISOString().slice(0, 10);
function text(value: unknown, label: string, optional = false, max = 250): string {
  if (optional && (value === undefined || value === null || value === '')) return '';
  if (typeof value !== 'string' || !value.trim() || value.length > max) fail(`กรุณาระบุ${label}ให้ถูกต้อง`);
  return value.trim();
}

export function defaultKilns(): Kiln[] {
  return DEFAULT_KILN_IDS.map((kilnId) => ({
    id: kilnId,
    name: `เตา ${kilnId}`,
    capacitySqm: DEFAULT_CAPACITY_SQM,
    rails: DEFAULT_RAILS,
    active: !DEFAULT_DISABLED_KILNS.has(kilnId),
  }));
}

export function normalizeKilnState(input: Model): Model {
  const existingById = new Map((input.kilns ?? []).map((k) => [k.id, k as Partial<Kiln> & { id: number; name: string }]));
  const kilns: Kiln[] = DEFAULT_KILN_IDS.map((kilnId) => {
    const existing = existingById.get(kilnId);
    const hasActiveField = existing && typeof existing.active === 'boolean';
    const capacitySqm = existing && typeof existing.capacitySqm === 'number' && Number.isFinite(existing.capacitySqm) && existing.capacitySqm > 0
      ? existing.capacitySqm
      : DEFAULT_CAPACITY_SQM;
    const rails = existing && typeof existing.rails === 'number' && Number.isInteger(existing.rails) && existing.rails >= 1 ? existing.rails : DEFAULT_RAILS;
    return {
      id: kilnId,
      name: existing?.name || `เตา ${kilnId}`,
      capacitySqm,
      rails,
      active: hasActiveField ? existing.active! : !DEFAULT_DISABLED_KILNS.has(kilnId),
      ...(existing?.paused ? { paused: existing.paused } : {}),
    };
  });
  for (const extra of input.kilns ?? []) {
    if (!DEFAULT_KILN_IDS.includes(extra.id as any)) {
      kilns.push({
        id: extra.id,
        name: extra.name || `เตา ${extra.id}`,
        capacitySqm: typeof extra.capacitySqm === 'number' && extra.capacitySqm > 0 ? extra.capacitySqm : DEFAULT_CAPACITY_SQM,
        rails: Number.isInteger(extra.rails) && extra.rails >= 1 ? extra.rails : DEFAULT_RAILS,
        active: typeof extra.active === 'boolean' ? extra.active : true,
        ...(extra.paused ? { paused: extra.paused } : {}),
      });
    }
  }
  const stockGrades: Grade[] = input.stockGrades?.includes('A+')
    ? [...input.stockGrades]
    : ['A+', ...(input.stockGrades ?? [])];
  return { ...input, kilns, stockGrades };
}

export function emptyState(items: Item[] = []): Model {
  return {
    version: 1, nextId: 1, items, kilns: defaultKilns(), plans: [], reservations: [], rounds: [], qcs: [],
    repairReady: [], allocations: [], stockGrades: ['A+'], railsReady: [],
  };
}

export function demoState(): Model {
  const make = (id: string, reference: string, name: string, ready: number, purpose: Item['purpose'], shapeRange: Range, target = 1000): Item => ({
    id, orderKey: id, reference, name, ready, purpose, shapeRange, target, clay: 'ขาว', color: 'สีทดลอง', rate: 50,
    readyOn: '2026-11-19', clayRange: [1050, 1250], colorRange: [1100, 1200], accepted: ['A+'], synthetic: true,
  });
  const s = emptyState([
    make('demo-od', 'QA-OD-001', 'แผ่นเรียบ 2×8 · ออเดอร์ทดลอง', 1000, 'customer', [1100, 1200]),
    make('demo-os', 'QA-OS-001', 'แผ่นเรียบ 4×4 · สั่งเก็บสต็อก', 500, 'stock', [1100, 1200], 500),
    make('demo-shape', 'QA-OD-002', 'ขอบโค้ง · ทดสอบรูปแบบไม่ผ่าน 1150°C', 100, 'customer', [1000, 1100], 100),
    make('demo-future', 'QA-OD-003', 'งานชุบยังไม่เสร็จ · วางแผนรอได้', 0, 'customer', [1100, 1200], 300),
  ]);
  s.stockGrades = ['A+'];
  return s;
}

export interface StateIndex {
  itemById: Map<string, Item>;
  loadById: Map<number, Load>;
  roundById: Map<number, Round>;
  qcById: Map<number, Qc>;
  usedBySource: Map<string, number>;
  reservedSources: Set<string>;
  plannedSources: Set<string>;
  repairReadyByKey: Map<string, number>;
  qcsByLoad: Map<number, Qc[]>;
  allocsByQcGrade: Map<string, Allocation[]>;
  orderAllocatedByKey: Map<string, number>;
}

export function buildStateIndex(s: Model): StateIndex {
  const itemById = new Map<string, Item>();
  for (const i of s.items) itemById.set(i.id, i);
  const loadByIdMap = new Map<number, Load>();
  const roundById = new Map<number, Round>();
  for (const r of s.rounds) {
    roundById.set(r.id, r);
    for (const l of r.loads) loadByIdMap.set(l.id, l);
  }
  const qcByIdMap = new Map<number, Qc>();
  const qcsByLoad = new Map<number, Qc[]>();
  for (const q of s.qcs) {
    qcByIdMap.set(q.id, q);
    let list = qcsByLoad.get(q.loadId);
    if (!list) { list = []; qcsByLoad.set(q.loadId, list); }
    list.push(q);
  }
  const usedBySource = new Map<string, number>();
  const reservedSources = new Set<string>();
  for (const r of s.reservations) {
    reservedSources.add(r.sourceId);
    if (r.status !== 'cancelled') {
      usedBySource.set(r.sourceId, (usedBySource.get(r.sourceId) ?? 0) + r.pieces);
    }
  }
  const plannedSources = new Set<string>();
  for (const p of s.plans) plannedSources.add(p.sourceId);
  const repairReadyByKey = new Map<string, number>();
  for (const rr of s.repairReady) repairReadyByKey.set(`${rr.qcId}:${rr.kind}`, rr.pieces);
  const allocsByQcGrade = new Map<string, Allocation[]>();
  const orderAllocatedByKey = new Map<string, number>();

  const idx: StateIndex = {
    itemById,
    loadById: loadByIdMap,
    roundById,
    qcById: qcByIdMap,
    usedBySource,
    reservedSources,
    plannedSources,
    repairReadyByKey,
    qcsByLoad,
    allocsByQcGrade,
    orderAllocatedByKey,
  };

  for (const a of s.allocations) {
    const k = `${a.qcId}:${a.grade}`;
    let list = allocsByQcGrade.get(k);
    if (!list) { list = []; allocsByQcGrade.set(k, list); }
    list.push(a);
    if (a.destination === 'order' && a.pieces > 0) {
      const q = qcByIdMap.get(a.qcId);
      if (q) {
        const l = loadByIdMap.get(q.loadId);
        if (l) {
          const item = rootItem(s, l.sourceId, new Set(), idx);
          orderAllocatedByKey.set(item.orderKey, (orderAllocatedByKey.get(item.orderKey) ?? 0) + a.pieces);
        }
      }
    }
  }
  return idx;
}

function qcById(s: Model, qcId: number, idx?: StateIndex) {
  const found = idx ? idx.qcById.get(qcId) : s.qcs.find(q => q.id === qcId);
  return found ?? fail('ไม่พบผล QC', 404);
}
export function loadById(s: Model, loadId: number, idx?: StateIndex) {
  if (idx) return idx.loadById.get(loadId) ?? fail('ไม่พบรายการเข้าเผา', 404);
  for (const r of s.rounds) {
    for (const l of r.loads) if (l.id === loadId) return l;
  }
  return fail('ไม่พบรายการเข้าเผา', 404);
}
export function rootItem(s: Model, sourceId: string, seen = new Set<string>(), idx?: StateIndex): Item {
  if (!sourceId.startsWith('repair:')) {
    const found = idx ? idx.itemById.get(sourceId) : s.items.find(i => i.id === sourceId);
    return found ?? fail('ไม่พบงานต้นทาง', 404);
  }
  if (seen.has(sourceId)) fail('งานซ่อมอ้างอิงเป็นวงวน');
  seen.add(sourceId);
  const match = /^repair:(\d+):(underfired|touchup)$/.exec(sourceId);
  if (!match) fail('รหัสงานซ่อมไม่ถูกต้อง');
  const qc = qcById(s, Number(match[1]), idx);
  return rootItem(s, loadById(s, qc.loadId, idx).sourceId, seen, idx);
}
export function sourceInfo(s: Model, sourceId: string, idx?: StateIndex) {
  const item = rootItem(s, sourceId, new Set(), idx);
  let ready = item.ready, readyOn = item.readyOn;
  if (sourceId.startsWith('repair:')) {
    const [, qcId, kind] = sourceId.split(':');
    const qc = qcById(s, Number(qcId), idx);
    ready = idx
      ? (idx.repairReadyByKey.get(`${qc.id}:${kind}`) ?? 0)
      : (s.repairReady.find(r => r.qcId === qc.id && r.kind === kind)?.pieces ?? 0);
    readyOn = bangkokDay(qc.at);
  }
  const used = idx
    ? (idx.usedBySource.get(sourceId) ?? 0)
    : total(s.reservations.filter(r => r.sourceId === sourceId && r.status !== 'cancelled').map(r => r.pieces));
  const code = item.purpose === 'customer' ? (sourceId.startsWith('repair:') ? 'ODP' : 'OD') : (sourceId.startsWith('repair:') ? 'OSP' : 'OS');
  return { ...item, sourceId, available: ready - used, sourceReady: ready, sourceUsed: used, readyOn, code };
}
export function sources(s: Model, idx = buildStateIndex(s)) {
  const out = s.items.map(i => sourceInfo(s, i.id, idx));
  for (const q of s.qcs) {
    for (const k of ['underfired', 'touchup'] as const) {
      const sid = `repair:${q.id}:${k}`;
      if (q.counts[k] > 0 || idx.reservedSources.has(sid) || idx.plannedSources.has(sid)) {
        out.push(sourceInfo(s, sid, idx));
      }
    }
  }
  return out;
}
export function railState(s: Model, kilnId: number, rail: number) {
  const round = s.rounds.find(r => r.kilnId === kilnId && r.rail === rail && !r.unloadedAt);
  if (round) return { stage: round.withdrawnAt ? 'cooling' : 'firing', round };
  return { stage: s.reservations.some(r => r.kilnId === kilnId && r.rail === rail && r.status === 'reserved') ? 'preparing' : 'empty', round: undefined };
}
function checkRail(s: Model, kilnId: number, rail: number, requireActive = true): Kiln {
  const kiln = find(s.kilns, k => k.id === kilnId, 'เตา');
  if (requireActive && kiln.active === false) fail('เตานี้ปิดใช้งานอยู่ กรุณาเปิดใช้งานในแท็บตั้งค่าก่อน');
  if (rail !== 1 && rail !== 2) fail('เบอร์รางต้องเป็น 1 หรือ 2');
  return kiln;
}
function compatible(s: Model, sourceId: string, temperature: number) {
  const item = rootItem(s, sourceId);
  // Live factory workflow uses color-chart reference warnings instead of thermal range blocking (ADR 0012).
  if (!item.synthetic) return;
  const ranges = [item.clayRange, ...(item.color ? [item.colorRange] : []), item.shapeRange];
  if (ranges.some(r => !r)) fail('ข้อมูลช่วงอุณหภูมิสี ดิน หรือรูปแบบยังไม่ครบ');
  if (ranges.some(r => temperature < r![0] || temperature > r![1])) fail('อุณหภูมิไม่ผ่านสี ดิน หรือรูปแบบกระเบื้อง');
}
function deriveRoundColorSummary(items: Item[]): { temperature: number | null; atmosphere: 'O' | 'R' | 'mixed' | null } {
  const temps = new Set(items.map(i => i.colorTempMin).filter((t): t is number => typeof t === 'number' && t > 0));
  const atms = new Set(items.map(i => i.atmosphere).filter((a): a is 'O' | 'R' => a === 'O' || a === 'R'));
  return {
    temperature: temps.size === 1 ? [...temps][0] : null,
    atmosphere: atms.size === 0 ? null : atms.size === 1 ? [...atms][0] : 'mixed',
  };
}
function counts(value: unknown): Counts {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('กรุณาระบุผลคัด');
  return Object.fromEntries(outcomes.map(k => [k, count((value as any)[k] ?? 0, `ยอด ${k}`)])) as Counts;
}
function defects(value: unknown, waste: number): Qc['defects'] {
  if (!Array.isArray(value)) fail('รายการอาการเสียไม่ถูกต้อง');
  const entries = value.map(v => ({ name: text(v?.name, 'อาการเสีย', false, 120), pieces: count(v?.pieces, 'จำนวนเสีย', 1) }));
  if (new Set(entries.map(v => v.name)).size !== entries.length || total(entries.map(v => v.pieces)) !== waste) fail('ยอดอาการเสียหลักต้องรวมตรงกับยอดเสียและไม่ซ้ำชื่อ');
  return entries;
}
export function orderAllocated(s: Model, orderKey: string, idx?: StateIndex) {
  if (idx) return idx.orderAllocatedByKey.get(orderKey) ?? 0;
  return buildStateIndex(s).orderAllocatedByKey.get(orderKey) ?? 0;
}
function validate(s: Model) {
  const idx = buildStateIndex(s);
  for (const item of s.items) {
    count(item.ready); count(item.target); if (!Number.isFinite(item.rate) || item.rate < 0) fail('อัตราแผ่นต่อ ตร.ม. ไม่ถูกต้อง');
    for (const range of [item.clayRange, item.colorRange, item.shapeRange]) if (range && (range.length !== 2 || range.some(n => !Number.isInteger(n) || n <= 0) || range[0] > range[1])) fail('ช่วงอุณหภูมิไม่ถูกต้อง');
    if (item.accepted.some(g => !grades.includes(g))) fail('เกรดที่ออเดอร์ยอมรับไม่ถูกต้อง');
    if ((idx.orderAllocatedByKey.get(item.orderKey) ?? 0) > item.target) fail('ยอดพร้อมส่งเกินยอดออเดอร์');
  }
  if (s.stockGrades.some(g => !grades.includes(g))) fail('เกรดรับสต็อกไม่ถูกต้อง');
  for (const source of sources(s, idx)) if (source.available < 0) fail('ยอดของพร้อมเหลือไม่พอหรือถูกกันแล้ว');
  for (const round of s.rounds) for (const load of round.loads) {
    count(load.pieces, 'จำนวนเข้าเผา');
    const loadQcs = idx.qcsByLoad.get(load.id) ?? [];
    if (total(loadQcs.map(q => total(Object.values(q.counts)))) > load.pieces) fail('ยอดคัด QC เกินจำนวนเข้าเผา');
  }
  for (const q of s.qcs) {
    defects(q.defects, q.counts.waste);
    const item = rootItem(s, loadById(s, q.loadId, idx).sourceId, new Set(), idx);
    const allocatedForOrder = idx.orderAllocatedByKey.get(item.orderKey) ?? 0;
    for (const g of grades) {
      const allocations = idx.allocsByQcGrade.get(`${q.id}:${g}`) ?? [];
      if (total(allocations.map(a => a.pieces)) > q.counts[g]) fail('ยอดจัดสรร/รับสต็อกเกินผลคัดเกรด');
      for (const a of allocations) {
        if (a.pieces <= 0) continue;
        if (a.destination === 'order' && (item.purpose !== 'customer' || !item.accepted.includes(g))) fail('เกรดไม่ตรงกับที่ออเดอร์ยอมรับ');
        if (a.destination === 'stock' && !s.stockGrades.includes(g)) fail('ยังไม่กำหนดให้เกรดนี้รับสต็อกได้');
        if (a.destination === 'stock' && item.purpose === 'customer' && allocatedForOrder < item.target) fail('ต้องกันยอดให้ออเดอร์ครบก่อนรับส่วนเกินเข้าสต็อก');
      }
    }
    for (const kind of ['underfired', 'touchup'] as const) {
      const ready = idx.repairReadyByKey.get(`${q.id}:${kind}`) ?? 0;
      if (ready > q.counts[kind] || ready < 0) fail('จำนวนพร้อมซ่อมเกินยอดรอซ่อม');
    }
  }
}

export function transition(input: Model, c: Command, ctx?: TransitionContext): Model {
  const s = structuredClone(input);
  const unready = (kilnId: number, rail: number) => { s.railsReady = s.railsReady.filter(r => r.kilnId !== kilnId || r.rail !== rail); };
  switch (c.op) {
    case 'kiln-config': {
      const kiln = find(s.kilns, k => k.id === c.kilnId, 'เตา');
      if (c.capacitySqm !== undefined) {
        if (typeof c.capacitySqm !== 'number' || !Number.isFinite(c.capacitySqm) || c.capacitySqm <= 0 || c.capacitySqm > 1000) {
          fail('ขนาดความจุต่อรางต้องมากกว่า 0 และไม่เกิน 1,000 ตร.ม.');
        }
        kiln.capacitySqm = Math.round(c.capacitySqm * 1000) / 1000;
      }
      if (c.active !== undefined) {
        if (typeof c.active !== 'boolean') fail('สถานะเปิด/ปิดใช้งานเตาไม่ถูกต้อง');
        if (!c.active) {
          if (s.rounds.some(r => r.kilnId === kiln.id && !r.unloadedAt)) fail('ไม่สามารถปิดใช้งานเตาที่กำลังเผาอยู่ได้');
          if (s.reservations.some(r => r.kilnId === kiln.id && r.status === 'reserved')) fail('ไม่สามารถปิดใช้งานเตาที่มีของเตรียมค้างอยู่ได้ กรุณาย้ายหรือยกเลิกก่อน');
          const hasOpenPlan = s.plans.some(p => {
            if (p.cancelled || p.kilnId !== kiln.id) return false;
            const used = total(s.reservations.filter(r => r.planId === p.id && r.status !== 'cancelled').map(r => r.pieces));
            return p.pieces > used;
          });
          if (hasOpenPlan) fail('ไม่สามารถปิดใช้งานเตาที่ยังมีแผนค้างอยู่ได้ กรุณายกเลิกหรือย้ายแผนก่อน');
          delete kiln.paused;
        }
        kiln.active = c.active;
      }
      break;
    }
    case 'kiln-pause': {
      const kiln = find(s.kilns, k => k.id === c.kilnId, 'เตา');
      if (kiln.active === false) fail('ไม่สามารถหยุดเช็กเตาที่ปิดใช้งานอยู่ได้');
      kiln.paused = {
        since: ctx?.now ?? new Date().toISOString(),
        reason: text(c.reason, 'เหตุผลหยุดเตา', true, 250),
        by: ctx?.actor ?? '',
      };
      break;
    }
    case 'kiln-resume': {
      const kiln = find(s.kilns, k => k.id === c.kilnId, 'เตา');
      if (kiln.active === false) fail('เตานี้ปิดใช้งานอยู่');
      delete kiln.paused;
      break;
    }
    case 'plan': {
      const source = sourceInfo(s, text(c.sourceId, 'งานต้นทาง'));
      checkRail(s, c.kilnId, c.rail, true);
      const pieces = count(c.pieces, 'จำนวนแผน', 1), date = calendarDate(c.date, 'วันที่แผน');
      if (c.unit !== 'pieces' && c.unit !== 'sqm') fail('หน่วยแผนไม่ถูกต้อง');
      if (c.unit === 'sqm' && source.rate <= 0) fail('ยังไม่กำหนดอัตราแผ่นต่อ ตร.ม. กรุณาตั้งค่าหรือใช้หน่วยแผ่น');
      if (typeof c.input !== 'number' || !Number.isFinite(c.input) || c.input <= 0) fail('ค่าปริมาณแผนไม่ถูกต้อง');
      if (c.unit === 'pieces' && c.input !== pieces) fail('ยอดแผนกับจำนวนแผ่นต้องตรงกัน');
      if (c.unit === 'sqm' && Math.abs(c.input * source.rate - pieces) >= 1) fail('กรุณายืนยันจำนวนเต็มที่ใกล้กับพื้นที่ที่กรอก');
      const temperature = c.temperature !== undefined && c.temperature !== null && c.temperature !== ''
        ? count(c.temperature, 'อุณหภูมิ', 0)
        : Math.round(source.colorTempMin ?? 0);
      s.plans.push({ id: id(s), sourceId: c.sourceId, kilnId: c.kilnId, rail: c.rail, date, pieces, unit: c.unit, input: c.input, temperature });
      break;
    }
    case 'reserve': {
      const plan = find(s.plans, p => p.id === c.planId, 'แผน');
      if (plan.cancelled) fail('แผนนี้ยกเลิกแล้ว');
      checkRail(s, plan.kilnId, plan.rail, true);
      const pieces = count(c.pieces, 'จำนวนเตรียม', 1);
      if (railState(s, plan.kilnId, plan.rail).round) fail('รางนี้กำลังใช้งานอยู่ในเตา');
      const planned = total(s.reservations.filter(r => r.planId === plan.id && r.status !== 'cancelled').map(r => r.pieces));
      if (pieces + planned > plan.pieces) fail('ยอดเตรียมเกินแผน กรุณาปรับแผนก่อน');
      compatible(s, plan.sourceId, plan.temperature);
      s.reservations.push({ id: id(s), planId: plan.id, sourceId: plan.sourceId, kilnId: plan.kilnId, rail: plan.rail, pieces, status: 'reserved' });
      unready(plan.kilnId, plan.rail);
      break;
    }
    case 'plan-edit': {
      const p = find(s.plans, p => p.id === c.planId, 'แผน');
      if (p.cancelled) fail('แผนนี้ยกเลิกแล้ว');
      const pieces = count(c.pieces, 'จำนวนแผนที่แก้', 1);
      const activeReservations = s.reservations.filter(r => r.planId === p.id && r.status !== 'cancelled');
      if (total(activeReservations.map(r => r.pieces)) > pieces) fail('ยอดแผนที่แก้น้อยกว่าของที่เตรียมหรือเข้าเผาแล้ว');
      const nextKilnId = c.kilnId !== undefined ? Number(c.kilnId) : p.kilnId;
      const nextRail = c.rail !== undefined ? Number(c.rail) : p.rail;
      if (nextKilnId !== p.kilnId || nextRail !== p.rail) {
        if (activeReservations.length > 0) fail('แผนนี้มีรายการเตรียมหรือเข้าเผาแล้ว กรุณาใช้เมนูแบ่ง/ย้ายรางแทนการแก้เตาหรือรางในแผน');
        checkRail(s, nextKilnId, nextRail, true);
        p.kilnId = nextKilnId;
        p.rail = nextRail;
      }
      p.pieces = pieces; p.input = pieces; p.unit = 'pieces'; p.date = calendarDate(c.date, 'วันที่แผน');
      if (c.temperature !== undefined && c.temperature !== null && c.temperature !== '') {
        p.temperature = count(c.temperature, 'อุณหภูมิ', 0);
      }
      for (const r of activeReservations.filter(r => r.status === 'reserved')) unready(r.kilnId, r.rail);
      break;
    }
    case 'plan-cancel': {
      const p = find(s.plans, p => p.id === c.planId, 'แผน');
      const prepared = s.reservations.filter(r => r.planId === p.id && r.status !== 'cancelled');
      if (prepared.some(r => r.status === 'loaded')) fail('แผนนี้มีรายการเข้าเผาแล้ว ให้แก้ยอดที่รายการเข้าเผา');
      p.cancelled = true;
      for (const r of prepared) { r.status = 'cancelled'; unready(r.kilnId, r.rail); }
      break;
    }
    case 'move': {
      const r = find(s.reservations, r => r.id === c.reservationId, 'รายการเตรียม');
      const pieces = count(c.pieces, 'จำนวนย้าย', 1);
      checkRail(s, c.kilnId, c.rail, true);
      if (r.status !== 'reserved' || pieces > r.pieces || railState(s, c.kilnId, c.rail).round) fail('ย้ายได้เฉพาะของเตรียมที่ยังไม่เข้าเผาและรางปลายทางว่าง');
      compatible(s, r.sourceId, find(s.plans, p => p.id === r.planId, 'แผน').temperature);
      unready(r.kilnId, r.rail); unready(c.kilnId, c.rail);
      r.pieces -= pieces;
      if (!r.pieces) r.status = 'cancelled';
      s.reservations.push({ ...r, id: id(s), kilnId: c.kilnId, rail: c.rail, pieces, status: 'reserved' });
      break;
    }
    case 'cancel': {
      const r = find(s.reservations, r => r.id === c.reservationId, 'รายการเตรียม');
      if (r.status !== 'reserved') fail('ยกเลิกได้เฉพาะรายการที่ยังไม่เข้าเผา');
      unready(r.kilnId, r.rail);
      r.status = 'cancelled'; break;
    }
    case 'rail-ready': {
      checkRail(s, c.kilnId, c.rail, true);
      if (railState(s, c.kilnId, c.rail).round || !s.reservations.some(r => r.kilnId === c.kilnId && r.rail === c.rail && r.status === 'reserved')) fail('เบอร์นี้ยังไม่มีของเตรียมหรือยังใช้งานอยู่');
      unready(c.kilnId, c.rail); s.railsReady.push({ kilnId: c.kilnId, rail: c.rail }); break;
    }
    case 'start': {
      const kiln = checkRail(s, c.kilnId, c.rail, true);
      if (kiln.paused) fail('เตานี้อยู่ระหว่างหยุดเตา/เช็ก (สีเหลือง) กรุณากดกลับมาใช้งานก่อนเข้าเตา');
      const at = timestamp(c.at);
      if (s.rounds.some(r => r.kilnId === c.kilnId && !r.withdrawnAt)) fail('เตานี้มีรางอยู่ในเตาแล้ว');
      for (const previous of s.rounds.filter(r => r.kilnId === c.kilnId)) {
        if (previous.withdrawnAt) after(at, previous.withdrawnAt);
        if (previous.rail === c.rail && previous.unloadedAt) after(at, previous.unloadedAt);
      }
      if (railState(s, c.kilnId, c.rail).round) fail('รางนี้ยังใช้งานอยู่');
      // Optional direct-from-plan loading alongside existing reserved items
      if (c.planLoads !== undefined) {
        if (!Array.isArray(c.planLoads)) fail('รายการแผนที่จะเข้าเตาไม่ถูกต้อง');
        const seenPlans = new Set<number>();
        for (const entry of c.planLoads) {
          const planId = integer(entry?.planId, 'รหัสแผน', 1);
          if (seenPlans.has(planId)) fail('เลือกแผนซ้ำในรอบเดียวกัน');
          seenPlans.add(planId);
          const plan = find(s.plans, p => p.id === planId, 'แผน');
          if (plan.cancelled) fail('แผนนี้ยกเลิกแล้ว');
          if (plan.kilnId !== c.kilnId || plan.rail !== c.rail) fail('แผนที่เลือกไม่ได้อยู่บนเตาและรางนี้');
          const pieces = count(entry?.pieces, 'จำนวนเข้าเผาจากแผน', 1);
          const alreadyUsed = total(s.reservations.filter(r => r.planId === plan.id && r.status !== 'cancelled').map(r => r.pieces));
          if (pieces + alreadyUsed > plan.pieces) fail('จำนวนที่เลือกเข้าเผาเกินแผนคงเหลือ');
          s.reservations.push({ id: id(s), planId: plan.id, sourceId: plan.sourceId, kilnId: c.kilnId, rail: c.rail, pieces, status: 'reserved' });
        }
      }
      const prepared = s.reservations.filter(r => r.kilnId === c.kilnId && r.rail === c.rail && r.status === 'reserved');
      if (!prepared.length) fail('ยังไม่มีรายการงานหรือของเตรียมลงรางนี้');
      const isSyntheticOnly = prepared.every(r => rootItem(s, r.sourceId).synthetic);
      if (isSyntheticOnly && !s.railsReady.some(r => r.kilnId === c.kilnId && r.rail === c.rail)) {
        fail('กรุณายืนยันเบอร์พร้อมเข้าก่อน');
      }
      const loadedItems = prepared.map(r => rootItem(s, r.sourceId));
      const derived = deriveRoundColorSummary(loadedItems);
      const explicitTemp = c.temperature !== undefined && c.temperature !== null && c.temperature !== ''
        ? count(c.temperature, 'อุณหภูมิ', 0)
        : null;
      const roundTemp = explicitTemp && explicitTemp > 0 ? explicitTemp : derived.temperature;
      const round: Round = {
        id: id(s), kilnId: c.kilnId, rail: c.rail,
        temperature: roundTemp,
        atmosphere: derived.atmosphere,
        startedAt: at, logs: [], loads: [],
      };
      for (const r of prepared) {
        if (roundTemp !== null) compatible(s, r.sourceId, roundTemp);
        else compatible(s, r.sourceId, 0);
        if (sourceInfo(s, r.sourceId).readyOn > bangkokDay(at)) fail('วันเข้าเผาก่อนของพร้อม');
        if (r.sourceId.startsWith('repair:')) {
          const parent = qcById(s, Number(r.sourceId.split(':')[1])); after(at, parent.at);
        }
        const item = rootItem(s, r.sourceId);
        r.status = 'loaded';
        round.loads.push({
          id: id(s), reservationId: r.id, sourceId: r.sourceId, pieces: r.pieces,
          criteria: {
            clayRange: item.clayRange, colorRange: item.colorRange, shapeRange: item.shapeRange,
            colorTempMin: item.colorTempMin ?? null, colorTempMax: item.colorTempMax ?? null, atmosphere: item.atmosphere ?? null,
          },
        });
      }
      unready(c.kilnId, c.rail);
      s.rounds.push(round); break;
    }
    case 'unload-summary': {
      const round = find(s.rounds, r => r.id === c.roundId, 'รอบเผา');
      if (round.unloadedAt) fail('รอบเผานี้ยืนยันเอาออกแล้ว');
      const kiln = find(s.kilns, k => k.id === round.kilnId, 'เตา');
      if (kiln.paused) fail('เตานี้อยู่ระหว่างหยุดเตา/เช็ก (สีเหลือง) กรุณากดกลับมาใช้งานก่อนยืนยันเอาออก');
      const at = timestamp(c.at);
      after(at, round.startedAt);
      if (round.logs.some(l => Date.parse(l.at) > Date.parse(at))) fail('เวลาเอาออกต้องไม่ก่อนบันทึกอุณหภูมิที่มีอยู่');
      if (!OVERALL_VALUES.has(c.overall)) fail('กรุณาระบุผลรวมการเผาให้ถูกต้อง (ดี / พอใช้ / มีปัญหา)');
      const bisqueLoads = round.loads.filter(l => l.sourceId.startsWith('bisque:'));
      const hasNonBisqueLoads = round.loads.some(l => !l.sourceId.startsWith('bisque:'));
      const colorResult: UnloadColorResult = hasNonBisqueLoads
        ? (COLOR_RESULTS.has(c.colorResult) ? c.colorResult : fail('กรุณาระบุสภาพสีให้ถูกต้อง (ตรงชาร์ตสี / สีเพี้ยนเล็กน้อย / สีเพี้ยนมาก)'))
        : (COLOR_RESULTS.has(c.colorResult) ? c.colorResult : 'match');
      let bisqueResults: BisqueUnloadResult[] | undefined;
      if (bisqueLoads.length > 0) {
        const rawResults: unknown[] = Array.isArray(c.bisqueResults) ? c.bisqueResults : [];
        const byLoad = new Map<number, BisqueUnloadResult>();
        for (const raw of rawResults) {
          if (!raw || typeof raw !== 'object') fail('ข้อมูลผลเผาบรีสไม่ถูกต้อง');
          const r = raw as Record<string, unknown>;
          const loadId = integer(r.loadId, 'รายการเข้าเผาบรีส', 1);
          if (byLoad.has(loadId)) fail('รายการผลเผาบรีสซ้ำกัน');
          const goodPieces = count(r.goodPieces ?? 0, 'จำนวนแผ่นบรีสดี', 0);
          const wastePieces = count(r.wastePieces ?? 0, 'จำนวนแผ่นบรีสเสีย', 0);
          byLoad.set(loadId, { loadId, goodPieces, wastePieces });
        }
        bisqueResults = bisqueLoads.map(load => {
          const entry = byLoad.get(load.id) ?? { loadId: load.id, goodPieces: load.pieces, wastePieces: 0 };
          if (entry.goodPieces + entry.wastePieces !== load.pieces) {
            fail('ยอดบรีสดีรวมกับบรีสเสียต้องเท่ากับจำนวนที่เข้าเผา');
          }
          return entry;
        });
      }
      const note = text(c.note, 'หมายเหตุ', true, 250);
      const imageIds = ctx?.imageIds ?? [];
      if (imageIds.length > 3) fail('แนบรูปภาพหลังเผาได้สูงสุด 3 รูป');
      round.stoppedAt = at;
      round.withdrawnAt = at;
      round.unloadedAt = at;
      round.unloadSummary = {
        overall: c.overall,
        colorResult,
        note,
        imageIds,
        recordedAt: ctx?.now ?? at,
        recordedBy: ctx?.actor ?? '',
        ...(bisqueResults ? { bisqueResults } : {}),
      };
      break;
    }
    case 'stop': case 'withdraw': case 'unload': {
      const round = find(s.rounds, r => r.id === c.roundId, 'รอบเผา'), at = timestamp(c.at);
      if (c.op === 'stop') {
        if (round.stoppedAt) fail('บันทึกปิดไฟแล้ว'); after(at, round.startedAt);
        if (round.logs.some(l => Date.parse(l.at) > Date.parse(at))) fail('เวลาปิดไฟต้องไม่ก่อนบันทึกอุณหภูมิที่มีอยู่');
        round.stoppedAt = at;
      }
      if (c.op === 'withdraw') { if (!round.stoppedAt || round.withdrawnAt) fail('ต้องปิดไฟก่อนและยังไม่ได้นำออก'); after(at, round.stoppedAt); round.withdrawnAt = at; }
      if (c.op === 'unload') { if (!round.withdrawnAt || round.unloadedAt) fail('ต้องนำออกก่อนและยังไม่ได้ลงของเสร็จ'); after(at, round.withdrawnAt); round.unloadedAt = at; }
      break;
    }
    case 'log': {
      const round = find(s.rounds, r => r.id === c.roundId, 'รอบเผา'), at = timestamp(c.at);
      after(at, round.startedAt);
      if (round.stoppedAt && Date.parse(at) > Date.parse(round.stoppedAt)) fail('เวลาอ่านอุณหภูมิหลังปิดไฟ');
      if (round.logs.some(l => Date.parse(l.at) === Date.parse(at))) fail('เวลานี้มีบันทึกแล้ว ให้ใช้แก้ข้อมูล');
      const temperature = count(c.temperature, 'อุณหภูมิจริง');
      if (temperature > 2000) fail('อุณหภูมิจริงเกินช่วงเครื่องมือที่แบบจำลองรองรับ');
      round.logs.push({ id: id(s), at, temperature, cone: text(c.cone, 'เบอร์โคน', true, 40), note: text(c.note, 'หมายเหตุ', true) }); break;
    }
    case 'qc': {
      const load = loadById(s, c.loadId), round = find(s.rounds, r => r.loads.some(l => l.id === load.id), 'รอบเผา');
      if (!round.unloadedAt) fail('ต้องเอาของลงจากเบอร์ก่อนคัด QC');
      const at = timestamp(c.at); after(at, round.unloadedAt);
      const result = counts(c.counts);
      if (!total(Object.values(result))) fail('กรุณาระบุจำนวนที่คัด');
      s.qcs.push({ id: id(s), loadId: load.id, at, counts: result, defects: defects(c.defects ?? [], result.waste), note: text(c.note, 'หมายเหตุ', true) }); break;
    }
    case 'repair-ready': {
      const q = qcById(s, c.qcId);
      if (c.kind !== 'underfired' && c.kind !== 'touchup') fail('ประเภทซ่อมไม่ถูกต้อง');
      const pieces = count(c.pieces, 'จำนวนพร้อมกลับเตา', 1);
      const ready = s.repairReady.find(r => r.qcId === q.id && r.kind === c.kind);
      if (ready) ready.pieces += pieces; else s.repairReady.push({ qcId: q.id, kind: c.kind, pieces }); break;
    }
    case 'allocate': {
      const qc = qcById(s, c.qcId);
      if (!grades.includes(c.grade)) fail('เกรดไม่ถูกต้อง');
      if (c.destination !== 'order' && c.destination !== 'stock') fail('ปลายทางไม่ถูกต้อง');
      const at = timestamp(c.at ?? new Date().toISOString()); after(at, qc.at);
      s.allocations.push({ id: id(s), qcId: c.qcId, grade: c.grade, destination: c.destination, pieces: count(c.pieces, 'จำนวนจัดสรร', 1), at }); break;
    }
    case 'policy': {
      if (!Array.isArray(c.accepted) || !Array.isArray(c.stockGrades)) fail('รายการเกรดไม่ถูกต้อง');
      const item = find(s.items, i => i.id === c.sourceId, 'งาน');
      for (const i of s.items.filter(i => i.orderKey === item.orderKey)) i.accepted = c.accepted;
      s.stockGrades = c.stockGrades; break;
    }
    case 'settings': {
      const item = find(s.items, i => i.id === c.sourceId, 'งาน');
      for (const key of ['clayRange', 'colorRange', 'shapeRange'] as const) if (c[key] !== undefined) item[key] = c[key];
      if (c.rate !== undefined) {
        if (typeof c.rate !== 'number' || !Number.isFinite(c.rate) || c.rate <= 0) fail('อัตราแผ่นต่อ ตร.ม. ต้องมากกว่า 0');
        item.rate = c.rate;
      }
      if (c.ready !== undefined) {
        if (!item.synthetic) fail('ยอดต้นทางสำเนาจริงให้อ่านอย่างเดียว');
        item.ready = count(c.ready);
      }
      break;
    }
    case 'correct': {
      if (c.loadId !== undefined) {
        const load = loadById(s, c.loadId); load.pieces = count(c.pieces, 'ยอดเข้าเผาที่แก้');
        find(s.reservations, r => r.id === load.reservationId, 'รายการเตรียม').pieces = load.pieces;
      }
      if (c.logId !== undefined) {
        const log = find(s.rounds.flatMap(r => r.logs), l => l.id === c.logId, 'บันทึกไฟ'); log.temperature = count(c.temperature, 'อุณหภูมิที่แก้');
        if (log.temperature > 2000) fail('อุณหภูมิเกินช่วงแบบจำลอง');
      }
      for (const patch of c.qcs ?? []) { const q = qcById(s, patch.id); q.counts = counts(patch.counts); q.defects = defects(patch.defects ?? [], q.counts.waste); }
      for (const patch of c.allocations ?? []) find(s.allocations, a => a.id === patch.id, 'จัดสรร/สต็อก').pieces = count(patch.pieces, 'ยอดจัดสรรที่แก้');
      for (const patch of c.repairReady ?? []) find(s.repairReady, r => r.qcId === patch.qcId && r.kind === patch.kind, 'ยอดซ่อมพร้อม').pieces = count(patch.pieces, 'ยอดพร้อมที่แก้');
      break;
    }
    default: fail('ไม่รู้จักการทำงานนี้');
  }
  validate(s);
  return s;
}
export function summarize(s: Model) {
  const loads = s.rounds.flatMap(r => r.loads), qcTotal = total(s.qcs.map(q => total(Object.values(q.counts))));
  const qcEligibleLoads = loads.filter(l => !l.sourceId.startsWith('bisque:'));
  const repairTotal = total(s.qcs.map(q => q.counts.underfired + q.counts.touchup));
  const repairUsed = total(s.reservations.filter(r => r.sourceId.startsWith('repair:') && r.status === 'loaded').map(r => r.pieces));
  return { planned: total(s.plans.filter(p => !p.cancelled).map(p => p.pieces)), reserved: total(s.reservations.filter(r => r.status === 'reserved').map(r => r.pieces)),
    throughput: total(loads.map(l => l.pieces)), freshFired: total(loads.filter(l => !l.sourceId.startsWith('repair:')).map(l => l.pieces)),
    waitingQc: total(qcEligibleLoads.map(l => l.pieces)) - qcTotal, repairWaiting: repairTotal - repairUsed,
    waste: total(s.qcs.map(q => q.counts.waste)), orderReady: total(s.allocations.filter(a => a.destination === 'order').map(a => a.pieces)),
    stock: total(s.allocations.filter(a => a.destination === 'stock').map(a => a.pieces)) };
}
