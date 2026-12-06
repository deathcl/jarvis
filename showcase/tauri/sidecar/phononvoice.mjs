// Phonon (Gradium) as a local voice. The npm package's main entry drives a Web Worker, which Node does not
// have, so this uses its `./raw` entry: the WebAssembly module loaded in-process. Measured on the Spanish
// checkpoint: 487 ms to load the model once, then 61-124 ms to the first audio and RTF 0.33, deterministic
// for a given text because the seed is fixed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** The checkpoint is trained at 24 kHz mono; every frame the model emits is at this rate. */
export const PHONON_RATE = 24000;
/** Sampling temperature. The CLI's own default, and what the desktop command uses. */
export const PHONON_TEMPERATURE = 0.3;
/** The seed the Rust, Python and JS runtimes all use when none is given: same text, same audio. */
export const PHONON_SEED = 4242424242424242n;
export const PHONON_LANG = 'es';
export const PHONON_QUANT = 'q8';

/** Files a checkpoint folder must hold for the model to load. */
export const PHONON_FILES = ['model.q8.gguf', 'tokenizer.json', 'config.json'];

/** Walks up from this module looking for a checkpoint folder, so dev runs need no configuration. */
export function defaultModelDir(start = HERE) {
  const env = process.env.JARVIS_PHONON_DIR;
  if (env) return env;
  const local = process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Jarvis', 'models', 'phonon');
  if (local && isCheckpoint(local)) return local;
  let dir = path.resolve(start);
  for (let i = 0; i < 8; i++) {
    const candidate = path.join(dir, '.phsrc');
    if (isCheckpoint(candidate)) return candidate;
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return local || path.join(start, '.phsrc');
}

export function isCheckpoint(dir) {
  try {
    return PHONON_FILES.every((f) => fs.statSync(path.join(dir, f)).size > 0);
  } catch {
    return false;
  }
}

/** The voice files shipped beside the app, or in `voces/`. Returns `{ id, file }` per `.safetensors`. */
export function availableVoices(dir = defaultVoiceDir()) {
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.safetensors'))
      .sort()
      .map((f) => ({ id: f.replace(/\.safetensors$/, ''), file: path.join(dir, f) }));
  } catch {
    return [];
  }
}

export function defaultVoiceDir(start = HERE) {
  const env = process.env.JARVIS_PHONON_VOICES;
  if (env) return env;
  // Beside the checkpoint, which is where the installer leaves them: one folder to look in, not two.
  const modelDir = defaultModelDir(start);
  if (fs.existsSync(path.join(modelDir, 'voices'))) return path.join(modelDir, 'voices');
  let dir = path.resolve(start);
  for (let i = 0; i < 8; i++) {
    const candidate = path.join(dir, 'voces');
    if (fs.existsSync(candidate)) return candidate;
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return path.join(modelDir, 'voices');
}

function pcm16(frames) {
  const n = frames.length;
  const out = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const v = frames[i];
    out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round((v < -1 ? -1 : v > 1 ? 1 : v) * 32767))), i * 2);
  }
  return out;
}

/** Loads the WebAssembly module once per process: `initSync` is not re-entrant. */
let wasmPromise = null;
function loadWasm() {
  if (!wasmPromise) {
    wasmPromise = (async () => {
      // A non-literal dynamic import stays external to the bundle and is never evaluated at startup, so a
      // missing package degrades to "no local voice" instead of crashing the sidecar.
      const runtime = 'phonon-tts/raw';
      const mod = await import(runtime);
      const wasmFile = new URL('./node_modules/phonon-tts/wasm/phonon_tts_bg.wasm', import.meta.url);
      let bytes;
      try {
        bytes = fs.readFileSync(fileURLToPath(wasmFile));
      } catch {
        const { createRequire } = await import('node:module');
        const req = createRequire(import.meta.url);
        bytes = fs.readFileSync(path.join(path.dirname(req.resolve('phonon-tts/package.json')), 'wasm', 'phonon_tts_bg.wasm'));
      }
      mod.initSync({ module: bytes });
      return mod;
    })();
    wasmPromise.catch(() => {
      wasmPromise = null;
    });
  }
  return wasmPromise;
}

const models = new Map();

/** Loads a checkpoint once per folder, and registers each voice file once per model. */
async function engine(modelDir) {
  const dir = path.resolve(modelDir);
  let promise = models.get(dir);
  if (!promise) {
    promise = (async () => {
      const { Model } = await loadWasm();
      const read = (f) => new Uint8Array(fs.readFileSync(path.join(dir, f)));
      const model = await Model.load(read('model.q8.gguf'), read('tokenizer.json'), read('config.json'), PHONON_QUANT, PHONON_LANG, 'default', null, 'cpu');
      return { model, rate: model.sample_rate(), voices: new Map() };
    })();
    models.set(dir, promise);
    promise.catch(() => {
      if (models.get(dir) === promise) models.delete(dir);
    });
  }
  return promise;
}

export class PhononVoice {
  constructor({ modelDir = defaultModelDir(), voice = null, temperature = PHONON_TEMPERATURE, seed = PHONON_SEED, onAudio, onEnd, onError, synthesize, pauseMs = 150 } = {}) {
    Object.assign(this, { modelDir, voice, temperature, seed, onAudio, onEnd, onError, synthesize, pauseMs });
    this.queue = [];
    this.pending = '';
    this.state = 'new';
    this.ending = false;
    this.running = false;
    this.heard = false;
    this.started = false;
  }

