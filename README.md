# AI Memory

Zentrales, lokales Gedächtnis für alle Agenten (Claude Chat/Cowork/Code, Codex, Cursor …).
Eine SQLite-Datei, ein kleiner MCP-Server ohne Laufzeit-Abhängigkeiten (TypeScript, ohne Build-Schritt), tägliche Backups.

## Aufbau
- `memory.db` – die Datenbank (Projekte, Ideen, Learnings, Log, Verknüpfungen)
- `server/server.ts` – MCP-Server (stdio), `server/db.ts` – Datenschicht, `server/seed.ts` – Erstbefüllung (nicht erneut nötig)
- `backups/` – pro Tag `memory-JJJJ-MM-TT.db` + `.json`, 30 Tage aufbewahrt (automatisch beim Start, alle 30 Min. bei Änderungen, beim Beenden)
- `export/memory.json` – immer aktueller Gesamtstand (git-fähig, lesbar)
- `routine/` – wöchentliche Pflege (launchd), Berichte in `routine/reports/`
- `runner/` – Task-Runner für Code-Aufgaben (ab v1.3, siehe unten; `runner/merge.ts`: Übernehmen und Aufräumen ab v1.4), Spezifikation in `docs/RUNNER-SPEC.md`
- `test/` – Tests: `fnm exec --using=.node-version node --test`

## Voraussetzung
Node.js **≥ 22.18** (eingebautes `node:sqlite` und Type-Stripping: Node führt die `.ts`-Dateien direkt aus, ohne Build und ohne Flag). Die Version steht in `.node-version` (22.20) und wird von `server/start.sh` über **fnm** gesetzt – auch wenn Claude Code oder die Desktop-App den Server ohne Shell starten.

TypeScript nur mit Syntax, die Node entfernen kann (kein `enum`, `namespace`, keine Parameter-Properties; erzwungen per `erasableSyntaxOnly`), Importe mit `.ts`-Endung. `pnpm install` ist nur für die Typprüfung nötig (`typescript`, `@types/node` als devDependencies): `pnpm check` (= `tsc --noEmit`), `pnpm test` (= `node --test`).

## Einrichten
**Claude Code** (gilt für alle Projekte):
```
claude mcp add ai-memory -s user -- /bin/zsh /Users/mirkoschubert/Projects/ai-memory/server/start.sh
```
**Claude Desktop-App** (Chat + Cowork): in `~/Library/Application Support/Claude/claude_desktop_config.json` unter `mcpServers` ergänzen, dann App komplett neu starten:
```json
"ai-memory": {
  "command": "/bin/zsh",
  "args": ["/Users/mirkoschubert/Projects/ai-memory/server/start.sh"]
}
```
Falls `fnm` nicht gefunden wird: in `server/start.sh` den Ordner aus `which fnm` zum PATH ergänzen.

**Codex** (`~/.codex/config.toml`):
```toml
[mcp_servers.ai-memory]
command = "/bin/zsh"
args = ["/Users/mirkoschubert/Projects/ai-memory/server/start.sh"]
```
**Cursor** (`~/.cursor/mcp.json`): wie bei der Desktop-App unter `mcpServers`.

## Wöchentliche Routine
```
cp ~/Projects/ai-memory/routine/de.mirkoschubert.ai-memory.weekly.plist ~/Library/LaunchAgents/
launchctl load ~/Library/LaunchAgents/de.mirkoschubert.ai-memory.weekly.plist
```
Läuft sonntags 18:23: aktualisiert „zuletzt aktiv“ aus Git (ohne KI), dann pflegt Claude Code (über dein Abo) Ideen/Learnings/Verknüpfungen und schreibt einen Bericht nach `routine/reports/`. Ändert nie Status, Prio oder löscht. Test sofort: `~/Projects/ai-memory/routine/weekly.sh`

## Werkzeuge
overview · get · search · save_project · save_task · list_tasks · save_idea · list_ideas · save_learning · list_learnings · log · link · graph · export_json · backup_now

