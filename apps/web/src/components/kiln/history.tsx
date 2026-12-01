"use client";

import { useMemo, useState } from 'react';
import type { Load, Round } from '../../../../api/src/kiln-prototype/model';
import { analyzeRailItems, formatSqm, type SourceLike } from '../../lib/kiln';
import { Field } from '../fields';
import { NumberInput, QcFields, readQc } from '../kiln-prototype/forms';
import {
  type Command,
  type Data,
  dateTime,
  fieldNumber as n,
  fieldText as t,
  operationNames,
  outcomeNames,
  qty,
} from '../kiln-prototype/types';
import { Card, Modal, Section } from '../pressing/shared';
import { UnloadSummaryCard } from './summary-card';

export function KilnHistory({
  data,
  busy,
  canCorrect,
  onMutate,
  onOpenQc,
}: {
  data: Data;
  busy: boolean;
  canCorrect: boolean;
  onMutate: (command: Command, successText: string) => Promise<boolean>;
  onOpenQc?: (roundId: number) => void;
}) {
  const [subView, setSubView] = useState<'rounds' | 'audit'>('rounds');
  const [kilnFilter, setKilnFilter] = useState(0);
  const [correctTarget, setCorrectTarget] = useState<{ round: Round; load: Load } | null>(null);

  const sourceMap = useMemo(
    () => new Map<string, SourceLike>(data.sources.map((s) => [s.sourceId, s])),
    [data.sources],
  );
  const kilnMap = useMemo(() => new Map(data.state.kilns.map((k) => [k.id, k])), [data.state.kilns]);

  const completedRounds = useMemo(
    () =>
      data.state.rounds
        .filter((r) => Boolean(r.unloadedAt) && (!kilnFilter || r.kilnId === kilnFilter))
        .slice()
        .reverse(),
    [data.state.rounds, kilnFilter],
  );

  const qcDocByRound = useMemo(() => {
    const map = new Map<number, string[]>();
    for (const doc of data.state.qcDocuments ?? []) {
      const list = map.get(doc.roundId) ?? [];
      list.push(doc.number);
      map.set(doc.roundId, list);
    }
    return map;
  }, [data.state.qcDocuments]);

  return (
    <div className="kiln-history">
      <div className="kiln-history-bar">
        <div className="pressing-actions">
          <button
            type="button"
            className={`button ${subView === 'rounds' ? 'primary' : 'secondary'}`}
            onClick={() => setSubView('rounds')}
          >
            รอบที่เอาออกแล้ว ({completedRounds.length})
          </button>
          <button
            type="button"
            className={`button ${subView === 'audit' ? 'primary' : 'secondary'}`}
            onClick={() => setSubView('audit')}
          >
            ประวัติเปลี่ยนสถานะและแก้ไข ({data.history.length})
          </button>
        </div>
        {subView === 'rounds' ? (
          <label className="field kiln-filter-compact">
            <span>กรองเตา</span>
            <select value={kilnFilter} onChange={(e) => setKilnFilter(Number(e.target.value))}>
              <option value={0}>ทุกเตา</option>
              {data.state.kilns.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {subView === 'rounds' ? (
        <Section title="ประวัติรอบเผาและผลสรุปหลังเผา">
          {completedRounds.length > 0 ? (
            <div className="kiln-rounds-stack">
              {completedRounds.map((round) => {
                const kiln = kilnMap.get(round.kilnId);
                const entries = round.loads.map((l) => {
                  const s = sourceMap.get(l.sourceId);
                  return {
                    sourceId: l.sourceId,
                    reference: s?.reference ?? l.sourceId,
                    name: s?.name ?? '',
                    color: s?.color ?? '',
                    pieces: l.pieces,
                    rate: s?.rate ?? 0,
                    colorTempMin: l.criteria.colorTempMin ?? s?.colorTempMin ?? null,
                    colorTempMax: l.criteria.colorTempMax ?? s?.colorTempMax ?? null,
                    atmosphere: l.criteria.atmosphere ?? s?.atmosphere ?? null,
                    loadId: l.id,
                  };
                });
                const analysis = analyzeRailItems(entries, kiln?.capacitySqm ?? 30);
                const docs = qcDocByRound.get(round.id) ?? [];

                return (
                  <Card
                    key={round.id}
                    title={`รอบ #${round.id} · ${kiln?.name ?? `เตา ${round.kilnId}`} ราง ${round.rail}`}
                    meta={
                      <span className={`kiln-pill ${docs.length > 0 ? 'kiln-pill-green' : 'kiln-pill-yellow'}`}>
                        {docs.length > 0 ? `เปิดใบ QC แล้ว (${docs.join(', ')})` : 'รอเปิดใบ QC'}
                      </span>
                    }
                    actions={
                      onOpenQc ? (
                        <button type="button" className="button secondary kiln-sm-btn" onClick={() => onOpenQc(round.id)}>
                          ไปหน้า ตรวจสอบคุณภาพ(QC)
                        </button>
                      ) : null
                    }
                  >
                    <p className="helper">
                      เข้าเตา {dateTime(round.startedAt)} · เอาออก {dateTime(round.unloadedAt)} · รวม{' '}
                      <strong className="kiln-num">{qty(analysis.totalPieces)} แผ่น</strong> ({formatSqm(analysis.totalSqm)} ตร.ม.)
                      {round.temperature ? ` · ${round.temperature} °C` : ''}
                      {round.atmosphere ? ` · ${round.atmosphere === 'mixed' ? 'คละ O/R' : round.atmosphere}` : ''}
                    </p>

                    <ul className="kiln-mini-list">
                      {round.loads.map((load) => {
                        const s = sourceMap.get(load.sourceId);
                        return (
                          <li key={load.id} className="kiln-load-row">
                            <span>
                              <strong>{s?.reference ?? load.sourceId}</strong> · {s?.name} ({s?.color || 'บรีส'}) —{' '}
                              <span className="kiln-num">{qty(load.pieces)} แผ่น</span>
                            </span>
                            {canCorrect ? (
                              <button
                                type="button"
                                className="button warning kiln-sm-btn"
                                disabled={busy}
                                onClick={() => setCorrectTarget({ round, load })}
                              >
                                แก้ยอดเข้าเผา
                              </button>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>

                    <UnloadSummaryCard
                      summary={round.unloadSummary}
                      roundId={round.id}
                      startedAt={round.startedAt}
                      unloadedAt={round.unloadedAt}
                    />
                  </Card>
                );
              })}
            </div>
          ) : (
            <p className="helper">ยังไม่มีประวัติรอบเผาที่เอาออกแล้ว</p>
          )}
        </Section>
      ) : (
        <Section title="ประวัติการเปลี่ยนแปลงและสถานะเตา (ล่าสุด 100 รายการ)">
          {data.history.length > 0 ? (
            <div className="pressing-cards">
              {data.history.map((h) => (
                <Card key={h.id} title={`ฉบับ ${h.revision} · ${operationNames[h.command.op] ?? h.command.op}`}>
                  <p className="helper">
                    {h.actor} · {dateTime(h.recorded_at)}
                  </p>
                  {h.changes.length > 0 ? (
                    <details>
                      <summary>ดูค่าก่อนและหลัง ({h.changes.length} จุด)</summary>
                      {h.changes.map((c, idx) => (
                        <div key={idx} className="kiln-diff-row">
                          <strong>{c.field}</strong>
                          <p>ก่อน: {c.before}</p>
                          <p>หลัง: {c.after}</p>
                        </div>
                      ))}
                    </details>
                  ) : null}
                </Card>
              ))}
            </div>
          ) : (
            <p className="helper">ยังไม่มีประวัติการเปลี่ยนแปลง</p>
          )}
        </Section>
      )}

      {correctTarget ? (
        <Modal
          title={`แก้ยอดเข้าเผาและข้อมูลที่เกี่ยวข้อง · รอบ #${correctTarget.round.id} รายการ #${correctTarget.load.id}`}
          size="lg"
          busy={busy}
          guardDismissal
          onClose={() => setCorrectTarget(null)}
        >
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const f = new FormData(event.currentTarget);
              const loadId = correctTarget.load.id;
              const qcs = data.state.qcs
                .filter((q) => q.loadId === loadId)
                .map((q) => ({ id: q.id, ...readQc(f, `q${q.id}_`) }));
              const allocations = data.state.allocations
                .filter((a) => data.state.qcs.some((q) => q.loadId === loadId && q.id === a.qcId))
                .map((a) => ({ id: a.id, pieces: n(f, `a${a.id}`) }));
              const repairReady = data.state.repairReady
                .filter((x) => data.state.qcs.some((q) => q.loadId === loadId && q.id === x.qcId))
                .map((x) => ({ qcId: x.qcId, kind: x.kind, pieces: n(f, `r${x.qcId}_${x.kind}`) }));
              const ok = await onMutate(
                {
                  op: 'correct',
                  loadId,
                  pieces: n(f, 'pieces'),
                  reason: t(f, 'reason'),
                  note: t(f, 'note'),
                  qcs,
                  allocations,
                  repairReady,
                },
                'บันทึกการแก้ไขยอดเข้าเผาเรียบร้อย',
              );
              if (ok) setCorrectTarget(null);
            }}
          >
            <div className="modal-body kiln-modal-stack">
              <NumberInput name="pieces" label="ยอดเข้าเผาที่ถูกต้อง (แผ่น)" value={correctTarget.load.pieces} />
              {data.state.qcs
                .filter((q) => q.loadId === correctTarget.load.id)
                .map((q) => (
                  <fieldset key={q.id}>
                    <legend>ผลคัด QC #{q.id}</legend>
                    <QcFields initial={q} prefix={`q${q.id}_`} />
                  </fieldset>
                ))}
              {data.state.allocations
                .filter((a) => data.state.qcs.some((q) => q.loadId === correctTarget.load.id && q.id === a.qcId))
                .map((a) => (
                  <NumberInput
                    key={a.id}
                    name={`a${a.id}`}
                    label={`${a.destination === 'order' ? 'กันให้ออเดอร์' : 'รับสต็อก'} #${a.id} · ${a.grade}`}
                    value={a.pieces}
                  />
                ))}
              {data.state.repairReady
                .filter((x) => data.state.qcs.some((q) => q.loadId === correctTarget.load.id && q.id === x.qcId))
                .map((x) => (
                  <NumberInput
                    key={`${x.qcId}:${x.kind}`}
                    name={`r${x.qcId}_${x.kind}`}
                    label={`ซ่อมพร้อม QC #${x.qcId} · ${outcomeNames[x.kind]}`}
                    value={x.pieces}
                  />
                ))}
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
