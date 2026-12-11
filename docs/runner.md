# Task runner

Code tasks (`assignee: "code"`) are worked on by Claude Code in the background. Result: branch `claude/<task-id>` in the repo plus a short report in `result`, status `review`. No push, no questions during the run, no `--dangerously-skip-permissions`. Background and design decisions: [runner spec](runner-spec.md).

## Creating a task
`save_task` (or the app) with `assignee: "code"`, `location` (absolute path to a git repo, required), `mode` and optionally `done` (definition of done).

| mode | Effect |
|---|---|
| `plan` (default) | implementation plan only (`--permission-mode plan`), then `review`. To implement, switch to `build` and status `open`. |
| `build` | implemented on the next 5-minute tick (`--permission-mode acceptEdits`) |
| `build-now` | like `build`, but immediately: `save_task` touches `runner/trigger`, launchd starts the runner via `WatchPaths` |

Status flow: `open` → `in_progress` → `review` (or `error` / `waiting_limit`) → `done` / `discarded`.

## One run
`runner/run.sh` → `runner/run.ts`, one task per start:
1. Lock `runner/lock` (an orphaned lock is removed, its task set to `error`).
2. Cleanup of done/discarded tasks (below), then the next task by SQL without AI: build-now → build → plan, oldest first; `waiting_limit` tasks once `not_before` has passed.
3. Worktree `~/.claude-runner/worktrees/<task-id>` from the default branch.
4. Dependencies (not for `plan`), see below.
5. `claude -p <prompt> --settings <generated> --setting-sources project,local --strict-mcp-config --output-format json`. The prompt is English and asks for the report in the language from `config.json` (`auto`: the language of the task text).
6. `build`: Claude does not commit. Its report ends with `COMMIT: <message>`; the runner commits outside the sandbox without any hooks (`git -c core.hooksPath=/dev/null commit --no-verify`), so no repo code runs unsandboxed. Changes to hook or script configuration (`.husky/`, `.githooks/`, `lefthook.yml`, `.pre-commit-config.yaml`, `scripts` in `package.json`) put a warning at the top of the result.
7. Log `runner/logs/<task-id>-<time>.json`, macOS notification.

**Dependencies**: installed in the worktree root outside the sandbox (package managers cannot lock their stores inside it), chosen by lockfile: `pnpm install --frozen-lockfile --ignore-scripts --ignore-pnpmfile`, `npm ci --ignore-scripts`, `yarn install --frozen-lockfile --ignore-scripts` or, for Yarn Berry, `yarn install --immutable --mode=skip-build`. Caches under `~/.claude-runner/cache`, `CI=1`, 10 min timeout. Build scripts never run. A failed install does not stop the run (the output goes into the result and the prompt). If the branch changed package manager configuration (lockfiles, `.npmrc`, `.yarnrc*`, `.yarn/plugins|releases`, `.pnpmfile.*`, `pnpm-workspace.yaml`, or the dependency fields of `package.json`), nothing is installed and the result says "Package manager configuration changed on the branch, install skipped - please review".

**Usage limit**: when a failed run reports a usage limit, the task goes to `waiting_limit` with `not_before` (reset time from the message, else +30 min) and later continues with `--resume <session_id>`.

## Permissions
`runner/settings.json`, extended per task with the repo's git dir (read only) and, for `plan`, a deny of Edit/Write:
- Sandbox on (`failIfUnavailable`), Bash inside the sandbox without prompts, no unsandboxed fallback.
- Writes only in the worktree, temp files and `~/.claude-runner/cache`. The repo's `.git/hooks` and `.git/config` are locked.
- Network only to package registries; `WebFetch`/`WebSearch` denied.
- Denied: `git push`, `git remote add/set-url`, `sudo`, `.env*`, `~/.ssh`, `~/.aws`, `~/Library`, `~/Projects` (the worktree lives outside on purpose). Adjust the paths to your setup.

## Review
`git -C <repo> diff main..claude/<task-id>`. Only run a review branch (tests, install, hooks) after reading the diff: its code has only run in the sandbox so far.

## Merge
App button **Merge** or `save_task` with `{ id, merge: true }` (only for code tasks in `review`, only on your approval). The MCP server (`runner/merge.ts`) in the main repo:
- refuses when `runner/lock` points at the task, the repo is not on its base branch, the index is not empty, or the result contains the hook warning or the skipped-install note (merge by hand then);
- `git merge --squash claude/<task-id>`, then `git commit` with the last commit message of the branch. Hooks run normally (5 min timeout). Only the index is committed; unstaged changes elsewhere stay;
- on conflict or hook failure: `git reset --merge`, status stays `review`, the error is logged and returned;
- on success: status `done`, the result ends with "Merged as <hash>", immediate cleanup. Hints: "pnpm install required" (package config changed), "restart the MCP server" (the repo is ai-memory itself).

## Cleanup
Every tick (and right after a merge) for code tasks in `done` or `discarded`:
- the worktree is removed when it is clean (`git worktree remove` without `--force`); with uncommitted changes nothing is removed and one log entry is written;
- `done`: the branch is deleted only if it was merged via `merge: true`;
- `discarded`: the branch is renamed to `claude/discarded/<task-id>` (suffix `-<hash>` if taken);
- then `git worktree prune`.

## Setup and options
```sh
pnpm test                 # tests
runner/run.sh --dry-run   # next task and the full call, changes nothing
./install.sh runner       # launchd job, see installation
```
Environment: `RUNNER_MODEL` (default `claude-opus-5-5`), `RUNNER_TIMEOUT_MIN` (90), `CLAUDE_RUNNER_HOME` (`~/.claude-runner`), `RUNNER_SETTING_SOURCES` (`project,local`). Single task: `run.sh --task <id>` (combinable with `--dry-run`).
