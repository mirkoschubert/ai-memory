# Spezifikation: Task-Runner (Übergabe Cowork → Claude Code)

Stand: 2026-12-10 · freigegeben von Mirko · Umsetzung in Claude Code (dieses Repo)

## Ziel
Aufgaben in ai-memory haben einen Ausführenden. Code-Aufgaben arbeitet Claude Code im Hintergrund ab
(launchd + `claude -p`), Mirko prüft nur das Ergebnis (Branch + Bericht). Keine Rückfragen im Lauf,
trotzdem kein `--dangerously-skip-permissions`.

## 0. Vorab
- Dieses Repo ist **kein Git-Repo**. Zuerst `git init` mit `.gitignore` für `memory.db*`, `backups/`, `routine/reports/`, `runner/logs/`, `.DS_Store`.
  (`export/memory.json` darf versioniert werden.) Remote richtet Mirko selbst ein (privat, GitHub).
- Version auf 1.3.0. README ergänzen (Abschnitt „Runner“).

## 1. Schema (server/db.ts) – Migration, bestehende Zeilen bleiben gültig
Neue Spalten in `tasks` (per `ALTER TABLE … ADD COLUMN`, nur wenn nicht vorhanden):

| Spalte | Werte | Standard |
|---|---|---|
| `assignee` | `mirko` · `cowork` · `code` | `mirko` |
| `location` | absoluter Pfad (Repo bei `code`, Ordner bei `cowork`) | – |
| `mode` | `plan` · `build` · `build-now` (nur bei `assignee = code`) | `plan` |
| `done` | Fertig-Kriterium, z. B. „npm test grün“ | – |
| `result` | Kurzbericht des Laufs | – |
| `branch` | `claude/<task-id>` | – |
| `session_id` | Claude-Code-Session für `--resume` | – |
| `not_before` | ISO-Zeit, vorher nicht starten (Limit-Wartezeit) | – |
| `attempts` | Zahl der Läufe | 0 |

`T_STATUS` erweitern: `offen`, `in_arbeit`, `review`, `wartet_limit`, `fehler`, `erledigt`, `verworfen`.

Bedeutung der Modi:
- `plan`: Runner erstellt **nur einen Umsetzungsplan** (`--permission-mode plan`, keine Änderungen). Ergebnis → `result`, Status `review`. Mirko stellt danach auf `build` (Status zurück auf `offen`).
- `build`: Runner setzt um, wenn er die Aufgabe beim 5-Minuten-Takt findet.
- `build-now`: wie `build`, startet aber sofort (WatchPaths, siehe 3).

## 2. MCP-Werkzeuge (server/server.ts)
- `save_task`: neue Felder annehmen. Prüfungen: `location` muss bei `code` existieren und ein Git-Repo sein; `mode` nur bei `code`.
  Bei `mode = build-now` die Signaldatei `runner/trigger` anfassen (touch, Inhalt = Zeitstempel).
- `list_tasks`: Filter `assignee`, Ausgabe zeigt `assignee`, `mode`, `status`.
- `overview`: zusätzliche Zeile „CODE-QUEUE: n offen · n in Arbeit · n Review · n wartet_limit“.
- `get` auf eine Task-id zeigt alle Felder inkl. `result`.

## 3. Runner (runner/run.sh oder run.ts) + launchd
Eine plist `de.mirkoschubert.ai-memory.runner.plist` mit **beidem**:
- `StartInterval` 300 (alle 5 Minuten, rund um die Uhr)
- `WatchPaths` auf `…/ai-memory/runner/trigger` (für `build-now`)

Ablauf je Start:
1. **Sperre** `runner/lock` (PID). Läuft schon einer → sofort beenden. Verwaiste Sperre (PID tot) aufräumen.
2. **Ohne KI** per `node:sqlite` (oder `sqlite3`) die nächste Aufgabe holen:
   `assignee='code' AND status='offen' AND (not_before IS NULL OR not_before <= now)`,
   Reihenfolge: `build-now` → `build` → `plan`, dann ältestes zuerst. Nichts da → Ende (kein Token-Verbrauch).
   Zusätzlich Aufgaben mit `status='wartet_limit'` und abgelaufenem `not_before` wieder aufnehmen (siehe 5).
3. Status `in_arbeit`, `attempts+1`, Log-Eintrag am Projekt.
4. **Worktree** außerhalb von `~/Projects`: `~/.claude-runner/worktrees/<task-id>` auf neuem Branch `claude/<task-id>` vom aktuellen Standard-Branch (`plan`: kein Worktree nötig, read-only im Repo reicht – trotzdem Worktree verwenden, ist einfacher und sicher).
5. **Aufruf** (PATH wie in `routine/weekly.sh`, `unset ANTHROPIC_API_KEY` → Abo):
   ```
   claude -p "<Prompt aus Titel, note, done, Projektkontext>" \
     --model claude-opus-5-5 \
     --settings runner/settings.json \
     --permission-mode <plan|acceptEdits> \
     --output-format json
   ```
   Fortsetzung nach Limit: `claude -p "Mach dort weiter, wo du aufgehört hast." --resume <session_id> …`
   Harter Timeout (z. B. 90 Min., konfigurierbar), danach Status `fehler`.
   Ob `--strict-mcp-config` o. Ä. sinnvoll ist, um den Lauf ohne MCP-Server (weniger Kontext) zu starten: prüfen.
