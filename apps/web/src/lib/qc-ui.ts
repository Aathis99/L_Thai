export const COMMON_QC_SYMPTOMS = [
  'ร้าวหลัง',
  'หัก',
  'งอ',
  'ฟอง',
  'รู',
  'มุมเข้า',
  'มุมออก',
  'เศษชุบ',
] as const;

export interface AllocationPlanInput {
  purpose: 'customer' | 'stock';
  orderTarget: number;
  orderAllocatedTotal: number;
  aPlusLeftInQc: number;
}

export interface AllocationPlan {
  orderMissing: number;
  maxForOrderNow: number;
  maxForStockNow: number;
  projectedSurplus: number;
  defaultDestination: 'order' | 'stock';
  defaultPieces: number;
}

export function computeAllocationPlan(input: AllocationPlanInput): AllocationPlan {
  const aPlusLeft = Math.max(0, input.aPlusLeftInQc);
  if (input.purpose === 'stock') {
    return {
      orderMissing: 0,
      maxForOrderNow: 0,
      maxForStockNow: aPlusLeft,
      projectedSurplus: aPlusLeft,
      defaultDestination: 'stock',
      defaultPieces: aPlusLeft,
    };
  }
  const orderMissing = Math.max(0, input.orderTarget - input.orderAllocatedTotal);
  const maxForOrderNow = Math.min(aPlusLeft, orderMissing);
  const projectedSurplus = Math.max(0, aPlusLeft - orderMissing);
  const maxForStockNow = orderMissing === 0 ? aPlusLeft : 0;
  const defaultDestination: 'order' | 'stock' = orderMissing > 0 ? 'order' : 'stock';
  const defaultPieces = defaultDestination === 'order' ? maxForOrderNow : maxForStockNow;
  return {
    orderMissing,
    maxForOrderNow,
    maxForStockNow,
    projectedSurplus,
    defaultDestination,
    defaultPieces,
  };
}

export interface QcKpiSummary {
  candidatesCount: number;
  openDocsCount: number;
  aPlusPendingAlloc: number;
  repairPendingPrepare: number;
}

export function computeQcKpi(input: {
  qcCandidatesCount: number;
  qcReports?: Record<number, { pending: number; draftPieces: number; officialCurrent: boolean }>;
  qcs: { id: number; counts: { 'A+': number; underfired: number; touchup: number } }[];
  allocations: { qcId: number; grade: string; pieces: number }[];
  repairReady: { qcId: number; kind: 'underfired' | 'touchup'; pieces: number }[];
}): QcKpiSummary {
  const reports = Object.values(input.qcReports ?? {});
  const openDocsCount = reports.filter((r) => r.pending > 0 || r.draftPieces > 0 || !r.officialCurrent).length;

  const allocByQc = new Map<number, number>();
  for (const a of input.allocations) {
    if (a.grade === 'A+') allocByQc.set(a.qcId, (allocByQc.get(a.qcId) ?? 0) + a.pieces);
  }
  const readyByKey = new Map<string, number>();
  for (const r of input.repairReady) {
    readyByKey.set(`${r.qcId}:${r.kind}`, (readyByKey.get(`${r.qcId}:${r.kind}`) ?? 0) + r.pieces);
  }

  let aPlusPendingAlloc = 0;
  let repairPendingPrepare = 0;
  for (const q of input.qcs) {
    aPlusPendingAlloc += Math.max(0, q.counts['A+'] - (allocByQc.get(q.id) ?? 0));
    repairPendingPrepare += Math.max(0, q.counts.underfired - (readyByKey.get(`${q.id}:underfired`) ?? 0));
    repairPendingPrepare += Math.max(0, q.counts.touchup - (readyByKey.get(`${q.id}:touchup`) ?? 0));
  }

  return {
    candidatesCount: input.qcCandidatesCount,
    openDocsCount,
    aPlusPendingAlloc,
    repairPendingPrepare,
  };
}

export function filterQcSymptoms(allSymptoms: readonly string[], query: string, showAll: boolean): string[] {
  const trimmed = query.trim().toLowerCase();
  if (trimmed) {
    return allSymptoms.filter((name) => name.toLowerCase().includes(trimmed));
  }
  if (showAll) {
    return [...allSymptoms];
  }
  const commonSet = new Set<string>(COMMON_QC_SYMPTOMS);
  const ordered: string[] = [];
  for (const name of COMMON_QC_SYMPTOMS) {
    if (allSymptoms.includes(name)) ordered.push(name);
  }
  if (ordered.length > 0) return ordered;
  return allSymptoms.filter((name) => commonSet.has(name) || ordered.length < 8).slice(0, 8);
}

export function symptomDisplayLabel(name: string): string {
  return name === 'ไม่สุก' ? 'ไม่สุก (คัดเป็นเสีย)' : name;
}
