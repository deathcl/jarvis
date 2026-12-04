import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { SupertonicVoice, availableVoices } from '../supertonicvoice.mjs';
import * as voiceModule from '../supertonicvoice.mjs';
import { installSupertonic, supertonicDir, SUPERTONIC } from '../supertonicmodel.mjs';
import { createSpeaker } from '../speaker.mjs';
import { SpeechText } from '../speech.mjs';
import vm from 'node:vm';

for (const file of [new URL('../supertonicvoice.mjs', import.meta.url), new URL(import.meta.url)]) {
  assert.equal(fs.readFileSync(file, 'utf8').includes('\r'), false, `${file.pathname} must use LF`);
}

// Real-model measurements use the same settings as the app, when assets are available.
{
  const modelDir = voiceModule.defaultModelDir();
  if (fs.existsSync(path.join(modelDir, 'onnx', 'vocoder.onnx'))) {
    const model = new SupertonicVoice({ modelDir });
    const withComma = await model.render('Hola, María, ya tengo el informe preparado.');
    const withoutComma = await model.render('Hola María ya tengo el informe preparado.');
    const duration = (audio) => (audio.pcm.length / 2 / audio.rate * 1000).toFixed(2);
    console.log(`supertonic comma duration: with=${duration(withComma)} ms; without=${duration(withoutComma)} ms`);
    const start = performance.now();
    let firstAudio;
    await new Promise((resolve, reject) => {
      const v = new SupertonicVoice({ modelDir, onAudio: () => { if (firstAudio === undefined) firstAudio = performance.now() - start; }, onEnd: resolve, onError: reject }).open();
      v.say('Claro.');
      setTimeout(() => { v.say('Ya lo tengo preparado.'); v.end(); }, 600);
    });
    console.log(`supertonic first audio after short sentence (warm, next text at 600 ms): ${firstAudio.toFixed(2)} ms`);
  } else console.log('supertonic comma and first-audio measurements: skipped (model assets not present)');
}

// UNA frase por trozo, siempre: con dos frases juntas el modelo dice solo la primera y descarta el resto
// (medido: "Claro que sí. Ahora lo miro." duraba 1,25 s frente a 2,30 s con coma).
{
  const texts = [];
  const v = new SupertonicVoice({ synthesize: async (text) => { texts.push(text); return { pcm: Buffer.from([1, 0]) }; } }).open();
  v.say('Claro.');
  assert.deepEqual(texts, ['Claro.'], 'la primera sale en cuanto está completa');
  await new Promise((r) => setImmediate(r));
  v.say('Otra frase, con coma.');
  v.say('Una frase adicional.');
  v.end();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(texts, ['Claro.', 'Otra frase, con coma.', 'Una frase adicional.'], 'cada frase va en su trozo');
}

