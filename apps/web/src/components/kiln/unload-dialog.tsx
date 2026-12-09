"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import type { BisqueUnloadResult, Kiln, Round, UnloadColorResult, UnloadOverall } from '../../../../api/src/kiln-prototype/model';
import { splitAlertCopy } from '../../lib/alerts';
import {
  analyzeRailItems,
  fileToBase64,
  formatSourceStageLabel,
  formatSqm,
  isBisqueSource,
  MAX_UNLOAD_IMAGES,
  UNLOAD_COLOR_LABELS,
  UNLOAD_OVERALL_LABELS,
  validateUploadFiles,
  type SourceLike,
} from '../../lib/kiln';
import { InlineAlert } from '../alert/inline-alert';
import { scrollFormToAlert, useAlert } from '../alert/provider';
import { Field } from '../fields';
import { FireTimeInput } from '../kiln-prototype/forms';
import { type Command, dateTime, fireAtField, qty } from '../kiln-prototype/types';
import { Modal } from '../pressing/shared';

interface DraftImage {
  id: string;
  file: File;
  previewUrl: string;
}

const OVERALL_CHOICES: UnloadOverall[] = ['good', 'fair', 'issue'];
const COLOR_CHOICES: UnloadColorResult[] = ['match', 'slight', 'mismatch'];
const FORM_SCOPE = 'kiln-unload-form';

