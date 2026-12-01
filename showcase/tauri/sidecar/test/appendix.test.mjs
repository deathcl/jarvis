// The user's own instructions: ~/Jarvis/APPEND_SYSTEM.md, read again for every request and sent last, in a block of
// its own. Absent, unreadable or empty, the prompt is exactly what it was before; past the cap the start is taken on a
// whole line and the cut is said. Runs against a throwaway data folder. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-appendix-test-')));
const BASE = path.join(TMP, 'home');
fs.mkdirSync(BASE);
process.env.JARVIS_DATA_DIR = BASE;
delete process.env.JARVIS_AGENT;
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const A = await import('../appendix.mjs');

// ---------- the file and where it lives ----------
assert.equal(A.APPEND_FILE, 'APPEND_SYSTEM.md', 'the name Pi\'s agent reads too, so one file serves both');
assert.equal(A.APPEND_MAX, 6000);
const dir = path.join(BASE, 'Jarvis');
fs.mkdirSync(dir);
const file = path.join(dir, A.APPEND_FILE);
assert.equal(A.appendixPath(), file, 'the file sits in the data folder, beside Agents/ and Skills/');
assert.equal(A.appendixPath({ JARVIS_DATA_DIR: path.join(TMP, 'otra') }), path.join(TMP, 'otra', 'Jarvis', A.APPEND_FILE), 'the path comes from the data folder, not from the home folder by hand');

// ---------- no file: nothing changes (the prompt is the one of today) ----------
const empty = { text: '', chars: 0, cut: false };
assert.deepEqual(A.readAppendix(file), empty, 'absent: nothing to send');
assert.equal(A.appendixBlock(A.readAppendix(file), file), '', 'absent: no block, so no character is added to the prompt');
fs.writeFileSync(file, '');
assert.deepEqual(A.readAppendix(file), empty, 'empty: nothing to send');
fs.writeFileSync(file, '\n\n   \n\t\n');
assert.deepEqual(A.readAppendix(file), empty, 'blank: nothing to send');
assert.equal(A.appendixBlock(A.readAppendix(file), file), '', 'blank: no block');
fs.writeFileSync(file, '\uFEFF\n  \n');
assert.deepEqual(A.readAppendix(file), empty, 'nothing but a BOM and blanks: nothing to send');
assert.deepEqual(A.readAppendix(dir), empty, 'a folder is not read');
assert.deepEqual(A.readAppendix(path.join(TMP, 'no-existe.md')), empty, 'a path that is not there is not an error');

// ---------- the text, as written ----------
fs.writeFileSync(file, '\uFEFFLlámame Dani.\nNunca me des cifras redondeadas.\n');
assert.deepEqual(A.readAppendix(file), { text: 'Llámame Dani.\nNunca me des cifras redondeadas.', chars: 46, cut: false }, 'the BOM goes and the ends are trimmed');
fs.writeFileSync(file, '\uFEFF  Hola  ');
assert.deepEqual(A.readAppendix(file), { text: 'Hola', chars: 4, cut: false }, 'the BOM goes even behind blanks');
fs.writeFileSync(file, 'Uno\r\nDos\r\n');
assert.deepEqual(A.readAppendix(file), { text: 'Uno\r\nDos', chars: 8, cut: false }, 'CRLF is kept as written');

