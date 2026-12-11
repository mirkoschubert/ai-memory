#!/usr/bin/env node
// AI Memory – MCP-Server (stdio, JSON-RPC, ohne Abhängigkeiten)
import { createInterface } from 'node:readline';
import { db, upsert, addLog, link, unlink, slug, exists, nextId, tableOf, backup, snapshot, deleteLearning, ROOT,
  AREAS, P_STATUS, I_STATUS, I_OPEN, I_OPEN_SQL, L_KIND, L_STATUS, T_STATUS, T_ASSIGNEE, T_MODE } from './db.ts';
import type { Fields, Task } from './db.ts';
import type { SQLOutputValue } from 'node:sqlite';
import * as moves from './moves.ts';
import { mergeTask } from '../runner/merge.ts';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, isAbsolute } from 'node:path';

const VERSION = '1.5.0';
const TRIGGER = join(ROOT, 'runner', 'trigger');
const expandHome = (p: string) => String(p).trim().replace(/^~(?=\/|$)/, homedir());
const isGitRepo = (dir: string) => { try { return execFileSync('git', ['-C', dir, 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() === 'true'; } catch { return false; } };
// Touch the trigger file so launchd (WatchPaths) starts the runner immediately.
const touchTrigger = () => { mkdirSync(join(ROOT, 'runner'), { recursive: true }); writeFileSync(TRIGGER, new Date().toISOString() + '\n'); };
const today = () => new Date().toISOString().slice(0, 10);
const days = (d: SQLOutputValue) => d ? Math.floor((Date.now() - Date.parse(String(d))) / 864e5) : null;
const cut = (s: SQLOutputValue | undefined, n = 90) => { if (!s) return ''; const t = String(s); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

// ---------- Werkzeuge ----------
interface Tool {
  description: string;
  schema: Record<string, unknown>;
  required?: string[];
  /** args: JSON from the MCP client, validated at runtime */
  run(args: any): unknown;
}

const tools: Record<string, Tool> = {
  overview: {
    description: 'Kompakte Übersicht: alle Projekte (eine Zeile je Projekt), offene Ideen und offene Learnings. Zu Beginn jeder Sitzung lesen. Filter optional.',
    schema: { area: { type: 'string', enum: AREAS }, status: { type: 'string', enum: P_STATUS },
      include_archived: { type: 'boolean', description: 'auch archivierte Projekte (Standard: nein)' } },
    run({ area, status, include_archived }) {
      let q = 'SELECT * FROM projects WHERE 1=1'; const a = [];
      if (area) { q += ' AND area = ?'; a.push(area); }
      if (status) { q += ' AND status = ?'; a.push(status); }
      else if (!include_archived) q += " AND status != 'archiviert'";
      q += ' ORDER BY CASE status WHEN \'aktiv\' THEN 0 WHEN \'geplant\' THEN 1 WHEN \'live\' THEN 2 WHEN \'gewartet\' THEN 3 WHEN \'pausiert\' THEN 4 ELSE 5 END, coalesce(prio, 9), name';
      const ps = db.prepare(q).all(...a);
      const lines = ps.map(p => {
        const d = days(p.last_activity);
        return `${p.id} | ${p.area ?? '-'} | ${p.status} | P${p.prio ?? '-'} | ${p.last_activity ?? '?'}${d !== null && d > 60 ? ' (ruht ' + d + 'T)' : ''} | ${cut(p.next_step, 70)}`;
      });
      const soon = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
      const tasks = db.prepare("SELECT id, title, project, due FROM tasks WHERE status = 'offen' AND due IS NOT NULL AND due != '' AND due <= ? ORDER BY due").all(soon) as Pick<Task, 'id' | 'title' | 'project' | 'due'>[];
      const undated = db.prepare("SELECT count(*) c FROM tasks WHERE status = 'offen' AND (due IS NULL OR due = '')").get()!.c;
      const head = `FÄLLIG (≤ 7 Tage, ${tasks.length})` + (tasks.length ? '\n' + tasks.map(t => `${t.due! < today() ? '‼ ' : ''}${t.due} | ${t.id} | ${t.project ?? '-'} | ${cut(t.title, 70)}`).join('\n') : ': –') + (undated ? `\n(+${undated} offene Aufgaben ohne Termin: list_tasks)` : '');
      const ideas = db.prepare(`SELECT id, title, status FROM ideas WHERE status IN (${I_OPEN_SQL}) ORDER BY created DESC LIMIT 15`).all();
      const learn = db.prepare("SELECT id, kind, text FROM learnings WHERE status = 'offen' ORDER BY created DESC LIMIT 10").all();
      const cq = Object.fromEntries(db.prepare("SELECT status, count(*) c FROM tasks WHERE assignee = 'code' GROUP BY status").all().map(r => [r.status, r.c]));
      const codeQueue = `CODE-QUEUE: ${cq.offen ?? 0} offen · ${cq.in_arbeit ?? 0} in Arbeit · ${cq.review ?? 0} Review · ${cq.wartet_limit ?? 0} wartet_limit` + (cq.fehler ? ` · ${cq.fehler} Fehler` : '');
      return [head, codeQueue + '\n', `PROJEKTE (${ps.length}) – id | bereich | status | prio | zuletzt | nächster schritt`, ...lines,
        `\nIDEEN offen (${ideas.length}): ` + (ideas.map(i => `${i.id} ${cut(i.title, 50)} [${i.status}]`).join(' · ') || '–'),
        `LEARNINGS offen (${learn.length}): ` + (learn.map(l => `${l.id} ${cut(l.text, 60)}`).join(' · ') || '–')].join('\n');
    },
  },
  get: {
    description: 'Details zu einem Eintrag (Projekt, Idee, Learning oder Aufgabe inkl. Runner-Ergebnis) per id, inkl. letzter Log-Einträge und Verknüpfungen.',
    schema: { id: { type: 'string' }, log_limit: { type: 'integer', description: 'Standard 10' } }, required: ['id'],
    run({ id, log_limit = 10 }) {
      const t = tableOf(id); if (!t) throw new Error(`Unbekannte id "${id}". Tipp: search`);
      const row = db.prepare(`SELECT * FROM ${t} WHERE id = ?`).get(id);
      const out = Object.entries(row!).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}: ${v}`);
      const log = db.prepare('SELECT date, text FROM log WHERE ref = ? ORDER BY date DESC, n DESC LIMIT ?').all(id, log_limit);
      if (log.length) out.push('LOG:', ...log.map(l => `- ${l.date} ${l.text}`));
      const ln = db.prepare('SELECT a, b, kind, note FROM links WHERE a = ? OR b = ?').all(id, id);
      if (ln.length) out.push('VERKNÜPFT:', ...ln.map(l => `- ${l.a} —${l.kind}→ ${l.b}${l.note ? ' (' + l.note + ')' : ''}`));
      if (t === 'projects') {
        const ideas = db.prepare('SELECT id, title, status FROM ideas WHERE project = ?').all(id);
        if (ideas.length) out.push('IDEEN:', ...ideas.map(i => `- ${i.id} ${i.title} [${i.status}]`));
        const tasks = db.prepare("SELECT id, title, due, status FROM tasks WHERE project = ? AND status = 'offen' ORDER BY due").all(id);
        if (tasks.length) out.push('AUFGABEN:', ...tasks.map(t => `- ${t.id} ${t.due || 'ohne Termin'} ${t.title}`));
      }
      return out.join('\n');
    },
  },
  search: {
    description: 'Volltextsuche über Projekte, Ideen, Learnings und Log. Gibt kompakte Treffer mit id zurück.',
    schema: { query: { type: 'string' }, limit: { type: 'integer' } }, required: ['query'],
    run({ query, limit = 20 }) {
      const like = `%${query}%`;
      const hits = [
        ...db.prepare('SELECT id, name AS t, status FROM projects WHERE id LIKE ?1 OR name LIKE ?1 OR summary LIKE ?1 OR next_step LIKE ?1 OR tags LIKE ?1 OR paths LIKE ?1').all(like).map(r => `${r.id} | Projekt | ${r.t} [${r.status}]`),
        ...db.prepare('SELECT id, title AS t, status FROM ideas WHERE title LIKE ?1 OR pitch LIKE ?1 OR verdict LIKE ?1').all(like).map(r => `${r.id} | Idee | ${cut(r.t, 70)} [${r.status}]`),
        ...db.prepare('SELECT id, text AS t, status FROM learnings WHERE text LIKE ?1').all(like).map(r => `${r.id} | Learning | ${cut(r.t, 70)} [${r.status}]`),
        ...db.prepare('SELECT id, title AS t, due, status FROM tasks WHERE title LIKE ?1 OR note LIKE ?1').all(like).map(r => `${r.id} | Aufgabe ${r.due || ''} | ${cut(r.t, 70)} [${r.status}]`),
        ...db.prepare('SELECT ref, date, text FROM log WHERE text LIKE ?1 ORDER BY date DESC').all(like).map(r => `${r.ref} | Log ${r.date} | ${cut(r.text, 70)}`),
      ];
      return hits.length ? hits.slice(0, limit).join('\n') + (hits.length > limit ? `\n(+${hits.length - limit} weitere)` : '') : 'Keine Treffer.';
    },
  },
  save_project: {
    description: `Projekt anlegen oder ändern (nur übergebene Felder werden geändert). Neues Projekt: name genügt, id wird sonst aus dem Namen gebildet. prio 1 = höchste, 0 = keine Prio (leeren). Status: ${P_STATUS.join('/')}. Bereich: ${AREAS.join('/')}.`,
    schema: { id: { type: 'string' }, name: { type: 'string' }, area: { type: 'string', enum: AREAS },
      status: { type: 'string', enum: P_STATUS }, prio: { type: 'integer', minimum: 0, maximum: 5, description: '1 = höchste, 0 = keine Prio' },
      summary: { type: 'string', description: 'höchstens ca. 300 Zeichen' }, next_step: { type: 'string' },
      last_activity: { type: 'string', description: 'YYYY-MM-DD; "today" für heute' },
      paths: { type: 'string' }, tags: { type: 'string' }, note: { type: 'string', description: 'optional: zusätzlich ins Log schreiben' } },
    run(a) {
      const id = a.id || slug(a.name || '');
      if (!id) throw new Error('id oder name nötig');
      if (a.last_activity === 'today') a.last_activity = today();
      const r = upsert('projects', id, a);
      if (a.note) addLog(id, a.note);
      return `${r.created ? 'Angelegt' : r.changed ? 'Geändert' : 'Unverändert'}: ${id}`;
    },
  },
  save_idea: {
    description: `Idee anlegen oder ändern/bewerten. Bewertungen 1–5: gain = Zeitgewinn/Nutzen (5 hoch), effort = Aufwand (5 hoch), cost = Kosten (5 hoch), fit = Bezug zu Mirkos Zielen (5 hoch). verdict = kurzes Urteil. Status: ${I_STATUS.join('/')}; offen = ${I_OPEN.join('/')}. Wenn Claude eine Idee testet, umsetzt oder abschließt, setzt es sofort den passenden Status (testen / in_umsetzung / umgesetzt / verworfen), ordnet das Projekt zu und schreibt einen Log-Eintrag.`,
    schema: { id: { type: 'string', description: 'leer = neue Idee' }, title: { type: 'string' }, pitch: { type: 'string' },
      area: { type: 'string', enum: AREAS }, project: { type: 'string', description: 'zugehörige Projekt-id' },
      status: { type: 'string', enum: I_STATUS }, gain: { type: 'integer' }, effort: { type: 'integer' },
      cost: { type: 'integer' }, fit: { type: 'integer' }, verdict: { type: 'string' } },
    run(a) {
      const id = a.id || nextId('ideas', 'idee-');
      const r = upsert('ideas', id, a);
      return `${r.created ? 'Angelegt' : 'Geändert'}: ${id}`;
    },
  },
  list_ideas: {
    description: `Ideen-Backlog mit Bewertung. Standard: offene (${I_OPEN.join('/')}).`,
    schema: { status: { type: 'string', enum: [...I_STATUS, 'alle'] } },
    run({ status }) {
      const rows = status === 'alle' ? db.prepare('SELECT * FROM ideas ORDER BY updated DESC').all()
        : status ? db.prepare('SELECT * FROM ideas WHERE status = ? ORDER BY updated DESC').all(status)
        : db.prepare(`SELECT * FROM ideas WHERE status IN (${I_OPEN_SQL}) ORDER BY updated DESC`).all();
      return rows.map(i => `${i.id} | ${i.status} | N${i.gain ?? '-'} A${i.effort ?? '-'} K${i.cost ?? '-'} Z${i.fit ?? '-'} | ${cut(i.title, 60)}${i.verdict ? ' → ' + cut(i.verdict, 60) : ''}`).join('\n') || 'Keine Ideen.';
    },
  },
  save_learning: {
    description: `Learning festhalten oder ändern: was Mirko (oder Claude) aus der Zusammenarbeit gelernt hat, wie Mirko strukturierter arbeiten oder etwas selbst machen kann. kind: ${L_KIND.join('/')}. delete=true (nur mit id, ohne weitere Felder) löscht das Learning endgültig - NUR auf Mirkos ausdrücklichen Wunsch per Knopf in der App.`,
    schema: { id: { type: 'string', description: 'leer = neu' }, kind: { type: 'string', enum: L_KIND }, text: { type: 'string' },
      source: { type: 'string', description: 'z. B. "chat 2026-12-09"' }, status: { type: 'string', enum: L_STATUS },
      delete: { type: 'boolean', description: 'Learning endgültig löschen - nur auf Mirkos ausdrücklichen Wunsch per Knopf; nur zusammen mit id' } },
    run(a) {
      if (a.delete !== undefined && a.delete !== false) {
        if (a.delete !== true) throw new Error('delete muss true oder false sein');
        if (!a.id) throw new Error('delete braucht id');
        const other = Object.keys(a).filter(k => !['id', 'delete'].includes(k) && a[k] !== undefined);
        if (other.length) throw new Error(`delete nur mit id, ohne weitere Felder (${other.join(', ')})`);
        deleteLearning(a.id);
        return `Gelöscht: ${a.id}`;
      }
      const id = a.id || nextId('learnings', 'learn-');
      const r = upsert('learnings', id, a);
      return `${r.created ? 'Angelegt' : 'Geändert'}: ${id}`;
    },
  },
  list_learnings: {
    description: 'Learnings auflisten. Standard: offene.',
    schema: { kind: { type: 'string', enum: L_KIND }, status: { type: 'string', enum: [...L_STATUS, 'alle'] } },
    run({ kind, status = 'offen' }) {
      let q = 'SELECT * FROM learnings WHERE 1=1'; const a = [];
      if (status !== 'alle') { q += ' AND status = ?'; a.push(status); }
      if (kind) { q += ' AND kind = ?'; a.push(kind); }
      return db.prepare(q + ' ORDER BY created DESC').all(...a).map(l => `${l.id} | ${l.kind ?? '-'} | ${l.status} | ${l.text}`).join('\n') || 'Keine Learnings.';
    },
  },
  save_task: {
    description: `Aufgabe mit optionalem Termin anlegen oder ändern. due = JJJJ-MM-TT. status: ${T_STATUS.join('/')}. project = Projekt-id. assignee: ${T_ASSIGNEE.join('/')} (Standard mirko). Bei assignee=code: location = absoluter Pfad zum Git-Repo (Pflicht), mode = plan (nur Umsetzungsplan) / build (Runner setzt im 5-Min-Takt um) / build-now (startet sofort), done = Fertig-Kriterium. Der Runner arbeitet Code-Aufgaben mit status=offen ab. merge=true (nur mit id, nur bei Code-Aufgaben im Status review, NUR auf Mirkos ausdrückliche Freigabe nach dem Review): übernimmt Branch claude/<id> per Squash-Merge in den Basis-Branch des Repos, setzt erledigt und räumt den Worktree auf.`,
    schema: { id: { type: 'string', description: 'leer = neu' }, title: { type: 'string' }, project: { type: 'string' },
      due: { type: 'string', description: 'JJJJ-MM-TT' }, status: { type: 'string', enum: T_STATUS }, note: { type: 'string' },
      assignee: { type: 'string', enum: T_ASSIGNEE }, location: { type: 'string', description: 'absoluter Pfad (Repo bei code, Ordner bei cowork)' },
      mode: { type: 'string', enum: T_MODE, description: 'nur bei assignee=code' }, done: { type: 'string', description: 'Fertig-Kriterium, z. B. "pnpm test grün"' },
      merge: { type: 'boolean', description: 'Runner-Ergebnis übernehmen (Squash-Merge) - nur auf Mirkos ausdrückliche Freigabe; nur zusammen mit id' } },
    run(a) {
      if (a.merge !== undefined && a.merge !== false) {
        if (a.merge !== true) throw new Error('merge muss true oder false sein');
        if (!a.id) throw new Error('merge braucht id');
        const other = Object.keys(a).filter(k => !['id', 'merge'].includes(k) && a[k] !== undefined);
        if (other.length) throw new Error(`merge nur mit id, ohne weitere Felder (${other.join(', ')})`);
        const m = mergeTask(a.id);
        return [`Übernommen: ${a.id} als ${m.hash} (${m.branch} -> ${m.base}): ${m.message.split('\n')[0]}`,
          m.cleanup, ...m.hints.map(h => 'Hinweis: ' + h)].filter(Boolean).join('\n');
      }
      if (a.project && !exists('projects', a.project)) throw new Error(`Unbekanntes Projekt "${a.project}"`);
      const id = a.id || nextId('tasks', 'task-');
      const prev = db.prepare('SELECT assignee, location, mode, status FROM tasks WHERE id = ?').get(id);
      // Runner-managed fields are never set through MCP.
      const f: Fields = { title: a.title, project: a.project, due: a.due, status: a.status, note: a.note, assignee: a.assignee, mode: a.mode, done: a.done };
      if (a.location !== undefined) f.location = a.location === '' ? null : expandHome(a.location);
      const assignee = f.assignee ?? prev?.assignee ?? 'mirko';
      if (f.location && !isAbsolute(f.location)) throw new Error('location muss ein absoluter Pfad sein');
      if (assignee === 'code') {
        const loc = f.location ?? prev?.location;
        if (!loc) throw new Error('Code-Aufgaben brauchen location (Pfad zum Git-Repo)');
        if (!existsSync(loc)) throw new Error(`location "${loc}" existiert nicht`);
        if (!isGitRepo(loc)) throw new Error(`location "${loc}" ist kein Git-Repo`);
        if (!prev && !f.mode) f.mode = 'plan';
      } else if (f.mode) throw new Error('mode gibt es nur bei assignee=code');
      const r = upsert('tasks', id, f);
      const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as Task;
      if (a.status === 'erledigt' && row.project) addLog(row.project, 'Erledigt: ' + row.title);
      let extra = '';
      if (row.assignee === 'code' && row.mode === 'build-now' && row.status === 'offen' && (a.mode || a.status || r.created)) { touchTrigger(); extra = ' (Runner angestoßen)'; }
      return `${r.created ? 'Angelegt' : 'Geändert'}: ${id}${extra}`;
    },
  },
  list_tasks: {
    description: 'Aufgaben auflisten, nach Termin sortiert (ohne Termin zuletzt). Standard: offene. Filter assignee (mirko/cowork/code).',
    schema: { project: { type: 'string' }, status: { type: 'string', enum: [...T_STATUS, 'alle'] }, assignee: { type: 'string', enum: T_ASSIGNEE } },
    run({ project, status = 'offen', assignee }) {
      let q = 'SELECT * FROM tasks WHERE 1=1'; const a = [];
      if (status !== 'alle') { q += ' AND status = ?'; a.push(status); }
      if (project) { q += ' AND project = ?'; a.push(project); }
      if (assignee) { q += " AND coalesce(assignee, 'mirko') = ?"; a.push(assignee); }
      return db.prepare(q + " ORDER BY CASE WHEN due IS NULL OR due = '' THEN 1 ELSE 0 END, due").all(...a)
        .map(t => `${t.id} | ${t.due || 'ohne Termin'} | ${t.status} | ${t.assignee ?? 'mirko'}${t.assignee === 'code' ? '/' + t.mode : ''} | ${t.project ?? '-'} | ${t.title}${t.note ? ' – ' + cut(t.note, 60) : ''}`).join('\n') || 'Keine Aufgaben.';
    },
  },
  log: {
    description: 'Ereignis oder Entscheidung zu einem Eintrag festhalten (kurz, ein Satz). Bei Projekten wird last_activity mit aktualisiert.',
    schema: { ref: { type: 'string', description: 'id' }, text: { type: 'string' }, date: { type: 'string' } }, required: ['ref', 'text'],
    run({ ref, text, date }) {
      if (!tableOf(ref)) throw new Error(`Unbekannte id "${ref}"`);
      addLog(ref, text, date);
      if (exists('projects', ref)) db.prepare('UPDATE projects SET last_activity = max(coalesce(last_activity, \'\'), ?), updated = datetime(\'now\') WHERE id = ?').run(date || today(), ref);
      return `Geloggt: ${ref}`;
    },
  },
  link: {
    description: 'Zwei Einträge verknüpfen. kind z. B.: gehoert_zu, nutzt, blockiert, ersetzt, inspiriert, verwandt. remove=true löst die Verknüpfung.',
    schema: { from: { type: 'string' }, to: { type: 'string' }, kind: { type: 'string' }, note: { type: 'string' }, remove: { type: 'boolean' } },
    required: ['from', 'to'],
    run({ from, to, kind, note, remove }) {
      if (remove) return `Gelöst: ${unlink(from, to, kind)} Verknüpfung(en)`;
      for (const x of [from, to]) if (!tableOf(x)) throw new Error(`Unbekannte id "${x}"`);
      link(from, to, kind || 'verwandt', note);
      return `Verknüpft: ${from} —${kind || 'verwandt'}→ ${to}`;
    },
  },
  graph: {
    description: 'Alle Verknüpfungen als kompakte Liste (für Zusammenhänge).',
    schema: {},
    run() { return db.prepare('SELECT a, kind, b FROM links ORDER BY a').all().map(l => `${l.a} —${l.kind}→ ${l.b}`).join('\n') || 'Keine Verknüpfungen.'; },
  },
  plan_moves: {
    description: 'Ordner-Abgleich (nur lesen): welche Projektordner in ~/Projects nicht zum Status passen (z. B. archiviert, liegt aber in active/). Liefert Umzugsvorschläge. Nichts wird verschoben.',
    schema: { ids: { type: 'array', items: { type: 'string' }, description: 'optional: nur diese Projekte' } },
    run({ ids }) { return moves.planText(ids?.length ? ids : undefined); },
  },
  apply_moves: {
    description: 'Führt Umzüge aus plan_moves aus – NUR für Projekt-ids, die Mirko ausdrücklich freigegeben hat. Nur mv innerhalb ~/Projects, nie löschen oder überschreiben; schreibt Journal und Undo. zip=true legt archivierte Projekte als .zip ab (ohne node_modules & Build-Caches) und parkt das Original in ~/Projects/_to_delete/.',
    schema: { ids: { type: 'array', items: { type: 'string' } }, zip: { type: 'boolean' }, allow_dirty: { type: 'boolean', description: 'auch bei uncommitteten Git-Änderungen' } },
    required: ['ids'],
    run(a) { return moves.apply(a); },
  },
  undo_moves: {
    description: 'Macht einen Umzugs-Lauf rückgängig (Ordner und Pfade). Ohne run: listet die letzten Läufe.',
    schema: { run: { type: 'string' } },
    run(a) { return moves.undo(a); },
  },
  export_json: {
    description: 'Gesamten Datenbestand als JSON (für Apps/Ansichten; groß – nicht für normales Arbeiten).',
    schema: {},
    run() { return JSON.stringify(snapshot()); },
  },
  backup_now: {
    description: 'Sofort-Backup (SQLite-Kopie + JSON) in ai-memory/backups.',
    schema: {},
    run() { return 'Backup: ' + backup(true); },
  },
};

// ---------- MCP-Protokoll ----------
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
      instructions: 'Mirkos zentrales Gedächtnis (Projekte, Aufgaben mit Termin, Ideen, Learnings, Zusammenhänge). Zu Beginn einer Sitzung overview aufrufen. Änderungen am Stand, Entscheidungen, neue Ideen und Learnings kurz zurückschreiben (save_project, save_task, log, save_idea, save_learning). Knapp formulieren. Projektordner nie ohne Mirkos ausdrückliche Freigabe verschieben (plan_moves zeigt Vorschläge, apply_moves nur mit freigegebenen ids).' } });
    if (method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
    if (method === 'tools/list') return send({ jsonrpc: '2.0', id, result: { tools: toolList() } });
    if (method === 'tools/call') {
      const t = tools[params?.name];
      if (!t) throw new Error(`Unbekanntes Werkzeug ${params?.name}`);
      try {
        const text = String(await t.run(params.arguments || {}));
        return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } });
      } catch (e) {
        return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: 'Fehler: ' + e.message }], isError: true } });
      }
    }
    if (method === 'resources/list') return send({ jsonrpc: '2.0', id, result: { resources: [] } });
    if (method === 'prompts/list') return send({ jsonrpc: '2.0', id, result: { prompts: [] } });
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found: ' + method } });
  } catch (e) {
    send({ jsonrpc: '2.0', id, error: { code: -32603, message: e.message } });
  }
}

try { backup(false); } catch (e) { process.stderr.write('Backup beim Start fehlgeschlagen: ' + e.message + '\n'); }
const timer = setInterval(() => { try { backup(false); } catch (e) { process.stderr.write('Backup: ' + e.message + '\n'); } }, 30 * 60e3);
timer.unref();

const rl = createInterface({ input: process.stdin });
rl.on('line', line => { if (!line.trim()) return; let m; try { m = JSON.parse(line); } catch { return; } handle(m); });
rl.on('close', () => { try { backup(false); } catch {} process.exit(0); });
