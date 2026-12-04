import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { SupertonicVoice, availableVoices } from '../supertonicvoice.mjs';
import { createSpeaker } from '../speaker.mjs';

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
  v.say('One.'); v.say('Two.'); v.end();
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
  } else console.log('supertonic real-model check: skipped (assets not present)');
}
console.log('supertonicvoice tests: passed');
