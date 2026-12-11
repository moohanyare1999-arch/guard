/**
 * End-to-end API tests for HOTEL SECURITY COMMAND.
 *
 * Boots the real server against a throw-away database file and exercises the
 * complete workflow: setup, guard provisioning, authentication, attendance
 * stamping, report submission with photo, PDF/Excel export, CCTV requests,
 * private + department messaging and cross-guard data isolation.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const PORT = 4599;
const BASE = `http://127.0.0.1:${PORT}`;
const DB_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hsc-')), 'test.db');

let server;

function startServer() {
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(PORT), DB_FILE, NODE_ENV: 'test', SESSION_SECRET: 'test-secret' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const timer = setTimeout(() => reject(new Error(`server did not start:\n${output}`)), 30000);
    server.stdout.on('data', (chunk) => {
      output += chunk.toString();
      if (output.toLowerCase().includes('listening')) {
        clearTimeout(timer);
        resolve();
      }
    });
    server.stderr.on('data', (chunk) => {
      output += chunk.toString();
    });
    server.on('exit', (code) => {
      if (code !== 0 && !output.toLowerCase().includes('listening')) {
        clearTimeout(timer);
        reject(new Error(`server exited with ${code}:\n${output}`));
      }
    });
  });
}

/** Tiny cookie-aware fetch client so each persona keeps its own session. */
class Client {
  constructor() {
    this.cookie = '';
  }