**Status und Sonderfälle (ab v1.5):**
- Ideen: `neu` · `testen` · `in_umsetzung` · `umgesetzt` · `verworfen`. Als offen zählen `neu`, `testen` und `in_umsetzung` (overview, `list_ideas` ohne Filter, Wochenroutine). Testet, setzt um oder schließt Claude eine Idee ab, setzt es sofort den passenden Status, ordnet das Projekt zu und schreibt einen Log-Eintrag.
- `save_project`: `prio` 1 (höchste) bis 5; `prio: 0` oder `null` entfernt die Prio.
- `save_learning` mit `{ id, delete: true }` (keine weiteren Felder; nur auf Mirkos ausdrücklichen Wunsch per Knopf in der App): löscht das Learning endgültig samt Verknüpfungen (`PRAGMA secure_delete`, danach WAL-Checkpoint), schreibt nur "Learning <id> gelöscht (App)" ins Log (ohne Text) und `export/memory.json` sofort neu. Ältere Stände in `backups/` bleiben unverändert, bis sie rotiert werden. Unbekannte id = Fehler.

## Wiederherstellen
Server stoppen (Apps schließen), `memory.db` durch eine Datei aus `backups/` ersetzen.

## Ordner-Abgleich (ab v1.2)

Der Status im Gedächtnis bestimmt den Zielordner in `~/Projects`:

| Status | eigene Projekte | Kunden (`clients/…`) |
|---|---|---|
| aktiv, geplant | `active/` | `clients/active/` |
| pausiert | `paused/` | bleibt in `clients/active/` |
| live | `live/` | `clients/live/` |
| gewartet | `maintained/` | `clients/maintained/` |
| archiviert | `archive/` | `clients/done/` |

- `plan_moves` zeigt Abweichungen (nur lesen; läuft auch in der Wochenroutine).
- `apply_moves` verschiebt nur freigegebene Projekt-ids: nur `mv` innerhalb `~/Projects`, kein Überschreiben, uncommittete Git-Änderungen nur mit `allow_dirty`.
- `zip: true` legt archivierte Projekte als `.zip` ab (ohne `node_modules`, `.next`, `.svelte-kit`, `.turbo`, `.cache`, `target`), prüft das Archiv mit `unzip -t` und parkt das Original in `~/Projects/_to_delete/` – löschen nur von Hand.
- Jeder Lauf schreibt `moves/<lauf>.json` und `moves/<lauf>-undo.sh`; `undo_moves` macht ihn samt Pfaden rückgängig.
- Nicht angefasst: Ordner außerhalb der Statusordner (`experiments/`, `forks/`, `ai/`, …), Unterordner, Pfade außerhalb `~/Projects`, Projekte mit Tag `nicht-verschieben`.
- Hinweis: Claude Code ordnet Verlauf und Projekt-Memory dem Ordnerpfad zu; nach einem Umzug startet es dort ohne alten Verlauf.

## Runner (ab v1.3)

Code-Aufgaben (`assignee: code`) arbeitet Claude Code im Hintergrund ab. Ergebnis: Branch `claude/<task-id>` im Repo + Kurzbericht im Feld `result`, Status `review`. Kein Push, keine Rückfragen, kein `--dangerously-skip-permissions`.

**Aufgabe anlegen** (MCP oder App, Reiter "Aufgaben"): `save_task` mit `assignee: code`, `location` (absoluter Pfad zum Git-Repo, Pflicht), `mode` und optional `done` (Fertig-Kriterium).

| mode | Wirkung |
|---|---|
| `plan` (Standard) | nur Umsetzungsplan (`--permission-mode plan`), danach `review`. Zum Umsetzen auf `build` stellen, Status `offen`. |
| `build` | Umsetzung beim nächsten 5-Minuten-Takt (`--permission-mode acceptEdits`) |
| `build-now` | wie `build`, aber sofort: `save_task` schreibt `runner/trigger`, launchd startet über `WatchPaths` |

Status: `offen` → `in_arbeit` → `review` (oder `fehler` / `wartet_limit`) → `erledigt` / `verworfen`.

