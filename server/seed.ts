// Einmalige Erstbefüllung (09.12.2026). Erneut ausführen ändert nur übergebene Felder.
import { upsert, addLog, link, backup, db } from './db.ts';
import type { Fields } from './db.ts';
const P = (id: string, name: string, area: string, status: string, last: string | null, next: string | null, summary: string | null, paths?: string) => upsert('projects', id, { name, area, status, last_activity: last, next_step: next, summary, paths });

// Klicklounge
P('kl-tech-audit', 'Tech-Audit (Squirrelscan)', 'klicklounge', 'live', null, null, 'Technischer Website-Audit für Kunden, lokal mit Squirrelscan.');
P('kl-a11y-audit', 'Barrierefreiheits-Audit', 'klicklounge', 'geplant', null, 'Als Leistung einrichten (Skill wcag-audit existiert)', 'WCAG-2.2-AA/BFSG-Audit als buchbare Leistung.');
P('kl-datenschutz-audit', 'Datenschutz-Audit', 'klicklounge', 'geplant', '2025-11-02', 'Als Leistung einrichten; datenschutz-checkliste als Basis prüfen', 'Datenschutz-Audit als buchbare Leistung.', '~/Projects/active/datenschutz-checkliste');
P('kl-kalkulation', 'Projektkalkulation', 'klicklounge', 'live', null, null, 'Projektpläne und Preise per Skill klicklounge-projektkalkulation. Läuft gut.');
P('ccc-immogrund', 'CCC-Immogrund v2', 'klicklounge', 'aktiv', '2026-12-03', null, 'Divi→Breakdance-Migration plus Flowfact/Cloudflare-Images-Plugin; Staging bei All-Inkl.', '~/Projects/clients/active/ccc-immogrund.de');
P('villa-kunterbunt', 'Villa Kunterbunt (Juist)', 'klicklounge', 'aktiv', null, null, 'Ferienwohnungs-Website (WordPress/Breakdance); laufend SEO und WCAG.');
P('microsensor', 'Microsensor', 'klicklounge', 'aktiv', '2026-11-12', 'Abschluss; Doppelung microsensor-next vs. clients/active/microsensorcorp.de klären', 'Next.js/Sanity-Website, fast fertig.', '~/Projects/active/microsensor-next');
P('konkret-fh', 'konkret-fh.de', 'klicklounge', 'aktiv', '2026-06-17', 'Stand prüfen', null, '~/Projects/clients/active/konkret-fh.de');
P('christopherus', 'christopherus.de', 'klicklounge', 'aktiv', '2026-07-13', 'Stand prüfen', null, '~/Projects/clients/active/christopherus.de');
P('klicklounge-website', 'Klicklounge-Website Redesign', 'klicklounge', 'aktiv', '2026-09-21', 'CMS entscheiden', 'Redesign mit Next.js, Tailwind v4, Vercel.', '~/Projects/active/klicklounge-next');
P('claude-design-breakdance', 'Claude Design → Breakdance', 'klicklounge', 'geplant', null, null, 'Neue Websites aus Claude Design nach Breakdance überführen.');
P('ki-website-check', 'KI-Website-Check Outreach', 'klicklounge', 'geplant', null, null, 'LinkedIn-Outreach: KI-generierte Websites prüfen (Squirrelscan), Fixes anbieten. Skill ki-website-check existiert.');
// musikuss
P('musikuss-musik', 'musikuss Musik', 'musikuss', 'aktiv', null, null, 'KI-unterstützte Musik mit Claude, Suno und Logic Pro. Hohe Kontrolle.');
P('musikuss-videos', 'musikuss Musikvideos', 'musikuss', 'aktiv', '2026-12-06', 'Pipeline mit Freigabepunkten aufbauen', 'Musikvideos für YouTube (z. B. Satellite Dinner, linksradikal).', '~/Documents/cowork/music-video, ~/Documents/cowork/youtube');
P('musikuss-marketing', 'musikuss Marketing & Social', 'musikuss', 'aktiv', '2026-10-13', 'Möglichst voll automatisieren (Buffer/Typefully/vidIQ sind verbunden)', '15 Releases in music-marketing/releases.', '~/Documents/cowork/music-marketing');
P('musikuss-website', 'musikuss-records.com', 'musikuss', 'aktiv', '2026-12-06', 'Alte Versionen (.com 2025, -preview) archivieren', 'Label-Website, aktive Version ist -next.', '~/Projects/active/musikuss-records-next');
// Nebenprojekte
P('100-euro-experiment', '100-Euro-Experiment', 'nebenprojekt', 'aktiv', '2026-09-29', null, 'Nebeneinkünfte testen (Element-Pack, Side Hustles).', '~/Documents/cowork/100-eur-experiment');
P('breakdance-extended', 'Breakdance Extended', 'nebenprojekt', 'gewartet', '2026-11-15', 'Klären, wie viel Claude allein durchziehen darf vs. Nachkorrektur', 'Eigenes WordPress-Plugin für Breakdance.', '~/Projects/maintained/breakdance-extended');
P('aurelia', 'Buch „Aurelia“', 'nebenprojekt', 'aktiv', null, 'Ganz lesen/korrigieren; Stil-Skills verbessern', 'Roman; hängt am Lektorat.');
P('autorenwerkstatt', 'Autorenwerkstatt-Skills', 'nebenprojekt', 'aktiv', '2026-11-22', null, 'Skills romanwerkstatt, schreibwerkstatt, lektorat.', '~/Projects/ai/skills');
// Gaya
P('gaya-os', 'Gaya OS', 'gaya', 'aktiv', '2026-07-19', null, 'Governance-Plattform von Civitas Gaya (SvelteKit, Postgres).', '~/Projects/active/gaya-os');
P('gaya-buchserie', 'Gaya Buchserie', 'gaya', 'geplant', null, null, 'Buchserie über die Geschichte von Gaya.');
P('gaya-3d', 'Gaya 3D (native)', 'gaya', 'aktiv', '2026-11-07', 'gaya-3d vs. gaya-3d-native entscheiden; Git-Remote einrichten', 'Native 3D-App zum Planetensystem und zur Geschichte.', '~/Projects/active/gaya-3d-native');
// Eigenes
P('anni-files', 'Anni Files Revised', 'eigenes', 'aktiv', '2026-12-07', null, 'Aktuelles Recherche-/Analyseprojekt inkl. App.', '~/Documents/cowork/annitheduckfiles');
P('shurjoka-files', 'Shurjoka-Files', 'eigenes', 'archiviert', '2025-09-10', null, 'Abgeschlossen, wird nicht mehr gepflegt.', '~/Projects/live/shurjoka-files.de');
P('invoice-app', 'Invoice App', 'eigenes', 'aktiv', '2026-11-29', 'Rechnungs-Skill fertigstellen; Git-Remote einrichten', 'Eigene macOS-Rechnungs-App (Sevdesk-Ersatz) mit eigenem MCP.', '~/Projects/active/invoice-app');
P('timemator-skill', 'Timemator-Monatszuordnung', 'eigenes', 'live', '2026-11-29', null, 'Skill ordnet Auto-Tracking am Monatsende zu.', '~/Documents/cowork/timemator');
P('bookorbit', 'BookOrbit', 'eigenes', 'aktiv', '2026-11-27', null, 'Selbstgehostete Lese-Plattform auf dem NAS.');
P('dokumentenbibliothek', 'Dokumentenbibliothek (paperless)', 'eigenes', 'geplant', null, 'Zotero-Pilot oder DEVONthink-Test mit 50 Dateien', '~1.230 Dateien im Eingang ordnen; Claude setzt Metadaten per MCP.', '~/Documents/paperless');
P('trending-youtube-app', 'Trending-YouTube-App', 'eigenes', 'geplant', null, null, 'App mit aktuellen YouTube-Trends in Deutschland, Frutiger-Aero-Stil.');
P('automatisierung', 'Automatisierung (Claude-Projekt)', 'eigenes', 'aktiv', '2026-12-09', null, 'Projekte ordnen, mehr an Claude abgeben, automatisieren.');
P('ai-memory', 'AI Memory', 'eigenes', 'aktiv', '2026-12-09', 'Anbinden, Agentic App testen, wöchentliche Routine', 'Zentrales lokales Gedächtnis für alle Agenten (SQLite + MCP).', '~/Documents/ai-memory');
P('color-tool', 'color-tool', 'eigenes', 'pausiert', '2026-04-16', 'Deploy erledigen oder archivieren', null, '~/Projects/active/color-tool');
P('wpdev', 'wpdev (Rust)', 'eigenes', 'pausiert', '2026-03-03', null, null, '~/Projects/active/wpdev-rs');
P('gdpr-cli', 'gdpr-cli (Rust)', 'eigenes', 'pausiert', '2026-05-07', 'Alte Version gdpr-cli (2018) archivieren', null, '~/Projects/active/gdpr-cli-rs');
P('payload-template', 'Payload-Template', 'klicklounge', 'pausiert', '2026-06-17', null, 'Self-hosted Headless-CMS-Vorlage pro Kunde.', '~/Projects/active/payload');
P('indium-ui', 'Indium UI', 'eigenes', 'pausiert', '2025-11-15', null, null, '~/Projects/paused/indium-ui');
P('retro-os', 'RetroOS', 'eigenes', 'live', '2026-07-24', null, null, '~/Projects/live/retro-os');
P('archivum', 'Archivum', 'eigenes', 'archiviert', '2026-02-21', null, 'Eigene Dokumenten-App; wird nicht weiterverfolgt.', '~/Projects/paused/archivum');

