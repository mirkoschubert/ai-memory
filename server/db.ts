// AI Memory – Datenbank-Schicht (node:sqlite, keine Abhängigkeiten)
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync, unlinkSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = process.env.AI_MEMORY_HOME || join(dirname(fileURLToPath(import.meta.url)), '..');
export const DB_PATH = join(ROOT, 'memory.db');
const BACKUP_DIR = join(ROOT, 'backups');
const EXPORT_DIR = join(ROOT, 'export');
const KEEP_DAYS = Number(process.env.AI_MEMORY_KEEP_BACKUPS || 30);

export const AREAS = ['klicklounge', 'musikuss', 'nebenprojekt', 'gaya', 'eigenes'];
export const P_STATUS = ['aktiv', 'geplant', 'pausiert', 'gewartet', 'live', 'archiviert'];
export const I_STATUS = ['neu', 'testen', 'in_umsetzung', 'verworfen', 'umgesetzt'];
/** Ideas counted as open everywhere (overview, list_ideas default, weekly routine). */
export const I_OPEN = ['neu', 'testen', 'in_umsetzung'];
export const I_OPEN_SQL = I_OPEN.map(s => `'${s}'`).join(',');
export const L_KIND = ['arbeitsweise', 'selbermachen', 'struktur', 'prompting', 'technik'];
export const L_STATUS = ['offen', 'umgesetzt', 'verworfen'];
export const T_STATUS = ['offen', 'in_arbeit', 'review', 'wartet_limit', 'fehler', 'erledigt', 'verworfen'];
export const T_ASSIGNEE = ['mirko', 'cowork', 'code'];
export const T_MODE = ['plan', 'build', 'build-now'];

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
  id TEXT PRIMARY KEY, name TEXT NOT NULL, area TEXT, status TEXT DEFAULT 'aktiv',
  prio INTEGER, summary TEXT, next_step TEXT, last_activity TEXT, paths TEXT, tags TEXT,
  created TEXT DEFAULT (date('now')), updated TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS ideas (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, pitch TEXT, area TEXT, project TEXT,
  status TEXT DEFAULT 'neu', gain INTEGER, effort INTEGER, cost INTEGER, fit INTEGER, verdict TEXT,
  created TEXT DEFAULT (date('now')), updated TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS learnings (
  id TEXT PRIMARY KEY, kind TEXT, text TEXT NOT NULL, source TEXT, status TEXT DEFAULT 'offen',
  created TEXT DEFAULT (date('now')), updated TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS log (
  n INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT NOT NULL, date TEXT DEFAULT (date('now')), text TEXT NOT NULL, source TEXT);
CREATE TABLE IF NOT EXISTS links (
  a TEXT NOT NULL, b TEXT NOT NULL, kind TEXT NOT NULL, note TEXT, PRIMARY KEY (a, b, kind));
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, project TEXT, due TEXT, status TEXT DEFAULT 'offen', note TEXT,
  created TEXT DEFAULT (date('now')), updated TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
CREATE INDEX IF NOT EXISTS log_ref ON log(ref);
`);

// Migration v1.3: runner columns on tasks (added only if missing, existing rows stay valid)
const TASK_MIGRATION = [
  ['assignee', "TEXT DEFAULT 'mirko'"], ['location', 'TEXT'], ['mode', "TEXT DEFAULT 'plan'"],
  ['done', 'TEXT'], ['result', 'TEXT'], ['branch', 'TEXT'], ['session_id', 'TEXT'],
  ['not_before', 'TEXT'], ['attempts', 'INTEGER DEFAULT 0'],
];
{
  const have = new Set(db.prepare('PRAGMA table_info(tasks)').all().map(c => c.name as string));
  for (const [col, type] of TASK_MIGRATION) if (!have.has(col)) db.exec(`ALTER TABLE tasks ADD COLUMN ${col} ${type}`);
}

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
  if (!allowed.includes(value as string)) throw new Error(`${field} muss eines von [${allowed.join(', ')}] sein, nicht "${value}"`);
}

function validate(table: Table, f: Fields) {
  if (table === 'projects') { check('area', f.area, AREAS); check('status', f.status, P_STATUS); }
  if (table === 'ideas') { check('area', f.area, AREAS); check('status', f.status, I_STATUS);
    for (const k of ['gain', 'effort', 'cost', 'fit']) if (f[k] != null && !(f[k] >= 1 && f[k] <= 5)) throw new Error(`${k} muss 1–5 sein`); }
  if (table === 'learnings') { check('kind', f.kind, L_KIND); check('status', f.status, L_STATUS); }
  if (table === 'tasks') { check('status', f.status, T_STATUS); check('assignee', f.assignee, T_ASSIGNEE); check('mode', f.mode, T_MODE);
    if (f.due != null && f.due !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(f.due)) throw new Error('due als JJJJ-MM-TT'); }
  if (f.prio != null && !(Number.isInteger(f.prio) && f.prio >= 1 && f.prio <= 5)) throw new Error('prio muss 1 (höchste) bis 5 sein');
}

function norm(v: unknown) { return Array.isArray(v) ? v.join(', ') : v; }

export function exists(table: Table, id: string): boolean { return !!db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id); }

export function nextId(table: Table, prefix: string): string {
  const row = db.prepare(`SELECT id FROM ${table} WHERE id LIKE ? ORDER BY CAST(substr(id, ?) AS INTEGER) DESC LIMIT 1`).get(prefix + '%', prefix.length + 1) as { id: string } | undefined;
  return prefix + ((row ? parseInt(row.id.slice(prefix.length)) : 0) + 1);
}

/** Legt an oder ändert (nur übergebene Felder). */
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
  if (!f[need]) throw new Error(`Neuer Eintrag braucht "${need}"`);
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
  if (!exists('learnings', id)) throw new Error(`Unbekanntes Learning "${id}"`);
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM learnings WHERE id = ?').run(id);
    db.prepare('DELETE FROM links WHERE a = ? OR b = ?').run(id, id);
    db.prepare('INSERT INTO log (ref, text, source) VALUES (?, ?, ?)').run(id, `Learning ${id} gelöscht (App)`, 'app');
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
  // aktueller Stand (git-freundlich) + Tageskopie
  const json = writeExport();
  writeFileSync(join(BACKUP_DIR, `memory-${day}.json`), json);
  const tmpDb = dbFile + '.tmp';
  if (existsSync(tmpDb)) unlinkSync(tmpDb);
  db.exec(`VACUUM INTO '${tmpDb.replace(/'/g, "''")}'`);
  renameSync(tmpDb, dbFile);
  dirty = false;
  rotate();
  return dbFile;
}

function rotate() {
  const cutoff = new Date(Date.now() - KEEP_DAYS * 864e5).toISOString().slice(0, 10);
  for (const f of readdirSync(BACKUP_DIR)) {
    const m = f.match(/^memory-(\d{4}-\d{2}-\d{2})\.(db|json)$/);
    if (m && m[1] < cutoff) unlinkSync(join(BACKUP_DIR, f));
  }
}
