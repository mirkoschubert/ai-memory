// Example data for a fresh memory.db: a few projects, ideas, learnings and links to try the tools and the app.
// Run: node server/seed.ts (AI_MEMORY_HOME selects the data folder). Running it again only updates the given fields.
import { upsert, addLog, link, backup, db, AREAS } from './db.ts';
import type { Fields } from './db.ts';

// Areas come from config.json; the example uses the first three (or fewer, if fewer are configured).
const [A1, A2 = A1, A3 = A2] = AREAS;
const P = (id: string, name: string, area: string, status: string, last: string | null, next: string | null, summary: string | null, paths?: string) =>
  upsert('projects', id, { name, area, status, last_activity: last, next_step: next, summary, paths });

P('website-redesign', 'Website redesign', A1, 'active', '2026-12-01', 'Pick a CMS', 'New portfolio site with a static site generator.', '~/Projects/active/website');
P('client-shop', 'Client shop', A1, 'live', '2026-11-20', null, 'Online shop for a client; maintenance and small fixes.');
P('recipe-app', 'Recipe app', A2, 'planned', null, 'Sketch the data model', 'Small app to collect and plan recipes.');
P('cli-tool', 'CLI tool', A2, 'paused', '2026-06-03', 'Decide: finish or archive', 'Command line helper for daily chores.', '~/Projects/paused/cli-tool');
P('home-lab', 'Home lab', A3, 'active', '2026-12-08', null, 'Self-hosted services on a small server at home.');
P('old-blog', 'Old blog', A3, 'archived', '2025-03-10', null, 'No longer maintained.');

let n = 0; const idea = (o: Fields) => upsert('ideas', 'idea-' + (++n), o);
idea({ title: 'Share one component library across projects', area: A1, project: 'website-redesign', pitch: 'Reuse buttons, forms and layout in every new site.', gain: 4, effort: 3, cost: 1, fit: 4, verdict: 'Worth it once two projects need it.' });
idea({ title: 'Weekly meal plan from the recipe app', area: A2, project: 'recipe-app', pitch: 'Generate a shopping list from the planned meals.' });
idea({ title: 'Try a hosted note-taking tool as memory', area: A3, status: 'discarded', pitch: 'Use a third-party app instead of a local database.', verdict: 'Data would live outside the machine; local SQLite is simpler.' });

let m = 0; const learn = (kind: string, text: string, status = 'open') => upsert('learnings', 'learn-' + (++m), { kind, text, source: 'example', status });
learn('workflow', 'Plan once, approve the plan, then let the agent run without interruptions.', 'applied');
learn('structure', 'Keep temporary AI output in a _scratch/ folder and clean it up when done.');
learn('tech', 'Keep API tokens out of project folders; use the keychain or an .env outside the repo.');
learn('diy', 'When no tool fits after a short market check, build a small one yourself.');

addLog('website-redesign', 'Decision: static site generator instead of a page builder.', '2026-12-01');
addLog('old-blog', 'Archived, content exported.', '2025-03-10');
for (const [a, b, k] of [
  ['client-shop', 'website-redesign', 'related'], ['idea-1', 'website-redesign', 'part_of'],
  ['idea-2', 'recipe-app', 'part_of'], ['home-lab', 'old-blog', 'replaces'],
]) link(a, b, k);

console.log('Projects:', db.prepare('SELECT count(*) c FROM projects').get()!.c, 'Ideas:', db.prepare('SELECT count(*) c FROM ideas').get()!.c,
  'Learnings:', db.prepare('SELECT count(*) c FROM learnings').get()!.c, 'Links:', db.prepare('SELECT count(*) c FROM links').get()!.c);
console.log('Backup:', backup(true));
