import { fail, text } from '../auth.js';
import { compareLedgerPosition, formatKg, kg, type Document as RawClayDocument } from './model.js';

export type MillingKind = 'batch' | 'issue' | 'adjustment';

export interface MillingSourceSnapshot {
  issueId: number;
  issueNumber: string;
  supplierId: number | null;
  supplierName: string;
  employeeId: number;
  employeeName: string;
  issuedAt: string;
  issuedKg: string;
}

export interface MillingData {
  clayTypeId: number;
  clayColorId: number | null;
  clayTypeName?: string;
  clayColorName?: string | null;
  occurredAt: string;
  employeeId: number;
  employeeName?: string;
  notes?: string;
  // batch fields
  sourceIssueIds?: number[];
  sources?: MillingSourceSnapshot[];
  inputKg?: string;
  outputKg?: string;
  varianceKg?: string;
  varianceReason?: string;
  // issue fields (milled clay -> pressing)
  quantityKg?: string;
  // adjustment fields (Q21 physical count)
  countedKg?: string;
  reason?: string;
}

export interface MillingDocument {
  id: number;
  number: string;
  kind: MillingKind;
  status: 'draft' | 'confirmed' | 'cancelled';
  version: number;
  sequence: number | null;
  data: MillingData;
  createdAt: string;
  updatedAt: string;
  actor: string;
  createdBy?: string;
  confirmedBy?: string;
}

export interface MillingPile {
  clayTypeId: number;
  clayColorId: number | null;
}

export interface MillingStock extends MillingPile {
  openingKg: string;
  milledKg: string;
  issuedKg: string;
  adjustmentKg: string;
  varianceNetKg: string;
  balanceKg: string;
}

export interface MillingMovement extends MillingPile {
  documentId: number;
  beforeKg: string;
  deltaKg: string;
  afterKg: string;
}

export interface PendingRawIssue {
  issueId: number;
  issueNumber: string;
  occurredAt: string;
  clayTypeId: number;
  clayColorId: number | null;
  clayTypeName: string;
  clayColorName: string | null;
  supplierId: number | null;
  supplierName: string;
  employeeId: number;
  employeeName: string;
  quantityKg: string;
  notes: string;
}

const present = (v: unknown) => v !== undefined && v !== null && v !== '';

function validCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validBangkokIso(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?\+07:00$/.test(value)) return false;
  if (!validCalendarDate(value.slice(0, 10))) return false;
  const hh = Number(value.slice(11, 13));
  const mm = Number(value.slice(14, 16));
  const ss = Number(value.slice(17, 19) || 0);
  return hh <= 23 && mm <= 59 && ss <= 59 && Number.isFinite(Date.parse(value));
}

export function signedKg(value: unknown): number {
  if (typeof value !== 'string' || !/^-?\d{1,10}(\.\d{1,3})?$/.test(value)) {
    fail('น้ำหนักส่วนต่างไม่ถูกต้อง');
  }
  const negative = value.startsWith('-');
  const abs = negative ? value.slice(1) : value;
  const grams = kg(abs);
  return negative ? -grams : grams;
}

export const milledPileKey = (p: MillingPile) => `${p.clayTypeId}:${p.clayColorId ?? 'null'}`;