  async call(method, route, body) {
    const res = await fetch(`${BASE}${route}`, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(this.cookie ? { cookie: this.cookie } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0];
    const type = res.headers.get('content-type') || '';
    const payload = type.includes('application/json') ? await res.json() : await res.arrayBuffer();
    return { status: res.status, payload, headers: res.headers };
  }

  get(route) {
    return this.call('GET', route);
  }

  post(route, body = {}) {
    return this.call('POST', route, body);
  }

  patch(route, body = {}) {
    return this.call('PATCH', route, body);
  }
}

const ADMIN = {
  fullName: 'Ayaan Security Director',
  email: 'director@gmail.com',
  mobile: '+252611000001',
  password: 'CommandPass2026',
};
const admin = new Client();
const guardA = new Client();
const guardB = new Client();
let adminId = '';
let guardAId = '';
let guardBId = '';
let directKey = '';
let reportId = '';
let cctvId = '';

// 1x1 transparent PNG
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';

before(async () => {
  await startServer();
});

after(() => {
  server?.kill('SIGKILL');
  fs.rmSync(path.dirname(DB_FILE), { recursive: true, force: true });
});

describe('platform setup and authentication', () => {
  it('reports a fresh install needing setup', async () => {
    const res = await admin.get('/api/setup/status');
    assert.equal(res.status, 200);
    assert.equal(res.payload.needsSetup, true);
  });

  it('creates the administrator account and starts a session', async () => {
    const res = await admin.post('/api/setup', {
      ...ADMIN,
      confirmPassword: ADMIN.password,
      hotelName: 'Grand Meridian Hotel',
    });
    assert.equal(res.status, 201, JSON.stringify(res.payload));
    assert.equal(res.payload.user.role, 'admin');
    adminId = res.payload.user.id;
    assert.ok(admin.cookie.startsWith('hsc_session='), 'setup must sign the admin in');
  });

  it('refuses a second setup once an administrator exists', async () => {
    const res = await new Client().post('/api/setup', {
      ...ADMIN,
      confirmPassword: ADMIN.password,
      email: 'other@gmail.com',
    });
    assert.equal(res.status, 403);
  });

  it('rejects a wrong password without revealing which field failed', async () => {
    const res = await new Client().post('/api/auth/login', { identifier: ADMIN.email, password: 'wrong-password' });
    assert.equal(res.status, 401);
    assert.match(res.payload.error, /Incorrect/i);
  });
});

describe('guard account management', () => {
  it('creates two guard accounts with staff IDs, Gmail, mobile and shift', async () => {
    const a = await admin.post('/api/users', {
      fullName: 'Ahmed Yusuf',
      staffId: 'HS-1001',
      email: 'ahmed.guard@gmail.com',
      mobile: '+252611110001',
      password: 'GuardPass2026',
      shift: 'Morning',
      post: 'Main Lobby',
      role: 'guard',
    });
    assert.equal(a.status, 201, JSON.stringify(a.payload));
    guardAId = a.payload.user.id;
    assert.equal(a.payload.user.staffId, 'HS-1001');
    assert.equal(a.payload.user.status, 'active');

    const b = await admin.post('/api/users', {
      fullName: 'Fatima Noor',
      staffId: 'HS-1002',
      email: 'fatima.guard@gmail.com',
      mobile: '+252611110002',
      password: 'GuardPass2026',
      shift: 'Night',
      role: 'guard',
    });
    assert.equal(b.status, 201, JSON.stringify(b.payload));
    guardBId = b.payload.user.id;
  });

  it('rejects duplicate logins and weak passwords', async () => {
    const dup = await admin.post('/api/users', {
      fullName: 'Duplicate Guard',
      email: 'ahmed.guard@gmail.com',
      password: 'GuardPass2026',
    });
    assert.equal(dup.status, 409);

    const weak = await admin.post('/api/users', {
      fullName: 'Weak Guard',
      email: 'weak@gmail.com',
      password: 'short',
    });
    assert.equal(weak.status, 400);
  });

  it('lists all personnel for the administrator', async () => {
    const res = await admin.get('/api/users');
    assert.equal(res.status, 200);
    assert.equal(res.payload.users.length, 3);
    assert.ok(res.payload.users.every((user) => !('passwordHash' in user) && !('password_hash' in user)));
  });

  it('lets a guard sign in with Gmail and with mobile number', async () => {
    const byEmail = await guardA.post('/api/auth/login', {
      identifier: 'ahmed.guard@gmail.com',
      password: 'GuardPass2026',
    });
    assert.equal(byEmail.status, 200, JSON.stringify(byEmail.payload));
    assert.equal(byEmail.payload.user.fullName, 'Ahmed Yusuf');

    const byMobile = await guardB.post('/api/auth/login', {
      identifier: '+252611110002',
      password: 'GuardPass2026',
    });
    assert.equal(byMobile.status, 200, JSON.stringify(byMobile.payload));
  });

  it('blocks guards from administrative endpoints', async () => {
    const users = await guardA.get('/api/users');
    assert.equal(users.status, 403);
    const audit = await guardA.get('/api/audit');
    assert.equal(audit.status, 403);
  });
});

describe('server-stamped attendance', () => {
  it('stamps check-in with the server clock and shift', async () => {
    const before = Date.now();
    const res = await guardA.post('/api/attendance/check-in');
    assert.equal(res.status, 201, JSON.stringify(res.payload));
    const record = res.payload.attendance;
    assert.equal(record.userId, guardAId);
    assert.equal(record.status, 'on_duty');
    assert.equal(record.shift, 'Morning');
    assert.equal(record.checkOutAt, null);
    const stamped = new Date(record.checkInAt).getTime();
    assert.ok(stamped >= before - 2000 && stamped <= Date.now() + 2000, 'check-in must be server time');
  });

  it('refuses a second check-in while on duty', async () => {
    const res = await guardA.post('/api/attendance/check-in');
    assert.equal(res.status, 409);
  });

  it('has no endpoint that lets a guard rewrite timestamps', async () => {
    const res = await guardA.patch(`/api/attendance/${guardAId}`, { checkInAt: '2020-01-01T00:00:00.000Z' });
    assert.equal(res.status, 404);
    const direct = await guardA.post('/api/attendance/check-in', { checkInAt: '2020-01-01T00:00:00.000Z' });
    assert.equal(direct.status, 409, 'payload timestamps must be ignored');
  });

  it('records check-out and computes duty minutes', async () => {
    const res = await guardA.post('/api/attendance/check-out');
    assert.equal(res.status, 200, JSON.stringify(res.payload));
    assert.equal(res.payload.attendance.status, 'completed');
    assert.ok(res.payload.attendance.checkOutAt);
    assert.equal(typeof res.payload.attendance.dutyMinutes, 'number');
  });

  it('shows the administrator the live duty status of every guard', async () => {
    const res = await admin.get('/api/attendance/live');
    assert.equal(res.status, 200);
    const roster = res.payload.roster;
    assert.ok(Array.isArray(roster) && roster.length >= 2);
    const ahmed = roster.find((entry) => entry.userId === guardAId);
    assert.equal(ahmed.status, 'completed');
    assert.ok(ahmed.todayCheckOut);
  });

  it('keeps attendance private to each guard', async () => {
    const checkIn = await guardB.post('/api/attendance/check-in');
    assert.equal(checkIn.status, 201);
    const mine = await guardB.get('/api/attendance/me');
    assert.equal(mine.status, 200);
    assert.ok(mine.payload.records.length >= 1);
    assert.ok(mine.payload.records.every((record) => record.userId === guardBId));
    assert.equal(mine.payload.openShift.userId, guardBId);
  });
});

describe('daily duty reports', () => {
  it('accepts a report with a photo attachment', async () => {
    const res = await guardA.post('/api/reports', {
      category: 'vip',
      title: 'VIP floor sweep completed',
      details: 'Swept floors 12-14 before arrival. All service corridors secured and camera 14 verified.',
      priority: 'high',
      shift: 'Morning',
      photo: PNG,
      photoName: 'sweep.png',
    });
    assert.equal(res.status, 201, JSON.stringify(res.payload));
    reportId = res.payload.report.id;
    assert.equal(res.payload.report.status, 'submitted');
    assert.equal(res.payload.report.photo.mime, 'image/png');
  });

  it('validates required report content', async () => {
    const res = await guardA.post('/api/reports', { category: 'incident', title: '', details: '' });
    assert.equal(res.status, 400);
  });

  it('shows the guard only their own reports', async () => {
    const res = await guardB.get('/api/reports');
    assert.equal(res.status, 200);
    assert.equal(res.payload.reports.length, 0);
  });

  it('lets the administrator search and review reports', async () => {
    const search = await admin.get('/api/reports?q=sweep');
    assert.equal(search.status, 200);
    assert.equal(search.payload.reports.length, 1);

    const review = await admin.patch(`/api/reports/${reportId}`, {
      status: 'reviewed',
      reviewNote: 'Verified against CCTV. Good work.',
    });
    assert.equal(review.status, 200, JSON.stringify(review.payload));

    const after = await admin.get(`/api/reports/${reportId}`);
    assert.equal(after.status, 200);
    assert.equal(after.payload.report.status, 'reviewed');
    assert.equal(after.payload.report.reviewedByName, ADMIN.fullName);
  });

  it('blocks guards from reviewing or reading another guard’s report', async () => {
    const review = await guardA.patch(`/api/reports/${reportId}`, { status: 'closed' });
    assert.equal(review.status, 403);
    const other = await guardB.get(`/api/reports/${reportId}`);
    assert.equal(other.status, 403);
  });

  it('exports reports to PDF and Excel', async () => {
    const pdf = await admin.get('/api/reports/export?format=pdf');
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers.get('content-type'), 'application/pdf');
    const pdfBytes = Buffer.from(pdf.payload);
    assert.equal(pdfBytes.subarray(0, 5).toString(), '%PDF-');
    assert.ok(pdfBytes.length > 800);

    const xlsx = await admin.get('/api/reports/export?format=xlsx');
    assert.equal(xlsx.status, 200);
    const xlsxBytes = Buffer.from(xlsx.payload);
    assert.equal(xlsxBytes.subarray(0, 2).toString(), 'PK', 'xlsx must be a zip container');
    assert.ok(xlsxBytes.length > 1000);
  });

  it('keeps exports restricted to command staff', async () => {
    const res = await guardA.get('/api/reports/export?format=pdf');
    assert.equal(res.status, 403);
  });
});

