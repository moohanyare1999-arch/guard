import express from 'express';
import { all, dbMode, get, run } from './db.js';
import {
  ADMIN_ROLES,
  ROLES,
  attachUser,
  clientIp,
  createSession,
  destroySession,
  hashPassword,
  logAudit,
  passwordProblem,
  publicUser,
  requireAuth,
  requireRole,
  revokeUserSessions,
  verifyPassword,
} from './auth.js';
import { addClient, emit, removeClient } from './events.js';
import { CATEGORY_LABELS, buildReportPdf, buildReportXlsx } from './export.js';
import {
  HOTEL_NAME,
  HOTEL_TZ,
  dateInTz,
  fail,
  isDateString,
  minutesBetween,
  normaliseEmail,
  normaliseMobile,
  nowIso,
  oneOf,
  parsePhoto,
  str,
  todayIso,
  uuid,
} from './util.js';

export const SHIFTS = ['Morning', 'Afternoon', 'Night', 'General', 'VIP Detail'];
const REPORT_CATEGORIES = Object.keys(CATEGORY_LABELS);
const PRIORITIES = ['low', 'normal', 'high', 'critical'];
const REPORT_STATUSES = ['submitted', 'reviewed', 'action_required', 'closed'];
const CCTV_STATUSES = ['pending', 'acknowledged', 'in_progress', 'completed', 'rejected'];
const ROLE_LABELS = { admin: 'Security Admin', manager: 'Security Manager', guard: 'Security Guard', cctv: 'CCTV Staff' };

export const api = express.Router();
api.use(attachUser);

/* ------------------------------------------------------------------ helpers */

function isUniqueViolation(error) {
  return /UNIQUE constraint failed|duplicate key value/i.test(String(error?.message || ''));
}

function shapeUser(row) {
  return {
    ...publicUser(row),
    onDutySince: row.on_duty_since || null,
    todayCheckIn: row.today_check_in || null,
    todayCheckOut: row.today_check_out || null,
  };
}

function shapeAttendance(row) {
  return {
    id: row.id,
    userId: row.user_id,
    guardName: row.full_name || null,
    staffId: row.staff_id || null,
    shift: row.shift || row.user_shift || null,
    workDate: row.work_date,
    checkInAt: row.check_in_at,
    checkOutAt: row.check_out_at || null,
    dutyMinutes: row.duty_minutes === null || row.duty_minutes === undefined ? null : Number(row.duty_minutes),
    status: row.status,
    checkInIp: row.check_in_ip || null,
    checkOutIp: row.check_out_ip || null,
  };
}

function shapeReport(row, photo) {
  return {
    id: row.id,
    userId: row.user_id,
    guardName: row.full_name || null,
    staffId: row.staff_id || null,
    guardShift: row.user_shift || null,
    reportDate: row.report_date,
    shift: row.shift,
    category: row.category,
    categoryLabel: CATEGORY_LABELS[row.category] || row.category,
    title: row.title,
    details: row.details,
    priority: row.priority,
    status: row.status,
    reviewNote: row.review_note || null,
    reviewedBy: row.reviewed_by || null,
    reviewedByName: row.reviewed_by_name || null,
    reviewedAt: row.reviewed_at || null,
    createdAt: row.created_at,
    photo: photo || null,
  };
}

function shapeCctv(row, photo) {
  return {
    id: row.id,
    userId: row.user_id,
    guardName: row.full_name || null,
    staffId: row.staff_id || null,
    location: row.location,
    description: row.description,
    requestDate: row.request_date,
    requestTime: row.request_time || null,
    priority: row.priority,
    status: row.status,
    response: row.response || null,
    respondedBy: row.responded_by || null,
    respondedByName: row.responded_by_name || null,
    respondedAt: row.responded_at || null,
    createdAt: row.created_at,
    photo: photo || null,
  };
}

async function photosFor(entityType, ids) {
  const map = new Map();
  if (!ids.length) return map;
  const placeholders = ids.map(() => '?').join(',');
  const rows = await all(
    `SELECT id, entity_id, mime, size, file_name FROM attachments WHERE entity_type = ? AND entity_id IN (${placeholders})`,
    [entityType, ...ids],
  );
  for (const row of rows) {
    map.set(row.entity_id, { id: row.id, mime: row.mime, size: Number(row.size), fileName: row.file_name });
  }
  return map;
}

async function adminIds() {
  const rows = await all("SELECT id FROM users WHERE role IN ('admin','manager') AND status = 'active'");
  return rows.map((r) => r.id);
}

async function cctvStaffIds() {
  const rows = await all("SELECT id FROM users WHERE role = 'cctv' AND status = 'active'");
  return rows.map((r) => r.id);
}

async function notify(userIds, { type, title, body, link }) {
  const unique = [...new Set(userIds.filter(Boolean))];
  for (const userId of unique) {
    await run(
      'INSERT INTO notifications (id, user_id, type, title, body, link, read_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [uuid(), userId, type, title, body || null, link || null, null, nowIso()],
    );
  }
  if (unique.length) emit(unique, { type: 'notification', title, link: link || null });
}

async function unreadMap(userId) {
  const rows = await all(
    `SELECT m.thread_key AS thread_key, COUNT(*) AS c
       FROM messages m
       LEFT JOIN thread_reads tr ON tr.user_id = ? AND tr.thread_key = m.thread_key
      WHERE m.sender_id <> ? AND m.created_at > COALESCE(tr.last_read_at, '')
      GROUP BY m.thread_key`,
    [userId, userId],
  );
  const map = new Map();
  for (const row of rows) map.set(row.thread_key, Number(row.c));
  return map;
}

function directKey(a, b) {
  return [a, b].sort().join(':');
}

async function resolveThread(user, threadParam) {
  const raw = str(threadParam, { max: 80, required: true, field: 'thread' });
  if (raw === 'department') return { threadKey: 'department', threadType: 'department', peerId: null };
  const parts = raw.split(':');
  if (parts.length !== 2 || !parts.every((p) => /^[a-f0-9]{16,64}$/i.test(p)) || !parts.includes(user.id)) {
    fail(403, 'You do not have access to this conversation');
  }
  const peerId = parts.find((p) => p !== user.id);
  const peer = await get('SELECT * FROM users WHERE id = ?', [peerId]);
  if (!peer) fail(404, 'Conversation not found');
  if (!ADMIN_ROLES.includes(user.role) && !ADMIN_ROLES.includes(peer.role)) {
    fail(403, 'Guards can only hold private conversations with the Security Admin or Manager');
  }
  if (!ADMIN_ROLES.includes(user.role) && peer.status !== 'active') fail(403, 'That account is disabled');
  return { threadKey: directKey(user.id, peerId), threadType: 'direct', peerId };
}

