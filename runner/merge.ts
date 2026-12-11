// Merge on Mirko's approval (save_task with merge: true) and cleanup of worktrees of done or discarded tasks.
// Runs outside the sandbox without AI: mergeTask in the MCP server, cleanupAll in every runner tick.
import { existsSync, readFileSync, realpathSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, isAbsolute } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { db as memoryDb, upsert, addLog, exists } from '../server/db.ts';
import type { Task } from '../server/db.ts';
import { CODE_DIR, LOCK, HOOK_WARNING, INSTALL_SKIPPED_NOTE, PKG_CONFIG_RE, MERGED_NOTE, MERGED_RE,
  branchOf, worktreeOf, discardedBranchOf, commitMessage, git, tryGit, defaultBranch, logRef } from './lib.ts';

export type MergeResult = { hash: string; message: string; base: string; branch: string; hints: string[]; cleanup: string | null };

export const COMMIT_TIMEOUT_MIN = 5;
export const PNPM_HINT = 'pnpm install nötig';
export const RESTART_HINT = 'MCP-Server neu starten';

/** stdout + stderr of a failed git call (hook output lands in either), tail only. */
const gitOutput = (e: any) => ([e?.stdout, e?.stderr].filter(Boolean).join('\n').trim() || String(e?.message || e)).slice(-1500);
const lockedTask = () => { try { return JSON.parse(readFileSync(LOCK, 'utf8')).task ?? null; } catch { return null; } };
const sameDir = (a: string, b: string) => { try { return realpathSync(a) === realpathSync(b); } catch { return false; } };
const hasBranch = (repo: string, b: string) => !!tryGit(repo, 'rev-parse', '--verify', '--quiet', 'refs/heads/' + b);

/**
 * Squash-merges claude/<id> into the base branch of the main repo (task.location) and commits with the last runner
 * commit message. Hooks run normally: Mirko approved the merge. Only the index is committed, unstaged changes to other
 * files stay untouched. On conflict or hook failure the repo is reset (git reset --merge) and the task stays in review.
 * Throws with a clear message when the merge must not or cannot happen.
 */
export function mergeTask(id: string, { selfRepo = join(CODE_DIR, '..') }: { selfRepo?: string } = {}): MergeResult {
  const task = memoryDb.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as Task | undefined;
  if (!task) throw new Error(`Unbekannte Aufgabe "${id}"`);
  if (task.assignee !== 'code' || task.status !== 'review')
    throw new Error(`Übernehmen geht nur bei Code-Aufgaben im Status review (${id}: ${task.assignee ?? 'mirko'}, ${task.status})`);
  const repo = task.location, branch = branchOf(id);
  if (!repo || !existsSync(repo) || tryGit(repo, 'rev-parse', '--is-inside-work-tree') !== 'true') throw new Error(`location "${repo}" ist kein Git-Repo`);
  if (lockedTask() === id) throw new Error(`Runner arbeitet gerade an ${id} (runner/lock) - später erneut versuchen`);
  const result = task.result || '';
  if (result.includes(HOOK_WARNING)) throw new Error('Branch ändert Hook-/Script-Konfiguration - bitte von Hand mergen');
  if (result.includes(INSTALL_SKIPPED_NOTE)) throw new Error('Installation wurde übersprungen (Paketmanager-Konfiguration geändert) - bitte von Hand mergen');
  if (!hasBranch(repo, branch)) throw new Error(`Branch ${branch} existiert nicht in ${repo}`);
  const base = defaultBranch(repo);
  const head = tryGit(repo, 'symbolic-ref', '--short', '-q', 'HEAD');
  if (head !== base) throw new Error(`Haupt-Repo steht auf ${head ?? 'losgelöstem HEAD'}, nicht auf Basis-Branch ${base}`);
  try { git(repo, 'diff', '--cached', '--quiet'); }
  catch { throw new Error(`Index im Haupt-Repo ist nicht leer (git diff --cached) - erst committen oder zurücksetzen`); }
  if (git(repo, 'rev-list', '--count', `${base}..${branch}`) === '0') throw new Error(`${branch} hat keine Commits gegenüber ${base}`);
  const message = git(repo, 'log', '-1', '--format=%B', `${base}..${branch}`) || commitMessage('', task);

  const fail = (step: string, e: any) => {
    tryGit(repo, 'reset', '--merge');
    const sq = tryGit(repo, 'rev-parse', '--git-path', 'SQUASH_MSG'); // relative to repo unless absolute
    if (sq) try { unlinkSync(isAbsolute(sq) ? sq : join(repo, sq)); } catch {}
    const out = gitOutput(e);
    addLog(logRef(task), `Merge ${id} fehlgeschlagen (${step}): ${out.split('\n').find(Boolean) ?? ''}`.slice(0, 300), null, 'merge');
    return new Error(`${step} fehlgeschlagen, Haupt-Repo zurückgesetzt (git reset --merge), Status bleibt review:\n${out}`);
  };
  try { git(repo, 'merge', '--squash', branch); } catch (e) { throw fail('git merge --squash ' + branch, e); }
  try {
    execFileSync('git', ['-C', repo, 'commit', '-q', '-m', message],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: COMMIT_TIMEOUT_MIN * 60e3 });
  } catch (e) { throw fail('git commit', e); }

  const hash = git(repo, 'rev-parse', '--short', 'HEAD');
  upsert('tasks', id, { status: 'erledigt', result: `${result.trimEnd()}\n\n${MERGED_NOTE} ${hash}` });
  addLog(logRef(task), `Merge: ${id} übernommen als ${hash} (${branch} -> ${base})`, null, 'merge');
  if (task.project && exists('projects', task.project)) addLog(task.project, 'Erledigt: ' + task.title);

  const hints: string[] = [];
  const changed = git(repo, 'diff', '--name-only', '-z', 'HEAD^', 'HEAD').split('\0').filter(Boolean);
  if (changed.some(f => PKG_CONFIG_RE.test(f) || /(^|\/)package\.json$/.test(f))) hints.push(PNPM_HINT);
  if (sameDir(repo, selfRepo)) hints.push(RESTART_HINT);

  let cleanup: string | null;
  try { cleanup = cleanupTask(memoryDb.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as Task); }
  catch (e) { cleanup = `Aufräumen fehlgeschlagen: ${gitOutput(e)}`; }
  return { hash, message, base, branch, hints, cleanup };
}

