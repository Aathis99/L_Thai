"use client";

import { useMemo, useState } from 'react';
import type { Allocation, Qc } from '../../../../api/src/kiln-prototype/model';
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

  const filteredQcs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return data.state.qcs
      .filter((item) => {
        if (!q) return true;
        const src = resolveSource(item.loadId);
        const hay = `${item.id} ${src?.reference ?? ''} ${src?.name ?? ''} ${src?.color ?? ''} ${src?.code ?? ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice()
      .reverse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.state.qcs, query, loadMap, sourceMap]);

  return (
    <div className="kiln-modal-stack">
      <div className="kiln-planner-toolbar">
        <Field
          label="ค้นหาผลคัด / ออเดอร์ / สี"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="พิมพ์เลขผลคัด ออเดอร์ หรือสี…"
        />
      </div>

      <Section title="จัดสรรยอดเกรด A+ ให้ออเดอร์ / รับเข้าสต็อก">
        {filteredQcs.length > 0 ? (
          <div className="pressing-cards">
            {filteredQcs.map((q) => {
              const s = resolveSource(q.loadId);
              const qAllocations = allocationsByQc.get(q.id) ?? [];
              const aPlusLeft = q.counts['A+'] - sum(qAllocations.filter((a) => a.grade === 'A+').map((a) => a.pieces));
              const availableGrades = grades.filter((g) => g === 'A+' || q.counts[g] > 0);

              return (
                <Card
                  key={q.id}
                  title={`ผลคัด #${q.id} · ${s?.reference ?? `รายการ #${q.loadId}`}`}
                  meta={<span className="badge neutral">{s?.code ?? 'QC'}</span>}
                  actions={
                    (canAllocate || canStock) && (aPlusLeft > 0 || availableGrades.some((g) => q.counts[g] - sum(qAllocations.filter((a) => a.grade === g).map((a) => a.pieces)) > 0)) ? (
                      <button
                        type="button"
                        className="button primary kiln-sm-btn"
                        disabled={busy}
                        onClick={() => setAllocateTarget(q)}
                      >
                        จัดสรรออเดอร์ / รับสต็อก
                      </button>
                    ) : null
                  }
                >
                  <p className="helper">
                    {s ? `${s.name} · ${s.color || 'บรีส'}` : ''} · คัดเมื่อ {dateTime(q.at)}
                  </p>
                  <Facts
                    values={{
                      'A+': qty(q.counts['A+']),
                      เสีย: qty(q.counts.waste),
                      ไม่สุก: qty(q.counts.underfired),
                      แต้ม: qty(q.counts.touchup),
                      'A+ รอจัดสรร': qty(aPlusLeft),
                    }}
                  />
                  {qAllocations.length > 0 ? (
                    <ul className="kiln-mini-list">
                      {qAllocations.map((a) => (
                        <li key={a.id} className="kiln-load-row">
                          <span>
                            #{a.id} · {a.destination === 'order' ? 'กันให้ออเดอร์ต้นทาง' : 'รับสต็อก'} · {a.grade} ·{' '}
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
        <Modal
          title={`จัดสรรออเดอร์ / รับสต็อก · ผลคัด #${allocateTarget.id}`}
          size="md"
          busy={busy}
          onClose={() => setAllocateTarget(null)}
        >
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const f = new FormData(event.currentTarget);
              const next = await onMutate({
                op: 'allocate',
                qcId: allocateTarget.id,
                grade: t(f, 'grade'),
                destination: t(f, 'destination'),
                pieces: n(f, 'pieces'),
                at: fireAtField(f),
              });
              if (next) setAllocateTarget(null);
            }}
          >
            <div className="modal-body kiln-modal-stack">
              <Choice
                name="grade"
                label="เกรด"
                defaultValue="A+"
                options={grades
                  .filter((g) => g === 'A+' || allocateTarget.counts[g] > 0)
                  .map((g) => ({ value: g, label: g === 'A+' ? 'A+ (มาตรฐาน)' : `${g} (ข้อมูลเดิม)` }))}
              />
              <Choice
                name="destination"
                label="ปลายทาง"
                defaultValue={resolveSource(allocateTarget.loadId)?.purpose === 'customer' && canAllocate ? 'order' : 'stock'}
                options={[
                  ...(canAllocate ? [{ value: 'order', label: 'กันให้ออเดอร์ต้นทาง' }] : []),
                  ...(canStock ? [{ value: 'stock', label: 'ยืนยันรับสต็อกสินค้าสำเร็จ' }] : []),
                ]}
              />
              <NumberInput
                name="pieces"
                label="จำนวนแผ่นที่ยืนยัน"
                min={1}
                value={Math.max(
                  1,
                  allocateTarget.counts['A+'] -
                    sum((allocationsByQc.get(allocateTarget.id) ?? []).filter((a) => a.grade === 'A+').map((a) => a.pieces)),
                )}
              />
              <FireTimeInput label="วันเวลาจัดสรร/รับสต็อก (เวลาไทย)" />
              <p className="helper">
                เกรดที่ยอมรับ: <strong>A+</strong> (หากเป็นออเดอร์ลูกค้า ต้องกันยอดให้ออเดอร์ครบก่อนจึงรับส่วนเกินเข้าสต็อกได้)
              </p>
            </div>
            <div className="modal-foot">
              <button type="button" className="button secondary" disabled={busy} onClick={() => setAllocateTarget(null)}>
                ยกเลิก
              </button>
              <button type="submit" className="button primary" disabled={busy}>
                {busy ? 'กำลังบันทึก…' : 'ยืนยันจัดสรร'}
              </button>
            </div>
          </form>
        </Modal>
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
