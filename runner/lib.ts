// Task runner helpers, shared by run.ts, merge.ts and tests. Only defaultBranch, commitChanges, hookConfigChanges and
// packageConfigChanges touch git (merge.ts does the merge and cleanup), only installDeps runs a package manager.
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DatabaseSync } from 'node:sqlite';
import { ROOT, exists } from '../server/db.ts';
import type { Project, Task } from '../server/db.ts';

/** A task row or the subset of fields a caller has (tests pass partial tasks). */
export type TaskLike = Pick<Task, 'id' | 'title'> & Partial<Task>;
/** Parsed runner/settings.json (Claude Code settings, passed through as JSON). */
export type Settings = any;
export type CommitResult = { committed: boolean; empty?: boolean; hash?: string; message?: string; error?: string };
/** The fields of `claude -p --output-format json` the runner reads. */
export type ClaudeOutput = {
  result?: string; is_error?: boolean; session_id?: string; subtype?: string;
  permission_denials?: { tool_name: string; tool_input?: { plan?: string } }[];
};

export const CODE_DIR = dirname(fileURLToPath(import.meta.url));
export const STATE_DIR = join(ROOT, 'runner');
export const LOCK = join(STATE_DIR, 'lock');
export const LOG_DIR = join(STATE_DIR, 'logs');
export const RUNNER_HOME = process.env.CLAUDE_RUNNER_HOME || join(homedir(), '.claude-runner');
export const CACHE_DIR = join(RUNNER_HOME, 'cache');
export const MODEL = process.env.RUNNER_MODEL || 'claude-opus-5-5';
export const TIMEOUT_MIN = Number(process.env.RUNNER_TIMEOUT_MIN || 90);
export const LIMIT_RETRY_MIN = 30;
export const RESUME_PROMPT = 'Mach dort weiter, wo du aufgehört hast.';

export const branchOf = (id: string) => 'claude/' + String(id).replace(/[^A-Za-z0-9._-]/g, '-');
export const worktreeOf = (id: string) => join(RUNNER_HOME, 'worktrees', String(id).replace(/[^A-Za-z0-9._-]/g, '-'));
/** Discarded branches are renamed, not deleted. */
export const discardedBranchOf = (id: string) => 'claude/verworfen/' + String(id).replace(/[^A-Za-z0-9._-]/g, '-');
/** Appended to the result by a merge through save_task (merge: true); only then is the branch deleted on cleanup. */
export const MERGED_NOTE = 'Übernommen als';
export const MERGED_RE = /\n*Übernommen als [0-9a-f]{4,40}$/;

/** Log ref for a task: its project if it exists, else the task itself. */
export const logRef = (t: Pick<Task, 'id' | 'project'>) => (t.project && exists('projects', t.project)) ? t.project : t.id;

export const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
export const tryGit = (cwd: string, ...args: string[]) => { try { return git(cwd, ...args); } catch { return null; } };