// Ideen
let n = 0; const idea = (o: Fields) => upsert('ideas', 'idee-' + (++n), o);
idea({ title: '2,5D-Aufbauspiel zum Testen der Gaya-Gesellschaftsform', area: 'gaya', pitch: 'Simulation/Aufbauspiel, um die Gesellschaftsform spielerisch zu testen.' });
idea({ title: 'Release-Ordner pro Song als einzige Quelle', area: 'musikuss', project: 'musikuss-marketing', pitch: 'Ein Ordner je Release; Marketing, YouTube und Video lesen daraus statt Kopien zu halten.', gain: 4, effort: 2, cost: 1, fit: 5, verdict: 'Lohnt sich; spart Speicher und Suchzeit.' });
idea({ title: 'Doctopus um einen MCP erweitern', area: 'eigenes', project: 'dokumentenbibliothek', pitch: 'Native Paperless-artige Mac-App (Swift) ohne MCP; eigenen MCP beisteuern.', gain: 3, effort: 3, cost: 1, fit: 3, verdict: 'Backlog; erst Zotero/DEVONthink testen.' });
idea({ title: 'macOS-Apps als Abo-Ersatz', area: 'eigenes', pitch: 'Eigene Swift-Apps statt Abos (Beispiel Invoice App statt Sevdesk).' });
idea({ title: 'Breakdance-Element-Pack verkaufen', area: 'nebenprojekt', project: '100-euro-experiment', pitch: 'Produkt aus dem 100-Euro-Experiment.' });
idea({ title: 'Memorinth testen', area: 'eigenes', status: 'verworfen', pitch: 'Desktop-App + MCP-Memory.', verdict: 'Closed Source, anonym, unsigniert, 1 Woche alt – nicht auf dem Arbeits-Mac.' });
idea({ title: 'Anytype als KI-Memory', area: 'eigenes', status: 'verworfen', pitch: 'Anytype + offizieller MCP.', verdict: 'Daten in eigener DB, MCP nur bei offener App, Suche ignoriert Felder.' });
idea({ title: 'OpenViking als Kontext-Datenbank', area: 'eigenes', status: 'verworfen', pitch: 'Selbstlernende Kontext-DB.', verdict: 'Braucht eigenes Sprachmodell und Server; ersetzt durch AI Memory + Claude als Motor.' });

