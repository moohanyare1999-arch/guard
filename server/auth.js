import crypto from 'node:crypto';
import { all, get, run } from './db.js';
import { fail, nowIso, parseCookies, uuid } from './util.js';

export const SESSION_COOKIE = 'hsc_session';
const SESSION_DAYS = 30;
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64, maxmem: 96 * 1024 * 1024 };

export const ROLES = ['admin', 'manager', 'guard', 'cctv'];
export const ADMIN_ROLES = ['admin', 'manager'];

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(String(password), salt, SCRYPT.keylen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p,
    maxmem: SCRYPT.maxmem,
  });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export function verifyPassword(password, stored) {
  try {
    const parts = String(stored || '').split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const [, N, r, p, saltB64, hashB64] = parts;
    const salt = Buffer.from(saltB64, 'base64');
    const expected = Buffer.from(hashB64, 'base64');
    const actual = crypto.scryptSync(String(password), salt, expected.length, {
      N: Number(N),
      r: Number(r),
      p: Number(p),
      maxmem: SCRYPT.maxmem,
    });
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function passwordProblem(password) {
  const value = String(password || '');
  if (value.length < 8) return 'Password must be at least 8 characters';
  if (value.length > 200) return 'Password is too long';
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return 'Password must include letters and numbers';
  return null;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length) return forwarded.split(',')[0].trim();
  return req.socket?.remoteAddress || '';
}

export function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    staffId: row.staff_id || null,
    fullName: row.full_name,
    email: row.email || null,
    mobile: row.mobile || null,
    role: row.role,
    shift: row.shift || null,
    post: row.post || null,
    status: row.status,
    mustChangePassword: Number(row.must_change_password) === 1,
    lastLoginAt: row.last_login_at || null,
    createdAt: row.created_at,
  };
}

export async function createSession(user, req, res) {
  const token = crypto.randomBytes(32).toString('base64url');
  const id = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await run(
    'INSERT INTO sessions (id, user_id, created_at, expires_at, user_agent, ip) VALUES (?, ?, ?, ?, ?, ?)',
    [id, user.id, nowIso(), expiresAt, String(req.headers['user-agent'] || '').slice(0, 200), clientIp(req)],
  );
  const secure = req.protocol === 'https' || req.headers['x-forwarded-proto'] === 'https';
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: SESSION_DAYS * 86400000,
  });
  return id;
}

export async function destroySession(req, res) {
  const cookies = parseCookies(req.headers.cookie || '');
  const token = cookies[SESSION_COOKIE];
  if (token) await run('DELETE FROM sessions WHERE id = ?', [hashToken(token)]);
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

export async function revokeUserSessions(userId) {
  await run('DELETE FROM sessions WHERE user_id = ?', [userId]);
}

/** Loads the signed-in user (if any) onto req.user. */
export async function attachUser(req, res, next) {
  try {
    const cookies = parseCookies(req.headers.cookie || '');
    const token = cookies[SESSION_COOKIE];
    if (!token) return next();
    const row = await get(
      `SELECT u.*, s.expires_at AS session_expires
         FROM sessions s
         JOIN users u ON u.id = s.user_id
        WHERE s.id = ? AND s.expires_at > ?`,
      [hashToken(token), nowIso()],
    );
    if (!row || row.status !== 'active') {
      res.clearCookie(SESSION_COOKIE, { path: '/' });
      return next();
    }
    req.user = row;
    req.sessionId = hashToken(token);
    next();
  } catch (error) {
    next(error);
  }
}

export function requireAuth(req, res, next) {
  if (!req.user) return next(Object.assign(new Error('Please sign in to continue'), { status: 401, code: 'unauthenticated' }));
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(Object.assign(new Error('Please sign in to continue'), { status: 401, code: 'unauthenticated' }));
    if (!roles.includes(req.user.role)) {
      return next(Object.assign(new Error('You do not have permission to perform this action'), { status: 403, code: 'forbidden' }));
    }
    next();
  };
}

export async function logAudit(req, action, entity, entityId, detail) {
  try {
    await run(
      'INSERT INTO audit_log (id, actor_id, actor_name, action, entity, entity_id, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        uuid(),
        req.user?.id || null,
        req.user?.full_name || 'system',
        action,
        entity || null,
        entityId || null,
        detail ? String(detail).slice(0, 500) : null,
        clientIp(req),
        nowIso(),
      ],
    );
  } catch (error) {
    console.error('[audit] failed:', error.message);
  }
}

export async function activeStaff() {
  return all('SELECT * FROM users WHERE status = ? ORDER BY full_name', ['active']);
}

export { fail };
