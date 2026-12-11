// AI Memory task runner: picks one code task, runs `claude -p` in a git worktree, stores the result.
// Started by launchd every 5 minutes and on runner/trigger changes (build-now). One task per start.
// Usage: run.ts [--dry-run] [--task <id>]
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { db, addLog, backup } from '../server/db.ts';
import type { Fields, Project, Task } from '../server/db.ts';
import { STATE_DIR, LOCK, LOG_DIR, RUNNER_HOME, CACHE_DIR, TIMEOUT_MIN, branchOf, worktreeOf, pickTask, shouldResume,
  buildPrompt, buildSettings, buildArgs, runEnv, shellQuote, detectLimit, parseOutput, resultText,
  commitMessage, stripCommitLine, commitChanges, hookConfigChanges, HOOK_WARNING, buildResult,
  installDeps, installNote, planInstall, packageConfigChanges, INSTALL_SKIPPED_NOTE, git, tryGit, defaultBranch, logRef } from './lib.ts';
import { cleanupAll } from './merge.ts';

type Worktree = ReturnType<typeof prepareWorktree>;
type RunOutput = { code: number | null; stdout: string; stderr: string; timedOut: boolean; ms: number };

const argv = process.argv.slice(2);
const DRY = argv.includes('--dry-run');
const TASK_ID = argv.includes('--task') ? argv[argv.indexOf('--task') + 1] : undefined;
const CLAUDE = process.env.CLAUDE_BIN || 'claude';
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const say = (m: string) => console.log(`[runner ${new Date().toISOString()}] ${m}`);

function setTask(id: string, fields: Fields) {
  const keys = Object.keys(fields);
  db.prepare(`UPDATE tasks SET ${keys.map(k => `${k} = ?`).join(', ')}, updated = datetime('now') WHERE id = ?`).run(...keys.map(k => fields[k]), id);
}

function notify(title: string, text: string) {
  const q = (s: string) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\s+/g, ' ').slice(0, 200) + '"';
  try { execFileSync('osascript', ['-e', `display notification ${q(text)} with title ${q(title)}`], { stdio: 'ignore' }); } catch {}
}

// ---------- lock ----------
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
function acquireLock() {
  mkdirSync(STATE_DIR, { recursive: true });
  if (existsSync(LOCK)) {
    let info: { pid?: number; task?: string } = {};
    try { info = JSON.parse(readFileSync(LOCK, 'utf8')); } catch {}
    if (info.pid && alive(info.pid)) return false;
    // Orphaned lock: the previous run died. Mark its task as failed so it does not hang in in_arbeit.
    if (info.task) {
      const t = db.prepare('SELECT status FROM tasks WHERE id = ?').get(info.task) as Pick<Task, 'status'> | undefined;
      if (t?.status === 'in_arbeit') setTask(info.task, { status: 'fehler', result: 'Lauf abgebrochen (verwaiste Sperre, Prozess beendet).' });
    }
    unlinkSync(LOCK);
    say(`Verwaiste Sperre entfernt (pid ${info.pid ?? '?'})`);
  }
  try { writeFileSync(LOCK, JSON.stringify({ pid: process.pid, started: new Date().toISOString() }), { flag: 'wx' }); return true; }
  catch { return false; }
}
const updateLock = (task: string) => writeFileSync(LOCK, JSON.stringify({ pid: process.pid, task, started: new Date().toISOString() }));
const releaseLock = () => { try { if (JSON.parse(readFileSync(LOCK, 'utf8')).pid === process.pid) unlinkSync(LOCK); } catch {} };

