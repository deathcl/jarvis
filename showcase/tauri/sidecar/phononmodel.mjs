// The Phonon checkpoint travels WITH the app (about 75 MB: the q8 weights plus the tokenizer and config), like
// Supertonic's, and is never downloaded at run time: a download adds a server that must keep serving that exact
// revision, and that already cost us a 401 with another voice.
//
// On first start it is copied from the package to %LOCALAPPDATA%\Jarvis\models\phonon. The ready.json marker is
// written only once the copy finished and the sizes match: without it the provider is not announced as ready and
// the voice falls back to another one instead of failing mid-sentence.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { dataPaths } from './datadir.mjs';
import { PHONON_FILES } from './phononvoice.mjs';

export const PHONON = {
  id: 'phonon',
  // Everything that travels in the package, relative to the source folder. `voices/` is read at install time so a
  // voice dropped into it is carried too, without a list to keep in step.
  files: PHONON_FILES,
  voicesDir: 'voices',
};

const READY = 'ready.json';

/** Where they live: the same root as the voice model. */
export function phononDir() {
  const root = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Jarvis') : dataPaths().dir;
  return path.join(root, 'models', PHONON.id);
}

/** The `.safetensors` files in the package folder, sorted so the first pick is stable. */
export function sourceVoices(from) {
  try {
    return readdirSync(path.join(from, PHONON.voicesDir)).filter((f) => f.endsWith('.safetensors')).sort();
  } catch {
    return [];
  }
}

/** Installed and verified: the marker exists and every file is the size it was copied at. */
export function isInstalled(dir = phononDir()) {
  try {
    const marker = JSON.parse(readFileSync(path.join(dir, READY), 'utf8'));
    for (const [rel, want] of Object.entries(marker.files ?? {})) {
      const p = path.join(dir, rel);
      if (!existsSync(p) || statSync(p).size !== want) return false;
    }
    return Object.keys(marker.files ?? {}).length >= PHONON.files.length;
  } catch {
    return false;
  }
}

/**
 * Copies the checkpoint from the package to the user's folder. Idempotent: does nothing if it is already there.
 * `from` is the source folder holding the weights, the tokenizer, the config and `voices/`.
 */
export async function installPhonon(from, { dir = phononDir(), onProgress = () => {}, force = false } = {}) {
  if (!from) return { ok: false, reason: 'no-source' };
  if (!force && isInstalled(dir)) return { ok: true, copied: 0, reason: 'already' };

  const voices = sourceVoices(from);
  const items = [
    ...PHONON.files.map((f) => ({ rel: f, src: path.join(from, f) })),
    ...voices.map((f) => ({ rel: `${PHONON.voicesDir}/${f}`, src: path.join(from, PHONON.voicesDir, f) })),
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
  // The marker goes last: until here `isInstalled` said no and nobody uses half an install.
  await fs.writeFile(path.join(dir, READY), JSON.stringify({ version: 1, files, at: new Date().toISOString() }, null, 1));
  return { ok: true, copied: items.length, bytes: total, voices: voices.length };
}

/** Clears a half-finished install (an interrupted copy leaves no marker, but it does leave files). */
export async function clearPhonon(dir = phononDir()) {
  try {
    await fs.rm(dir, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}
