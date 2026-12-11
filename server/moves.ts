// AI Memory – Ordner-Abgleich: Status im Gedächtnis ↔ Ordner in ~/Projects.
// Grundsätze: nur Vorschläge, ausgeführt wird nur, was Mirko freigibt. Nie löschen, nie überschreiben,
// nur mv innerhalb von ~/Projects. Jeder Lauf schreibt ein Journal + Undo-Skript.
import { existsSync, mkdirSync, renameSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { homedir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { db, addLog, ROOT } from './db.ts';
import type { Project } from './db.ts';

interface MoveItem {
  project: string; name: string; status: string | null; from: string; to: string; warn: string[];
  skip?: string; zip_possible?: boolean;
}
interface Moved { project: string; from: string; to: string; parked?: string; zip?: boolean }

const HOME = process.env.AI_MEMORY_USER_HOME || homedir();
export const PROJECTS = join(HOME, 'Projects');
const RUNS = join(ROOT, 'moves');
const TRASH = join(PROJECTS, '_to_delete');

// Status → Zielordner (relativ zu ~/Projects)
const OWN: Record<string, string> = { aktiv: 'active', geplant: 'active', pausiert: 'paused', live: 'live', gewartet: 'maintained', archiviert: 'archive' };
const CLIENT: Record<string, string> = { aktiv: 'clients/active', geplant: 'clients/active', pausiert: 'clients/active', live: 'clients/live', gewartet: 'clients/maintained', archiviert: 'clients/done' };
const MANAGED = new Set([...Object.values(OWN), ...Object.values(CLIENT)]);
// beim Zippen weggelassen: lässt sich jederzeit neu erzeugen
const SLIM = ['node_modules', '.next', '.svelte-kit', '.turbo', '.cache', '.parcel-cache', 'target'];
const NO_MOVE = 'nicht-verschieben';

const tilde = (p: string) => p.startsWith(HOME + '/') ? '~' + p.slice(HOME.length) : p;
const expand = (p: string) => p.startsWith('~/') ? join(HOME, p.slice(2)) : p;
const splitPaths = (s: string | null | undefined) => (s || '').split(',').map(x => x.trim()).filter(Boolean);

/** Zerlegt einen Pfad in ~/Projects in {group, name, rest}: group = verwalteter Statusordner. */
function locate(abs: string) {
  if (!abs.startsWith(PROJECTS + '/')) return null;
  const rel = abs.slice(PROJECTS.length + 1).split('/');
  if (rel[0] === 'clients' && rel.length >= 2) return { group: rel.slice(0, 2).join('/'), name: rel[2], rest: rel.slice(3), client: true };
  return { group: rel[0], name: rel[1], rest: rel.slice(2), client: false };
}

function gitDirty(dir: string) {
  if (!existsSync(join(dir, '.git'))) return null;
  try { return execFileSync('git', ['-C', dir, 'status', '--porcelain'], { encoding: 'utf8', timeout: 15000 }).trim().split('\n').filter(Boolean).length; }
  catch { return null; }
}

/** Alle Abweichungen. Rückgabe: [{project, name, status, from, to, zip?, warn[], skip?}] */
export function plan(onlyIds?: string[]): MoveItem[] {
  const rows = (db.prepare('SELECT id, name, status, paths, tags FROM projects').all() as Pick<Project, 'id' | 'name' | 'status' | 'paths' | 'tags'>[])
    .filter(p => !onlyIds || onlyIds.includes(p.id));
  const out: MoveItem[] = [];
  for (const p of rows) {
    const paths = splitPaths(p.paths);
    if (!paths.length) continue;
    const tagged = (p.tags || '').split(',').map(t => t.trim()).includes(NO_MOVE);
    for (const raw of paths) {
      const abs = expand(raw), loc = locate(abs);
      if (!loc || !loc.name) continue;                       // außerhalb ~/Projects (z. B. Documents)
      if (!MANAGED.has(loc.group)) continue;                  // experiments, forks, ai … bleiben unangetastet
      const target = (loc.client ? CLIENT : OWN)[p.status!];
      if (!target || target === loc.group) continue;          // passt schon
      const item: MoveItem = { project: p.id, name: p.name, status: p.status, from: tilde(abs), to: tilde(join(PROJECTS, target, loc.name, ...loc.rest)), warn: [] };
      if (tagged) { item.skip = `Tag ${NO_MOVE}`; out.push(item); continue; }
      if (loc.rest.length) { item.skip = `liegt in einem Unterordner von ${loc.group}/${loc.name} – bitte manuell entscheiden`; out.push(item); continue; }
      if (!existsSync(abs)) { item.skip = 'Ordner existiert nicht (mehr)'; out.push(item); continue; }
      if (existsSync(join(PROJECTS, target, loc.name)) || existsSync(join(PROJECTS, target, loc.name + '.zip'))) { item.skip = 'Ziel existiert schon'; out.push(item); continue; }
      if (paths.length > 1) item.warn.push('Projekt hat mehrere Pfade – prüfen, ob alle wirklich mitwandern sollen');
      const dirty = gitDirty(abs);
      if (dirty) item.warn.push(`${dirty} uncommittete Änderung(en)`);
      if (p.status === 'archiviert') item.zip_possible = true;
      out.push(item);
    }
  }
  return out;
}

export function planText(onlyIds?: string[]) {
  const items = plan(onlyIds);
  if (!items.length) return 'Ordner passen zum Status – nichts zu verschieben.';
  const ok = items.filter(i => !i.skip), sk = items.filter(i => i.skip);
  return [
    `UMZÜGE vorgeschlagen (${ok.length}) – projekt | status | von → nach | hinweise`,
    ...ok.map(i => `${i.project} | ${i.status} | ${i.from} → ${i.to}${i.zip_possible ? ' (zip möglich)' : ''}${i.warn.length ? ' | ⚠ ' + i.warn.join('; ') : ''}`),
    ...(sk.length ? [`\nÜBERSPRUNGEN (${sk.length})`, ...sk.map(i => `${i.project} | ${i.from} → ${i.to} | ${i.skip}`)] : []),
    '\nAusführen nur nach Mirkos Freigabe: apply_moves mit den freigegebenen Projekt-ids.',
  ].join('\n');
}

function zipDir(abs: string, zipPath: string) {
  const args = ['-r', '-y', '-q', zipPath, basename(abs)];
  for (const s of SLIM) args.push('-x', `${basename(abs)}/${s}/*`, `${basename(abs)}/*/${s}/*`);
  execFileSync('zip', args, { cwd: dirname(abs), timeout: 15 * 60e3 });
  execFileSync('unzip', ['-tqq', zipPath], { timeout: 15 * 60e3 }); // wirft bei defektem Archiv
}

function setPath(id: string, from: string, to: string) {
  const p = db.prepare('SELECT paths FROM projects WHERE id = ?').get(id) as Pick<Project, 'paths'>;
  const next = splitPaths(p.paths).map(x => tilde(expand(x)) === from ? to : x).join(', ');
  db.prepare("UPDATE projects SET paths = ?, updated = datetime('now') WHERE id = ?").run(next, id);
}

/** Führt freigegebene Umzüge aus. zip: archivierte Projekte als .zip ablegen, Original → ~/Projects/_to_delete/. */
export function apply({ ids, zip = false, allow_dirty = false }: { ids: string[]; zip?: boolean; allow_dirty?: boolean }) {
  if (!Array.isArray(ids) || !ids.length) throw new Error('ids: Liste der freigegebenen Projekt-ids');
  const items = plan(ids);
  let run = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  for (let n = 2; existsSync(join(RUNS, `${run}.json`)) || existsSync(join(RUNS, `${run}.undone.json`)); n++) run = run.replace(/_\d+$/, '') + '_' + n;
  const done: Moved[] = [], skipped: string[] = [];
  for (const it of items) {
    if (it.skip) { skipped.push(`${it.project}: ${it.skip}`); continue; }
    if (it.warn.some(w => w.includes('uncommittet')) && !allow_dirty) { skipped.push(`${it.project}: uncommittete Änderungen (allow_dirty nötig)`); continue; }
    const from = expand(it.from), to = expand(it.to);
    try {
      mkdirSync(dirname(to), { recursive: true });
      if (zip && it.zip_possible) {
        const zipPath = to + '.zip', parked = join(TRASH, `${basename(from)}-${run}`);
        if (existsSync(parked)) throw new Error('Parkplatz in _to_delete belegt');
        zipDir(from, zipPath);
        mkdirSync(TRASH, { recursive: true });
        renameSync(from, parked);
        setPath(it.project, it.from, tilde(zipPath));
        done.push({ project: it.project, from: it.from, to: tilde(zipPath), parked: tilde(parked), zip: true });
        addLog(it.project, `Archiviert als ${tilde(zipPath)} (Original zum Löschen in ${tilde(parked)})`, null, 'moves');
      } else {
        renameSync(from, to);
        setPath(it.project, it.from, it.to);
        done.push({ project: it.project, from: it.from, to: it.to });
        addLog(it.project, `Ordner verschoben: ${it.from} → ${it.to}`, null, 'moves');
      }
    } catch (e) { skipped.push(`${it.project}: ${e.message}`); }
  }
  for (const id of ids) if (!items.some(i => i.project === id)) skipped.push(`${id}: kein Umzug nötig oder unbekannt`);
  if (done.length) {
    mkdirSync(RUNS, { recursive: true });
    writeFileSync(join(RUNS, `${run}.json`), JSON.stringify({ run, done }, null, 2));
    const q = (s: string) => `"${s.replace(/^~/, '$HOME')}"`;
    writeFileSync(join(RUNS, `${run}-undo.sh`), '#!/bin/zsh\n# Macht den Lauf ' + run + ' rückgängig (nur Ordner; Pfade im Gedächtnis: undo_moves)\nset -e\n' +
      done.slice().reverse().map(d => d.zip ? `mv ${q(d.parked!)} ${q(d.from)}\nmkdir -p "$HOME/Projects/_to_delete" && mv ${q(d.to)} "$HOME/Projects/_to_delete/"` : `mv ${q(d.to)} ${q(d.from)}`).join('\n') + '\n');
  }
  return [
    done.length ? `Erledigt (${done.length}), Lauf ${run}:` : 'Nichts verschoben.',
    ...done.map(d => `- ${d.project}: ${d.from} → ${d.to}${d.zip ? ` (Original in ${d.parked}, löschen nach Prüfung)` : ''}`),
    ...(skipped.length ? ['Übersprungen:', ...skipped.map(s => '- ' + s)] : []),
    ...(done.length ? [`Rückgängig: undo_moves run="${run}"`] : []),
  ].join('\n');
}

/** Macht einen Lauf rückgängig (Ordner + Pfade). Nichts wird gelöscht; das Zip wandert nach _to_delete. */
export function undo({ run }: { run?: string }) {
  if (!run) {
    const runs = existsSync(RUNS) ? readdirSync(RUNS).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort().reverse() : [];
    return runs.length ? 'Läufe (neueste zuerst):\n' + runs.slice(0, 10).join('\n') : 'Noch keine Läufe.';
  }
  const f = join(RUNS, `${run}.json`);
  if (!existsSync(f)) throw new Error(`Lauf ${run} nicht gefunden`);
  const { done } = JSON.parse(readFileSync(f, 'utf8')) as { done: Moved[] };
  const res = [];
  for (const d of done.slice().reverse()) {
    try {
      const from = expand(d.from);
      if (existsSync(from)) throw new Error('Ursprungsort ist wieder belegt');
      if (d.zip) {
        renameSync(expand(d.parked!), from);
        mkdirSync(TRASH, { recursive: true });
        renameSync(expand(d.to), join(TRASH, basename(expand(d.to)) + '-undo-' + run));
      } else renameSync(expand(d.to), from);
      setPath(d.project, d.to, d.from);
      addLog(d.project, `Umzug rückgängig: wieder in ${d.from}`, null, 'moves');
      res.push(`- ${d.project}: zurück nach ${d.from}`);
    } catch (e) { res.push(`- ${d.project}: NICHT rückgängig (${e.message})`); }
  }
  renameSync(f, f.replace(/\.json$/, '.undone.json'));
  return `Lauf ${run} rückgängig:\n` + res.join('\n');
}
