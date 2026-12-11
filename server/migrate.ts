// AI Memory - data migrations, run by db.ts on every start. Idempotent: the version lives in meta.schema_version.
// v1 -> v2: German enum values and runner notes become English (the schema itself is unchanged).
import type { DatabaseSync } from 'node:sqlite';

export const SCHEMA_VERSION = 2;

/** Old (v1) value -> new (v2) value, per table and column. Values not listed stay as they are. */
export const V2_VALUES: Record<string, Record<string, Record<string, string>>> = {
  projects: {
    status: { aktiv: 'active', geplant: 'planned', pausiert: 'paused', gewartet: 'maintained', live: 'live', archiviert: 'archived' },
  },
  ideas: {
    status: { neu: 'new', testen: 'testing', in_umsetzung: 'in_progress', umgesetzt: 'implemented', verworfen: 'discarded' },
  },
  learnings: {
    kind: { arbeitsweise: 'workflow', selbermachen: 'diy', struktur: 'structure', prompting: 'prompting', technik: 'tech' },
    status: { offen: 'open', umgesetzt: 'applied', verworfen: 'discarded' },
  },
  tasks: {
    status: { offen: 'open', in_arbeit: 'in_progress', review: 'review', wartet_limit: 'waiting_limit', fehler: 'error', erledigt: 'done', verworfen: 'discarded' },
  },
  links: {
    kind: { gehoert_zu: 'part_of', unterstuetzt: 'supports', ersetzt_durch: 'replaced_by', genutzt_von: 'used_by', ersetzt: 'replaces',
      nutzt: 'uses', verwandt: 'related', blockiert: 'blocks', inspiriert: 'inspires' },
  },
};

/** Tags in projects.tags (comma separated). */
export const V2_TAGS: Record<string, string> = { 'nicht-verschieben': 'no-move' };

/**
 * Runner notes inside tasks.result that steer behaviour (merge lock, branch deletion after merge).
 * Replaced as plain text; the old texts are specific enough not to appear in normal reports.
 */
export const V2_RESULT_TEXT: [string, string][] = [
  ['Achtung: Hook-/Script-Konfiguration geändert - vor dem Ausführen prüfen', 'Warning: hook/script configuration changed - review before running'],
  ['Paketmanager-Konfiguration im Branch geändert, Installation übersprungen - bitte prüfen', 'Package manager configuration changed on the branch, install skipped - please review'],
  ['Übernommen als ', 'Merged as '],
];

const getVersion = (db: DatabaseSync) => Number((db.prepare("SELECT v FROM meta WHERE k = 'schema_version'").get() as { v?: string } | undefined)?.v ?? 0);
const setVersion = (db: DatabaseSync, v: number) => db.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('schema_version', ?)").run(String(v));
const hasData = (db: DatabaseSync) => ['projects', 'ideas', 'learnings', 'tasks', 'links', 'log']
  .some(t => db.prepare(`SELECT 1 FROM ${t} LIMIT 1`).get());

function toV2(db: DatabaseSync) {
  let changes = 0;
  for (const [table, cols] of Object.entries(V2_VALUES))
    for (const [col, map] of Object.entries(cols))
      for (const [from, to] of Object.entries(map)) {
        if (from === to) continue;
        // OR REPLACE: links has (a, b, kind) as primary key; an existing new-style row wins.
        changes += Number(db.prepare(`UPDATE OR REPLACE ${table} SET ${col} = ? WHERE ${col} = ?`).run(to, from).changes);
      }
  // v1 used the owner's first name as the default assignee; v2 calls that person "user".
  changes += Number(db.prepare("UPDATE tasks SET assignee = 'user' WHERE assignee IS NOT NULL AND assignee NOT IN ('user', 'cowork', 'code')").run().changes);
  for (const p of db.prepare("SELECT id, tags FROM projects WHERE tags IS NOT NULL AND tags != ''").all() as { id: string; tags: string }[]) {
    const tags = p.tags.split(',').map(t => t.trim()).filter(Boolean);
    if (!tags.some(t => t in V2_TAGS)) continue;
    db.prepare('UPDATE projects SET tags = ? WHERE id = ?').run(tags.map(t => V2_TAGS[t] ?? t).join(', '), p.id);
    changes++;
  }
  for (const [from, to] of V2_RESULT_TEXT)
    changes += Number(db.prepare('UPDATE tasks SET result = replace(result, ?, ?) WHERE instr(result, ?) > 0').run(from, to, from).changes);
  return changes;
}

export type MigrateResult = { from: number; to: number; backup: string | null; changes: number };

/**
 * Brings the database to SCHEMA_VERSION. A database without version but with data counts as v1;
 * an empty one is marked current right away. Before changing data, backup() must succeed (it throws otherwise,
 * then nothing is changed). The version check is repeated inside the write transaction, so parallel starts
 * (several MCP clients, the runner) migrate exactly once.
 */
export function migrate(db: DatabaseSync, backup: (tag: string) => string): MigrateResult {
  const from = getVersion(db);
  if (from >= SCHEMA_VERSION) return { from, to: from, backup: null, changes: 0 };
  if (from === 0 && !hasData(db)) {
    setVersion(db, SCHEMA_VERSION);
    return { from, to: SCHEMA_VERSION, backup: null, changes: 0 };
  }
  const file = backup(`pre-v${SCHEMA_VERSION}`);
  db.exec('BEGIN IMMEDIATE');
  try {
    const now = getVersion(db);
    if (now >= SCHEMA_VERSION) { db.exec('ROLLBACK'); return { from: now, to: now, backup: file, changes: 0 }; }
    const changes = toV2(db);
    setVersion(db, SCHEMA_VERSION);
    db.exec('COMMIT');
    return { from: Math.max(from, 1), to: SCHEMA_VERSION, backup: file, changes };
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}
