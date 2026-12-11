import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { SCHEMA_STATEMENTS } from './schema.js';

const require = createRequire(import.meta.url);

const CONNECTION = process.env.SUPABASE_DB_URL || process.env.DATABASE_URL || '';
const DB_FILE = process.env.DB_FILE || path.join(process.cwd(), 'data', 'hotel-security.db');

let mode = 'sqlite';
let sqlite = null;
let pool = null;
let saveTimer = null;
let initialised = false;

export function dbMode() {
  return mode;
}

export function dbTarget() {
  return mode === 'postgres' ? 'supabase-postgres' : DB_FILE;
}

function sanitise(params = []) {
  return params.map((value) => {
    if (value === undefined) return null;
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (value instanceof Date) return value.toISOString();
    return value;
  });
}

function toPostgres(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function persist() {
  if (mode !== 'sqlite' || !sqlite) return;
  try {
    const bytes = Buffer.from(sqlite.export());
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
    const tmp = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmp, bytes);
    fs.renameSync(tmp, DB_FILE);
  } catch (error) {
    console.error('[db] failed to persist database:', error.message);
  }
}

function scheduleSave() {
  if (mode !== 'sqlite' || saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    persist();
  }, 120);
  if (typeof saveTimer.unref === 'function') saveTimer.unref();
}

export function flushDatabase() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  persist();
}

export async function all(sql, params = []) {
  if (mode === 'postgres') {
    const result = await pool.query(toPostgres(sql), sanitise(params));
    return result.rows;
  }
  const stmt = sqlite.prepare(sql);
  try {
    stmt.bind(sanitise(params));
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    return rows;
  } finally {
    stmt.free();
  }
}

export async function get(sql, params = []) {
  const rows = await all(sql, params);
  return rows.length ? rows[0] : null;
}

export async function run(sql, params = []) {
  if (mode === 'postgres') {
    const result = await pool.query(toPostgres(sql), sanitise(params));
    return { changes: result.rowCount ?? 0 };
  }
  sqlite.run(sql, sanitise(params));
  const changes = sqlite.getRowsModified();
  scheduleSave();
  return { changes };
}

export async function exec(sqlText) {
  if (mode === 'postgres') {
    const statements = sqlText
      .split(/;\s*(?:\r?\n|$)/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const statement of statements) await pool.query(statement);
    return;
  }
  sqlite.exec(sqlText);
  scheduleSave();
}

async function migrate() {
  for (const statement of SCHEMA_STATEMENTS) {
    if (mode === 'postgres') {
      await pool.query(statement);
    } else {
      sqlite.exec(statement);
    }
  }
  scheduleSave();
}

export async function initDb() {
  if (initialised) return { mode, target: dbTarget() };

  if (CONNECTION) {
    const pg = await import('pg');
    const Pool = pg.default?.Pool || pg.Pool;
    const ca = process.env.SUPABASE_DB_CA_CERT;
    const connectionString = CONNECTION.replace(/[?&]sslmode=[^&]*/g, '');
    pool = new Pool({
      connectionString,
      ssl: ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
    });
    await pool.query('SELECT 1');
    mode = 'postgres';
    await migrate();
    initialised = true;
    console.log('[db] connected to Supabase Postgres');
    return { mode, target: dbTarget() };
  }

  const initSqlJs = (await import('sql.js')).default;
  const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm');
  const SQL = await initSqlJs({ locateFile: () => wasmPath });
  const existing = fs.existsSync(DB_FILE) ? fs.readFileSync(DB_FILE) : null;
  sqlite = new SQL.Database(existing || undefined);
  sqlite.exec('PRAGMA journal_mode = MEMORY;');
  mode = 'sqlite';
  await migrate();
  initialised = true;
  console.log(`[db] embedded database ready at ${DB_FILE}`);
  return { mode, target: dbTarget() };
}

export function closeDb() {
  flushDatabase();
  if (pool) pool.end().catch(() => {});
}
