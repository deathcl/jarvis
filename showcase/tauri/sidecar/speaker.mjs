// Speaks replies with Fish Audio, Gemini or Supertonic (the user's pick) and hands the audio to the overlay
// ({ kind: 'speech' } messages).
// - Fish Audio: the model is the one the user picked (Drama 3, S2.1 Pro or S2.1 Pro Free) while the account has
//   credit, the free tier otherwise (checked when the key is set, at start and after a failure). If a reply's voice
//   fails before any audio, it's retried on the next model down from the pick, never a pricier one (Drama 3 → S2.1
//   Pro → free; S2.1 Pro → free; S2.1 Pro Free → nothing else) with everything said so far, and one that works is
//   kept from then on; if it fails after audio, the rest stays text only.
// - Each reply has its own id, so audio from one that was stopped can never play over the next.
// - Beats: when something slow starts (a web search, a page, the screen) and the model hasn't said anything,
//   a short line ("One sec.", "On it." and 32 more, picked at random) plays so it's never silent. They're made once
//   in the voice and kept, so they play instantly.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_VOICE, FISH_MODELS, FREE_MODEL, FishVoice, RATE, fishAccount } from './fish.mjs';
import { SupertonicVoice, SUPERTONIC_DEFAULT_VOICE, SUPERTONIC_SPEED } from './supertonicvoice.mjs';
import { PhononVoice, PHONON_TEMPERATURE, availableVoices as phononVoices } from './phononvoice.mjs';
import { cueFeel } from './speech.mjs';
import { GEMINI_DEFAULT_VOICE, GEMINI_MODEL, GEMINI_MODELS, GEMINI_PITCH, GEMINI_RATE, GeminiVoice, geminiAccount } from './gemini.mjs';

// The services that can speak. models: priciest first, the pick and the ones after it are tried in turn; pick:
// the one used until the user picks (else the first); freeModel: the one for an account with no credit; rate:
// the PCM's sample rate; warmDelay: how long a key, voice or model must stay put before its beats are made
// (a custom Fish voice id or one of Gemini's 30 voices can be tried and changed again; making 30 beats for each
// pick right away would open thirty sockets that compete with the voice the user is listening to).
export const PROVIDERS = {
  fish: { id: 'fish', name: 'Fish Audio', Voice: FishVoice, account: fishAccount, models: FISH_MODELS, freeModel: FREE_MODEL, rate: RATE, defaultVoice: DEFAULT_VOICE, warmDelay: 15_000 },
  gemini: { id: 'gemini', name: 'Gemini', Voice: GeminiVoice, account: geminiAccount, models: GEMINI_MODELS, pick: GEMINI_MODEL, freeModel: null, rate: GEMINI_RATE, play: Math.round(GEMINI_RATE * GEMINI_PITCH), defaultVoice: GEMINI_DEFAULT_VOICE, warmDelay: 15_000 },
};

// Silence trimmed from both ends (a little kept), so a beat starts the moment it plays.
export function trimSilence(pcm, rate) {
  const s = new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + (pcm.byteLength & ~1))), loud = 500, pad = Math.round(rate * 0.04);
  let a = 0, b = s.length - 1;
  while (a < s.length && Math.abs(s[a]) < loud) a++;
  if (a === s.length) return Buffer.from(s.buffer); // nothing loud in it: left as it is
  while (b > a && Math.abs(s[b]) < loud) b--;
  return Buffer.from(s.slice(Math.max(0, a - pad), Math.min(s.length, b + 1 + pad)).buffer);
}

