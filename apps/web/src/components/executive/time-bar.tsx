"use client";

import { memo } from "react";
import { Clock24hField } from "../clock-24h";
import {
  EXECUTIVE_CLAYS,
  EXECUTIVE_PRESETS,
  formatExecutiveDateTime24h,
  type Clock24hValue,
  type ExecutiveClayFilter,
  type ExecutiveOverviewResponse,
  type ExecutivePreset,
} from "../../lib/executive";

interface TimeBarProps {
  preset: ExecutivePreset;
  clay: ExecutiveClayFilter;
  customFrom: Clock24hValue;
  customTo: Clock24hValue;
  rangeMeta: ExecutiveOverviewResponse["meta"]["range"] | null;
  loading: boolean;
  onPresetChange: (next: ExecutivePreset) => void;
  onShift: (direction: -1 | 1) => void;
  onClayChange: (next: ExecutiveClayFilter) => void;
  onCustomFromChange: (next: Clock24hValue) => void;
  onCustomToChange: (next: Clock24hValue) => void;
  onApplyCustom: () => void;
}

export const TimeBar = memo(function TimeBar({
  preset,
  clay,
  customFrom,
  customTo,
  rangeMeta,
  loading,
  onPresetChange,
  onShift,
  onClayChange,
  onCustomFromChange,
  onCustomToChange,
  onApplyCustom,
}: TimeBarProps) {
  return (
    <section className="exec-controls exec-glass-card" aria-label="ตัวเลือกช่วงวันเวลาและประเภทดิน">
      <div className="exec-controls-row">
        <div className="exec-preset-group" role="group" aria-label="ช่วงเวลาสรุป (24 ชม.)">
          {EXECUTIVE_PRESETS.map((item) => {
            const active = preset === item.key;
            return (
              <button
                key={item.key}
                type="button"
                className={active ? "exec-chip active" : "exec-chip"}
                aria-pressed={active}
                disabled={loading}
                onClick={() => onPresetChange(item.key)}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {preset !== "custom" ? (
          <div className="exec-step-group" role="group" aria-label="เลื่อนช่วงเวลา">
            <button
              type="button"
              className="button secondary exec-step-btn"
              disabled={loading}
              onClick={() => onShift(-1)}
              aria-label="ช่วงก่อนหน้า"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="15 18 9 12 15 6" />
              </svg>
              <span>ช่วงก่อนหน้า</span>
            </button>
            <button
              type="button"
              className="button secondary exec-step-btn"
              disabled={loading}
              onClick={() => onShift(1)}
              aria-label="ช่วงถัดไป"
            >
              <span>ช่วงถัดไป</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          </div>
        ) : null}
      </div>

      {preset === "custom" ? (
        <div className="exec-custom-range">
          <div className="exec-custom-grid">
            <Clock24hField
              label="ตั้งแต่"
              value={customFrom}
              onChange={onCustomFromChange}
              disabled={loading}
            />
            <Clock24hField
              label="ถึง"
              value={customTo}
              onChange={onCustomToChange}
              disabled={loading}
            />
          </div>
          <div className="exec-custom-actions">
            <button
              type="button"
              className="button primary"
              disabled={loading || !customFrom.date || !customTo.date}
              onClick={onApplyCustom}
            >
              ดูข้อมูลช่วงเวลานี้
            </button>
          </div>
        </div>
      ) : null}

      <div className="exec-controls-footer">
        <div className="exec-clay-group" role="group" aria-label="กรองตามประเภทดิน">
          <span className="exec-filter-label">ประเภทดิน:</span>
          {EXECUTIVE_CLAYS.map((item) => {
            const active = clay === item.key;
            return (
              <button
                key={item.key}
                type="button"
                className={active ? "exec-chip clay active" : "exec-chip clay"}
                aria-pressed={active}
                disabled={loading}
                onClick={() => onClayChange(item.key)}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {rangeMeta ? (
          <div className="exec-range-readout">
            <span>
              <strong>ช่วงที่ดู:</strong> {formatExecutiveDateTime24h(rangeMeta.from)} – {formatExecutiveDateTime24h(rangeMeta.to)}
            </span>
            <span className="exec-range-prev">
              เทียบกับ: {formatExecutiveDateTime24h(rangeMeta.previousFrom)} – {formatExecutiveDateTime24h(rangeMeta.previousTo)}
            </span>
          </div>
        ) : null}
      </div>

      {rangeMeta?.timeMode === "intraday" ? (
        <div className="exec-intraday-note" role="status">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
          <span>
            โหมดละเอียดระดับชั่วโมง (24 ชม.): ขั้น <strong>งานปั๊ม</strong> และ <strong>งานชุบเคลือบ</strong> กรองตาม{" "}
            <strong>เวลาที่บันทึกรายการ</strong> (เนื่องจากหน้างานบันทึกเป็นวันที่ทำงาน)
          </span>
        </div>
      ) : null}
    </section>
  );
});
