// El payload de un turno: las 14 herramientas que viajan cada vez pesan menos bytes y siguen diciendo lo mismo.
// Ninguna palabra clave puede desaparecer al comprimir la prosa, y draw —que ya no viaja salvo que se pida— sigue
// cabiendo en su presupuesto para cuando se pide.
// Run: node test/toolpayload.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { createTools } from '../tools.mjs';
import { filterTools } from '../voicegroups.mjs';

const { tools } = createTools({});
const by = Object.fromEntries(tools.map((t) => [t.name, t]));
const desc = (n) => String(by[n].description ?? '');
const wire = (t) => {
  let schema = {};
  try { schema = z.toJSONSchema(t.parameters, { io: 'input' }); } catch { schema = {}; }
  return Buffer.byteLength(JSON.stringify({ name: t.name, description: String(t.description ?? ''), input_schema: schema }));
};

// Las herramientas de un turno normal ("hola lucy, cuéntame algo"): las 14 de siempre. draw no está porque solo
// viaja cuando el mensaje la pide: sola era el 50 % del catálogo y se pagaba en cada frase.
const names = filterTools(tools, 'hola lucy, cuéntame algo').map((t) => t.name).sort();
assert.deepEqual(names, [
  'forget_fact', 'list_commitments', 'list_files', 'open', 'read_file', 'remember_commitment',
  'search_files', 'see_photo', 'show_list', 'snooze_reminder', 'take_screenshot', 'update_commitment',
  'web_fetch', 'web_search',
], 'the turn still ships these tools');
assert.deepEqual(filterTools(tools, 'dibújame un diagrama del motor').map((t) => t.name).sort(),
  [...names, 'draw'].sort(), 'y draw entra cuando se pide');

// Las palabras clave de cada descripción, sacadas del texto anterior a la compresión: nombres de marca,
// tipos de tarjeta, valores de tone, acciones, opciones y sus valores. Si una desaparece, se perdió capacidad.
const KEYWORDS = {
  take_screenshot: ['target', "'front'", "'window:<id>'", 'list_windows', "'screen'", "'browser'", "'Safari'", "'Figma'", "'Notes'"],
  see_photo: ['query', 'Wikipedia', 'url', "draw's photo", 'labels'],
  read_file: ['Read a text file.', '~', '.ssh', '.env', 'auth.json', 'keychains'],
  list_files: ['files and folders', 'directory'],
  search_files: ['text pattern', 'regex', 'home folder', 'privacy prompts', 'run_command'],
  // These two come from the tools package, not from tools.mjs: their prose is not ours to compress.
  web_search: ['Search the web'],
  web_fetch: ['Fetch pages'],
  open: ['Open a website', 'file or folder', 'app', 'default browser', 'Safari', 'https://skool.com', '~/Documents'],
  remember_commitment: ['kind', "'reminder'", "'commitment'", 'due', 'repeat', 'daily', 'weekdays', 'weekends', 'weekly',
    'monthly', 'yearly', 'mon,wed,fri', 'every N minutes|hours|days|weeks|months', 'at least 5 minutes', 'remind me', 'habit',
    'YYYY-MM-DDTHH:mm:ss', 'YYYY-MM-DDTHH:mm', 'YYYY-MM-DD'],
  update_commitment: ['done', 'dropped', 'due', 'repeat', '"none"', 'remember_commitment', 'whole series'],
  forget_fact: ['Ids', 'memory section', '<live-state>'],
  show_list: ['Today and Later', 'reminders and commitments', 'to-dos'],
  snooze_reminder: ['until', 'in 10m', '10 minutes', '1h', 'tomorrow', 'tonight', '8 pm', 'YYYY-MM-DDTHH:mm', 'id', 'cleared itself'],
  list_commitments: ['commitments'],
  // draw: every mark kind, every card kind, every tone, emote, action, shape, dir and limit.
  draw: ['target', 'ring', 'point', 'frame', 'underline', 'strike', 'check', 'cross', 'num', 'label', 'connect', 'trace',
    'scroll', 'spotlight', 'hover', 'write', 'type', 'copy', 'open', 'handoff', 'button', 'emote', 'sfx',
    'photo', 'card', 'note', 'list', 'mindmap', 'clip', 'sources', 'legend', 'bars', 'graph', 'timeline', 'table',
    'flow', 'map', 'math', 'geometry', 'molecule', 'model', 'quiz', 'deep', 'keep', 'edit',
    'recolor', 'move', 'erase', 'clear', 'beats', 'say', 'marks', 'wait', 'tie', 'at', 'to', 'every', 'within',
    'dir', 'tone', 'animate', 'card_size', 'title', 'heading', 'items', 'branches', 'keys', 'pins', 'routes',
    'shade', 'region', 'columns', 'rows', 'plots', 'dots', 'events', 'nodes', 'links', 'steps', 'tex', 'smiles',
    'parts', 'motion', 'shape', 'size', 'rot', 'questions', 'options', 'answer', 'explain', 'labels',
    'accent', 'teal', 'amber', 'coral', 'lilac', 'sky', 'lime', 'red', 'white',
    'hype', 'wave', 'upset', 'remind', 'motivate',
    'spin', 'orbit', 'slide', 'pulse', 'box', 'sphere', 'cylinder', 'cone', 'torus', 'round', 'diamond',
    'down', 'right', 'up'],
};
for (const [name, words] of Object.entries(KEYWORDS)) {
  assert.ok(by[name], `${name} is still a tool`);
  for (const w of words) assert.ok(desc(name).includes(w), `${name} still says "${w}"`);
}