export function UnloadDialog({
  kiln,
  round,
  sourceMap,
  busy,
  onSubmit,
  onClose,
}: {
  kiln: Kiln;
  round: Round;
  sourceMap: Map<string, SourceLike>;
  busy: boolean;
  onSubmit: (command: Command) => Promise<boolean>;
  onClose: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const { toast, clearToasts } = useAlert();
  const [overall, setOverall] = useState<UnloadOverall | ''>('');
  const [colorResult, setColorResult] = useState<UnloadColorResult | ''>('');
  const [note, setNote] = useState('');
  const [images, setImages] = useState<DraftImage[]>([]);
  const [error, setError] = useState('');
  const imagesRef = useRef<DraftImage[]>([]);
  imagesRef.current = images;

  useEffect(() => {
    return () => {
      clearToasts(FORM_SCOPE);
      for (const item of imagesRef.current) URL.revokeObjectURL(item.previewUrl);
    };
  }, [clearToasts]);

  const entries = useMemo(() => round.loads.map((l) => {
    const src = sourceMap.get(l.sourceId);
    return {
      sourceId: l.sourceId,
      reference: src?.reference ?? l.sourceId,
      name: src?.name ?? '',
      color: src?.color ?? '',
      stage: src?.stage,
      intendedColor: src?.intendedColor,
      pieces: l.pieces,
      rate: src?.rate ?? 0,
      colorTempMin: src?.colorTempMin ?? null,
      colorTempMax: src?.colorTempMax ?? null,
      atmosphere: src?.atmosphere ?? null,
      loadId: l.id,
    };
  }), [round.loads, sourceMap]);

  const bisqueEntries = useMemo(() => entries.filter((e) => isBisqueSource(e)), [entries]);
  const hasBisque = bisqueEntries.length > 0;
  const isBisqueOnly = hasBisque && bisqueEntries.length === entries.length;

  const [bisqueCounts, setBisqueCounts] = useState<Record<number, { good: string; waste: string }>>(() => {
    const initial: Record<number, { good: string; waste: string }> = {};
    for (const l of round.loads) {
      if (l.sourceId.startsWith('bisque:')) {
        initial[l.id] = { good: String(l.pieces), waste: '0' };
      }
    }
    return initial;
  });

  const analysis = analyzeRailItems(entries, kiln.capacitySqm);

  const updateBisqueCount = (loadId: number, totalPieces: number, field: 'good' | 'waste', raw: string) => {
    setBisqueCounts((prev) => {
      const current = prev[loadId] ?? { good: String(totalPieces), waste: '0' };
      const trimmed = raw.trim();
      if (/^\d+$/.test(trimmed)) {
        const val = Number(trimmed);
        if (val >= 0 && val <= totalPieces) {
          return {
            ...prev,
            [loadId]: field === 'good'
              ? { good: trimmed, waste: String(totalPieces - val) }
              : { good: String(totalPieces - val), waste: trimmed },
          };
        }
      }
      return { ...prev, [loadId]: { ...current, [field]: raw } };
    });
  };

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const selected = Array.from(fileList);
    const problem = validateUploadFiles(selected, images.length);
    if (problem) {
      setError(problem);
      toast.error('เลือกรูปภาพไม่สำเร็จ', problem, { scope: FORM_SCOPE });
      return;
    }
    setError('');
    const next = selected.map((file) => ({
      id: crypto.randomUUID(),
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setImages((prev) => [...prev, ...next]);
  };

  const removeImage = (id: string) => {
    setImages((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const close = () => {
    clearToasts(FORM_SCOPE);
    onClose();
  };

  return (
    <Modal
      title={`ยืนยันเอาออกและสรุปผล · ${kiln.name} ราง ${round.rail} (รอบ #${round.id})`}
      size="lg"
      busy={busy}
      guardDismissal
      onClose={close}
    >
      <form
        ref={formRef}
        onSubmit={async (event) => {
          event.preventDefault();
          setError('');
          clearToasts(FORM_SCOPE);
          try {
            if (!overall) throw new Error('กรุณาเลือกผลรวมการเผา (ดี / พอใช้ / มีปัญหา)');
            if (!isBisqueOnly && !colorResult) throw new Error('กรุณาเลือกสภาพสีหลังเผา');
            const bisqueResults: BisqueUnloadResult[] = [];
            for (const entry of bisqueEntries) {
              const loadId = entry.loadId!;
              const pair = bisqueCounts[loadId] ?? { good: String(entry.pieces), waste: '0' };
              const good = Number(pair.good.trim());
              const waste = Number(pair.waste.trim());
              if (!/^\d+$/.test(pair.good.trim()) || !/^\d+$/.test(pair.waste.trim()) || good < 0 || waste < 0) {
                throw new Error(`กรุณากรอกยอดแผ่นบรีสดีและเสียของ ${entry.reference} เป็นจำนวนเต็มที่ไม่ติดลบ`);
              }
              if (good + waste !== entry.pieces) {
                throw new Error(`ยอดบรีสดี + เสียของ ${entry.reference} ต้องรวมได้ ${qty(entry.pieces)} แผ่น`);
              }
              bisqueResults.push({ loadId, goodPieces: good, wastePieces: waste });
            }
            const at = fireAtField(new FormData(event.currentTarget));
            const encodedImages = await Promise.all(
              images.map(async (item) => ({
                data: await fileToBase64(item.file),
                contentType: item.file.type,
              })),
            );
            const ok = await onSubmit({
              op: 'unload-summary',
              roundId: round.id,
              at,
              overall,
              ...(isBisqueOnly ? {} : { colorResult }),
              ...(hasBisque ? { bisqueResults } : {}),
              note: note.trim(),
              images: encodedImages,
            });
            if (ok) close();
          } catch (cause) {
            const msg = cause instanceof Error ? cause.message : 'ไม่สามารถบันทึกผลหลังเผาได้';
            setError(msg);
            scrollFormToAlert(formRef.current);
            const copy = splitAlertCopy(msg, 'บันทึกผลหลังเผาไม่สำเร็จ');
            toast.error(copy.title, copy.detail, { scope: FORM_SCOPE });
          }
        }}
      >
        <div className="modal-body kiln-modal-stack">
          {error ? <InlineAlert tone="error" {...splitAlertCopy(error, 'กรุณาตรวจข้อมูล')} /> : null}

          <div className="kiln-round-recap">
            <div className="kiln-round-recap-head">
              <strong>รายการกระเบื้องในราง {kiln.id}/{round.rail}</strong>
              <span>
                เข้าเตา {dateTime(round.startedAt)} · รวม {qty(analysis.totalPieces)} แผ่น ({formatSqm(analysis.totalSqm)} ตร.ม.)
              </span>
            </div>
            <ul className="kiln-mini-list">
              {entries.map((entry) => (
                <li key={entry.loadId}>
                  <strong>{entry.reference}</strong> · {entry.name} · {formatSourceStageLabel(entry)}
                  {isBisqueSource(entry) && entry.intendedColor ? ` (รอชุบ: ${entry.intendedColor})` : ''} —{' '}
                  <span className="kiln-num">{qty(entry.pieces)} แผ่น</span>
                </li>
              ))}
            </ul>
          </div>

          <FireTimeInput label="วัน–เวลาเอาออกจากเตาจริง (เวลาไทย)" />

          {hasBisque ? (
            <div className="bisque-unload-section">
              <div className="bisque-unload-head">
                <strong>ผลเผาบรีส (รอบ 1) — ส่งต่อไปงานชุบเคลือบ</strong>
                <span className="badge bisque-badge">ยังไม่เปิดใบ QC</span>
              </div>
              <p className="helper">
                ระบุจำนวนแผ่นบรีสดีและแผ่นแตก/เสีย (ค่าเริ่มต้นถือว่าดีทั้งหมดและปรับยอดให้สมดุลอัตโนมัติ) แผ่นบรีสดีจะเข้าคิวงานชุบเคลือบทันที
              </p>
              <div className="bisque-unload-list">
                {bisqueEntries.map((entry) => {
                  const loadId = entry.loadId!;
                  const pair = bisqueCounts[loadId] ?? { good: String(entry.pieces), waste: '0' };
                  const goodNum = /^\d+$/.test(pair.good.trim()) ? Number(pair.good.trim()) : -1;
                  const wasteNum = /^\d+$/.test(pair.waste.trim()) ? Number(pair.waste.trim()) : -1;
                  const valid = goodNum >= 0 && wasteNum >= 0 && goodNum + wasteNum === entry.pieces;
                  return (
                    <div key={loadId} className={`bisque-unload-card${valid ? '' : ' is-invalid'}`}>
                      <div className="bisque-unload-card-head">
                        <div>
                          <strong>{entry.reference}</strong> · {entry.name}
                          {entry.intendedColor ? <span className="subtext">รอชุบสี: {entry.intendedColor}</span> : null}
                        </div>
                        <span className="kiln-num">เข้าเตา {qty(entry.pieces)} แผ่น</span>
                      </div>
                      <div className="form-grid">
                        <Field
                          label="แผ่นบรีสดี (พร้อมชุบ)"
                          name={`bisque_good_${loadId}`}
                          type="number"
                          min={0}
                          max={entry.pieces}
                          step={1}
                          value={pair.good}
                          onChange={(e) => updateBisqueCount(loadId, entry.pieces, 'good', e.target.value)}
                          required
                        />
                        <Field
                          label="แผ่นบรีสแตก/เสีย"
                          name={`bisque_waste_${loadId}`}
                          type="number"
                          min={0}
                          max={entry.pieces}
                          step={1}
                          value={pair.waste}
                          onChange={(e) => updateBisqueCount(loadId, entry.pieces, 'waste', e.target.value)}
                          required
                        />
                      </div>
                      {!valid ? (
                        <p className="helper" role="alert">
                          ยอดบรีสดี + เสียต้องรวมได้ {qty(entry.pieces)} แผ่นพอดี
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <fieldset className="kiln-radio-group">
            <legend>1. ออกมาดีไหม? (จำเป็น)</legend>
            <div className="kiln-radio-cards">
              {OVERALL_CHOICES.map((value) => (
                <label key={value} className={`kiln-radio-card${overall === value ? ' is-selected' : ''}`}>
                  <input
                    type="radio"
                    name="overall"
                    value={value}
                    checked={overall === value}
                    onChange={() => setOverall(value)}
                  />
                  <span>{UNLOAD_OVERALL_LABELS[value]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {!isBisqueOnly ? (
            <fieldset className="kiln-radio-group">
              <legend>2. สีเป็นยังไง? (จำเป็น)</legend>
              <div className="kiln-radio-cards">
                {COLOR_CHOICES.map((value) => (
                  <label key={value} className={`kiln-radio-card${colorResult === value ? ' is-selected' : ''}`}>
                    <input
                      type="radio"
                      name="colorResult"
                      value={value}
                      checked={colorResult === value}
                      onChange={() => setColorResult(value)}
                    />
                    <span>{UNLOAD_COLOR_LABELS[value]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}

          <Field
            label="หมายเหตุเพิ่มเติม (ไม่บังคับ)"
            name="note"
            maxLength={250}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="เช่น เฉดสีเข้มกว่าตัวอย่างเล็กน้อย หรือมุมรางด้านในสุกดี"
          />

          <div className="kiln-upload-box">
            <div className="kiln-upload-head">
              <div>
                <strong>3. รูปภาพหลังเผา (ไม่บังคับ · สูงสุด {MAX_UNLOAD_IMAGES} รูป)</strong>
                <p className="helper">รองรับ JPEG, PNG, WebP ไม่เกิน 8 MiB/รูป ระบบบีบอัดเก็บในฐานข้อมูลและส่งให้หน้า QC เปิดดูได้ทันที</p>
              </div>
              {images.length < MAX_UNLOAD_IMAGES ? (
                <label className="button secondary kiln-file-trigger">
                  + เลือกรูปภาพ ({images.length}/{MAX_UNLOAD_IMAGES})
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    disabled={busy}
                    onChange={(event) => {
                      handleFiles(event.target.files);
                      event.target.value = '';
                    }}
                  />
                </label>
              ) : null}
            </div>
            {images.length > 0 ? (
              <div className="kiln-upload-previews">
                {images.map((item, idx) => (
                  <div key={item.id} className="kiln-upload-preview">
                    <img src={item.previewUrl} alt={`ตัวอย่างรูปที่ ${idx + 1}`} />
                    <button
                      type="button"
                      className="button danger-soft kiln-remove-img"
                      disabled={busy}
                      onClick={() => removeImage(item.id)}
                    >
                      ลบ
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <div className="modal-foot modal-foot-split">
          <span className="modal-foot-hint">
            {isBisqueOnly
              ? 'บันทึกแล้วเตาจะกลับเป็นสีเขียว และส่งแผ่นบรีสดีเข้าคิว งานชุบเคลือบ ทันที (ยังไม่เปิดใบ QC)'
              : hasBisque
                ? 'บันทึกแล้วเตาจะกลับเป็นสีเขียว ส่งแผ่นบรีสดีไปงานชุบเคลือบ และส่งงานเผาเคลือบไปหน้า QC ทันที'
                : 'บันทึกแล้วเตาจะกลับเป็นสีเขียว และส่งคิวไปหน้า ตรวจสอบคุณภาพ(QC) ทันที'}
          </span>
          <div className="modal-foot-actions">
            <button type="button" className="button secondary" disabled={busy} onClick={close}>
              ยกเลิก
            </button>
            <button type="submit" className="button primary" disabled={busy}>
              {busy
                ? 'กำลังบันทึก…'
                : isBisqueOnly
                  ? 'ยืนยันเอาออกและส่งต่อไปงานชุบเคลือบ'
                  : hasBisque
                    ? 'ยืนยันเอาออกและส่งต่อไปชุบ/QC'
                    : 'ยืนยันเอาออกและส่งต่อไป QC'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
