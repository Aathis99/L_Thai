"use client";

import { useMemo, useState } from 'react';
import type { Kiln, Round } from '../../../../api/src/kiln-prototype/model';
import {
  analyzeRailItems,
  ATMOSPHERE_LABELS,
  formatSourceStageLabel,
  formatSqm,
  formatThaiDate,
  getKilnStatus,
  isBisqueSource,
  KILN_STATUS_META,
  partitionKilns,
  selectOverviewRailItems,
  type SourceLike,
} from '../../lib/kiln';
import { InlineAlert } from '../alert/inline-alert';
import { Field } from '../fields';
import { type Command, type Data, dateTime, qty } from '../kiln-prototype/types';
import { Modal, Section } from '../pressing/shared';

export function KilnOverview({
  data,
  todayIso,
  busy,
  canFire,
  canConfigure,
  onMutate,
  onOpenStart,
  onOpenUnload,
  onOpenPlannerCell,
  onOpenSettings,
}: {
  data: Data;
  todayIso: string;
  busy: boolean;
  canFire: boolean;
  canConfigure: boolean;
  onMutate: (command: Command, successText: string) => Promise<boolean>;
  onOpenStart: (kiln: Kiln, rail: number) => void;
  onOpenUnload: (kiln: Kiln, round: Round) => void;
  onOpenPlannerCell: (kilnId: number, rail: number, dateIso: string) => void;
  onOpenSettings: () => void;
}) {
  const [pauseTarget, setPauseTarget] = useState<Kiln | null>(null);
  const [pauseReason, setPauseReason] = useState('');

  const sourceMap = useMemo(
    () => new Map<string, SourceLike>(data.sources.map((s) => [s.sourceId, s])),
    [data.sources],
  );
  const { active: activeKilns, disabled: disabledKilns } = useMemo(
    () => partitionKilns(data.state.kilns),
    [data.state.kilns],
  );

  return (
    <div className="kiln-overview">
      <div className="kiln-legend" aria-label="คำอธิบายสีสถานะเตา">
        {(['available', 'firing', 'paused', 'disabled'] as const).map((status) => {
          const meta = KILN_STATUS_META[status];
          return (
            <span key={status} className={`kiln-status-badge kiln-status-${meta.tone}`}>
              <i className="kiln-status-dot" aria-hidden="true" />
              {meta.label}
            </span>
          );
        })}
      </div>

      <div className="kiln-board-grid">
        {activeKilns.map((kiln) => {
          const status = getKilnStatus(kiln, data.state.rounds);
          const meta = KILN_STATUS_META[status];
          const activeRoundInKiln = data.state.rounds.find((r) => r.kilnId === kiln.id && !r.unloadedAt);

          return (
            <article key={kiln.id} className={`kiln-card kiln-card-${meta.tone}`}>
              <header className="kiln-card-head">
                <div className="kiln-card-title">
                  <h3>{kiln.name}</h3>
                  <span className={`kiln-status-badge kiln-status-${meta.tone}`}>
                    <i className="kiln-status-dot" aria-hidden="true" />
                    {meta.label}
                  </span>
                </div>
                <div className="kiln-card-head-right">
                  <span className="kiln-cap-tag">
                    {formatSqm(kiln.capacitySqm)} ตร.ม./ราง · {kiln.rails} ราง
                  </span>
                  {canFire ? (
                    kiln.paused ? (
                      <button
                        type="button"
                        className="button primary kiln-sm-btn"
                        disabled={busy}
                        onClick={() => void onMutate({ op: 'kiln-resume', kilnId: kiln.id }, `ยกเลิกหยุดเช็ก ${kiln.name} แล้ว`)}
                      >
                        กลับมาใช้งาน
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="button warning kiln-sm-btn"
                        disabled={busy}
                        onClick={() => {
                          setPauseReason('');
                          setPauseTarget(kiln);
                        }}
                      >
                        หยุดเช็ก (เหลือง)
                      </button>
                    )
                  ) : null}
                </div>
              </header>

              {kiln.paused ? (
                <InlineAlert
                  tone="warning"
                  title={activeRoundInKiln ? 'พักตรวจเช็ก (ระหว่างกำลังเผา)' : 'หยุดเตาชั่วคราว / รอเช็กการเปลี่ยนแปลง'}
                  detail={`${kiln.paused.reason || 'ไม่ระบุเหตุผล'} · เริ่ม ${dateTime(kiln.paused.since)}${kiln.paused.by ? ` โดย ${kiln.paused.by}` : ''}`}
                />
              ) : null}

              <div className="kiln-rails-grid">
                {[1, 2].map((rail) => {
                  const sel = selectOverviewRailItems(data.state, sourceMap, kiln.id, rail, todayIso);
                  const analysis = analyzeRailItems(sel.entries, kiln.capacitySqm);
                  const pct = Math.min(100, (analysis.totalSqm / Math.max(1, kiln.capacitySqm)) * 100);
                  const isFiringRail = sel.mode === 'firing';
                  const round = isFiringRail
                    ? data.state.rounds.find((r) => r.id === sel.activeRound?.id)
                    : undefined;
                  const canStartThisRail =
                    canFire &&
                    status === 'available' &&
                    !activeRoundInKiln &&
                    (sel.mode === 'reserved' || sel.mode === 'today-plans' || sel.mode === 'future-preview');

                  const modeBadge =
                    sel.mode === 'firing'
                      ? 'อยู่ในเตา'
                      : sel.mode === 'reserved'
                        ? 'เตรียมลงรางแล้ว'
                        : sel.mode === 'today-plans'
                          ? 'แผนพร้อมเข้า'
                          : sel.mode === 'future-preview'
                            ? `แผน ${formatThaiDate(sel.dateLabel)}`
                            : 'ว่าง';

                  return (
                    <div key={rail} className={`kiln-rail-box${isFiringRail ? ' is-firing' : ''}`}>
                      <div className="kiln-rail-head">
                        <strong>
                          ราง {kiln.id}/{rail}
                        </strong>
                        <span className={`kiln-pill ${isFiringRail ? 'kiln-pill-gray' : sel.mode === 'empty' ? 'kiln-pill-neutral' : 'kiln-pill-green'}`}>
                          {modeBadge}
                        </span>
                      </div>

                      <div className="kiln-capacity-row">
                        <span>ความจุราง</span>
                        <strong className={`kiln-num${analysis.overCapacity ? ' is-over' : ''}`}>
                          {formatSqm(analysis.totalSqm)} / {formatSqm(kiln.capacitySqm)} ตร.ม.
                        </strong>
                      </div>
                      <div className="kiln-bar-track">
                        <div className={`kiln-bar-fill${analysis.overCapacity ? ' is-over' : ''}`} style={{ width: `${pct}%` }} />
                      </div>

                      {analysis.tempLabels.length > 0 || analysis.atmospheres.length > 0 ? (
                        <div className="kiln-pill-row">
                          {analysis.tempLabels.map((t) => (
                            <span key={t} className="kiln-pill kiln-pill-neutral">{t}</span>
                          ))}
                          {analysis.atmospheres.map((atm) => (
                            <span key={atm} className="kiln-pill kiln-pill-neutral">{ATMOSPHERE_LABELS[atm]}</span>
                          ))}
                        </div>
                      ) : null}

                      {analysis.warnings.length > 0 ? (
                        <p className="kiln-rail-warning" role="status">
                          ⚠ {analysis.warnings.join(' · ')}
                        </p>
                      ) : null}

                      {sel.entries.length > 0 ? (
                        <ul className="kiln-rail-items">
                          {sel.entries.map((entry, idx) => (
                            <li key={`${entry.sourceId}:${entry.planId ?? entry.reservationId ?? entry.loadId ?? idx}`}>
                              <span className="kiln-rail-item-name">
                                <strong>{entry.reference}</strong> ·{' '}
                                {isBisqueSource(entry) ? (
                                  <span className="kiln-pill kiln-pill-bisque">เผาบรีส รอบ 1</span>
                                ) : (
                                  formatSourceStageLabel(entry)
                                )}
                              </span>
                              <span className="kiln-num">{qty(entry.pieces)} แผ่น</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="kiln-empty-hint">ยังไม่มีงานบนรางนี้</p>
                      )}

                      {isFiringRail && round ? (
                        <p className="kiln-rail-time">รอบ #{round.id} · เข้าเตา {dateTime(round.startedAt)}</p>
                      ) : sel.upcomingPlanCount > 0 ? (
                        <p className="kiln-rail-time">มีแผนถัดไปอีก {sel.upcomingPlanCount} รายการ</p>
                      ) : null}

                      <div className="kiln-rail-actions">
                        {isFiringRail && round && canFire ? (
                          <button
                            type="button"
                            className="button primary kiln-sm-btn"
                            disabled={busy || Boolean(kiln.paused)}
                            title={kiln.paused ? 'กรุณากดกลับมาใช้งานก่อนยืนยันเอาออก' : undefined}
                            onClick={() => onOpenUnload(kiln, round)}
                          >
                            ยืนยันเอาออก + สรุปผล
                          </button>
                        ) : null}
                        {!isFiringRail && canStartThisRail ? (
                          <button
                            type="button"
                            className="button primary kiln-sm-btn"
                            disabled={busy}
                            onClick={() => onOpenStart(kiln, rail)}
                          >
                            เข้าเตา {kiln.id}/{rail}
                          </button>
                        ) : null}
                        {!isFiringRail ? (
                          <button
                            type="button"
                            className="button secondary kiln-sm-btn"
                            onClick={() => onOpenPlannerCell(kiln.id, rail, todayIso)}
                          >
                            {sel.mode === 'empty' ? '+ วางแผนลงราง' : 'จัดการแผนรางนี้'}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>

      {disabledKilns.length > 0 ? (
        <Section
          title="เตาที่ปิดใช้งาน"
          action={
            canConfigure ? (
              <button type="button" className="button secondary kiln-sm-btn" onClick={onOpenSettings}>
                จัดการเปิด/ปิดเตา
              </button>
            ) : null
          }
        >
          <div className="kiln-disabled-grid">
            {disabledKilns.map((kiln) => (
              <div key={kiln.id} className="kiln-disabled-card">
                <div>
                  <strong>{kiln.name}</strong>
                  <p className="helper">
                    ความจุ {formatSqm(kiln.capacitySqm)} ตร.ม./ราง · {kiln.rails} รางรถ · ซ่อนจากหน้าวางแผน
                  </p>
                </div>
                <span className="kiln-status-badge kiln-status-red">
                  <i className="kiln-status-dot" aria-hidden="true" />
                  ปิดเตาไม่ใช้งาน
                </span>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      {pauseTarget ? (
        <Modal
          title={`หยุดเตาชั่วคราว / เช็กการเปลี่ยนแปลง · ${pauseTarget.name}`}
          size="md"
          busy={busy}
          onClose={() => setPauseTarget(null)}
        >
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const ok = await onMutate(
                { op: 'kiln-pause', kilnId: pauseTarget.id, reason: pauseReason.trim() },
                `เปลี่ยนสถานะ ${pauseTarget.name} เป็นหยุดเช็ก (สีเหลือง) แล้ว`,
              );
              if (ok) setPauseTarget(null);
            }}
          >
            <div className="modal-body kiln-modal-stack">
              <InlineAlert
                tone="warning"
                title="เปลี่ยนสถานะเตาเป็นสีเหลือง"
                detail="ระหว่างหยุดเช็กจะล็อกการกดเข้าเตาและยืนยันเอาออกชั่วคราว แต่ยังวางแผนล่วงหน้าและเตรียมของรางนอกได้ตามปกติ"
              />
              <Field
                label="เหตุผลหรือจุดที่ต้องตรวจเช็ก (ไม่บังคับ)"
                name="reason"
                maxLength={250}
                value={pauseReason}
                onChange={(e) => setPauseReason(e.target.value)}
                placeholder="เช่น เช็กหัวแก๊ส / รอตรวจการเปลี่ยนแปลงแผน"
              />
            </div>
            <div className="modal-foot">
              <button type="button" className="button secondary" disabled={busy} onClick={() => setPauseTarget(null)}>
                ยกเลิก
              </button>
              <button type="submit" className="button warning" disabled={busy}>
                {busy ? 'กำลังบันทึก…' : 'ยืนยันหยุดเช็ก (เหลือง)'}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
