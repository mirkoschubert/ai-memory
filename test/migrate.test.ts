// Migration v1 -> v2 on a fixture database, and config.json handling. Everything runs in temp folders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const TMP = mkdtempSync(join(tmpdir(), 'ai-memory-migrate-'));
const FIXTURE = readFileSync(join(REPO, 'test/fixtures/memory-v1.sql'), 'utf8');

/** Fresh folder with the v1 fixture as memory.db. */
function v1Home(name: string) {
  const home = join(TMP, name); mkdirSync(home);
  const db = new DatabaseSync(join(home, 'memory.db')); db.exec(FIXTURE); db.close();
  return home;
}
/** Opens the database the way every process does (import db.ts), in a child process. */
const start = (home: string) => execFileSync(process.execPath, ['--no-warnings', '--input-type=module', '-e', `import '${join(REPO, 'server/db.ts')}';`],
  { env: { ...process.env, AI_MEMORY_HOME: home }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const open = (file: string) => new DatabaseSync(file, { readOnly: true });
const col = (db: DatabaseSync, sql: string) => db.prepare(sql).all().map(r => Object.values(r)[0]);
const dump = (file: string) => { const db = open(file); const d = ['projects', 'ideas', 'learnings', 'tasks', 'links', 'log', 'meta'].map(t => db.prepare(`SELECT * FROM ${t} ORDER BY 1, 2`).all()); db.close(); return JSON.stringify(d); };
const preBackups = (home: string) => readdirSync(join(home, 'backups')).filter(f => /^memory-pre-v2-.*\.db$/.test(f));

test('migration v1 -> v2: backup first, all values mapped, content untouched', () => {
  const home = v1Home('migr');
  const before = open(join(home, 'memory.db'));
  const counts = ['projects', 'ideas', 'learnings', 'tasks', 'links', 'log'].map(t => before.prepare(`SELECT count(*) c FROM ${t}`).get()!.c);
  before.close();
  start(home);

  // Backup holds the old state.
  const bk = preBackups(home);
  assert.equal(bk.length, 1);
  const old = open(join(home, 'backups', bk[0]));
  assert.deepEqual(col(old, "SELECT status FROM tasks WHERE id = 'task-1'"), ['offen']);
  assert.deepEqual(col(old, "SELECT v FROM meta WHERE k = 'schema_version'"), []);
  old.close();

  const db = open(join(home, 'memory.db'));
  assert.deepEqual(col(db, "SELECT v FROM meta WHERE k = 'schema_version'"), ['2']);
  assert.deepEqual(['projects', 'ideas', 'learnings', 'tasks', 'links', 'log'].map(t => db.prepare(`SELECT count(*) c FROM ${t}`).get()!.c), counts);
  assert.deepEqual(col(db, 'SELECT status FROM projects ORDER BY id'), ['active', 'archived', 'planned', 'maintained', 'live', 'paused']);
  assert.deepEqual(col(db, 'SELECT status FROM ideas ORDER BY id'), ['new', 'testing', 'in_progress', 'implemented', 'discarded']);
  assert.deepEqual(col(db, 'SELECT kind FROM learnings ORDER BY id'), ['workflow', 'diy', 'structure', 'prompting', 'tech']);
  assert.deepEqual(col(db, 'SELECT status FROM learnings ORDER BY id'), ['open', 'applied', 'discarded', 'open', 'open']);
  assert.deepEqual(col(db, 'SELECT status FROM tasks ORDER BY id'), ['open', 'in_progress', 'review', 'waiting_limit', 'error', 'done', 'discarded']);
  assert.deepEqual(col(db, 'SELECT assignee FROM tasks ORDER BY id'), ['user', 'code', 'code', 'code', 'code', 'code', 'cowork']);
  assert.deepEqual(col(db, 'SELECT kind FROM links ORDER BY a, b, kind').sort(),
    ['blocks', 'eigene_art', 'inspires', 'part_of', 'related', 'replaced_by', 'replaces', 'supports', 'used_by', 'uses'], 'unknown kinds stay');
  assert.deepEqual(col(db, "SELECT tags FROM projects WHERE id IN ('p-aktiv', 'p-gewartet', 'p-geplant') ORDER BY id"), ['no-move, web', 'web', 'no-move']);
  assert.deepEqual(col(db, "SELECT area FROM projects WHERE id = 'p-aktiv'"), ['kunden'], 'areas are not migrated');
  // Runner notes that steer merge and cleanup.
  const result = (id: string) => String(col(db, `SELECT result FROM tasks WHERE id = '${id}'`)[0]);
  assert.match(result('task-3'), /^Warning: hook\/script configuration changed - review before running: \.husky\/pre-commit\n\nBericht$/);
  assert.match(result('task-5'), /\n\nPackage manager configuration changed on the branch, install skipped - please review: package\.json$/);
  assert.match(result('task-6'), /\n\nMerged as abc1234$/);
  // Content stays in the language it was written in.
  assert.deepEqual(col(db, "SELECT text FROM learnings WHERE id = 'learn-1'"), ['Text bleibt deutsch']);
  assert.deepEqual(col(db, 'SELECT text FROM log'), ['Erledigt: Log-Texte bleiben, wie sie sind']);
  db.close();
});

test('migration is idempotent: a second start changes nothing and makes no new backup', () => {
  const home = v1Home('idem');
  start(home);
  const first = dump(join(home, 'memory.db'));
  start(home);
  assert.equal(dump(join(home, 'memory.db')), first);
  assert.equal(preBackups(home).length, 1);
});

test('migration aborts without changes when the backup fails', { skip: process.getuid?.() === 0 }, () => {
  const home = v1Home('nobackup');
  const before = dump(join(home, 'memory.db'));
  mkdirSync(join(home, 'backups')); chmodSync(join(home, 'backups'), 0o500);
  try { assert.throws(() => start(home)); }
  finally { chmodSync(join(home, 'backups'), 0o700); }
  assert.equal(dump(join(home, 'memory.db')), before);
  start(home); // works once the backup works
  assert.equal(preBackups(home).length, 1);
});

test('new database: current schema version right away, no backup, English defaults', () => {
  const home = join(TMP, 'fresh'); mkdirSync(home);
  start(home);
  const db = open(join(home, 'memory.db'));
  assert.deepEqual(col(db, "SELECT v FROM meta WHERE k = 'schema_version'"), ['2']);
  assert.equal(preBackups(home).length, 0);
  assert.match(String(col(db, "SELECT sql FROM sqlite_schema WHERE name = 'tasks'")[0]), /DEFAULT 'open'/);
  db.close();
});

// ---------- config.json ----------
function mcp(home: string, calls: [string, Record<string, unknown>][], method = 'tools/call') {
  return new Promise<{ out: any[]; err: string }>((resolve, reject) => {
    const p = spawn(process.execPath, ['--no-warnings', join(REPO, 'server/server.ts')], { env: { ...process.env, AI_MEMORY_HOME: home } });
    let out = '', err = '';
    p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; });
    p.on('error', reject);
    p.on('close', () => {
      const res = Object.fromEntries(out.trim().split('\n').filter(Boolean).map(l => JSON.parse(l)).map(m => [m.id, m.result]));
      resolve({ out: calls.map((_, i) => res[i + 1]), err });
    });
    calls.forEach(([name, args], i) => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: i + 1, method, params: method === 'tools/call' ? { name, arguments: args } : args }) + '\n'));
    p.stdin.end();
  });
}
const text = (r: any) => r?.content?.[0]?.text + (r?.isError ? ' [ERR]' : '');

