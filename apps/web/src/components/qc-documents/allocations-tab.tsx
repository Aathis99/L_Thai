"use client";

import { useEffect, useState } from 'react';
import type { Allocation, Item, Load, Qc } from '../../../../api/src/kiln-prototype/model';
import { useDebouncedValue } from '../../lib/pagination';
import { computeAllocationPlan } from '../../lib/qc-ui';
import type { Api } from '../../lib/types';
import { InlineAlert } from '../alert/inline-alert';
import { Field } from '../fields';
import { FireTimeInput, NumberInput } from '../kiln-prototype/forms';
import {
  type Command,
  type Data,
  type Source,
  dateTime,
  fieldNumber as n,
  fieldText as t,
  fireAtField,
  grades,
  nowLocal,
  outcomeNames,
  qty,
} from '../kiln-prototype/types';
import { Card, Choice, Facts, Modal, Section } from '../pressing/shared';
import { PaginationBar } from '../ui/pagination';
import { usePersistedPageSize, usePersistedScopeState } from '../../lib/workspace-state';

const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);

interface PagedAllocationRow {
  qc: Qc;
  load: Load;
  item: Item;
  roundId: number | null;
  kiln: string;
  rail: number | null;
  allocations: Allocation[];
  allocated: number;
  remaining: number;
  orderAllocated: number;
}