/* ------------------------------------------------------------------- health */

api.get('/health', async (req, res) => {
  res.json({ ok: true, app: 'HOTEL SECURITY COMMAND', db: dbMode(), time: nowIso() });
});

api.get('/meta', async (req, res) => {
  const userCount = await get('SELECT COUNT(*) AS c FROM users');
  res.json({
    hotelName: HOTEL_NAME,
    timezone: HOTEL_TZ,
    serverTime: nowIso(),
    today: todayIso(),
    database: dbMode(),
    needsSetup: Number(userCount.c) === 0,
    shifts: SHIFTS,
    reportCategories: REPORT_CATEGORIES.map((value) => ({ value, label: CATEGORY_LABELS[value] })),
    priorities: PRIORITIES,
    reportStatuses: REPORT_STATUSES,
    cctvStatuses: CCTV_STATUSES,
    roles: ROLES.map((value) => ({ value, label: ROLE_LABELS[value] })),
  });
});

/* -------------------------------------------------------------------- setup */

api.get('/setup/status', async (req, res) => {
  const row = await get('SELECT COUNT(*) AS c FROM users');
  res.json({
    needsSetup: Number(row.c) === 0,
    setupTokenRequired: Boolean(process.env.SETUP_TOKEN),
    hotelName: HOTEL_NAME,
    database: dbMode(),
  });
});

api.post('/setup', async (req, res) => {
  const countRow = await get('SELECT COUNT(*) AS c FROM users');
  if (Number(countRow.c) > 0) fail(403, 'Setup has already been completed. Please sign in.');
  if (process.env.SETUP_TOKEN && String(req.body?.setupToken || '') !== process.env.SETUP_TOKEN) {
    fail(403, 'Invalid setup code');
  }
  const body = req.body || {};
  const fullName = str(body.fullName, { max: 80, required: true, field: 'Full name' });
  const email = normaliseEmail(body.email);
  const mobile = normaliseMobile(body.mobile);
  if (!email) fail(400, 'A valid Gmail address is required for the administrator', 'validation');
  const problem = passwordProblem(body.password);
  if (problem) fail(400, problem, 'validation');
  if (body.password !== body.confirmPassword) fail(400, 'Passwords do not match', 'validation');

  const now = nowIso();
  const id = uuid();
  await run(
    `INSERT INTO users (id, staff_id, full_name, email, mobile, password_hash, role, shift, post, status, must_change_password, last_login_at, created_at, updated_at, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      str(body.staffId, { max: 24 }) || 'ADMIN-001',
      fullName,
      email,
      mobile,
      hashPassword(body.password),
      'admin',
      'General',
      'Security Administrator',
      'active',
      0,
      null,
      now,
      now,
      null,
    ],
  );
  const user = await get('SELECT * FROM users WHERE id = ?', [id]);
  await createSession(user, req, res);
  await logAudit(req, 'setup.admin_created', 'users', id, email);
  res.status(201).json({ user: publicUser(user) });
});

/* --------------------------------------------------------------------- auth */

const loginFailures = new Map();
const LOCK_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 8;

function lockKey(req, identifier) {
  return `${clientIp(req)}|${String(identifier).toLowerCase()}`;
}

function lockMinutes(key) {
  const record = loginFailures.get(key);
  if (!record) return 0;
  if (Date.now() - record.last > LOCK_WINDOW_MS) {
    loginFailures.delete(key);
    return 0;
  }
  if (record.count >= MAX_FAILURES) return Math.ceil((LOCK_WINDOW_MS - (Date.now() - record.last)) / 60000);
  return 0;
}

function recordFailure(key) {
  const record = loginFailures.get(key) || { count: 0, last: Date.now() };
  record.count += 1;
  record.last = Date.now();
  loginFailures.set(key, record);
}

api.post('/auth/login', async (req, res) => {
  const body = req.body || {};
  const identifier = str(body.identifier, { max: 120, required: true, field: 'Gmail or mobile number' });
  const password = String(body.password || '');
  if (!password) fail(400, 'Password is required', 'validation');

  const key = lockKey(req, identifier);
  const locked = lockMinutes(key);
  if (locked) fail(429, `Too many failed attempts. Try again in ${locked} minute(s).`, 'locked');

  const email = identifier.includes('@') ? normaliseEmail(identifier) : null;
  const mobile = identifier.includes('@') ? null : normaliseMobile(identifier);
  let user = null;
  if (email) {
    user = await get('SELECT * FROM users WHERE email = ?', [email]);
  } else if (mobile) {
    const variants = [mobile, mobile.replace(/^\+/, ''), `+${mobile.replace(/\D/g, '')}`];
    user = await get('SELECT * FROM users WHERE mobile IN (?, ?, ?)', variants);
  }

  if (!user || !verifyPassword(password, user.password_hash)) {
    recordFailure(key);
    await logAudit(req, 'auth.login_failed', 'users', null, identifier);
    fail(401, 'Incorrect Gmail/mobile number or password', 'invalid_credentials');
  }
  if (user.status !== 'active') {
    fail(403, 'This account has been disabled. Contact the Security Admin.', 'account_disabled');
  }

  loginFailures.delete(key);
  await run('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?', [nowIso(), nowIso(), user.id]);
  await createSession(user, req, res);
  await logAudit(req, 'auth.login', 'users', user.id, user.role);
  emit('all', { type: 'presence' });
  res.json({ user: publicUser(user) });
});

api.post('/auth/logout', async (req, res) => {
  await destroySession(req, res);
  res.json({ ok: true });
});

api.get('/auth/me', requireAuth, async (req, res) => {
  const unread = await unreadMap(req.user.id);
  let unreadMessages = 0;
  for (const value of unread.values()) unreadMessages += value;
  const notifications = await get(
    'SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL',
    [req.user.id],
  );
  res.json({
    user: publicUser(req.user),
    unreadMessages,
    unreadNotifications: Number(notifications.c),
    today: todayIso(),
  });
});

api.post('/auth/password', requireAuth, async (req, res) => {
  const body = req.body || {};
  if (!verifyPassword(body.currentPassword, req.user.password_hash)) {
    fail(400, 'Current password is incorrect', 'validation');
  }
  const problem = passwordProblem(body.newPassword);
  if (problem) fail(400, problem, 'validation');
  await run('UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?', [
    hashPassword(body.newPassword),
    nowIso(),
    req.user.id,
  ]);
  await logAudit(req, 'auth.password_changed', 'users', req.user.id);
  res.json({ ok: true });
});

/* -------------------------------------------------------------------- users */

api.get('/users', requireRole(...ADMIN_ROLES), async (req, res) => {
  const today = todayIso();
  const where = [];
  const params = [];
  const q = str(req.query.q, { max: 80 });
  if (q) {
    where.push('(LOWER(u.full_name) LIKE ? OR LOWER(u.staff_id) LIKE ? OR LOWER(u.email) LIKE ? OR u.mobile LIKE ?)');
    const like = `%${q.toLowerCase()}%`;
    params.push(like, like, like, `%${q}%`);
  }
  if (req.query.role) {
    where.push('u.role = ?');
    params.push(oneOf(req.query.role, ROLES, 'role'));
  }
  if (req.query.status) {
    where.push('u.status = ?');
    params.push(oneOf(req.query.status, ['active', 'disabled'], 'status'));
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await all(
    `SELECT u.*,
            (SELECT a.check_in_at FROM attendance a WHERE a.user_id = u.id AND a.status = 'on_duty' ORDER BY a.check_in_at DESC LIMIT 1) AS on_duty_since,
            (SELECT a.check_in_at FROM attendance a WHERE a.user_id = u.id AND a.work_date = ? ORDER BY a.check_in_at DESC LIMIT 1) AS today_check_in,
            (SELECT a.check_out_at FROM attendance a WHERE a.user_id = u.id AND a.work_date = ? AND a.check_out_at IS NOT NULL ORDER BY a.check_out_at DESC LIMIT 1) AS today_check_out
       FROM users u
       ${clause}
      ORDER BY CASE u.role WHEN 'admin' THEN 0 WHEN 'manager' THEN 1 WHEN 'cctv' THEN 2 ELSE 3 END, u.full_name`,
    [today, today, ...params],
  );
  res.json({ users: rows.map(shapeUser) });
});

api.post('/users', requireRole('admin'), async (req, res) => {
  const body = req.body || {};
  const fullName = str(body.fullName, { max: 80, required: true, field: 'Full name' });
  const role = oneOf(body.role || 'guard', ROLES, 'Role');
  const email = normaliseEmail(body.email);
  const mobile = normaliseMobile(body.mobile);
  if (!email && !mobile) fail(400, 'Provide a Gmail address or a mobile number', 'validation');
  if (body.email && !email) fail(400, 'Gmail address is not valid', 'validation');
  if (body.mobile && !mobile) fail(400, 'Mobile number is not valid', 'validation');
  const problem = passwordProblem(body.password);
  if (problem) fail(400, problem, 'validation');
  const shift = body.shift ? oneOf(body.shift, SHIFTS, 'Shift') : 'General';
  const now = nowIso();
  const id = uuid();
  try {
    await run(
      `INSERT INTO users (id, staff_id, full_name, email, mobile, password_hash, role, shift, post, status, must_change_password, last_login_at, created_at, updated_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        str(body.staffId, { max: 24 }) || null,
        fullName,
        email,
        mobile,
        hashPassword(body.password),
        role,
        shift,
        str(body.post, { max: 60 }) || ROLE_LABELS[role],
        'active',
        1,
        null,
        now,
        now,
        req.user.id,
      ],
    );
  } catch (error) {
    if (isUniqueViolation(error)) fail(409, 'That staff ID, Gmail or mobile number is already in use', 'conflict');
    throw error;
  }
  const created = await get('SELECT * FROM users WHERE id = ?', [id]);
  await logAudit(req, 'user.created', 'users', id, `${fullName} (${role})`);
  res.status(201).json({ user: publicUser(created) });
});

