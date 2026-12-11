// Prints the weekly routine prompt (weekly-prompt.md) with user name and reply language from config.json.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, replyIn } from '../server/config.ts';

const here = dirname(fileURLToPath(import.meta.url));
const root = process.env.AI_MEMORY_HOME || join(here, '..');

/** Fills {{user}} and {{reply}} in the template. */
export function renderPrompt(template: string, root: string) {
  const { config } = loadConfig(root);
  return template.replaceAll('{{user}}', config.user.name).replaceAll('{{reply}}', replyIn(config.language, 'the language most entries are written in'));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  process.stdout.write(renderPrompt(readFileSync(join(here, 'weekly-prompt.md'), 'utf8'), root));
