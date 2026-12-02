"use client";

import { useMemo, useState } from 'react';
import type { Allocation, Qc } from '../../../../api/src/kiln-prototype/model';
import { computeAllocationPlan } from '../../lib/qc-ui';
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

const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);

export function QcAllocationsTab({
  data,
  busy,
  canAllocate,
  canStock,
  canCorrect,
  onMutate,
}: {
  data: Data;
  busy: boolean;
  canAllocate: boolean;
  canStock: boolean;
  canCorrect: boolean;
  onMutate: (command: Command) => Promise<Data | undefined>;
}) {
  const [query, setQuery] = useState('');
  const [onlyPending, setOnlyPending] = useState(false);
  const [allocateTarget, setAllocateTarget] = useState<Qc | null>(null);
  const [correctTarget, setCorrectTarget] = useState<Allocation | null>(null);

  const sourceMap = useMemo(() => new Map<string, Source>(data.sources.map((s) => [s.sourceId, s])), [data.sources]);
  const loadMap = useMemo(() => {
    const map = new Map<number, { sourceId: string; roundId: number }>();
    for (const round of data.state.rounds) {
      for (const load of round.loads) map.set(load.id, { sourceId: load.sourceId, roundId: round.id });
    }
    return map;
  }, [data.state.rounds]);

  const allocationsByQc = useMemo(() => {
    const map = new Map<number, Allocation[]>();
    for (const a of data.state.allocations) {
      const list = map.get(a.qcId);
      if (list) list.push(a);
      else map.set(a.qcId, [a]);
    }
    return map;
  }, [data.state.allocations]);

  const qcById = useMemo(() => new Map(data.state.qcs.map((q) => [q.id, q])), [data.state.qcs]);

  const resolveSource = (loadId: number) => {
    const load = loadMap.get(loadId);
    return load ? sourceMap.get(load.sourceId) : undefined;
  };

  // Total pieces already allocated to each customer order across ALL QCs
  const orderAllocatedMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of data.state.allocations) {
      if (a.destination !== 'order') continue;
      const q = qcById.get(a.qcId);
      if (!q) continue;
      const src = resolveSource(q.loadId);
      if (!src) continue;
      map.set(src.orderKey, (map.get(src.orderKey) ?? 0) + a.pieces);
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.state.allocations, qcById, loadMap, sourceMap]);

  const filteredQcs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.state.qcs
      .filter((item) => {
        const qAllocs = allocationsByQc.get(item.id) ?? [];
        const aPlusLeft = item.counts['A+'] - sum(qAllocs.filter((a) => a.grade === 'A+').map((a) => a.pieces));
        if (onlyPending && aPlusLeft <= 0) return false;
        if (!q) return true;
        const src = resolveSource(item.loadId);
        const hay = `${item.id} ${src?.reference ?? ''} ${src?.name ?? ''} ${src?.color ?? ''} ${src?.code ?? ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice()
      .reverse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.state.qcs, query, onlyPending, allocationsByQc, loadMap, sourceMap]);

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

      <Section title="จัดสรรยอดเกรด A+ ให้ออเดอร์ / รับเข้าสต็อก">
        {filteredQcs.length > 0 ? (
          <div className="pressing-cards">
            {filteredQcs.map((q) => {
              const s = resolveSource(q.loadId);
              const qAllocations = allocationsByQc.get(q.id) ?? [];
              const aPlusLeft = Math.max(0, q.counts['A+'] - sum(qAllocations.filter((a) => a.grade === 'A+').map((a) => a.pieces)));
              const orderAllocatedTotal = s ? (orderAllocatedMap.get(s.orderKey) ?? 0) : 0;
              const plan = computeAllocationPlan({
                purpose: s?.purpose ?? 'stock',
                orderTarget: s?.target ?? 0,
                orderAllocatedTotal,
                aPlusLeftInQc: aPlusLeft,
              });
              const hasAnyRemaining =
                aPlusLeft > 0 ||
                grades.some((g) => g !== 'A+' && q.counts[g] - sum(qAllocations.filter((a) => a.grade === g).map((a) => a.pieces)) > 0);

              return (
                <Card
                  key={q.id}
                  title={`ผลคัด #${q.id} · ${s?.reference ?? `รายการ #${q.loadId}`}`}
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
                          onClick={() => setAllocateTarget(q)}
                        >
                          กำหนดจำนวนเอง…
                        </button>
                      </>
                    ) : null
                  }
                >
                  <p className="helper">
                    {s ? `${s.code} · ${s.name} · ${s.color || 'บรีส'}` : ''} · คัดเมื่อ {dateTime(q.at)}
                  </p>
                  <Facts
                    values={
                      s?.purpose === 'customer'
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
                  {s?.purpose === 'customer' && plan.orderMissing > 0 && plan.projectedSurplus > 0 ? (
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
                              onClick={() => setCorrectTarget(a)}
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
        ) : (
          <p className="helper">ยังไม่มีผลคัดที่ยืนยันแล้วสำหรับจัดสรร — ยืนยันผลคัดในแท็บ “ใบตรวจสอบคุณภาพ (LT-PD-S-01)” ก่อน</p>
        )}
      </Section>

      {allocateTarget ? (
        <SmartAllocateModal
          qc={allocateTarget}
          source={resolveSource(allocateTarget.loadId)}
          allocations={allocationsByQc.get(allocateTarget.id) ?? []}
          orderAllocatedTotal={
            resolveSource(allocateTarget.loadId)
              ? (orderAllocatedMap.get(resolveSource(allocateTarget.loadId)!.orderKey) ?? 0)
              : 0
          }
          busy={busy}
          canAllocate={canAllocate}
          canStock={canStock}
          onMutate={onMutate}
          onClose={() => setAllocateTarget(null)}
        />
      ) : null}

      {correctTarget ? (
        <Modal
          title={`แก้ยอดจัดสรร #${correctTarget.id}`}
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
                allocations: [{ id: correctTarget.id, pieces: n(f, 'pieces') }],
                reason: t(f, 'reason'),
                note: t(f, 'note'),
              });
              if (next) setCorrectTarget(null);
            }}
          >
            <div className="modal-body kiln-modal-stack">
              <p className="helper">
                ปลายทาง: {correctTarget.destination === 'order' ? 'กันให้ออเดอร์ต้นทาง' : 'รับสต็อก'} · เกรด {correctTarget.grade} · ผลคัด #{correctTarget.qcId} (ยอด {outcomeNames[correctTarget.grade]} ทั้งหมด{' '}
                {qty(qcById.get(correctTarget.qcId)?.counts[correctTarget.grade] ?? 0)} แผ่น)
              </p>
              <NumberInput name="pieces" label="จำนวนแผ่นที่ถูกต้อง" min={0} value={correctTarget.pieces} />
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
