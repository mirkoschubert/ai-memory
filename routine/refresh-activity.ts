// Aktualisiert last_activity aller Projekte aus Git (letzter Commit) bzw. Änderungsdatum der Pfade. Ohne KI.
import { db, markDirty, backup } from '../server/db.ts';
import type { Project } from '../server/db.ts';
import { execFileSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const expand = (p: string) => p.trim().replace(/^~(?=\/|$)/, homedir());
let changed = 0;
for (const p of db.prepare("SELECT id, paths, last_activity FROM projects WHERE paths IS NOT NULL AND paths != ''").all() as Pick<Project, 'id' | 'paths' | 'last_activity'>[]) {
  let best = p.last_activity || '';
  for (const raw of p.paths!.split(',')) {
    const path = expand(raw);
    if (!existsSync(path)) continue;
    let d = '';
    if (existsSync(join(path, '.git'))) {
      try { d = execFileSync('git', ['-C', path, 'log', '-1', '--format=%cs'], { encoding: 'utf8' }).trim(); } catch {}
    }
    if (!d) d = statSync(path).mtime.toISOString().slice(0, 10);
    if (d > best) best = d;
  }
  if (best && best !== p.last_activity) {
    db.prepare("UPDATE projects SET last_activity = ?, updated = datetime('now') WHERE id = ?").run(best, p.id);
    changed++;
  }
}
if (changed) { markDirty(); backup(true); }
console.log(`last_activity aktualisiert: ${changed} Projekt(e)`);