describe('CCTV assistance requests', () => {
  it('creates a request with location, priority and photo', async () => {
    const res = await guardA.post('/api/cctv', {
      location: 'Level 3 service corridor',
      description: 'Camera 12 shows a blind spot near the linen room. Requesting playback review.',
      priority: 'critical',
      requestDate: new Date().toISOString().slice(0, 10),
      requestTime: '02:15',
      photo: PNG,
    });
    assert.equal(res.status, 201, JSON.stringify(res.payload));
    cctvId = res.payload.request.id;
    assert.equal(res.payload.request.status, 'pending');
    assert.equal(res.payload.request.photo.mime, 'image/png');
  });

  it('lets command staff respond and tracks status', async () => {
    const res = await admin.patch(`/api/cctv/${cctvId}`, {
      status: 'in_progress',
      response: 'Technician dispatched to re-aim camera 12.',
    });
    assert.equal(res.status, 200, JSON.stringify(res.payload));

    const list = await admin.get('/api/cctv');
    const updated = list.payload.requests.find((request) => request.id === cctvId);
    assert.equal(updated.status, 'in_progress');
    assert.equal(updated.respondedByName, ADMIN.fullName);
  });

  it('hides other guards’ CCTV requests', async () => {
    const res = await guardB.get('/api/cctv');
    assert.equal(res.status, 200);
    assert.equal(res.payload.requests.length, 0);
  });
});

