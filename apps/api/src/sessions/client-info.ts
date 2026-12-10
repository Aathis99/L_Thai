import type { Request } from 'express';

function cleanIpToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  let candidate = trimmed;
  if (candidate.startsWith('[')) {
    const endBracket = candidate.indexOf(']');
    if (endBracket > 1) candidate = candidate.slice(1, endBracket);
  } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(candidate)) {
    candidate = candidate.slice(0, candidate.lastIndexOf(':'));
  }
  if (candidate.toLowerCase().startsWith('::ffff:')) {
    candidate = candidate.slice(7);
  }
  if (!/^[a-fA-F0-9:.]{2,64}$/.test(candidate)) return '';
  return candidate.slice(0, 64);
}

export function isTrustedProxyAddress(rawIp: string): boolean {
  const ip = cleanIpToken(rawIp).toLowerCase();
  if (!ip) return false;
  if (ip === '::1' || ip === '127.0.0.1' || ip.startsWith('127.')) return true;
  if (ip.startsWith('10.')) return true;
  if (ip.startsWith('192.168.')) return true;
  if (ip.startsWith('172.')) {
    const second = Number(ip.split('.')[1]);
    if (Number.isInteger(second) && second >= 16 && second <= 31) return true;
  }
  if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:')) return true;
  return false;
}

export function resolveClientIp(req: Pick<Request, 'socket' | 'get'>, trustProxy: boolean): string {
  const peerIp = cleanIpToken(req.socket?.remoteAddress || '');
  if (!trustProxy || !isTrustedProxyAddress(peerIp)) {
    return peerIp || 'unknown';
  }
  const forwarded = req.get('x-forwarded-for');
  if (forwarded) {
    const entries = forwarded
      .split(',')
      .map((part) => cleanIpToken(part))
      .filter(Boolean);
    if (entries.length > 0) {
      // Take the rightmost entry appended by the trusted proxy hop (Next.js) so client-supplied headers cannot spoof it.
      return entries[entries.length - 1]!;
    }
  }
  const realIp = cleanIpToken(req.get('x-real-ip') || '');
  if (realIp) return realIp;
  return peerIp || 'unknown';
}

export function sanitizeUserAgent(raw: string | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 300);
}

export function parseDeviceLabel(rawUa: string | undefined): string {
  const ua = sanitizeUserAgent(rawUa);
  if (!ua) return 'ไม่ระบุอุปกรณ์';

  let os = 'ไม่ระบุระบบ';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows NT/i.test(ua)) os = 'Windows';
  else if (/Macintosh|Mac OS X/i.test(ua)) os = 'macOS';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'เบราว์เซอร์';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Line\//i.test(ua)) browser = 'LINE';
  else if (/Firefox\/|FxiOS\//i.test(ua)) browser = 'Firefox';
  else if (/Chrome\/|CriOS\//i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\/|CriOS\/|Edg\//i.test(ua)) browser = 'Safari';
  else if (/node|undici|curl/i.test(ua)) browser = 'API Client';

  if (os === 'ไม่ระบุระบบ' && browser === 'เบราว์เซอร์') return 'อุปกรณ์ไม่ระบุ';
  if (os === 'ไม่ระบุระบบ') return browser;
  return `${browser} · ${os}`;
}