// Learnings
let m = 0; const learn = (kind: string, text: string, status = 'offen') => upsert('learnings', 'learn-' + (++m), { kind, text, source: 'chat 2026-12-09', status });
learn('arbeitsweise', 'Einmal gründlich planen und freigeben, dann Claude ohne Zwischenfragen durchlaufen lassen – spart die meisten Rückfragen.', 'umgesetzt');
learn('arbeitsweise', 'Bei neuen Tools kurzer Marktcheck; passt nichts sauber, klein selbst bauen statt endlos weitersuchen.');
learn('struktur', 'KI-Zwischenstände (Frames, Tests, „Claude outputs“) in einen _scratch/-Ordner, nach Abschluss aufräumen – allein linksradikal hatte 1,2 GB.');
learn('struktur', 'Projekte ohne Git-Remote haben kein Backup außer der Platte: invoice-app, gaya-3d(-native), archivum, agency-admin, ai/skills.');
learn('technik', 'Unsignierte Closed-Source-Apps mit tiefem Agentenzugriff nur abgeschottet testen (VM oder eigenes Benutzerkonto).');
learn('technik', 'API-Tokens (z. B. .replicate-token) nicht in Arbeitsordnern liegen lassen, sondern zentral (Schlüsselbund/.env außerhalb).');
learn('selbermachen', 'Selbstlernende Systeme brauchen immer ein Sprachmodell; mit Abo ist Claude selbst der günstigste Motor (Routine statt Extra-Modell).');

