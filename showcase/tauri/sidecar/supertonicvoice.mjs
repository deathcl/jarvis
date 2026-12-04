// Local Supertonic text-to-speech, adapted from the official Supertone Node helper.
// The runtime, voice style and models are loaded only when the first sentence is synthesized.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeSpanish } from './normalize-es.mjs';

export const SUPERTONIC_RATE = 44100;
// Pasos de flow-matching. Con 6 se oían palabras raras de vez en cuando; con 8 el usuario no encontró ninguna en
// sus pruebas, y es el valor que recomienda la demo oficial. Cuesta ~300 ms más por frase, y la voz sigue muy por
// debajo del tiempo real (RTF 0,20 frente a 0,14).
export const SUPERTONIC_STEPS = 8;
// Cuánta variación se permite en el ruido inicial. Se probó 0, 0,3 y 0,5 buscando estabilidad y fue al revés:
// con 0,3 la voz se vuelve robótica y con asma a mitad de frase, y sin temperatura pierde el acento. 0,7 es el
// único que suena natural. La estabilidad la da la SEMILLA, no bajar esto.
export const SUPERTONIC_TEMPERATURE = 0.7;
// Ritmo: el modelo acorta la duración en el predictor, no estira el audio, así que el tono no cambia. 1.2 es un
// 25 % más rápido que el natural; por encima de ~1.35 empieza a sonar atropellado.
export const SUPERTONIC_SPEED = 1.25;
export const SUPERTONIC_DEFAULT_VOICE = 'F3';
export const SUPERTONIC_VOICE_NAMES = { F1: 'Sarah', F2: 'Lily', F3: 'Jessica', F4: 'Olivia', F5: 'Emily', M1: 'Alex', M2: 'James', M3: 'Robert', M4: 'Sam', M5: 'Daniel' };