// Los límites numéricos que la descripción de draw nombra, con su número.
for (const limit of ['12 beats, 40 marks', 'up to 6 by 12', '16 nodes', 'up to 6', 'At most 4 cards show at once']) {
  assert.ok(desc('draw').includes(limit), `draw still names its limit "${limit}"`);
}

// Lo que otros tests y el prompt dan por escrito: el LaTeX con una sola barra, las tarjetas y cómo se eligen.
for (const text of ['\\frac{a}{b}, \\sqrt{x}', 'no \\begin, & or \\\\ line breaks',
  'card_size: small for an aside, large for something to read closely',
  'list (title, items): a checklist; the user can tick items off, add items and edit them', 'deep: true']) {
  assert.ok(desc('draw').includes(text), `draw still explains "${text.slice(0, 40)}"`);
}

// El presupuesto: 23.500 B para el turno entero, 5.000 B para cualquier descripción y 4.500 B UTF-8 para draw. El tope de
// draw es aparte porque su esquema anidado es el doble de su descripción y no debe comerse el margen de las demás.
const total = names.reduce((n, name) => n + wire(by[name]), 0);
assert.ok(total <= 23_500, `the spoken turn stays under 23.500 B (${total})`);
for (const name of names) {
  const bytes = Buffer.byteLength(desc(name));
  assert.ok(bytes <= 5_000, `${name}: its description stays under 5.000 B (${bytes})`);
}
const drawBytes = Buffer.byteLength(desc('draw'), 'utf8');
assert.ok(drawBytes <= 4_500, `draw: description exceeds 4,500 UTF-8 bytes (${drawBytes})`);

const schemaBytes = (t) => { let s = {}; try { s = z.toJSONSchema(t.parameters, { io: 'input' }); } catch { s = {}; } return Buffer.byteLength(JSON.stringify(s)); };
const meter = fileURLToPath(new URL('../measure-payload.mjs', import.meta.url));
const report = execFileSync(process.execPath, [meter], { encoding: 'utf8' }).split(/\r?\n/);
const drawTotal = wire(by.draw);
const fmt = (bytes) => bytes.toLocaleString('en');
assert.ok(report.includes(`draw sola: ${fmt(drawTotal)} B (desc ${fmt(drawBytes)} · schema ${fmt(schemaBytes(by.draw))})`), 'draw sizes must be UTF-8 bytes');
assert.ok(report.includes(`las otras ${names.length}: ${fmt(total)} B`), 'the subtotal includes every other tool in the drawing turn');
assert.ok(report.includes(`turno hablado pidiendo dibujo: ${names.length + 1} herramientas · ${fmt(total + drawTotal)} B`), 'the two subtotals must add up to the drawing turn');

console.log(`tool payload ok: ${names.length} tools · ${total} B · draw ${wire(by.draw)} B (desc ${drawBytes} B UTF-8 · schema ${schemaBytes(by.draw)})`);
