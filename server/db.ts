// AI Memory - data layer (node:sqlite, no dependencies)
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync, unlinkSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.ts';
import { migrate } from './migrate.ts';

export const ROOT = process.env.AI_MEMORY_HOME || join(dirname(fileURLToPath(import.meta.url)), '..');
export const DB_PATH = join(ROOT, 'memory.db');
const BACKUP_DIR = join(ROOT, 'backups');
const EXPORT_DIR = join(ROOT, 'export');
const KEEP_DAYS = Number(process.env.AI_MEMORY_KEEP_BACKUPS || 30);

const loaded = loadConfig(ROOT);
/** Settings from config.json (or defaults); areas are completed below once the database is open. */
export const CONFIG = loaded.config;
export const CONFIG_WARNING = loaded.warning;

export const P_STATUS = ['active', 'planned', 'paused', 'maintained', 'live', 'archived'];
export const I_STATUS = ['new', 'testing', 'in_progress', 'discarded', 'implemented'];
/** Ideas counted as open everywhere (overview, list_ideas default, weekly routine). */
export const I_OPEN = ['new', 'testing', 'in_progress'];
export const I_OPEN_SQL = I_OPEN.map(s => `'${s}'`).join(',');
export const L_KIND = ['workflow', 'diy', 'structure', 'prompting', 'tech'];
export const L_STATUS = ['open', 'applied', 'discarded'];
export const T_STATUS = ['open', 'in_progress', 'review', 'waiting_limit', 'error', 'done', 'discarded'];
export const T_ASSIGNEE = ['user', 'cowork', 'code'];
export const T_MODE = ['plan', 'build', 'build-now'];
/** Suggested link kinds (links.kind is free text). */
export const LINK_KINDS = ['part_of', 'uses', 'used_by', 'supports', 'blocks', 'replaces', 'replaced_by', 'inspires', 'related'];
/** Column defaults applied by upsert: databases created before v2 still carry the old German defaults in their schema. */
const DEFAULTS: Partial<Record<Table, Fields>> = {
  projects: { status: 'active' }, ideas: { status: 'new' }, learnings: { status: 'open' },
  tasks: { status: 'open', assignee: 'user', mode: 'plan' },
};

export type Table = 'projects' | 'ideas' | 'learnings' | 'tasks';
/** Field values from MCP arguments (JSON) or code; validated at runtime. */
export type Fields = Record<string, any>;

export type Project = {
  id: string; name: string; area: string | null; status: string | null; prio: number | null;
  summary: string | null; next_step: string | null; last_activity: string | null; paths: string | null; tags: string | null;
  created: string; updated: string;
};

export type Task = {
  id: string; title: string; project: string | null; due: string | null; status: string; note: string | null;
  assignee: string | null; location: string | null; mode: string | null; done: string | null; result: string | null;
  branch: string | null; session_id: string | null; not_before: string | null; attempts: number | null;
  created: string; updated: string;
  _rowid?: number;
};

