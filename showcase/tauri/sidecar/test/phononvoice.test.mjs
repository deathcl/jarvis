// The local voice, Phonon (Gradium), driven through its WebAssembly build in-process. The npm package's main
// entry needs a Web Worker, which Node does not have; these checks run against the `./raw` entry that
// `phononvoice.mjs` uses.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PhononVoice, PHONON_RATE, availableVoices, defaultModelDir, defaultVoiceDir, isCheckpoint, phononOnce } from '../phononvoice.mjs';

const dir = defaultModelDir();
const voices = availableVoices();
const voice = voices[0]?.file;

assert.ok(isCheckpoint(dir), `no Phonon checkpoint at ${dir}`);
assert.ok(voices.length > 0, `no voice files in ${defaultVoiceDir()}`);

// The checkpoint speaks at 24 kHz mono; a different rate would play back at the wrong speed.
assert.equal(PHONON_RATE, 24000);

const first = await phononOnce('Lo apunto junto con lo de las comas.', { modelDir: dir, voice });
assert.ok(first.pcm.length > 0, 'phononOnce returned no audio');
assert.equal(first.rate, PHONON_RATE);
assert.equal(first.pcm.length % 2, 0, 'PCM16 must be a whole number of samples');
const seconds = first.pcm.length / 2 / PHONON_RATE;
assert.ok(seconds > 0.5 && seconds < 6, `implausible duration for one short sentence: ${seconds.toFixed(2)} s`);
// Silence would also satisfy the length check, so require real signal.
const samples = [];
for (let i = 0; i < first.pcm.length; i += 2) samples.push(first.pcm.readInt16LE(i));
const peak = Math.max(...samples.map(Math.abs));
assert.ok(peak > 1000, `audio is silence or near it (peak ${peak})`);
const nonzero = samples.filter((v) => Math.abs(v) > 100).length / samples.length;
assert.ok(nonzero > 0.2, `audio is mostly silence (${(nonzero * 100).toFixed(1)} % above threshold)`);

// The seed is fixed, so the same text must give byte-identical audio: a deterministic failure can be
// diagnosed instead of blamed on chance.
const again = await phononOnce('Lo apunto junto con lo de las comas.', { modelDir: dir, voice });
assert.ok(again.pcm.equals(first.pcm), 'the same text produced different audio');

// A different text must produce different audio, or the text is not reaching the model.
const other = await phononOnce('Vale, lo miro y te digo en un momento.', { modelDir: dir, voice });
assert.ok(!other.pcm.equals(first.pcm), 'different text produced identical audio');

// Streaming: frames arrive through onAudio, one sentence per chunk, and onEnd closes the stream.
{
  const chunks = [];
  let ended = false;
  let error = null;
  const v = new PhononVoice({ modelDir: dir, voice, onAudio: (pcm, rate) => chunks.push({ pcm, rate }), onEnd: () => (ended = true), onError: (e) => (error = e) });
  v.say('Hola. ');
  v.say('Estoy lista.');
  v.end();
  const started = Date.now();
  while (!ended && !error && Date.now() - started < 60_000) await new Promise((r) => setTimeout(r, 50));
  assert.equal(error, null, `PhononVoice failed: ${error?.message}`);
  assert.ok(ended, 'onEnd never fired');
  assert.ok(chunks.length >= 2, `expected audio from both sentences, got ${chunks.length} chunk(s)`);
  for (const c of chunks) {
    assert.equal(c.rate, PHONON_RATE);
    assert.equal(c.pcm.length % 2, 0);
  }
  const total = chunks.reduce((n, c) => n + c.pcm.length, 0) / 2 / PHONON_RATE;
  assert.ok(total > 0.5, `streamed too little audio: ${total.toFixed(2)} s`);
}

// A missing voice must fail loudly rather than speak with whatever index 0 happens to be.
{
  let error = null;
  const v = new PhononVoice({ modelDir: dir, voice: path.join(defaultVoiceDir(), 'no-such-voice.safetensors'), onError: (e) => (error = e) });
  v.say('Hola.');
  v.end();
  const started = Date.now();
  while (!error && Date.now() - started < 20_000) await new Promise((r) => setTimeout(r, 50));
  assert.ok(error, 'a missing voice file did not raise an error');
}

// abort() must stop the stream and never call onEnd.
{
  let ended = false;
  let audio = 0;
  const v = new PhononVoice({ modelDir: dir, voice, onAudio: () => audio++, onEnd: () => (ended = true) });
  v.say('Esto es una frase larga que no debería terminar de sonar nunca del todo.');
  v.abort();
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(ended, false, 'abort() still called onEnd');
}

console.log(`phononvoice: modelo ${path.basename(dir)}, ${voices.length} voces, ${seconds.toFixed(2)} s de audio por frase`);
