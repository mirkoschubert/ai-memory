// AI Memory - folder check: status in the memory vs. folder in the projects directory (config paths.projects).
// Principles: suggestions only, only what the user approves is executed. Never delete, never overwrite,
// only mv inside the projects directory. Every run writes a journal + undo script.
import { existsSync, mkdirSync, renameSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { homedir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { db, addLog, ROOT, CONFIG } from './db.ts';
import type { Project } from './db.ts';

interface MoveItem {
  project: string; name: string; status: string | null; from: string; to: string; warn: string[];
  skip?: string; zip_possible?: boolean;
}
interface Moved { project: string; from: string; to: string; parked?: string; zip?: boolean }

const HOME = process.env.AI_MEMORY_USER_HOME || homedir();
export const PROJECTS = CONFIG.paths.projects.trim().replace(/^~(?=\/|$)/, HOME);
const RUNS = join(ROOT, 'moves');
const TRASH = join(PROJECTS, '_to_delete');

// status -> target folder (relative to the projects directory)
const OWN: Record<string, string> = { active: 'active', planned: 'active', paused: 'paused', live: 'live', maintained: 'maintained', archived: 'archive' };
const CLIENT: Record<string, string> = { active: 'clients/active', planned: 'clients/active', paused: 'clients/active', live: 'clients/live', maintained: 'clients/maintained', archived: 'clients/done' };
const MANAGED = new Set([...Object.values(OWN), ...Object.values(CLIENT)]);
// left out when zipping: can be regenerated any time
const SLIM = ['node_modules', '.next', '.svelte-kit', '.turbo', '.cache', '.parcel-cache', 'target'];
const NO_MOVE = 'no-move';

const tilde = (p: string) => p.startsWith(HOME + '/') ? '~' + p.slice(HOME.length) : p;
const expand = (p: string) => p.startsWith('~/') ? join(HOME, p.slice(2)) : p;
const splitPaths = (s: string | null | undefined) => (s || '').split(',').map(x => x.trim()).filter(Boolean);

/** Splits a path inside the projects directory into {group, name, rest}: group = managed status folder. */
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

/** All mismatches. Returns [{project, name, status, from, to, zip?, warn[], skip?}] */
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
      if (!loc || !loc.name) continue;                       // outside the projects directory (e.g. Documents)
      if (!MANAGED.has(loc.group)) continue;                  // experiments, forks, ai ... stay untouched
      const target = (loc.client ? CLIENT : OWN)[p.status!];
      if (!target || target === loc.group) continue;          // already matches
      const item: MoveItem = { project: p.id, name: p.name, status: p.status, from: tilde(abs), to: tilde(join(PROJECTS, target, loc.name, ...loc.rest)), warn: [] };
      if (tagged) { item.skip = `Tag ${NO_MOVE}`; out.push(item); continue; }
      if (loc.rest.length) { item.skip = `inside a subfolder of ${loc.group}/${loc.name} - please decide manually`; out.push(item); continue; }
      if (!existsSync(abs)) { item.skip = 'folder does not exist (anymore)'; out.push(item); continue; }
      if (existsSync(join(PROJECTS, target, loc.name)) || existsSync(join(PROJECTS, target, loc.name + '.zip'))) { item.skip = 'target already exists'; out.push(item); continue; }
      if (paths.length > 1) item.warn.push('project has several paths - check whether all of them should move');
      const dirty = gitDirty(abs);
      if (dirty) item.warn.push(`${dirty} uncommitted change(s)`);
      if (p.status === 'archived') item.zip_possible = true;
      out.push(item);
    }
  }
  return out;
}

export function planText(onlyIds?: string[]) {
  const items = plan(onlyIds);
  if (!items.length) return 'Folders match the status - nothing to move.';
  const ok = items.filter(i => !i.skip), sk = items.filter(i => i.skip);
  return [
    `MOVES suggested (${ok.length}) - project | status | from -> to | notes`,
    ...ok.map(i => `${i.project} | ${i.status} | ${i.from} -> ${i.to}${i.zip_possible ? ' (zip possible)' : ''}${i.warn.length ? ' | ⚠ ' + i.warn.join('; ') : ''}`),
    ...(sk.length ? [`\nSKIPPED (${sk.length})`, ...sk.map(i => `${i.project} | ${i.from} -> ${i.to} | ${i.skip}`)] : []),
    `\nRun only after ${CONFIG.user.name}'s approval: apply_moves with the approved project ids.`,
  ].join('\n');
}

function zipDir(abs: string, zipPath: string) {
  const args = ['-r', '-y', '-q', zipPath, basename(abs)];
  for (const s of SLIM) args.push('-x', `${basename(abs)}/${s}/*`, `${basename(abs)}/*/${s}/*`);
  execFileSync('zip', args, { cwd: dirname(abs), timeout: 15 * 60e3 });
  execFileSync('unzip', ['-tqq', zipPath], { timeout: 15 * 60e3 }); // throws on a broken archive
}

