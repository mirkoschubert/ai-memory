# App

The dashboard runs as an app (Claude artifact) inside the Claude desktop app. It talks to the `ai-memory` MCP server through the host (`claude.use('mcp')`) and uses `claude.use('sample')` for the "ask Claude" features. Without a connection it can open `export/memory.json` read-only.

## Views
- **Projects**: due band, projects grouped by area with star priority (5 stars = P1, clicking the active star clears it), activity bar and next step; filters (idle > 60 days, no priority) and sorting. A project modal edits summary and next step, changes status, adds tasks and log notes, and asks Claude about the project.
- **Tasks**: active and recently closed tasks. Code tasks show the runner controls (Plan / Build / Build now), the result, the branch with a diff command, and the **Merge** button (blocked with a reason when the runner flagged hook or package manager changes; merging asks for confirmation).
- **Ideas**: rated cards (value = gain and fit counted twice, minus effort and cost, scaled to 0-10).
- **Learnings**: grouped by kind; the trash button deletes a learning for good after a confirmation.
- **Relations**: focus graph of the links of one entry.
- **Analysis**: key figures, attention vs. priority, activity heatmap, portfolio, idle time, task throughput, runner stats, idea matrix, learnings.

The input line on top sends a free-text instruction to Claude, which records it through the tools (`save_*`, `log`, `link`). `merge` and `delete` are stripped from anything Claude passes; merging and deleting only happen through the buttons.

The data reloads silently every 30 s (paused while typing, while a dialog is open or while Claude is working). Light and dark follow the system setting.

## Configuration
The app reads `config` from `export_json`:
- `areas`: grouping, labels and colours. Without config, the areas found in the data are shown.
- `user.name` / `user.about`: used in the prompts and as the label of the `user` assignee.
- `language`: UI language. `de` shows the German UI, every other value English; `auto` follows the browser/system language. Prompts ask Claude to reply in that language.

## Source
`app/` is a Vite + React + TypeScript project with Tailwind CSS and shadcn/ui (Base UI), lucide icons and Recharts for charts.

| Path | Content |
|---|---|
| `src/lib/` | data types, i18n (`tr()` with the German table), dates, domain rules, host bridge, store (loading, saving, reload) |
| `src/views/` | the six tab views |
| `src/dialogs/` | project, task and idea modals, merge and delete confirmations |
| `src/components/ui/` | shadcn components, added with `pnpm dlx shadcn@latest add <name>` |
| `src/dev/` | dev-only mock of `window.claude` with invented data (`fixture.json`) |

UI strings are English in the code; German translations are in the table in `src/lib/i18n.ts`. Stored content is shown as written.

## Development
```sh
pnpm install              # from the repo root (workspace)
pnpm --dir app dev        # browser with the mock host
pnpm --dir app typecheck
pnpm --dir app lint
pnpm --dir app build      # writes app/build/index.html
```
The mock serves `src/dev/fixture.json` with its dates moved to today and keeps changes in memory. URL switches: `?lang=de|en|auto`, `?nohost` (no host, tests the file fallback), `?nosample` (no Claude). The mock is only loaded when `import.meta.env.DEV` and is not part of the build.

## Publishing
`pnpm --dir app build` writes one self-contained file, `app/build/index.html` (scripts, styles and the Inter font inlined; no network requests). The build file is versioned, so it can be published without a Node toolchain: publish it again as the artifact from the desktop app. The tool names it calls are declared in its manifest; changing tool names would require a new declaration.
