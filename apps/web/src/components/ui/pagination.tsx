'use client';

import {
  buildPaginationSlots,
  QUICK_RANGE_OPTIONS,
  resolveQuickRange,
  type QuickRangePreset,
} from '../../lib/pagination';

export interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  pageSizeOptions?: readonly number[];
  unitLabel?: string;
  loading?: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
}

export function PaginationBar({
  page,
  pageSize,
  total,
  pageSizeOptions = [25, 50, 100],
  unitLabel = 'รายการ',
  loading = false,
  onPageChange,
  onPageSizeChange,
}: PaginationBarProps) {
  const totalPages = Math.max(1, Math.ceil(total / Math.max(1, pageSize)));
  const current = Math.min(Math.max(1, page), totalPages);
  const startIndex = total === 0 ? 0 : (current - 1) * pageSize + 1;
  const endIndex = total === 0 ? 0 : Math.min(total, current * pageSize);
  const slots = buildPaginationSlots(current, totalPages);

  return (
    <nav className="chart-pagination lthai-pagination" aria-label="แถบเปลี่ยนหน้า">
      <div className="chart-page-summary">
        แสดง{' '}
        <strong>
          {startIndex.toLocaleString('th-TH')}–{endIndex.toLocaleString('th-TH')}
        </strong>{' '}
        จากทั้งหมด <strong>{total.toLocaleString('th-TH')}</strong> {unitLabel}
        {loading ? ' · กำลังโหลด...' : ''}
      </div>

      <div className="chart-page-controls">
        <div className="chart-page-numbers">
          <button
            type="button"
            className="chart-page-btn"
            disabled={loading || current <= 1}
            onClick={() => onPageChange(current - 1)}
            aria-label="หน้าก่อนหน้า"
          >
            <span aria-hidden="true">‹</span>
            <span className="chart-page-nav-text">ก่อนหน้า</span>
          </button>

          {slots.map((slot, index) =>
            slot === 'ellipsis' ? (
              <span key={`e-${index}`} className="chart-page-ellipsis" aria-hidden="true">
                …
              </span>
            ) : (
              <button
                key={slot}
                type="button"
                className={`chart-page-btn${slot === current ? ' is-current' : ''}`}
                disabled={loading}
                aria-current={slot === current ? 'page' : undefined}
                onClick={() => onPageChange(slot)}
              >
                {slot}
              </button>
            ),
          )}

          <button
            type="button"
            className="chart-page-btn"
            disabled={loading || current >= totalPages}
            onClick={() => onPageChange(current + 1)}
            aria-label="หน้าถัดไป"
          >
            <span className="chart-page-nav-text">ถัดไป</span>
            <span aria-hidden="true">›</span>
          </button>
        </div>

        {onPageSizeChange && pageSizeOptions.length > 1 ? (
          <label className="chart-page-size">
            <span>แสดง</span>
            <select
              value={pageSize}
              disabled={loading}
              aria-label="จำนวนรายการต่อหน้า"
              onChange={(event) => onPageSizeChange(Number(event.target.value))}
            >
              {pageSizeOptions.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
            <span>/ หน้า</span>
          </label>
        ) : null}
      </div>
    </nav>
  );
}

export interface QuickRangeBarProps {
  preset: QuickRangePreset;
  from: string;
  to: string;
  showDateInputs?: boolean;
  onChange: (next: { preset: QuickRangePreset; from: string; to: string }) => void;
}

export function QuickRangeBar({
  preset,
  from,
  to,
  showDateInputs = true,
  onChange,
}: QuickRangeBarProps) {
  return (
    <div className="quick-range-bar" role="group" aria-label="เลือกช่วงเวลาย้อนหลัง">
      <div className="quick-range-pills">
        {QUICK_RANGE_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            className={`quick-range-pill${preset === opt.id ? ' is-active' : ''}`}
            onClick={() => {
              const resolved = resolveQuickRange(opt.id);
              onChange({ preset: opt.id, from: resolved.from, to: resolved.to });
            }}
          >
            {opt.label}
          </button>
        ))}
      </div>
      {showDateInputs ? (
        <div className="quick-range-dates">
          <input
            type="date"
            aria-label="ตั้งแต่วันที่"
            value={from}
            onChange={(e) => onChange({ preset: 'custom', from: e.target.value, to })}
          />
          <span className="muted">–</span>
          <input
            type="date"
            aria-label="ถึงวันที่"
            value={to}
            onChange={(e) => onChange({ preset: 'custom', from, to: e.target.value })}
          />
        </div>
      ) : null}
    </div>
  );
}
