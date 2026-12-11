/**
 * Dialect-neutral schema. Runs on the embedded SQLite engine (default) and on
 * Supabase Postgres (when SUPABASE_DB_URL is configured). Keep statements free of
 * engine-specific syntax so both targets stay identical.
 */
export const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    staff_id TEXT,
    full_name TEXT NOT NULL,
    email TEXT,
    mobile TEXT,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL,
    shift TEXT,
    post TEXT,
    status TEXT NOT NULL,
    must_change_password INTEGER NOT NULL,
    last_login_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    created_by TEXT
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ux_users_email ON users (email)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ux_users_mobile ON users (mobile)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ux_users_staff_id ON users (staff_id)`,
  `CREATE INDEX IF NOT EXISTS ix_users_role ON users (role, status)`,

  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    user_agent TEXT,
    ip TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS ix_sessions_user ON sessions (user_id)`,

  `CREATE TABLE IF NOT EXISTS attendance (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    work_date TEXT NOT NULL,
    shift TEXT,
    check_in_at TEXT NOT NULL,
    check_out_at TEXT,
    check_in_ip TEXT,
    check_out_ip TEXT,
    duty_minutes INTEGER,
    status TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS ix_attendance_user_date ON attendance (user_id, work_date)`,
  `CREATE INDEX IF NOT EXISTS ix_attendance_date ON attendance (work_date, status)`,

  `CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    report_date TEXT NOT NULL,
    shift TEXT,
    category TEXT NOT NULL,
    title TEXT NOT NULL,
    details TEXT NOT NULL,
    priority TEXT NOT NULL,
    status TEXT NOT NULL,
    review_note TEXT,
    reviewed_by TEXT,
    reviewed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS ix_reports_user ON reports (user_id, report_date)`,
  `CREATE INDEX IF NOT EXISTS ix_reports_date ON reports (report_date, status)`,

  `CREATE TABLE IF NOT EXISTS cctv_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    location TEXT NOT NULL,
    description TEXT NOT NULL,
    request_date TEXT NOT NULL,
    request_time TEXT,
    priority TEXT NOT NULL,
    status TEXT NOT NULL,
    response TEXT,
    responded_by TEXT,
    responded_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS ix_cctv_status ON cctv_requests (status, created_at)`,
  `CREATE INDEX IF NOT EXISTS ix_cctv_user ON cctv_requests (user_id, created_at)`,

  `CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    owner_id TEXT NOT NULL,
    file_name TEXT,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS ix_attachments_entity ON attachments (entity_type, entity_id)`,

  `CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    thread_type TEXT NOT NULL,
    thread_key TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    body TEXT NOT NULL,
    kind TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS ix_messages_thread ON messages (thread_key, created_at)`,

  `CREATE TABLE IF NOT EXISTS thread_reads (
    user_id TEXT NOT NULL,
    thread_key TEXT NOT NULL,
    last_read_at TEXT NOT NULL,
    PRIMARY KEY (user_id, thread_key)
  )`,

  `CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT,
    link TEXT,
    read_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS ix_notifications_user ON notifications (user_id, read_at)`,

  `CREATE TABLE IF NOT EXISTS audit_log (
    id TEXT PRIMARY KEY,
    actor_id TEXT,
    actor_name TEXT,
    action TEXT NOT NULL,
    entity TEXT,
    entity_id TEXT,
    detail TEXT,
    ip TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS ix_audit_created ON audit_log (created_at)`,
];