**Ablauf je Start** (`runner/run.sh` → `runner/run.ts`): Sperre `runner/lock` (verwaiste Sperre wird aufgeräumt, die Aufgabe dann `fehler`) · nächste Aufgabe ohne KI per SQL (build-now → build → plan, älteste zuerst; `wartet_limit` nach Ablauf von `not_before`) · Worktree `~/.claude-runner/worktrees/<task-id>` vom Standard-Branch · Abhängigkeiten installieren (siehe unten) · `claude -p ... --settings <generiert> --setting-sources project,local --strict-mcp-config --output-format json` · bei `build` committet Claude nicht selbst: der Bericht endet mit `COMMIT: <englische Nachricht>`, der Runner committet danach außerhalb der Sandbox, immer ohne Hooks (`git -c core.hooksPath=/dev/null commit --no-verify`, ohne COMMIT-Zeile "claude: <task-id> <titel>"), damit außerhalb der Sandbox kein Repo-Code läuft. Ändert der Branch Hook- oder Script-Konfiguration (`.husky/`, `.githooks/`, `lefthook.yml`, `.pre-commit-config.yaml`, `scripts` in `package.json`), steht ein Hinweis am Anfang des Ergebnisses; Status bleibt `review` · Log `runner/logs/<task-id>-<zeit>.json` · macOS-Mitteilung. Eine Aufgabe pro Start.

**Abhängigkeiten:** Vor dem `claude`-Aufruf (nicht bei `plan`) installiert der Runner im Worktree-Root außerhalb der Sandbox, weil Paketmanager dort ihre Store-Sperren nicht anlegen können (pnpm 12 scheitert mit `ERR_PNPM_STORE_DIR_OPEN_OPERATION_LOCK`). Das Lockfile bestimmt den Befehl: `pnpm-lock.yaml` → `pnpm install --frozen-lockfile --ignore-scripts --ignore-pnpmfile`, `package-lock.json` → `npm ci --ignore-scripts`, `yarn.lock` → `yarn install --frozen-lockfile --ignore-scripts` bzw. bei Yarn Berry (`.yarnrc.yml` oder `packageManager: yarn@2+`) `yarn install --immutable --mode=skip-build`. Caches wie in der Sandbox unter `~/.claude-runner/cache`, `CI=1`, Timeout 10 Min. Ohne Lockfile wird nichts installiert (Hinweis im Ergebnis). Ein fehlgeschlagener Install stoppt den Lauf nicht: die gekürzte Ausgabe steht im Ergebnis, Claude erfährt es im Prompt. Claude wird angewiesen, keine Pakete hinzuzufügen, sondern sie im Bericht vorzuschlagen. Build-Skripte laufen nie, native Module sind daher evtl. ungebaut. Bei Monorepos reicht der Install im Root. Hat der Branch Paketmanager-Konfiguration geändert (gegen die Merge-Base mit dem Standard-Branch, inkl. uncommitteter, ungetrackter und ignorierter Dateien im Worktree, in jedem Ordner), wird nicht installiert, Status `skipped`: `pnpm-lock.yaml`, `package-lock.json`, `npm-shrinkwrap.json`, `yarn.lock`, `.npmrc`, `.yarnrc`, `.yarnrc.yml`, `.yarn/plugins/`, `.yarn/releases/`, `.pnpmfile.cjs`, `.pnpmfile.mjs`, `pnpm-workspace.yaml` sowie in `package.json` die Felder `dependencies`, `devDependencies`, `optionalDependencies`, `peerDependencies`, `packageManager`, `workspaces`, `overrides`, `resolutions`, `pnpm` (andere Felder lösen nichts aus). Ergebnis und Prompt enthalten dann "Paketmanager-Konfiguration im Branch geändert, Installation übersprungen - bitte prüfen: <Dateien>". Schlägt die Prüfung fehl, wird ebenfalls übersprungen. Ein frischer Worktree ohne solche Änderungen installiert wie bisher; `--dry-run` zeigt die Entscheidung.

**Limit:** Erkennt der Runner bei einem fehlgeschlagenen Lauf ein Nutzungslimit (`usage limit`, `limit reached`, `resets at/in`), setzt er `wartet_limit` und `not_before` (Reset-Zeit aus der Meldung, sonst +30 Min.) und setzt später mit `--resume <session_id>` fort. Die tatsächliche Meldung steht im Log. Läufe zählen auch aufs Wochenlimit.

**Rechte** (`runner/settings.json`, nur für den Runner; pro Aufgabe ergänzt um das `.git` des Repos und bei `plan` um ein Verbot von Edit/Write):
- Sandbox an (`failIfUnavailable`), Bash in der Sandbox ohne Rückfrage (`autoAllowBashIfSandboxed`), kein Ausweichen ohne Sandbox (`allowUnsandboxedCommands: false`).
- Schreiben: nur Worktree, temporäre Dateien, `~/.claude-runner/cache` (npm/pnpm/pip/cargo-Caches werden per Umgebungsvariable dorthin gelenkt). Das `.git` des Repos ist nur lesbar (für `git status`/`diff` im Worktree); `hooks/` und `config` sind zusätzlich gesperrt (Sandbox-`denyWrite` + `Edit`-Verbot).
- Netzwerk nur Paket-Registries (`sandbox.network.allowedDomains`); `WebFetch`/`WebSearch` verboten.
- `deny`: `git push`, `git remote add`, `git remote set-url`, `sudo`, `.env*`, `~/.ssh`, `~/.aws`, `~/Library`, `~/Projects` (der Worktree liegt bewusst außerhalb).