mkdirSync(BACKUP_DIR, { recursive: true });
mkdirSync(EXPORT_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
PRAGMA foreign_keys = ON;
PRAGMA secure_delete = ON;
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, area TEXT, status TEXT DEFAULT 'active',
  prio INTEGER, summary TEXT, next_step TEXT, last_activity TEXT, paths TEXT, tags TEXT,
  created TEXT DEFAULT (date('now')), updated TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS ideas (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, pitch TEXT, area TEXT, project TEXT,
  status TEXT DEFAULT 'new', gain INTEGER, effort INTEGER, cost INTEGER, fit INTEGER, verdict TEXT,
  created TEXT DEFAULT (date('now')), updated TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS learnings (
  id TEXT PRIMARY KEY, kind TEXT, text TEXT NOT NULL, source TEXT, status TEXT DEFAULT 'open',
  created TEXT DEFAULT (date('now')), updated TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS log (
  n INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT NOT NULL, date TEXT DEFAULT (date('now')), text TEXT NOT NULL, source TEXT);
CREATE TABLE IF NOT EXISTS links (
  a TEXT NOT NULL, b TEXT NOT NULL, kind TEXT NOT NULL, note TEXT, PRIMARY KEY (a, b, kind));
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, project TEXT, due TEXT, status TEXT DEFAULT 'open', note TEXT,
  created TEXT DEFAULT (date('now')), updated TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
CREATE INDEX IF NOT EXISTS log_ref ON log(ref);
`);

// Migration v1.3: runner columns on tasks (added only if missing, existing rows stay valid)
const TASK_MIGRATION = [
  ['assignee', "TEXT DEFAULT 'user'"], ['location', 'TEXT'], ['mode', "TEXT DEFAULT 'plan'"],
  ['done', 'TEXT'], ['result', 'TEXT'], ['branch', 'TEXT'], ['session_id', 'TEXT'],
  ['not_before', 'TEXT'], ['attempts', 'INTEGER DEFAULT 0'],
];
{
  const have = new Set(db.prepare('PRAGMA table_info(tasks)').all().map(c => c.name as string));
  for (const [col, type] of TASK_MIGRATION) if (!have.has(col)) db.exec(`ALTER TABLE tasks ADD COLUMN ${col} ${type}`);
}

// Data migrations (German -> English values etc.), with a backup before anything changes.
export const MIGRATION = migrate(db, tag => vacuumInto(join(BACKUP_DIR, `memory-${tag}-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.db`)));

// Without config.json, areas already used in the data stay valid (label = id), so nothing breaks before setup.
if (CONFIG_WARNING) {
  const used = db.prepare("SELECT area FROM projects WHERE area IS NOT NULL AND area != '' UNION SELECT area FROM ideas WHERE area IS NOT NULL AND area != ''").all().map(r => String(r.area));
  for (const id of used) if (!CONFIG.areas.some(a => a.id === id)) CONFIG.areas.push({ id, label: id, color: '#9a9aa6' });
}
export const AREAS = CONFIG.areas.map(a => a.id);

const COLS: Record<Table, string[]> = {
  projects: ['name', 'area', 'status', 'prio', 'summary', 'next_step', 'last_activity', 'paths', 'tags'],
  ideas: ['title', 'pitch', 'area', 'project', 'status', 'gain', 'effort', 'cost', 'fit', 'verdict'],
  learnings: ['kind', 'text', 'source', 'status'],
  tasks: ['title', 'project', 'due', 'status', 'note', 'assignee', 'location', 'mode', 'done',
    'result', 'branch', 'session_id', 'not_before', 'attempts'],
};

export function slug(s: unknown): string {
  return String(s).toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
}

function check(field: string, value: unknown, allowed: readonly string[]) {
  if (value == null || value === '') return;
  if (!allowed.includes(value as string)) throw new Error(`${field} must be one of [${allowed.join(', ')}], not "${value}"`);
}

function validate(table: Table, f: Fields) {
  if (table === 'projects') { check('area', f.area, AREAS); check('status', f.status, P_STATUS); }
  if (table === 'ideas') { check('area', f.area, AREAS); check('status', f.status, I_STATUS);
    for (const k of ['gain', 'effort', 'cost', 'fit']) if (f[k] != null && !(f[k] >= 1 && f[k] <= 5)) throw new Error(`${k} must be 1-5`); }
  if (table === 'learnings') { check('kind', f.kind, L_KIND); check('status', f.status, L_STATUS); }
  if (table === 'tasks') { check('status', f.status, T_STATUS); check('assignee', f.assignee, T_ASSIGNEE); check('mode', f.mode, T_MODE);
    if (f.due != null && f.due !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(f.due)) throw new Error('due must be YYYY-MM-DD'); }
  if (f.prio != null && !(Number.isInteger(f.prio) && f.prio >= 1 && f.prio <= 5)) throw new Error('prio must be 1 (highest) to 5');
}

function norm(v: unknown) { return Array.isArray(v) ? v.join(', ') : v; }

export function exists(table: Table, id: string): boolean { return !!db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id); }

export function nextId(table: Table, prefix: string): string {
  // Only ids with a numeric suffix count (idea-12, not idea-draft).
  const row = db.prepare(`SELECT id FROM ${table} WHERE id LIKE ?1 AND substr(id, ?2) != '' AND substr(id, ?2) NOT GLOB '*[^0-9]*' ORDER BY CAST(substr(id, ?2) AS INTEGER) DESC LIMIT 1`).get(prefix + '%', prefix.length + 1) as { id: string } | undefined;
  return prefix + ((row ? parseInt(row.id.slice(prefix.length)) : 0) + 1);
}

/** Creates or updates (only the given fields). */
export function upsert(table: Table, id: string, fields: Fields) {
  const f: Fields = {};
  for (const c of COLS[table]) if (fields[c] !== undefined) f[c] = norm(fields[c]);
  // prio 0 or null clears the priority
  if (table === 'projects' && (f.prio === 0 || f.prio === null)) f.prio = null;
  validate(table, f);
  if (exists(table, id)) {
    const keys = Object.keys(f);
    if (!keys.length) return { id, changed: false };
    db.prepare(`UPDATE ${table} SET ${keys.map(k => `${k} = ?`).join(', ')}, updated = datetime('now') WHERE id = ?`)
      .run(...keys.map(k => f[k]), id);
    markDirty();
    return { id, changed: true, created: false };
  }
  const need = table === 'projects' ? 'name' : (table === 'ideas' || table === 'tasks') ? 'title' : 'text';
  if (!f[need]) throw new Error(`A new entry needs "${need}"`);
  for (const [k, v] of Object.entries(DEFAULTS[table] ?? {})) if (f[k] == null || f[k] === '') f[k] = v;
  const keys = ['id', ...Object.keys(f)];
  db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(id, ...Object.values(f));
  markDirty();
  return { id, changed: true, created: true };
}

export function addLog(ref: string, text: string, date?: string | null, source?: string | null) {
  db.prepare('INSERT INTO log (ref, text, date, source) VALUES (?, ?, coalesce(?, date(\'now\')), ?)').run(ref, text, date ?? null, source ?? null);
  markDirty();
}

export function link(a: string, b: string, kind: string, note?: string | null) {
  db.prepare('INSERT OR REPLACE INTO links (a, b, kind, note) VALUES (?, ?, ?, ?)').run(a, b, kind, note ?? null);
  markDirty();
}
export function unlink(a: string, b: string, kind?: string) {
  const r = kind ? db.prepare('DELETE FROM links WHERE a=? AND b=? AND kind=?').run(a, b, kind)
                 : db.prepare('DELETE FROM links WHERE a=? AND b=?').run(a, b);
  markDirty();
  return r.changes;
}

/** Deletes a learning for good (secure_delete is on), incl. its links. Logs without the text. */
export function deleteLearning(id: string) {
  if (!exists('learnings', id)) throw new Error(`Unknown learning "${id}"`);
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM learnings WHERE id = ?').run(id);
    db.prepare('DELETE FROM links WHERE a = ? OR b = ?').run(id, id);
    db.prepare('INSERT INTO log (ref, text, source) VALUES (?, ?, ?)').run(id, `Learning ${id} deleted (app)`, 'app');
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); // also clear the old pages from the WAL file
  markDirty();
  writeExport();
}

export function tableOf(id: string): Table | null {
  for (const t of ['projects', 'ideas', 'learnings', 'tasks'] as const) if (exists(t, id)) return t;
  return null;
}

// ---------- Backups ----------
let dirty = false;
export function markDirty() { dirty = true; }

export function snapshot() {
  const all = (t: string) => db.prepare(`SELECT * FROM ${t}`).all();
  return { exported: new Date().toISOString(), projects: all('projects'), ideas: all('ideas'),
    learnings: all('learnings'), tasks: all('tasks'), log: all('log'), links: all('links') };
}

/** Writes export/memory.json (current state, git-friendly) atomically; returns the JSON. */
export function writeExport() {
  const json = JSON.stringify(snapshot(), null, 2);
  const tmp = join(EXPORT_DIR, 'memory.json.tmp');
  writeFileSync(tmp, json); renameSync(tmp, join(EXPORT_DIR, 'memory.json'));
  return json;
}

export function backup(force = false) {
  const day = new Date().toISOString().slice(0, 10);
  const dbFile = join(BACKUP_DIR, `memory-${day}.db`);
  if (!force && !dirty && existsSync(dbFile)) return null;
  // current state (git-friendly) + daily copy
  const json = writeExport();
  writeFileSync(join(BACKUP_DIR, `memory-${day}.json`), json);
  vacuumInto(dbFile);
  dirty = false;
  rotate();
  return dbFile;
}

/** Consistent copy of the database to file (via a temp file, so a crash never leaves a half-written backup). */
function vacuumInto(file: string) {
  const tmp = file + '.tmp';
  if (existsSync(tmp)) unlinkSync(tmp);
  db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  renameSync(tmp, file);
  return file;
}

function rotate() {
  const cutoff = new Date(Date.now() - KEEP_DAYS * 864e5).toISOString().slice(0, 10);
  for (const f of readdirSync(BACKUP_DIR)) {
    const m = f.match(/^memory-(\d{4}-\d{2}-\d{2})\.(db|json)$/);
    if (m && m[1] < cutoff) unlinkSync(join(BACKUP_DIR, f));
  }
}