describe('messaging and realtime', () => {
  it('exposes the department thread to every guard', async () => {
    const res = await guardA.get('/api/threads');
    assert.equal(res.status, 200);
    const department = res.payload.threads.find((thread) => thread.threadKey === 'department');
    assert.ok(department, 'department thread must exist');
  });

  it('broadcasts a department message to all guards', async () => {
    const sent = await guardA.post('/api/messages', {
      thread: 'department',
      body: 'Lobby relief requested in 10 minutes.',
    });
    assert.equal(sent.status, 201, JSON.stringify(sent.payload));
    const seen = await guardB.get('/api/messages?thread=department');
    assert.equal(seen.status, 200);
    assert.ok(seen.payload.messages.some((message) => message.body.includes('Lobby relief')));
  });

  it('keeps private guard↔admin threads isolated', async () => {
    directKey = [adminId, guardAId].sort().join(':');
    const privateThread = await admin.post('/api/messages', {
      thread: directKey,
      body: 'Your leave request is approved.',
    });
    assert.equal(privateThread.status, 201, JSON.stringify(privateThread.payload));

    const guardAView = await guardA.get('/api/messages?thread=department');
    assert.equal(guardAView.status, 200);
    assert.ok(!guardAView.payload.messages.some((message) => message.body.includes('leave request')));

    const guardBThreads = await guardB.get('/api/threads');
    const leaked = guardBThreads.payload.threads.find((thread) => thread.threadKey === directKey);
    assert.equal(leaked, undefined, 'a guard must not see another guard’s private thread');

    const denied = await guardB.get(`/api/messages?thread=${encodeURIComponent(directKey)}`);
    assert.equal(denied.status, 403);

    const owner = await guardA.get(`/api/messages?thread=${encodeURIComponent(directKey)}`);
    assert.equal(owner.status, 200);
    assert.ok(owner.payload.messages.some((message) => message.body.includes('leave request')));
  });

  it('lets the administrator publish an announcement and blocks guards from it', async () => {
    const res = await admin.post('/api/messages', {
      thread: 'department',
      body: 'Night shift briefing at 21:45 in the security office.',
      kind: 'announcement',
    });
    assert.equal(res.status, 201);
    assert.equal(res.payload.message.kind, 'announcement');

    const denied = await guardA.post('/api/messages', {
      thread: 'department',
      body: 'Fake announcement',
      kind: 'announcement',
    });
    assert.equal(denied.status, 403);
  });

  it('delivers notifications to the guard', async () => {
    const res = await guardA.get('/api/notifications');
    assert.equal(res.status, 200);
    assert.ok(res.payload.notifications.length >= 1);
    assert.equal(typeof res.payload.unread, 'number');
  });

  it('streams realtime events over server-sent events', async () => {
    const controller = new AbortController();
    const res = await fetch(`${BASE}/api/events`, {
      headers: { cookie: guardA.cookie },
      signal: controller.signal,
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/event-stream/);
    const reader = res.body.getReader();
    const { value } = await reader.read();
    const firstChunk = Buffer.from(value).toString();
    assert.match(firstChunk, /retry:/i);
    controller.abort();
  });
});

describe('account lifecycle and access control', () => {
  it('disables an account and blocks its session', async () => {
    const disabled = await admin.post(`/api/users/${guardBId}/status`, { status: 'disabled' });
    assert.equal(disabled.status, 200, JSON.stringify(disabled.payload));

    const login = await new Client().post('/api/auth/login', {
      identifier: 'fatima.guard@gmail.com',
      password: 'GuardPass2026',
    });
    assert.equal(login.status, 403);

    const existing = await guardB.get('/api/auth/me');
    assert.equal(existing.status, 401, 'disabled accounts lose active sessions');
  });

  it('edits guard details as the administrator', async () => {
    const res = await admin.patch(`/api/users/${guardAId}`, { shift: 'Afternoon', post: 'VIP Floor' });
    assert.equal(res.status, 200, JSON.stringify(res.payload));
    assert.equal(res.payload.user.shift, 'Afternoon');
    assert.equal(res.payload.user.post, 'VIP Floor');
  });

  it('requires authentication for every private endpoint', async () => {
    const anonymous = new Client();
    for (const route of [
      '/api/auth/me',
      '/api/attendance/me',
      '/api/reports',
      '/api/cctv',
      '/api/threads',
      '/api/dashboard',
      '/api/notifications',
    ]) {
      const res = await anonymous.get(route);
      assert.equal(res.status, 401, `${route} must require a session`);
    }
  });

  it('records privileged actions in the audit trail', async () => {
    const res = await admin.get('/api/audit');
    assert.equal(res.status, 200);
    assert.ok(res.payload.entries.length >= 1);
    assert.ok(res.payload.entries.some((entry) => entry.action === 'user.created'));
  });

  it('serves a health endpoint and dashboard metrics', async () => {
    const health = await admin.get('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.payload.ok, true);

    const dashboard = await admin.get('/api/dashboard');
    assert.equal(dashboard.status, 200);
    assert.equal(typeof dashboard.payload.stats.guards, 'number');
    assert.ok(dashboard.payload.stats.guards >= 2);

    const guardView = await guardA.get('/api/dashboard');
    assert.equal(guardView.status, 200);
    assert.equal(typeof guardView.payload.stats.dutyHoursThisWeek, 'number');
  });
});