const HERE = path.dirname(fileURLToPath(import.meta.url));
// Instalados en la carpeta del usuario (supertonicmodel.mjs). En desarrollo, si aún no se copiaron, se usa el
// material del repo para no obligar a pasar por la instalación en cada prueba.
import { isInstalled, supertonicDir } from './supertonicmodel.mjs';
export function defaultModelDir(start = HERE) {
  if (process.env.JARVIS_SUPERTONIC_DIR) return process.env.JARVIS_SUPERTONIC_DIR;
  const installed = supertonicDir();
  if (isInstalled(installed)) return installed;
  let dir = path.resolve(start);
  for (let level = 0; level <= 6; level++) {
    const repo = path.join(dir, '.stsrc');
    if (fs.existsSync(path.join(repo, 'onnx', 'vocoder.onnx'))) return repo;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return installed;
}

// Use the same model directory as synthesis, including its environment override.
export function availableVoices(dir = defaultModelDir()) {
  try {
    return fs.readdirSync(path.join(dir, 'voice_styles'), { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
      .map((entry) => entry.name.slice(0, -5))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
}

function pcm16(wav) {
  const out = new Int16Array(wav.length);
  for (let i = 0; i < wav.length; i++) out[i] = Math.floor(Math.max(-1, Math.min(1, wav[i])) * 32767);
  return Buffer.from(out.buffer);
}

/**
 * A Supertonic request. Models and onnxruntime-node are not imported until the first non-empty sentence.
 * `synthesize` is injectable for the deterministic adapter tests; production follows the official helper.
 */
export class SupertonicVoice {
  constructor({ modelDir = defaultModelDir(), voice = SUPERTONIC_DEFAULT_VOICE, speed = SUPERTONIC_SPEED, temperature = SUPERTONIC_TEMPERATURE, onAudio, onEnd, onError, synthesize } = {}) {
    Object.assign(this, { modelDir, voice, speed, temperature, onAudio, onEnd, onError, synthesize });
    this.queue = [];
    this.pending = '';
    this.state = 'new';
    this.ending = false;
    this.running = false;
    this.heard = false;
    this.started = false;
  }

  open() { if (this.state === 'new') this.state = 'open'; return this; }

  say(text) {
    if (this.state === 'done' || this.ending) return;
    // Sin normalizar aquí: SpeechText trocea antes de llegar, y "2,5" llegaría como "2" y "5". Se normaliza al
    // sintetizar, cuando el trozo ya está completo.
    const t = String(text ?? '').replace(/\[[^\]]*\]/g, ' ');
    if (!t.trim() && !t.includes('\n')) return;
    if (this.state === 'new') this.open();
    // SpeechText emits trimmed chunks, so restore the word boundary between them.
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
    this.state = 'done'; this.queue.length = 0; this.pending = '';
  }

  drain(all) {
    // Keep whole sentences together until the target is reached; only an oversized
    // sentence must be cut, preferably at a word boundary, never at a comma.
    this.pending = this.pending.replace(/\s+/g, ' ').trim();
    while (this.pending) {
      const boundaries = [...this.pending.matchAll(/[.!?…]+["'”’\])]*(?=\s|$)/g)]
        .map((m) => m.index + m[0].length);
      const eligible = boundaries.filter((n) => n <= 1000);
      // UNA frase por trozo, siempre. Con dos frases juntas el modelo dice solo la primera y descarta el resto
      // (medido: "Claro que sí. Ahora lo miro." dura 1,25 s frente a 2,30 s con coma: falta la segunda frase).
      // El agrupado a ~100 solo se usa cuando no hay ninguna frontera de frase.
      // Una frase por trozo: con dos, el modelo dice solo la primera y descarta el resto. Si aún no hay ninguna
      // frontera, se espera más texto (o se vacía al terminar, más abajo).
      let cut = eligible[0] ?? 0;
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
      this.enqueue(normalizeSpanish(this.pending.slice(0, cut)));
      this.pending = this.pending.slice(cut).trimStart();
    }
  }

  enqueue(text) {
    const t = text.replace(/\s+/g, ' ').trim();
    if (t) { this.started = true; this.queue.push(t); }
  }

  async pump() {
    if (this.running || this.state === 'done') return;
    const text = this.queue.shift();
    if (text == null) { if (this.ending) this.finish(); return; }
    this.running = true;
    try {
      const result = await (this.synthesize ? this.synthesize(text, this) : this.render(text));
      if (this.state !== 'done') {
        const pcm = Buffer.from(result.pcm.buffer, result.pcm.byteOffset ?? 0, result.pcm.byteLength ?? result.pcm.length);
        if (pcm.length % 2 || !pcm.length) throw new Error('Supertonic returned invalid PCM16 audio');
        const rate = result.rate || SUPERTONIC_RATE;
        // Pausa entre frases: con 0,5 s se sentía un hueco largo entre punto y punto. 0,15 basta para separarlas sin
        // que parezca que se fue.
        const audio = this.heard ? Buffer.concat([Buffer.alloc(Math.floor(rate * 0.15) * 2), pcm]) : pcm;
        this.heard = true;
        this.onAudio?.(audio, rate);
      }
    } catch (e) {
      if (this.state !== 'done') { this.state = 'done'; this.onError?.(e); return; }
    } finally {
      this.running = false;
      if (this.state !== 'done') this.pump();
    }
  }

  finish() { if (this.state === 'done') return; this.state = 'done'; this.onEnd?.(); }

  async render(text) {
    // A non-literal dynamic import remains external to the bundle, and is never evaluated at startup.
    const voice = this.voice, speed = this.speed;
    const runtime = 'onnxruntime-node';
    const ort = await import(runtime);
    const dir = path.resolve(this.modelDir);
    let promise = engines.get(dir);
    if (!promise) {
      promise = (async () => {
        const { loadTextToSpeech, loadVoiceStyle } = officialHelper(ort);
        const tts = await loadTextToSpeech(path.join(dir, 'onnx'));
        return { tts, loadVoiceStyle, styles: new Map() };
      })();
      engines.set(dir, promise);
      promise.catch(() => { if (engines.get(dir) === promise) engines.delete(dir); });
    }
    const engine = await promise;
    if (!engine.styles.has(voice)) engine.styles.set(voice, engine.loadVoiceStyle([path.join(dir, 'voice_styles', voice + '.json')]));
    // Semilla derivada del texto: la misma frase suena igual en cada pasada, así un fallo es reproducible en vez
    // de aparecer al azar, y una frase que suena bien sigue sonando bien.
    let seed = 0;
    for (let i = 0; i < text.length; i++) seed = (seed * 31 + text.charCodeAt(i)) | 0;
    engine.tts.setNoise(this.temperature, seed);
    // Los pasos se pueden subir sin tocar código: JARVIS_SUPERTONIC_STEPS=12 para la máxima calidad (más lento).
    const steps = Math.max(4, Number(process.env.JARVIS_SUPERTONIC_STEPS) || SUPERTONIC_STEPS);
    const result = await engine.tts._infer([text], ['es'], engine.styles.get(voice), steps, speed);
    return { rate: engine.tts.sampleRate, pcm: pcm16(result.wav) };
  }
}

const engines = new Map();

// Adapted from Supertone’s official Node helper: processor, ONNX inference, styles and text chunking.
function officialHelper(ort) {
const AVAILABLE_LANGS = ["en", "ko", "ja", "ar", "bg", "cs", "da", "de", "el", "es", "et", "fi", "fr", "hi", "hr", "hu", "id", "it", "lt", "lv", "nl", "pl", "pt", "ro", "ru", "sk", "sl", "sv", "tr", "uk", "vi", "na"];

/**
 * Unicode text processor
 */
class UnicodeProcessor {
    constructor(unicodeIndexerJsonPath) {
        this.indexer = JSON.parse(fs.readFileSync(unicodeIndexerJsonPath, 'utf8'));
    }

    _preprocessText(text, lang) {
        // TODO: Need advanced normalizer for better performance
        text = text.normalize('NFKD');

        // Remove emojis (wide Unicode range)
        const emojiPattern = /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}]+/gu;
        text = text.replace(emojiPattern, '');

        // Replace various dashes and symbols
        const replacements = {
            '–': '-',
            '‑': '-',
            '—': '-',
            '_': ' ',
            '\u201C': '"',  // left double quote "
            '\u201D': '"',  // right double quote "
            '\u2018': "'",  // left single quote '
            '\u2019': "'",  // right single quote '
            '´': "'",
            '`': "'",
            '[': ' ',
            ']': ' ',
            '|': ' ',
            '/': ' ',
            '#': ' ',
            '→': ' ',
            '←': ' ',
        };
        for (const [k, v] of Object.entries(replacements)) {
            text = text.replaceAll(k, v);
        }

        // Remove special symbols
        text = text.replace(/[♥☆♡©\\]/g, '');

        // Replace known expressions
        const exprReplacements = {
            '@': ' at ',
            'e.g.,': 'for example, ',
            'i.e.,': 'that is, ',
        };
        for (const [k, v] of Object.entries(exprReplacements)) {
            text = text.replaceAll(k, v);
        }

        // Fix spacing around punctuation
        text = text.replace(/ ,/g, ',');
        text = text.replace(/ \./g, '.');
        text = text.replace(/ !/g, '!');
        text = text.replace(/ \?/g, '?');
        text = text.replace(/ ;/g, ';');
        text = text.replace(/ :/g, ':');
        text = text.replace(/ '/g, "'");

        // Remove duplicate quotes
        while (text.includes('""')) {
            text = text.replace('""', '"');
        }
        while (text.includes("''")) {
            text = text.replace("''", "'");
        }
        while (text.includes('``')) {
            text = text.replace('``', '`');
        }

        // Remove extra spaces
        text = text.replace(/\s+/g, ' ').trim();

        // If text doesn't end with punctuation, quotes, or closing brackets, add a period
        if (!/[.!?;:,'\"')\]}…。」』】〉》›»]$/.test(text)) {
            text += '.';
        }

        // Validate language
        if (!AVAILABLE_LANGS.includes(lang)) {
            throw new Error(`Invalid language: ${lang}. Available: ${AVAILABLE_LANGS.join(', ')}`);
        }
        
        // Wrap text with language tags
        text = `<${lang}>` + text + `</${lang}>`;

        return text;
    }

    _textToUnicodeValues(text) {
        return Array.from(text).map(char => char.charCodeAt(0));
    }

    _getTextMask(textIdsLengths) {
        return lengthToMask(textIdsLengths);
    }

    call(textList, langList) {
        const processedTexts = textList.map((t, i) => this._preprocessText(t, langList[i]));
        const textIdsLengths = processedTexts.map(t => t.length);
        const maxLen = Math.max(...textIdsLengths);
        
        const textIds = [];
        for (let i = 0; i < processedTexts.length; i++) {
            const row = new Array(maxLen).fill(0);
            const unicodeVals = this._textToUnicodeValues(processedTexts[i]);
            for (let j = 0; j < unicodeVals.length; j++) {
                row[j] = this.indexer[unicodeVals[j]];
            }
            textIds.push(row);
        }
        
        const textMask = this._getTextMask(textIdsLengths);
        return { textIds, textMask };
    }
}

/**
 * Style class
 */
class Style {
    constructor(styleTtlOnnx, styleDpOnnx) {
        this.ttl = styleTtlOnnx;
        this.dp = styleDpOnnx;
    }
}

/**
 * TextToSpeech class
 */
class TextToSpeech {
    constructor(cfgs, textProcessor, dpOrt, textEncOrt, vectorEstOrt, vocoderOrt) {
        this.cfgs = cfgs;
        this.textProcessor = textProcessor;
        // Ruido con semilla y temperatura. El ejemplo de Supertone usa Math.random() puro: la MISMA frase daba
        // audios distintos en cada pasada (medido: 5 de 5 hashes diferentes), y de vez en cuando se comía sílabas.
        // Con semilla el resultado es reproducible, y la temperatura decide cuánta variación se permite.
        this.temperature = 0.7;
        this.seed = 0;
        this.rng = () => 0.5;
        this.setNoise(0.7, 0);
        this.dpOrt = dpOrt;
        this.textEncOrt = textEncOrt;
        this.vectorEstOrt = vectorEstOrt;
        this.vocoderOrt = vocoderOrt;
        this.sampleRate = cfgs.ae.sample_rate;
        this.baseChunkSize = cfgs.ae.base_chunk_size;
        this.chunkCompressFactor = cfgs.ttl.chunk_compress_factor;
        this.ldim = cfgs.ttl.latent_dim;
    }

    /** Fija la temperatura y la semilla del ruido. La semilla sale del texto: la misma frase suena igual siempre. */
    setNoise(temperature, seed) {
        this.temperature = Math.max(0, Number(temperature) || 0);
        this.seed = Number(seed) | 0;
        let a = this.seed >>> 0;
        this.rng = () => {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    sampleNoisyLatent(duration) {
        const wavLenMax = Math.max(...duration) * this.sampleRate;
        const wavLengths = duration.map(d => Math.floor(d * this.sampleRate));
        const chunkSize = this.baseChunkSize * this.chunkCompressFactor;
        const latentLen = Math.floor((wavLenMax + chunkSize - 1) / chunkSize);
        const latentDim = this.ldim * this.chunkCompressFactor;

        // Generate random noise
        const noisyLatent = [];
        for (let b = 0; b < duration.length; b++) {
            const batch = [];
            for (let d = 0; d < latentDim; d++) {
                const row = [];
                for (let t = 0; t < latentLen; t++) {
                    // Box-Muller transform for normal distribution
                    // Add epsilon to avoid log(0)
                    const eps = 1e-10;
                    const u1 = Math.max(eps, this.rng());
                    const u2 = this.rng();
                    // Ruido escalado por la temperatura: el ejemplo de Supertone usa Math.random() puro, así que
                    // cada pasada da un audio distinto y a veces se come sílabas. Menos temperatura, más estable.
                    const randNormal = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2) * this.temperature;
                    row.push(randNormal);
                }
                batch.push(row);
            }
            noisyLatent.push(batch);
        }

        const latentMask = getLatentMask(wavLengths, this.baseChunkSize, this.chunkCompressFactor);
        
        // Apply mask
        for (let b = 0; b < noisyLatent.length; b++) {
            for (let d = 0; d < noisyLatent[b].length; d++) {
                for (let t = 0; t < noisyLatent[b][d].length; t++) {
                    noisyLatent[b][d][t] *= latentMask[b][0][t];
                }
            }
        }

        return { noisyLatent, latentMask };
    }

    async _infer(textList, langList, style, totalStep, speed = 1.05) {
        if (textList.length !== style.ttl.dims[0]) {
            throw new Error('Number of texts must match number of style vectors');
        }
        const bsz = textList.length;
        const { textIds, textMask } = this.textProcessor.call(textList, langList);
        const textIdsShape = [bsz, textIds[0].length];
        const textMaskShape = [bsz, 1, textMask[0][0].length];
        
        const textMaskTensor = arrayToTensor(textMask, textMaskShape);
        
        const dpResult = await this.dpOrt.run({
            text_ids: intArrayToTensor(textIds, textIdsShape),
            style_dp: style.dp,
            text_mask: textMaskTensor
        });
        
        const durOnnx = Array.from(dpResult.duration.data);
        
        // Apply speed factor to duration
        for (let i = 0; i < durOnnx.length; i++) {
            durOnnx[i] /= speed;
        }
        
        const textEncResult = await this.textEncOrt.run({
            text_ids: intArrayToTensor(textIds, textIdsShape),
            style_ttl: style.ttl,
            text_mask: textMaskTensor
        });
        
        const textEmbTensor = textEncResult.text_emb;

        let { noisyLatent, latentMask } = this.sampleNoisyLatent(durOnnx);
        const latentShape = [bsz, noisyLatent[0].length, noisyLatent[0][0].length];
        const latentMaskShape = [bsz, 1, latentMask[0][0].length];
        
        const latentMaskTensor = arrayToTensor(latentMask, latentMaskShape);
        
        const totalStepArray = new Array(bsz).fill(totalStep);
        const scalarShape = [bsz];
        const totalStepTensor = arrayToTensor(totalStepArray, scalarShape);

        for (let step = 0; step < totalStep; step++) {
            const currentStepArray = new Array(bsz).fill(step);

            const vectorEstResult = await this.vectorEstOrt.run({
                noisy_latent: arrayToTensor(noisyLatent, latentShape),
                text_emb: textEmbTensor,
                style_ttl: style.ttl,
                text_mask: textMaskTensor,
                latent_mask: latentMaskTensor,
                total_step: totalStepTensor,
                current_step: arrayToTensor(currentStepArray, scalarShape)
            });

            const denoisedLatent = Array.from(vectorEstResult.denoised_latent.data);

            // Update latent with the denoised output
            let idx = 0;
            for (let b = 0; b < noisyLatent.length; b++) {
                for (let d = 0; d < noisyLatent[b].length; d++) {
                    for (let t = 0; t < noisyLatent[b][d].length; t++) {
                        noisyLatent[b][d][t] = denoisedLatent[idx++];
                    }
                }
            }
        }

        const vocoderResult = await this.vocoderOrt.run({
            latent: arrayToTensor(noisyLatent, latentShape)
        });

        const wav = Array.from(vocoderResult.wav_tts.data);
        return { wav, duration: durOnnx };
    }

    async call(text, lang, style, totalStep, speed = 1.05, silenceDuration = 0.3) {
        if (style.ttl.dims[0] !== 1) {
            throw new Error('Single speaker text to speech only supports single style');
        }
        const maxLen = (lang === 'ko' || lang === 'ja') ? 120 : 300;
        const textList = chunkText(text, maxLen);
        let wavCat = null;
        let durCat = 0;
        
        for (const chunk of textList) {
            const { wav, duration } = await this._infer([chunk], [lang], style, totalStep, speed);
            
            if (wavCat === null) {
                wavCat = wav;
                durCat = duration[0];
            } else {
                const silenceLen = Math.floor(silenceDuration * this.sampleRate);
                const silence = new Array(silenceLen).fill(0);
                wavCat = [...wavCat, ...silence, ...wav];
                durCat += duration[0] + silenceDuration;
            }
        }
        
        return { wav: wavCat, duration: [durCat] };
    }

    async batch(textList, langList, style, totalStep, speed = 1.05) {
        return await this._infer(textList, langList, style, totalStep, speed);
    }
}

/**
 * Convert lengths to binary mask
 */
function lengthToMask(lengths, maxLen = null) {
    maxLen = maxLen || Math.max(...lengths);
    const mask = [];
    for (let i = 0; i < lengths.length; i++) {
        const row = [];
        for (let j = 0; j < maxLen; j++) {
            row.push(j < lengths[i] ? 1.0 : 0.0);
        }
        mask.push([row]); // [B, 1, maxLen]
    }
    return mask;
}

/**
 * Get latent mask from wav lengths
 */
function getLatentMask(wavLengths, baseChunkSize, chunkCompressFactor) {
    const latentSize = baseChunkSize * chunkCompressFactor;
    const latentLengths = wavLengths.map(len => 
        Math.floor((len + latentSize - 1) / latentSize)
    );
    return lengthToMask(latentLengths);
}

/**
 * Load ONNX model
 */
async function loadOnnx(onnxPath, opts) {
    return await ort.InferenceSession.create(onnxPath, opts);
}

/**
 * Load all ONNX models for TTS
 */
async function loadOnnxAll(onnxDir, opts) {
    const dpPath = path.join(onnxDir, 'duration_predictor.onnx');
    const textEncPath = path.join(onnxDir, 'text_encoder.onnx');
    const vectorEstPath = path.join(onnxDir, 'vector_estimator.onnx');
    const vocoderPath = path.join(onnxDir, 'vocoder.onnx');

    const [dpOrt, textEncOrt, vectorEstOrt, vocoderOrt] = await Promise.all([
        loadOnnx(dpPath, opts),
        loadOnnx(textEncPath, opts),
        loadOnnx(vectorEstPath, opts),
        loadOnnx(vocoderPath, opts)
    ]);

    return { dpOrt, textEncOrt, vectorEstOrt, vocoderOrt };
}

/**
 * Load configuration
 */
function loadCfgs(onnxDir) {
    const cfgPath = path.join(onnxDir, 'tts.json');
    const cfgs = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    return cfgs;
}

/**
 * Load text processor
 */
function loadTextProcessor(onnxDir) {
    const unicodeIndexerPath = path.join(onnxDir, 'unicode_indexer.json');
    const textProcessor = new UnicodeProcessor(unicodeIndexerPath);
    return textProcessor;
}

/**
 * Load voice style from JSON file
 */
function loadVoiceStyle(voiceStylePaths, verbose = false) {
    const bsz = voiceStylePaths.length;
    
    // Read first file to get dimensions
    const firstStyle = JSON.parse(fs.readFileSync(voiceStylePaths[0], 'utf8'));
    const ttlDims = firstStyle.style_ttl.dims;
    const dpDims = firstStyle.style_dp.dims;
    
    const ttlDim1 = ttlDims[1];
    const ttlDim2 = ttlDims[2];
    const dpDim1 = dpDims[1];
    const dpDim2 = dpDims[2];
    
    // Pre-allocate arrays with full batch size
    const ttlSize = bsz * ttlDim1 * ttlDim2;
    const dpSize = bsz * dpDim1 * dpDim2;
    const ttlFlat = new Float32Array(ttlSize);
    const dpFlat = new Float32Array(dpSize);
    
    // Fill in the data
    for (let i = 0; i < bsz; i++) {
        const voiceStyle = JSON.parse(fs.readFileSync(voiceStylePaths[i], 'utf8'));
        
        const ttlData = voiceStyle.style_ttl.data.flat(Infinity);
        const ttlOffset = i * ttlDim1 * ttlDim2;
        ttlFlat.set(ttlData, ttlOffset);
        
        const dpData = voiceStyle.style_dp.data.flat(Infinity);
        const dpOffset = i * dpDim1 * dpDim2;
        dpFlat.set(dpData, dpOffset);
    }
    
    const ttlStyle = new ort.Tensor('float32', ttlFlat, [bsz, ttlDim1, ttlDim2]);
    const dpStyle = new ort.Tensor('float32', dpFlat, [bsz, dpDim1, dpDim2]);
    
    if (verbose) {
        console.log(`Loaded ${bsz} voice styles`);
    }
    
    return new Style(ttlStyle, dpStyle);
}

/**
 * Load text to speech components
 */
async function loadTextToSpeech(onnxDir, useGpu = false) {
    const opts = {};
    if (useGpu) {
        throw new Error('GPU mode is not supported yet');
    } else {
        // CPU inference.
    }
    
    const cfgs = loadCfgs(onnxDir);
    const { dpOrt, textEncOrt, vectorEstOrt, vocoderOrt } = await loadOnnxAll(onnxDir, opts);
    const textProcessor = loadTextProcessor(onnxDir);
    const textToSpeech = new TextToSpeech(cfgs, textProcessor, dpOrt, textEncOrt, vectorEstOrt, vocoderOrt);
    
    return textToSpeech;
}

/**
 * Convert 3D array to ONNX tensor
 */
function arrayToTensor(array, dims) {
    // Flatten the array
    const flat = array.flat(Infinity);
    return new ort.Tensor('float32', Float32Array.from(flat), dims);
}

/**
 * Convert 2D int array to ONNX tensor
 */
function intArrayToTensor(array, dims) {
    const flat = array.flat(Infinity);
    return new ort.Tensor('int64', BigInt64Array.from(flat.map(x => BigInt(x))), dims);
}


function chunkText(text, maxLen = 300) {
    if (typeof text !== 'string') {
        throw new Error(`chunkText expects a string, got ${typeof text}`);
    }
    
    // Split by paragraph (two or more newlines)
    const paragraphs = text.trim().split(/\n\s*\n+/).filter(p => p.trim());
    
    const chunks = [];
    
    for (let paragraph of paragraphs) {
        paragraph = paragraph.trim();
        if (!paragraph) continue;
        
        // Split by sentence boundaries (period, question mark, exclamation mark followed by space)
        // But exclude common abbreviations like Mr., Mrs., Dr., etc. and single capital letters like F.
        const sentences = paragraph.split(/(?<!Mr\.|Mrs\.|Ms\.|Dr\.|Prof\.|Sr\.|Jr\.|Ph\.D\.|etc\.|e\.g\.|i\.e\.|vs\.|Inc\.|Ltd\.|Co\.|Corp\.|St\.|Ave\.|Blvd\.)(?<!\b[A-Z]\.)(?<=[.!?])\s+/);
        
        let currentChunk = "";
        
        for (let sentence of sentences) {
            if (currentChunk.length + sentence.length + 1 <= maxLen) {
                currentChunk += (currentChunk ? " " : "") + sentence;
            } else {
                if (currentChunk) {
                    chunks.push(currentChunk.trim());
                }
                currentChunk = sentence;
            }
        }
        
        if (currentChunk) {
            chunks.push(currentChunk.trim());
        }
    }
    
    return chunks;
}

return { loadTextToSpeech, loadVoiceStyle };
}
