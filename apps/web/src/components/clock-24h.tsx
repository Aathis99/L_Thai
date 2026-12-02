"use client";

import { split24hLocal, type Clock24hParts } from "../lib/stock";
import { Field } from "./fields";

const HOURS_24 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

export function Clock24hField({
  label,
  value,
  onChange,
  disabled = false,
  hiddenName,
}: {
  label: string;
  value: Clock24hParts;
  onChange: (next: Clock24hParts) => void;
  disabled?: boolean;
  hiddenName?: string;
}) {
  return (
    <div className="clock-box">
      <div className="clock-head">
        <span className="clock-label">{label} (24 ชม.)</span>
        <div className="clock-actions">
          <button
            type="button"
            className="button secondary"
            disabled={disabled}
            onClick={() => onChange(split24hLocal())}
          >
            เวลาปัจจุบัน
          </button>
        </div>
      </div>
      <div className="clock-grid">
        <Field
          label="วันที่"
          type="date"
          required
          disabled={disabled}
          value={value.date}
          onChange={(event) => onChange({ ...value, date: event.target.value })}
        />
        <label className="field">
          <span>ชม. (00–23)</span>
          <select
            required
            disabled={disabled}
            value={value.hour}
            onChange={(event) => onChange({ ...value, hour: event.target.value })}
          >
            {HOURS_24.map((h) => (
              <option key={h} value={h}>{h}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>นาที (00–59)</span>
          <select
            required
            disabled={disabled}
            value={value.minute}
            onChange={(event) => onChange({ ...value, minute: event.target.value })}
          >
            {MINUTES_60.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </label>
      </div>
      {hiddenName ? (
        <input
          type="hidden"
          name={hiddenName}
          value={value.date ? `${value.date}T${value.hour}:${value.minute}` : ""}
        />
      ) : null}
    </div>
  );
}