// ---------- git worktree ----------
function prepareWorktree(task: Task, dry: boolean) {
  const repo = task.location, branch = branchOf(task.id), wt = worktreeOf(task.id);
  if (!repo || !existsSync(repo)) throw new Error(`location "${repo}" existiert nicht`);
  const gitCommonDir = git(repo, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  const base = defaultBranch(repo);
  const reuse = existsSync(wt) && tryGit(wt, 'rev-parse', '--is-inside-work-tree') === 'true';
  const branchExists = !!tryGit(repo, 'rev-parse', '--verify', '--quiet', 'refs/heads/' + branch);
  if (!dry && !reuse) {
    mkdirSync(dirname(wt), { recursive: true });
    tryGit(repo, 'worktree', 'prune');
    if (branchExists) git(repo, 'worktree', 'add', wt, branch);
    else git(repo, 'worktree', 'add', '-b', branch, wt, base);
  }
  return { repo, branch, wt, base, gitCommonDir, reuse, branchExists };
}

// ---------- claude ----------
function runClaude(args: string[], cwd: string, timeoutMin: number) {
  return new Promise<RunOutput>(resolve => {
    const started = Date.now();
    const child = spawn(CLAUDE, args, { cwd, env: runEnv(), detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', timedOut = false;
    child.stdout.on('data', d => { stdout += d; });
    child.stderr.on('data', d => { stderr += d; });
    const kill = (sig: NodeJS.Signals) => { try { process.kill(-child.pid!, sig); } catch {} };
    const timer = setTimeout(() => { timedOut = true; kill('SIGTERM'); setTimeout(() => kill('SIGKILL'), 15e3).unref(); }, timeoutMin * 60e3);
    child.on('error', e => { stderr += '\n' + e.message; });
    child.on('close', code => { clearTimeout(timer); resolve({ code, stdout, stderr, timedOut, ms: Date.now() - started }); });
  });
}

// ---------- main ----------
async function main() {
  if (DRY) return dryRun();
  if (!acquireLock()) { say('Läuft bereits, Ende.'); return; }
  let task = null;
  try {
    // Without AI, every tick: remove worktrees of done/discarded tasks (see merge.ts). Never blocks the task run.
    try { for (const m of cleanupAll(db)) say('Aufräumen: ' + m); } catch (e) { say('Aufräumen fehlgeschlagen: ' + e.message); }
    task = pickTask(db, new Date(), TASK_ID);
    if (!task) { say('Keine Aufgabe fällig.'); return; }
    updateLock(task.id);
    await runTask(task);
  } catch (e) {
    say('Fehler: ' + e.message);
    if (task) { setTask(task.id, { status: 'fehler', result: 'Runner-Fehler: ' + e.message }); addLog(logRef(task), `Runner: ${task.id} Fehler: ${e.message}`.slice(0, 300), null, 'runner'); notify('Claude Code: Fehler', `${task.id} ${task.title}`); }
  } finally {
    releaseLock();
    try { backup(false); } catch {}
  }
}

async function runTask(task: Task) {
  const resume = shouldResume(task);
  const attempt = (task.attempts || 0) + 1;
  setTask(task.id, { status: 'in_arbeit', attempts: attempt, branch: branchOf(task.id), not_before: null });
  addLog(logRef(task), `Runner: Start ${task.id} (${task.mode}${resume ? ', Fortsetzung' : ''}, Lauf ${attempt})`, null, 'runner');
  say(`Starte ${task.id} (${task.mode}, Lauf ${attempt})`);

  const w = prepareWorktree(task, false);
  const settingsPath = writeSettings(task, w);
  // Outside the sandbox, so pnpm/npm can lock their stores; never with scripts. Plan runs change nothing, so no install.
  // Skipped when the branch (or a previous run in a reused worktree) changed package manager config.
  const install = task.mode === 'plan' ? null : installDeps(w.wt, w.base);
  if (install) say(`Abhängigkeiten: ${install.status}${install.command ? ' (' + install.command + ')' : ''}${install.files ? ': ' + install.files.join(', ') : ''}`);
  const project = task.project ? db.prepare('SELECT * FROM projects WHERE id = ?').get(task.project) as Project | undefined : null;
  const args = buildArgs({ task, prompt: buildPrompt(task, project, w.branch, install), settingsPath, resume });
  const out = await runClaude(args, w.wt, TIMEOUT_MIN);
  const json = parseOutput(out.stdout);
  const failed = out.timedOut || out.code !== 0 || !json || json.is_error;
  const limit = failed && !out.timedOut ? detectLimit([json?.result, out.stderr, json ? '' : out.stdout].join('\n')) : null;

  const fields: Fields = { session_id: json?.session_id || task.session_id || null };
  let title: string, note: string;
  if (out.timedOut) {
    Object.assign(fields, { status: 'fehler', result: `Zeitüberschreitung nach ${TIMEOUT_MIN} Min. Worktree: ${w.wt}` });
    title = 'Claude Code: Fehler'; note = 'Zeitüberschreitung';
  } else if (limit) {
    Object.assign(fields, { status: 'wartet_limit', not_before: limit.notBefore,
      result: `Nutzungslimit erreicht ("${limit.match}"), weiter ab ${limit.notBefore}${limit.parsed ? '' : ' (Reset-Zeit nicht erkannt, +30 Min.)'}.` });
    title = 'Claude Code: wartet auf Limit'; note = `weiter ab ${new Date(limit.notBefore).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`;
  } else if (failed) {
    const err = (json?.result || out.stderr || out.stdout || `Exit ${out.code}`).trim().slice(-2000);
    Object.assign(fields, { status: 'fehler', result: `Fehler (Exit ${out.code}${json?.subtype ? ', ' + json.subtype : ''}): ${err}` });
    title = 'Claude Code: Fehler'; note = json?.subtype || `Exit ${out.code}`;
  } else {
    const report = resultText(json);
    let parts = [stripCommitLine(report).slice(0, 6000)];
    let commitFailed = false;
    if (task.mode !== 'plan') {
      // Claude does not commit (no write access to the shared git dir); the runner does it here, outside the sandbox, without hooks.
      ({ parts, failed: commitFailed } = buildResult(report, commitChanges(w.wt, commitMessage(report, task)), w.wt));
      let hooks: string[] = [];
      try { hooks = hookConfigChanges(w.wt, w.base); } catch (e) { hooks = ['(Prüfung fehlgeschlagen: ' + e.message + ')']; }
      if (hooks.length) parts.unshift(`${HOOK_WARNING}: ${hooks.join(', ')}`);
      const stat = tryGit(w.wt, 'diff', '--stat', `${w.base}...HEAD`);
      parts.push(stat ? `git diff --stat ${w.base}...${w.branch}:\n${stat}` : 'Keine Änderungen gegenüber ' + w.base + '.');
    }
    Object.assign(fields, { status: commitFailed ? 'fehler' : 'review', result: parts.join('\n\n') });
    title = commitFailed ? 'Claude Code: Fehler' : 'Claude Code: Review'; note = commitFailed ? 'Commit fehlgeschlagen' : 'fertig';
  }
  const depsNote = installNote(install);
  if (depsNote) fields.result = `${fields.result}\n\n${depsNote}`;
  setTask(task.id, fields);
  addLog(logRef(task), `Runner: ${task.id} -> ${fields.status}`, null, 'runner');

  mkdirSync(LOG_DIR, { recursive: true });
  const logFile = join(LOG_DIR, `${task.id}-${stamp()}.json`);
  writeFileSync(logFile, JSON.stringify({ task: task.id, mode: task.mode, attempt, resume, worktree: w, args: args.map((a, i) => i === 1 && a.length > 400 ? a.slice(0, 400) + '…' : a),
    install, exitCode: out.code, timedOut: out.timedOut, ms: out.ms, status: fields.status, limit, output: json ?? out.stdout.slice(-20000), stderr: out.stderr.slice(-20000) }, null, 2));
  notify(title, `${task.id} ${task.title} - ${note}`);
  say(`${task.id} -> ${fields.status} (Log: ${logFile})`);
}

function writeSettings(task: Task, w: Worktree) {
  const dir = join(RUNNER_HOME, 'settings');
  mkdirSync(dir, { recursive: true });
  mkdirSync(CACHE_DIR, { recursive: true });
  const p = join(dir, `${task.id}.json`);
  writeFileSync(p, JSON.stringify(buildSettings({ mode: task.mode, gitCommonDir: w.gitCommonDir }), null, 2));
  return p;
}

function dryRun() {
  const task = pickTask(db, new Date(), TASK_ID);
  if (!task) { console.log('Keine Aufgabe fällig.'); return; }
  const resume = shouldResume(task);
  const w = prepareWorktree(task, true);
  const project = task.project ? db.prepare('SELECT * FROM projects WHERE id = ?').get(task.project) as Project | undefined : null;
  const settingsPath = join(RUNNER_HOME, 'settings', `${task.id}.json`);
  const args = buildArgs({ task, prompt: buildPrompt(task, project, w.branch), settingsPath, resume });
  console.log(`Aufgabe: ${task.id} | ${task.title} | mode ${task.mode} | status ${task.status} | Lauf ${(task.attempts || 0) + 1}${resume ? ' | Fortsetzung' : ''}`);
  console.log(`Repo: ${w.repo} | Basis: ${w.base} | Branch: ${w.branch}${w.branchExists ? ' (existiert)' : ''}`);
  console.log(`Worktree: ${w.wt}${w.reuse ? ' (wird wiederverwendet)' : ''}`);
  if (task.mode !== 'plan') {
    const p = planInstall(w.reuse ? w.wt : w.repo); // without worktree, the repo shows the same lockfile
    let changed: string[] = [];
    if (p) {
      // Reused worktree: branch plus uncommitted files; new worktree on an existing branch: its commits; new branch: nothing.
      try { changed = w.reuse ? packageConfigChanges(w.wt, w.base) : w.branchExists ? packageConfigChanges(w.repo, w.base, w.branch) : []; }
      catch (e) { changed = ['(Prüfung fehlgeschlagen: ' + e.message + ')']; }
    }
    console.log(`Abhängigkeiten: ${!p ? 'kein Lockfile, keine Installation'
      : changed.length ? `übersprungen (${INSTALL_SKIPPED_NOTE}: ${changed.join(', ')})`
      : [p.cmd, ...p.args].join(' ') + ' (außerhalb der Sandbox)'}`);
  }
  console.log(`\nSettings (${settingsPath}):\n${JSON.stringify(buildSettings({ mode: task.mode, gitCommonDir: w.gitCommonDir }), null, 2)}`);
  console.log(`\nAufruf (cwd ${w.wt}, ohne ANTHROPIC_API_KEY, Timeout ${TIMEOUT_MIN} Min.):\n${[CLAUDE, ...args].map(shellQuote).join(' ')}`);
}

main().catch(e => { console.error(e); releaseLock(); process.exit(1); });
