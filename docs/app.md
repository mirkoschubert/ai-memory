# App

`app/index.html` is a single-file dashboard (vanilla JS, no build) that runs as an app inside the Claude desktop app. It talks to the `ai-memory` MCP server through the host (`claude.use('mcp')`) and uses `claude.use('sample')` for the "ask Claude" features. Without a connection it can open `export/memory.json` read-only.

## Views
- **Projects**: due band, projects grouped by area with star priority (5 stars = P1), activity bar and next step; filters (idle > 60 days, no priority) and sorting. A project modal edits summary and next step, changes status, adds tasks and log notes, and asks Claude about the project.
- **Tasks**: active and recently closed tasks. Code tasks show the runner controls (Plan / Build / Build now), the result, the branch with a diff command, and the **Merge** button (blocked with a reason when the runner flagged hook or package manager changes).
- **Ideas**: rated cards (value = gain and fit counted twice, minus effort and cost, scaled to 0-10).
- **Learnings**: grouped by kind; the trash button deletes a learning for good.
- **Relations**: focus graph of the links of one entry.
- **Analysis**: key figures, attention vs. priority, activity heatmap, portfolio, idle time, task throughput, runner stats, idea matrix, learnings.

The input line on top sends a free-text instruction to Claude, which records it through the tools (`save_*`, `log`, `link`; never merge or delete).

## Configuration
The app reads `config` from `export_json`:
- `areas`: grouping, labels and colours. Without config, the areas found in the data are shown.
- `user.name` / `user.about`: used in the prompts and as the label of the `user` assignee.
- `language`: UI language. `de` shows the German UI, every other value English; `auto` follows the browser/system language. Prompts ask Claude to reply in that language.

UI strings are English in the code; German translations are in the `DE` table at the top of the script (`tr()`). Stored content is shown as written.

## Publishing
The app is a Claude artifact: after changing `app/index.html`, publish it again from the desktop app. The tool names it calls are declared in its manifest; changing tool names would require a new declaration.