// Keep the original list for the existing bundled PCM and its generator, not for new replies.
export const BEATS = [
  'One sec.', 'On it.', 'Hang on.', 'Hold on.', 'Got it.', 'Okay.', 'Sure.', 'Right.', 'Alright.', 'Gotcha.',
  'Checking.', "Let's see.", 'Sure thing.', 'Coming up.', 'Sec.', 'One moment.', 'Bear with.', 'Hmm, okay.', 'Got you.', 'Right, sec.',
  'Sure, sec.', 'Okay, sec.', 'Roger.', 'Yep.', 'Yep, sec.', 'Two secs.', 'Hold tight.', 'Mm-hmm.', 'Will do.', 'Righto.',
  'Moment.', 'Okay, checking.', 'Sure, checking.', 'Okie-dokie.',
];
// Spanish takes use the existing provider-voice cache; old English clips never match these phrases.
const SPANISH_BEATS = [
  'Un momento.', 'Enseguida.', 'Lo miro.', 'De acuerdo.', 'Entendido.', 'Claro.', 'A ver.', 'Ya reviso.',
  'Un segundo.', 'Ahora mismo.', 'Ya compruebo.', 'Sí, claro.', 'Veamos.', 'Lo reviso.', 'Sí, enseguida.',
  'Voy viendo.', 'Vamos allá.', 'Lo veo.', 'Ahora voy.', 'Dame tiempo.', 'Voy revisando.', 'Ahora reviso.',
  'Lo compruebo.', 'Ya voy.', 'En eso.', 'Aquí vamos.', 'Sí, voy.', 'Sí, reviso.', 'Lo verifico.', 'Voy allá.',
];
const RECENT = 8; // a beat isn't picked again until this many others have played
const PREWARM_MS = 20_000; // a socket opened ahead of a reply that nothing takes is closed after this
// The beats shipped with the app (beats/make.mjs), next to this file or the bundle: (voice, model) → Map of phrase →
// { rate, pcm } (base64), or null for a voice or model not recorded. The free tier reuses the S2.1 Pro takes:
// they were recorded on that model and are still instant, which is what a bridging phrase is for.
export function bundledBeats(dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'beats')) {
  let index = null;
  try { index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')); } catch { return () => null; }
  const sets = new Map();
  return (voice, model) => {
    const k = `${voice}:${model === FREE_MODEL ? 's2.1-pro' : model}`, set = index.sets?.[k];
    if (!set) return null;
    if (!sets.has(k)) {
      let all = null;
      try { all = fs.readFileSync(path.join(dir, set.file)); } catch {}
      sets.set(k, all && new Map(Object.entries(set.beats).map(([phrase, [at, n]]) => [phrase, { rate: index.rate, pcm: all.subarray(at, at + n).toString('base64') }])));
    }
    return sets.get(k);
  };
}

// What the overlay says when a reply's voice fails (onProblem's argument): the service's own reason when there is one.
export const voiceWhy = (message) => String(message ?? '').replace(/^(Gemini|Fish Audio):\s*/, '').replace(/[.\s]+$/, '');
export function voiceProblemText(what, name) {
  if (what === 'key') return `La clave de ${name} no funciona. Por ahora, responderé por escrito.`;
  const why = typeof what === 'string' ? voiceWhy(what) : '';
  return why ? `La voz no está disponible: ${why}. Por ahora, responderé por escrito.` : 'La voz no está disponible. Por ahora, responderé por escrito.';
}

// beatStore: { read(name), write(name, data) }, where beats made here are kept between runs (none: made again each run).
export function createSpeaker({ emit, onProblem = () => {}, log = () => {}, FishVoiceImpl = FishVoice, account = fishAccount, providers = {}, beatPhrases = SPANISH_BEATS, bundled = bundledBeats(), beatStore = null, SupertonicVoiceImpl = SupertonicVoice, PhononVoiceImpl = PhononVoice, phononVoiceDir = null, prewarmMs = PREWARM_MS }) {
  const all = { ...PROVIDERS, fish: { ...PROVIDERS.fish, Voice: FishVoiceImpl, account }, ...providers };
  let P = all.fish; // the service in use
  let key = null, voice = P.defaultVoice, pref = P.pick ?? P.models[0], model = pref, seq = 0, current = null, checking = null;
  // The model that last sent audio for this key and voice. A model this account can't reach fails once, after the
  // provider's own timeout, and only then falls back, so the next reply starts where the audio came from instead of
  // paying the same failed attempt again. Cleared when the key, voice, pick or service changes.
  let good = null;
  // What the account check last said about the credit (null: not asked yet).
  let credit = null;
  // The pick and the cheaper ones after it (models run from priciest to free).
  const chain = () => P.models.slice(Math.max(0, P.models.indexOf(pref)));
  // A reply that failed on m before any audio: the free tier when the account has no credit (twice at most), else the
  // next model down from the pick, never a pricier one. Picked, the free tier is the whole chain: its failure is
  // reported, never walked up to a paid model. null: nothing left to try.
  const retryAfter = (m, a, tried) => {
    const free = P.freeModel;
    if (free && free === pref) return null;
    if (free && a.ok && credit === false) return tried.filter((x) => x === free).length < 2 ? free : null;
    return chain().slice(chain().indexOf(m) + 1).find((x) => !tried.includes(x)) ?? null;
  };
  let beats = new Map(), recent = [], warming = null; // phrase → [base64 PCM], for the current key, voice and model
  let prewarmed = null; // Fish's socket opened ahead of a reply (prewarm), for the key, voice and model it was opened with
  // A random beat, not one of the last few: one that's already made if there is one, so it plays instantly.
  const shipped = () => bundled(voice, model);
  const ready = (p) => beats.has(p) || !!shipped()?.has(p);
  const pickBeat = () => {
    const fresh = beatPhrases.filter((p) => !recent.includes(p));
    const pool = [fresh.filter(ready), beatPhrases.filter(ready), fresh, beatPhrases].find((x) => x.length);
    const phrase = pool?.[Math.floor(Math.random() * pool.length)] ?? SPANISH_BEATS[0];
    recent = [...recent, phrase].slice(-Math.min(RECENT, Math.max(0, beatPhrases.length - 1)));
    return phrase;
  };

  // Make the beats once, one at a time (well under the services' concurrency limits), and keep them for next time.
  // Failures just leave a gap: that beat is then spoken live instead. Three in a row and it stops for now (no
  // credit, or too many requests): the next account check starts it again.
  function warm() {
    if (warming) return warming;
    const k = key, vo = voice, mo = model, p = P;
    const same = () => key === k && voice === vo && model === mo && P === p;
    const name = `${p.id}.${vo}.${mo}`.replace(/[^\w.-]/g, '_');
    const mine = warming = (async () => {
      if (p.warmDelay) await new Promise((r) => { setTimeout(r, p.warmDelay).unref?.(); });
      if (!same()) return;
      const kept = await Promise.resolve().then(() => beatStore?.read(name)).catch(() => null);
      if (!same()) return;
      for (const [phrase, pcm] of Object.entries(kept?.beats ?? {})) if (beatPhrases.includes(phrase) && typeof pcm === 'string' && !beats.has(phrase)) beats.set(phrase, [pcm]);
      let made = 0, failed = 0;
      for (const phrase of beatPhrases) {
        if (!same() || failed >= 3) break;
        if (beats.has(phrase) || bundled(vo, mo)?.has(phrase)) continue; // kept, or shipped with the app
        const chunks = await new Promise((done) => {
          const got = [];
          const v = new p.Voice({ key: k, voice: vo, model: mo, onAudio: (pcm) => got.push(Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)), onEnd: () => done(got), onError: () => done(null) }).open();
          v.say(phrase); v.end();
        });
        if (!chunks?.length) { failed++; continue; }
        failed = 0;
        if (same()) { beats.set(phrase, [trimSilence(Buffer.concat(chunks), p.rate).toString('base64')]); made++; }
      }
      if (made && same()) await Promise.resolve().then(() => beatStore?.write(name, { rate: p.rate, beats: Object.fromEntries([...beats].map(([phrase, c]) => [phrase, c.join('')])) })).catch(() => {});
    })().finally(() => {
      if (warming !== mine) return; // the service was changed: its own key starts this again
      warming = null;
      if (key && !same()) warm(); // the key, voice or model changed meanwhile: make the new one's
    });
    return mine;
  }

  // Returns the account check: { ok, credit } or { ok: false, reason: 'key' | 'network' }.
  async function check() {
    if (!key) return { ok: false, reason: 'key' };
    if (checking) return checking;
    const p = P;
    const mine = checking = p.account(key).then((a) => {
      if (P !== p) return a; // the service was changed while this was out: its answer is about the old one
      // No credit: the free tier. Credit again: back to the best model, else keep the paid one that worked.
      if (a.ok) credit = a.credit == null ? null : a.credit > 0.01;
      if (a.ok) model = credit === false && p.freeModel ? p.freeModel : startModel();
      log(`${p.id}_account`, { ok: a.ok, reason: a.reason, model });
      if (a.ok) warm();
      return a;
    }).finally(() => { if (checking === mine) checking = null; });
    return mine;
  }

  function stopAll() {
    if (current) { current.abort(); current = null; }
    emit({ kind: 'speech', stop: true });
  }

  let superOn = false, superVoice = SUPERTONIC_DEFAULT_VOICE, superSpeed = SUPERTONIC_SPEED, localVoice = null;
  // Both local voices are bundled and need no key. `localKind` says which one speaks; the panel's picker sets it.
  let localKind = 'phonon';
  const phononList = phononVoices(phononVoiceDir ?? undefined);
  let phononVoice = phononList[0]?.file ?? null, phononTemperature = PHONON_TEMPERATURE;
  function startLocal() {
    stopAll();
    const provider = localKind;
    const id = `s${++seq}`, said = [], t0 = Date.now();
    let heard = false, done = false, v = null, saidAt = 0;
    const finish = (whole = false) => {
      if (done) return;
      done = true;
      const chars = whole && heard ? said.join(' ').replace(/\[[^\]]*\]\s*/g, '').length : 0;
      emit({ kind: 'speech', id, end: true, ...(chars ? { chars } : {}) });
      if (current === me) { current = null; localVoice = null; }
    };
    const me = {
      id,
      say(s) { if (done) return; if (!saidAt) saidAt = Date.now(); said.push(s); v.say(s); },
      beat() { return false; },
      end() { if (!done) v.end(); },
      abort() { if (done) return; done = true; v?.abort(); if (current === me) { current = null; localVoice = null; } },
    };
    const onAudio = (pcm, rate) => {
      if (done) return;
      // `ms` counts from the reply's start, so it carries the model's time to the first sentence too. `fromSay` is
      // the voice's own number: from the sentence handed to it to the first audio. Only the second one measures TTS.
      if (!heard) { heard = true; log('speech_first_audio', { id, provider, ms: Date.now() - t0, fromSay: saidAt ? Date.now() - saidAt : null }); }
      emit({ kind: 'speech', id, rate, pcm: Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString('base64') });
    };
    const onError = (err) => {
      if (done) return;
      log('speech_error', { id, provider, heard: !!err.heard, reason: err.reason, message: err.message });
      if (!heard) onProblem({ provider, reason: err.reason ?? 'error', message: err.message });
      finish();
    };
    v = localKind === 'phonon'
      ? new PhononVoiceImpl({ voice: phononVoice, temperature: phononTemperature, onAudio, onEnd: () => finish(true), onError })
      : new SupertonicVoiceImpl({ voice: superVoice, speed: superSpeed, onAudio, onEnd: () => finish(true), onError });
    log('speech_start', { id, provider });
    v.open?.(); // opening costs a moment: do it while the model thinks
    localVoice = v;
    current = me;
    return me;
  }

  // The model a reply starts with: the one that last spoke, while the current pick still offers it, else the picked one.
  const startModel = () => (good && chain().includes(good) ? good : model);
  // Fish only: open the socket now, while the user is still talking, so the reply's first sentence doesn't wait for
  // the connection (0.4-1.4 s). The socket has placeholder callbacks until start() takes it; one nothing takes is
  // closed after prewarmMs.
  function prewarm() {
    if (superOn) return;
    if (!key || P.id !== 'fish') return;
    const w = prewarmed;
    if (w && w.key === key && w.voice === voice && w.model === model && w.p === P && w.v.state !== 'done') return;
    dropPrewarm();
    try {
      const m = startModel(); // the reply must start in this model, or the warm socket is dropped and opened again
      const v = new P.Voice({ key, voice, model: m, onAudio() {}, onEnd() {}, onError() {} }).open();
      const timer = setTimeout(dropPrewarm, prewarmMs);
      timer.unref?.();
      prewarmed = { key, voice, model: m, p: P, v, timer };
    } catch (e) { log('speech_prewarm_error', { message: e.message }); }
  }
  function dropPrewarm() {
    const w = prewarmed;
    if (!w) return;
    prewarmed = null;
    clearTimeout(w.timer);
    w.v.abort?.();
  }
  // The warm socket for a reply on model m, if it still matches the key, voice and model; otherwise it's closed.
  function takePrewarm(m) {
    const w = prewarmed;
    if (!w) return null;
    prewarmed = null;
    clearTimeout(w.timer);
    if (w.key !== key || w.voice !== voice || w.model !== m || w.p !== P || w.v.state === 'done') { w.v.abort?.(); return null; }
    return w.v;
  }

  /** A new reply's voice, its socket opening now. say(sentence) as they come, then end(). */
  function start() {
    if (superOn) return startLocal();
    if (!key) return null;
    stopAll();
    const id = `s${++seq}`, said = [];
    let ended = false, tries = 0, v = null, heard = false, done = false, beat = false, t0 = Date.now();
    const tried = []; // the models this reply opened a socket on, so none is opened twice
    // The face follows the voice: a sentence whose feeling differs from the last one's (speech.mjs cueFeel) is marked
    // with where it starts, in characters spoken so far (cues left out); the overlay times it by the audio played.
    let spoken = 0, feel = null;
    const mark = (s) => {
      const f = cueFeel(s);
      if (f !== feel) { feel = f; emit({ kind: 'speech', id, feel: f, at: spoken }); }
      spoken += s.replace(/\[[^\]]*\]\s*/g, '').length + 1;
    };
    const me = {
      id,
      say(s) { if (done) return; mark(s); said.push(s); v.say(s); },
      /** Something slow is starting: a short beat, unless it's already said something. */
      beat() {
        if (done || beat || said.length || heard) return false;
        beat = true;
        const phrase = pickBeat(), shippedBeat = shipped()?.get(phrase), chunks = beats.get(phrase);
        if (!shippedBeat && !chunks) { me.say(phrase); return true; }
        log('speech_beat', { id, ms: Date.now() - t0 });
        spoken += phrase.length + 1; // played ahead of the reply, so the feelings after it start later
        if (shippedBeat) emit({ kind: 'speech', id, rate: shippedBeat.rate, pcm: shippedBeat.pcm });
        else for (const pcm of chunks) emit({ kind: 'speech', id, rate: P.play ?? P.rate, pcm });
        return true;
      },
      end() { if (done || ended) return; ended = true; v.end(); },
      abort() { if (done) return; done = true; v?.abort(); if (current === me) current = null; },
      // The pick moved to another model while nothing of this reply has been heard: it goes on there from its start.
      rebind() {
        if (done || heard || tries !== 1) return false;
        v?.abort?.();
        connect(startModel());
        for (const s of said) v.say(s);
        if (ended) v.end();
        return true;
      },
      // Whether any of this reply has been heard yet (a socket is moved only before that).
      heard: () => heard,
    };
    // A reply that played to its end also says how much it said (without the voice cues), so the overlay can learn
    // how fast the voice talks and pace drawings to it.
    const finish = (whole = false) => {
      if (done) return;
      done = true;
      const chars = whole && heard ? said.join(' ').replace(/\[[^\]]*\]\s*/g, '').length : 0;
      emit({ kind: 'speech', id, end: true, ...(chars ? { chars } : {}) });
      if (current === me) current = null;
    };
    const connect = (m) => {
      tries++;
      tried.push(m);
      const cbs = {
        onAudio: (pcm) => {
          if (done) return;
          if (!heard) { heard = true; good = m; if (m !== model) model = m; log('speech_first_audio', { id, model: m, ms: Date.now() - t0 }); }
          emit({ kind: 'speech', id, rate: P.play ?? P.rate, pcm: Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString('base64') });
        },
        onEnd: () => finish(true),
        onError: async (err) => {
          if (done) return;
          log('speech_error', { id, model: m, heard: err.heard, message: err.message });
          if (!err.heard && !heard) {
            // Is it the key? Asked whether or not there's another model to try (Gemini has just the one).
            const a = await check();
            if (done) return;
            if (!a.ok && a.reason === 'key') { onProblem('key'); return finish(); }
            const next = retryAfter(m, a, tried);
            if (next) {
              log('speech_retry', { id, from: m, to: next });
              const retried = v;
              connect(next);
              for (const s of said) v.say(s);
              if (ended) v.end();
              retried.abort?.(); // the socket that failed is closed after the new one is open
              return;
            }
            onProblem(err.message);
          }
          finish();
        },
      };
      // The first try takes the socket opened ahead of the reply, if it's still the one this reply needs.
      const warm = tries === 1 ? takePrewarm(m) : null;
      if (warm?.rebind(cbs)) v = warm;
      else { warm?.abort?.(); v = new P.Voice({ key, voice, model: m, ...cbs }).open(); }
    };
    const first = startModel();
    log('speech_start', { id, model: first });
    connect(first);
    current = me;
    return me;
  }

  return {
    setKey(k) { if (superOn) return; if ((k || null) !== key) { beats = new Map(); dropPrewarm(); good = null; if (!k) stopAll(); } key = k || null; if (key) check(); },
    // The user's pick, the free tier included: picking it makes it the only model tried. Beats are remade in it; a
    // pick made with no credit stays on the free tier until there is some.
    setModel(m) {
      if (!P.models.includes(m) || m === pref) return;
      pref = m; beats = new Map(); good = null;
      if (m === P.freeModel || model !== P.freeModel) model = m;
      // A reply still in flight with nothing heard moves to the free tier it was just moved onto: still no word.
      if (m === P.freeModel && current && !current.heard()) { model = m; current.rebind(); }
      if (key) warm();
    },
    get pick() { return pref; },
    // One short line spoken with the key, voice and model now set, its audio thrown away: the account check only says
    // the key is real, not that the service will speak with it (Gemini refuses some regions; free allowances run out).
    // { ok: true } or { ok: false, status, message }.
    probe(text = 'Hi.') {
      if (superOn || !key) return Promise.resolve(superOn ? { ok: true } : { ok: false, status: null, message: 'no key' });
      return new Promise((done) => {
        const v = new P.Voice({ key, voice, model, onAudio: () => { v.abort(); done({ ok: true }); }, onEnd: () => done({ ok: true }), onError: (e) => done({ ok: false, status: e.status ?? null, message: e.message }) }).open();
        v.say(text); v.end();
      });
    },
    setVoice(v) { if ((v || P.defaultVoice) !== voice) { beats = new Map(); good = null; } voice = v || P.defaultVoice; if (key) warm(); },
    setSupertonicVoice(id) { superVoice = id; if (localVoice && localKind === 'supertonic') localVoice.voice = id; },
    setSupertonicSpeed(n) { superSpeed = n; if (localVoice && localKind === 'supertonic') localVoice.speed = n; },
    // Phonon's voice is a file, not a name: the checkpoint carries no voices of its own, the `.safetensors` do.
    phononVoices() { return phononList.map(({ id, file }) => ({ id, file })); },
    setPhononVoice(id) {
      const found = phononList.find((v) => v.id === id || v.file === id);
      if (!found) return false;
      phononVoice = found.file;
      if (localVoice && localKind === 'phonon') localVoice.voice = found.file;
      return true;
    },
    setPhononTemperature(n) {
      const t = Number(n);
      if (!Number.isFinite(t) || t <= 0) return false;
      phononTemperature = t;
      if (localVoice && localKind === 'phonon') localVoice.temperature = t;
      return true;
    },
    get phononVoice() { return phononList.find((v) => v.file === phononVoice)?.id ?? null; },
    // Fish Audio, Gemini, or a bundled local voice (Phonon or Supertonic). Starts clean: the key, voice and model
    // are the old service's, so set them again after.
    setProvider(id) {
      const p = all[id];
      dropPrewarm(); // a socket opened for the old service is never used for the new one
      if (id === 'phonon' || id === 'supertonic') {
        if (superOn && localKind === id) return;
        if (key || superOn) stopAll();
        localKind = id; superOn = true; key = null; checking = null; warming = null; beats = new Map();
        return;
      }
      if (!p || (p === P && !superOn)) return;
      if (key || superOn) stopAll();
      superOn = false; P = p; key = null; checking = null; warming = null; beats = new Map();
      voice = p.defaultVoice; pref = p.pick ?? p.models[0]; model = pref; good = null;
    },
    get provider() { return superOn ? localKind : P.id; },
    get ready() { return beats.size + beatPhrases.filter((p) => !beats.has(p) && shipped()?.has(p)).length; },
    get model() { return model; },
    get on() { return superOn || !!key; },
    check,
    start,
    prewarm,
    stop: stopAll,
  };
}
