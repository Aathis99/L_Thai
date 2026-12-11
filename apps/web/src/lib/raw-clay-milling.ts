import {
  createClayRequestId,
  displayClayWeight,
  nowClayTime,
  readClayTime,
  readKg,
  tonnesToKg,
} from './raw-clay.ts';

import type { SelectableEmployee, SlotRuleSummary } from './employee-selection';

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
  sourceIssueIds?: number[];
  sources?: MillingSourceSnapshot[];
  inputKg?: string;
  outputKg?: string;
  varianceKg?: string;
  varianceReason?: string;
  quantityKg?: string;
  countedKg?: string;
  reason?: string;
}

export interface MillingDocument {
  id: number;
  number: string;
  kind: MillingKind;
  status: 'draft' | 'confirmed' | 'cancelled';
  version: number;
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

export interface MillingRevision {
  version: number;
  document: MillingDocument;
  actor: string;
  at: string;
  reason: string;
  movements: MillingMovement[];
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

export interface MillingState {
  revision: number;
  stock: MillingStock[];
  summary: MillingStock[];
  pendingIssues: PendingRawIssue[];
  documents: MillingDocument[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  counts: { total: number; draft: number; confirmed: number; cancelled: number };
  clay_types: { id: number; code: string; name: string; active: boolean }[];
  clay_colors: { id: number; code: string; name: string; active: boolean }[];
  employees: { id: number; code?: string; name: string; department?: string; position_name?: string; active: boolean }[];
  selectableEmployees?: {
    batch: SelectableEmployee[];
    issue: SelectableEmployee[];
    adjustment: SelectableEmployee[];
  };
  slotRules?: {
    batch: SlotRuleSummary;
    issue: SlotRuleSummary;
    adjustment: SlotRuleSummary;
  };
}

export interface MillingCommand {
  action: 'save' | 'confirm' | 'correct' | 'cancel';
  payload: {
    id?: number;
    kind?: MillingKind;
    data?: MillingData;
    reason?: string;
  };
}

export interface MillingCorrectionPreview {
  revision: number;
  before: MillingStock[];
  after: MillingStock[];
  movements: MillingMovement[];
}

export type MillingRequestEnvelope = {
  requestId: string;
  body: { revision: number } & MillingCommand;
};

export const millingKindLabels: Record<MillingKind, string> = {
  batch: 'บันทึกผลโม่ดิน',
  issue: 'เบิกดินโม่ไปปั๊ม',
  adjustment: 'ปรับยอดดินโม่แล้ว',
};

const grams = (value: string) => {
  const negative = value.startsWith('-');
  const abs = negative ? value.slice(1) : value;
  const [whole, fraction = ''] = abs.split('.');
  const g = BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, '0'));
  return negative ? -g : g;
};

const formatBigKg = (value: bigint) => {
  const abs = value < 0n ? -value : value;
  return `${value < 0n ? '-' : ''}${abs / 1000n}.${String(abs % 1000n).padStart(3, '0')}`;
};

export const milledPileKey = (pile: MillingPile) =>
  `${pile.clayTypeId}:${pile.clayColorId ?? ''}`;

export function formatSignedClayWeight(value: string): string {
  if (!/^-?\d+(\.\d{1,3})?$/.test(value)) return value;
  const g = grams(value);
  if (g > 0n) return `+${displayClayWeight(value)}`;
  if (g < 0n) return `−${displayClayWeight(value.slice(1))}`;
  return displayClayWeight('0.000');
}

export function millingVariancePreview(
  inputKg: string,
  outputInput: string,
  unit: string,
): { outputKg: string | null; varianceKg: string | null; needsReason: boolean; error: string } {
  if (!outputInput.trim()) {
    return { outputKg: null, varianceKg: null, needsReason: false, error: '' };
  }
  try {
    const normalized = readKg(unit === 't' ? tonnesToKg(outputInput.trim()) : outputInput.trim());
    const outG = grams(normalized);
    const inG = grams(inputKg || '0.000');
    const diffG = outG - inG;
    return {
      outputKg: formatBigKg(outG),
      varianceKg: formatBigKg(diffG),
      needsReason: diffG !== 0n,
      error: '',
    };
  } catch (cause) {
    return {
      outputKg: null,
      varianceKg: null,
      needsReason: false,
      error: (cause as Error).message,
    };
  }
}

export function milledWeightPreview(
  stock: MillingStock[],
  pile: MillingPile,
  kind: 'issue' | 'adjustment',
  input: string,
  unit: string,
): { before: string; after: string | null; error: string } {
  const before = stock.find((s) => milledPileKey(s) === milledPileKey(pile))?.balanceKg ?? '0.000';
  if (!input.trim()) return { before, after: null, error: '' };
  try {
    const quantity = grams(
      readKg(unit === 't' ? tonnesToKg(input.trim()) : input.trim(), kind === 'adjustment'),
    );
    const remaining = kind === 'issue' ? grams(before) - quantity : quantity;
    return {
      before,
      after: formatBigKg(remaining),
      error: remaining < 0n ? 'น้ำหนักเบิกมากกว่ายอดคงเหลือกองดินโม่แล้ว' : '',
    };
  } catch (cause) {
    return { before, after: null, error: (cause as Error).message };
  }
}

export function readMillingForm(
  form: FormData,
  kind: MillingKind,
  confirmed: boolean,
  colored: boolean,
  options: {
    sourceIssueIds?: number[];
    expectedInputKg?: string;
    latestSourceIssuedAt?: string;
    original?: MillingData;
  } = {},
): MillingData {
  const txt = (name: string) => String(form.get(name) ?? '').trim();
  const weight = (name: string, allowZero = false) =>
    readKg(txt(`${name}_unit`) === 't' ? tonnesToKg(txt(name)) : txt(name), allowZero);
  const clock = (name: string, optional = false) =>
    readClayTime(txt(`${name}_date`), txt(`${name}_hour`), txt(`${name}_minute`), optional);

  const result: MillingData = {
    clayTypeId: Number(txt('clayTypeId')),
    clayColorId: colored ? Number(txt('clayColorId')) || null : null,
    employeeId: Number(txt('employeeId')),
    occurredAt:
      kind === 'adjustment'
        ? (options.original?.occurredAt ?? `${nowClayTime()}:00+07:00`)
        : (clock('occurredAt', !confirmed) ?? ''),
    notes: txt('notes'),
  };

  if (confirmed && (!Number.isInteger(result.employeeId) || result.employeeId <= 0)) {
    throw Error('กรุณาเลือกผู้ปฏิบัติงานจริง');
  }

  if (kind === 'batch') {
    const sourceIssueIds = options.sourceIssueIds ?? [];
    result.sourceIssueIds = sourceIssueIds;
    if (confirmed && sourceIssueIds.length < 1) {
      throw Error('กรุณาเลือกใบเบิกเข้าโม่ต้นทางอย่างน้อย 1 รายการ');
    }
    if (txt('outputKg')) {
      result.outputKg = weight('outputKg');
    } else if (confirmed) {
      throw Error('กรุณาระบุน้ำหนักที่ได้หลังโม่ (กก.)');
    }
    result.varianceReason = txt('varianceReason');
    if (confirmed && result.outputKg && options.expectedInputKg) {
      const diff = grams(result.outputKg) - grams(options.expectedInputKg);
      if (diff !== 0n && !result.varianceReason) {
        throw Error('น้ำหนักหลังโม่ต่างจากน้ำหนักเบิกเข้าโม่ กรุณาระบุเหตุผลส่วนต่างจากการโม่');
      }
    }
    if (confirmed && result.occurredAt && options.latestSourceIssuedAt) {
      if (Date.parse(result.occurredAt) < Date.parse(options.latestSourceIssuedAt)) {
        throw Error('วันเวลาโม่เสร็จต้องไม่ก่อนเวลาเบิกเข้าโม่ของใบเบิกต้นทาง');
      }
    }
  } else if (kind === 'issue') {
    if (
      confirmed &&
      (!Number.isInteger(result.clayTypeId) ||
        result.clayTypeId <= 0 ||
        (colored && !result.clayColorId))
    ) {
      throw Error('กรุณาเลือกประเภทดินและสีดินเมื่อใช้ดินสี');
    }
    if (txt('quantityKg')) {
      result.quantityKg = weight('quantityKg');
    } else if (confirmed) {
      throw Error('กรุณาระบุน้ำหนักเบิกดินโม่ไปปั๊ม (กก.)');
    }
  } else {
    if (
      confirmed &&
      (!Number.isInteger(result.clayTypeId) ||
        result.clayTypeId <= 0 ||
        (colored && !result.clayColorId))
    ) {
      throw Error('กรุณาเลือกประเภทดินและสีดินเมื่อใช้ดินสี');
    }
    result.reason = txt('adjustmentReason');
    if (txt('countedKg')) {
      result.countedKg = weight('countedKg', true);
    } else if (confirmed) {
      throw Error('กรุณาระบุยอดตรวจนับจริง (กก.)');
    }
    if (confirmed && !result.reason) {
      throw Error('กรุณาระบุเหตุผลปรับยอด');
    }
  }

  return result;
}

export function millingRequestEnvelope(
  pending: MillingRequestEnvelope | null,
  body: MillingRequestEnvelope['body'],
): MillingRequestEnvelope {
  return pending ?? { requestId: createClayRequestId(), body: structuredClone(body) };
}
