"use client";

import { useState } from 'react';
import type { UnloadSummary } from '../../../../api/src/kiln-prototype/model';
import { UNLOAD_COLOR_LABELS, UNLOAD_OVERALL_LABELS } from '../../lib/kiln';
import { dateTime, qty } from '../kiln-prototype/types';
import { Modal } from '../pressing/shared';

const OVERALL_TONE: Record<UnloadSummary['overall'], string> = {
  good: 'kiln-pill-green',
  fair: 'kiln-pill-yellow',
  issue: 'kiln-pill-red',
};

const COLOR_TONE: Record<UnloadSummary['colorResult'], string> = {
  match: 'kiln-pill-green',
  slight: 'kiln-pill-yellow',
  mismatch: 'kiln-pill-red',
};

export function UnloadSummaryCard({
  summary,
  roundId,
  startedAt,
  unloadedAt,
  compact = false,
  hideColorResult = false,
}: {
  summary?: UnloadSummary;
  roundId: number;
  startedAt?: string;
  unloadedAt?: string;
  compact?: boolean;
  hideColorResult?: boolean;
}) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  if (!summary) return null;

  const images = summary.imageIds ?? [];
  const activeImageId = lightboxIndex !== null ? images[lightboxIndex] : undefined;
  const bisqueResults = summary.bisqueResults ?? [];
  const bisqueGoodTotal = bisqueResults.reduce((sum, r) => sum + r.goodPieces, 0);
  const bisqueWasteTotal = bisqueResults.reduce((sum, r) => sum + r.wastePieces, 0);

  return (
    <div className={`kiln-summary-box${compact ? ' is-compact' : ''}`}>
      <div className="kiln-summary-head">
        <strong>ผลสรุปหลังเผา (รอบ #{roundId})</strong>
        <div className="kiln-pill-row">
          <span className={`kiln-pill ${OVERALL_TONE[summary.overall]}`}>
            ผลรวม: {UNLOAD_OVERALL_LABELS[summary.overall]}
          </span>
          {bisqueResults.length > 0 ? (
            <span className="kiln-pill kiln-pill-bisque">
              บรีสดี {qty(bisqueGoodTotal)} / เสีย {qty(bisqueWasteTotal)} แผ่น
            </span>
          ) : null}
          {!hideColorResult ? (
            <span className={`kiln-pill ${COLOR_TONE[summary.colorResult]}`}>
              สี: {UNLOAD_COLOR_LABELS[summary.colorResult]}
            </span>
          ) : null}
        </div>
      </div>

      {!compact ? (
        <p className="kiln-summary-meta">
          {startedAt ? `เข้าเตา ${dateTime(startedAt)} · ` : null}
          เอาออก {dateTime(unloadedAt ?? summary.recordedAt)}
          {summary.recordedBy ? ` · บันทึกโดย ${summary.recordedBy}` : null}
        </p>
      ) : null}

      {summary.note ? <p className="kiln-summary-note">หมายเหตุ: {summary.note}</p> : null}

      {images.length > 0 ? (
        <div className="kiln-photo-strip" aria-label={`รูปภาพหลังเผา รอบ ${roundId}`}>
          {images.map((imageId, index) => (
            <button
              key={imageId}
              type="button"
              className="kiln-photo-thumb"
              onClick={() => setLightboxIndex(index)}
              aria-label={`ดูรูปภาพหลังเผารูปที่ ${index + 1}`}
            >
              <img
                src={`/api/kiln/images/${imageId}`}
                alt={`ภาพหลังเผารอบ #${roundId} รูปที่ ${index + 1}`}
                loading="lazy"
                decoding="async"
              />
            </button>
          ))}
        </div>
      ) : null}

      {activeImageId !== undefined && lightboxIndex !== null ? (
        <Modal
          title={`ภาพหลังเผา รอบ #${roundId} (${lightboxIndex + 1}/${images.length})`}
          size="lg"
          onClose={() => setLightboxIndex(null)}
        >
          <div className="modal-body kiln-lightbox-body">
            <img
              className="kiln-lightbox-img"
              src={`/api/kiln/images/${activeImageId}`}
              alt={`ภาพหลังเผารอบ #${roundId} รูปที่ ${lightboxIndex + 1}`}
            />
          </div>
          <div className="modal-foot modal-foot-split">
            <span className="modal-foot-hint">
              ผลรวม: {UNLOAD_OVERALL_LABELS[summary.overall]} · สี: {UNLOAD_COLOR_LABELS[summary.colorResult]}
            </span>
            <div className="modal-foot-actions">
              {images.length > 1 ? (
                <>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => setLightboxIndex((i) => (i === null ? 0 : (i - 1 + images.length) % images.length))}
                  >
                    ก่อนหน้า
                  </button>
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => setLightboxIndex((i) => (i === null ? 0 : (i + 1) % images.length))}
                  >
                    ถัดไป
                  </button>
                </>
              ) : null}
              <button type="button" className="button primary" onClick={() => setLightboxIndex(null)}>
                ปิด
              </button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
