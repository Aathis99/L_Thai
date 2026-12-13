import pg from 'pg';

export interface DemoAccountInfo {
  username: string;
  password: string;
  roleLabel: string;
  description: string;
}

export const DEMO_ACCOUNTS: readonly DemoAccountInfo[] = [
  {
    username: 'demo_admin',
    password: 'DemoAdmin!2026',
    roleLabel: 'ผู้บริหาร / ผู้ดูแลระบบ',
    description: 'สิทธิ์ครบทุกโมดูล ดูภาพรวมผู้บริหาร กราฟทุกจุด และตั้งค่าระบบ',
  },
  {
    username: 'demo_staff',
    password: 'DemoStaff!2026',
    roleLabel: 'เจ้าหน้าที่บันทึกหน้างาน',
    description: 'ทดลองสิทธิ์ปฏิบัติการผลิต สต็อก และจัดส่ง (ไม่เห็นหน้าตั้งค่าระบบ)',
  },
];

function normalizeOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withScheme);
    return url.origin;
  } catch {
    return null;
  }
}

export function resolveAllowedOriginsAndHosts(env: Record<string, string | undefined>): {
  origins: string[];
  internalHosts: string[];
} {
  const originSet = new Set<string>();
  const hostSet = new Set<string>();

  const rawOrigins = (env.APP_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  for (const item of rawOrigins) {
    const normalized = normalizeOrigin(item);
    if (normalized) {
      originSet.add(normalized);
      hostSet.add(new URL(normalized).hostname);
    }
  }

  // Vercel automatically provides deployment, branch, and production hostnames.
  const vercelHosts = [
    env.VERCEL_URL,
    env.VERCEL_BRANCH_URL,
    env.VERCEL_PROJECT_PRODUCTION_URL,
  ];
  for (const host of vercelHosts) {
    if (!host) continue;
    const normalized = normalizeOrigin(host);
    if (normalized) {
      originSet.add(normalized);
      hostSet.add(new URL(normalized).hostname);
    }
  }

  const rawInternalHosts = (env.API_INTERNAL_HOSTS || '').split(',').map((s) => s.trim()).filter(Boolean);
  for (const h of rawInternalHosts) {
    hostSet.add(h);
  }

  if (originSet.size === 0) {
    originSet.add('http://127.0.0.1:3000');
    originSet.add('http://localhost:3000');
  }

  return {
    origins: [...originSet],
    internalHosts: [...hostSet],
  };
}

export function createPgPool(env: Record<string, string | undefined> = process.env): pg.Pool {
  const connectionString = env.DATABASE_URL_POOLED || env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('กรุณาตั้ง DATABASE_URL ใน environment ก่อนเปิดระบบ');
  }
  const isVercel = env.VERCEL === '1' || env.VERCEL === 'true';
  const defaultMax = isVercel ? 5 : 20;
  let ssl: pg.PoolConfig['ssl'];
  try {
    const parsed = new URL(connectionString);
    const localHost = ['localhost', '127.0.0.1', 'pg'].includes(parsed.hostname.toLowerCase());
    if (!localHost && !parsed.searchParams.has('sslmode')) {
      ssl = { rejectUnauthorized: env.PG_SSL_REJECT_UNAUTHORIZED !== 'false' };
    }
  } catch {
    // Let pg parse non-standard connection strings as-is.
  }

  return new pg.Pool({
    connectionString,
    max: Number(env.PG_POOL_MAX || defaultMax),
    idleTimeoutMillis: isVercel ? 10_000 : 30_000,
    connectionTimeoutMillis: 10_000,
    statement_timeout: Number(env.PG_STATEMENT_TIMEOUT_MS || 25_000),
    ...(ssl ? { ssl } : {}),
  });
}
