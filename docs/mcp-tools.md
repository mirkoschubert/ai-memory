# MCP tools

The server (`server/server.ts`) speaks MCP over stdio. All tools return short text; errors come back as tool errors (`isError`). Values are listed in the [data model](data-model.md).

| Tool | Read only | Purpose |
|---|---|---|
| `overview` | yes | Due tasks (≤ 7 days), code queue, one line per project, open ideas and learnings. Filters: `area`, `status`, `include_archived`. Call it at the start of a session. |
| `get` | yes | All fields of one entry by `id`, plus recent log (`log_limit`), links, and for projects its ideas and open tasks. |
| `search` | yes | Full-text search (`query`, `limit`) over projects, ideas, learnings, tasks and log. |
| `save_project` | | Create or update (only given fields change). `name` is enough for a new project; `prio` 0 or `null` clears the priority; `last_activity: "today"`; `note` is also written to the log. |
| `save_idea` | | Create, update or rate an idea (`gain`, `effort`, `cost`, `fit` 1-5, `verdict`). Without `id` a new `idea-<n>` is created. |
| `list_ideas` | yes | Backlog with ratings (G/E/C/F). Default: open ideas; `status: "all"` for all. |
| `save_learning` | | Record or update a learning. `{ id, delete: true }` (no other fields) deletes it for good including its links; the log only gets "Learning <id> deleted (app)". Meant for the delete button in the app. |
| `list_learnings` | yes | Default: open ones; filter `kind`, `status` (`"all"`). |
| `save_task` | | Create or update a task. For `assignee: "code"`: `location` (absolute git repo path, required), `mode`, `done`. `build-now` triggers the runner at once. `{ id, merge: true }` merges a reviewed runner result, see [runner](runner.md#merge). |
| `list_tasks` | yes | Sorted by due date; default open; filter `project`, `status` (`"all"`), `assignee`. |
| `log` | | One-line event or decision for any id; for projects also updates `last_activity`. |
| `link` | | Link two ids (`kind`, default `related`, optional `note`); `remove: true` removes it. |
| `graph` | yes | All links as a list. |
| `plan_moves` | yes | Folder check: project folders whose location does not match the status. |
| `apply_moves` | | Moves approved project `ids` (only `mv` inside the projects folder, never overwrite or delete; `zip: true` for archived projects; `allow_dirty`). Writes `moves/<run>.json` and an undo script. |
| `undo_moves` | | Reverts a run (`run`), or lists the latest runs. |
| `export_json` | yes | Whole data set plus the config (`config.areas`, `config.user`, `config.language`); used by the app. |
| `backup_now` | | Immediate backup (SQLite copy + JSON). |

## Folder check
The status decides the target folder inside `paths.projects` (default `~/Projects`):

| Status | own projects | clients (`clients/...`) |
|---|---|---|
| active, planned | `active/` | `clients/active/` |
| paused | `paused/` | stays in `clients/active/` |
| live | `live/` | `clients/live/` |
| maintained | `maintained/` | `clients/maintained/` |
| archived | `archive/` | `clients/done/` |

Untouched: folders outside these status folders (e.g. `experiments/`), subfolders, paths outside the projects folder, projects tagged `no-move`. `zip: true` stores archived projects as `.zip` (without `node_modules`, `.next`, `.svelte-kit`, `.turbo`, `.cache`, `target`), checks it with `unzip -t` and parks the original in `_to_delete/`; deleting is up to you. Note: Claude Code ties its history to the folder path, so a moved project starts without the old history.