/** Base branch of repo: local branch of origin/HEAD, else main/master, else the current branch. */
export function defaultBranch(repo: string) {
  const remote = tryGit(repo, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD');
  if (remote) { const local = remote.replace(/^origin\//, ''); return tryGit(repo, 'rev-parse', '--verify', '--quiet', 'refs/heads/' + local) ? local : remote; }
  for (const b of ['main', 'master']) if (tryGit(repo, 'rev-parse', '--verify', '--quiet', 'refs/heads/' + b)) return b;
  return git(repo, 'rev-parse', '--abbrev-ref', 'HEAD');
}

/** Next task to run: build-now, then build, then plan; oldest first. Includes wartet_limit tasks whose wait is over. */
export function pickTask(db: DatabaseSync, now = new Date(), taskId?: string): Task | null {
  if (taskId) return (db.prepare("SELECT rowid AS _rowid, * FROM tasks WHERE id = ? AND assignee = 'code'").get(taskId) as Task | undefined) ?? null;
  return (db.prepare(`SELECT rowid AS _rowid, * FROM tasks
    WHERE assignee = 'code' AND status IN ('offen', 'wartet_limit')
      AND (not_before IS NULL OR not_before = '' OR not_before <= ?)
    ORDER BY CASE mode WHEN 'build-now' THEN 0 WHEN 'build' THEN 1 ELSE 2 END, created, rowid
    LIMIT 1`).get(now.toISOString()) as Task | undefined) ?? null;
}

/** A wartet_limit task with a stored session continues that session. */
export const shouldResume = (task: TaskLike) => task.status === 'wartet_limit' && !!task.session_id;

export function buildPrompt(task: TaskLike, project: Project | null | undefined, branch: string, install?: InstallResult | null) {
  const plan = task.mode === 'plan';
  const lines = [
    'Du arbeitest als Hintergrund-Runner für Mirko an einer Code-Aufgabe. Niemand beantwortet Rückfragen: entscheide selbst sinnvoll und halte Annahmen im Bericht fest. Antworte auf Deutsch, Code und Commit-Nachrichten auf Englisch.',
    '',
    `Aufgabe ${task.id}: ${task.title}`,
    task.note ? `Beschreibung: ${task.note}` : null,
    task.done ? `Fertig, wenn: ${task.done}` : null,
    project ? `Projekt: ${project.name}${project.summary ? ' - ' + project.summary : ''}${project.next_step ? ` (nächster Schritt laut Gedächtnis: ${project.next_step})` : ''}` : null,
    task.result ? `\nErgebnis des vorherigen Laufs (Plan oder Bericht):\n${task.result}\n` : null,
    `Arbeitsverzeichnis: ein Git-Worktree auf Branch ${branch}. Arbeite nur hier. Netzwerk gibt es nur zu Paket-Registries; kein git push, keine Remotes ändern.`,
    plan ? null : installPrompt(install),
    '',
    plan
      ? 'Erstelle NUR einen Umsetzungsplan, ändere nichts. Lies den Code, prüfe Annahmen, nenne betroffene Dateien, Schritte, Risiken und wie das Fertig-Kriterium geprüft wird. Gib den vollständigen Plan als letzte Textantwort aus (nicht nur über ExitPlanMode).'
      : 'Setze die Aufgabe um. Kleine, nachvollziehbare Änderungen, bestehenden Stil beibehalten. Prüfe das Fertig-Kriterium (Tests, Linter, Build laufen lassen). Committe NICHT selbst (kein git add, kein git commit): das übernimmt der Runner nach dem Lauf. Kein Push.',
    '',
    `Schließe mit einem Bericht (höchstens 15 Zeilen): ${plan ? 'Plan in Kurzform, offene Fragen' : 'was geändert wurde, Ergebnis des Fertig-Kriteriums, Annahmen, offene Punkte'}.`,
    plan ? null : 'Die allerletzte Zeile des Berichts lautet genau "COMMIT: <Nachricht>", mit einer einzeiligen englischen Conventional-Commit-Nachricht (z. B. "COMMIT: feat: add csv export").',
  ];
  return lines.filter(l => l != null).join('\n');
}

/** Per-task settings: base runner/settings.json plus the repo's git dir (worktree commits write there) and plan-mode denies. */
export function buildSettings({ mode, gitCommonDir }: { mode?: string | null; gitCommonDir?: string },
  base: Settings = JSON.parse(readFileSync(join(CODE_DIR, 'settings.json'), 'utf8'))): Settings {
  const s = structuredClone(base);
  const fs = (s.sandbox.filesystem ||= {});
  if (gitCommonDir) {
    // Read-only: git status/diff/log inside the worktree need the shared git dir (it lives under the denied ~/Projects).
    // Commits are made by run.ts outside the sandbox, so nothing here needs write access.
    fs.allowRead = [...(fs.allowRead || []), gitCommonDir];
    // Defense in depth: hooks and config would let a run execute code or add remotes in Mirko's repo.
    const locked = [join(gitCommonDir, 'hooks'), join(gitCommonDir, 'config')];
    fs.denyWrite = [...(fs.denyWrite || []), ...locked];
    // Permission rules use "//" for absolute paths; gitCommonDir already starts with "/".
    s.permissions.deny = [...s.permissions.deny, `Edit(/${locked[0]}/**)`, `Edit(/${locked[1]})`];
  }
  if (mode === 'plan') s.permissions.deny = [...s.permissions.deny, 'Edit', 'Write', 'NotebookEdit'];
  return s;
}

export function buildArgs({ task, prompt, settingsPath, resume }: { task: TaskLike; prompt: string; settingsPath: string; resume: boolean }) {
  const args = ['-p', resume ? RESUME_PROMPT : prompt];
  if (resume) args.push('--resume', task.session_id!);
  args.push('--model', MODEL, '--settings', settingsPath,
    '--setting-sources', process.env.RUNNER_SETTING_SOURCES || 'project,local',
    '--strict-mcp-config',
    '--permission-mode', task.mode === 'plan' ? 'plan' : 'acceptEdits',
    '--output-format', 'json');
  return args;
}

/** Env for the claude process: subscription auth, package caches inside the runner home (sandbox-writable). */
export function runEnv(base = process.env) {
  const env = { ...base };
  delete env.ANTHROPIC_API_KEY;
  delete env.AI_MEMORY_SCRIPT; // set by run.sh for start.sh; must not leak into runs
  Object.assign(env, {
    npm_config_cache: join(CACHE_DIR, 'npm'),
    npm_config_store_dir: join(CACHE_DIR, 'pnpm-store'),
    // pnpm >= 11 ignores npm_config_* for its own settings and reads pnpm_config_* instead.
    pnpm_config_store_dir: join(CACHE_DIR, 'pnpm-store'),
    pnpm_config_cache_dir: join(CACHE_DIR, 'pnpm-cache'),
    XDG_CACHE_HOME: join(CACHE_DIR, 'xdg'),
    PIP_CACHE_DIR: join(CACHE_DIR, 'pip'),
    CARGO_HOME: join(CACHE_DIR, 'cargo'),
  });
  return env;
}

// ---------- dependency install (runs outside the sandbox, before claude) ----------
export type InstallPlan = { lockfile: string; cmd: string; args: string[] };
export type InstallResult = { status: 'ok' | 'failed' | 'none' | 'skipped'; command?: string; output?: string; files?: string[] };
export type InstallExec = (cmd: string, args: string[], opts: { cwd: string; env: NodeJS.ProcessEnv }) => { code: number | null; output: string };
export const INSTALL_TIMEOUT_MIN = 10;

/** Yarn Berry (>= 2) uses .yarnrc.yml or declares it in package.json "packageManager". */
function isYarnBerry(dir: string) {
  if (existsSync(join(dir, '.yarnrc.yml'))) return true;
  try { return Number(/^yarn@(\d+)/.exec(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).packageManager)?.[1] ?? 1) >= 2; }
  catch { return false; }
}

/**
 * Install command for the lockfile in dir (repo root; covers workspaces), or null without lockfile.
 * Never runs lifecycle scripts or pnpm hooks: this runs unsandboxed on code a previous run may have changed.
 */
export function planInstall(dir: string): InstallPlan | null {
  if (existsSync(join(dir, 'pnpm-lock.yaml')))
    return { lockfile: 'pnpm-lock.yaml', cmd: 'pnpm', args: ['install', '--frozen-lockfile', '--ignore-scripts', '--ignore-pnpmfile'] };
  if (existsSync(join(dir, 'package-lock.json')))
    return { lockfile: 'package-lock.json', cmd: 'npm', args: ['ci', '--ignore-scripts', '--no-audit', '--no-fund'] };
  if (existsSync(join(dir, 'yarn.lock')))
    return { lockfile: 'yarn.lock', cmd: 'yarn', args: isYarnBerry(dir) ? ['install', '--immutable', '--mode=skip-build'] : ['install', '--frozen-lockfile', '--ignore-scripts'] };
  return null;
}

/** Env for the install: runEnv caches, non-interactive, yarn without repo-provided binaries (yarnPath) or scripts. */
export const installEnv = (base = process.env) => ({ ...runEnv(base), CI: '1', YARN_IGNORE_PATH: '1', YARN_ENABLE_SCRIPTS: '0' });

const spawnInstall: InstallExec = (cmd, args, { cwd, env }) => {
  const r = spawnSync(cmd, args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: INSTALL_TIMEOUT_MIN * 60e3, maxBuffer: 64 * 1024 * 1024 });
  const output = [r.stdout, r.stderr, r.error ? String(r.error.message) : ''].filter(Boolean).join('\n');
  return { code: r.error ? null : r.status, output };
};

/**
 * Installs dependencies in dir. Never throws: a failed install must not stop the run.
 * With base (a worktree), skips the install when the branch changed package manager config (fails closed if the check errors).
 */
export function installDeps(dir: string, base?: string | null, exec: InstallExec = spawnInstall): InstallResult {
  const p = planInstall(dir);
  if (!p) return { status: 'none' };
  const command = [p.cmd, ...p.args].join(' ');
  if (base) {
    let files: string[];
    try { files = packageConfigChanges(dir, base); } catch (e) { files = ['(Prüfung fehlgeschlagen: ' + String(e.message).trim().slice(0, 300) + ')']; }
    if (files.length) return { status: 'skipped', command, files };
  }
  let r: ReturnType<InstallExec>;
  try { r = exec(p.cmd, p.args, { cwd: dir, env: installEnv() }); } catch (e) { r = { code: null, output: String(e.message) }; }
  return r.code === 0 ? { status: 'ok', command } : { status: 'failed', command, output: (r.output || `Exit ${r.code}`).trim().slice(-2000) };
}

export const INSTALL_NONE_NOTE = 'Kein Lockfile gefunden, keine Abhängigkeiten installiert.';

export const INSTALL_SKIPPED_NOTE = 'Paketmanager-Konfiguration im Branch geändert, Installation übersprungen - bitte prüfen';
const skippedNote = (r: InstallResult) => `${INSTALL_SKIPPED_NOTE}: ${(r.files || []).join(', ')}`;

/** Line for the task result; null when the install succeeded (nothing to review). */
export function installNote(r: InstallResult | null | undefined) {
  if (r?.status === 'none') return INSTALL_NONE_NOTE;
  if (r?.status === 'skipped') return skippedNote(r);
  if (r?.status === 'failed') return `Abhängigkeiten konnten nicht installiert werden (${r.command}):\n${r.output}`;
  return null;
}

const NO_NEW_PACKAGES = 'Füge keine Pakete hinzu und ändere keine Lockfiles; schlage nötige Pakete stattdessen im Bericht vor.';

/** Prompt line about the dependency state (build runs only). */
export function installPrompt(r: InstallResult | null | undefined) {
  if (!r) return null;
  if (r.status === 'ok') return `Abhängigkeiten sind installiert (${r.command}), aber ohne Build-Skripte: native Module sind evtl. ungebaut. ${NO_NEW_PACKAGES}`;
  if (r.status === 'failed') return `Abhängigkeiten konnten nicht installiert werden (${r.command}); die Fehlerausgabe steht im Ergebnis. Prüfe, was ohne sie geht, und nenne es im Bericht. ${NO_NEW_PACKAGES}`;
  if (r.status === 'skipped') return `${skippedNote(r)}. Installierte Abhängigkeiten können fehlen oder veraltet sein; prüfe, was ohne sie geht, und nenne es im Bericht. ${NO_NEW_PACKAGES}`;
  return `Kein Lockfile gefunden, es wurden keine Abhängigkeiten installiert. ${NO_NEW_PACKAGES}`;
}

export const shellQuote = (a: string) => /^[A-Za-z0-9_\/.:=,@+-]+$/.test(a) ? a : `'${String(a).replace(/'/g, `'\\''`)}'`;

// ---------- usage limit detection ----------
export const LIMIT_RE = /usage limit|limit reached|hit your (?:\w+ )?limit|limit will reset|resets? (?:at|in)\b/i;

/** Only call on failed runs: a successful result may mention "limits" in normal text. */
export function detectLimit(text: unknown, now = new Date()) {
  const m = String(text || '').match(LIMIT_RE);
  if (!m) return null;
  const at = parseReset(text, now);
  return { match: m[0], notBefore: (at ?? new Date(now.getTime() + LIMIT_RETRY_MIN * 60e3)).toISOString(), parsed: !!at };
}

/** Reads "resets in 2 hours", "resets in 45 min", "resets at 3pm", "resets 15:30". Returns Date or null. */
export function parseReset(text: unknown, now = new Date()): Date | null {
  const s = String(text || '');
  let m = s.match(/resets?\s+in\s+(\d+)\s*(h|hours?|m|min|minutes?)\b/i);
  if (m) return new Date(now.getTime() + Number(m[1]) * (/^h/i.test(m[2]) ? 3600e3 : 60e3) + 60e3);
  m = s.match(/resets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
  if (!m || (!m[2] && !m[3])) return null;
  let h = Number(m[1]) % 24; const min = Number(m[2] || 0);
  if (m[3]) h = (h % 12) + (/pm/i.test(m[3]) ? 12 : 0);
  if (h > 23 || min > 59) return null;
  const d = new Date(now); d.setHours(h, min, 0, 0);
  if (d <= now) d.setDate(d.getDate() + 1);
  return new Date(d.getTime() + 60e3);
}

/** Commit message from the last "COMMIT: ..." line of the report, else the fallback. */
export function commitMessage(text: unknown, task: TaskLike) {
  const all = [...String(text || '').matchAll(/^[\s>*`_-]*COMMIT:\s*(.+?)\s*$/gim)];
  const msg = all.at(-1)?.[1]?.replace(/^["'`]+|["'`]+$/g, '').trim();
  return (msg || `claude: ${task.id} ${task.title}`).slice(0, 120);
}

/** Report without the COMMIT line (it is shown separately with the hash). */
export const stripCommitLine = (text: unknown) => String(text || '').replace(/^[\s>*`_-]*COMMIT:.*$/gim, '').trim();

const gitIn = (wt: string) => (...a: string[]) => execFileSync('git', ['-C', wt, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/**
 * Commits all worktree changes outside the sandbox WITHOUT any hooks: no repo code runs unsandboxed.
 * core.hooksPath=/dev/null disables every hook (incl. post-commit), --no-verify additionally skips pre-commit/commit-msg.
 */
export function commitChanges(wt: string, message: string): CommitResult {
  const g = gitIn(wt);
  if (!g('status', '--porcelain')) return { committed: false, empty: true };
  g('add', '-A');
  try {
    g('-c', 'core.hooksPath=/dev/null', 'commit', '--no-verify', '-m', message);
    return { committed: true, hash: g('rev-parse', '--short', 'HEAD'), message };
  } catch (e) {
    return { committed: false, message, error: String(e.stderr || e.stdout || e.message).trim().slice(-2000) };
  }
}

export const CLEAN_NOTE = 'Kein neuer Commit - Worktree war sauber';

/** Result text after a build run: report without the COMMIT line, then what the runner did with the worktree. */
export function buildResult(report: string, commit: CommitResult, wt: string) {
  const parts = [stripCommitLine(report).slice(0, 6000)];
  if (commit.committed) parts.push(`Commit ${commit.hash}: ${commit.message}`);
  else if (commit.empty) parts.push(CLEAN_NOTE);
  else if (commit.error) parts.push(`Commit fehlgeschlagen, Änderungen liegen uncommittet in ${wt}:\n${commit.error}`);
  return { parts, failed: !!commit.error };
}

export const HOOK_CONFIG_RE = /(^|\/)(\.husky\/|\.githooks\/|\.?lefthook(-local)?\.ya?ml$|\.pre-commit-config\.ya?ml$)/;
export const HOOK_WARNING = 'Achtung: Hook-/Script-Konfiguration geändert - vor dem Ausführen prüfen';

/** Files on the branch (base...HEAD) that configure hooks or change package.json "scripts". Only a hint for the review. */
export function hookConfigChanges(wt: string, base: string) {
  const g = gitIn(wt);
  const files = g('diff', '--name-only', `${base}...HEAD`).split('\n').filter(Boolean);
  const scriptsAt = (rev: string, f: string) => {
    let raw: string; try { raw = g('show', `${rev}:${f}`); } catch { return '{}'; } // file absent at this revision
    try { return JSON.stringify(JSON.parse(raw).scripts ?? {}); } catch { return 'unparseable:' + raw; }
  };
  const mergeBase = g('merge-base', base, 'HEAD');
  return files.filter(f => HOOK_CONFIG_RE.test(f)
    || (/(^|\/)package\.json$/.test(f) && scriptsAt(mergeBase, f) !== scriptsAt('HEAD', f)));
}

export const PKG_CONFIG_RE = /(^|\/)(pnpm-lock\.yaml|package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|\.npmrc|\.yarnrc|\.yarnrc\.yml|\.pnpmfile\.cjs|\.pnpmfile\.mjs|pnpm-workspace\.yaml|\.yarn\/(plugins|releases)\/.*)$/;
export const PKG_FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'packageManager', 'workspaces', 'overrides', 'resolutions', 'pnpm'];

/**
 * Package manager config changed on the branch, in any folder: base...HEAD plus uncommitted, untracked and ignored files
 * in the worktree (an ignored .npmrc counts too). package.json only counts when one of PKG_FIELDS changed.
 * With ref, only the commits on ref are checked (dir may then be the main repo; used by --dry-run).
 */
export function packageConfigChanges(dir: string, base: string, ref?: string) {
  const g = gitIn(dir);
  const list = (...a: string[]) => g(...a).split('\0').filter(Boolean);
  const mergeBase = g('merge-base', base, ref || 'HEAD');
  const files = new Set(list('diff', '--name-only', '--no-renames', '-z', mergeBase, ...(ref ? [ref] : [])));
  if (!ref) {
    for (const f of list('ls-files', '-z', '--others', '--exclude-standard')) files.add(f);
    // --directory collapses fully ignored folders (node_modules/) into one entry.
    for (const f of list('ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory')) files.add(f);
  }
  const fieldsOf = (raw: string | null = null) => {
    raw ??= '{}'; // file absent
    try { const j = JSON.parse(raw); return JSON.stringify(PKG_FIELDS.map(k => j?.[k] ?? null)); } catch { return 'unparseable:' + raw; }
  };
  const at = (rev: string, f: string) => { try { return g('show', `${rev}:${f}`); } catch { return null; } };
  const now = (f: string) => ref ? at(ref, f) : (existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : null);
  return [...files].filter(f => PKG_CONFIG_RE.test(f)
    || (/(^|\/)package\.json$/.test(f) && fieldsOf(at(mergeBase, f)) !== fieldsOf(now(f)))).sort();
}

/** Parses `claude -p --output-format json` stdout (single JSON object; tolerates leading noise). */
export function parseOutput(stdout: unknown): ClaudeOutput | null {
  const t = String(stdout || '').trim();
  if (!t) return null;
  try { return JSON.parse(t); } catch {}
  const i = t.lastIndexOf('\n{');
  if (i >= 0) try { return JSON.parse(t.slice(i + 1)); } catch {}
  return null;
}

/** Result text; in plan mode the plan may only live in a denied ExitPlanMode call. */
export function resultText(json: ClaudeOutput | null | undefined) {
  let r = String(json?.result ?? '').trim();
  const plan = (json?.permission_denials || []).find(d => d.tool_name === 'ExitPlanMode')?.tool_input?.plan;
  if (plan && plan.length > r.length) r = plan.trim() + (r ? '\n\n' + r : '');
  return r;
}
