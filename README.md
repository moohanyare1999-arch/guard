# HOTEL SECURITY COMMAND

A mobile-first VIP hotel security operations platform: server-stamped duty attendance,
daily duty reports with photo evidence and PDF/Excel export, CCTV assistance requests,
private and department messaging, and full guard account management — in a dark
navy / black / gold command-centre interface with an installable PWA shell.

```
Frontend   React 19 + TypeScript + Vite (SPA, mobile-first, PWA)
Backend    Node.js + Express 5 (REST API, sessions, SSE realtime)
Database   Supabase Postgres (or the embedded SQLite engine for local/dev)
Exports    PDFKit (PDF) + ExcelJS (XLSX)
Auth       Server-side sessions, scrypt password hashing, role-based access
```

---

## 1. First run

Open the deployed URL. On a brand-new install the app shows **Initialize Command**
instead of a login form:

1. Enter the Security Director's name, Gmail, mobile and password (min. 8 characters).
2. That account becomes the **Admin** and is signed in automatically.
3. Open **Team** → **Add guard** to create the first guard account.

Only one admin can be created through the setup screen; after that it is disabled.
Admins can create additional admins, managers, CCTV staff and guards from **Team**.

## 2. Roles

| Role | Can do |
| --- | --- |
| `admin` | Everything: personnel, attendance of all staff, report review + export, CCTV response, messaging, audit trail |
| `manager` (Security Manager) | Read-only personnel view, all attendance, report review + export, CCTV response, messaging |
| `guard` | Own attendance, own reports, own CCTV requests, department chat, private thread with command |
| `cctv` | CCTV request queue and responses, department chat, own attendance |

Guards can never list other guards' attendance, reports, CCTV requests or private
threads, and there is no endpoint that lets them alter a check-in/check-out timestamp —
those values are written by the server clock only.

## 3. Attendance

`Check in` stamps the record with the server's ISO timestamp, the guard's assigned
shift and the requesting IP. `Check out` closes the open shift and stores
`duty_minutes`. One open shift per guard is enforced by the database. The admin
**Attendance** screen shows a live roster with on-duty / completed / off-duty status
for every guard, plus duty totals and CSV/PDF-style history filters.

## 4. Reports, CCTV and messaging

* **Reports** — category (suspicious activity, incident, accident, VIP observation,
  equipment, handover, general), priority, shift, photo attachment. Admin can search,
  filter, review with a note, and export the filtered set to **PDF** or **Excel**.
* **CCTV requests** — location, description, date, time, priority, optional photo and a
  status pipeline (`pending → acknowledged → in_progress → completed/rejected`) with a
  written response from command or CCTV staff.
* **Messages** — a realtime department thread for all guards and the security manager
  (SSE push, no polling), private guard↔admin threads, photo messages, unread badges
  and administrator announcements with in-app notifications.

## 5. Supabase (cloud database)

The app runs out of the box on its embedded SQLite engine so the public link works
immediately. For the durable cloud database:

1. In AppJet open **Settings → Supabase** and verify the project (this stores the
   server-side `DATABASE_URL`).
2. In the Supabase dashboard → **SQL Editor**, run [`supabase/schema.sql`](supabase/schema.sql).
   It creates every table, index and Row Level Security policy.
3. Add the pooled Postgres connection string to the branch environment as
   `SUPABASE_DB_URL` (Settings → Environment variables). The server detects it at
   boot, creates any missing tables and reports `PostgreSQL` on the Settings screen.
4. Redeploy. Existing rows are not copied automatically — start clean or migrate with
   `pg_dump` if you have data.

`supabase/schema.sql` documents the RLS model: guards read only their own rows, command
staff read all, attendance has no client-side update policy, and direct message threads
are limited to their members.

### Environment variables

| Name | Required | Purpose |
| --- | --- | --- |
| `SUPABASE_DB_URL` | for cloud DB | Postgres connection string (Supabase session pooler) |
| `HOTEL_NAME` | optional | Branding shown in the header |
| `HOTEL_TIMEZONE` | optional | IANA zone used for duty dates (default `UTC`) |
| `SESSION_SECRET` | optional | Extra entropy for session token hashing |

## 6. Local development

```bash
npm install
npm run build      # builds the SPA into dist/
npm start          # serves dist/ + /api on http://localhost:3000
npm test           # end-to-end API suite (spins up its own server + temp DB)
npm run typecheck  # TypeScript check
```

## 7. PWA

`public/manifest.webmanifest`, `public/sw.js` and the gold shield icons make the app
installable. On Android, open the site in Chrome → menu → **Add to Home screen** (or use
**Settings → Install app**). The service worker caches only the app shell; API calls are
always live so attendance and messages never go stale.

## 8. Security notes

* Passwords: scrypt with per-user salt, constant-time comparison, never returned by the API.
* Sessions: random 256-bit token, stored as a SHA-256 hash, `HttpOnly` + `SameSite=Lax`
  cookie, 30-day expiry, revoked on disable/password reset.
* Every privileged action is written to the audit trail visible in **Settings**.
* Login, export and mutation endpoints are rate-limited per IP.
* Photos are stored as size-capped base64 payloads and served only to the owner or
  command staff through an authenticated route.
