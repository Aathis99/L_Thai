"use client";

import { useMemo, useRef, useState } from 'react';
import type { Kiln, Plan, Reservation } from '../../../../api/src/kiln-prototype/model';
import { splitAlertCopy } from '../../lib/alerts';
import {
  analyzeRailItems,
  ATMOSPHERE_LABELS,
  buildWeekDays,
  formatColorTemp,
  formatSourceStageLabel,
  formatSqm,
  formatThaiDate,
  getKilnStatus,
  isBisqueSource,
  partitionKilns,
  shiftIsoDate,
  type RailDisplayEntry,
} from '../../lib/kiln';
import { InlineAlert } from '../alert/inline-alert';
import { scrollFormToAlert, useAlert } from '../alert/provider';
import { Field } from '../fields';
import { type Command, type Data, type Source, qty } from '../kiln-prototype/types';
import { Choice, Modal, Section } from '../pressing/shared';

interface CellTarget {
  kilnId: number;
  rail: number;
  date: string;
  initialSourceId?: string;
}

export function KilnPlanner({
  data,
  todayIso,
  busy,
  canFire,
  initialCell,
  onClearInitialCell,
  onMutate,
  onOpenStart,
}: {
  data: Data;
  todayIso: string;
  busy: boolean;
  canFire: boolean;
  initialCell?: { kilnId: number; rail: number; date: string } | null;
  onClearInitialCell: () => void;
  onMutate: (command: Command, successText: string) => Promise<boolean>;
  onOpenStart: (kiln: Kiln, rail: number) => void;
}) {
  const [weekStart, setWeekStart] = useState(todayIso);
  const [query, setQuery] = useState('');
  const [showReadyQueue, setShowReadyQueue] = useState(true);
  const [cellTarget, setCellTarget] = useState<CellTarget | null>(initialCell ?? null);
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);
  const [movingRes, setMovingRes] = useState<Reservation | null>(null);

  // Sync if opened from Overview rail button
  const activeTarget = cellTarget ?? initialCell ?? null;
  const closeCell = () => {
    setCellTarget(null);
    onClearInitialCell();
  };

  const days = useMemo(() => buildWeekDays(weekStart, 7), [weekStart]);
  const { active: activeKilns } = useMemo(() => partitionKilns(data.state.kilns), [data.state.kilns]);
  const kilnMap = useMemo(() => new Map(data.state.kilns.map((k) => [k.id, k])), [data.state.kilns]);
  const sourceMap = useMemo(() => new Map(data.sources.map((s) => [s.sourceId, s])), [data.sources]);

  const matchesQuery = (sourceId: string) => {
    if (!query.trim()) return true;
    const s = sourceMap.get(sourceId);
    if (!s) return true;
    const hay = `${s.reference} ${s.name} ${s.code} ${s.color} ${s.intendedColor ?? ''} ${formatSourceStageLabel(s)} ${s.clay}`.toLowerCase();
    return hay.includes(query.trim().toLowerCase());
  };

  const usedByPlan = useMemo(() => {
    const map = new Map<number, number>();
    for (const r of data.state.reservations) {
      if (r.status !== 'cancelled') map.set(r.planId, (map.get(r.planId) ?? 0) + r.pieces);
    }
    return map;
  }, [data.state.reservations]);

  const plansByCell = useMemo(() => {
    const map = new Map<string, Plan[]>();
    for (const p of data.state.plans) {
      if (p.cancelled) continue;
      const cellKey = `${p.kilnId}:${p.rail}:${p.date}`;
      const list = map.get(cellKey);
      if (list) list.push(p);
      else map.set(cellKey, [p]);
    }
    return map;
  }, [data.state.plans]);

  const activeRoundByRail = useMemo(() => {
    const map = new Map<string, (typeof data.state.rounds)[number]>();
    for (const r of data.state.rounds) {
      if (!r.unloadedAt) map.set(`${r.kilnId}:${r.rail}`, r);
    }
    return map;
  }, [data.state.rounds]);

  const reservedByRail = useMemo(() => {
    const map = new Map<string, Reservation[]>();
    for (const r of data.state.reservations) {
      if (r.status !== 'reserved') continue;
      const rk = `${r.kilnId}:${r.rail}`;
      const list = map.get(rk);
      if (list) list.push(r);
      else map.set(rk, [r]);
    }
    return map;
  }, [data.state.reservations]);

  const readySources = useMemo(
    () => data.sources.filter((s) => s.available > 0 && matchesQuery(s.sourceId)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.sources, query, sourceMap],
  );

  const toEntry = (sourceId: string, pieces: number, extra: Partial<RailDisplayEntry> = {}): RailDisplayEntry => {
    const src = sourceMap.get(sourceId);
    return {
      sourceId,
      reference: src?.reference ?? sourceId,
      name: src?.name ?? '',
      color: src?.color ?? '',
      stage: src?.stage,
      intendedColor: src?.intendedColor,
      pieces,
      rate: src?.rate ?? 0,
      colorTempMin: src?.colorTempMin ?? null,
      colorTempMax: src?.colorTempMax ?? null,
      atmosphere: src?.atmosphere ?? null,
      ...extra,
    };
  };

  return (
    <div className="kiln-planner">
      <Section
        title={`งานรอเผาพร้อมจัดลงราง (${readySources.length} รายการ)`}
        action={
          <button
            type="button"
            className="button secondary kiln-sm-btn"
            onClick={() => setShowReadyQueue((v) => !v)}
          >
            {showReadyQueue ? 'ซ่อนคิวรอเผา' : 'แสดงคิวรอเผา'}
          </button>
        }
      >
        {showReadyQueue ? (
          readySources.length > 0 ? (
            <div className="kiln-ready-strip">
              {readySources.map((s) => {
                const sqm = s.rate > 0 ? s.available / s.rate : 0;
                return (
                  <div key={s.sourceId} className="kiln-ready-chip">
                    <div className="kiln-ready-chip-main">
                      <span className="badge neutral">{s.code}</span>
                      {isBisqueSource(s) ? (
                        <span className="badge bisque-badge">เผาบรีส รอบ 1</span>
                      ) : null}
                      <strong>{s.reference}</strong>
                      <span>{s.name}</span>
                      <span className="kiln-ready-meta">
                        {formatSourceStageLabel(s)}
                        {isBisqueSource(s) && s.intendedColor ? ` (รอชุบ: ${s.intendedColor})` : ''}
                        {!isBisqueSource(s) ? ` · ${formatColorTemp(s.colorTempMin, s.colorTempMax)}` : ''}
                        {s.atmosphere ? ` · ${s.atmosphere}` : ''} · พร้อม{' '}
                        <strong className="kiln-num">{qty(s.available)} แผ่น</strong>
                        {s.rate > 0 ? ` (${formatSqm(sqm)} ตร.ม.)` : ''}
                      </span>
                    </div>
                    {canFire && activeKilns.length > 0 ? (
                      <button
                        type="button"
                        className="button secondary kiln-sm-btn"
                        onClick={() =>
                          setCellTarget({
                            kilnId: activeKilns[0].id,
                            rail: 1,
                            date: todayIso,
                            initialSourceId: s.sourceId,
                          })
                        }
                      >
                        + จองราง
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="helper">ยังไม่มีงานรอเผาที่มียอดพร้อมเหลือ (ยังสามารถจองแผนล่วงหน้าได้จากตารางด้านล่าง)</p>
          )
        ) : null}
      </Section>

      <Section
        title="ตารางจองรางรถรายวัน (7 วัน)"
        action={
          <div className="kiln-week-nav">
            <button type="button" className="button secondary kiln-sm-btn" onClick={() => setWeekStart((d) => shiftIsoDate(d, -7))}>
              ← สัปดาห์ก่อน
            </button>
            <button type="button" className="button secondary kiln-sm-btn" onClick={() => setWeekStart(todayIso)}>
              วันนี้
            </button>
            <button type="button" className="button secondary kiln-sm-btn" onClick={() => setWeekStart((d) => shiftIsoDate(d, 7))}>
              สัปดาห์ถัดไป →
            </button>
          </div>
        }
      >
        <div className="kiln-planner-toolbar">
          <Field
            label="ค้นหาออเดอร์ / สินค้า / สี"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="พิมพ์รหัสออเดอร์ ชื่อกระเบื้อง หรือสี…"
          />
          {canFire && activeKilns.length > 0 ? (
            <button
              type="button"
              className="button primary"
              onClick={() => setCellTarget({ kilnId: activeKilns[0].id, rail: 1, date: todayIso })}
            >
              + จองรางเข้าเตา
            </button>
          ) : null}
        </div>

        <div className="kiln-booking-scroll">
          <table className="kiln-booking-table">
            <thead>
              <tr>
                <th className="kiln-sticky-col">เตา / รางรถ</th>
                {days.map((col) => (
                  <th key={col.iso} className={col.iso === todayIso ? 'is-today' : undefined}>
                    <span>{col.weekday}</span>
                    <strong>{col.shortDate}</strong>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {activeKilns.flatMap((kiln) => {
                const status = getKilnStatus(kiln, data.state.rounds);
                return [1, 2].map((rail) => {
                  const railKey = `${kiln.id}:${rail}`;
                  const activeRound = activeRoundByRail.get(railKey);
                  const reservedList = reservedByRail.get(railKey) ?? [];
                  return (
                    <tr key={railKey}>
                      <th className="kiln-sticky-col">
                        <div className="kiln-row-label">
                          <strong>
                            {kiln.name} · ราง {rail}
                          </strong>
                          <small>{formatSqm(kiln.capacitySqm)} ตร.ม.</small>
                          {status === 'paused' ? (
                            <span className="kiln-pill kiln-pill-yellow">หยุดเช็ก</span>
                          ) : activeRound ? (
                            <span className="kiln-pill kiln-pill-gray">กำลังเผา</span>
                          ) : null}
                        </div>
                      </th>
                      {days.map((col) => {
                        const cellKey = `${kiln.id}:${rail}:${col.iso}`;
                        const cellPlans = (plansByCell.get(cellKey) ?? []).filter((p) => matchesQuery(p.sourceId));
                        const isToday = col.iso === todayIso;
                        const showFiringHere = isToday && Boolean(activeRound);
                        const entries = showFiringHere && activeRound
                          ? activeRound.loads.map((l) => toEntry(l.sourceId, l.pieces, { loadId: l.id }))
                          : cellPlans.map((p) => toEntry(p.sourceId, p.pieces, { planId: p.id }));
                        const analysis = analyzeRailItems(entries, kiln.capacitySqm);
                        const hasWarn = analysis.warnings.length > 0;
                        const hasReserved = isToday && reservedList.length > 0 && !showFiringHere;

                        return (
                          <td key={col.iso} className={isToday ? 'is-today' : undefined}>
                            <button
                              type="button"
                              className={`kiln-cell-btn${showFiringHere ? ' is-firing' : cellPlans.length > 0 ? ' is-booked' : ''}${hasWarn ? ' has-warning' : ''}`}
                              onClick={() => setCellTarget({ kilnId: kiln.id, rail, date: col.iso })}
                            >
                              {showFiringHere ? (
                                <div className="kiln-cell-content">
                                  <span className="kiln-pill kiln-pill-gray">กำลังเผา</span>
                                  <strong className="kiln-num">
                                    {formatSqm(analysis.totalSqm)} / {formatSqm(kiln.capacitySqm)} ตร.ม.
                                  </strong>
                                  <small>
                                    {analysis.tempLabels.join(' / ') || (entries.some((e) => isBisqueSource(e)) ? 'เผาบรีส รอบ 1' : 'ไม่เคลือบ (เผาตรง)')}
                                  </small>
                                </div>
                              ) : cellPlans.length > 0 ? (
                                <div className="kiln-cell-content">
                                  <div className="kiln-cell-top">
                                    <strong className={`kiln-num${analysis.overCapacity ? ' is-over' : ''}`}>
                                      {formatSqm(analysis.totalSqm)}/{formatSqm(kiln.capacitySqm)} ตร.ม.
                                    </strong>
                                    {hasWarn ? <span className="kiln-warn-icon" title={analysis.warnings.join(' · ')}>⚠</span> : null}
                                  </div>
                                  <div className="kiln-cell-lines">
                                    {cellPlans.slice(0, 2).map((p) => {
                                      const src = sourceMap.get(p.sourceId);
                                      return (
                                        <span key={p.id} className="kiln-cell-line">
                                          {src?.reference ?? p.sourceId} · {formatSourceStageLabel(src ?? { sourceId: p.sourceId })} ({qty(p.pieces)})
                                        </span>
                                      );
                                    })}
                                    {cellPlans.length > 2 ? <span className="kiln-cell-more">+{cellPlans.length - 2} รายการ</span> : null}
                                  </div>
                                  <div className="kiln-cell-foot">
                                    {analysis.tempLabels.slice(0, 1).map((t) => (
                                      <span key={t} className="kiln-mini-tag">{t}</span>
                                    ))}
                                    {analysis.atmospheres.map((atm) => (
                                      <span key={atm} className="kiln-mini-tag">{atm}</span>
                                    ))}
                                    {hasReserved ? <span className="kiln-mini-tag is-reserved">กันของแล้ว</span> : null}
                                  </div>
                                </div>
                              ) : (
                                <span className="kiln-cell-empty">{canFire ? '+ จองราง' : 'ว่าง'}</span>
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                });
              })}
            </tbody>
          </table>
        </div>
      </Section>

      {activeTarget ? (
        <CellBookingModal
          data={data}
          target={activeTarget}
          kiln={kilnMap.get(activeTarget.kilnId) ?? activeKilns[0]}
          activeKilns={activeKilns}
          sourceMap={sourceMap}
          usedByPlan={usedByPlan}
          busy={busy}
          canFire={canFire}
          onMutate={onMutate}
          onEditPlan={(p) => setEditingPlan(p)}
          onMoveReservation={(r) => setMovingRes(r)}
          onStartFiring={(k, r) => {
            closeCell();
            onOpenStart(k, r);
          }}
          onClose={closeCell}
        />
      ) : null}

      {editingPlan ? (
        <EditPlanModal
          plan={editingPlan}
          hasReservations={(usedByPlan.get(editingPlan.id) ?? 0) > 0}
          activeKilns={activeKilns}
          busy={busy}
          onMutate={onMutate}
          onClose={() => setEditingPlan(null)}
        />
      ) : null}

      {movingRes ? (
        <MoveReservationModal
          reservation={movingRes}
          source={sourceMap.get(movingRes.sourceId)}
          activeKilns={activeKilns}
          busy={busy}
          onMutate={onMutate}
          onClose={() => setMovingRes(null)}
        />
      ) : null}
    </div>
  );
}

function CellBookingModal({
  data,
  target,
  kiln,
  activeKilns,
  sourceMap,
  usedByPlan,
  busy,
  canFire,
  onMutate,
  onEditPlan,
  onMoveReservation,
  onStartFiring,
  onClose,
}: {
  data: Data;
  target: CellTarget;
  kiln?: Kiln;
  activeKilns: Kiln[];
  sourceMap: Map<string, Source>;
  usedByPlan: Map<number, number>;
  busy: boolean;
  canFire: boolean;
  onMutate: (command: Command, successText: string) => Promise<boolean>;
  onEditPlan: (plan: Plan) => void;
  onMoveReservation: (res: Reservation) => void;
  onStartFiring: (kiln: Kiln, rail: number) => void;
  onClose: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { toast } = useAlert();
  const [selectedKilnId, setSelectedKilnId] = useState(target.kilnId);
  const [selectedRail, setSelectedRail] = useState(target.rail);
  const [selectedDate, setSelectedDate] = useState(target.date);
  const [sourceId, setSourceId] = useState(target.initialSourceId ?? data.sources[0]?.sourceId ?? '');
  const [unit, setUnit] = useState<'pieces' | 'sqm'>('pieces');
  const [inputValue, setInputValue] = useState('100');
  const [error, setError] = useState('');

  const currentKiln = activeKilns.find((k) => k.id === selectedKilnId) ?? kiln;
  const currentSource = sourceMap.get(sourceId);
  const convertedPieces = unit === 'sqm' ? Math.ceil(Number(inputValue || 0) * (currentSource?.rate ?? 0)) : Math.floor(Number(inputValue || 0));

  const cellPlans = data.state.plans.filter(
    (p) => !p.cancelled && p.kilnId === selectedKilnId && p.rail === selectedRail && p.date === selectedDate,
  );
  const railReservations = data.state.reservations.filter(
    (r) => r.kilnId === selectedKilnId && r.rail === selectedRail && r.status === 'reserved',
  );
  const activeRoundInKiln = data.state.rounds.find((r) => r.kilnId === selectedKilnId && !r.unloadedAt);
  const kilnStatus = currentKiln ? getKilnStatus(currentKiln, data.state.rounds) : 'disabled';

  const projectedEntries: RailDisplayEntry[] = [
    ...cellPlans.map((p) => {
      const s = sourceMap.get(p.sourceId);
      return {
        sourceId: p.sourceId, reference: s?.reference ?? p.sourceId, name: s?.name ?? '', color: s?.color ?? '',
        stage: s?.stage, intendedColor: s?.intendedColor,
        pieces: p.pieces, rate: s?.rate ?? 0, colorTempMin: s?.colorTempMin ?? null, colorTempMax: s?.colorTempMax ?? null, atmosphere: s?.atmosphere ?? null,
      };
    }),
    ...(currentSource && convertedPieces > 0
      ? [{
          sourceId: currentSource.sourceId, reference: currentSource.reference, name: currentSource.name, color: currentSource.color,
          stage: currentSource.stage, intendedColor: currentSource.intendedColor,
          pieces: convertedPieces, rate: currentSource.rate, colorTempMin: currentSource.colorTempMin ?? null, colorTempMax: currentSource.colorTempMax ?? null, atmosphere: currentSource.atmosphere ?? null,
        }]
      : []),
  ];
  const projectedAnalysis = analyzeRailItems(projectedEntries, currentKiln?.capacitySqm ?? 30);

  return (
    <Modal
      title={`จัดการจองราง · ${currentKiln?.name ?? `เตา ${selectedKilnId}`} ราง ${selectedRail} · ${formatThaiDate(selectedDate)}`}
      size="lg"
      busy={busy}
      onClose={onClose}
    >
      <div className="modal-body kiln-modal-stack">
        {error ? <InlineAlert tone="error" {...splitAlertCopy(error, 'จองรางไม่สำเร็จ')} /> : null}

        {cellPlans.length > 0 ? (
          <div className="kiln-round-recap">
            <div className="kiln-round-recap-head">
              <strong>แผนที่จองไว้ในช่องนี้ ({cellPlans.length} รายการ)</strong>
              {canFire && currentKiln && kilnStatus === 'available' && !activeRoundInKiln ? (
                <button
                  type="button"
                  className="button primary kiln-sm-btn"
                  disabled={busy}
                  onClick={() => onStartFiring(currentKiln, selectedRail)}
                >
                  เข้าเตา {currentKiln.id}/{selectedRail}
                </button>
              ) : null}
            </div>
            <div className="kiln-booked-list">
              {cellPlans.map((p) => {
                const s = sourceMap.get(p.sourceId);
                const used = usedByPlan.get(p.id) ?? 0;
                const remaining = p.pieces - used;
                const hasLoaded = data.state.reservations.some((r) => r.planId === p.id && r.status === 'loaded');
                return (
                  <div key={p.id} className="kiln-booked-item">
                    <div>
                      <strong>{s?.reference ?? p.sourceId}</strong> · {s?.name} ({formatSourceStageLabel(s ?? { sourceId: p.sourceId })})
                      {s && isBisqueSource(s) && s.intendedColor ? (
                        <span className="kiln-pill kiln-pill-bisque" style={{ marginLeft: 6 }}>รอชุบ: {s.intendedColor}</span>
                      ) : null}
                      <p className="helper">
                        แผน {qty(p.pieces)} แผ่น ({s?.rate ? `${formatSqm(p.pieces / s.rate)} ตร.ม.` : 'ยังไม่มีอัตรา'}) ·
                        เตรียม/เข้าเผาแล้ว {qty(used)} · ของพร้อมเหลือ {qty(s?.available ?? 0)}
                        {s && !isBisqueSource(s) ? ` · ${formatColorTemp(s.colorTempMin, s.colorTempMax)}` : ''}
                        {s?.atmosphere ? ` · ${s.atmosphere}` : ''}
                      </p>
                    </div>
                    {canFire ? (
                      <div className="kiln-booked-actions">
                        {remaining > 0 && (s?.available ?? 0) > 0 && !activeRoundInKiln ? (
                          <button
                            type="button"
                            className="button secondary kiln-sm-btn"
                            disabled={busy}
                            onClick={() =>
                              void onMutate(
                                { op: 'reserve', planId: p.id, pieces: Math.min(remaining, s!.available) },
                                `กันของเตรียมลงราง ${selectedKilnId}/${selectedRail} แล้ว`,
                              )
                            }
                          >
                            เตรียมลงราง ({qty(Math.min(remaining, s!.available))})
                          </button>
                        ) : null}
                        <button type="button" className="button secondary kiln-sm-btn" disabled={busy} onClick={() => onEditPlan(p)}>
                          แก้แผน
                        </button>
                        {!hasLoaded ? (
                          <button
                            type="button"
                            className="button danger-soft kiln-sm-btn"
                            disabled={busy}
                            onClick={() => void onMutate({ op: 'plan-cancel', planId: p.id }, 'ยกเลิกแผนและคืนยอดเตรียมแล้ว')}
                          >
                            ยกเลิก
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {railReservations.length > 0 ? (
          <div className="kiln-round-recap">
            <strong>ของที่กันเตรียมไว้บนราง {selectedKilnId}/{selectedRail}</strong>
            <div className="kiln-booked-list">
              {railReservations.map((r) => {
                const s = sourceMap.get(r.sourceId);
                return (
                  <div key={r.id} className="kiln-booked-item">
                    <div>
                      <strong>{s?.reference ?? r.sourceId}</strong> · {formatSourceStageLabel(s ?? { sourceId: r.sourceId })} —{' '}
                      <strong className="kiln-num">{qty(r.pieces)} แผ่น</strong>
                    </div>
                    {canFire ? (
                      <div className="kiln-booked-actions">
                        <button type="button" className="button secondary kiln-sm-btn" disabled={busy} onClick={() => onMoveReservation(r)}>
                          แบ่ง/ย้ายราง
                        </button>
                        <button
                          type="button"
                          className="button danger-soft kiln-sm-btn"
                          disabled={busy}
                          onClick={() => void onMutate({ op: 'cancel', reservationId: r.id }, 'ยกเลิกของเตรียมและคืนยอดแล้ว')}
                        >
                          คืนยอด
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {canFire ? (
          <form
            ref={formRef}
            className="kiln-add-plan-form"
            onSubmit={async (event) => {
              event.preventDefault();
              setError('');
              try {
                if (!sourceId) throw new Error('กรุณาเลือกงานต้นทาง');
                const numInput = Number(inputValue);
                if (!Number.isFinite(numInput) || numInput <= 0) throw new Error('กรุณาระบุปริมาณให้มากกว่า 0');
                const pieces = unit === 'sqm' ? Math.ceil(numInput * (currentSource?.rate ?? 0)) : Math.floor(numInput);
                if (pieces <= 0) throw new Error('จำนวนแผ่นต้องมากกว่า 0');
                const ok = await onMutate(
                  {
                    op: 'plan',
                    sourceId,
                    kilnId: selectedKilnId,
                    rail: selectedRail,
                    date: selectedDate,
                    unit,
                    input: unit === 'pieces' ? pieces : numInput,
                    pieces,
                  },
                  `จองราง ${selectedKilnId}/${selectedRail} วันที่ ${formatThaiDate(selectedDate)} แล้ว`,
                );
                if (ok) setInputValue('100');
              } catch (cause) {
                const msg = cause instanceof Error ? cause.message : 'จองรางไม่สำเร็จ';
                setError(msg);
                scrollFormToAlert(formRef.current);
                toast.error('จองรางไม่สำเร็จ', msg);
              }
            }}
          >
            <h4>เพิ่มรายการจองลงช่องนี้</h4>
            <div className="kiln-form-grid-3">
              <Choice
                label="เตา"
                name="kilnId"
                value={selectedKilnId}
                onChange={(v) => setSelectedKilnId(Number(v))}
                options={activeKilns.map((k) => ({ value: k.id, label: `${k.name} (${formatSqm(k.capacitySqm)} ตร.ม.)` }))}
              />
              <Choice
                label="รางรถ"
                name="rail"
                value={selectedRail}
                onChange={(v) => setSelectedRail(Number(v))}
                options={[
                  { value: 1, label: 'ราง 1' },
                  { value: 2, label: 'ราง 2' },
                ]}
              />
              <Field
                label="วันที่ตั้งใจเผา"
                name="date"
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                required
              />
            </div>

            <Choice
              label="งานต้นทาง (งานชุบ / เผาบรีส รอบ 1 / ไม่เคลือบ / งานซ่อม)"
              name="sourceId"
              value={sourceId}
              onChange={setSourceId}
              options={data.sources.map((s) => {
                const stageLabel = formatSourceStageLabel(s);
                const detail = isBisqueSource(s)
                  ? (s.intendedColor ? `รอชุบ: ${s.intendedColor}` : 'รอบ 1')
                  : `${formatColorTemp(s.colorTempMin, s.colorTempMax)}${s.atmosphere ? ` ${s.atmosphere}` : ''}`;
                return {
                  value: s.sourceId,
                  label: `[${s.code}] ${s.reference} · ${s.name} · ${stageLabel} (${detail}) · พร้อม ${qty(s.available)}`,
                };
              })}
            />

            <div className="kiln-form-grid-2">
              <Choice
                label="หน่วยกรอก"
                name="unit"
                value={unit}
                onChange={(v) => setUnit(v === 'sqm' ? 'sqm' : 'pieces')}
                options={[
                  { value: 'pieces', label: 'แผ่น' },
                  { value: 'sqm', label: 'ตารางเมตร (ตร.ม.)' },
                ]}
              />
              <Field
                label={unit === 'sqm' ? 'พื้นที่ (ตร.ม.)' : 'จำนวน (แผ่น)'}
                name="input"
                type="number"
                min={unit === 'sqm' ? '0.001' : '1'}
                step={unit === 'sqm' ? 'any' : '1'}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                required
              />
            </div>

            <p className="helper">
              คำนวณเป็น <strong className="kiln-num">{qty(Math.max(0, convertedPieces))} แผ่น</strong> · อัตรา{' '}
              {currentSource?.rate ? `${qty(currentSource.rate)} แผ่น/ตร.ม.` : 'ยังไม่กำหนด'} · ของพร้อมจริง{' '}
              <strong className="kiln-num">{qty(currentSource?.available ?? 0)} แผ่น</strong>
              {currentSource?.atmosphere ? ` · ${ATMOSPHERE_LABELS[currentSource.atmosphere]}` : ''}
            </p>

            {projectedAnalysis.warnings.length > 0 ? (
              <InlineAlert
                tone="warning"
                title="คำเตือนราง (ยังจองได้)"
                detail={projectedAnalysis.warnings.join(' · ')}
              />
            ) : null}

            <div className="kiln-inline-submit">
              <button type="submit" className="button primary" disabled={busy || data.sources.length === 0}>
                {busy ? 'กำลังบันทึก…' : '+ เพิ่มรายการจองลงราง'}
              </button>
            </div>
          </form>
        ) : null}
      </div>
      <div className="modal-foot">
        <button type="button" className="button secondary" onClick={onClose}>
          ปิด
        </button>
      </div>
    </Modal>
  );
}

function EditPlanModal({
  plan,
  hasReservations,
  activeKilns,
  busy,
  onMutate,
  onClose,
}: {
  plan: Plan;
  hasReservations: boolean;
  activeKilns: Kiln[];
  busy: boolean;
  onMutate: (command: Command, successText: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [kilnId, setKilnId] = useState(plan.kilnId);
  const [rail, setRail] = useState(plan.rail);
  const [date, setDate] = useState(plan.date);
  const [pieces, setPieces] = useState(String(plan.pieces));

  return (
    <Modal title={`แก้ไขแผน #${plan.id}`} size="md" busy={busy} onClose={onClose}>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const ok = await onMutate(
            { op: 'plan-edit', planId: plan.id, kilnId, rail, date, pieces: Number(pieces) },
            `แก้ไขแผน #${plan.id} แล้ว`,
          );
          if (ok) onClose();
        }}
      >
        <div className="modal-body kiln-modal-stack">
          {hasReservations ? (
            <InlineAlert
              tone="info"
              title="แผนนี้มีรายการเตรียมหรือเข้าเผาแล้ว"
              detail="ไม่สามารถเปลี่ยนเตา/รางในแผนได้ ให้ใช้ปุ่ม “แบ่ง/ย้ายราง” ที่รายการเตรียมแทน"
            />
          ) : (
            <div className="kiln-form-grid-2">
              <Choice
                label="เตา"
                name="kilnId"
                value={kilnId}
                onChange={(v) => setKilnId(Number(v))}
                options={activeKilns.map((k) => ({ value: k.id, label: k.name }))}
              />
              <Choice
                label="รางรถ"
                name="rail"
                value={rail}
                onChange={(v) => setRail(Number(v))}
                options={[
                  { value: 1, label: 'ราง 1' },
                  { value: 2, label: 'ราง 2' },
                ]}
              />
            </div>
          )}
          <Field label="วันที่ตั้งใจเผา" name="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          <Field label="จำนวนแผน (แผ่น)" name="pieces" type="number" min={1} step={1} value={pieces} onChange={(e) => setPieces(e.target.value)} required />
        </div>
        <div className="modal-foot">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
            ยกเลิก
          </button>
          <button type="submit" className="button primary" disabled={busy}>
            {busy ? 'กำลังบันทึก…' : 'บันทึกการแก้ไข'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function MoveReservationModal({
  reservation,
  source,
  activeKilns,
  busy,
  onMutate,
  onClose,
}: {
  reservation: Reservation;
  source?: Source;
  activeKilns: Kiln[];
  busy: boolean;
  onMutate: (command: Command, successText: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [kilnId, setKilnId] = useState(reservation.kilnId);
  const [rail, setRail] = useState(reservation.rail === 1 ? 2 : 1);
  const [pieces, setPieces] = useState(String(reservation.pieces));

  return (
    <Modal title={`แบ่ง/ย้ายของเตรียม #${reservation.id}`} size="md" busy={busy} onClose={onClose}>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const ok = await onMutate(
            { op: 'move', reservationId: reservation.id, kilnId, rail, pieces: Number(pieces) },
            `ย้ายของเตรียมไปราง ${kilnId}/${rail} แล้ว`,
          );
          if (ok) onClose();
        }}
      >
        <div className="modal-body kiln-modal-stack">
          <p>
            <strong>{source?.reference ?? reservation.sourceId}</strong> · ยอดเตรียมปัจจุบัน {qty(reservation.pieces)} แผ่น
          </p>
          <div className="kiln-form-grid-2">
            <Choice
              label="เตาปลายทาง"
              name="kilnId"
              value={kilnId}
              onChange={(v) => setKilnId(Number(v))}
              options={activeKilns.map((k) => ({ value: k.id, label: k.name }))}
            />
            <Choice
              label="รางปลายทาง"
              name="rail"
              value={rail}
              onChange={(v) => setRail(Number(v))}
              options={[
                { value: 1, label: 'ราง 1' },
                { value: 2, label: 'ราง 2' },
              ]}
            />
          </div>
          <Field
            label="จำนวนที่ย้าย (แผ่น)"
            name="pieces"
            type="number"
            min={1}
            max={reservation.pieces}
            step={1}
            value={pieces}
            onChange={(e) => setPieces(e.target.value)}
            required
          />
        </div>
        <div className="modal-foot">
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>
            ยกเลิก
          </button>
          <button type="submit" className="button primary" disabled={busy}>
            {busy ? 'กำลังบันทึก…' : 'ยืนยันย้ายราง'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
