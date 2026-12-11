# Data model

SQLite (`memory.db`, WAL mode, `secure_delete` on). Ids are text: projects use a slug of the name, ideas `idea-<n>`, learnings `learn-<n>`, tasks `task-<n>`.

| Table | Columns |
|---|---|
| `projects` | id, name, area, status, prio (1 highest - 5, or empty), summary, next_step, last_activity, paths (comma separated), tags (comma separated), created, updated |
| `ideas` | id, title, pitch, area, project, status, gain, effort, cost, fit (1-5 each), verdict, created, updated |
| `learnings` | id, kind, text, source, status, created, updated |
| `tasks` | id, title, project, due (YYYY-MM-DD), status, note, assignee, location, mode, done, result, branch, session_id, not_before, attempts, created, updated |
| `log` | n, ref (any id), date, text, source |
| `links` | a, b, kind, note (primary key a, b, kind) |
| `meta` | k, v (`schema_version`) |

## Values
| Field | Values |
|---|---|
| `projects.status` | `active`, `planned`, `paused`, `maintained`, `live`, `archived` |
| `projects.area`, `ideas.area` | ids from `config.json` → [configuration](configuration.md) |
| `ideas.status` | `new`, `testing`, `in_progress` (these count as open), `implemented`, `discarded` |
| `learnings.kind` | `workflow`, `diy`, `structure`, `prompting`, `tech` |
| `learnings.status` | `open`, `applied`, `discarded` |
| `tasks.status` | `open`, `in_progress`, `review`, `waiting_limit`, `error`, `done`, `discarded` |
| `tasks.assignee` | `user` (you, default), `cowork`, `code` (the [runner](runner.md)) |
| `tasks.mode` | `plan`, `build`, `build-now` (only for `code`) |
| `links.kind` | free text; suggested: `part_of`, `uses`, `used_by`, `supports`, `blocks`, `replaces`, `replaced_by`, `inspires`, `related` (default) |
| `projects.tags` | free text; `no-move` excludes the project from the folder check |

## Migrations
`server/migrate.ts` runs on every start (every process that opens the database). The version is stored in `meta.schema_version`; a database without version but with data counts as version 1, a new empty database is marked current right away.

**v1 → v2** (ai-memory 2.0): German values become English. Before anything changes, a full copy is written to `backups/memory-pre-v2-<time>.db` (kept, not rotated); if that fails, nothing is changed. All updates run in one transaction, and the version check is repeated inside it, so parallel starts migrate exactly once and a second run changes nothing.

| Field | v1 → v2 |
|---|---|
| tasks.status | offen→open, in_arbeit→in_progress, review→review, wartet_limit→waiting_limit, fehler→error, erledigt→done, verworfen→discarded |
| tasks.assignee | the former personal default → user; cowork, code unchanged |
| ideas.status | neu→new, testen→testing, in_umsetzung→in_progress, umgesetzt→implemented, verworfen→discarded |
| projects.status | aktiv→active, geplant→planned, pausiert→paused, gewartet→maintained, live→live, archiviert→archived |
| learnings.kind | arbeitsweise→workflow, selbermachen→diy, struktur→structure, prompting→prompting, technik→tech |
| learnings.status | offen→open, umgesetzt→applied, verworfen→discarded |
| links.kind | gehoert_zu→part_of, unterstuetzt→supports, ersetzt_durch→replaced_by, genutzt_von→used_by, ersetzt→replaces, nutzt→uses, verwandt→related, blockiert→blocks, inspiriert→inspires; unknown kinds stay |
| projects.tags | nicht-verschieben→no-move |
| tasks.result | runner notes that steer merge and cleanup (hook warning, skipped install, "merged as <hash>") are rewritten to their English text |

Not migrated: areas (now defined in `config.json`), ids (old `idee-<n>` ids stay valid), free text (names, notes, log entries stay in the language they were written in), existing git branches (`claude/verworfen/*` stays; new discarded branches go to `claude/discarded/*`).
Column defaults in the schema of a v1 database are not rewritten (SQLite cannot change them in place); the server always sets status and assignee explicitly when it creates a row.
