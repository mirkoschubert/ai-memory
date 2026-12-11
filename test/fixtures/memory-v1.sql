-- A v1 database (before 2.0): German enum values and defaults, runner notes in German, no schema_version.
-- Schema as created by db.ts 1.5 (tasks got the runner columns via ALTER TABLE).
CREATE TABLE projects (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, area TEXT, status TEXT DEFAULT 'aktiv',
  prio INTEGER, summary TEXT, next_step TEXT, last_activity TEXT, paths TEXT, tags TEXT,
  created TEXT DEFAULT (date('now')), updated TEXT DEFAULT (datetime('now')));
CREATE TABLE ideas (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, pitch TEXT, area TEXT, project TEXT,
  status TEXT DEFAULT 'neu', gain INTEGER, effort INTEGER, cost INTEGER, fit INTEGER, verdict TEXT,
  created TEXT DEFAULT (date('now')), updated TEXT DEFAULT (datetime('now')));
CREATE TABLE learnings (
  id TEXT PRIMARY KEY, kind TEXT, text TEXT NOT NULL, source TEXT, status TEXT DEFAULT 'offen',
  created TEXT DEFAULT (date('now')), updated TEXT DEFAULT (datetime('now')));
CREATE TABLE log (
  n INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT NOT NULL, date TEXT DEFAULT (date('now')), text TEXT NOT NULL, source TEXT);
CREATE TABLE links (
  a TEXT NOT NULL, b TEXT NOT NULL, kind TEXT NOT NULL, note TEXT, PRIMARY KEY (a, b, kind));
CREATE TABLE tasks (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, project TEXT, due TEXT, status TEXT DEFAULT 'offen', note TEXT,
  created TEXT DEFAULT (date('now')), updated TEXT DEFAULT (datetime('now')));
CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT);
CREATE INDEX log_ref ON log(ref);
ALTER TABLE tasks ADD COLUMN assignee TEXT DEFAULT 'me';
ALTER TABLE tasks ADD COLUMN location TEXT;
ALTER TABLE tasks ADD COLUMN mode TEXT DEFAULT 'plan';
ALTER TABLE tasks ADD COLUMN done TEXT;
ALTER TABLE tasks ADD COLUMN result TEXT;
ALTER TABLE tasks ADD COLUMN branch TEXT;
ALTER TABLE tasks ADD COLUMN session_id TEXT;
ALTER TABLE tasks ADD COLUMN not_before TEXT;
ALTER TABLE tasks ADD COLUMN attempts INTEGER DEFAULT 0;

INSERT INTO projects (id, name, area, status, prio, tags, updated) VALUES
  ('p-aktiv', 'Aktiv', 'kunden', 'aktiv', 1, 'nicht-verschieben, web', '2026-01-01 00:00:00'),
  ('p-geplant', 'Geplant', 'eigenes', 'geplant', NULL, 'web', '2026-01-01 00:00:00'),
  ('p-pausiert', 'Pausiert', 'eigenes', 'pausiert', NULL, NULL, '2026-01-01 00:00:00'),
  ('p-gewartet', 'Gewartet', 'eigenes', 'gewartet', NULL, 'nicht-verschieben', '2026-01-01 00:00:00'),
  ('p-live', 'Live', 'eigenes', 'live', NULL, NULL, '2026-01-01 00:00:00'),
  ('p-archiviert', 'Archiviert', 'eigenes', 'archiviert', NULL, NULL, '2026-01-01 00:00:00');
INSERT INTO ideas (id, title, area, status) VALUES
  ('idee-1', 'Neu', 'eigenes', 'neu'), ('idee-2', 'Testen', 'eigenes', 'testen'), ('idee-3', 'In Umsetzung', 'eigenes', 'in_umsetzung'),
  ('idee-4', 'Umgesetzt', 'eigenes', 'umgesetzt'), ('idee-5', 'Verworfen', 'eigenes', 'verworfen');
INSERT INTO learnings (id, kind, text, status) VALUES
  ('learn-1', 'arbeitsweise', 'Text bleibt deutsch', 'offen'), ('learn-2', 'selbermachen', 'b', 'umgesetzt'),
  ('learn-3', 'struktur', 'c', 'verworfen'), ('learn-4', 'prompting', 'd', 'offen'), ('learn-5', 'technik', 'e', 'offen');
INSERT INTO tasks (id, title, status, assignee, result) VALUES
  ('task-1', 'Offen', 'offen', 'me', NULL),
  ('task-2', 'In Arbeit', 'in_arbeit', 'code', NULL),
  ('task-3', 'Review', 'review', 'code', 'Achtung: Hook-/Script-Konfiguration geändert - vor dem Ausführen prüfen: .husky/pre-commit

Bericht'),
  ('task-4', 'Wartet', 'wartet_limit', 'code', NULL),
  ('task-5', 'Fehler', 'fehler', 'code', 'Bericht

Paketmanager-Konfiguration im Branch geändert, Installation übersprungen - bitte prüfen: package.json'),
  ('task-6', 'Erledigt', 'erledigt', 'code', 'Bericht

Commit abc1234: feat: x

Übernommen als abc1234'),
  ('task-7', 'Verworfen', 'verworfen', 'cowork', NULL);
INSERT INTO links (a, b, kind) VALUES
  ('p-aktiv', 'p-geplant', 'gehoert_zu'), ('p-aktiv', 'p-live', 'unterstuetzt'), ('p-archiviert', 'p-live', 'ersetzt_durch'),
  ('p-live', 'p-aktiv', 'genutzt_von'), ('p-live', 'p-archiviert', 'ersetzt'), ('p-geplant', 'p-aktiv', 'nutzt'),
  ('idee-1', 'p-aktiv', 'verwandt'), ('idee-2', 'p-aktiv', 'blockiert'), ('idee-3', 'p-aktiv', 'inspiriert'), ('idee-4', 'p-aktiv', 'eigene_art');
INSERT INTO log (ref, date, text, source) VALUES ('p-aktiv', '2026-01-01', 'Erledigt: Log-Texte bleiben, wie sie sind', NULL);