// Resolve from nested development bundles, preferring an override and a verified installation.
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-supertonic-resolution-'));
  const oldLocal = process.env.LOCALAPPDATA, oldOverride = process.env.JARVIS_SUPERTONIC_DIR;
  try {
    process.env.LOCALAPPDATA = dir;
    delete process.env.JARVIS_SUPERTONIC_DIR;
    const repo = path.join(dir, 'repo'), models = path.join(repo, '.stsrc');
    const nested = path.join(repo, 'src-tauri', 'target', 'debug', 'sidecar');
    for (const sub of ['onnx', 'voice_styles']) fs.mkdirSync(path.join(models, sub), { recursive: true });
    for (const file of SUPERTONIC.onnx) fs.writeFileSync(path.join(models, 'onnx', file), 'model');
    for (const file of SUPERTONIC.voices) fs.writeFileSync(path.join(models, 'voice_styles', file), '{}');
    assert.equal(typeof voiceModule.defaultModelDir, 'function');
    assert.equal(voiceModule.defaultModelDir(nested), models);
    assert.equal(voiceModule.defaultModelDir(path.join(dir, 'missing')), supertonicDir());
    const override = path.join(dir, 'override');
    process.env.JARVIS_SUPERTONIC_DIR = override;
    assert.equal(voiceModule.defaultModelDir(nested), override);
    assert.equal(new SupertonicVoice().modelDir, override);
    assert.deepEqual(availableVoices(), []);
    delete process.env.JARVIS_SUPERTONIC_DIR;
    assert.equal((await installSupertonic(models)).ok, true);
    assert.equal(voiceModule.defaultModelDir(nested), supertonicDir());
    process.env.JARVIS_SUPERTONIC_DIR = override;
    assert.equal(voiceModule.defaultModelDir(nested), override);
  } finally {
    if (oldLocal === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = oldLocal;
    if (oldOverride === undefined) delete process.env.JARVIS_SUPERTONIC_DIR; else process.env.JARVIS_SUPERTONIC_DIR = oldOverride;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// Voice styles are discovered afresh, including new IDs, in natural order.
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-supertonic-voices-'));
  try {
    fs.mkdirSync(path.join(dir, 'voice_styles'));
    assert.deepEqual(availableVoices(dir), []);
    for (const id of ['M10', 'F10', 'M2', 'F2', 'F1', 'M1']) fs.writeFileSync(path.join(dir, 'voice_styles', `${id}.json`), '{}');
    fs.writeFileSync(path.join(dir, 'voice_styles', 'ignored.txt'), '');
    assert.deepEqual(availableVoices(dir), ['F1', 'F2', 'F10', 'M1', 'M2', 'M10']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

// Numbers are normalized before the voice divides text into synthesis chunks.
{
  const texts = [];
  const v = new SupertonicVoice({ synthesize: async (text) => { texts.push(text); return { pcm: Buffer.from([1, 0]) }; } }).open();
  v.say('El proceso usa 512 MB de RAM y tarda 2,5 segundos.'); v.end();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(texts, ['El proceso usa quinientos doce megas de erre a eme y tarda dos coma cinco segundos.']);
  assert.ok(texts.every((text) => !/\d/.test(text)));
}

// The real SpeechText route preserves a complete sentence containing a comma.
{
  const texts = [], emitted = [];
  const v = new SupertonicVoice({ synthesize: async (text) => { texts.push(text); return { pcm: Buffer.from([1, 0]) }; } }).open();
  const speech = new SpeechText((s) => { emitted.push(s); v.say(s); });
  for (const part of ['Ya está el diagrama', ' en pantalla, con', ' las flechas marcadas.', ' Si quieres te', ' lo explico.']) speech.push(part);
  speech.flush(); v.end();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(emitted, ['Ya está el diagrama en pantalla, con las flechas marcadas.', 'Si quieres te lo explico.']);
  assert.deepEqual(texts, emitted);
  assert.equal(texts.join(' '), emitted.join(' '));
}

// An early SpeechText clause and a comma after 150 characters never cut a sentence.
{
  const texts = [];
  const v = new SupertonicVoice({ synthesize: async (text) => { texts.push(text); return { pcm: Buffer.from([1, 0]) }; } }).open();
  const speech = new SpeechText((s) => v.say(s), { early: true });
  speech.push('Esta frase empieza con suficientes palabras para cortar pronto,');
  speech.push(' y termina aquí. '); speech.flush(); v.end();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(texts, ['Esta frase empieza con suficientes palabras para cortar pronto, y termina aquí.']);

  const long = 'palabra '.repeat(19).trim() + ', resto de la frase.';
  const other = [];
  const w = new SupertonicVoice({ synthesize: async (text) => { other.push(text); return { pcm: Buffer.from([1, 0]) }; } }).open();
  w.say(long); w.end(); await new Promise((r) => setImmediate(r));
  assert.deepEqual(other, [long]);
}

// The first short sentence streams immediately; end flushes subsequent pending text.
{
  const texts = [], audio = [];
  let ended = 0;
  const v = new SupertonicVoice({ speed: 1.1, synthesize: async (text, voice) => { texts.push([text, voice.speed]); return { pcm: Buffer.from([1, 0]), rate: 8 }; }, onAudio: (pcm) => audio.push(pcm), onEnd: () => ended++ }).open();
  v.say('Sí.'); v.say('Vale.'); assert.deepEqual(texts, [['Sí.', 1.1]]);
  v.end(); await new Promise((r) => setImmediate(r));
  assert.deepEqual(texts, [['Sí.', 1.1], ['Vale.', 1.1]]); assert.equal(audio.length, 2); assert.equal(ended, 1);
  const discarded = new SupertonicVoice({ synthesize: async (text) => { texts.push([text]); return { pcm: Buffer.from([1, 0]) }; } }).open();
  discarded.say('sin terminar'); discarded.abort(); discarded.end();
  await new Promise((r) => setImmediate(r)); assert.equal(texts.length, 2);
}

// Long input is bounded and consecutive chunks are separated by a short PCM silence (0,15 s: half a second felt like a gap).
{
  const texts = [], audio = [];
  const input = 'palabra '.repeat(300).trim() + '.';
  const v = new SupertonicVoice({ speed: 1.15, synthesize: async (text, voice) => { texts.push(text); assert.equal(voice.speed, 1.15); return { pcm: Buffer.from([1, 0]), rate: 8 }; }, onAudio: (pcm, rate) => audio.push({ pcm: [...pcm], rate }) }).open();
  v.say(input); v.end();
  await new Promise((r) => setImmediate(r));
  assert.ok(texts.length > 1); assert.ok(texts.every((t) => t.length <= 1000));
  assert.equal(texts.join(' '), input);
  // 0,15 s a 8 Hz = 1,2 muestras -> 1 muestra = 2 bytes de silencio a esta tasa de prueba.
  assert.deepEqual(audio.flatMap((a) => a.pcm), texts.flatMap((_, i) => i ? [...Array(2).fill(0), 1, 0] : [1, 0]));
  assert.ok(audio.every((a) => a.rate === 8));
  const unbroken = 'a'.repeat(2001), pieces = [];
  const w = new SupertonicVoice({ synthesize: async (text) => { pieces.push(text); return { pcm: Buffer.from([1, 0]) }; } }).open();
  w.say(unbroken); w.end(); await new Promise((r) => setImmediate(r));
  assert.deepEqual(pieces.map((s) => s.length), [1000, 1000, 1]); assert.equal(pieces.join(''), unbroken);
}

// Completed chunks of approximately 100 characters stream before end and remain serial.
{
  const texts = [], resolvers = [], audio = [];
  let ended = 0;
  const v = new SupertonicVoice({ synthesize: (text) => { texts.push(text); return new Promise((resolve) => resolvers.push(resolve)); }, onAudio: (pcm) => audio.push(pcm), onEnd: () => ended++ }).open();
  const first = 'Una frase larga sin coma que debe llegar al modelo completa y sin esperar al final de toda la respuesta.';
  v.say(first); assert.deepEqual(texts, [first]);
  v.say('Otra.'); v.end(); assert.equal(texts.length, 1);
  resolvers[0]({ pcm: Buffer.from([1, 0]) }); await new Promise((r) => setImmediate(r));
  assert.deepEqual(texts, [first, 'Otra.']);
  resolvers[1]({ pcm: Buffer.from([2, 0]) }); await new Promise((r) => setImmediate(r));
  assert.equal(ended, 1); assert.ok(audio.length >= 2);
}

// Exercise the actual Supertonic settings subtree and its input/change handlers.
{
  const js = fs.readFileSync(new URL('../../../panel/panel.js', import.meta.url), 'utf8');
  const start = js.indexOf("tts === 'supertonic' ? el('div', { className: 'reveal'");
  const end = js.indexOf(') : null,', start) + ') : null'.length;
  assert.ok(start >= 0 && end > start);
  const calls = [];
  const el = (tag, props, ...children) => ({ tag, ...props, children });
  const tree = vm.runInNewContext(js.slice(start, end), { tts: 'supertonic', state: { supertonicSpeed: 1.25 }, el, act: (s) => calls.push(s) });
  const label = tree.children.find((c) => c.tag === 'p' && c.textContent.startsWith('Velocidad:'));
  const input = tree.children.find((c) => c.tag === 'input');
  assert.equal(label.textContent, 'Velocidad: 1.25×');
  input.on.input({ target: { value: '1.35', previousElementSibling: label } });
  assert.equal(label.textContent, 'Velocidad: 1.35×');
  input.on.change({ target: { value: '1.35' } });
  assert.deepEqual(calls, ['supertonicspeed:1.35']);
}

// Empty replies do not import the runtime or try to load a nonexistent model.
{
  let ended = 0, errors = 0;
  const v = new SupertonicVoice({ modelDir: path.join(import.meta.dirname, 'missing-model'), onEnd: () => ended++, onError: () => errors++ }).open();
  v.say('  '); v.end();
  await new Promise((r) => setImmediate(r));
  assert.equal(ended, 1); assert.equal(errors, 0);
}

// Opening alone is lazy. Queue sentences in order; abort suppresses later output.
{
  let loads = 0, resolve;
  const audio = [], errors = [];
  let ended = 0;
  const synthesize = (text) => { loads++; return new Promise((r) => { resolve = () => r({ rate: 44100, pcm: Buffer.from([1, 0]) }); }); };
  const v = new SupertonicVoice({ synthesize, onAudio: (pcm, rate) => audio.push({ pcm: [...pcm], rate }), onEnd: () => ended++, onError: (e) => errors.push(e) }).open();
  assert.equal(loads, 0);
  v.say('One sentence long enough to start synthesis without waiting until the end of this reply, preserving streaming.');
  v.say('Two.'); v.end();
  assert.equal(loads, 1);
  resolve(); await new Promise((r) => setImmediate(r));
  assert.deepEqual(audio, [{ pcm: [1, 0], rate: 44100 }]); assert.equal(loads, 2);
  v.abort(); resolve(); await new Promise((r) => setImmediate(r));
  assert.equal(audio.length, 1); assert.equal(ended, 0); assert.equal(errors.length, 0);
}

// A keyless local provider emits speech, and stops on a provider switch.
{
  const emitted = [];
  class FakeVoice {
    constructor(cbs) { this.cbs = cbs; }
    open() { return this; }
    say() { this.cbs.onAudio(Buffer.from([1, 0]), 44100); }
    end() { this.cbs.onEnd(); }
    abort() {}
  }
  const s = createSpeaker({ emit: (m) => emitted.push(m), SupertonicVoiceImpl: FakeVoice });
  s.setProvider('supertonic');
  assert.equal(s.provider, 'supertonic'); assert.equal(s.on, true);
  const reply = s.start(); reply.say('Hola.'); reply.end();
  assert.ok(emitted.some((m) => m.rate === 44100 && m.pcm === 'AQA='));
  assert.ok(emitted.some((m) => m.end));
  s.setProvider('fish'); assert.equal(s.provider, 'fish'); assert.equal(s.on, false);
}

// Real models are intentionally untracked; exercise the full path when the local assets exist.
{
  const modelDir = path.resolve(import.meta.dirname, '../../../../.stsrc');
  if (fs.existsSync(path.join(modelDir, 'onnx', 'vocoder.onnx'))) {
    const start = performance.now(), chunks = [];
    await new Promise((resolve, reject) => {
      const v = new SupertonicVoice({ modelDir, onAudio: (pcm, rate) => chunks.push({ pcm, rate, ms: performance.now() - start }), onEnd: resolve, onError: reject }).open();
      v.say('Hola, ¿cómo estás?'); v.end();
    });
    assert.equal(chunks.length, 1); assert.equal(chunks[0].rate, 44100);
    assert.ok(Buffer.isBuffer(chunks[0].pcm)); assert.ok(chunks[0].pcm.length > 0); assert.equal(chunks[0].pcm.length % 2, 0);
    assert.ok(chunks[0].pcm.some((b) => b !== 0));
    console.log(`supertonic first audio (cold, Hola, ¿cómo estás?): ${chunks[0].ms.toFixed(0)} ms; ${chunks[0].pcm.length} bytes`);
    const measure = async (parts) => {
      const audio = [], start = performance.now();
      await new Promise((resolve, reject) => {
        const v = new SupertonicVoice({ modelDir, onAudio: (pcm, rate) => audio.push({ bytes: pcm.length, rate, firstMs: performance.now() - start }), onEnd: resolve, onError: reject }).open();
        for (const part of parts) v.say(part);
        v.end();
      });
      return { duration: audio.reduce((sum, c) => sum + c.bytes / 2 / c.rate * 1000, 0), firstMs: audio[0].firstMs, chunks: audio.length };
    };
    const sample = 'El proceso usa 512 MB de RAM y tarda 2,5 segundos';
    const model = new SupertonicVoice({ modelDir });
    const raw = await model.render(sample);
    const normalized = await measure([sample]);
    console.log(`supertonic comparación: crudo=${(raw.pcm.length / 2 / raw.rate).toFixed(3)} s; normalizado=${(normalized.duration / 1000).toFixed(3)} s`);
    const whole = await measure(['Hola, soy Lucy. Estoy lista para ayudarte.']);
    const startRoute = performance.now(), route = [];
    await new Promise((resolve, reject) => {
      const v = new SupertonicVoice({ modelDir, onAudio: (pcm, rate) => route.push({ bytes: pcm.length, rate, firstMs: performance.now() - startRoute }), onEnd: resolve, onError: reject }).open();
      const speech = new SpeechText((s) => v.say(s));
      for (const part of ['Hola, soy Lucy.', ' Estoy lista', ' para ayudarte.']) speech.push(part);
      speech.flush(); v.end();
    });
    const duration = route.reduce((sum, c) => sum + c.bytes / 2 / c.rate * 1000, 0);
    assert.equal(whole.chunks, 2); assert.equal(route.length, 2); assert.equal(duration, whole.duration);
    console.log(`supertonic real audio: whole=${whole.duration.toFixed(2)} ms, SpeechText=${duration.toFixed(2)} ms; first audio warm: whole=${whole.firstMs.toFixed(0)} ms, SpeechText=${route[0].firstMs.toFixed(0)} ms`);
  } else console.log('supertonic real-model check: skipped (assets not present)');
}
console.log('supertonicvoice tests: passed');