export function validateMillingData(
  kind: MillingKind,
  input: Record<string, any>,
  confirmed: boolean,
): MillingData {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    fail('ข้อมูลเอกสารงานโม่ไม่ถูกต้อง');
  }
  const allowed = [
    'clayTypeId',
    'clayColorId',
    'occurredAt',
    'employeeId',
    'notes',
    'sourceIssueIds',
    'outputKg',
    'varianceReason',
    'quantityKg',
    'countedKg',
    'reason',
  ];
  const d: Record<string, any> = Object.fromEntries(
    Object.entries(input).filter(([key]) => allowed.includes(key)),
  );

  for (const field of ['outputKg', 'quantityKg', 'countedKg']) {
    if (present(d[field])) {
      const n = kg(String(d[field]));
      if (field !== 'countedKg' && n <= 0) fail('น้ำหนักต้องมากกว่าศูนย์');
      d[field] = formatKg(n);
    }
  }
  for (const field of ['notes', 'varianceReason', 'reason']) {
    if (present(d[field])) {
      d[field] = text(d[field], field, true, 2000);
    } else if (d[field] !== undefined) {
      d[field] = '';
    }
  }
  if (present(d.occurredAt) && !validBangkokIso(d.occurredAt)) {
    fail('วันเวลาต้องเป็นเวลาไทย 24 ชม. (+07:00)');
  }

  if (kind === 'batch') {
    if (d.sourceIssueIds !== undefined) {
      if (!Array.isArray(d.sourceIssueIds)) fail('รายการใบเบิกเข้าโม่ต้นทางไม่ถูกต้อง');
      const deduped: number[] = [];
      const seen = new Set<number>();
      for (const rawId of d.sourceIssueIds) {
        const id = Number(rawId);
        if (!Number.isInteger(id) || id <= 0) fail('รหัสใบเบิกเข้าโม่ต้นทางไม่ถูกต้อง');
        if (!seen.has(id)) {
          seen.add(id);
          deduped.push(id);
        }
      }
      d.sourceIssueIds = deduped;
    }
  }

  if (confirmed) {
    if (!Number.isInteger(d.employeeId) || d.employeeId <= 0) {
      fail('กรุณาเลือกผู้ปฏิบัติงานจริง');
    }
    if (!present(d.occurredAt)) {
      fail('กรุณาระบุวันเวลาหน้างาน (24 ชม.)');
    }
    if (kind === 'batch') {
      if (!Array.isArray(d.sourceIssueIds) || d.sourceIssueIds.length < 1) {
        fail('กรุณาเลือกใบเบิกเข้าโม่ต้นทางอย่างน้อย 1 รายการ');
      }
      if (!present(d.outputKg)) fail('กรุณาระบุน้ำหนักที่ได้หลังโม่ (กก.)');
    } else if (kind === 'issue') {
      if (!Number.isInteger(d.clayTypeId) || d.clayTypeId <= 0) fail('กรุณาเลือกประเภทดิน');
      if (!present(d.quantityKg)) fail('กรุณาระบุน้ำหนักเบิกดินโม่ไปปั๊ม (กก.)');
    } else {
      if (!Number.isInteger(d.clayTypeId) || d.clayTypeId <= 0) fail('กรุณาเลือกประเภทดิน');
      if (!present(d.countedKg)) fail('กรุณาระบุยอดตรวจนับจริง (กก.)');
      if (!present(d.reason)) fail('กรุณาระบุเหตุผลปรับยอด');
    }
  }

  d.clayColorId = d.clayColorId ? Number(d.clayColorId) : null;
  if (d.clayTypeId !== undefined && d.clayTypeId !== null && d.clayTypeId !== '') {
    d.clayTypeId = Number(d.clayTypeId);
  }
  if (d.employeeId !== undefined && d.employeeId !== null && d.employeeId !== '') {
    d.employeeId = Number(d.employeeId);
  }
  return d as MillingData;
}

interface Totals extends MillingPile {
  opening: number;
  milled: number;
  issued: number;
  adjustment: number;
  varianceNet: number;
  balance: number;
}

