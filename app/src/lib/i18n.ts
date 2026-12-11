// UI strings are English in the code; German comes from this table (taken over from the legacy app).
// The active language is set once per render by the store (see setLang), so plain helpers can call tr().

export type Lang = "en" | "de"

const DE: Record<string, string> = {
  'Overview of your projects':'Lagebild deiner Projekte', 'Add':'Eintragen', 'Instruction for Claude':'Anweisung an Claude',
  'Tell Claude what to remember - e.g. "New idea: ..." or "Check the staging site on Friday"':'Sag Claude, was ins Gedächtnis soll - z. B. "Neue Idee: ..." oder "Freitag Staging-Seite prüfen"',
  'Projects':'Projekte', 'Tasks':'Aufgaben', 'Ideas':'Ideen', 'Learnings':'Learnings', 'Relations':'Zusammenhänge', 'Analysis':'Analyse',
  'Connecting …':'Verbinde …', 'Search …':'Suchen …', 'Search projects':'Projekte suchen', 'Idle > 60 days':'Ruht > 60 Tage', 'No priority':'Ohne Prio',
  'Sort order':'Sortierung', 'By priority':'Nach Prio', 'Idle longest':'Am längsten ruhend', 'Recently active':'Zuletzt aktiv', 'Name':'Name',
  'Pick a project on the left or click a neighbour in the picture - it moves to the centre. ● project · ○ idea':'Projekt links wählen oder im Bild auf einen Nachbarn klicken - er rückt in die Mitte. ● Projekt · ○ Idee',
  'Entries with relations':'Einträge mit Zusammenhängen', 'Relations of the selected entry':'Zusammenhänge des gewählten Eintrags',
  // values
  'active':'aktiv', 'planned':'geplant', 'live':'live', 'maintained':'gewartet', 'paused':'pausiert', 'archived':'archiviert',
  'new':'neu', 'testing':'testen', 'in progress':'in Umsetzung', 'implemented':'umgesetzt', 'discarded':'verworfen',
  'Workflow':'Arbeitsweise', 'Do it yourself':'Selbst machen', 'Structure':'Struktur', 'Prompting':'Prompting', 'Tech':'Technik',
  'part of':'gehört zu', 'supports':'unterstützt', 'replaced by':'ersetzt durch', 'used by':'genutzt von', 'replaces':'ersetzt', 'uses':'nutzt',
  'related':'verwandt', 'blocks':'blockiert', 'inspires':'inspiriert',
  'open':'offen', 'working':'in Arbeit', 'review':'Review', 'waiting for limit':'wartet auf Limit', 'error':'Fehler', 'done':'erledigt',
  'You':'Ich', 'Cowork':'Cowork', 'Claude Code':'Claude Code',
  // dates
  'today':'heute', 'tomorrow':'morgen', '{n} d overdue':'{n} T überfällig', 'unknown':'unbekannt', '{n} d ago':'vor {n} T',
  // status line and notices
  'Updated {time}':'Stand {time}', 'Loading …':'Lade …', 'update failed':'Aktualisierung fehlgeschlagen', 'Cancelled':'Abgebrochen',
  'This function is not enabled for the app yet. That has to happen once from a local Claude Code session - or access was denied; then "Reconnect" asks again.':'Diese Funktion ist für die App noch nicht freigeschaltet. Das muss einmal aus einer lokalen Claude-Code-Sitzung erfolgen - oder der Zugriff wurde abgelehnt; dann fragt "Erneut verbinden" noch einmal.',
  'Not enabled':'Nicht freigeschaltet', 'Error':'Fehler', 'Error from ai-memory: ':'Fehler bei ai-memory: ', 'Reconnect':'Erneut verbinden',
  'Read only (file)':'Nur lesen (Datei)', 'Not connected':'Nicht verbunden',
  'ai-memory cannot be reached from here.':'ai-memory ist von hier nicht erreichbar.',
  'This view runs in the Claude desktop app on your computer (server <code>ai-memory</code>, see the README of the ai-memory repo).':'Diese Ansicht läuft in der Claude-Desktop-App auf deinem Rechner (Server <code>ai-memory</code>, siehe README im ai-memory-Repo).',
  'To view without a connection:':'Zum Ansehen ohne Verbindung:', 'open export/memory.json':'export/memory.json öffnen', 'File not readable':'Datei unlesbar',
  'Read only - not connected':'Nur lesen - nicht verbunden', 'Saving …':'Speichere …', 'Saved':'Gespeichert',
  'This function needs the new server version: restart the desktop app completely once.':'Diese Funktion braucht die neue Server-Version: Desktop-App einmal komplett neu starten.',
  'Restart needed':'Neustart nötig', 'ai-memory reports: ':'ai-memory meldet: ',
  'If this concerns a new function: update the ai-memory server and restart the desktop app.':'Wenn das eine neue Funktion betrifft: ai-memory-Server aktualisieren und Desktop-App neu starten.',
  // stars and key figures
  'Priority: {p}':'Priorität: {p}', 'none':'keine', '{k} star = P{p}':'{k} Stern = P{p}', '{k} stars = P{p}':'{k} Sterne = P{p}',
  ' (active, click removes the priority)':' (aktiv, Klick entfernt die Prio)', 'Prio -> {p} (app)':'Prio -> {p} (App)', 'Priority removed (app)':'Prio entfernt (App)',
  'no priority':'ohne Prio', 'total':'gesamt', 'idle > 60 d':'ruhen > 60 T', 'due, {n} overdue':'fällig, {n} überfällig', 'due ≤ 7 d':'fällig ≤ 7 T', 'open ideas':'offene Ideen',
  'Done':'Erledigt', 'Nothing due in the next 7 days.':'Nichts fällig in den nächsten 7 Tagen.',
  '{n} active/planned':'{n} aktiv/geplant', ', {n} more':', {n} weitere', '{n} live, maintained, paused or archived':'{n} live, gewartet, pausiert oder archiviert',
  'No projects for this filter.':'Keine Projekte für diesen Filter.',
  // modals
  'Close':'Schließen', 'Log':'Log', 'nothing yet':'noch nichts', 'Note or decision …':'Notiz oder Entscheidung …', 'Log entry':'Log-Eintrag', 'Add note':'Notieren', 'Notes':'Notiz', 'Noted':'Notiert',
  ' -> here':' -> hier', 'no project':'ohne Projekt', 'last activity {d}':'zuletzt {d}', 'activity unknown':'Aktivität unbekannt',
  'Activate':'Aktivieren', 'Pause':'Pausieren', 'Archive':'Archivieren',
  'Status only changes the entry in the memory. Folders stay where they are - move suggestions come with the weekly routine.':'Status ändert nur den Eintrag im Gedächtnis. Ordner bleiben, wo sie sind - Verschiebe-Vorschläge kommen über die Wochenroutine.',
  'Description':'Beschreibung', 'Next step':'Nächster Schritt', 'Save':'Speichern', 'no open ones':'keine offenen', 'New task …':'Neue Aufgabe …', 'New task':'Neue Aufgabe',
  'Due on':'Fällig am', 'Create':'Anlegen', 'Stored':'Gespeichert', 'Paths':'Pfade', 'Tags':'Tags', 'created':'angelegt', 'changed':'geändert',
  'Ask Claude about this project':'Claude zu diesem Projekt fragen', 'e.g. What would be a sensible next step?':'z. B. Was wäre ein sinnvoller nächster Schritt?',
  'Ask':'Fragen', 'Copy context':'Kontext kopieren', 'Status -> {s} (app)':'Status -> {s} (App)', 'Task created':'Aufgabe angelegt',
  'Context from my AI Memory for the project {name}:':'Kontext aus meinem AI Memory zum Projekt {name}:', 'Context copied':'Kontext kopiert', 'Copying not allowed':'Kopieren nicht erlaubt',
  'Thinking …':'Denke nach …', 'Claude access is not allowed for this page.':'Claude-Zugriff für diese Seite nicht erlaubt.',
  'Too many requests right now or limit reached - try again later.':'Gerade zu viele Anfragen oder Limit erreicht - später erneut.', 'No answer ({code}).':'Keine Antwort ({code}).',
  'Project':'Projekt', 'Task':'Aufgabe', 'Idea':'Idee', 'Learning':'Learning', 'Link':'Verknüpfung', 'Search':'Suche', 'Looked up':'Nachgeschlagen',
  'For this, the app has to run in the Claude desktop app, connected to ai-memory.':'Dafür muss die App in der Claude-Desktop-App mit ai-memory verbunden sein.',
  // tasks
  'Merge the result?':'Ergebnis übernehmen?', 'Branch':'Branch', 'Repo':'Repo', 'Commit':'Commit',
  'Squash merge into the base branch, hooks run. Afterwards the task is done, worktree and branch are removed. The main repo has to be on the base branch with an empty index.':'Squash-Merge in den Basis-Branch, Hooks laufen dabei. Danach ist die Aufgabe erledigt, Worktree und Branch werden entfernt. Das Haupt-Repo muss auf dem Basis-Branch stehen und der Index leer sein.',
  'Merge':'Übernehmen', 'Cancel':'Abbrechen', 'Merging …':'Übernehme …', 'Merged':'Übernommen', 'Merge failed':'Übernehmen fehlgeschlagen',
  'Branch changes hook/script configuration':'Branch ändert Hook-/Script-Konfiguration', 'Install was skipped (package manager configuration changed)':'Installation wurde übersprungen (Paketmanager-Konfiguration geändert)',
  '{n} run':'{n} Lauf', '{n} runs':'{n} Läufe', 'Runner':'Runner', ' - please merge by hand':' - bitte von Hand mergen', 'Merge blocked: {why} - please merge by hand.':'Übernehmen gesperrt: {why} - bitte von Hand mergen.',
  'Copy':'Kopieren', 'continues at {t}':'weiter ab {t}', 'Result':'Ergebnis', 'Settings':'Einstellungen', 'Details':'Angaben', 'Title':'Titel', 'Due':'Fällig', 'Assignee':'Ausführender',
  'Location (absolute path, git repo for Claude Code)':'Ort (absoluter Pfad, Git-Repo bei Claude Code)', 'Mode':'Modus', 'Plan (implementation plan only)':'Plan (nur Umsetzungsplan)',
  'Build (next tick)':'Build (nächster Takt)', 'Build now (immediately)':'Build now (sofort)', 'Done when':'Fertig, wenn', 'e.g. pnpm test passes':'z. B. pnpm test grün', 'Discard':'Verwerfen', 'Reopen':'Wieder offen',
  'Title missing':'Titel fehlt', 'Copied':'Kopiert', 'no due date':'ohne Termin', 'Active ({n})':'Aktiv ({n})', 'No open tasks.':'Keine offenen Aufgaben.', 'Recently done or discarded':'Zuletzt erledigt oder verworfen',
  // ideas
  'not rated':'unbewertet', 'Gain {g} · effort {e} · cost {c} · fit {f}':'Nutzen {g} · Aufwand {e} · Kosten {c} · Zielbezug {f}', 'Value {v}':'Wert {v}',
  'Open ({n})':'Offen ({n})', 'New idea':'Neue Idee', 'No open ideas.':'Keine offenen Ideen.', 'Implemented or discarded ({n})':'Umgesetzt oder verworfen ({n})',
  'Pitch':'Pitch', 'Status':'Status', 'Area':'Bereich', 'Rating (1-5)':'Bewertung (1-5)', 'Gain':'Nutzen', 'Effort':'Aufwand', 'Cost':'Kosten', 'Fit':'Zielbezug',
  'Value = gain and fit counted twice, minus effort and cost, scaled to 0-10.':'Wert = Nutzen und Zielbezug doppelt, minus Aufwand und Kosten, auf 0-10 umgerechnet.',
  'Verdict':'Urteil', 'Open tasks in the project':'Offene Aufgaben im Projekt', 'Idea saved':'Idee gespeichert', 'Idea created':'Idee angelegt',
  // learnings
  '{n} learnings - Claude uses them when they fit the project. Delete entries that are no longer relevant or sensitive for good via the trash can.':'{n} Learnings - Claude nutzt sie, wenn sie zum Projekt passen. Nicht mehr relevante oder heikle Einträge über den Papierkorb endgültig löschen.',
  'Delete learning':'Learning löschen', 'Delete':'Löschen', 'Delete learning?':'Learning löschen?',
  'Removed from the memory for good. Older backups (backups/, up to 30 days) still contain it.':'Wird endgültig aus dem Gedächtnis entfernt. Ältere Backups (backups/, bis zu 30 Tage) enthalten es noch.',
  'Learning deleted':'Learning gelöscht', 'Not deleted':'Nicht gelöscht', 'The server does not support deleting yet. Update the ai-memory server and restart the desktop app.':'Der Server kennt das Löschen noch nicht. ai-memory-Server aktualisieren und Desktop-App neu starten.',
  // relations
  'No relations yet.':'Noch keine Zusammenhänge.', 'Move {name} to the centre':'{name} in die Mitte holen',
  // analysis
  'active or planned':'aktiv oder geplant', 'with priority':'mit Prio', 'log entries in 30 d':'Log-Einträge in 30 T', 'tasks done in 30 d':'Aufgaben erledigt in 30 T',
  'ideas implemented rather than discarded':'Ideen umgesetzt statt verworfen', 'runner runs total':'Runner-Läufe gesamt',
  'P{p} without movement':'P{p} ohne Bewegung', ', {n} d quiet':', {n} T ruhig', 'busy, no priority':'viel los, keine Prio', 'active today':'heute aktiv', 'active {n} d ago':'vor {n} T aktiv',
  '{d}: {n} entries':'{d}: {n} Einträge', 'up to 7 days':'≤ 7 Tage', '8-30 days':'8-30 Tage', '31-60 days':'31-60 Tage', '61-180 days':'61-180 Tage', 'over 180 days':'über 180 Tage',
  'Attention vs. priority':'Aufmerksamkeit gegen Priorität',
  'Log entries of the last 30 days per active project (without folder moves), sorted by priority. Red: high priority, but no movement.':'Log-Einträge der letzten 30 Tage je aktivem Projekt (ohne Ordner-Umzüge), sortiert nach Prio. Rot: hohe Prio, aber keine Bewegung.',
  'No data yet.':'Noch keine Daten.', 'Activity':'Aktivität', 'Log entries per day, last {n} weeks':'Log-Einträge pro Tag, letzte {n} Wochen', ' - the memory has kept a log since {d}':' - das Gedächtnis führt Log seit {d}',
  'Activity calendar':'Aktivitäts-Kalender', 'less':'weniger', 'more (max. {n})':'mehr (max. {n})', 'Portfolio':'Portfolio', 'Projects per area by status.':'Projekte je Bereich nach Status.',
  'How long have active projects been idle?':'Wie lange ruhen aktive Projekte?', 'Days since last activity, only active or planned.':'Tage seit letzter Aktivität, nur aktiv oder geplant.',
  'Task throughput':'Aufgaben-Durchsatz', 'Per week':'Pro Woche', 'Open: {o}, overdue: {v}, avg. time to done: {d} d.':'Offen: {o}, überfällig: {v}, Ø Dauer bis erledigt: {d} T.',
  'Code runner':'Code-Runner', '{c} code tasks, {r} runs (avg. {a} per task), {m} merged via button.':'{c} Code-Aufgaben, {r} Läufe (Ø {a} je Aufgabe), {m} per Knopf übernommen.', 'None yet.':'Noch keine.',
  'Ideas: gain vs. effort':'Ideen: Nutzen gegen Aufwand', 'Dot size = cost, colour = status. Top left pays off most.':'Punktgröße = Kosten, Farbe = Status. Oben links lohnt sich am meisten.',
  ' {n} open ideas are not rated yet.':' {n} offene Ideen sind noch nicht bewertet.', 'Idea matrix':'Ideen-Matrix', 'Learnings by kind':'Learnings je Art', '{n} in total.':'{n} insgesamt.',
  'Learnings per month':'Learnings je Monat', 'Newly recorded.':'Neu festgehalten.', 'Effort ->':'Aufwand ->', 'Gain ->':'Nutzen ->',
  '{t} - gain {g}, effort {e}, cost {c}, {s}':'{t} - Nutzen {g}, Aufwand {e}, Kosten {c}, {s}',
  // added in the React app
  'Open file': 'Datei öffnen', 'Light': 'Hell', 'Dark': 'Dunkel',
}

let current: Lang = "en"

/** Language actually used for the UI: de for "de*", otherwise en; "auto" follows the system. */
export function resolveLang(setting?: string | null): Lang {
  const l = !setting || setting === "auto" ? navigator.language || "en" : setting
  return l.toLowerCase().startsWith("de") ? "de" : "en"
}

/** Raw language tag the user configured (or the system language), used for Claude's reply language. */
export function langTag(setting?: string | null): string {
  return !setting || setting === "auto" ? navigator.language || "en" : setting
}

export function setLang(l: Lang) {
  current = l
  if (typeof document !== "undefined") document.documentElement.lang = l
}

export const getLang = () => current

/** Translates an English UI string; {name} placeholders are filled from vars. */
export function tr(s: string, vars?: Record<string, string | number>): string {
  let r = (current === "de" && DE[s]) || s
  if (vars) r = r.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""))
  return r
}

export const locale = () => (current === "de" ? "de-DE" : "en")

/** English name of the language Claude should reply in. */
export function replyLang(setting?: string | null): string {
  const l = langTag(setting)
  try {
    return new Intl.DisplayNames("en", { type: "language" }).of(l) || l
  } catch {
    return l
  }
}
