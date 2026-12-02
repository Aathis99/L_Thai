import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  COMMON_QC_SYMPTOMS,
  computeAllocationPlan,
  computeQcKpi,
  filterQcSymptoms,
} from '../src/lib/qc-ui.ts';

test('computeAllocationPlan solves 500+10% (540 A+) without ever exceeding customer order target', () => {
  // Before order allocation: 540 A+ available, customer ordered 500 -> default order = 500, surplus after order = 40
  const beforeOrder = computeAllocationPlan({
    purpose: 'customer',
    orderTarget: 500,
    orderAllocatedTotal: 0,
    aPlusLeftInQc: 540,
  });
  assert.equal(beforeOrder.orderMissing, 500);
  assert.equal(beforeOrder.maxForOrderNow, 500);
  assert.equal(beforeOrder.maxForStockNow, 0);
  assert.equal(beforeOrder.projectedSurplus, 40);
  assert.equal(beforeOrder.defaultDestination, 'order');
  assert.equal(beforeOrder.defaultPieces, 500);

  // After allocating 500 to order: 40 A+ left -> default stock = 40
  const afterOrder = computeAllocationPlan({
    purpose: 'customer',
    orderTarget: 500,
    orderAllocatedTotal: 500,
    aPlusLeftInQc: 40,
  });
  assert.equal(afterOrder.orderMissing, 0);
  assert.equal(afterOrder.maxForOrderNow, 0);
  assert.equal(afterOrder.maxForStockNow, 40);
  assert.equal(afterOrder.projectedSurplus, 40);
  assert.equal(afterOrder.defaultDestination, 'stock');
  assert.equal(afterOrder.defaultPieces, 40);

  // Partial A+ less than order missing: 300 A+ left, order needs 500 -> default order = 300, surplus = 0
  const partial = computeAllocationPlan({
    purpose: 'customer',
    orderTarget: 500,
    orderAllocatedTotal: 0,
    aPlusLeftInQc: 300,
  });
  assert.equal(partial.maxForOrderNow, 300);
  assert.equal(partial.projectedSurplus, 0);
  assert.equal(partial.defaultPieces, 300);

  // Stock order (OS/OSP): goes straight to stock
  const stockOrder = computeAllocationPlan({
    purpose: 'stock',
    orderTarget: 200,
    orderAllocatedTotal: 0,
    aPlusLeftInQc: 180,
  });
  assert.equal(stockOrder.defaultDestination, 'stock');
  assert.equal(stockOrder.maxForStockNow, 180);
  assert.equal(stockOrder.defaultPieces, 180);
});

test('computeQcKpi summarizes candidates, open documents, unallocated A+, and pending repairs', () => {
  const kpi = computeQcKpi({
    qcCandidatesCount: 2,
    qcReports: {
      1: { pending: 50, draftPieces: 0, officialCurrent: false },
      2: { pending: 0, draftPieces: 0, officialCurrent: true },
    },
    qcs: [
      { id: 10, counts: { 'A+': 540, underfired: 3, touchup: 2 } },
    ],
    allocations: [
      { qcId: 10, grade: 'A+', pieces: 500 },
    ],
    repairReady: [
      { qcId: 10, kind: 'underfired', pieces: 1 },
    ],
  });
  assert.equal(kpi.candidatesCount, 2);
  assert.equal(kpi.openDocsCount, 1);
  assert.equal(kpi.aPlusPendingAlloc, 40);
  assert.equal(kpi.repairPendingPrepare, 4);
});

test('filterQcSymptoms shows 8 common defects by default, all 23 when expanded, and filters by search text', () => {
  const all = [
    'เศษ', 'มุมเข้า', 'มุมออก', 'ฉีกข้าง', 'อลูมิน่า', 'งอ', 'เปิด', 'แอ่น', 'หัก', 'ฉีก',
    'แร่', 'เศษไม้', 'รู', 'กระจก', 'ดิน', 'เหล็ก', 'ร้าวหลัง', 'ฟอง', 'เศษชุบ', 'หยด', 'ซิลิกอน', 'หด', 'ไม่สุก',
  ];
  assert.equal(COMMON_QC_SYMPTOMS.length, 8);
  assert.equal(filterQcSymptoms(all, '', false).length, 8);
  assert.equal(filterQcSymptoms(all, '', true).length, 23);
  assert.deepEqual(filterQcSymptoms(all, 'มุม', false), ['มุมเข้า', 'มุมออก']);
  assert.deepEqual(filterQcSymptoms(all, 'ร้าว', false), ['ร้าวหลัง']);
});

test('FinishedStock no longer calls retired /finishing/qc (410) or references removed tab รอบเผาและไฟ', () => {
  const filePath = join(import.meta.dirname, '..', 'src', 'components', 'stock', 'finished.tsx');
  const source = readFileSync(filePath, 'utf8');
  assert.doesNotMatch(source, /list<[^>]+>\(["']qc["']\)|\/finishing\/qc/, 'Must not fetch retired 410 /finishing/qc');
  assert.doesNotMatch(source, /รอบเผาและไฟ/, 'Must reference ตรวจสอบคุณภาพ(QC) instead of removed tab รอบเผาและไฟ');
});