/** Writes a log entry only once (same ref and text), returns the text when it was new. */
function logOnce(task: Task, text: string) {
  const ref = logRef(task);
  if (memoryDb.prepare('SELECT 1 FROM log WHERE ref = ? AND text = ?').get(ref, text)) return null;
  addLog(ref, text, null, 'runner');
  return text;
}

/**
 * Cleanup for one code task in status erledigt or verworfen. Removes the worktree only when it is clean.
 * erledigt: branch deleted only after a merge through save_task (MERGED_RE). verworfen: branch renamed to claude/verworfen/<id>.
 * Returns what happened (also logged) or null when there was nothing to do.
 */
export function cleanupTask(task: Task): string | null {
  if (task.assignee !== 'code' || !['erledigt', 'verworfen'].includes(task.status)) return null;
  const repo = task.location;
  if (!repo || !existsSync(repo)) return null;
  const branch = branchOf(task.id), wt = worktreeOf(task.id);
  const wtExists = existsSync(wt), branchExists = hasBranch(repo, branch);
  if (!wtExists && !branchExists) return null;
  const done: string[] = [];
  if (wtExists) {
    // Only our own worktree on the task branch; anything else stays.
    if (tryGit(wt, 'rev-parse', '--abbrev-ref', 'HEAD') !== branch)
      return logOnce(task, `Aufräumen ${task.id}: ${wt} ist kein Worktree auf ${branch}, nicht angefasst`);
    if (git(wt, 'status', '--porcelain'))
      return logOnce(task, `Aufräumen ${task.id}: Worktree ${wt} hat uncommittete Änderungen, nichts entfernt`);
    git(repo, 'worktree', 'remove', wt); // without --force: git refuses again if something changed in between
    done.push('Worktree entfernt');
  }
  tryGit(repo, 'worktree', 'prune');
  if (branchExists && task.status === 'erledigt' && MERGED_RE.test(task.result || '')) {
    git(repo, 'branch', '-D', branch); // -d would refuse: a squash merge does not mark the branch as merged
    done.push(`Branch ${branch} gelöscht`);
  } else if (branchExists && task.status === 'verworfen') {
    let target = discardedBranchOf(task.id);
    if (hasBranch(repo, target)) target += '-' + git(repo, 'rev-parse', '--short', branch);
    git(repo, 'branch', '-m', branch, target);
    done.push(`Branch ${branch} -> ${target}`);
  }
  if (!done.length) return null;
  const msg = `Aufräumen ${task.id}: ${done.join(', ')}`;
  addLog(logRef(task), msg, null, 'runner');
  return msg;
}

/** Cleanup for all done or discarded code tasks; one broken repo does not stop the others. */
export function cleanupAll(db: DatabaseSync = memoryDb): string[] {
  const rows = db.prepare("SELECT * FROM tasks WHERE assignee = 'code' AND status IN ('erledigt', 'verworfen') ORDER BY updated DESC").all() as Task[];
  const out: string[] = [];
  for (const t of rows) {
    try { const m = cleanupTask(t); if (m) out.push(m); }
    catch (e) { out.push(`${t.id}: ${gitOutput(e)}`); }
  }
  return out;
}