api.patch('/users/:id', requireRole('admin'), async (req, res) => {
  const target = await get('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!target) fail(404, 'Team member not found');
  const body = req.body || {};
  const patch = {};

  if (body.fullName !== undefined) patch.full_name = str(body.fullName, { max: 80, required: true, field: 'Full name' });
  if (body.staffId !== undefined) patch.staff_id = str(body.staffId, { max: 24 }) || null;
  if (body.email !== undefined) {
    const email = normaliseEmail(body.email);
    if (body.email && !email) fail(400, 'Gmail address is not valid', 'validation');
    patch.email = email;
  }
  if (body.mobile !== undefined) {
    const mobile = normaliseMobile(body.mobile);
    if (body.mobile && !mobile) fail(400, 'Mobile number is not valid', 'validation');
    patch.mobile = mobile;
  }
  if (body.role !== undefined) patch.role = oneOf(body.role, ROLES, 'Role');
  if (body.shift !== undefined) patch.shift = oneOf(body.shift, SHIFTS, 'Shift');
  if (body.post !== undefined) patch.post = str(body.post, { max: 60 }) || null;
  if (body.status !== undefined) patch.status = oneOf(body.status, ['active', 'disabled'], 'Status');

  const nextRole = patch.role || target.role;
  const nextStatus = patch.status || target.status;
  if (target.id === req.user.id && (nextRole !== 'admin' || nextStatus !== 'active')) {
    fail(400, 'You cannot disable or demote your own administrator account', 'validation');
  }
  if (target.role === 'admin' && (nextRole !== 'admin' || nextStatus !== 'active')) {
    const admins = await get("SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND status = 'active'");
    if (Number(admins.c) <= 1) fail(400, 'At least one active administrator is required', 'validation');
  }
  if (patch.email === null && patch.mobile === null) {
    fail(400, 'A Gmail address or mobile number is required', 'validation');
  }

  const fields = Object.keys(patch);
  if (!fields.length) fail(400, 'Nothing to update', 'validation');
  fields.push('updated_at');
  patch.updated_at = nowIso();
  try {
    await run(
      `UPDATE users SET ${fields.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`,
      [...fields.map((f) => patch[f]), target.id],
    );
  } catch (error) {
    if (isUniqueViolation(error)) fail(409, 'That staff ID, Gmail or mobile number is already in use', 'conflict');
    throw error;
  }
  if (patch.status === 'disabled') await revokeUserSessions(target.id);
  await logAudit(req, 'user.updated', 'users', target.id, Object.keys(patch).join(','));
  const updated = await get('SELECT * FROM users WHERE id = ?', [target.id]);
  res.json({ user: publicUser(updated) });
});

api.post('/users/:id/password', requireRole('admin'), async (req, res) => {
  const target = await get('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!target) fail(404, 'Team member not found');
  const problem = passwordProblem(req.body?.password);
  if (problem) fail(400, problem, 'validation');
  await run('UPDATE users SET password_hash = ?, must_change_password = 1, updated_at = ? WHERE id = ?', [
    hashPassword(req.body.password),
    nowIso(),
    target.id,
  ]);
  await revokeUserSessions(target.id);
  await logAudit(req, 'user.password_reset', 'users', target.id);
  res.json({ ok: true });
});

api.post('/users/:id/status', requireRole('admin'), async (req, res) => {
  const target = await get('SELECT * FROM users WHERE id = ?', [req.params.id]);
  if (!target) fail(404, 'Team member not found');
  const status = oneOf(req.body?.status, ['active', 'disabled'], 'Status');
  if (target.id === req.user.id && status === 'disabled') {
    fail(400, 'You cannot disable your own account', 'validation');
  }
  if (target.role === 'admin' && status === 'disabled') {
    const admins = await get("SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND status = 'active'");
    if (Number(admins.c) <= 1) fail(400, 'At least one active administrator is required', 'validation');
  }
  await run('UPDATE users SET status = ?, updated_at = ? WHERE id = ?', [status, nowIso(), target.id]);
  if (status === 'disabled') await revokeUserSessions(target.id);
  await logAudit(req, status === 'disabled' ? 'user.disabled' : 'user.enabled', 'users', target.id);
  res.json({ ok: true, status });
});

/* --------------------------------------------------------------- attendance */

api.post('/attendance/check-in', requireAuth, async (req, res) => {
  const open = await get(
    "SELECT * FROM attendance WHERE user_id = ? AND status = 'on_duty' ORDER BY check_in_at DESC LIMIT 1",
    [req.user.id],
  );
  if (open) fail(409, 'You are already checked in. Check out before starting a new duty.', 'already_on_duty');
  const now = nowIso();
  const id = uuid();
  const workDate = dateInTz();
  const shift = req.user.shift || 'General';
  await run(
    `INSERT INTO attendance (id, user_id, work_date, shift, check_in_at, check_out_at, check_in_ip, check_out_ip, duty_minutes, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, req.user.id, workDate, shift, now, null, clientIp(req), null, null, 'on_duty', now, now],
  );
  const row = await get(
    'SELECT a.*, u.full_name, u.staff_id FROM attendance a JOIN users u ON u.id = a.user_id WHERE a.id = ?',
    [id],
  );
  await logAudit(req, 'attendance.check_in', 'attendance', id, workDate);
  emit('all', { type: 'attendance', userId: req.user.id, status: 'on_duty' });
  res.status(201).json({ attendance: shapeAttendance(row) });
});

api.post('/attendance/check-out', requireAuth, async (req, res) => {
  const open = await get(
    "SELECT * FROM attendance WHERE user_id = ? AND status = 'on_duty' ORDER BY check_in_at DESC LIMIT 1",
    [req.user.id],
  );
  if (!open) fail(409, 'You are not checked in.', 'not_on_duty');
  const now = nowIso();
  const minutes = minutesBetween(open.check_in_at, now);
  await run(
    "UPDATE attendance SET check_out_at = ?, check_out_ip = ?, duty_minutes = ?, status = 'completed', updated_at = ? WHERE id = ?",
    [now, clientIp(req), minutes, now, open.id],
  );
  const row = await get(
    'SELECT a.*, u.full_name, u.staff_id FROM attendance a JOIN users u ON u.id = a.user_id WHERE a.id = ?',
    [open.id],
  );
  await logAudit(req, 'attendance.check_out', 'attendance', open.id, `${minutes} minutes`);
  emit('all', { type: 'attendance', userId: req.user.id, status: 'completed' });
  res.json({ attendance: shapeAttendance(row) });
});

api.get('/attendance/me', requireAuth, async (req, res) => {
  const where = ['a.user_id = ?'];
  const params = [req.user.id];
  if (isDateString(req.query.from)) {
    where.push('a.work_date >= ?');
    params.push(req.query.from);
  }
  if (isDateString(req.query.to)) {
    where.push('a.work_date <= ?');
    params.push(req.query.to);
  }
  const rows = await all(
    `SELECT a.*, u.full_name, u.staff_id FROM attendance a JOIN users u ON u.id = a.user_id
      WHERE ${where.join(' AND ')} ORDER BY a.check_in_at DESC LIMIT 120`,
    params,
  );
  const open = rows.find((row) => row.status === 'on_duty') || null;
  res.json({
    records: rows.map(shapeAttendance),
    openShift: open ? shapeAttendance(open) : null,
    today: todayIso(),
  });
});

api.get('/attendance', requireRole(...ADMIN_ROLES), async (req, res) => {
  const where = [];
  const params = [];
  if (isDateString(req.query.date)) {
    where.push('a.work_date = ?');
    params.push(req.query.date);
  }
  if (isDateString(req.query.from)) {
    where.push('a.work_date >= ?');
    params.push(req.query.from);
  }
  if (isDateString(req.query.to)) {
    where.push('a.work_date <= ?');
    params.push(req.query.to);
  }
  if (req.query.userId) {
    where.push('a.user_id = ?');
    params.push(str(req.query.userId, { max: 64 }));
  }
  if (req.query.status) {
    where.push('a.status = ?');
    params.push(oneOf(req.query.status, ['on_duty', 'completed'], 'Status'));
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await all(
    `SELECT a.*, u.full_name, u.staff_id, u.shift AS user_shift, u.role
       FROM attendance a JOIN users u ON u.id = a.user_id
       ${clause}
      ORDER BY a.check_in_at DESC LIMIT 400`,
    params,
  );
  res.json({ records: rows.map(shapeAttendance) });
});

api.get('/attendance/live', requireRole(...ADMIN_ROLES), async (req, res) => {
  const today = todayIso();
  const staff = await all(
    `SELECT u.*,
            (SELECT a.check_in_at FROM attendance a WHERE a.user_id = u.id AND a.status = 'on_duty' ORDER BY a.check_in_at DESC LIMIT 1) AS open_since,
            (SELECT a.id FROM attendance a WHERE a.user_id = u.id AND a.status = 'on_duty' ORDER BY a.check_in_at DESC LIMIT 1) AS open_id,
            (SELECT a.check_in_at FROM attendance a WHERE a.user_id = u.id AND a.work_date = ? ORDER BY a.check_in_at DESC LIMIT 1) AS today_in,
            (SELECT a.check_out_at FROM attendance a WHERE a.user_id = u.id AND a.work_date = ? AND a.check_out_at IS NOT NULL ORDER BY a.check_out_at DESC LIMIT 1) AS today_out,
            (SELECT a.duty_minutes FROM attendance a WHERE a.user_id = u.id AND a.work_date = ? AND a.duty_minutes IS NOT NULL ORDER BY a.check_out_at DESC LIMIT 1) AS today_minutes
       FROM users u
      WHERE u.role IN ('guard','cctv','manager') AND u.status = 'active'
      ORDER BY CASE WHEN u.id IN (SELECT user_id FROM attendance WHERE status = 'on_duty') THEN 0 ELSE 1 END, u.full_name`,
    [today, today, today],
  );
  const onDuty = staff.filter((s) => s.open_since);
  const completed = staff.filter((s) => !s.open_since && s.today_in);
  res.json({
    today,
    total: staff.length,
    onDutyCount: onDuty.length,
    roster: staff.map((s) => ({
      userId: s.id,
      fullName: s.full_name,
      staffId: s.staff_id,
      role: s.role,
      shift: s.shift,
      status: s.open_since ? 'on_duty' : s.today_in ? 'completed' : 'off_duty',
      onDutySince: s.open_since || null,
      todayCheckIn: s.today_in || null,
      todayCheckOut: s.today_out || null,
      todayMinutes: s.today_minutes === null || s.today_minutes === undefined ? null : Number(s.today_minutes),
    })),
    onDuty: onDuty.length,
    completedToday: completed.length,
  });
});

/* ------------------------------------------------------------------ reports */

function reportFilters(query, scopedUserId) {
  const where = [];
  const params = [];
  if (scopedUserId) {
    where.push('r.user_id = ?');
    params.push(scopedUserId);
  }
  if (query.userId && !scopedUserId) {
    where.push('r.user_id = ?');
    params.push(str(query.userId, { max: 64 }));
  }
  const q = str(query.q, { max: 100 });
  if (q) {
    where.push(
      '(LOWER(r.title) LIKE ? OR LOWER(r.details) LIKE ? OR LOWER(u.full_name) LIKE ? OR LOWER(u.staff_id) LIKE ? OR LOWER(r.location) LIKE ?)',
    );
    const like = `%${q.toLowerCase()}%`;
    params.push(like, like, like, like, like);
  }
  if (query.category) {
    where.push('r.category = ?');
    params.push(oneOf(query.category, REPORT_CATEGORIES, 'Category'));
  }
  if (query.status) {
    where.push('r.status = ?');
    params.push(oneOf(query.status, REPORT_STATUSES, 'Status'));
  }
  if (query.priority) {
    where.push('r.priority = ?');
    params.push(oneOf(query.priority, PRIORITIES, 'Priority'));
  }
  if (isDateString(query.from)) {
    where.push('r.report_date >= ?');
    params.push(query.from);
  }
  if (isDateString(query.to)) {
    where.push('r.report_date <= ?');
    params.push(query.to);
  }
  return { clause: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

api.get('/reports', requireAuth, async (req, res) => {
  const scoped = ADMIN_ROLES.includes(req.user.role) ? null : req.user.id;
  const { clause, params } = reportFilters(req.query, scoped);
  const rows = await all(
    `SELECT r.*, u.full_name, u.staff_id, u.shift AS user_shift, rv.full_name AS reviewed_by_name
       FROM reports r
       JOIN users u ON u.id = r.user_id
       LEFT JOIN users rv ON rv.id = r.reviewed_by
       ${clause}
      ORDER BY r.report_date DESC, r.created_at DESC
      LIMIT 300`,
    params,
  );
  const photos = await photosFor('report', rows.map((r) => r.id));
  res.json({ reports: rows.map((row) => shapeReport(row, photos.get(row.id) || null)) });
});

api.post('/reports', requireAuth, async (req, res) => {
  const body = req.body || {};
  const category = oneOf(body.category, REPORT_CATEGORIES, 'Category');
  const title = str(body.title, { max: 140, required: true, field: 'Title' });
  const details = str(body.details, { max: 5000, required: true, field: 'Report details' });
  const priority = oneOf(body.priority || 'normal', PRIORITIES, 'Priority');
  const reportDate = isDateString(body.reportDate) ? body.reportDate : todayIso();
  const shift = body.shift ? oneOf(body.shift, SHIFTS, 'Shift') : req.user.shift || 'General';
  const photo = parsePhoto(body.photo, body.photoName);

  const id = uuid();
  const now = nowIso();
  await run(
    `INSERT INTO reports (id, user_id, report_date, shift, category, title, details, priority, status, review_note, reviewed_by, reviewed_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, req.user.id, reportDate, shift, category, title, details, priority, 'submitted', null, null, null, now, now],
  );
  if (photo) {
    await run(
      'INSERT INTO attachments (id, entity_type, entity_id, owner_id, file_name, mime, size, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [uuid(), 'report', id, req.user.id, photo.fileName, photo.mime, photo.size, photo.data, now],
    );
  }
  await logAudit(req, 'report.submitted', 'reports', id, `${category}/${priority}`);
  const recipients = await adminIds();
  await notify(recipients, {
    type: 'report',
    title: `New ${CATEGORY_LABELS[category]} report`,
    body: `${req.user.full_name}: ${title}`,
    link: '/reports',
  });
  emit('all', { type: 'report' });
  const row = await get(
    `SELECT r.*, u.full_name, u.staff_id, u.shift AS user_shift FROM reports r JOIN users u ON u.id = r.user_id WHERE r.id = ?`,
    [id],
  );
  const photos = await photosFor('report', [id]);
  res.status(201).json({ report: shapeReport(row, photos.get(id) || null) });
});

/* Registered before /reports/:id so the literal path wins. */
api.get('/reports/export', requireRole(...ADMIN_ROLES), async (req, res) => {
  const format = String(req.query.format || 'pdf').toLowerCase();
  const { clause, params } = reportFilters(req.query, null);
  const rows = await all(
    `SELECT r.*, u.full_name, u.staff_id, u.shift AS user_shift, rv.full_name AS reviewed_by_name
       FROM reports r JOIN users u ON u.id = r.user_id LEFT JOIN users rv ON rv.id = r.reviewed_by
       ${clause}
      ORDER BY r.report_date DESC, r.created_at DESC
      LIMIT 2000`,
    params,
  );
  const meta = {
    hotelName: HOTEL_NAME,
    generatedAt: nowIso(),
    generatedBy: req.user.full_name,
    rangeLabel: [req.query.from, req.query.to].filter(Boolean).join(' → ') || 'All dates',
  };
  const stamp = new Date().toISOString().slice(0, 10);
  await logAudit(req, 'report.exported', 'reports', null, `${format} (${rows.length} rows)`);
  if (format === 'xlsx' || format === 'excel') {
    const buffer = await buildReportXlsx(rows, meta);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="duty-reports-${stamp}.xlsx"`);
    return res.send(buffer);
  }
  if (format !== 'pdf') fail(400, 'format must be pdf or xlsx', 'validation');
  const buffer = await buildReportPdf(rows, meta);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="duty-reports-${stamp}.pdf"`);
  return res.send(buffer);
});

api.get('/reports/:id', requireAuth, async (req, res) => {
  const row = await get(
    `SELECT r.*, u.full_name, u.staff_id, u.shift AS user_shift, rv.full_name AS reviewed_by_name
       FROM reports r JOIN users u ON u.id = r.user_id LEFT JOIN users rv ON rv.id = r.reviewed_by
      WHERE r.id = ?`,
    [req.params.id],
  );
  if (!row) fail(404, 'Report not found');
  if (!ADMIN_ROLES.includes(req.user.role) && row.user_id !== req.user.id) {
    fail(403, 'You can only view your own reports');
  }
  const photos = await photosFor('report', [row.id]);
  res.json({ report: shapeReport(row, photos.get(row.id) || null) });
});

api.patch('/reports/:id', requireRole(...ADMIN_ROLES), async (req, res) => {
  const row = await get('SELECT * FROM reports WHERE id = ?', [req.params.id]);
  if (!row) fail(404, 'Report not found');
  const status = oneOf(req.body?.status, REPORT_STATUSES, 'Status');
  const note = str(req.body?.reviewNote, { max: 2000 });
  await run('UPDATE reports SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ?', [
    status,
    note || row.review_note || null,
    req.user.id,
    nowIso(),
    nowIso(),
    row.id,
  ]);
  await logAudit(req, 'report.reviewed', 'reports', row.id, status);
  await notify([row.user_id], {
    type: 'report_review',
    title: 'Your report was reviewed',
    body: note ? note.slice(0, 120) : `Status: ${status.replace('_', ' ')}`,
    link: '/reports',
  });
  emit([row.user_id], { type: 'report' });
  res.json({ ok: true });
});

/* --------------------------------------------------------------------- cctv */

api.get('/cctv', requireAuth, async (req, res) => {
  const where = [];
  const params = [];
  if (!ADMIN_ROLES.includes(req.user.role) && req.user.role !== 'cctv') {
    where.push('c.user_id = ?');
    params.push(req.user.id);
  }
  if (req.query.status) {
    where.push('c.status = ?');
    params.push(oneOf(req.query.status, CCTV_STATUSES, 'Status'));
  }
  if (req.query.priority) {
    where.push('c.priority = ?');
    params.push(oneOf(req.query.priority, PRIORITIES, 'Priority'));
  }
  const q = str(req.query.q, { max: 100 });
  if (q) {
    where.push('(LOWER(c.location) LIKE ? OR LOWER(c.description) LIKE ? OR LOWER(u.full_name) LIKE ?)');
    const like = `%${q.toLowerCase()}%`;
    params.push(like, like, like);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = await all(
    `SELECT c.*, u.full_name, u.staff_id, rb.full_name AS responded_by_name
       FROM cctv_requests c
       JOIN users u ON u.id = c.user_id
       LEFT JOIN users rb ON rb.id = c.responded_by
       ${clause}
      ORDER BY CASE c.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, c.created_at DESC
      LIMIT 300`,
    params,
  );
  const photos = await photosFor('cctv', rows.map((r) => r.id));
  res.json({ requests: rows.map((row) => shapeCctv(row, photos.get(row.id) || null)) });
});

api.post('/cctv', requireAuth, async (req, res) => {
  const body = req.body || {};
  const location = str(body.location, { max: 140, required: true, field: 'CCTV location' });
  const description = str(body.description, { max: 3000, required: true, field: 'Description' });
  const priority = oneOf(body.priority || 'normal', PRIORITIES, 'Priority');
  const requestDate = isDateString(body.requestDate) ? body.requestDate : todayIso();
  const requestTime = str(body.requestTime, { max: 5 }) || null;
  if (requestTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(requestTime)) {
    fail(400, 'Time must use HH:MM format', 'validation');
  }
  const photo = parsePhoto(body.photo, body.photoName);
  const id = uuid();
  const now = nowIso();
  await run(
    `INSERT INTO cctv_requests (id, user_id, location, description, request_date, request_time, priority, status, response, responded_by, responded_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, req.user.id, location, description, requestDate, requestTime, priority, 'pending', null, null, null, now, now],
  );
  if (photo) {
    await run(
      'INSERT INTO attachments (id, entity_type, entity_id, owner_id, file_name, mime, size, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [uuid(), 'cctv', id, req.user.id, photo.fileName, photo.mime, photo.size, photo.data, now],
    );
  }
  await logAudit(req, 'cctv.created', 'cctv_requests', id, `${location} (${priority})`);
  const recipients = [...(await adminIds()), ...(await cctvStaffIds())];
  await notify(recipients, {
    type: 'cctv',
    title: `CCTV request: ${priority.toUpperCase()} priority`,
    body: `${req.user.full_name} — ${location}`,
    link: '/cctv',
  });
  emit('all', { type: 'cctv' });
  const row = await get(
    `SELECT c.*, u.full_name, u.staff_id FROM cctv_requests c JOIN users u ON u.id = c.user_id WHERE c.id = ?`,
    [id],
  );
  const photos = await photosFor('cctv', [id]);
  res.status(201).json({ request: shapeCctv(row, photos.get(id) || null) });
});

api.patch('/cctv/:id', requireRole('admin', 'manager', 'cctv'), async (req, res) => {
  const row = await get('SELECT * FROM cctv_requests WHERE id = ?', [req.params.id]);
  if (!row) fail(404, 'CCTV request not found');
  const status = oneOf(req.body?.status, CCTV_STATUSES, 'Status');
  const response = str(req.body?.response, { max: 2000 });
  if ((status === 'completed' || status === 'rejected') && !response) {
    fail(400, 'Add a short response before closing the request', 'validation');
  }
  await run(
    'UPDATE cctv_requests SET status = ?, response = ?, responded_by = ?, responded_at = ?, updated_at = ? WHERE id = ?',
    [status, response || row.response || null, req.user.id, nowIso(), nowIso(), row.id],
  );
  await logAudit(req, 'cctv.updated', 'cctv_requests', row.id, status);
  await notify([row.user_id], {
    type: 'cctv_update',
    title: `CCTV request ${status.replace('_', ' ')}`,
    body: response ? response.slice(0, 120) : `Status updated by ${req.user.full_name}`,
    link: '/cctv',
  });
  emit([row.user_id], { type: 'cctv' });
  res.json({ ok: true });
});

/* ----------------------------------------------------------------- messaging */

api.get('/threads', requireAuth, async (req, res) => {
  const user = req.user;
  const contacts = ADMIN_ROLES.includes(user.role)
    ? await all("SELECT * FROM users WHERE id <> ? AND status = 'active' ORDER BY role, full_name", [user.id])
    : await all(
        "SELECT * FROM users WHERE id <> ? AND status = 'active' AND role IN ('admin','manager') ORDER BY role, full_name",
        [user.id],
      );
  const recent = await all(
    `SELECT m.*, u.full_name AS sender_name FROM messages m JOIN users u ON u.id = m.sender_id
      WHERE m.thread_key = 'department' OR m.thread_key LIKE ? OR m.thread_key LIKE ?
      ORDER BY m.created_at DESC LIMIT 500`,
    [`${user.id}:%`, `%:${user.id}`],
  );
  const unread = await unreadMap(user.id);
  const lastByKey = new Map();
  for (const message of recent) {
    if (!lastByKey.has(message.thread_key)) {
      lastByKey.set(message.thread_key, {
        body: message.body,
        senderName: message.sender_name,
        senderId: message.sender_id,
        kind: message.kind,
        createdAt: message.created_at,
      });
    }
  }
  const threads = [
    {
      threadKey: 'department',
      type: 'department',
      title: 'Department Group',
      subtitle: 'All guards, CCTV staff & Security Manager',
      peer: null,
      lastMessage: lastByKey.get('department') || null,
      unread: unread.get('department') || 0,
    },
  ];
  for (const contact of contacts) {
    const key = directKey(user.id, contact.id);
    threads.push({
      threadKey: key,
      type: 'direct',
      title: contact.full_name,
      subtitle: `${ROLE_LABELS[contact.role] || contact.role}${contact.shift ? ` • ${contact.shift}` : ''}`,
      peer: publicUser(contact),
      lastMessage: lastByKey.get(key) || null,
      unread: unread.get(key) || 0,
    });
  }
  threads.sort((a, b) => {
    if (a.type === 'department' && b.type !== 'department') return -1;
    if (b.type === 'department' && a.type !== 'department') return 1;
    const at = a.lastMessage?.createdAt || '';
    const bt = b.lastMessage?.createdAt || '';
    if (at === bt) return a.title.localeCompare(b.title);
    return bt.localeCompare(at);
  });
  res.json({ threads });
});

api.get('/messages', requireAuth, async (req, res) => {
  const { threadKey } = await resolveThread(req.user, req.query.thread);
  const rows = await all(
    `SELECT m.*, u.full_name AS sender_name, u.role AS sender_role FROM messages m JOIN users u ON u.id = m.sender_id
      WHERE m.thread_key = ? ORDER BY m.created_at ASC LIMIT 300`,
    [threadKey],
  );
  const photos = await photosFor('message', rows.map((r) => r.id));
  res.json({
    threadKey,
    messages: rows.map((row) => ({
      id: row.id,
      threadKey: row.thread_key,
      senderId: row.sender_id,
      senderName: row.sender_name,
      senderRole: row.sender_role,
      body: row.body,
      kind: row.kind,
      createdAt: row.created_at,
      photo: photos.get(row.id) || null,
      mine: row.sender_id === req.user.id,
    })),
  });
});

api.post('/messages', requireAuth, async (req, res) => {
  const body = req.body || {};
  const { threadKey, threadType, peerId } = await resolveThread(req.user, body.thread);
  const text = str(body.body, { max: 2000 });
  const photo = parsePhoto(body.photo, body.photoName);
  if (!text && !photo) fail(400, 'Write a message or attach a photo', 'validation');
  const kind = body.kind === 'announcement' ? 'announcement' : 'message';
  if (kind === 'announcement' && (!ADMIN_ROLES.includes(req.user.role) || threadType !== 'department')) {
    fail(403, 'Only the Security Admin or Manager can post announcements to the department', 'forbidden');
  }
  const id = uuid();
  const now = nowIso();
  await run('INSERT INTO messages (id, thread_type, thread_key, sender_id, body, kind, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [
    id,
    threadType,
    threadKey,
    req.user.id,
    text || '📷 Photo',
    kind,
    now,
  ]);
  if (photo) {
    await run(
      'INSERT INTO attachments (id, entity_type, entity_id, owner_id, file_name, mime, size, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [uuid(), 'message', id, req.user.id, photo.fileName, photo.mime, photo.size, photo.data, now],
    );
  }
  await run('INSERT INTO thread_reads (user_id, thread_key, last_read_at) VALUES (?, ?, ?) ON CONFLICT (user_id, thread_key) DO UPDATE SET last_read_at = ?', [
    req.user.id,
    threadKey,
    now,
    now,
  ]);

  const photos = await photosFor('message', [id]);
  const message = {
    id,
    threadKey,
    senderId: req.user.id,
    senderName: req.user.full_name,
    senderRole: req.user.role,
    body: text || '📷 Photo',
    kind,
    createdAt: now,
    photo: photos.get(id) || null,
    mine: true,
  };

  if (threadType === 'department') {
    emit('all', { type: 'message', threadKey, kind, senderName: req.user.full_name });
    const staff = await all("SELECT id FROM users WHERE status = 'active' AND id <> ?", [req.user.id]);
    if (kind === 'announcement') {
      await notify(
        staff.map((s) => s.id),
        { type: 'announcement', title: 'New department announcement', body: (text || 'Photo').slice(0, 120), link: '/messages' },
      );
    }
  } else {
    emit([req.user.id, peerId], { type: 'message', threadKey, senderName: req.user.full_name });
    await notify([peerId], {
      type: 'message',
      title: `New private message from ${req.user.full_name}`,
      body: (text || 'Photo').slice(0, 120),
      link: '/messages',
    });
  }
  res.status(201).json({ message });
});

api.post('/messages/read', requireAuth, async (req, res) => {
  const { threadKey } = await resolveThread(req.user, req.body?.thread);
  const now = nowIso();
  await run(
    'INSERT INTO thread_reads (user_id, thread_key, last_read_at) VALUES (?, ?, ?) ON CONFLICT (user_id, thread_key) DO UPDATE SET last_read_at = ?',
    [req.user.id, threadKey, now, now],
  );
  res.json({ ok: true, threadKey, lastReadAt: now });
});

api.get('/events', requireAuth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write('retry: 5000\n\n');
  addClient(req.user.id, res);
  const heartbeat = setInterval(() => {
    try {
      res.write(': keep-alive\n\n');
    } catch {
      /* ignore */
    }
  }, 25000);
  if (typeof heartbeat.unref === 'function') heartbeat.unref();
  req.on('close', () => {
    clearInterval(heartbeat);
    removeClient(req.user.id, res);
    res.end();
  });
});

/* --------------------------------------------------------------------- files */

api.get('/files/:id', requireAuth, async (req, res) => {
  const file = await get('SELECT * FROM attachments WHERE id = ?', [req.params.id]);
  if (!file) fail(404, 'File not found');
  const user = req.user;
  if (file.entity_type === 'report') {
    const row = await get('SELECT user_id FROM reports WHERE id = ?', [file.entity_id]);
    if (!row) fail(404, 'File not found');
    if (row.user_id !== user.id && !ADMIN_ROLES.includes(user.role)) fail(403, 'You cannot view this photo');
  } else if (file.entity_type === 'cctv') {
    const row = await get('SELECT user_id FROM cctv_requests WHERE id = ?', [file.entity_id]);
    if (!row) fail(404, 'File not found');
    if (row.user_id !== user.id && !ADMIN_ROLES.includes(user.role) && user.role !== 'cctv') {
      fail(403, 'You cannot view this photo');
    }
  } else if (file.entity_type === 'message') {
    const row = await get('SELECT thread_key FROM messages WHERE id = ?', [file.entity_id]);
    if (!row) fail(404, 'File not found');
    if (row.thread_key !== 'department' && !row.thread_key.split(':').includes(user.id)) {
      fail(403, 'You cannot view this photo');
    }
  } else {
    fail(403, 'You cannot view this photo');
  }
  res.setHeader('Content-Type', file.mime);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('Content-Disposition', `inline; filename="${String(file.file_name || 'photo').replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
  res.send(Buffer.from(file.data, 'base64'));
});

/* --------------------------------------------------- notifications/dashboard */

api.get('/notifications', requireAuth, async (req, res) => {
  const rows = await all('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 40', [req.user.id]);
  const unread = await get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL', [req.user.id]);
  res.json({
    notifications: rows.map((row) => ({
      id: row.id,
      type: row.type,
      title: row.title,
      body: row.body,
      link: row.link,
      readAt: row.read_at,
      createdAt: row.created_at,
    })),
    unread: Number(unread.c),
  });
});

api.post('/notifications/read', requireAuth, async (req, res) => {
  if (req.body?.id) {
    await run('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?', [nowIso(), req.body.id, req.user.id]);
  } else {
    await run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', [nowIso(), req.user.id]);
  }
  res.json({ ok: true });
});

api.get('/dashboard', requireAuth, async (req, res) => {
  const user = req.user;
  const today = todayIso();
  const unread = await unreadMap(user.id);
  let unreadMessages = 0;
  for (const value of unread.values()) unreadMessages += value;
  const notificationsRow = await get(
    'SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL',
    [user.id],
  );

  if (ADMIN_ROLES.includes(user.role)) {
    const guards = await get("SELECT COUNT(*) AS c FROM users WHERE role = 'guard' AND status = 'active'");
    const disabled = await get("SELECT COUNT(*) AS c FROM users WHERE status = 'disabled'");
    const onDuty = await all(
      `SELECT a.check_in_at, a.shift, u.full_name, u.staff_id FROM attendance a JOIN users u ON u.id = a.user_id
        WHERE a.status = 'on_duty' ORDER BY a.check_in_at ASC`,
    );
    const reportsToday = await get('SELECT COUNT(*) AS c FROM reports WHERE report_date = ?', [today]);
    const reportsPending = await get("SELECT COUNT(*) AS c FROM reports WHERE status = 'submitted'");
    const cctvOpen = await get("SELECT COUNT(*) AS c FROM cctv_requests WHERE status IN ('pending','acknowledged','in_progress')");
    const recentReports = await all(
      `SELECT r.*, u.full_name, u.staff_id, u.shift AS user_shift FROM reports r JOIN users u ON u.id = r.user_id
        ORDER BY r.created_at DESC LIMIT 5`,
    );
    const week = await get(
      'SELECT COALESCE(SUM(duty_minutes), 0) AS m FROM attendance WHERE check_out_at IS NOT NULL AND work_date >= ?',
      [dateInTz(new Date(Date.now() - 6 * 86400000))],
    );
    const photos = await photosFor('report', recentReports.map((r) => r.id));
    return res.json({
      role: user.role,
      today,
      stats: {
        guards: Number(guards.c),
        disabled: Number(disabled.c),
        onDuty: onDuty.length,
        reportsToday: Number(reportsToday.c),
        reportsPending: Number(reportsPending.c),
        cctvOpen: Number(cctvOpen.c),
        unreadMessages,
        notifications: Number(notificationsRow.c),
        dutyHoursThisWeek: Math.round(Number(week.m) / 60),
      },
      onDuty: onDuty.map((row) => ({
        fullName: row.full_name,
        staffId: row.staff_id,
        shift: row.shift,
        since: row.check_in_at,
      })),
      recentReports: recentReports.map((row) => shapeReport(row, photos.get(row.id) || null)),
    });
  }

  const open = await get(
    "SELECT * FROM attendance WHERE user_id = ? AND status = 'on_duty' ORDER BY check_in_at DESC LIMIT 1",
    [user.id],
  );
  const todayRecord = await get(
    'SELECT * FROM attendance WHERE user_id = ? AND work_date = ? ORDER BY check_in_at DESC LIMIT 1',
    [user.id, today],
  );
  const week = await get(
    'SELECT COALESCE(SUM(duty_minutes), 0) AS m, COUNT(*) AS c FROM attendance WHERE user_id = ? AND check_out_at IS NOT NULL AND work_date >= ?',
    [user.id, dateInTz(new Date(Date.now() - 6 * 86400000))],
  );
  const myReports = await get('SELECT COUNT(*) AS c FROM reports WHERE user_id = ? AND report_date = ?', [user.id, today]);
  const cctvOpen = await get(
    "SELECT COUNT(*) AS c FROM cctv_requests WHERE user_id = ? AND status IN ('pending','acknowledged','in_progress')",
    [user.id],
  );
  const announcements = await all(
    "SELECT m.*, u.full_name AS sender_name FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.kind = 'announcement' ORDER BY m.created_at DESC LIMIT 3",
  );
  res.json({
    role: user.role,
    today,
    shift: user.shift,
    duty: {
      status: open ? 'on_duty' : todayRecord ? 'completed' : 'off_duty',
      openShift: open ? shapeAttendance(open) : null,
      todayRecord: todayRecord ? shapeAttendance(todayRecord) : null,
    },
    stats: {
      dutyHoursThisWeek: Math.round(Number(week.m) / 60),
      shiftsThisWeek: Number(week.c),
      reportsToday: Number(myReports.c),
      cctvOpen: Number(cctvOpen.c),
      unreadMessages,
      notifications: Number(notificationsRow.c),
    },
    announcements: announcements.map((row) => ({
      id: row.id,
      body: row.body,
      senderName: row.sender_name,
      createdAt: row.created_at,
    })),
  });
});

api.get('/audit', requireRole('admin'), async (req, res) => {
  const rows = await all('SELECT * FROM audit_log ORDER BY created_at DESC LIMIT 120');
  res.json({
    entries: rows.map((row) => ({
      id: row.id,
      actorName: row.actor_name,
      action: row.action,
      entity: row.entity,
      entityId: row.entity_id,
      detail: row.detail,
      ip: row.ip,
      createdAt: row.created_at,
    })),
  });
});

/* --------------------------------------------------------------- error trap */

api.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found', code: 'not_found' });
});