  open() {
    if (this.state === 'new') this.state = 'open';
    return this;
  }

  say(text) {
    if (this.state === 'done' || this.ending) return;
    // No normalizeSpanish here: the checkpoint normalizes on its own (`rewrites: 'default'` covers numbers,
    // currency, codes, emails, urls, abbreviations and local dates), and doing it twice would speak the
    // spelled-out form twice.
    const t = String(text ?? '').replace(/\[[^\]]*\]/g, ' ');
    if (!t.trim() && !t.includes('\n')) return;
    if (this.state === 'new') this.open();
    if (this.pending && t && !/\s$/.test(this.pending) && !/^\s|^[.,!?…:]/.test(t)) this.pending += ' ';
    this.pending += t;
    this.drain(false);
    this.pump();
  }

  end() {
    if (this.state === 'done' || this.ending) return;
    this.ending = true;
    this.drain(true);
    if (!this.queue.length && !this.running) return this.finish();
    this.pump();
  }

  abort() {
    if (this.state === 'done') return;
    this.state = 'done';
    this.queue.length = 0;
    this.pending = '';
  }

  drain(all) {
    this.pending = this.pending.replace(/\s+/g, ' ').trim();
    while (this.pending) {
      const boundaries = [...this.pending.matchAll(/[.!?…]+["'”’\])]*(?=\s|$)/g)].map((m) => m.index + m[0].length);
      // One sentence per chunk, for the same reason Supertonic needed it: given two sentences the model speaks
      // the first and drops the rest.
      let cut = boundaries.filter((n) => n <= 1000)[0] ?? 0;
      if (!cut && this.pending.length > 1000) {
        cut = boundaries.filter((n) => n <= 1000).at(-1);
        if (!cut) {
          cut = this.pending.lastIndexOf(' ', 1000);
          if (cut <= 0) cut = 1000;
          if (/[\uD800-\uDBFF]/.test(this.pending[cut - 1]) && /[\uDC00-\uDFFF]/.test(this.pending[cut])) cut--;
        }
      }
      if (!cut && all) cut = this.pending.length;
      if (!cut) break;
      this.enqueue(this.pending.slice(0, cut));
      this.pending = this.pending.slice(cut).trimStart();
    }
  }

  enqueue(text) {
    const t = text.replace(/\s+/g, ' ').trim();
    if (t) {
      this.started = true;
      this.queue.push(t);
    }
  }

  async pump() {
    if (this.running || this.state === 'done') return;
    const text = this.queue.shift();
    if (text == null) {
      if (this.ending) this.finish();
      return;
    }
    this.running = true;
    try {
      await (this.synthesize ? this.synthesize(text, this) : this.render(text));
    } catch (e) {
      if (this.state !== 'done') {
        this.state = 'done';
        this.onError?.(e);
        return;
      }
    } finally {
      this.running = false;
      if (this.state !== 'done') this.pump();
    }
  }

  finish() {
    if (this.state === 'done') return;
    this.state = 'done';
    this.onEnd?.();
  }

  async render(text) {
    const engineRef = await engine(this.modelDir);
    if (!engineRef.voices.has(this.voice)) {
      const file = this.voice && fs.existsSync(this.voice) ? this.voice : null;
      if (!file) throw new Error('Phonon has no voice to speak with');
      engineRef.voices.set(this.voice, engineRef.model.add_voice(new Uint8Array(fs.readFileSync(file))));
    }
    const index = engineRef.voices.get(this.voice);
    const rate = engineRef.rate || PHONON_RATE;
    const model = engineRef.model;
    const total = model.start_generation(index, text, this.temperature, BigInt(this.seed));
    let emitted = false;
    for (let i = 0; i < total; i++) {
      if (this.state === 'done') return;
      if (model.next_chunk() === undefined) break;
      for (;;) {
        if (this.state === 'done') return;
        const frames = await model.generation_step();
        if (frames === undefined) break;
        // Frames stream out as they are generated, so sound starts at ~100 ms instead of after the whole
        // sentence is ready.
        const pcm = pcm16(frames);
        if (!pcm.length) continue;
        if (!emitted && this.heard && this.pauseMs > 0) {
          this.onAudio?.(Buffer.alloc(Math.floor((rate * this.pauseMs) / 1000) * 2), rate);
        }
        emitted = true;
        this.heard = true;
        this.onAudio?.(pcm, rate);
      }
    }
  }
}

/** Loads the model and speaks one sentence, for checks and for the first-audio measurement. */
export async function phononOnce(text, { modelDir = defaultModelDir(), voice, temperature = PHONON_TEMPERATURE, seed = PHONON_SEED } = {}) {
  const engineRef = await engine(modelDir);
  const file = voice && fs.existsSync(voice) ? voice : voice ? path.join(defaultVoiceDir(), `${voice}.safetensors`) : null;
  if (!file) throw new Error('Phonon has no voice to speak with');
  if (!engineRef.voices.has(file)) engineRef.voices.set(file, engineRef.model.add_voice(new Uint8Array(fs.readFileSync(file))));
  const index = engineRef.voices.get(file);
  const rate = engineRef.rate || PHONON_RATE;
  const frames = [];
  const total = engineRef.model.start_generation(index, text, temperature, BigInt(seed));
  for (let i = 0; i < total; i++) {
    if (engineRef.model.next_chunk() === undefined) break;
    for (;;) {
      const step = await engineRef.model.generation_step();
      if (step === undefined) break;
      for (const v of step) frames.push(v);
    }
  }
  return { pcm: pcm16(frames), rate };
}
