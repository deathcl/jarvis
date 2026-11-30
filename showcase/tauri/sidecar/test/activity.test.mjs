import assert from 'node:assert/strict';
import { createActivity, describe } from '../activity.mjs';

// Plain words, and never a path, command or search text.
assert.deepEqual(describe('read_file', { path: '/Users/ken/Secret Plans/notes.md' }), ['Leyendo notes.md', 'Leyó notes.md']);
assert.deepEqual(describe('run_command', { command: 'rm -rf ~/x' }), ['Ejecutando un comando', 'Ejecutó un comando']);
assert.deepEqual(describe('web_fetch', { url: 'https://www.example.com/a?token=1' }), ['Abriendo example.com', 'Leyó example.com']);
assert.deepEqual(describe('search_files', { pattern: 'password' }), ['Buscando en tus archivos', 'Buscó en tus archivos']);
assert.deepEqual(describe('take_screenshot', { target: 'screen' }), ['Viendo tu pantalla', 'Vio tu pantalla']);
assert.deepEqual(describe('take_screenshot', { target: 'Safari' }), ['Viendo Safari', 'Vio Safari']);
assert.deepEqual(describe('open', { target: 'https://github.com/x' }), ['Abriendo github.com', 'Abrió github.com']);
assert.deepEqual(describe('list_files', { dir: 'C:\\Users\\ken\\Desktop\\' }), ['Buscando en Desktop', 'Buscó en Desktop']);
assert.equal(describe('plan_steps', {}), null);
assert.deepEqual(describe('draw', { beats: [{ say: 'Here', marks: [] }] }), ['Dibujando en tu pantalla', 'Dibujó en tu pantalla']);
assert.deepEqual(describe('draw', { edit: [{ do: 'clear' }] }), ['Modificando el dibujo', 'Modificó el dibujo']);
assert.equal(describe('point_at', {}), null, 'the old pointing tool is gone');
// Viendo una imagen before labelling it: never the search words, only the site for a link.
assert.deepEqual(describe('see_photo', { query: 'Acoustic guitar' }), ['Viendo una imagen', 'Vio una imagen']);
assert.deepEqual(describe('see_photo', { url: 'https://upload.wikimedia.org/x/guitar.jpg?sig=1' }), ['Viendo una imagen en upload.wikimedia.org', 'Vio una imagen en upload.wikimedia.org']);
{
  const a = createActivity();
  a.handoff('Book the flights to Rome for next Friday morning, window seats, and the hotel');
  assert.equal(a.recent[0].text, 'Delegado: Book the flights to Rome for next Friday morning, window se…');
}
assert.equal(describe('web_fetch', { url: 'not a url' })[1], 'Leyó una página');

// The recent list: newest first, capped; failures say so; "doing" is the tool still running.
let t = 0;
const a = createActivity({ max: 3, now: () => ++t });
a.asked('what is on my calendar today and can you move the standup to 10am please, thanks so much buddy');
assert.equal(a.recent[0].kind, 'ask');
assert.ok(a.recent[0].text.length <= 80 && a.recent[0].text.endsWith('…'));
assert.equal(a.start('1', 'web_search', {}), 'Buscando en internet');
assert.equal(a.doing(), 'Buscando en internet');
a.end('1', false);
assert.equal(a.doing(), null);
assert.equal(a.recent[0].text, 'Buscó en internet');
a.start('2', 'read_file', { path: '/a/b.txt' }); a.end('2', true);
assert.equal(a.recent[0].text, "No se pudo completar: leyó b.txt");
assert.equal(a.recent[0].kind, 'bad');
a.start('3', 'forget_fact', {}); a.end('3', false);
assert.equal(a.recent.length, 3);
assert.deepEqual(a.recent.map((r) => r.text), ['Olvidó', "No se pudo completar: leyó b.txt", 'Buscó en internet']);
assert.equal(a.start('4', 'plan_steps', {}), null);
a.start('5', 'web_search', {}); a.stopped(); assert.equal(a.doing(), null);
// Regression: a screenshot cut off by Stop never reported back, so its tag stayed up on every later request.
{
  const b = createActivity();
  b.start('s1', 'take_screenshot', { target: 'CapCut' }); b.start('p1', 'plan_steps', {}); b.start('r1', 'read_window', {});
  b.end('r1', false);
  assert.equal(b.doing(), 'Viendo CapCut', 'a tool with no line never hides the one still running');
  assert.deepEqual(b.stopped(), ['s1', 'p1'], 'the ones that never finished, so their tags can be ended');
  assert.equal(b.doing(), null);
  assert.deepEqual(b.stopped(), [], 'nothing left after');
}
console.log('activity tests: passed');
