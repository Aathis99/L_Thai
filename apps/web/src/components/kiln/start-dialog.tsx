"use client";

import { useMemo, useRef, useState } from 'react';
import type { Kiln } from '../../../../api/src/kiln-prototype/model';
import { splitAlertCopy } from '../../lib/alerts';
import {
  analyzeRailItems,
  ATMOSPHERE_LABELS,
  formatColorTemp,
  formatSourceStageLabel,
  formatSqm,
  formatThaiDate,
  isBisqueSource,
  type RailDisplayEntry,
} from '../../lib/kiln';
import { InlineAlert } from '../alert/inline-alert';
import { scrollFormToAlert, useAlert } from '../alert/provider';
import { FireTimeInput } from '../kiln-prototype/forms';
import { type Command, type Data, type Source, fireAtField, qty } from '../kiln-prototype/types';
import { Modal } from '../pressing/shared';

const FORM_SCOPE = 'kiln-start-form';

export function StartFiringDialog({
  data,
  kiln,
  rail,
  todayIso,
  busy,
  onSubmit,
  onClose,
}: {
  data: Data;
  kiln: Kiln;
  rail: number;
  todayIso: string;
  busy: boolean;
  onSubmit: (command: Command) => Promise<boolean>;
  onClose: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { toast, clearToasts } = useAlert();
  const [error, setError] = useState('');

  const sourceMap = useMemo(() => new Map<string, Source>(data.sources.map((s) => [s.sourceId, s])), [data.sources]);

  const reservedOnRail = useMemo(
    () => data.state.reservations.filter((r) => r.kilnId === kiln.id && r.rail === rail && r.status === 'reserved'),
    [data.state.reservations, kiln.id, rail],
  );

  const openPlans = useMemo(() => {
    const usedByPlan = new Map<number, number>();
    for (const r of data.state.reservations) {
      if (r.status !== 'cancelled') usedByPlan.set(r.planId, (usedByPlan.get(r.planId) ?? 0) + r.pieces);
    }
    return data.state.plans
      .filter((p) => !p.cancelled && p.kilnId === kiln.id && p.rail === rail)
      .map((p) => {
        const remaining = p.pieces - (usedByPlan.get(p.id) ?? 0);
        const src = sourceMap.get(p.sourceId);
        return { plan: p, remaining, source: src };
      })
      .filter((item) => item.remaining > 0 && item.source)
      .sort((a, b) => a.plan.date.localeCompare(b.plan.date) || a.plan.id - b.plan.id);
  }, [data.state.plans, data.state.reservations, kiln.id, rail, sourceMap]);

  // Default: if no reserved items exist yet, pre-select due plans (<= today) up to available stock
  const [selectedPlans, setSelectedPlans] = useState<Record<number, number>>(() => {
    if (reservedOnRail.length > 0) return {};
    const initial: Record<number, number> = {};
    const leftBySource = new Map<string, number>();
    for (const { plan, remaining, source } of openPlans) {
      if (plan.date > todayIso || !source) continue;
      const left = leftBySource.get(plan.sourceId) ?? source.available;
      const take = Math.min(remaining, Math.max(0, left));
      if (take > 0) {
        initial[plan.id] = take;
        leftBySource.set(plan.sourceId, left - take);
      }
    }
    return initial;
  });

  const previewEntries: RailDisplayEntry[] = useMemo(() => {
    const list: RailDisplayEntry[] = [];
    for (const r of reservedOnRail) {
      const src = sourceMap.get(r.sourceId);
      list.push({
        sourceId: r.sourceId,
        reference: src?.reference ?? r.sourceId,
        name: src?.name ?? '',
        color: src?.color ?? '',
        stage: src?.stage,
        intendedColor: src?.intendedColor,
        pieces: r.pieces,
        rate: src?.rate ?? 0,
        colorTempMin: src?.colorTempMin ?? null,
        colorTempMax: src?.colorTempMax ?? null,
        atmosphere: src?.atmosphere ?? null,
        reservationId: r.id,
      });
    }
    for (const { plan, source } of openPlans) {
      const picked = selectedPlans[plan.id] ?? 0;
      if (picked <= 0 || !source) continue;
      list.push({
        sourceId: plan.sourceId,
        reference: source.reference,
        name: source.name,
        color: source.color,
        stage: source.stage,
        intendedColor: source.intendedColor,
        pieces: picked,
        rate: source.rate,
        colorTempMin: source.colorTempMin ?? null,
        colorTempMax: source.colorTempMax ?? null,
        atmosphere: source.atmosphere ?? null,
        planId: plan.id,
      });
    }
    return list;
  }, [reservedOnRail, openPlans, selectedPlans, sourceMap]);

  const analysis = useMemo(() => analyzeRailItems(previewEntries, kiln.capacitySqm), [previewEntries, kiln.capacitySqm]);

  const close = () => {
    clearToasts(FORM_SCOPE);
    onClose();
  };

  return (
    <Modal title={`เข้าเตาเผา · ${kiln.name} ราง ${rail}`} size="lg" busy={busy} guardDismissal onClose={close}>
      <form
        ref={formRef}
        onSubmit={async (event) => {
          event.preventDefault();
          setError('');
          clearToasts(FORM_SCOPE);
          try {
            const at = fireAtField(new FormData(event.currentTarget));
            const planLoads = Object.entries(selectedPlans)
              .map(([planId, pieces]) => ({ planId: Number(planId), pieces: Number(pieces) }))
              .filter((item) => item.pieces > 0);
            if (reservedOnRail.length === 0 && planLoads.length === 0) {
              throw new Error('กรุณาเลือกอย่างน้อย 1 รายการเพื่อเข้าเตา');
            }
            const ok = await onSubmit({
              op: 'start',
              kilnId: kiln.id,
              rail,
              at,
              ...(planLoads.length > 0 ? { planLoads } : {}),
            });
            if (ok) close();
          } catch (cause) {
            const msg = cause instanceof Error ? cause.message : 'ไม่สามารถเริ่มเข้าเตาได้';
            setError(msg);
            scrollFormToAlert(formRef.current);
            const copy = splitAlertCopy(msg, 'เข้าเตาไม่สำเร็จ');
            toast.error(copy.title, copy.detail, { scope: FORM_SCOPE });
          }
        }}
      >
        <div className="modal-body kiln-modal-stack">
          {error ? <InlineAlert tone="error" {...splitAlertCopy(error, 'เข้าเตาไม่สำเร็จ')} /> : null}

          <FireTimeInput label="วัน–เวลาเข้าเตา (เวลาไทย)" />

          {reservedOnRail.length > 0 ? (
            <div className="kiln-round-recap">
              <strong>ของที่เตรียมกันไว้บนราง {kiln.id}/{rail} (นำเข้าเตาทั้งหมด)</strong>
              <ul className="kiln-mini-list">
                {reservedOnRail.map((r) => {
                  const src = sourceMap.get(r.sourceId);
                  return (
                    <li key={r.id}>
                      <strong>{src?.reference ?? r.sourceId}</strong> · {src?.name} · {formatSourceStageLabel(src ?? { sourceId: r.sourceId })} —{' '}
                      <span className="kiln-num">{qty(r.pieces)} แผ่น</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          {openPlans.length > 0 ? (
            <div className="kiln-plan-picker">
              <strong>เลือกแผนบนราง {kiln.id}/{rail} เพื่อนำเข้าเตารอบนี้</strong>
              <p className="helper">ระบบจะกันยอดจริงและนำเข้าเตาพร้อมกันทันที สามารถปรับจำนวนแผ่นได้ไม่เกินยอดแผนและยอดพร้อมจริง</p>
              <div className="kiln-plan-pick-list">
                {openPlans.map(({ plan, remaining, source }) => {
                  if (!source) return null;
                  const checked = (selectedPlans[plan.id] ?? 0) > 0;
                  const maxLoadable = Math.min(remaining, source.available);
                  return (
                    <div key={plan.id} className={`kiln-plan-pick-row${checked ? ' is-checked' : ''}`}>
                      <label className="check-line">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={maxLoadable <= 0}
                          onChange={(e) => {
                            setSelectedPlans((prev) => {
                              const next = { ...prev };
                              if (e.target.checked) next[plan.id] = maxLoadable;
                              else delete next[plan.id];
                              return next;
                            });
                          }}
                        />
                        <span>
                          <strong>{source.reference}</strong> · {source.name} ({formatSourceStageLabel(source)})
                          {isBisqueSource(source) && source.intendedColor ? (
                            <span className="kiln-pill kiln-pill-bisque" style={{ marginLeft: 6 }}>รอชุบ: {source.intendedColor}</span>
                          ) : null}
                          <small className="kiln-inline-sub">
                            วันที่แผน {formatThaiDate(plan.date)}
                            {!isBisqueSource(source) ? ` · ${formatColorTemp(source.colorTempMin, source.colorTempMax)}` : ''}
                            {source.atmosphere ? ` · ${ATMOSPHERE_LABELS[source.atmosphere]}` : ''} · เหลือแผน {qty(remaining)} · ของพร้อม {qty(source.available)} แผ่น
                          </small>
                        </span>
                      </label>
                      {checked ? (
                        <input
                          type="number"
                          className="kiln-qty-input"
                          min={1}
                          max={maxLoadable}
                          step={1}
                          aria-label={`จำนวนเข้าเตาแผน #${plan.id}`}
                          value={selectedPlans[plan.id] ?? ''}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setSelectedPlans((prev) => ({ ...prev, [plan.id]: Number.isFinite(val) ? Math.max(0, Math.floor(val)) : 0 }));
                          }}
                        />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="kiln-capacity-summary">
            <div className="kiln-capacity-row">
              <span>ความจุรางที่จะเข้าเตา</span>
              <strong className={`kiln-num${analysis.overCapacity ? ' is-over' : ''}`}>
                {formatSqm(analysis.totalSqm)} / {formatSqm(kiln.capacitySqm)} ตร.ม. ({qty(analysis.totalPieces)} แผ่น)
              </strong>
            </div>
            <div className="kiln-bar-track">
              <div
                className={`kiln-bar-fill${analysis.overCapacity ? ' is-over' : ''}`}
                style={{ width: `${Math.min(100, (analysis.totalSqm / Math.max(1, kiln.capacitySqm)) * 100)}%` }}
              />
            </div>
            {analysis.tempLabels.length > 0 || analysis.atmospheres.length > 0 ? (
              <div className="kiln-pill-row">
                {analysis.tempLabels.map((label) => (
                  <span key={label} className="kiln-pill kiln-pill-neutral">{label}</span>
                ))}
                {analysis.atmospheres.map((atm) => (
                  <span key={atm} className="kiln-pill kiln-pill-neutral">{ATMOSPHERE_LABELS[atm]}</span>
                ))}
              </div>
            ) : null}
          </div>

          {analysis.warnings.length > 0 ? (
            <InlineAlert
              tone="warning"
              title="แจ้งเตือนเงื่อนไขราง (ยังสามารถยืนยันเข้าเตาได้)"
              detail={analysis.warnings.join(' · ')}
            />
          ) : null}
        </div>

        <div className="modal-foot modal-foot-split">
          <span className="modal-foot-hint">เมื่อเข้าเตาแล้ว สถานะ {kiln.name} จะเปลี่ยนเป็นสีเทา (กำลังเข้าเตาเผา)</span>
          <div className="modal-foot-actions">
            <button type="button" className="button secondary" disabled={busy} onClick={close}>
              ยกเลิก
            </button>
            <button type="submit" className="button primary" disabled={busy || analysis.totalPieces <= 0}>
              {busy ? 'กำลังบันทึก…' : `ยืนยันเข้าเตา ${kiln.id}/${rail}`}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