export function QcAllocationsTab({
  api,
  data,
  reloadNonce = 0,
  busy,
  canAllocate,
  canStock,
  canCorrect,
  onMutate,
}: {
  api: Api;
  data: Data;
  reloadNonce?: number;
  busy: boolean;
  canAllocate: boolean;
  canStock: boolean;
  canCorrect: boolean;
  onMutate: (command: Command) => Promise<Data | undefined>;
}) {
  const { state: allocState, setState: setAllocState } = usePersistedScopeState<{
    query: string;
    onlyPending: boolean;
    page: number;
  }>('qc.allocations', {
    query: '',
    onlyPending: true,
    page: 1,
  });
  const { query, onlyPending, page } = allocState;
  const setQuery = (next: string) => setAllocState((prev) => ({ ...prev, query: next, page: 1 }));
  const setOnlyPending = (next: boolean) => setAllocState((prev) => ({ ...prev, onlyPending: next, page: 1 }));
  const setPage = (next: number) => setAllocState((prev) => ({ ...prev, page: next }));
  const debouncedQuery = useDebouncedValue(query, 250);
  const [pageSize, setPageSizeRaw] = usePersistedPageSize('qc.allocations', 20, [20, 50, 100]);
  const setPageSize = (next: number) => {
    setPageSizeRaw(next);
    setAllocState((prev) => ({ ...prev, page: 1 }));
  };
  const [rows, setRows] = useState<PagedAllocationRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [allocateTarget, setAllocateTarget] = useState<PagedAllocationRow | null>(null);
  const [correctTarget, setCorrectTarget] = useState<{ allocation: Allocation; qc: Qc } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      onlyPending: String(onlyPending),
    });
    if (debouncedQuery.trim()) params.set('q', debouncedQuery.trim());
    api<{ items: PagedAllocationRow[]; total: number }>(`/kiln/qc-allocations?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        setRows(res.items);
        setTotal(res.total);
      })
      .catch(() => {})
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [api, page, pageSize, onlyPending, debouncedQuery, reloadNonce]);

  const toSource = (row: PagedAllocationRow): Source => ({
    ...row.item,
    sourceId: row.load.sourceId,
    available: 0,
    sourceReady: row.item.ready,
    sourceUsed: 0,
    code: row.item.purpose === 'customer' ? (row.load.sourceId.startsWith('repair:') ? 'ODP' : 'OD') : (row.load.sourceId.startsWith('repair:') ? 'OSP' : 'OS'),
  });

  const nowBangkokIso = () => `${nowLocal()}:00+07:00`;

  return (
    <div className="kiln-modal-stack">
      <InlineAlert
        tone="info"
        title="หลักการจัดสรรเกรด A+ ให้ออเดอร์และสต็อกสินค้าสำเร็จ"
        detail="สำหรับงานออเดอร์ลูกค้า (OD) ระบบจะให้กันยอดครบตามยอดสั่งลูกค้าก่อน ส่วนเกินที่เหลือจึงกดรับเข้าสต็อกสินค้าสำเร็จได้ (เช่น สั่ง 500 ได้ A+ 540 → กันให้ออเดอร์ 500 แล้วรับส่วนเกินลงสต็อก 40)"
      />

      <div className="kiln-planner-toolbar">
        <Field
          label="ค้นหาผลคัด / ออเดอร์ / สี"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="พิมพ์เลขผลคัด ออเดอร์ หรือสี…"
        />
        <label className="check-line">
          <input type="checkbox" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} />
          <span>แสดงเฉพาะรายการที่ยังมี A+ รอจัดสรร</span>
        </label>
      </div>

      <Section title={`จัดสรรยอดเกรด A+ ให้ออเดอร์ / รับเข้าสต็อก (${qty(total)} รายการ)`}>
        {rows.length > 0 ? (
          <>
          <div className="pressing-cards">
            {rows.map((row) => {
              const q = row.qc;
              const s = toSource(row);
              const qAllocations = row.allocations;
              const aPlusLeft = row.remaining;
              const orderAllocatedTotal = row.orderAllocated;
              const plan = computeAllocationPlan({
                purpose: s.purpose,
                orderTarget: s.target,
                orderAllocatedTotal,
                aPlusLeftInQc: aPlusLeft,
              });
              const hasAnyRemaining =
                aPlusLeft > 0 ||
                grades.some((g) => g !== 'A+' && q.counts[g] - sum(qAllocations.filter((a) => a.grade === g).map((a) => a.pieces)) > 0);

              return (
                <Card
                  key={q.id}
                  title={`ผลคัด #${q.id} · ${s.reference}`}
                  meta={
                    <span className={`kiln-pill ${aPlusLeft > 0 ? 'kiln-pill-yellow' : 'kiln-pill-green'}`}>
                      {aPlusLeft > 0 ? `รอจัดสรร ${qty(aPlusLeft)} แผ่น` : 'จัดสรรครบแล้ว'}
                    </span>
                  }
                  actions={
                    hasAnyRemaining && (canAllocate || canStock) ? (
                      <>
                        {plan.maxForOrderNow > 0 && canAllocate ? (
                          <button
                            type="button"
                            className="button primary kiln-sm-btn"
                            disabled={busy}
                            onClick={() =>
                              void onMutate({
                                op: 'allocate',
                                qcId: q.id,
                                grade: 'A+',
                                destination: 'order',
                                pieces: plan.maxForOrderNow,
                                at: nowBangkokIso(),
                              })
                            }
                          >
                            กันให้ออเดอร์ ({qty(plan.maxForOrderNow)} แผ่น)
                          </button>
                        ) : null}
                        {plan.maxForStockNow > 0 && canStock ? (
                          <button
                            type="button"
                            className="button primary kiln-sm-btn"
                            disabled={busy}
                            onClick={() =>
                              void onMutate({
                                op: 'allocate',
                                qcId: q.id,
                                grade: 'A+',
                                destination: 'stock',
                                pieces: plan.maxForStockNow,
                                at: nowBangkokIso(),
                              })
                            }
                          >
                            รับส่วนเกินเข้าสต็อก ({qty(plan.maxForStockNow)} แผ่น)
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="button secondary kiln-sm-btn"
                          disabled={busy}
                          onClick={() => setAllocateTarget(row)}
                        >
                          กำหนดจำนวนเอง…
                        </button>
                      </>
                    ) : null
                  }
                >
                  <p className="helper">
                    {`${s.code} · ${s.name} · ${s.color || 'ไม่เคลือบ (เผาตรง)'}`} · คัดเมื่อ {dateTime(q.at)}
                  </p>
                  <Facts
                    values={
                      s.purpose === 'customer'
                        ? {
                            'ลูกค้าสั่ง (เป้าออเดอร์)': `${qty(s.target)} แผ่น`,
                            'กันให้ออเดอร์แล้ว': `${qty(orderAllocatedTotal)} แผ่น`,
                            'ขาดให้ออเดอร์อีก': `${qty(plan.orderMissing)} แผ่น`,
                            'A+ รอจัดสรร (ใบนี้)': `${qty(aPlusLeft)} แผ่น`,
                            'ส่วนเกินลงสต็อกได้': `${qty(plan.projectedSurplus)} แผ่น`,
                          }
                        : {
                            ประเภทงาน: 'ผลิตเก็บสต็อก (OS)',
                            'A+ ทั้งหมด': `${qty(q.counts['A+'])} แผ่น`,
                            'A+ รอรับเข้าสต็อก': `${qty(aPlusLeft)} แผ่น`,
                            เสีย: `${qty(q.counts.waste)} แผ่น`,
                          }
                    }
                  />
                  {s.purpose === 'customer' && plan.orderMissing > 0 && plan.projectedSurplus > 0 ? (
                    <p className="helper">
                      ขั้นตอนแนะนำ: กด <strong>“กันให้ออเดอร์ ({qty(plan.maxForOrderNow)} แผ่น)”</strong> ก่อน จากนั้นกด{' '}
                      <strong>“รับส่วนเกินเข้าสต็อก ({qty(plan.projectedSurplus)} แผ่น)”</strong>
                    </p>
                  ) : null}

                  {qAllocations.length > 0 ? (
                    <ul className="kiln-mini-list">
                      {qAllocations.map((a) => (
                        <li key={a.id} className="kiln-load-row">
                          <span>
                            #{a.id} · {a.destination === 'order' ? 'กันให้ออเดอร์ต้นทาง' : 'รับเข้าสต็อกสินค้าสำเร็จ'} · {a.grade} ·{' '}
                            <strong className="kiln-num">{qty(a.pieces)} แผ่น</strong> ({dateTime(a.at)})
                          </span>
                          {canCorrect && canAllocate && canStock ? (
                            <button
                              type="button"
                              className="button warning kiln-sm-btn"
                              disabled={busy}
                              onClick={() => setCorrectTarget({ allocation: a, qc: q })}
                            >
                              แก้ยอดจัดสรร
                            </button>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </Card>
              );
            })}
          </div>
          <PaginationBar
            page={page}
            pageSize={pageSize}
            total={total}
            pageSizeOptions={[20, 40, 60]}
            unitLabel="รายการ"
            loading={loading}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
          </>
        ) : (
          <p className="helper">{loading ? 'กำลังโหลดรายการจัดสรร…' : onlyPending ? 'ไม่มีรายการที่มี A+ รอจัดสรรค้างอยู่ — นำเครื่องหมายออกเพื่อดูประวัติทั้งหมด' : 'ยังไม่มีผลคัดที่ยืนยันแล้วสำหรับจัดสรร'}</p>
        )}
      </Section>

      {allocateTarget ? (
        <SmartAllocateModal
          qc={allocateTarget.qc}
          source={toSource(allocateTarget)}
          allocations={allocateTarget.allocations}
          orderAllocatedTotal={allocateTarget.orderAllocated}
          busy={busy}
          canAllocate={canAllocate}
          canStock={canStock}
          onMutate={onMutate}
          onClose={() => setAllocateTarget(null)}
        />
      ) : null}

      {correctTarget ? (
        <Modal
          title={`แก้ยอดจัดสรร #${correctTarget.allocation.id}`}
          size="md"
          busy={busy}
          onClose={() => setCorrectTarget(null)}
        >
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const f = new FormData(event.currentTarget);
              const next = await onMutate({
                op: 'correct',
                allocations: [{ id: correctTarget.allocation.id, pieces: n(f, 'pieces') }],
                reason: t(f, 'reason'),
                note: t(f, 'note'),
              });
              if (next) setCorrectTarget(null);
            }}
          >
            <div className="modal-body kiln-modal-stack">
              <p className="helper">
                ปลายทาง: {correctTarget.allocation.destination === 'order' ? 'กันให้ออเดอร์ต้นทาง' : 'รับสต็อก'} · เกรด {correctTarget.allocation.grade} · ผลคัด #{correctTarget.allocation.qcId} (ยอด {outcomeNames[correctTarget.allocation.grade]} ทั้งหมด{' '}
                {qty(correctTarget.qc.counts[correctTarget.allocation.grade] ?? 0)} แผ่น)
              </p>
              <NumberInput name="pieces" label="จำนวนแผ่นที่ถูกต้อง" min={0} value={correctTarget.allocation.pieces} />
              <Field name="reason" label="เหตุผลการแก้ไข" required />
              <Field name="note" label="หมายเหตุเพิ่มเติม (ไม่บังคับ)" />
            </div>
            <div className="modal-foot">
              <button type="button" className="button secondary" disabled={busy} onClick={() => setCorrectTarget(null)}>
                ยกเลิก
              </button>
              <button type="submit" className="button warning" disabled={busy}>
                {busy ? 'กำลังบันทึก…' : 'บันทึกการแก้ไข'}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

function SmartAllocateModal({
  qc,
  source,
  allocations,
  orderAllocatedTotal,
  busy,
  canAllocate,
  canStock,
  onMutate,
  onClose,
}: {
  qc: Qc;
  source?: Source;
  allocations: Allocation[];
  orderAllocatedTotal: number;
  busy: boolean;
  canAllocate: boolean;
  canStock: boolean;
  onMutate: (command: Command) => Promise<Data | undefined>;
  onClose: () => void;
}) {
  const aPlusLeft = Math.max(0, qc.counts['A+'] - sum(allocations.filter((a) => a.grade === 'A+').map((a) => a.pieces)));
  const plan = computeAllocationPlan({
    purpose: source?.purpose ?? 'stock',
    orderTarget: source?.target ?? 0,
    orderAllocatedTotal,
    aPlusLeftInQc: aPlusLeft,
  });

  const [grade, setGrade] = useState('A+');
  const [destination, setDestination] = useState<'order' | 'stock'>(
    plan.defaultDestination === 'order' && canAllocate ? 'order' : canStock ? 'stock' : 'order',
  );
  const [pieces, setPieces] = useState(
    String(Math.max(1, destination === 'order' ? plan.maxForOrderNow || aPlusLeft : plan.maxForStockNow || aPlusLeft)),
  );

  const handleDestinationChange = (nextDest: string) => {
    const dest = nextDest === 'order' ? 'order' : 'stock';
    setDestination(dest);
    const suggested = dest === 'order' ? plan.maxForOrderNow : plan.maxForStockNow;
    if (suggested > 0) setPieces(String(suggested));
  };

  return (
    <Modal title={`จัดสรรออเดอร์ / รับสต็อก · ผลคัด #${qc.id}`} size="md" busy={busy} onClose={onClose}>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const f = new FormData(event.currentTarget);
          const next = await onMutate({
            op: 'allocate',
            qcId: qc.id,
            grade,
            destination,
            pieces: Number(pieces),
            at: fireAtField(f),
          });
          if (next) onClose();
        }}
      >
        <div className="modal-body kiln-modal-stack">
          {source?.purpose === 'customer' ? (
            <div className="kiln-round-recap">
              <strong>{source.reference} · {source.name}</strong>
              <p className="helper">
                ลูกค้าสั่ง <strong>{qty(source.target)}</strong> · กันแล้ว <strong>{qty(orderAllocatedTotal)}</strong> · ขาดอีก{' '}
                <strong>{qty(plan.orderMissing)}</strong> แผ่น · A+ คงเหลือ <strong>{qty(aPlusLeft)}</strong> แผ่น
                {plan.projectedSurplus > 0 ? ` (ส่วนเกินลงสต็อกได้ ${qty(plan.projectedSurplus)} แผ่น)` : ''}
              </p>
            </div>
          ) : null}

          <Choice
            name="grade"
            label="เกรด"
            value={grade}
            onChange={setGrade}
            options={grades
              .filter((g) => g === 'A+' || qc.counts[g] > 0)
              .map((g) => ({ value: g, label: g === 'A+' ? 'A+ (มาตรฐาน)' : `${g} (ข้อมูลเดิม)` }))}
          />
          <Choice
            name="destination"
            label="ปลายทาง"
            value={destination}
            onChange={handleDestinationChange}
            options={[
              ...(canAllocate && source?.purpose === 'customer'
                ? [{ value: 'order', label: `กันให้ออเดอร์ต้นทาง (ขาด ${qty(plan.orderMissing)} แผ่น)` }]
                : []),
              ...(canStock
                ? [{ value: 'stock', label: `ยืนยันรับเข้าสต็อกสินค้าสำเร็จ${plan.orderMissing > 0 ? ' (ต้องกันออเดอร์ครบก่อน)' : ''}` }]
                : []),
            ]}
          />
          <Field
            name="pieces"
            label="จำนวนแผ่นที่ยืนยัน"
            type="number"
            min="1"
            max={destination === 'order' && plan.maxForOrderNow > 0 ? plan.maxForOrderNow : aPlusLeft > 0 ? aPlusLeft : undefined}
            step="1"
            value={pieces}
            onChange={(e) => setPieces(e.target.value)}
            required
          />
          <FireTimeInput label="วันเวลาจัดสรร/รับสต็อก (เวลาไทย)" />
        </div>
        <div className="modal-foot">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
            ยกเลิก
          </button>
          <button type="submit" className="button primary" disabled={busy}>
            {busy ? 'กำลังบันทึก…' : 'ยืนยันจัดสรร'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