// Log und Verknüpfungen
addLog('ai-memory', 'Plan freigegeben: SQLite + eigener MCP + Agentic App + wöchentliche Routine; Ordner ~/Documents/ai-memory.', '2026-12-09');
addLog('archivum', 'Entscheidung: nicht weiterverfolgen (Mirko).', '2026-12-09');
addLog('dokumentenbibliothek', 'Paperless-ngx früher getestet, Erkennung schwach; Wunsch: native Mac-App mit MCP.', '2026-12-09');
for (const [a, b, k] of [
  ['breakdance-extended', '100-euro-experiment', 'gehoert_zu'], ['aurelia', 'autorenwerkstatt', 'nutzt'],
  ['gaya-3d', 'gaya-buchserie', 'unterstuetzt'], ['gaya-os', 'gaya-buchserie', 'verwandt'], ['idee-1', 'gaya-os', 'verwandt'],
  ['ccc-immogrund', 'breakdance-extended', 'nutzt'], ['villa-kunterbunt', 'kl-a11y-audit', 'verwandt'],
  ['kl-tech-audit', 'ki-website-check', 'verwandt'], ['claude-design-breakdance', 'breakdance-extended', 'verwandt'],
  ['ai-memory', 'automatisierung', 'gehoert_zu'], ['archivum', 'dokumentenbibliothek', 'ersetzt_durch'],
  ['musikuss-videos', 'musikuss-musik', 'nutzt'], ['musikuss-marketing', 'musikuss-musik', 'nutzt'], ['musikuss-website', 'musikuss-marketing', 'verwandt'],
  ['timemator-skill', 'invoice-app', 'verwandt'],
]) link(a, b, k);

console.log('Projekte:', db.prepare('SELECT count(*) c FROM projects').get()!.c, 'Ideen:', db.prepare('SELECT count(*) c FROM ideas').get()!.c,
  'Learnings:', db.prepare('SELECT count(*) c FROM learnings').get()!.c, 'Links:', db.prepare('SELECT count(*) c FROM links').get()!.c);
console.log('Backup:', backup(true));