test('config.json: areas validated against config, export_json carries config, instructions use name and language', async () => {
  const home = join(TMP, 'cfg'); mkdirSync(home);
  writeFileSync(join(home, 'config.json'), JSON.stringify({ user: { name: 'Robin', about: 'Writes code.' }, language: 'de',
    areas: [{ id: 'work', label: 'Work', color: '#123456' }, 'hobby'] }));
  const { out, err } = await mcp(home, [
    ['save_project', { id: 'p1', name: 'P1', area: 'work' }],
    ['save_project', { id: 'p2', name: 'P2', area: 'hobby' }],
    ['save_project', { id: 'p3', name: 'P3', area: 'unknown' }],
    ['export_json', {}],
  ]);
  assert.equal(err, '', 'no warning with a valid config');
  assert.equal(text(out[0]), 'Created: p1');
  assert.equal(text(out[1]), 'Created: p2');
  assert.match(text(out[2]), /area must be one of \[work, hobby\].*\[ERR\]/);
  const exp = JSON.parse(out[3].content[0].text);
  assert.deepEqual(exp.config.areas.map((a: any) => [a.id, a.label]), [['work', 'Work'], ['hobby', 'hobby']]);
  assert.equal(exp.config.user.name, 'Robin'); assert.equal(exp.config.language, 'de');
  assert.equal(exp.projects.find((p: any) => p.id === 'p1').status, 'active', 'English default status');
  const init = await mcp(home, [['', {}]], 'initialize');
  assert.match(init.out[0].instructions, /^Central memory of Robin .*About Robin: Writes code\..*write new entries in German/);
  const list = await mcp(home, [['', {}]], 'tools/list');
  assert.match(list.out[0].tools.find((t: any) => t.name === 'save_idea').description, /relevance to Robin's goals/);
});

test('config.json missing or broken: defaults plus warning, areas already in the data stay valid', async () => {
  const home = v1Home('nocfg');
  const { out, err } = await mcp(home, [['save_project', { id: 'p-aktiv', area: 'kunden' }], ['save_project', { id: 'p-x', name: 'X', area: 'work' }], ['export_json', {}]]);
  assert.match(err, /No config\.json .*config\.example\.json/);
  assert.match(err, /data migrated v1 -> v2/);
  assert.equal(text(out[0]), 'Updated: p-aktiv');
  assert.equal(text(out[1]), 'Created: p-x');
  const areas = JSON.parse(out[2].content[0].text).config.areas.map((a: any) => a.id);
  assert.ok(['work', 'kunden', 'eigenes'].every(a => areas.includes(a)), areas.join());
  writeFileSync(join(home, 'config.json'), '{ broken');
  assert.match((await mcp(home, [])).err, /config\.json is not valid JSON/);
});

test('config.example.json is valid and complete', () => {
  const ex = JSON.parse(readFileSync(join(REPO, 'config.example.json'), 'utf8'));
  assert.ok(ex.user.name && ex.language && ex.areas.length && ex.paths.projects);
  for (const a of ex.areas) assert.ok(a.id && a.label && /^#[0-9a-f]{6}$/i.test(a.color), JSON.stringify(a));
});

test('weekly prompt: user name and reply language from config', async () => {
  const { renderPrompt } = await import('../routine/prompt.ts');
  const tpl = readFileSync(join(REPO, 'routine/weekly-prompt.md'), 'utf8');
  const home = join(TMP, 'cfg');
  const p = renderPrompt(tpl, home);
  assert.match(p, /^Weekly memory maintenance for Robin .*Reply in German\./);
  assert.doesNotMatch(p, /\{\{/);
  assert.match(renderPrompt(tpl, join(TMP, 'no-such-home')), /Reply in the language most entries are written in\./);
});
