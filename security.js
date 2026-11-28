import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "media-src 'self' blob:",
    "img-src 'self' data: blob:",
    "connect-src 'self' ws: wss:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'microphone=(self), camera=()',
};

const ALLOWED_EXACT = new Set(['/', '/index.html', '/styles.css']);
const ALLOWED_PREFIXES = ['/js/', '/assets/', '/vendor/'];

export function isSafeStaticPath(urlPath) {
  if (!urlPath || typeof urlPath !== 'string') return false;
  if (urlPath.includes('\0') || urlPath.includes('..') || urlPath.includes('\\')) return false;
  const clean = urlPath.split('?')[0];
  if (clean.split('/').some((seg) => seg.startsWith('.'))) return false;
  if (ALLOWED_EXACT.has(clean)) return true;
  return ALLOWED_PREFIXES.some((prefix) => clean.startsWith(prefix));
}

export function sanitizeText(value, maxLen = 80) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function sanitizeUsername(username) {
  const cleaned = String(username ?? '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
  return cleaned.length >= 3 && cleaned.length <= 18 ? cleaned : '';
}

export function sanitizeRoomCode(code) {
  const cleaned = String(code ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  return cleaned.length >= 4 ? cleaned : '';
}

export function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export function hashPasscode(passcode) {
  const normalized = sanitizeText(passcode, 64);
  if (!normalized) return null;
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(normalized, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasscode(passcode, stored) {
  if (!stored) return true;
  const normalized = sanitizeText(passcode, 64);
  if (!normalized) return false;
  const parts = String(stored).split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  const expected = Buffer.from(hexHash, 'hex');
  const actual = crypto.scryptSync(normalized, salt, 32);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function clampInt(val, min, max) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

let cachedSecret = null;
export function getAuthSecret(rootDir) {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  if (cachedSecret) return cachedSecret;
  if (!process.env.VERCEL && rootDir) {
    const secretFile = path.join(rootDir, 'data', '.auth_secret');
    try {
      fs.mkdirSync(path.dirname(secretFile), { recursive: true });
      if (fs.existsSync(secretFile)) {
        cachedSecret = fs.readFileSync(secretFile, 'utf8').trim();
        if (cachedSecret) return cachedSecret;
      }
      cachedSecret = crypto.randomBytes(32).toString('hex');
      fs.writeFileSync(secretFile, cachedSecret, 'utf8');
      return cachedSecret;
    } catch {}
  }
  cachedSecret = crypto.randomBytes(32).toString('hex');
  return cachedSecret;
}

export function signSessionToken(payloadObj, secret) {
  const data = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifySessionToken(token, secret) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  const bufA = Buffer.from(sig);
  const bufB = Buffer.from(expected);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function buildSessionCookie(token, isHttps = false) {
  const flags = [`memebazi_sid=${encodeURIComponent(token)}`, 'HttpOnly', 'Path=/', 'SameSite=Lax', 'Max-Age=604800'];
  if (isHttps) flags.push('Secure');
  return flags.join('; ');
}

export function clearSessionCookie() {
  return 'memebazi_sid=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0';
}

export class RateLimiter {
  constructor() {
    this.buckets = new Map();
  }

  allow(key, maxHits, windowMs) {
    const now = Date.now();
    const list = this.buckets.get(key) || [];
    const fresh = list.filter((ts) => now - ts < windowMs);
    if (fresh.length >= maxHits) {
      this.buckets.set(key, fresh);
      return false;
    }
    fresh.push(now);
    this.buckets.set(key, fresh);
    return true;
  }

  clear(key) {
    this.buckets.delete(key);
  }
}
