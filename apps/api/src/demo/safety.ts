export interface DemoTargetInfo {
  database: string;
  host: string;
  port: string;
}

const BLOCKED_DB_NAMES = new Set(['lthai', 'lthai_prod', 'lthai_main', 'production', 'postgres']);

export function assertDemoDatabaseTarget(
  dbUrl: string | undefined,
  confirmDb: string | undefined,
): DemoTargetInfo {
  if (!dbUrl || !dbUrl.trim()) {
    throw new Error('ไม่พบ DATABASE_URL — กรุณาระบุ DATABASE_URL ของฐานข้อมูลทดลอง (เช่น --env-file .env.vercel.local)');
  }
  let parsed: URL;
  try {
    parsed = new URL(dbUrl);
  } catch {
    throw new Error('รูปแบบ DATABASE_URL ไม่ถูกต้อง');
  }
  const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
  const host = parsed.hostname.toLowerCase();
  const port = parsed.port || '5432';

  if (!database) {
    throw new Error('DATABASE_URL ไม่มีชื่อฐานข้อมูล');
  }
  if (BLOCKED_DB_NAMES.has(database.toLowerCase())) {
    throw new Error(
      `ปฏิเสธการรัน demo:seed กับฐานข้อมูล "${database}" เพื่อป้องกันการทับฐานโรงงานจริง`,
    );
  }
  if ((host === '127.0.0.1' || host === 'localhost') && port === '5434') {
    throw new Error(
      'ปฏิเสธการรัน demo:seed กับพอร์ต 5434 บนเครื่องนี้ (ฐานหลัก lthai-docker)',
    );
  }
  if (!confirmDb || confirmDb.trim() !== database) {
    throw new Error(
      `ต้องระบุ --confirm-db ${database} เพื่อยืนยันเป้าหมายฐานข้อมูลทดลอง (ได้รับ: "${confirmDb ?? ''}")`,
    );
  }
  return { database, host, port };
}

export function createDemoRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function bangkokNowParts(now: Date = new Date()): {
  ymd: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const bkk = new Date(now.getTime() + 7 * 3600_000);
  const year = bkk.getUTCFullYear();
  const month = bkk.getUTCMonth() + 1;
  const day = bkk.getUTCDate();
  const hour = bkk.getUTCHours();
  const minute = bkk.getUTCMinutes();
  const ymd = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { ymd, year, month, day, hour, minute };
}

export function bangkokDateShift(daysDelta: number, now: Date = new Date()): string {
  const bkk = new Date(now.getTime() + 7 * 3600_000 + daysDelta * 86_400_000);
  return bkk.toISOString().slice(0, 10);
}

export function bangkokIso(ymd: string, hour: number, minute = 0): string {
  const h = Math.max(0, Math.min(23, Math.floor(hour)));
  const m = Math.max(0, Math.min(59, Math.floor(minute)));
  return `${ymd}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+07:00`;
}
