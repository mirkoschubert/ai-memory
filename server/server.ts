#!/usr/bin/env node
// AI Memory - MCP server (stdio, JSON-RPC, no dependencies)
import { createInterface } from 'node:readline';
import { db, upsert, addLog, link, unlink, slug, exists, nextId, tableOf, backup, snapshot, deleteLearning, ROOT, CONFIG, CONFIG_WARNING, MIGRATION,
  AREAS, P_STATUS, I_STATUS, I_OPEN, I_OPEN_SQL, L_KIND, L_STATUS, T_STATUS, T_ASSIGNEE, T_MODE, LINK_KINDS } from './db.ts';
import type { Fields, Task } from './db.ts';
import { languageName, expandHome } from './config.ts';
import type { SQLOutputValue } from 'node:sqlite';
import * as moves from './moves.ts';
import { mergeTask } from '../runner/merge.ts';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, isAbsolute } from 'node:path';

const VERSION = '2.0.0';
const TRIGGER = join(ROOT, 'runner', 'trigger');
const isGitRepo = (dir: string) => { try { return execFileSync('git', ['-C', dir, 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() === 'true'; } catch { return false; } };
// Touch the trigger file so launchd (WatchPaths) starts the runner immediately.
const touchTrigger = () => { mkdirSync(join(ROOT, 'runner'), { recursive: true }); writeFileSync(TRIGGER, new Date().toISOString() + '\n'); };
const today = () => new Date().toISOString().slice(0, 10);
const days = (d: SQLOutputValue) => d ? Math.floor((Date.now() - Date.parse(String(d))) / 864e5) : null;
const cut = (s: SQLOutputValue | undefined, n = 90) => { if (!s) return ''; const t = String(s); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const USER = CONFIG.user.name;
const PROJECTS_DIR = CONFIG.paths.projects;

// ---------- tools ----------
interface Tool {
  description: string;
  schema: Record<string, unknown>;
  required?: string[];
  /** args: JSON from the MCP client, validated at runtime */
  run(args: any): unknown;
}

const tools: Record<string, Tool> = {
  overview: {
    description: 'Compact overview: all projects (one line each), open ideas and open learnings. Read at the start of every session. Filters optional.',
    schema: { area: { type: 'string', enum: AREAS }, status: { type: 'string', enum: P_STATUS },
      include_archived: { type: 'boolean', description: 'include archived projects (default: no)' } },
    run({ area, status, include_archived }) {
      let q = 'SELECT * FROM projects WHERE 1=1'; const a = [];
      if (area) { q += ' AND area = ?'; a.push(area); }
      if (status) { q += ' AND status = ?'; a.push(status); }
      else if (!include_archived) q += " AND status != 'archived'";
      q += " ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'planned' THEN 1 WHEN 'live' THEN 2 WHEN 'maintained' THEN 3 WHEN 'paused' THEN 4 ELSE 5 END, coalesce(prio, 9), name";
      const ps = db.prepare(q).all(...a);
      const lines = ps.map(p => {
        const d = days(p.last_activity);
        return `${p.id} | ${p.area ?? '-'} | ${p.status} | P${p.prio ?? '-'} | ${p.last_activity ?? '?'}${d !== null && d > 60 ? ' (idle ' + d + 'd)' : ''} | ${cut(p.next_step, 70)}`;
      });
      const soon = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
      const tasks = db.prepare("SELECT id, title, project, due FROM tasks WHERE status = 'open' AND due IS NOT NULL AND due != '' AND due <= ? ORDER BY due").all(soon) as Pick<Task, 'id' | 'title' | 'project' | 'due'>[];
      const undated = db.prepare("SELECT count(*) c FROM tasks WHERE status = 'open' AND (due IS NULL OR due = '')").get()!.c;
      const head = `DUE (≤ 7 days, ${tasks.length})` + (tasks.length ? '\n' + tasks.map(t => `${t.due! < today() ? '‼ ' : ''}${t.due} | ${t.id} | ${t.project ?? '-'} | ${cut(t.title, 70)}`).join('\n') : ': -') + (undated ? `\n(+${undated} open tasks without due date: list_tasks)` : '');
      const ideas = db.prepare(`SELECT id, title, status FROM ideas WHERE status IN (${I_OPEN_SQL}) ORDER BY created DESC LIMIT 15`).all();
      const learn = db.prepare("SELECT id, kind, text FROM learnings WHERE status = 'open' ORDER BY created DESC LIMIT 10").all();
      const cq = Object.fromEntries(db.prepare("SELECT status, count(*) c FROM tasks WHERE assignee = 'code' GROUP BY status").all().map(r => [r.status, r.c]));
      const codeQueue = `CODE QUEUE: ${cq.open ?? 0} open · ${cq.in_progress ?? 0} in progress · ${cq.review ?? 0} review · ${cq.waiting_limit ?? 0} waiting_limit` + (cq.error ? ` · ${cq.error} error` : '');
      return [head, codeQueue + '\n', `PROJECTS (${ps.length}) - id | area | status | prio | last activity | next step`, ...lines,
        `\nIDEAS open (${ideas.length}): ` + (ideas.map(i => `${i.id} ${cut(i.title, 50)} [${i.status}]`).join(' · ') || '-'),
        `LEARNINGS open (${learn.length}): ` + (learn.map(l => `${l.id} ${cut(l.text, 60)}`).join(' · ') || '-')].join('\n');
    },
  },
  get: {
    description: 'Details of one entry (project, idea, learning or task incl. runner result) by id, incl. recent log entries and links.',
    schema: { id: { type: 'string' }, log_limit: { type: 'integer', description: 'default 10' } }, required: ['id'],
    run({ id, log_limit = 10 }) {
      const t = tableOf(id); if (!t) throw new Error(`Unknown id "${id}". Tip: search`);
      const row = db.prepare(`SELECT * FROM ${t} WHERE id = ?`).get(id);
      const out = Object.entries(row!).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}: ${v}`);
      const log = db.prepare('SELECT date, text FROM log WHERE ref = ? ORDER BY date DESC, n DESC LIMIT ?').all(id, log_limit);
      if (log.length) out.push('LOG:', ...log.map(l => `- ${l.date} ${l.text}`));
      const ln = db.prepare('SELECT a, b, kind, note FROM links WHERE a = ? OR b = ?').all(id, id);
      if (ln.length) out.push('LINKS:', ...ln.map(l => `- ${l.a} -${l.kind}-> ${l.b}${l.note ? ' (' + l.note + ')' : ''}`));
      if (t === 'projects') {
        const ideas = db.prepare('SELECT id, title, status FROM ideas WHERE project = ?').all(id);
        if (ideas.length) out.push('IDEAS:', ...ideas.map(i => `- ${i.id} ${i.title} [${i.status}]`));
        const tasks = db.prepare("SELECT id, title, due, status FROM tasks WHERE project = ? AND status = 'open' ORDER BY due").all(id);
        if (tasks.length) out.push('TASKS:', ...tasks.map(t => `- ${t.id} ${t.due || 'no due date'} ${t.title}`));
      }
      return out.join('\n');
    },
  },
  search: {
    description: 'Full-text search over projects, ideas, learnings, tasks and log. Returns compact hits with id.',
    schema: { query: { type: 'string' }, limit: { type: 'integer' } }, required: ['query'],
    run({ query, limit = 20 }) {
      const like = `%${query}%`;
      const hits = [
        ...db.prepare('SELECT id, name AS t, status FROM projects WHERE id LIKE ?1 OR name LIKE ?1 OR summary LIKE ?1 OR next_step LIKE ?1 OR tags LIKE ?1 OR paths LIKE ?1').all(like).map(r => `${r.id} | project | ${r.t} [${r.status}]`),
        ...db.prepare('SELECT id, title AS t, status FROM ideas WHERE title LIKE ?1 OR pitch LIKE ?1 OR verdict LIKE ?1').all(like).map(r => `${r.id} | idea | ${cut(r.t, 70)} [${r.status}]`),
        ...db.prepare('SELECT id, text AS t, status FROM learnings WHERE text LIKE ?1').all(like).map(r => `${r.id} | learning | ${cut(r.t, 70)} [${r.status}]`),
        ...db.prepare('SELECT id, title AS t, due, status FROM tasks WHERE title LIKE ?1 OR note LIKE ?1').all(like).map(r => `${r.id} | task ${r.due || ''} | ${cut(r.t, 70)} [${r.status}]`),
        ...db.prepare('SELECT ref, date, text FROM log WHERE text LIKE ?1 ORDER BY date DESC').all(like).map(r => `${r.ref} | log ${r.date} | ${cut(r.text, 70)}`),
      ];
      return hits.length ? hits.slice(0, limit).join('\n') + (hits.length > limit ? `\n(+${hits.length - limit} more)` : '') : 'No hits.';
    },
  },
  save_project: {
    description: `Create or update a project (only the given fields change). New project: name is enough, the id is derived from it otherwise. prio 1 = highest, 0 = no priority (clears it). Status: ${P_STATUS.join('/')}. Area: ${AREAS.join('/')}.`,
    schema: { id: { type: 'string' }, name: { type: 'string' }, area: { type: 'string', enum: AREAS },
      status: { type: 'string', enum: P_STATUS }, prio: { type: 'integer', minimum: 0, maximum: 5, description: '1 = highest, 0 = no priority' },
      summary: { type: 'string', description: 'at most about 300 characters' }, next_step: { type: 'string' },
      last_activity: { type: 'string', description: 'YYYY-MM-DD; "today" for today' },
      paths: { type: 'string' }, tags: { type: 'string' }, note: { type: 'string', description: 'optional: also write this to the log' } },
    run(a) {
      const id = a.id || slug(a.name || '');
      if (!id) throw new Error('id or name required');
      if (a.last_activity === 'today') a.last_activity = today();
      const r = upsert('projects', id, a);
      if (a.note) addLog(id, a.note);
      return `${r.created ? 'Created' : r.changed ? 'Updated' : 'Unchanged'}: ${id}`;
    },
  },
  save_idea: {
    description: `Create, update or rate an idea. Ratings 1-5: gain = time saved/benefit (5 high), effort (5 high), cost (5 high), fit = relevance to ${USER}'s goals (5 high). verdict = short judgement. Status: ${I_STATUS.join('/')}; open = ${I_OPEN.join('/')}. When Claude tests, implements or closes an idea, it sets the matching status right away (testing / in_progress / implemented / discarded), assigns the project and writes a log entry.`,
    schema: { id: { type: 'string', description: 'empty = new idea' }, title: { type: 'string' }, pitch: { type: 'string' },
      area: { type: 'string', enum: AREAS }, project: { type: 'string', description: 'related project id' },
      status: { type: 'string', enum: I_STATUS }, gain: { type: 'integer' }, effort: { type: 'integer' },
      cost: { type: 'integer' }, fit: { type: 'integer' }, verdict: { type: 'string' } },
    run(a) {
      const id = a.id || nextId('ideas', 'idea-');
      const r = upsert('ideas', id, a);
      return `${r.created ? 'Created' : 'Updated'}: ${id}`;
    },
  },
  list_ideas: {
    description: `Idea backlog with ratings (G gain, E effort, C cost, F fit). Default: open ones (${I_OPEN.join('/')}).`,
    schema: { status: { type: 'string', enum: [...I_STATUS, 'all'] } },
    run({ status }) {
      const rows = status === 'all' ? db.prepare('SELECT * FROM ideas ORDER BY updated DESC').all()
        : status ? db.prepare('SELECT * FROM ideas WHERE status = ? ORDER BY updated DESC').all(status)
        : db.prepare(`SELECT * FROM ideas WHERE status IN (${I_OPEN_SQL}) ORDER BY updated DESC`).all();
      return rows.map(i => `${i.id} | ${i.status} | G${i.gain ?? '-'} E${i.effort ?? '-'} C${i.cost ?? '-'} F${i.fit ?? '-'} | ${cut(i.title, 60)}${i.verdict ? ' -> ' + cut(i.verdict, 60) : ''}`).join('\n') || 'No ideas.';
    },
  },
  save_learning: {
    description: `Record or update a learning: what ${USER} (or Claude) learned from working together, how ${USER} can work in a more structured way or do something on their own. kind: ${L_KIND.join('/')}. delete=true (only with id, no other fields) deletes the learning for good - ONLY when ${USER} explicitly asks for it via the button in the app.`,
    schema: { id: { type: 'string', description: 'empty = new' }, kind: { type: 'string', enum: L_KIND }, text: { type: 'string' },
      source: { type: 'string', description: 'e.g. "chat 2026-12-09"' }, status: { type: 'string', enum: L_STATUS },
      delete: { type: 'boolean', description: `delete the learning for good - only when ${USER} explicitly asks via the button; only together with id` } },
    run(a) {
      if (a.delete !== undefined && a.delete !== false) {
        if (a.delete !== true) throw new Error('delete must be true or false');
        if (!a.id) throw new Error('delete needs id');
        const other = Object.keys(a).filter(k => !['id', 'delete'].includes(k) && a[k] !== undefined);
        if (other.length) throw new Error(`delete only with id, no other fields (${other.join(', ')})`);
        deleteLearning(a.id);
        return `Deleted: ${a.id}`;
      }
      const id = a.id || nextId('learnings', 'learn-');
      const r = upsert('learnings', id, a);
      return `${r.created ? 'Created' : 'Updated'}: ${id}`;
    },
  },
  list_learnings: {
    description: 'List learnings. Default: open ones.',
    schema: { kind: { type: 'string', enum: L_KIND }, status: { type: 'string', enum: [...L_STATUS, 'all'] } },
    run({ kind, status = 'open' }) {
      let q = 'SELECT * FROM learnings WHERE 1=1'; const a = [];
      if (status !== 'all') { q += ' AND status = ?'; a.push(status); }
      if (kind) { q += ' AND kind = ?'; a.push(kind); }
      return db.prepare(q + ' ORDER BY created DESC').all(...a).map(l => `${l.id} | ${l.kind ?? '-'} | ${l.status} | ${l.text}`).join('\n') || 'No learnings.';
    },
  },
  save_task: {
    description: `Create or update a task with an optional due date. due = YYYY-MM-DD. status: ${T_STATUS.join('/')}. project = project id. assignee: ${T_ASSIGNEE.join('/')} (default user = ${USER}). For assignee=code: location = absolute path to the git repo (required), mode = plan (implementation plan only) / build (the runner implements it on the next 5-minute tick) / build-now (starts immediately), done = definition of done. The runner works on code tasks with status=open. merge=true (only with id, only for code tasks in status review, ONLY on ${USER}'s explicit approval after the review): squash-merges branch claude/<id> into the repo's base branch, sets done and removes the worktree.`,
    schema: { id: { type: 'string', description: 'empty = new' }, title: { type: 'string' }, project: { type: 'string' },
      due: { type: 'string', description: 'YYYY-MM-DD' }, status: { type: 'string', enum: T_STATUS }, note: { type: 'string' },
      assignee: { type: 'string', enum: T_ASSIGNEE }, location: { type: 'string', description: 'absolute path (repo for code, folder for cowork)' },
      mode: { type: 'string', enum: T_MODE, description: 'only for assignee=code' }, done: { type: 'string', description: 'definition of done, e.g. "pnpm test passes"' },
      merge: { type: 'boolean', description: `merge the runner result (squash merge) - only on ${USER}'s explicit approval; only together with id` } },
    run(a) {
      if (a.merge !== undefined && a.merge !== false) {
        if (a.merge !== true) throw new Error('merge must be true or false');
        if (!a.id) throw new Error('merge needs id');
        const other = Object.keys(a).filter(k => !['id', 'merge'].includes(k) && a[k] !== undefined);
        if (other.length) throw new Error(`merge only with id, no other fields (${other.join(', ')})`);
        const m = mergeTask(a.id);
        return [`Merged: ${a.id} as ${m.hash} (${m.branch} -> ${m.base}): ${m.message.split('\n')[0]}`,
          m.cleanup, ...m.hints.map(h => 'Note: ' + h)].filter(Boolean).join('\n');
      }
      if (a.project && !exists('projects', a.project)) throw new Error(`Unknown project "${a.project}"`);
      const id = a.id || nextId('tasks', 'task-');
      const prev = db.prepare('SELECT assignee, location, mode, status FROM tasks WHERE id = ?').get(id);
      // Runner-managed fields are never set through MCP.
      const f: Fields = { title: a.title, project: a.project, due: a.due, status: a.status, note: a.note, assignee: a.assignee, mode: a.mode, done: a.done };
      if (a.location !== undefined) f.location = a.location === '' ? null : expandHome(a.location);
      const assignee = f.assignee ?? prev?.assignee ?? 'user';
      if (f.location && !isAbsolute(f.location)) throw new Error('location must be an absolute path');
      if (assignee === 'code') {
        const loc = f.location ?? prev?.location;
        if (!loc) throw new Error('Code tasks need location (path to the git repo)');
        if (!existsSync(loc)) throw new Error(`location "${loc}" does not exist`);
        if (!isGitRepo(loc)) throw new Error(`location "${loc}" is not a git repo`);
        if (!prev && !f.mode) f.mode = 'plan';
      } else if (f.mode) throw new Error('mode only exists for assignee=code');
      const r = upsert('tasks', id, f);
      const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as Task;
      if (a.status === 'done' && row.project) addLog(row.project, 'Done: ' + row.title);
      let extra = '';
      if (row.assignee === 'code' && row.mode === 'build-now' && row.status === 'open' && (a.mode || a.status || r.created)) { touchTrigger(); extra = ' (runner triggered)'; }
      return `${r.created ? 'Created' : 'Updated'}: ${id}${extra}`;
    },
  },
  list_tasks: {
    description: `List tasks sorted by due date (undated last). Default: open ones. Filter assignee (${T_ASSIGNEE.join('/')}).`,
    schema: { project: { type: 'string' }, status: { type: 'string', enum: [...T_STATUS, 'all'] }, assignee: { type: 'string', enum: T_ASSIGNEE } },
    run({ project, status = 'open', assignee }) {
      let q = 'SELECT * FROM tasks WHERE 1=1'; const a = [];
      if (status !== 'all') { q += ' AND status = ?'; a.push(status); }
      if (project) { q += ' AND project = ?'; a.push(project); }
      if (assignee) { q += " AND coalesce(assignee, 'user') = ?"; a.push(assignee); }
      return db.prepare(q + " ORDER BY CASE WHEN due IS NULL OR due = '' THEN 1 ELSE 0 END, due").all(...a)
        .map(t => `${t.id} | ${t.due || 'no due date'} | ${t.status} | ${t.assignee ?? 'user'}${t.assignee === 'code' ? '/' + t.mode : ''} | ${t.project ?? '-'} | ${t.title}${t.note ? ' - ' + cut(t.note, 60) : ''}`).join('\n') || 'No tasks.';
    },
  },
  log: {
    description: 'Record an event or decision for an entry (short, one sentence). For projects, last_activity is updated as well.',
    schema: { ref: { type: 'string', description: 'id' }, text: { type: 'string' }, date: { type: 'string' } }, required: ['ref', 'text'],
    run({ ref, text, date }) {
      if (!tableOf(ref)) throw new Error(`Unknown id "${ref}"`);
      addLog(ref, text, date);
      if (exists('projects', ref)) db.prepare("UPDATE projects SET last_activity = max(coalesce(last_activity, ''), ?), updated = datetime('now') WHERE id = ?").run(date || today(), ref);
      return `Logged: ${ref}`;
    },
  },
  link: {
    description: `Link two entries. kind e.g. ${LINK_KINDS.join(', ')} (default related). remove=true removes the link.`,
    schema: { from: { type: 'string' }, to: { type: 'string' }, kind: { type: 'string' }, note: { type: 'string' }, remove: { type: 'boolean' } },
    required: ['from', 'to'],
    run({ from, to, kind, note, remove }) {
      if (remove) return `Removed: ${unlink(from, to, kind)} link(s)`;
      for (const x of [from, to]) if (!tableOf(x)) throw new Error(`Unknown id "${x}"`);
      link(from, to, kind || 'related', note);
      return `Linked: ${from} -${kind || 'related'}-> ${to}`;
    },
  },
  graph: {
    description: 'All links as a compact list (to see how things relate).',
    schema: {},
    run() { return db.prepare('SELECT a, kind, b FROM links ORDER BY a').all().map(l => `${l.a} -${l.kind}-> ${l.b}`).join('\n') || 'No links.'; },
  },
  plan_moves: {
    description: `Folder check (read only): which project folders in ${PROJECTS_DIR} do not match their status (e.g. archived but still in active/). Returns move suggestions. Nothing is moved.`,
    schema: { ids: { type: 'array', items: { type: 'string' }, description: 'optional: only these projects' } },
    run({ ids }) { return moves.planText(ids?.length ? ids : undefined); },
  },
  apply_moves: {
    description: `Runs moves from plan_moves - ONLY for project ids ${USER} has explicitly approved. Only mv inside ${PROJECTS_DIR}, never deletes or overwrites; writes a journal and an undo script. zip=true stores archived projects as .zip (without node_modules and build caches) and parks the original in ${PROJECTS_DIR}/_to_delete/.`,
    schema: { ids: { type: 'array', items: { type: 'string' } }, zip: { type: 'boolean' }, allow_dirty: { type: 'boolean', description: 'also with uncommitted git changes' } },
    required: ['ids'],
    run(a) { return moves.apply(a); },
  },
  undo_moves: {
    description: 'Reverts a move run (folders and paths). Without run: lists the latest runs.',
    schema: { run: { type: 'string' } },
    run(a) { return moves.undo(a); },
  },
  export_json: {
    description: 'Entire data set as JSON plus the local config (areas, user, language) for apps and views; large - not for normal work.',
    schema: {},
    run() { return JSON.stringify({ ...snapshot(), config: CONFIG }); },
  },
  backup_now: {
    description: 'Immediate backup (SQLite copy + JSON) in ai-memory/backups.',
    schema: {},
    run() { return 'Backup: ' + backup(true); },
  },
};

const LANG = languageName(CONFIG.language);
const INSTRUCTIONS = `Central memory of ${USER} (projects, tasks with due dates, ideas, learnings, relations).`
  + (CONFIG.user.about ? ` About ${USER}: ${CONFIG.user.about}` : '')
  + ' Call overview at the start of a session. Write back changes of state, decisions, new ideas and learnings briefly (save_project, save_task, log, save_idea, save_learning).'
  + ` Keep it short${LANG ? `; write new entries in ${LANG}` : ''}.`
  + ` Never move project folders without ${USER}'s explicit approval (plan_moves shows suggestions, apply_moves only with approved ids).`;

// ---------- MCP protocol ----------
process.stdout.on('error', () => process.exit(0));
const send = (m: object) => process.stdout.write(JSON.stringify(m) + '\n');
const toolList = () => Object.entries(tools).map(([name, t]) => ({
  name, description: t.description,
  inputSchema: { type: 'object', properties: t.schema, ...(t.required ? { required: t.required } : {}) },
  annotations: { readOnlyHint: READ_ONLY.has(name) },
}));
const READ_ONLY = new Set(['overview', 'get', 'search', 'list_ideas', 'list_learnings', 'list_tasks', 'graph', 'export_json', 'plan_moves']);

async function handle(msg: any) {
  const { id, method, params } = msg;
  if (id === undefined) return; // Notification
  try {
    if (method === 'initialize') return send({ jsonrpc: '2.0', id, result: {
      protocolVersion: params?.protocolVersion || '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'ai-memory', version: VERSION },
      instructions: INSTRUCTIONS } });
    if (method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
    if (method === 'tools/list') return send({ jsonrpc: '2.0', id, result: { tools: toolList() } });
    if (method === 'tools/call') {
      const t = tools[params?.name];
      if (!t) throw new Error(`Unknown tool ${params?.name}`);
      try {
        const text = String(await t.run(params.arguments || {}));
        return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } });
      } catch (e) {
        return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: 'Error: ' + e.message }], isError: true } });
      }
    }
    if (method === 'resources/list') return send({ jsonrpc: '2.0', id, result: { resources: [] } });
    if (method === 'prompts/list') return send({ jsonrpc: '2.0', id, result: { prompts: [] } });
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found: ' + method } });
  } catch (e) {
    send({ jsonrpc: '2.0', id, error: { code: -32603, message: e.message } });
  }
}

if (CONFIG_WARNING) process.stderr.write('ai-memory: ' + CONFIG_WARNING + '\n');
if (MIGRATION.backup) process.stderr.write(`ai-memory: data migrated v${MIGRATION.from} -> v${MIGRATION.to} (${MIGRATION.changes} changes), backup: ${MIGRATION.backup}\n`);
try { backup(false); } catch (e) { process.stderr.write('Backup on start failed: ' + e.message + '\n'); }
const timer = setInterval(() => { try { backup(false); } catch (e) { process.stderr.write('Backup: ' + e.message + '\n'); } }, 30 * 60e3);
timer.unref();

const rl = createInterface({ input: process.stdin });
rl.on('line', line => { if (!line.trim()) return; let m; try { m = JSON.parse(line); } catch { return; } handle(m); });
rl.on('close', () => { try { backup(false); } catch {} process.exit(0); });
