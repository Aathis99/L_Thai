"use client";

import { useEffect, useMemo, useState } from 'react';
import type { Load, Round } from '../../../../api/src/kiln-prototype/model';
import { analyzeRailItems, formatSourceStageLabel, formatSqm, type SourceLike } from '../../lib/kiln';
import { resolveQuickRange, useDebouncedValue, type QuickRangePreset } from '../../lib/pagination';
import type { Api } from '../../lib/types';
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
import { PaginationBar, QuickRangeBar } from '../ui/pagination';
import { usePersistedPageSize, usePersistedScopeState } from '../../lib/workspace-state';
import { UnloadSummaryCard } from './summary-card';

type RoundItemMeta = { reference: string; name: string; clay: string; color: string; rate: number; purpose: string };

export function KilnHistory({
  api,
  data,
  reloadNonce = 0,
  busy,
  canCorrect,
  onMutate,
  onOpenQc,
}: {
  api: Api;
  data: Data;
  reloadNonce?: number;
  busy: boolean;
  canCorrect: boolean;
  onMutate: (command: Command, successText: string) => Promise<boolean>;
  onOpenQc?: (roundId: number) => void;
}) {
  const [defaultHistoryState] = useState(() => {
    const initRange = resolveQuickRange('30d');
    return {
      subView: 'rounds' as 'rounds' | 'audit',
      kilnFilter: 0,
      search: '',
      rangePreset: '30d' as QuickRangePreset,
      fromDate: initRange.from,
      toDate: initRange.to,
      roundPage: 1,
      eventPage: 1,
    };
  });
  const { state: histState, setState: setHistState } = usePersistedScopeState(
    'kiln.history',
    defaultHistoryState,
  );
  const { subView, kilnFilter, search, rangePreset, fromDate, toDate, roundPage, eventPage } = histState;
  const setSubView = (next: 'rounds' | 'audit') => setHistState((prev) => ({ ...prev, subView: next }));
  const setKilnFilter = (next: number) => setHistState((prev) => ({ ...prev, kilnFilter: next, roundPage: 1 }));
  const setSearch = (next: string) => setHistState((prev) => ({ ...prev, search: next, roundPage: 1 }));
  const setRangePreset = (next: QuickRangePreset) => setHistState((prev) => ({ ...prev, rangePreset: next, roundPage: 1 }));
  const setFromDate = (next: string) => setHistState((prev) => ({ ...prev, fromDate: next, roundPage: 1 }));
  const setToDate = (next: string) => setHistState((prev) => ({ ...prev, toDate: next, roundPage: 1 }));
  const setRoundPage = (next: number) => setHistState((prev) => ({ ...prev, roundPage: next }));
  const setEventPage = (next: number) => setHistState((prev) => ({ ...prev, eventPage: next }));
  const debouncedSearch = useDebouncedValue(search, 250);
  const [roundPageSize, setRoundPageSizeRaw] = usePersistedPageSize('kiln.history.rounds', 15, [15, 25, 50]);
  const setRoundPageSize = (next: number) => {
    setRoundPageSizeRaw(next);
    setHistState((prev) => ({ ...prev, roundPage: 1 }));
  };
  const [rounds, setRounds] = useState<Round[]>([]);
  const [roundsTotal, setRoundsTotal] = useState(data.qcKpi?.totalCompletedRounds ?? 0);
  const [itemMeta, setItemMeta] = useState<Record<string, RoundItemMeta>>({});
  const [loadingRounds, setLoadingRounds] = useState(true);

  const [eventPageSize, setEventPageSizeRaw] = usePersistedPageSize('kiln.history.events', 25, [25, 50, 100]);
  const setEventPageSize = (next: number) => {
    setEventPageSizeRaw(next);
    setHistState((prev) => ({ ...prev, eventPage: 1 }));
  };
  const [events, setEvents] = useState<Data['history']>([]);
  const [eventsTotal, setEventsTotal] = useState(0);
  const [loadingEvents, setLoadingEvents] = useState(false);

  const [correctTarget, setCorrectTarget] = useState<{ round: Round; load: Load } | null>(null);

  useEffect(() => {
    if (subView !== 'rounds') return;
    let active = true;
    setLoadingRounds(true);
    const params = new URLSearchParams({
      page: String(roundPage),
      pageSize: String(roundPageSize),
    });
    if (kilnFilter) params.set('kilnId', String(kilnFilter));
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
    if (debouncedSearch.trim()) params.set('q', debouncedSearch.trim());
    api<{ items: Round[]; itemMeta: Record<string, RoundItemMeta>; total: number }>(`/kiln/rounds?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        setRounds(res.items);
        setItemMeta(res.itemMeta ?? {});
        setRoundsTotal(res.total);
      })
      .catch(() => {})
      .finally(() => { if (active) setLoadingRounds(false); });
    return () => { active = false; };
  }, [api, subView, roundPage, roundPageSize, kilnFilter, fromDate, toDate, debouncedSearch, reloadNonce]);

  useEffect(() => {
    if (subView !== 'audit') return;
    let active = true;
    setLoadingEvents(true);
    const params = new URLSearchParams({
      page: String(eventPage),
      pageSize: String(eventPageSize),
    });
    api<{ items: Data['history']; total: number }>(`/kiln/events?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        setEvents(res.items);
        setEventsTotal(res.total);
      })
      .catch(() => {})
      .finally(() => { if (active) setLoadingEvents(false); });
    return () => { active = false; };
  }, [api, subView, eventPage, eventPageSize, reloadNonce]);

  const sourceMap = useMemo(
    () => new Map<string, SourceLike>(data.sources.map((s) => [s.sourceId, s])),
    [data.sources],
  );
  const kilnMap = useMemo(() => new Map(data.state.kilns.map((k) => [k.id, k])), [data.state.kilns]);

  const completedRounds = rounds;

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
            รอบที่เอาออกแล้ว ({qty(data.qcKpi?.totalCompletedRounds ?? roundsTotal)})
          </button>
          <button
            type="button"
            className={`button ${subView === 'audit' ? 'primary' : 'secondary'}`}
            onClick={() => setSubView('audit')}
          >
            ประวัติเปลี่ยนสถานะและแก้ไข{eventsTotal > 0 ? ` (${qty(eventsTotal)})` : ''}
          </button>
        </div>
        {subView === 'rounds' ? (
          <div className="clay-filters" style={{ marginTop: 8, width: '100%' }}>
            <div className="clay-filter-search">
              <Field
                label="ค้นหารอบ / ออเดอร์ / สี / หมายเหตุ"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="เช่น OD-2569, เตา 1"
              />
            </div>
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
            <QuickRangeBar
              preset={rangePreset}
              from={fromDate}
              to={toDate}
              onChange={({ preset, from, to }) => {
                setRangePreset(preset);
                setFromDate(from);
                setToDate(to);
              }}
            />
          </div>
        ) : null}
      </div>

      {subView === 'rounds' ? (
        <Section title={`ประวัติรอบเผาและผลสรุปหลังเผา (${qty(roundsTotal)} รอบตามเงื่อนไข)`}>
          {completedRounds.length > 0 ? (
            <>
            <div className="kiln-rounds-stack">
              {completedRounds.map((round) => {
                const kiln = kilnMap.get(round.kilnId);
                const entries = round.loads.map((l) => {
                  const s = sourceMap.get(l.sourceId) ?? itemMeta[l.sourceId];
                  return {
                    sourceId: l.sourceId,
                    reference: s?.reference ?? l.sourceId,
                    name: s?.name ?? '',
                    color: s?.color ?? '',
                    pieces: l.pieces,
                    rate: s?.rate ?? 0,
                    colorTempMin: l.criteria.colorTempMin ?? null,
                    colorTempMax: l.criteria.colorTempMax ?? null,
                    atmosphere: l.criteria.atmosphere ?? null,
                    loadId: l.id,
                  };
                });
                const analysis = analyzeRailItems(entries, kiln?.capacitySqm ?? 30);
                const docs = qcDocByRound.get(round.id) ?? [];
                const isBisqueOnlyRound = round.loads.length > 0 && round.loads.every((l) => l.sourceId.startsWith('bisque:'));
                const bisqueResultByLoad = new Map((round.unloadSummary?.bisqueResults ?? []).map((r) => [r.loadId, r]));

                return (
                  <Card
                    key={round.id}
                    title={`รอบ #${round.id} · ${kiln?.name ?? `เตา ${round.kilnId}`} ราง ${round.rail}`}
                    meta={
                      isBisqueOnlyRound ? (
                        <span className="kiln-pill kiln-pill-bisque">เผาบรีส รอบ 1 (ส่งต่องานชุบ)</span>
                      ) : (
                        <span className={`kiln-pill ${docs.length > 0 ? 'kiln-pill-green' : 'kiln-pill-yellow'}`}>
                          {docs.length > 0 ? `เปิดใบ QC แล้ว (${docs.join(', ')})` : 'เอาออกแล้ว'}
                        </span>
                      )
                    }
                    actions={
                      onOpenQc && !isBisqueOnlyRound ? (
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
                        const s = sourceMap.get(load.sourceId) ?? itemMeta[load.sourceId];
                        const bisqueRes = bisqueResultByLoad.get(load.id);
                        const stageLabel = formatSourceStageLabel({
                          sourceId: load.sourceId,
                          stage: (s as SourceLike | undefined)?.stage,
                          color: s?.color,
                        });
                        return (
                          <li key={load.id} className="kiln-load-row">
                            <span>
                              <strong>{s?.reference ?? load.sourceId}</strong> · {s?.name} ({stageLabel}) —{' '}
                              <span className="kiln-num">{qty(load.pieces)} แผ่น</span>
                              {bisqueRes ? (
                                <span className="kiln-pill kiln-pill-bisque" style={{ marginLeft: 8 }}>
                                  บรีสดี {qty(bisqueRes.goodPieces)} / เสีย {qty(bisqueRes.wastePieces)}
                                </span>
                              ) : null}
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
                      hideColorResult={isBisqueOnlyRound}
                    />
                  </Card>
                );
              })}
            </div>
            <PaginationBar
              page={roundPage}
              pageSize={roundPageSize}
              total={roundsTotal}
              pageSizeOptions={[15, 30, 50]}
              unitLabel="รอบ"
              loading={loadingRounds}
              onPageChange={setRoundPage}
              onPageSizeChange={setRoundPageSize}
            />
            </>
          ) : (
            <p className="helper">{loadingRounds ? 'กำลังโหลดประวัติรอบเผา…' : 'ไม่พบประวัติรอบเผาในช่วงเวลาที่เลือก'}</p>
          )}
        </Section>
      ) : (
        <Section title={`ประวัติการเปลี่ยนแปลงและสถานะเตา (${qty(eventsTotal)} รายการ)`}>
          {events.length > 0 ? (
            <>
            <div className="pressing-cards">
              {events.map((h) => (
                <Card key={h.id} title={`ฉบับ ${h.revision} · ${operationNames[h.command?.op] ?? h.command?.op ?? 'อัปเดต'}`}>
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
            <PaginationBar
              page={eventPage}
              pageSize={eventPageSize}
              total={eventsTotal}
              pageSizeOptions={[25, 50, 100]}
              unitLabel="รายการ"
              loading={loadingEvents}
              onPageChange={setEventPage}
              onPageSizeChange={setEventPageSize}
            />
            </>
          ) : (
            <p className="helper">{loadingEvents ? 'กำลังโหลดประวัติการเปลี่ยนแปลง…' : 'ยังไม่มีประวัติการเปลี่ยนแปลง'}</p>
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
