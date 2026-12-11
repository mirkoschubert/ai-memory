# AI Memory

A central, local memory for all your AI agents (Claude Chat/Cowork/Code, Codex, Cursor, ...).
One SQLite file, a small MCP server without runtime dependencies (TypeScript, no build step) and daily backups.

## Features
- **Projects, tasks, ideas, learnings, log and links** in one SQLite database, readable by every MCP client.
- **MCP server** (stdio) with tools such as `overview`, `search`, `save_project`, `save_task`, `save_idea`, `log` and `link`.
- **Task runner**: code tasks are worked on by Claude Code in the background, in a sandboxed git worktree; you review and merge.
- **Weekly routine**: refreshes "last activity" from git and lets Claude tidy up ideas, learnings and links, with a report.
- **Dashboard app** (`app/`, built to `app/build/index.html`): projects, tasks, ideas, learnings, a relation graph and analysis charts; English or German UI.
- **Folder check**: suggests moving project folders that do not match their status (never moves without approval).
- **Backups**: daily SQLite copy + JSON, 30 days, plus `export/memory.json` as the always current state.

## Quick start
Requirements: macOS or Linux, Node.js >= 22.18 (built-in `node:sqlite`, runs `.ts` directly). The runner and the routine use launchd (macOS) and the `claude` CLI.

```sh
git clone <this repo> ~/ai-memory && cd ~/ai-memory
cp config.example.json config.json        # your areas, name and language
node server/seed.ts                       # optional: example data
claude mcp add ai-memory -s user -- /bin/zsh ~/ai-memory/server/start.sh
./install.sh                              # optional: runner + weekly routine (launchd)
```
Then ask Claude to "call overview" in any session.

## Documentation
- [Installation](docs/installation.md): MCP clients, launchd jobs, updating, restoring backups
- [Configuration](docs/configuration.md): `config.json` (areas, user, language, paths)
- [MCP tools](docs/mcp-tools.md): all tools and their parameters
- [Data model](docs/data-model.md): tables, status values, migrations
- [Task runner](docs/runner.md): code tasks, sandbox, merge and cleanup ([original spec](docs/runner-spec.md))
- [App](docs/app.md): the dashboard

## Development
`pnpm install` (only for type checking), then `pnpm test` (`node --test`) and `pnpm check` (`tsc --noEmit`).
TypeScript is limited to erasable syntax (no `enum`, no `namespace`), imports use the `.ts` extension.

## License
[MIT](LICENSE)