// ---------- the cap: 6.000 characters, cut on a whole line, and the cut is said ----------
const lines = Array.from({ length: 300 }, (_, i) => `Línea ${i} de relleno para llegar al tope del bloque.`);
const all = lines.join('\n');
fs.writeFileSync(file, all);
const cut = A.readAppendix(file);
assert.equal(cut.cut, true, 'past the cap is cut');
assert.equal(cut.chars, all.length, 'chars is the whole text, not the part sent');
assert.ok(cut.text.length <= A.APPEND_MAX, `${cut.text.length} chars`);
assert.ok(all.startsWith(cut.text), 'the start is taken, not the end');
assert.equal(all[cut.text.length], '\n', 'the cut falls on a whole line');
assert.equal(cut.text, lines.slice(0, cut.text.split('\n').length).join('\n'), 'no half line is kept');
// Exactly at the cap is not a cut; one character past it is.
const exact = 'x'.repeat(A.APPEND_MAX);
fs.writeFileSync(file, exact);
assert.deepEqual(A.readAppendix(file), { text: exact, chars: A.APPEND_MAX, cut: false }, 'just at the cap is whole');
fs.writeFileSync(file, `${exact}y`);
assert.deepEqual(A.readAppendix(file).cut, true, 'one character past the cap is cut');
// No line break in the first part (one long line): the cut is the cap itself, not a short piece.
const long = 'z'.repeat(A.APPEND_MAX + 50);
fs.writeFileSync(file, long);
assert.deepEqual(A.readAppendix(file), { text: 'z'.repeat(A.APPEND_MAX), chars: long.length, cut: true }, 'with no line to cut on, the cap is the cut');
// A line break very early (past none of the useful half): cut at the cap instead of throwing most of it away.
fs.writeFileSync(file, `a\n${'b'.repeat(A.APPEND_MAX + 50)}`);
assert.equal(A.readAppendix(file).text.length, A.APPEND_MAX, 'a line break in the first half is not a good cut');

// ---------- the block ----------
const block = A.appendixBlock({ text: 'Llámame Dani.', cut: false }, file);
assert.match(block, /^\nInstrucciones de /, 'it rides last, in a block of its own, after the prompt');
assert.match(block, /Instrucciones de /, 'the user reads it in Spanish');
assert.ok(block.includes(file), 'and it says which file to edit');
assert.match(block, /<append-system>\nLlámame Dani\.\n<\/append-system>/);
assert.ok(!/cut here/.test(block), 'a whole file is not said to be cut');
const cutBlock = A.appendixBlock(A.readAppendix(file), file);
assert.match(cutBlock, /…\(cortado aquí; lee el resto con read_file .*APPEND_SYSTEM\.md\)/, 'the cut is said, in Spanish, and where to read the rest');
assert.equal(A.appendixBlock({}, file), '', 'no text, no block');
// Nothing of the user's text is turned into markup: what they write is what the model reads, verbatim.
const verbatim = 'Si digo "${esto}" o `<tag>` no lo cambies.\n  Sangría tal cual.';
fs.writeFileSync(file, verbatim);
assert.ok(A.appendixBlock(A.readAppendix(file), file).includes(verbatim), 'the text goes in untouched');
console.log('appendix tests: passed');

// ---------- re-read for every request: an edit holds from the next turn ----------
fs.writeFileSync(file, 'Primero.');
assert.equal(A.readAppendix(file).text, 'Primero.');
fs.writeFileSync(file, 'Segundo.');
assert.equal(A.readAppendix(file).text, 'Segundo.', 'read again each time, never cached');
fs.rmSync(file);
assert.equal(A.appendixBlock(A.readAppendix(file), file), '', 'deleting it puts the prompt back where it was');
console.log('appendix (re-read) tests: passed');

// ---------- S4: the sidecar appends it last and only when there is one ----------
// The prompt itself is built in sidekick.mjs; this pins the two lines this point adds, and that the block rides after
// the second brain's, so with no APPEND_SYSTEM.md the string built there is the one built before.
const side = fs.readFileSync(fileURLToPath(new URL('../sidekick.mjs', import.meta.url)), 'utf8').split(/\r?\n/);
const imports = side.filter((l) => l.startsWith('import ') && l.includes('appendix'));
assert.deepEqual(imports, ["import { appendixBlock, appendixPath, readAppendix } from './appendix.mjs';"], 'the import sits beside datadir\'s');
const system = side.filter((l) => l.startsWith('const system = '));
assert.equal(system.length, 1);
assert.equal(system[0], "const system = () => { const file = appendixPath(); return (config.lite ? litePrompt() : `${stablePrompt()}\\n${RESPONSE_LANGUAGE}`) + secondBrainBlock(brain()) + appendixBlock(readAppendix(file), file); };",
  'the block goes last, after secondBrainBlock, with no separator added when there is no file');
assert.ok(!/\$\{\s*["'`][^"'`]*\$\{/.test(system[0]), 'no ${…} wrapped in a string, as prompt.test.mjs wants of every prompt line');
assert.equal(side.filter((l) => /appendix/i.test(l)).length, 2, 'sidekick.mjs changes only its import and that line');
