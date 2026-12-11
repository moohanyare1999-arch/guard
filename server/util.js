import crypto from 'node:crypto';

export const HOTEL_TZ = process.env.HOTEL_TIMEZONE || 'UTC';
export const HOTEL_NAME = process.env.HOTEL_NAME || 'Grand Meridian Hotel';

export function uuid() {
  return crypto.randomUUID().replace(/-/g, '');
}

export function nowIso() {
  return new Date().toISOString();
}

/** Calendar date (YYYY-MM-DD) in the hotel timezone. */
export function dateInTz(date = new Date(), tz = HOTEL_TZ) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function todayIso() {
  return dateInTz(new Date());
}

/** Normalise a mobile number to a comparable form (digits only, keeps leading +). */
export function normaliseMobile(raw) {
  if (!raw) return null;
  const cleaned = String(raw).trim().replace(/[\s()\-.]/g, '');
  if (!/^\+?\d{6,15}$/.test(cleaned)) return null;
  return cleaned.startsWith('+') ? `+${cleaned.slice(1).replace(/\D/g, '')}` : cleaned;
}

export function normaliseEmail(raw) {
  if (!raw) return null;
  const value = String(raw).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return null;
  return value;
}

export function minutesBetween(startIso, endIso) {
  if (!startIso || !endIso) return 0;
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.round((end - start) / 60000);
}

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code || 'error';
  }
}

export function fail(status, message, code) {
  throw new HttpError(status, message, code);
}

export function str(value, { max = 500, required = false, field = 'field' } = {}) {
  const out = typeof value === 'string' ? value.trim() : value === undefined || value === null ? '' : String(value).trim();
  if (required && !out) fail(400, `${field} is required`, 'validation');
  if (out.length > max) fail(400, `${field} must be ${max} characters or fewer`, 'validation');
  return out;
}

export function oneOf(value, allowed, field) {
  const out = String(value || '').trim();
  if (!allowed.includes(out)) {
    fail(400, `${field} must be one of: ${allowed.join(', ')}`, 'validation');
  }
  return out;
}

const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
export const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024;

/**
 * Accepts a data URL (data:image/jpeg;base64,...) and returns a storable record.
 * Photos live in the database so records survive container restarts without a disk.
 */
export function parsePhoto(dataUrl, fileName) {
  if (!dataUrl) return null;
  if (typeof dataUrl !== 'string') fail(400, 'Photo must be a data URL', 'validation');
  const match = /^data:([a-z0-9.+/-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!match) fail(400, 'Photo format not recognised', 'validation');
  const mime = match[1].toLowerCase();
  if (!IMAGE_MIMES.has(mime)) fail(400, 'Only JPEG, PNG, WEBP or GIF images are allowed', 'validation');
  const base64 = match[2].replace(/\s/g, '');
  const size = Math.floor((base64.length * 3) / 4);
  if (size > MAX_ATTACHMENT_BYTES) fail(400, 'Photo must be 4 MB or smaller', 'validation');
  return { mime, size, data: base64, fileName: str(fileName, { max: 120 }) || 'photo' };
}

export function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (!key) continue;
    out[key] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

export function startOfDayIso(dateStr) {
  return `${dateStr}T00:00:00.000Z`;
}

export function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function isDateString(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}
