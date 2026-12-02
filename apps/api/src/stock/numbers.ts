import { fail } from '../auth.js';

const MAX_MILLIS = 99_999_999_999_000; // fits NUMERIC(14,3) (max 99,999,999,999.999)

export function parseMillis(
  value: unknown,
  label: string,
  options: { allowZero?: boolean; allowNegative?: boolean } = {},
): number {
  const { allowZero = false, allowNegative = false } = options;
  let raw: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) fail(`กรุณาระบุ${label}เป็นตัวเลขที่ถูกต้อง`);
    raw = value.toString();
  } else if (typeof value === 'string') {
    raw = value.trim();
    if (!raw) fail(`กรุณาระบุ${label}`);
  } else {
    fail(`กรุณาระบุ${label}เป็นตัวเลขที่ถูกต้อง`);
  }

  if (/[eE]/.test(raw)) {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) fail(`กรุณาระบุ${label}เป็นตัวเลขที่ถูกต้อง`);
    raw = parsed.toFixed(6).replace(/\.?0+$/, '');
  }

  const match = raw.match(/^(-)?(\d+)(?:\.(\d+))?$/);
  if (!match) fail(`กรุณาระบุ${label}เป็นตัวเลขที่ถูกต้อง`);
  const [, sign, intPart, fracPart = ''] = match;
  if (fracPart.length > 3) fail(`${label}รองรับทศนิยมไม่เกิน 3 ตำแหน่ง`);

  const millis = Number(intPart) * 1000 + Number(fracPart.padEnd(3, '0'));
  const signed = sign ? -millis : millis;
  if (!Number.isSafeInteger(signed) || Math.abs(signed) > MAX_MILLIS) {
    fail(`${label}เกินช่วงที่ระบบรองรับ`);
  }
  if (!allowNegative && signed < 0) fail(`${label}ต้องไม่ติดลบ`);
  if (!allowZero && signed === 0) fail(`${label}ต้องมากกว่า 0`);
  return signed;
}

export function dbNumericToMillis(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return parseMillis(value, 'ยอดคงเหลือ', { allowZero: true, allowNegative: true });
}

export function millisToNumericString(millis: number): string {
  const negative = millis < 0;
  const abs = Math.abs(millis);
  const whole = Math.floor(abs / 1000);
  const frac = String(abs % 1000).padStart(3, '0');
  return `${negative ? '-' : ''}${whole}.${frac}`;
}

export function millisToNumber(millis: number): number {
  return Number(millisToNumericString(millis));
}
