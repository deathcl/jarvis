// Finding a skill among many (skillsearch.mjs): how well a query word fits a skill's word, what a search finds (one
// word near is enough, the fuller matches first), which skills a request is shown beside (the nearest by their words),
// and the tool that searches. The lists are made up here; the last part saves real skills in a temp HOME. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import os from 'node:os';
import path from 'node:path';

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-skillsearch-'));
process.env.HOME = HOME; process.env.USERPROFILE = HOME; delete process.env.JARVIS_DATA_DIR;
process.on('exit', () => fs.rmSync(HOME, { recursive: true, force: true }));
const S = await import('../skillsearch.mjs');

// How well a word fits another: the same word, a shared beginning (plurals, Spanish and English from one root), letters
// in order (as a finder is typed), nothing at all.
assert.equal(S.fit('video', 'video'), 1, 'the same word');
assert.ok(S.fit('videos', 'video') > 0.9 && S.fit('videos', 'video') < 1, 'a plural: nearly the same');
assert.ok(S.fit('transcribir', 'transcribe') >= 0.84, 'Spanish and English from one root: transcribir / transcribe');
const loose = S.fit('trc', 'transcribir');
assert.ok(loose >= 0.2 && loose <= 0.5, "letters in order, a few of them: a finder's weak match");
assert.ok(S.fit('trnscribir', 'transcribir') >= 0.6, 'letters in order, most of them in a run: a typo still fits');
assert.equal(S.fit('cura', 'curioso'), 0, 'three letters at the start of a seven-letter word prove nothing');
assert.equal(S.fit('tr', 'transcribir'), 0, 'two letters in order prove nothing');
assert.equal(S.fit('xablau', 'transcribir'), 0, 'nothing in common');
assert.deepEqual(S.queryWords('¿Cómo puedo transcribir un VÍDEO de YouTube?'), ['transcribir', 'video', 'youtube'], 'lower case, accents folded, each once, without the words that say nothing');
assert.deepEqual(S.queryWords('yo ya lo hice, no… versión 2'), ['hice', 'version'], 'stop words match once folded ("ya", "no"); one letter or digit is no word');
assert.deepEqual(S.queryWords('the a how to'), [], 'a query can be all noise, in English too');
assert.deepEqual(S.queryWords('de la que el en y a'), [], 'a query in Spanish can be all noise');
console.log('skill word fit tests: passed');

// A search and the short list, on made-up skills.
const skill = (slug, description, name) => ({ slug, name: name ?? slug, description });
const LIST = [
  skill('transcribir-video-whisper', 'Cuando quieren transcribir un vídeo local con faster-whisper en vez de la cola.', 'Transcribir vídeo'),
  skill('comentar-en-youtube', 'Cuando piden publicar un comentario en un vídeo de YouTube desde el navegador y confirmar que salió.', 'Comentar en YouTube'),
  skill('humanizar-texto', 'Humanizar un texto: quitar los tics de IA y devolverle la voz propia.', 'Humanizar texto'),
  skill('desplegar-kubernetes', 'Publicar un servicio en un clúster con kubectl y un plan para volver atrás.', 'Desplegar en Kubernetes'),
  skill('factura-semanal', 'Al hacer la factura del viernes en Numbers desde la hoja de horas.', 'Factura semanal'),
  skill('traspaso', 'Compactar la conversación actual en un documento de traspaso para otra sesión.', 'Traspaso'),
];
const names = (found) => found.map((s) => s.slug);
const find = (query, options) => S.searchSkills(query, { list: LIST, ...options });
const shown = (text, options) => S.pickSkills(text, { list: LIST, ...options });

assert.deepEqual(names(find('youtube')), ['comentar-en-youtube']);
assert.deepEqual(names(find('video')), ['transcribir-video-whisper', 'comentar-en-youtube'], 'a word in the name comes before the same word in a description');
assert.deepEqual(names(find('transcribir video')), ['transcribir-video-whisper', 'comentar-en-youtube'], 'both words fit: the name counts for more, so the fuller match comes first');
// A search takes a phrase: a word no skill has ("a texto") only fails to add to the score, and every word finds its own.
const phrase = names(find('transcribir un video de youtube'));
assert.equal(phrase[0], 'transcribir-video-whisper', 'the fullest match comes first');
assert.ok(phrase.includes('comentar-en-youtube'), 'a word that fits nothing else does not hide the rest');
assert.deepEqual(names(find('video kubernetes')), ['transcribir-video-whisper', 'desplegar-kubernetes', 'comentar-en-youtube'], 'each word finds the skills near it, the fuller matches first');
assert.deepEqual(names(find('de la')), [], 'nothing to go on');
assert.deepEqual(names(find('zzz')), [], 'nothing near');
assert.deepEqual(names(find('desplegar kubernetes', { limit: 1 })), ['desplegar-kubernetes'], 'at most limit');
const both = [skill('reglas-de-commit', 'Preguntar primero, un alcance por commit.', 'Reglas de commit'), skill('commit-por-alcance', 'Reglas de commit: preguntar primero.', 'Commit por alcance')];
assert.deepEqual(names(S.searchSkills('reglas', { list: both })), ['reglas-de-commit', 'commit-por-alcance'], 'a word in the name counts for more than the same word in a description');
const extra = { ...skill('alpha-extra', 'Del segundo cerebro.'), readonly: true };
assert.equal(S.searchSkills('alpha', { list: [extra] })[0]?.readonly, true, 'a second brain skill keeps its mark');
console.log('skill search tests: passed');

