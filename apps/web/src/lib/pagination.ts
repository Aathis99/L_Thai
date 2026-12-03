import { useEffect, useState } from 'react';

export type PaginationSlot = number | 'ellipsis';

export type QuickRangePreset = '7d' | '30d' | '90d' | 'all' | 'custom';

export const QUICK_RANGE_OPTIONS: Array<{ id: Exclude<QuickRangePreset, 'custom'>; label: string; days: number | null }> = [
  { id: '7d', label: '7 วัน', days: 7 },
  { id: '30d', label: '30 วัน', days: 30 },
  { id: '90d', label: '90 วัน', days: 90 },
  { id: 'all', label: 'ทั้งหมด', days: null },
];

export function bangkokTodayDate(now: Date = new Date()): string {
  const bkk = new Date(now.getTime() + 7 * 3_600_000);
  const y = bkk.getUTCFullYear();
  const m = String(bkk.getUTCMonth() + 1).padStart(2, '0');
  const d = String(bkk.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function bangkokDaysAgo(days: number, now: Date = new Date()): string {
  const bkk = new Date(now.getTime() + 7 * 3_600_000 - Math.max(0, days - 1) * 86_400_000);
  const y = bkk.getUTCFullYear();
  const m = String(bkk.getUTCMonth() + 1).padStart(2, '0');
  const d = String(bkk.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function resolveQuickRange(preset: Exclude<QuickRangePreset, 'custom'>, now: Date = new Date()): { from: string; to: string } {
  if (preset === 'all') return { from: '', to: '' };
  const days = preset === '7d' ? 7 : preset === '30d' ? 30 : 90;
  return { from: bangkokDaysAgo(days, now), to: bangkokTodayDate(now) };
}

export function buildPaginationSlots(currentPage: number, totalPages: number): PaginationSlot[] {
  const total = Math.max(1, totalPages);
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }
  const page = Math.min(Math.max(1, currentPage), total);
  const slots: PaginationSlot[] = [1];
  const windowStart = Math.max(2, page - 1);
  const windowEnd = Math.min(total - 1, page + 1);

  if (windowStart > 2) slots.push('ellipsis');
  for (let p = windowStart; p <= windowEnd; p += 1) {
    slots.push(p);
  }
  if (windowEnd < total - 1) slots.push('ellipsis');
  slots.push(total);
  return slots;
}

export function paginateSlice<T>(items: T[], page: number, pageSize: number) {
  const safeSize = Math.max(1, pageSize);
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * safeSize;
  return {
    items: items.slice(start, start + safeSize),
    page: safePage,
    pageSize: safeSize,
    total,
    totalPages,
  };
}

export function useDebouncedValue<T>(value: T, delayMs = 240): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
