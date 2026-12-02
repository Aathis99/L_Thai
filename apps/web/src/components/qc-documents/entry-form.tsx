"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import type { QcDocument, QcDocumentEntry, QcReport, QcWorker } from '../../../../api/src/qc-documents/types';
import { symptomNames } from '../../../../api/src/qc-documents/types';
import { splitAlertCopy } from '../../lib/alerts';
import { filterQcSymptoms, symptomDisplayLabel } from '../../lib/qc-ui';
import { InlineAlert } from '../alert/inline-alert';
import { scrollFormToAlert, useAlert } from '../alert/provider';
import { Field } from '../fields';
import { FireTimeInput } from '../kiln-prototype/forms';
import { type Command, qty } from '../kiln-prototype/types';
import { Modal } from '../pressing/shared';
import { localQcTime, qcErrorMessage, readQcAt } from './helpers';

const formScope = 'qc-entry-form';

interface DefectDraft {
  name: string;
  pieces: number;
}

interface LoadDraft {
  aPlus: number;
  underfired: number;
  touchup: number;
  defects: DefectDraft[];
}

export default function EntryForm({
  document: doc,
  report,
  unloadedAt,
  workers,
  entry,
  busy,
  error,
  stale = false,
  onSave,
  onClose,
  onReload,
  refreshed = false,
}: {
  document: QcDocument;
  report?: QcReport;
  unloadedAt: string;
  workers: QcWorker[];
  entry?: QcDocumentEntry;
  busy: boolean;
  error: string;
  stale?: boolean;
  onSave: (command: Command, confirmNow?: boolean) => Promise<boolean>;
  onClose: () => void;
  onReload: () => Promise<void>;
  refreshed?: boolean;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { toast, clearToasts } = useAlert();
  const [localError, setLocalError] = useState('');
  const [workerQuery, setWorkerQuery] = useState('');
  const [selectedWorkers, setSelectedWorkers] = useState<number[]>(() => entry?.workers.map((w) => w.id) ?? []);
  const [note, setNote] = useState(entry?.note ?? '');
  const [reason, setReason] = useState('');

  const correcting = entry?.status === 'confirmed';
  const loads = useMemo(
    () => (correcting ? doc.loads.filter((l) => entry.lines.some((x) => x.loadId === l.id)) : doc.loads),
    [correcting, doc.loads, entry],
  );

  const allSymptoms = useMemo(
    () => [
      ...symptomNames,
      ...new Set(entry?.lines.flatMap((l) => l.defects.filter((d) => !symptomNames.includes(d.name)).map((d) => d.name)) ?? []),
    ],
    [entry],
  );

  const workerChoices = useMemo(
    () => [
      ...workers.filter((w) => w.active),
      ...(entry?.workers.filter((w) => !workers.some((current) => current.id === w.id && current.active)) ?? []),
    ],
    [workers, entry],
  );

  const filteredWorkers = useMemo(() => {
    const q = workerQuery.trim().toLowerCase();
    if (!q) return workerChoices;
    return workerChoices.filter((w) => `${w.code} ${w.name}`.toLowerCase().includes(q));
  }, [workerChoices, workerQuery]);

  // Compute input & already-confirmed totals per load so user sees live remaining count
  const loadStats = useMemo(() => {
    const map = new Map<number, { input: number; confirmedOther: number }>();
    for (const src of report?.sources ?? []) {
      map.set(src.id, { input: src.pieces ?? 0, confirmedOther: 0 });
    }
    for (const confirmedEntry of report?.entries ?? []) {
      if (correcting && entry && confirmedEntry.id === entry.id) continue;
      for (const line of confirmedEntry.lines) {
        const cur = map.get(line.loadId);
        if (!cur) continue;
        cur.confirmedOther += line.counts['A+'] + line.counts.waste + line.counts.underfired + line.counts.touchup;
      }
    }
    return map;
  }, [report, correcting, entry]);

  const [drafts, setDrafts] = useState<Record<number, LoadDraft>>(() => {
    const initial: Record<number, LoadDraft> = {};
    for (const load of loads) {
      const existing = entry?.lines.find((l) => l.loadId === load.id);
      initial[load.id] = {
        aPlus: existing?.counts['A+'] ?? 0,
        underfired: existing?.counts.underfired ?? 0,
        touchup: existing?.counts.touchup ?? 0,
        defects: existing?.defects.map((d) => ({ name: d.name, pieces: d.pieces })) ?? [],
      };
    }
    return initial;
  });

  const [symptomQueryByLoad, setSymptomQueryByLoad] = useState<Record<number, string>>({});
  const [showAllByLoad, setShowAllByLoad] = useState<Record<number, boolean>>({});
  const [customNameByLoad, setCustomNameByLoad] = useState<Record<number, string>>({});

  useEffect(() => () => clearToasts(formScope), [clearToasts]);
  useEffect(() => {
    if (!error) return;
    scrollFormToAlert(formRef.current);
    const copy = splitAlertCopy(error, 'บันทึกผลคัดไม่ผ่าน');
    if (stale) toast.warning(copy.title, copy.detail, { scope: formScope });
    else toast.error(copy.title, copy.detail, { scope: formScope });
  }, [error, stale, toast]);

  const close = () => {
    clearToasts(formScope);
    onClose();
  };

  const updateLoad = (loadId: number, updater: (prev: LoadDraft) => LoadDraft) => {
    setDrafts((prev) => ({ ...prev, [loadId]: updater(prev[loadId] ?? { aPlus: 0, underfired: 0, touchup: 0, defects: [] }) }));
  };

  const toggleSymptom = (loadId: number, name: string) => {
    updateLoad(loadId, (prev) => {
      const exists = prev.defects.some((d) => d.name === name);
      return {
        ...prev,
        defects: exists ? prev.defects.filter((d) => d.name !== name) : [...prev.defects, { name, pieces: 1 }],
      };
    });
  };

  const addCustomSymptom = (loadId: number) => {
    const raw = (customNameByLoad[loadId] ?? '').trim();
    if (!raw) return;
    updateLoad(loadId, (prev) => {
      if (prev.defects.some((d) => d.name === raw)) return prev;
      return { ...prev, defects: [...prev.defects, { name: raw, pieces: 1 }] };
    });
    setCustomNameByLoad((prev) => ({ ...prev, [loadId]: '' }));
  };

  const submitEntry = async (confirmNow: boolean) => {
    if (!formRef.current) return;
    setLocalError('');
    clearToasts(formScope);
    try {
      const form = new FormData(formRef.current);
      const at = readQcAt(form, unloadedAt);
      if ((confirmNow || correcting) && selectedWorkers.length === 0) {
        throw new Error('กรุณาเลือกผู้คัดจริงอย่างน้อย 1 คนก่อนยืนยัน');
      }
      if (correcting && !reason.trim()) {
        throw new Error('กรุณาระบุเหตุผลการแก้ไข');
      }

      const lines = loads
        .map((load) => {
          const d = drafts[load.id] ?? { aPlus: 0, underfired: 0, touchup: 0, defects: [] };
          const cleanedDefects = d.defects
            .map((item) => ({ name: item.name.trim(), pieces: Math.floor(item.pieces) }))
            .filter((item) => item.pieces > 0);
          for (const item of cleanedDefects) {
            if (!item.name) throw new Error('กรุณาระบุชื่ออาการเสียให้ครบ');
          }
          return {
            loadId: load.id,
            counts: {
              'A+': Math.max(0, Math.floor(d.aPlus)),
              underfired: Math.max(0, Math.floor(d.underfired)),
              touchup: Math.max(0, Math.floor(d.touchup)),
            },
            defects: cleanedDefects,
          };
        })
        .filter(
          (line) =>
            correcting ||
            line.counts['A+'] + line.counts.underfired + line.counts.touchup + line.defects.reduce((s, d) => s + d.pieces, 0) > 0,
        );

      if (lines.length === 0) {
        throw new Error('กรุณากรอกจำนวนที่คัดอย่างน้อย 1 แผ่น');
      }

      const ok = await onSave(
        {
          op: correcting ? 'qc-document-correct' : 'qc-draft-save',
          documentId: doc.id,
          ...(entry ? { entryId: entry.id } : {}),
          at,
          workerIds: selectedWorkers,
          note: note.trim(),
          reason: reason.trim(),
          lines,
        },
        confirmNow,
      );
      if (ok) close();
    } catch (cause) {
      const message = qcErrorMessage(cause instanceof Error ? cause.message : 'บันทึกผลคัดไม่ผ่าน');
      setLocalError(message);
      scrollFormToAlert(formRef.current);
      const copy = splitAlertCopy(message, 'บันทึกผลคัดไม่ผ่าน');
      toast.error(copy.title, copy.detail, { scope: formScope });
    }
  };

  const activeError = localError || error;
  const activeTone = !localError && stale ? 'warning' : 'error';

  return (
    <Modal
      title={correcting ? 'แก้ผลคัดที่ยืนยันแล้ว' : entry ? 'แก้ผลคัดร่าง' : 'บันทึกผลคัดคุณภาพ'}
      busy={busy}
      guardDismissal
      size="lg"
      onClose={close}
    >
      <form
        ref={formRef}
        onSubmit={(event) => {
          event.preventDefault();
          void submitEntry(!correcting);
        }}
      >
        <div className="modal-body kiln-modal-stack">
          {activeError ? (
            <InlineAlert
              tone={activeTone}
              {...splitAlertCopy(activeError, 'บันทึกผลคัดไม่ผ่าน')}
              action={
                error ? (
                  <button type="button" className="button secondary" disabled={busy} onClick={() => void onReload()}>
                    โหลดล่าสุดและตรวจทาน
                  </button>
                ) : undefined
              }
            />
          ) : null}
          {refreshed ? (
            <InlineAlert tone="info" title="เปิดค่าล่าสุดที่มีผู้แก้ไขแล้ว" detail="กรุณาตรวจทานและกรอกใหม่ก่อนบันทึก" />
          ) : null}

          <FireTimeInput label="วัน–เวลาที่คัดจริง (เวลาไทย)" value={localQcTime(entry?.at || undefined)} />

          {/* Searchable 2-column worker checkboxes */}
          <fieldset className="qc-picker-box">
            <legend>ผู้คัดจริง (เลือกแล้ว {selectedWorkers.length} คน)</legend>
            <input
              type="search"
              className="qc-search-input"
              placeholder="ค้นหารหัสหรือชื่อพนักงานคัด…"
              value={workerQuery}
              onChange={(e) => setWorkerQuery(e.target.value)}
            />
            <div className="qc-worker-grid">
              {filteredWorkers.map((w) => {
                const checked = selectedWorkers.includes(w.id);
                return (
                  <label key={w.id} className={`qc-worker-chip${checked ? ' is-selected' : ''}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setSelectedWorkers((prev) =>
                          e.target.checked ? [...prev, w.id] : prev.filter((id) => id !== w.id),
                        );
                      }}
                    />
                    <span>
                      <strong>{w.code}</strong> · {w.name}
                      {!w.active ? ' (เดิม)' : ''}
                    </span>
                  </label>
                );
              })}
            </div>
            {filteredWorkers.length === 0 ? <p className="helper">ไม่พบพนักงานที่ตรงกับคำค้นหา</p> : null}
          </fieldset>

          {/* Per-load counts + Chip Picker for 23 defects */}
          {loads.map((load) => {
            const d = drafts[load.id] ?? { aPlus: 0, underfired: 0, touchup: 0, defects: [] };
            const stats = loadStats.get(load.id) ?? { input: load.pieces ?? 0, confirmedOther: 0 };
            const availableForThisEntry = Math.max(0, stats.input - stats.confirmedOther);
            const wasteSum = d.defects.reduce((s, item) => s + Math.max(0, Math.floor(item.pieces || 0)), 0);
            const enteredSum = Math.max(0, d.aPlus) + Math.max(0, d.underfired) + Math.max(0, d.touchup) + wasteSum;
            const remaining = availableForThisEntry - enteredSum;

            const q = symptomQueryByLoad[load.id] ?? '';
            const showAll = showAllByLoad[load.id] ?? false;
            const visiblePalette = filterQcSymptoms(allSymptoms, q, showAll);
            const selectedNames = new Set(d.defects.map((item) => item.name));

            return (
              <section key={load.id} className="qc-load-card">
                <header className="qc-load-card-head">
                  <div>
                    <strong>
                      {load.reference} · {load.code}
                    </strong>
                    <span className="helper"> (รายการเข้าเตา #{load.id})</span>
                  </div>
                  <button
                    type="button"
                    className="button secondary kiln-sm-btn"
                    onClick={() => {
                      const fill = Math.max(0, availableForThisEntry - d.underfired - d.touchup - wasteSum);
                      updateLoad(load.id, (prev) => ({ ...prev, aPlus: fill }));
                    }}
                  >
                    ใส่ที่เหลือทั้งหมดเป็น A+ ({qty(Math.max(0, availableForThisEntry - d.underfired - d.touchup - wasteSum))} แผ่น)
                  </button>
                </header>

                <div className="qc-live-bar">
                  <span>เข้าเตา <strong className="kiln-num">{qty(stats.input)}</strong></span>
                  <span>คัดแล้วก่อนหน้า <strong className="kiln-num">{qty(stats.confirmedOther)}</strong></span>
                  <span>คัดครั้งนี้ <strong className="kiln-num">{qty(enteredSum)}</strong> (เสีย {qty(wasteSum)})</span>
                  <span className={remaining < 0 ? 'qc-remain-over' : remaining === 0 ? 'qc-remain-done' : ''}>
                    เหลือยังไม่คัด <strong className="kiln-num">{qty(remaining)}</strong> แผ่น
                  </span>
                </div>

                <div className="kiln-form-grid-3">
                  <Field
                    label="A+ (ผ่านคุณภาพ)"
                    type="number"
                    min="0"
                    step="1"
                    value={d.aPlus || ''}
                    onChange={(e) => updateLoad(load.id, (prev) => ({ ...prev, aPlus: Math.max(0, parseInt(e.target.value || '0', 10) || 0) }))}
                  />
                  <Field
                    label="ไม่สุก → ส่งเข้าเตาใหม่"
                    type="number"
                    min="0"
                    step="1"
                    value={d.underfired || ''}
                    onChange={(e) => updateLoad(load.id, (prev) => ({ ...prev, underfired: Math.max(0, parseInt(e.target.value || '0', 10) || 0) }))}
                  />
                  <Field
                    label="แต้ม → ส่งเข้าเตาใหม่"
                    type="number"
                    min="0"
                    step="1"
                    value={d.touchup || ''}
                    onChange={(e) => updateLoad(load.id, (prev) => ({ ...prev, touchup: Math.max(0, parseInt(e.target.value || '0', 10) || 0) }))}
                  />
                </div>

                {/* Mode 1: Selected Defects + Chip Picker + Search */}
                <div className="qc-defect-section">
                  <div className="qc-defect-head">
                    <strong>อาการเสียที่พบ (เสียรวม {qty(wasteSum)} แผ่น)</strong>
                    <span className="helper">เลือกเฉพาะอาการที่เจอ · ตอนพิมพ์ใบ LT-PD-S-01 ออกครบ 23 อาการเหมือนเดิม</span>
                  </div>

                  {d.defects.length > 0 ? (
                    <div className="qc-selected-defects">
                      {d.defects.map((item, idx) => (
                        <div key={item.name} className="qc-defect-row">
                          <span className="qc-defect-name">{symptomDisplayLabel(item.name)}</span>
                          <div className="qc-defect-controls">
                            <input
                              type="number"
                              min={1}
                              step={1}
                              className="kiln-qty-input"
                              aria-label={`จำนวนแผ่นอาการ ${item.name}`}
                              value={item.pieces || ''}
                              onChange={(e) => {
                                const val = Math.max(0, parseInt(e.target.value || '0', 10) || 0);
                                updateLoad(load.id, (prev) => ({
                                  ...prev,
                                  defects: prev.defects.map((row, i) => (i === idx ? { ...row, pieces: val } : row)),
                                }));
                              }}
                            />
                            <span className="helper">แผ่น</span>
                            <button
                              type="button"
                              className="button danger-soft kiln-sm-btn"
                              onClick={() => toggleSymptom(load.id, item.name)}
                            >
                              ลบ
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="qc-defect-empty">ยังไม่มีอาการเสีย — จิ้มเลือกอาการด้านล่างถ้าพบแผ่นเสีย (ถ้าไม่มีปล่อยว่างได้)</p>
                  )}

                  <div className="qc-chip-toolbar">
                    <input
                      type="search"
                      className="qc-search-input"
                      placeholder="ค้นหาชื่ออาการเสีย (เช่น ร้าว, หัก, ฟอง, มุม…)"
                      value={q}
                      onChange={(e) => setSymptomQueryByLoad((prev) => ({ ...prev, [load.id]: e.target.value }))}
                    />
                    <button
                      type="button"
                      className="button secondary kiln-sm-btn"
                      onClick={() => setShowAllByLoad((prev) => ({ ...prev, [load.id]: !showAll }))}
                    >
                      {showAll ? 'ย่อเหลือ 8 อาการพบบ่อย' : `ดูครบทั้ง ${allSymptoms.length} อาการ`}
                    </button>
                  </div>

                  <div className="qc-chip-palette">
                    {visiblePalette.map((name) => {
                      const active = selectedNames.has(name);
                      return (
                        <button
                          key={name}
                          type="button"
                          aria-pressed={active}
                          className={`qc-symptom-chip${active ? ' is-active' : ''}`}
                          onClick={() => toggleSymptom(load.id, name)}
                        >
                          {active ? '✓ ' : '+ '}
                          {symptomDisplayLabel(name)}
                        </button>
                      );
                    })}
                    {visiblePalette.length === 0 ? (
                      <span className="helper">ไม่พบอาการที่ตรงกับคำค้นหา — พิมพ์เพิ่มด้านล่างได้</span>
                    ) : null}
                  </div>

                  <div className="qc-custom-symptom">
                    <input
                      type="text"
                      className="qc-search-input"
                      placeholder="อาการอื่นๆ นอกรายการ 23 ข้อ (ถ้ามี)…"
                      value={customNameByLoad[load.id] ?? ''}
                      onChange={(e) => setCustomNameByLoad((prev) => ({ ...prev, [load.id]: e.target.value }))}
                    />
                    <button
                      type="button"
                      className="button secondary kiln-sm-btn"
                      onClick={() => addCustomSymptom(load.id)}
                    >
                      + เพิ่มอาการเพิ่มเติม
                    </button>
                  </div>
                </div>
              </section>
            );
          })}

          <Field
            label="หมายเหตุ / อาการรอง (ไม่บังคับ · ไม่เกิน 250 ตัวอักษร)"
            name="note"
            maxLength={250}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          {correcting ? (
            <Field label="เหตุผลการแก้ไข" name="reason" required value={reason} onChange={(e) => setReason(e.target.value)} />
          ) : null}
        </div>

        <div className="modal-foot modal-foot-split">
          <span className="modal-foot-hint">
            {correcting
              ? 'การแก้ไขผลคัดที่ยืนยันแล้วจะบันทึกประวัติพร้อมเหตุผล'
              : 'หากข้อมูลครบแล้วกด “บันทึกและยืนยันทันที” เพื่อส่งยอด A+ ไปจัดสรรได้เลย'}
          </span>
          <div className="modal-foot-actions">
            <button type="button" className="button secondary" onClick={close} disabled={busy}>
              ยกเลิก
            </button>
            {correcting ? (
              <button type="submit" className="button warning" disabled={busy}>
                {busy ? 'กำลังบันทึก…' : 'บันทึกการแก้ไข'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="button secondary"
                  disabled={busy}
                  onClick={() => void submitEntry(false)}
                >
                  {busy ? 'กำลังบันทึก…' : 'บันทึกร่างไว้ก่อน'}
                </button>
                <button type="submit" className="button primary" disabled={busy}>
                  {busy ? 'กำลังบันทึก…' : 'บันทึกและยืนยันทันที'}
                </button>
              </>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