// Beside a request: one word near is enough (a request says much else), the score orders them, ten at most, and a
// description word that many skills share (texto, usar) does not list a skill by itself.
assert.deepEqual(names(shown('¿cómo puedo transcribir un vídeo de youtube?')), ['transcribir-video-whisper', 'comentar-en-youtube'], 'a request: the two about it, the nearer one first');
assert.deepEqual(shown('buenos días, ¿todo bien?'), [], 'small talk: no skill is on the subject');
assert.deepEqual(shown(''), [], 'nothing said');
const CROWD = [...LIST, ...Array.from({ length: 24 }, (_, i) => skill(`crowd-${i}`, `Usar esto para la tarea${i}: el texto va en el flujo.`))];
assert.ok(!names(S.pickSkills('usa el texto', { list: CROWD })).some((s) => s.startsWith('crowd-')), 'a description word many skills share does not list a skill by itself');
assert.deepEqual(names(S.pickSkills('humanizar texto', { list: CROWD })), ['humanizar-texto'], 'and one with the word in its name is still listed');
assert.equal(names(S.searchSkills('tarea7', { list: CROWD }))[0], 'crowd-7', 'but a search puts the one whose description has the word first');
const MANY = [...LIST, ...Array.from({ length: 1000 }, (_, i) => skill(`sintetica-skill-${String(i).padStart(4, '0')}`, `Skill sintética ${i}: un cómo hacer inventado sobre el tema ${i % 50}.`))];
assert.deepEqual(names(S.pickSkills('skill', { list: MANY })), MANY.slice(6, 16).map((s) => s.slug), 'ten at most beside a request; ones that match alike keep the order of the list (the newest first)');
assert.equal(S.searchSkills('skill', { list: MANY }).length, 10, 'ten by default in a search');
assert.equal(S.searchSkills('skill', { list: MANY, limit: 30 }).length, 30, 'thirty at most');
assert.equal(S.searchSkills('skill', { list: MANY, limit: 1 }).length, 1, 'limit');
// A pasted document as the query: only its first sixty words are looked at, so it costs no more than a sentence.
const pasted = `${Array.from({ length: 4000 }, (_, i) => `palabra${i}`).join(' ')} transcribir`;
const from = performance.now();
assert.deepEqual(find(pasted), [], 'a word at the end of a pasted document is not looked at');
const ms = performance.now() - from;
assert.ok(ms < 100, `a search through four thousand words took ${ms.toFixed(1)} ms`);
const many = performance.now();
for (let i = 0; i < 20; i++) S.searchSkills(`skill tema ${i}`, { list: MANY });
const each = (performance.now() - many) / 20;
assert.ok(each < 100, `a search among a thousand skills took ${each.toFixed(1)} ms`);
console.log(`skill short list tests: passed (a search among ${MANY.length} skills: ${each.toFixed(1)} ms)`);

// What is on disk now, with no restart: a skill saved a moment ago is found (the list comes from skills.mjs each time).
const K = await import('../skills.mjs');
await K.saveSkill({ name: 'Transcribir reuniones', description: 'Cuando quieren transcribir la grabación de una reunión.', steps: '1. Pasar whisper al archivo.' });
assert.deepEqual(names(S.searchSkills('transcribir reunion')), ['transcribir-reuniones'], 'reads the folder as it is now');

// The tool: what it returns, what it says when nothing is near, limit, and where a miss with use_skill points.
const { createTools } = await import('../tools.mjs');
const noop = async () => {};
const { tools } = createTools({ allowActions: false, ui: () => {}, ask: async () => false, openUrl: noop, onCommitments: noop, showList: noop, fmtWhen: String, commitmentsText: () => '', userName: 'Test', skills: { changed: () => {} } });
const search = tools.find((t) => t.name === 'search_skills');
assert.equal(await search.execute({ query: 'reunion' }), '1 skill is about "reunion" (use_skill reads one):\n- transcribir-reuniones: Cuando quieren transcribir la grabación de una reunión.', 'the skills that fit, one line each');
assert.equal(await search.execute({ query: 'zzz' }), 'No skill is about "zzz": try a word or two that say what it is about.', 'nothing near: how to try again');
for (let i = 0; i < 11; i++) await K.saveSkill({ name: `Cuaderno ${i}`, description: `Cuaderno número ${i}.`, steps: 'Abrirlo.' });
assert.equal((await search.execute({ query: 'cuaderno' })).split('\n').length, 1 + 10, 'ten by default');
assert.equal((await search.execute({ query: 'cuaderno', limit: 3 })).split('\n').length, 1 + 3, 'limit');
await assert.rejects(tools.find((t) => t.name === 'use_skill').execute({ name: 'no-such-skill' }, {}), /No skill called "no-such-skill"\. Search for one with search_skills\./, 'a miss points at the search');
console.log('search_skills tool tests: passed');

// The skills listed beside a request are the ones its words fit, not all of them (sidekick.mjs's skillsPart).
const side = fs.readFileSync(new URL('../sidekick.mjs', import.meta.url), 'utf8');
assert.match(side, /const skillsPart = \(context\) =>/, 'the live state lists the skills that fit the request');
assert.match(side, /pickSkills\(context, \{ list: all \}\)/, 'picked by the words of the request, out of every saved skill');
assert.match(side, /queryWords\(context\)\.length/, 'a request with nothing to match by words says so, and points at search_skills');
console.log('skill search tests: passed');