**Einrichten** (einmalig, von Hand):
```
fnm exec --using=.node-version node --test                   # Tests
~/Projects/ai-memory/runner/run.sh --dry-run                 # zeigt nächste Aufgabe + fertigen Aufruf
cp ~/Projects/ai-memory/runner/de.mirkoschubert.ai-memory.runner.plist ~/Library/LaunchAgents/
launchctl load ~/Library/LaunchAgents/de.mirkoschubert.ai-memory.runner.plist
```
Optionen per Umgebung: `RUNNER_MODEL` (Standard `claude-opus-5-5`), `RUNNER_TIMEOUT_MIN` (90), `CLAUDE_RUNNER_HOME` (`~/.claude-runner`), `RUNNER_SETTING_SOURCES` (`project,local`). Einzelne Aufgabe: `run.sh --task <id>` (mit `--dry-run` kombinierbar).

**Review:** `git -C <repo> diff main..claude/<task-id>`, dann übernehmen oder verwerfen. Einen Review-Branch erst ausführen (Tests, Install, Hooks, Scripts), nachdem der Diff durchgesehen ist: sein Code lief bisher nur in der Sandbox.

**Übernehmen (ab v1.4):** Knopf "Übernehmen" in der App (mit Bestätigungsdialog: Branch und Commit-Nachricht) oder `save_task` mit `{ id, merge: true }` (keine weiteren Felder; nur bei Code-Aufgaben im Status `review`, nur auf Mirkos Freigabe). Der MCP-Server (außerhalb der Sandbox, `runner/merge.ts`) macht im Haupt-Repo (`location`):
- Abbruch mit Meldung, wenn `runner/lock` auf diese Aufgabe zeigt, das Repo nicht auf dem Basis-Branch steht, der Index nicht leer ist (`git diff --cached --quiet`) oder das Ergebnis den Hook-/Script-Hinweis bzw. "Installation übersprungen" enthält (dann von Hand mergen; die App sperrt den Knopf mit Begründung).
- `git merge --squash claude/<task-id>`, dann `git commit` mit der Nachricht des letzten Commits im Branch (sonst "claude: <task-id> <titel>"). Hooks laufen normal (Timeout 5 Min.). Committet wird nur der Index: unstaged Änderungen an anderen Dateien (z. B. `export/memory.json`) bleiben liegen.
- Konflikt oder Hook-Fehler: `git reset --merge`, Status bleibt `review`, Fehler im Log und als Tool-Fehler (die App zeigt ihn im Dialog).
- Erfolg: Status `erledigt`, Ergebnis endet mit "Übernommen als <hash>", Log-Eintrag, sofort Aufräumen (unten). Hinweise in der Antwort: "pnpm install nötig" (Lockfile, `package.json` oder andere Paketmanager-Konfiguration geändert), "MCP-Server neu starten" (wenn das Repo ai-memory selbst ist).

**Aufräumen** (jeder Runner-Takt, ohne KI, vor der Aufgabensuche; und direkt nach einem Merge) für Code-Aufgaben mit Status `erledigt` oder `verworfen`:
- Worktree `~/.claude-runner/worktrees/<task-id>` wird entfernt, wenn er sauber ist (`git worktree remove` ohne `--force`; ignorierte Dateien wie `node_modules` zählen nicht). Mit uncommitteten oder ungetrackten Änderungen wird nichts gelöscht, es gibt einmal einen Log-Eintrag.
- `erledigt`: Branch wird nur gelöscht, wenn er über `merge: true` übernommen wurde; von Hand erledigte Aufgaben behalten ihren Branch.
- `verworfen`: Branch wird nicht gelöscht, sondern in `claude/verworfen/<task-id>` umbenannt (existiert der Name schon, mit Suffix `-<kurzhash>`).
- Danach `git worktree prune` im Repo.
