# Configuration

Personal settings live in `config.json` next to `memory.db` (the repo root, or `$AI_MEMORY_HOME`). It is in `.gitignore`; start from `config.example.json`:

```json
{
  "user": { "name": "Alex", "about": "Freelance web developer, a few side projects, little spare time." },
  "language": "en",
  "areas": [
    { "id": "work", "label": "Work", "color": "#4fd1a5" },
    { "id": "personal", "label": "Personal", "color": "#7aa2ff" }
  ],
  "paths": { "projects": "~/Projects" }
}
```

| Key | Used for |
|---|---|
| `user.name` | tool descriptions and server instructions ("only on Alex's approval"), prompts of the runner, the weekly routine and the app |
| `user.about` | context for the app's "ask Claude" prompt and the server instructions |
| `language` | language of prompts and reports (`"en"`, `"de"`, any BCP 47 code) or `"auto"` (follow the task text / the system language). The app shows its UI in German for `de`, otherwise in English. Stored content stays in the language it was written in. |
| `areas` | allowed values for `area` of projects and ideas, with label and colour for the app. A plain string is also accepted as an area id. |
| `paths.projects` | the folder the folder check (`plan_moves`, `apply_moves`) works in |

The server reads the file on start; restart the MCP clients after a change. `export_json` returns the config together with the data, so the app reads areas, name and language from there.

**Without `config.json`** (or with invalid JSON) the server starts with defaults (areas `work`, `side`, `personal`, language `auto`) and writes a hint to stderr. Areas already used in the data stay valid in that case, so an existing database keeps working until you add the file.

## Environment variables
| Variable | Default | Meaning |
|---|---|---|
| `AI_MEMORY_HOME` | repo root | folder with `memory.db`, `config.json`, `backups/`, `export/` |
| `AI_MEMORY_KEEP_BACKUPS` | `30` | days of daily backups to keep |
| `AI_MEMORY_USER_HOME` | home dir | what `~` means for project paths (tests) |
| `RUNNER_MODEL`, `RUNNER_TIMEOUT_MIN`, `CLAUDE_RUNNER_HOME`, `RUNNER_SETTING_SOURCES` | see [runner](runner.md) | |
