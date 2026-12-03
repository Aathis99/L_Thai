import { randomBytes, scrypt } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);

const ALLOWED_DB_PATTERN = /^lthai_[a-z0-9_]+_(qa|bench)$/;
const FORBIDDEN_PG_PORTS = new Set([5433, 5434]);
const FORBIDDEN_WEB_PORTS = new Set([3000, 3001]);

export function assertBenchDatabase(databaseUrl, { requireConfirm = true } = {}) {
  if (!databaseUrl || typeof databaseUrl !== 'string') {
    throw new Error('SAFETY BLOCK: DATABASE_URL is required.');
  }
  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('SAFETY BLOCK: DATABASE_URL is not a valid URL.');
  }
  const dbName = parsed.pathname.replace(/^\/+/, '');
  if (!ALLOWED_DB_PATTERN.test(dbName)) {
    throw new Error(
      `SAFETY BLOCK: Refusing to target database "${dbName}". Benchmark scripts ONLY allow databases matching ${ALLOWED_DB_PATTERN} (never "lthai").`,
    );
  }
  const port = Number(parsed.port || 5432);
  if (FORBIDDEN_PG_PORTS.has(port)) {
    throw new Error(
      `SAFETY BLOCK: Refusing to connect to protected PostgreSQL port ${port} (production/legacy LThai port).`,
    );
  }
  if (requireConfirm && process.env.LTHAI_BENCH_CONFIRM !== '1') {
    throw new Error(
      'SAFETY BLOCK: Set LTHAI_BENCH_CONFIRM=1 in the environment to confirm running benchmark operations against QA/bench DB.',
    );
  }
  return { dbName, host: parsed.hostname, port };
}

export async function assertConnectedDatabase(client) {
  const { rows } = await client.query('SELECT current_database() AS db');
  const dbName = rows[0]?.db ?? '';
  if (!ALLOWED_DB_PATTERN.test(dbName)) {
    throw new Error(
      `SAFETY BLOCK: Connected PostgreSQL database "${dbName}" does not match ${ALLOWED_DB_PATTERN}. Aborting immediately.`,
    );
  }
  return dbName;
}

export function assertBenchBaseUrl(baseUrl) {
  if (!baseUrl || typeof baseUrl !== 'string') {
    throw new Error('SAFETY BLOCK: BENCH_BASE_URL is required.');
  }
  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error(`SAFETY BLOCK: Invalid BENCH_BASE_URL "${baseUrl}".`);
  }
  const port = Number(parsed.port || (parsed.protocol === 'https:' ? 443 : 80));
  const isLocal = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  if (isLocal && FORBIDDEN_WEB_PORTS.has(port)) {
    throw new Error(
      `SAFETY BLOCK: Refusing to run load test against production/dev web port ${port} (${baseUrl}). Use the isolated QA benchmark stack port.`,
    );
  }
  return parsed.origin;
}

export function createRng(seed = 20261203) {
  let a = seed >>> 0;
  function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next,
    int(min, max) {
      return min + Math.floor(next() * (max - min + 1));
    },
    pick(arr) {
      return arr[Math.floor(next() * arr.length)];
    },
    chance(p) {
      return next() < p;
    },
  };
}

/**
 * Returns YYYY-MM-DD in Asia/Bangkok (+07:00), offsetting backwards from endDateStr.
 */