function setPath(id: string, from: string, to: string) {
  const p = db.prepare('SELECT paths FROM projects WHERE id = ?').get(id) as Pick<Project, 'paths'>;
  const next = splitPaths(p.paths).map(x => tilde(expand(x)) === from ? to : x).join(', ');
  db.prepare("UPDATE projects SET paths = ?, updated = datetime('now') WHERE id = ?").run(next, id);
}

/** Runs approved moves. zip: store archived projects as .zip, original -> <projects>/_to_delete/. */
export function apply({ ids, zip = false, allow_dirty = false }: { ids: string[]; zip?: boolean; allow_dirty?: boolean }) {
  if (!Array.isArray(ids) || !ids.length) throw new Error('ids: list of approved project ids');
  const items = plan(ids);
  let run = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  for (let n = 2; existsSync(join(RUNS, `${run}.json`)) || existsSync(join(RUNS, `${run}.undone.json`)); n++) run = run.replace(/_\d+$/, '') + '_' + n;
  const done: Moved[] = [], skipped: string[] = [];
  for (const it of items) {
    if (it.skip) { skipped.push(`${it.project}: ${it.skip}`); continue; }
    if (it.warn.some(w => w.includes('uncommitted')) && !allow_dirty) { skipped.push(`${it.project}: uncommitted changes (allow_dirty required)`); continue; }
    const from = expand(it.from), to = expand(it.to);
    try {
      mkdirSync(dirname(to), { recursive: true });
      if (zip && it.zip_possible) {
        const zipPath = to + '.zip', parked = join(TRASH, `${basename(from)}-${run}`);
        if (existsSync(parked)) throw new Error('parking spot in _to_delete is taken');
        zipDir(from, zipPath);
        mkdirSync(TRASH, { recursive: true });
        renameSync(from, parked);
        setPath(it.project, it.from, tilde(zipPath));
        done.push({ project: it.project, from: it.from, to: tilde(zipPath), parked: tilde(parked), zip: true });
        addLog(it.project, `Archived as ${tilde(zipPath)} (original to delete in ${tilde(parked)})`, null, 'moves');
      } else {
        renameSync(from, to);
        setPath(it.project, it.from, it.to);
        done.push({ project: it.project, from: it.from, to: it.to });
        addLog(it.project, `Folder moved: ${it.from} -> ${it.to}`, null, 'moves');
      }
    } catch (e) { skipped.push(`${it.project}: ${e.message}`); }
  }
  for (const id of ids) if (!items.some(i => i.project === id)) skipped.push(`${id}: no move needed or unknown`);
  if (done.length) {
    mkdirSync(RUNS, { recursive: true });
    writeFileSync(join(RUNS, `${run}.json`), JSON.stringify({ run, done }, null, 2));
    const q = (s: string) => `"${s.replace(/^~/, '$HOME')}"`;
    writeFileSync(join(RUNS, `${run}-undo.sh`), '#!/bin/zsh\n# Reverts run ' + run + ' (folders only; paths in the memory: undo_moves)\nset -e\n' +
      done.slice().reverse().map(d => d.zip ? `mv ${q(d.parked!)} ${q(d.from)}\nmkdir -p ${q(tilde(TRASH))} && mv ${q(d.to)} ${q(tilde(TRASH) + '/')}` : `mv ${q(d.to)} ${q(d.from)}`).join('\n') + '\n');
  }
  return [
    done.length ? `Done (${done.length}), run ${run}:` : 'Nothing moved.',
    ...done.map(d => `- ${d.project}: ${d.from} -> ${d.to}${d.zip ? ` (original in ${d.parked}, delete after checking)` : ''}`),
    ...(skipped.length ? ['Skipped:', ...skipped.map(s => '- ' + s)] : []),
    ...(done.length ? [`Undo: undo_moves run="${run}"`] : []),
  ].join('\n');
}

/** Reverts a run (folders + paths). Nothing is deleted; the zip goes to _to_delete. */
export function undo({ run }: { run?: string }) {
  if (!run) {
    const runs = existsSync(RUNS) ? readdirSync(RUNS).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort().reverse() : [];
    return runs.length ? 'Runs (newest first):\n' + runs.slice(0, 10).join('\n') : 'No runs yet.';
  }
  const f = join(RUNS, `${run}.json`);
  if (!existsSync(f)) throw new Error(`Run ${run} not found`);
  const { done } = JSON.parse(readFileSync(f, 'utf8')) as { done: Moved[] };
  const res = [];
  for (const d of done.slice().reverse()) {
    try {
      const from = expand(d.from);
      if (existsSync(from)) throw new Error('original location is taken again');
      if (d.zip) {
        renameSync(expand(d.parked!), from);
        mkdirSync(TRASH, { recursive: true });
        renameSync(expand(d.to), join(TRASH, basename(expand(d.to)) + '-undo-' + run));
      } else renameSync(expand(d.to), from);
      setPath(d.project, d.to, d.from);
      addLog(d.project, `Move undone: back in ${d.from}`, null, 'moves');
      res.push(`- ${d.project}: back to ${d.from}`);
    } catch (e) { res.push(`- ${d.project}: NOT undone (${e.message})`); }
  }
  renameSync(f, f.replace(/\.json$/, '.undone.json'));
  return `Run ${run} undone:\n` + res.join('\n');
}
