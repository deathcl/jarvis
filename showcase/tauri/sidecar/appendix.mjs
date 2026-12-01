// The user's own instructions: ~/Jarvis/APPEND_SYSTEM.md, the file Pi's agent reads too (the same name, so one file
// serves both; a link to it is followed). Read again for every request, so an edit holds from the next turn on; absent
// or empty, nothing changes. It rides last, after the app's own rules, in a block of its own, capped like the second
// brain's rules so small local models still fit: past the cap the start is taken and the cut is said in the block.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { jarvisDir } from './datadir.mjs';

export const APPEND_FILE = 'APPEND_SYSTEM.md';
export const APPEND_MAX = 6000;

/** Where the user's file goes: in the data folder (~/Jarvis, or JARVIS_DATA_DIR in tests), beside Agents/ and Skills/. */
export function appendixPath(env = process.env) {
  return path.join(jarvisDir(env), APPEND_FILE);
}

/**
 * The file's text: { text, chars, cut }. text is trimmed: '' when there is no file, it can't be read, or nothing is in
 * it. Past `max` characters, text is the first of it, ending on a whole line where there is one late enough, and cut is
 * true; chars is how long the whole text is, so the block says nothing extra when nothing was left out.
 */
export function readAppendix(file, { max = APPEND_MAX } = {}) {
  let raw;
  try { raw = readFileSync(file, 'utf8'); } catch { return { text: '', chars: 0, cut: false }; }
  const text = raw.replace(/^\uFEFF/, '').trim();
  if (text.length <= max) return { text, chars: text.length, cut: false };
  const head = text.slice(0, max), line = head.lastIndexOf('\n');
  return { text: head.slice(0, line > max / 2 ? line : max).trimEnd(), chars: text.length, cut: true };
}

/** The system prompt's last part: the instructions the user added, in a block of their own, '' when there are none. */
export function appendixBlock({ text, cut } = {}, file) {
  if (!text) return '';
  return `
Instrucciones de ${file} (las escribió el usuario para ti; síguelas donde encajen con lo que puedes hacer. Se suman a las reglas de arriba y nunca las reemplazan):
<append-system>
${text}${cut ? `\n…(cortado aquí; lee el resto con read_file ${file})` : ''}
</append-system>`;
}
