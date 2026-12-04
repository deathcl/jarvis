// Los modelos de Supertonic viajan CON la app (382 MB), no se descargan: una descarga en tiempo de ejecución
// añade que el servidor siga sirviendo esa revisión, y ya nos costó un 401 en otra voz.
//
// Al primer arranque se copian del paquete a %LOCALAPPDATA%\Jarvis\models\supertonic, junto al modelo de voz.
// La marca ready.json se escribe solo cuando la copia terminó y los tamaños cuadran: sin ella, el proveedor
// no se anuncia como listo y la voz cae a otra en vez de fallar a medias.
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { dataPaths } from './datadir.mjs';

export const SUPERTONIC = {
  id: 'supertonic',
  // Todo lo que viaja en el paquete, relativo a la carpeta de modelos de origen.
  onnx: ['duration_predictor.onnx', 'text_encoder.onnx', 'vector_estimator.onnx', 'vocoder.onnx', 'tts.json', 'unicode_indexer.json'],
  voices: ['F1.json', 'F2.json', 'F3.json', 'F4.json', 'F5.json', 'M1.json', 'M2.json', 'M3.json', 'M4.json', 'M5.json'],
};

const READY = 'ready.json';

/** Dónde viven: la misma raíz que el modelo de voz. */
export function supertonicDir() {
  const root = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Jarvis') : dataPaths().dir;
  return path.join(root, 'models', SUPERTONIC.id);
}

/** Instalados y verificados: la marca existe y los ficheros están. */
export function isInstalled(dir = supertonicDir()) {
  try {
    const marker = JSON.parse(readFileSync(path.join(dir, READY), 'utf8'));
    for (const rel of [...SUPERTONIC.onnx.map((f) => `onnx/${f}`), ...SUPERTONIC.voices.map((f) => `voice_styles/${f}`)]) {
      const p = path.join(dir, rel);
      const want = marker.files?.[rel];
      if (!existsSync(p) || statSync(p).size !== want) return false;
    }
    return true;
  } catch { return false; }
}

const sha = (file) => new Promise((done, fail) => {
  const h = createHash('sha256');
  createReadStream(file).on('data', (d) => h.update(d)).on('error', fail).on('end', () => done(h.digest('hex')));
});

/**
 * Copia los modelos del paquete a la carpeta del usuario. Idempotente: si ya están, no hace nada.
 * `from` es la carpeta de origen con `onnx/` y `voice_styles/` dentro.
 */
export async function installSupertonic(from, { dir = supertonicDir(), onProgress = () => {}, force = false } = {}) {
  if (!from) return { ok: false, reason: 'no-source' };
  if (!force && isInstalled(dir)) return { ok: true, copied: 0, reason: 'already' };

  const items = [
    ...SUPERTONIC.onnx.map((f) => ({ rel: `onnx/${f}`, src: path.join(from, 'onnx', f) })),
    ...SUPERTONIC.voices.map((f) => ({ rel: `voice_styles/${f}`, src: path.join(from, 'voice_styles', f) })),
  ];
  const missing = items.filter((it) => !existsSync(it.src)).map((it) => it.rel);
  if (missing.length) return { ok: false, reason: 'missing-source', missing };

  const total = items.reduce((n, it) => n + statSync(it.src).size, 0);
  const files = {};
  let done = 0;
  await fs.mkdir(dir, { recursive: true });
  for (const it of items) {
    const dst = path.join(dir, it.rel);
    await fs.mkdir(path.dirname(dst), { recursive: true });
    await fs.copyFile(it.src, dst);
    const size = statSync(dst).size;
    files[it.rel] = size;
    done += size;
    onProgress({ done, total });
  }
  // La marca va al final: hasta aquí, `isInstalled` decía que no y nadie usa media instalación.
  await fs.writeFile(path.join(dir, READY), JSON.stringify({ version: 1, files, at: new Date().toISOString() }, null, 1));
  return { ok: true, copied: items.length, bytes: total };
}

/** Limpia una instalación a medias (una copia interrumpida no deja marca, pero sí ficheros). */
export async function clearSupertonic(dir = supertonicDir()) {
  try { await fs.rm(dir, { recursive: true, force: true }); return true; } catch { return false; }
}

export const supertonicSource = (dir) => ({
  onnx: path.join(dir, 'onnx'),
  voices: path.join(dir, 'voice_styles'),
  files: readdirSync(path.join(dir, 'onnx')).length,
});