6. **Ergebnis**: `session_id` speichern. Bei `build` am Ende committen lassen (im Prompt verlangen) bzw. Runner committet Reste mit
   „claude: <task-id> <titel>“. **Kein Push.** `result` = Zusammenfassung aus der JSON-Ausgabe (+ `git diff --stat`), Status `review`.
   Log nach `runner/logs/<task-id>-<zeit>.json`.
7. **macOS-Mitteilung** per `osascript -e 'display notification …'` (Titel: „Claude Code: Review“ / „Fehler“ / „wartet auf Limit“).
8. Sperre lösen. Danach nicht die nächste Aufgabe im selben Lauf starten – der nächste Takt holt sie.

### Limit-Fortsetzung („Ausreizen“)
- Erkennen: Ausgabe/Fehler enthält Hinweis auf erreichtes Nutzungslimit (Muster beim ersten Auftreten **im Log festhalten**, da das genaue Format nicht garantiert ist; Regex z. B. `/usage limit|limit reached|resets? (at|in)/i`).
- Reset-Zeit aus der Meldung lesen, wenn vorhanden; sonst `not_before = jetzt + 30 Min.` und so weiter, bis der Lauf wieder angenommen wird.
- Status `wartet_limit`, `session_id` behalten → nächster passender Takt setzt mit `--resume` fort.
- Hinweis für Mirko: Läufe zählen auch auf das **Wochenlimit**.

## 4. Rechte – runner/settings.json (nur für den Runner, normale Sitzungen unberührt)
Ziel: keine Rückfragen nötig, aber eng begrenzt. **Schlüsselnamen gegen die aktuelle Claude-Code-Doku prüfen** (Settings, Sandboxing).
- Sandbox an, Auto-allow-Modus (Bash in der Sandbox ohne Rückfrage), `allowUnsandboxedCommands: false`.
- Schreiben nur im Worktree.
- Netzwerk nur Paket-Registries: `registry.npmjs.org`, `registry.yarnpkg.com`, `pypi.org`, `files.pythonhosted.org`, `crates.io`, `index.crates.io`, `static.crates.io`.
- `deny`: `Bash(git push:*)`, `Bash(git remote:*)`, `Bash(sudo:*)`, Lesen/Schreiben von `**/.env*`, `~/.ssh/**`, `~/.aws/**`, `~/Library/**`, alles unter `~/Projects` außerhalb des eigenen Worktrees.
- Bei `plan`: zusätzlich keine Edit/Write-Tools.

## 5. App (app/index.html)
- Neue Ansicht „Aufgaben“: Liste mit Ausführendem, Projekt, Modus, Status, Ergebnis (aufklappbar).
- Anlegen/Bearbeiten mit Feldern `assignee`, `location`, `mode`, `done`.
- Knöpfe je Code-Aufgabe: **Plan** · **Build** · **Build now** (setzt `mode`, Status `offen`) sowie **Erledigt** / **Verwerfen** nach dem Review.
- Hinweis bei `review`: Branch-Name und `git diff main..<branch>` zum Kopieren.
- Ab v1.4: Knopf **Übernehmen** bei `review` (Squash-Merge über `save_task` mit `merge: true`, Bestätigungsdialog, gesperrt bei Hook-/Install-Hinweis). Der Runner räumt Worktrees erledigter und verworfener Aufgaben selbst auf (Details im README, Abschnitt "Übernehmen" und "Aufräumen").
- Die App ist ein Claude-Artifact: Nach der Änderung veröffentlicht Cowork sie neu (nicht Claude Code).

## 6. Tests (vor dem Einschalten)
- Migration auf einer Kopie von `memory.db` testen (Backup vorher mit `backup_now`).
- Runner mit `--dry-run`: zeigt, welche Aufgabe er nehmen würde und den fertigen `claude`-Aufruf, ohne ihn auszuführen.
- Erster echter Lauf: harmlose `plan`-Aufgabe in einem Test-Repo (z. B. `~/Projects/experiments/runner-test`, das Mirko anlegt).

## Nicht Teil dieser Aufgabe
Cowork-Aufgaben automatisch ausführen; Push/PRs; mehrere Läufe parallel.

## Was Mirko danach selbst tut
plist laden (`launchctl load …`), `runner/settings.json` einmal durchsehen, Reviews mergen oder verwerfen.