export function bangkokDateOffset(endDateStr, daysBefore) {
  const [y, m, d] = endDateStr.split('-').map(Number);
  const utcMs = Date.UTC(y, m - 1, d) - daysBefore * 86_400_000;
  const dt = new Date(utcMs);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Strict 24-hour Thailand (+07:00) ISO timestamp (00:00-23:59).
 */
export function bangkokIso(dateStr, hour, minute, second = 0) {
  const hh = String(Math.max(0, Math.min(23, hour))).padStart(2, '0');
  const mm = String(Math.max(0, Math.min(59, minute))).padStart(2, '0');
  const ss = String(Math.max(0, Math.min(59, second))).padStart(2, '0');
  return `${dateStr}T${hh}:${mm}:${ss}+07:00`;
}

export function addHoursBangkok(isoStr, addHours) {
  const ms = Date.parse(isoStr) + addHours * 3_600_000;
  const bangkok = new Date(ms + 7 * 3_600_000);
  const y = bangkok.getUTCFullYear();
  const m = String(bangkok.getUTCMonth() + 1).padStart(2, '0');
  const d = String(bangkok.getUTCDate()).padStart(2, '0');
  const hh = String(bangkok.getUTCHours()).padStart(2, '0');
  const mm = String(bangkok.getUTCMinutes()).padStart(2, '0');
  const ss = String(bangkok.getUTCSeconds()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}+07:00`;
}

// Valid 1x1 lossless WebP VP8L payload (13 bytes).
const VP8L_1X1 = Buffer.from([
  0x2f, 0x00, 0x00, 0x00, 0x00, 0x07, 0x10, 0xfe, 0x8f, 0xfe, 0x07, 0x00, 0x00,
]);

/**
 * Generates a valid extended RIFF WEBP buffer (VP8X + VP8L + JUNK) with
 * pseudo-random non-compressible payload so PostgreSQL TOAST & browser decoding
 * behave realistically like ~150-300 KB factory photos.
 */
export function makeSyntheticWebp(targetBytes, rng) {
  const vp8xPayload = Buffer.alloc(10);
  vp8xPayload[0] = 0x00; // flags
  // width-1 = 0, height-1 = 0 -> 1x1

  const headerOverhead = 12 + (8 + vp8xPayload.length) + (8 + VP8L_1X1.length + (VP8L_1X1.length % 2)) + 8;
  let junkLen = Math.max(16, targetBytes - headerOverhead);
  if (junkLen % 2 === 1) junkLen += 1;

  const junk = Buffer.allocUnsafe(junkLen);
  // Fill with fast deterministic pseudo-random bytes so LZ4/pglz cannot compress it away
  let state = (rng.int(1, 0x7fffffff) ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < junkLen; i += 4) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const mixed = (state ^ (state >>> 13)) >>> 0;
    junk[i] = mixed & 0xff;
    if (i + 1 < junkLen) junk[i + 1] = (mixed >>> 8) & 0xff;
    if (i + 2 < junkLen) junk[i + 2] = (mixed >>> 16) & 0xff;
    if (i + 3 < junkLen) junk[i + 3] = (mixed >>> 24) & 0xff;
  }

  const vp8lPaddedLen = VP8L_1X1.length + (VP8L_1X1.length % 2);
  const riffSize = 4 + (8 + vp8xPayload.length) + (8 + vp8lPaddedLen) + (8 + junkLen);
  const out = Buffer.alloc(8 + riffSize);
  let offset = 0;
  out.write('RIFF', offset); offset += 4;
  out.writeUInt32LE(riffSize, offset); offset += 4;
  out.write('WEBP', offset); offset += 4;

  out.write('VP8X', offset); offset += 4;
  out.writeUInt32LE(vp8xPayload.length, offset); offset += 4;
  vp8xPayload.copy(out, offset); offset += vp8xPayload.length;

  out.write('VP8L', offset); offset += 4;
  out.writeUInt32LE(VP8L_1X1.length, offset); offset += 4;
  VP8L_1X1.copy(out, offset); offset += vp8lPaddedLen;

  out.write('JUNK', offset); offset += 4;
  out.writeUInt32LE(junkLen, offset); offset += 4;
  junk.copy(out, offset);
  return out;
}

export async function hashPasswordScrypt(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = await derive(password, salt, 64);
  return `${salt}:${derived.toString('hex')}`;
}

export function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const eq = token.indexOf('=');
    if (eq !== -1) {
      args[token.slice(2, eq)] = token.slice(eq + 1);
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      args[token.slice(2)] = argv[++i];
    } else {
      args[token.slice(2)] = 'true';
    }
  }
  return args;
}

export function percentile(sortedValues, p) {
  if (!sortedValues.length) return 0;
  const idx = Math.min(sortedValues.length - 1, Math.max(0, Math.ceil((p / 100) * sortedValues.length) - 1));
  return Number(sortedValues[idx].toFixed(2));
}