export function calculateMilledLedger(
  docs: MillingDocument[],
  from?: string,
  to?: string,
): { stock: MillingStock[]; movements: MillingMovement[] } {
  const confirmed = docs
    .filter((d) => d.status === 'confirmed')
    .sort((a, b) =>
      compareLedgerPosition(
        a.data.occurredAt || '',
        a.sequence ?? a.id,
        b.data.occurredAt || '',
        b.sequence ?? b.id,
      ),
    );

  const groups = new Map<string, Totals>();
  const movements: MillingMovement[] = [];

  const getPile = (identity: MillingPile): Totals => {
    const key = milledPileKey(identity);
    let result = groups.get(key);
    if (!result) {
      result = {
        ...identity,
        opening: 0,
        milled: 0,
        issued: 0,
        adjustment: 0,
        varianceNet: 0,
        balance: 0,
      };
      groups.set(key, result);
    }
    return result;
  };

  const bangkokDay = (at: string) => {
    if (at && at.length >= 16 && at.endsWith('+07:00')) return at.slice(0, 10);
    const ms = Date.parse(at || '1970-01-01');
    return new Date((Number.isFinite(ms) ? ms : 0) + 25_200_000).toISOString().slice(0, 10);
  };

  for (const d of confirmed) {
    const day = bangkokDay(d.data.occurredAt || '1970-01-01');
    if (to && day > to) break;
    const identity: MillingPile = {
      clayTypeId: Number(d.data.clayTypeId),
      clayColorId: d.data.clayColorId ?? null,
    };
    const s = getPile(identity);
    const before = s.balance;
    const amount = kg(
      d.kind === 'batch'
        ? d.data.outputKg
        : d.kind === 'issue'
          ? d.data.quantityKg
          : d.data.countedKg,
    );
    const delta = d.kind === 'batch' ? amount : d.kind === 'issue' ? -amount : amount - before;
    s.balance += delta;
    if (s.balance < 0) {
      fail(`ยอดดินโม่แล้วติดลบที่เอกสาร ${d.number} กรุณาตรวจรายการก่อนหน้า`, 409);
    }

    if (from && day < from) {
      s.opening = s.balance;
    } else if (d.kind === 'batch') {
      s.milled += amount;
      const inputG = d.data.inputKg ? kg(d.data.inputKg) : amount;
      s.varianceNet += amount - inputG;
    } else if (d.kind === 'issue') {
      s.issued += amount;
    } else {
      s.adjustment += delta;
    }

    if (
      ![s.balance, s.milled, s.issued, s.adjustment, s.varianceNet, s.opening].every(
        Number.isSafeInteger,
      )
    ) {
      fail('ยอดรวมเกินความละเอียดที่รองรับ');
    }

    movements.push({
      ...identity,
      documentId: d.id,
      beforeKg: formatKg(before),
      deltaKg: formatKg(delta),
      afterKg: formatKg(s.balance),
    });
  }

  const stock: MillingStock[] = [...groups.values()].map((s) => ({
    clayTypeId: s.clayTypeId,
    clayColorId: s.clayColorId,
    openingKg: formatKg(s.opening),
    milledKg: formatKg(s.milled),
    issuedKg: formatKg(s.issued),
    adjustmentKg: formatKg(s.adjustment),
    varianceNetKg: formatKg(s.varianceNet),
    balanceKg: formatKg(s.balance),
  }));

  return { stock, movements };
}

export function computePendingRawIssues(
  rawDocs: RawClayDocument[],
  millingDocs: MillingDocument[],
  lookups: {
    suppliers: Map<number, string>;
    clayTypes: Map<number, string>;
    clayColors: Map<number, string>;
    employees: Map<number, string>;
  },
): PendingRawIssue[] {
  const claimedIds = new Set<number>();
  for (const doc of millingDocs) {
    if (doc.kind !== 'batch' || doc.status === 'cancelled') continue;
    for (const srcId of doc.data.sourceIssueIds ?? []) {
      claimedIds.add(Number(srcId));
    }
  }

  const pending: PendingRawIssue[] = [];
  for (const doc of rawDocs) {
    if (doc.kind !== 'issue' || doc.status !== 'confirmed') continue;
    if (claimedIds.has(doc.id)) continue;
    const clayTypeId = Number(doc.data.clayTypeId);
    const clayColorId = doc.data.clayColorId ? Number(doc.data.clayColorId) : null;
    const supplierId = doc.data.supplierId ? Number(doc.data.supplierId) : null;
    const employeeId = Number(doc.data.employeeId);
    pending.push({
      issueId: doc.id,
      issueNumber: doc.number,
      occurredAt: String(doc.data.occurredAt || ''),
      clayTypeId,
      clayColorId,
      clayTypeName: String(doc.data.clayTypeName || lookups.clayTypes.get(clayTypeId) || `#${clayTypeId}`),
      clayColorName: clayColorId
        ? String(doc.data.clayColorName || lookups.clayColors.get(clayColorId) || `#${clayColorId}`)
        : null,
      supplierId,
      supplierName: String(
        doc.data.supplier || (supplierId ? lookups.suppliers.get(supplierId) : '') || 'ไม่ระบุผู้ขาย',
      ),
      employeeId,
      employeeName: String(doc.data.employeeName || lookups.employees.get(employeeId) || `#${employeeId}`),
      quantityKg: String(doc.data.quantityKg || '0.000'),
      notes: String(doc.data.notes || ''),
    });
  }

  return pending.sort(
    (a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt) || b.issueId - a.issueId,
  );
}
