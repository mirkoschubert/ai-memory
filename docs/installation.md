# Installation

## Requirements
- Node.js **>= 22.18**: built-in `node:sqlite` and type stripping (Node runs the `.ts` files directly, no build).
  The version is pinned in `.node-version`; `server/start.sh` uses it via [fnm](https://github.com/Schniz/fnm) if installed, otherwise the `node` on the PATH.
- For the runner and the weekly routine: macOS (launchd) and the [Claude Code](https://docs.claude.com/en/docs/claude-code) CLI `claude`, logged in with a subscription (no API key is used).
- `git`; `zip`/`unzip` for archiving project folders.

## Layout
| Path | Content |
|---|---|
| `memory.db` | the database (created on first start) |
| `config.json` | your settings, see [configuration](configuration.md) (not versioned) |
| `server/` | MCP server (`server.ts`), data layer (`db.ts`), migrations (`migrate.ts`), config (`config.ts`), folder check (`moves.ts`), example data (`seed.ts`) |
| `runner/` | task runner, see [runner](runner.md) |
| `routine/` | weekly routine, reports in `routine/reports/` |
| `app/` | dashboard source (React); `app/build/index.html` is the published file, see [app](app.md) |
| `backups/` | `memory-YYYY-MM-DD.db` + `.json` per day, kept 30 days; `memory-pre-v2-*.db` before a migration (kept) |
| `export/memory.json` | always the current state (readable, git-friendly) |

## Connect MCP clients
All clients start the same script: `/bin/zsh <repo>/server/start.sh`. Replace `<repo>` with the absolute path of your checkout.

**Claude Code** (all projects):
```sh
claude mcp add ai-memory -s user -- /bin/zsh <repo>/server/start.sh
```
**Claude desktop app** (Chat + Cowork): add to `mcpServers` in `~/Library/Application Support/Claude/claude_desktop_config.json`, then restart the app completely:
```json
"ai-memory": { "command": "/bin/zsh", "args": ["<repo>/server/start.sh"] }
```
**Codex** (`~/.codex/config.toml`):
```toml
[mcp_servers.ai-memory]
command = "/bin/zsh"
args = ["<repo>/server/start.sh"]
```
**Cursor** (`~/.cursor/mcp.json`): same as the desktop app under `mcpServers`.

If `fnm` or `node` is not found (clients start the server without a login shell), add its folder to the PATH line in `server/start.sh`.

## Background jobs (launchd)
```sh
./install.sh                 # runner (every 5 min + build-now trigger) and weekly routine (Sunday 18:23)
./install.sh runner          # only one of them
./install.sh --uninstall     # remove both
```
`install.sh` fills the templates `runner/ai-memory.runner.plist.template` and `routine/ai-memory.weekly.plist.template` with the path of this checkout, writes them to `~/Library/LaunchAgents/` (labels `ai-memory.runner`, `ai-memory.weekly`) and loads them with `launchctl bootstrap`. Run it again after moving the checkout.

Test without launchd: `runner/run.sh --dry-run` (shows the next task and the full `claude` call) and `routine/weekly.sh`.

## Updating
Pull, then restart all MCP clients. Data migrations run automatically on the first start (see [data model](data-model.md#migrations)); a backup is written before.

## Restore
Stop the server (quit the apps), replace `memory.db` with a file from `backups/`.
