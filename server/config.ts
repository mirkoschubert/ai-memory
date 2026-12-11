// AI Memory - local configuration (config.json next to memory.db, never versioned).
// Holds everything personal: areas, user name and description for prompts, output language, paths.
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export type Area = { id: string; label: string; color: string };
export type Config = {
  user: { name: string; about: string };
  /** BCP 47 code ("en", "de", ...) for prompts and reports, or "auto" (follow the user / system language). */
  language: string;
  areas: Area[];
  paths: { projects: string };
};

export const DEFAULT_CONFIG: Config = {
  user: { name: 'the user', about: '' },
  language: 'auto',
  areas: [
    { id: 'work', label: 'Work', color: '#4fd1a5' },
    { id: 'side', label: 'Side projects', color: '#f2a541' },
    { id: 'personal', label: 'Personal', color: '#7aa2ff' },
  ],
  paths: { projects: '~/Projects' },
};

const PALETTE = ['#4fd1a5', '#ff8fb1', '#f2a541', '#b48cff', '#7aa2ff', '#6fd3e8', '#e8d36f'];

export const expandHome = (p: string) => String(p).trim().replace(/^~(?=\/|$)/, homedir());

/**
 * Reads <root>/config.json. Missing or invalid file: defaults plus a warning (returned, never thrown),
 * so a fresh checkout starts without setup. Unknown keys are ignored.
 */
export function loadConfig(root: string): { config: Config; warning: string | null; file: string } {
  const file = join(root, 'config.json');
  if (!existsSync(file)) return { config: structuredClone(DEFAULT_CONFIG), file,
    warning: `No config.json in ${root}: using defaults. Copy config.example.json to config.json to set areas, name and language.` };
  let raw: any;
  try { raw = JSON.parse(readFileSync(file, 'utf8')); }
  catch (e) { return { config: structuredClone(DEFAULT_CONFIG), file, warning: `config.json is not valid JSON (${e.message}): using defaults.` }; }
  const c = structuredClone(DEFAULT_CONFIG);
  const str = (v: unknown) => typeof v === 'string' && v.trim() ? v.trim() : null;
  if (raw?.user && typeof raw.user === 'object') {
    c.user.name = str(raw.user.name) ?? c.user.name;
    c.user.about = str(raw.user.about) ?? '';
  }
  c.language = str(raw?.language) ?? c.language;
  if (Array.isArray(raw?.areas)) {
    const areas = raw.areas.map((a: any, i: number) => {
      const id = str(typeof a === 'string' ? a : a?.id);
      return id ? { id, label: str(a?.label) ?? id, color: str(a?.color) ?? PALETTE[i % PALETTE.length] } : null;
    }).filter(Boolean) as Area[];
    if (areas.length) c.areas = areas;
  }
  c.paths.projects = str(raw?.paths?.projects) ?? c.paths.projects;
  return { config: c, warning: null, file };
}

/** English name of the configured language ("German"), or null for "auto". */
export function languageName(code: string): string | null {
  if (!code || code === 'auto') return null;
  try { return new Intl.DisplayNames('en', { type: 'language' }).of(code) ?? code; } catch { return code; }
}

/** Instruction for prompts: which language to reply in. */
export function replyIn(code: string, fallback = 'the language the task is written in') {
  return `Reply in ${languageName(code) ?? fallback}`;
}
