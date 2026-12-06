// The Phonon checkpoint travels with the app and is copied once to the user's folder on first start. These checks
// run the copy against a scratch directory: they must never touch %LOCALAPPDATA%\Jarvis.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PHONON, clearPhonon, installPhonon, isInstalled, sourceVoices } from '../phononmodel.mjs';
import { PHONON_FILES, isCheckpoint } from '../phononvoice.mjs';

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'phonon-model-'));
const from = path.join(scratch, 'from');
const dir = path.join(scratch, 'to');

// A stand-in for the package folder: the three checkpoint files and a couple of voices.
fs.mkdirSync(path.join(from, PHONON.voicesDir), { recursive: true });
for (const f of PHONON_FILES) fs.writeFileSync(path.join(from, f), Buffer.alloc(f.endsWith('.json') ? 64 : 4096, 7));
fs.writeFileSync(path.join(from, PHONON.voicesDir, 'voz-b.safetensors'), Buffer.alloc(256, 1));
fs.writeFileSync(path.join(from, PHONON.voicesDir, 'voz-a.safetensors'), Buffer.alloc(256, 2));
// Anything else in the folder is not a voice and must not travel.
fs.writeFileSync(path.join(from, PHONON.voicesDir, 'notas.txt'), 'no');

try {
  // The voice list is sorted, so the first pick is stable across machines.
  assert.deepEqual(sourceVoices(from), ['voz-a.safetensors', 'voz-b.safetensors']);

  assert.equal(isInstalled(dir), false, 'an empty folder must not count as installed');

  const r = await installPhonon(from, { dir });
  assert.equal(r.ok, true, `install failed: ${r.reason} ${JSON.stringify(r.missing ?? [])}`);
  assert.equal(r.voices, 2);
  assert.ok(r.bytes > 0);

  assert.equal(isInstalled(dir), true);
  // The copy is a real checkpoint: the voice module can load it from there.
  assert.ok(isCheckpoint(dir), 'the copied folder is not a loadable checkpoint');
  for (const f of PHONON_FILES) assert.ok(fs.existsSync(path.join(dir, f)), `${f} was not copied`);
  assert.ok(fs.existsSync(path.join(dir, PHONON.voicesDir, 'voz-a.safetensors')));
  assert.equal(fs.existsSync(path.join(dir, PHONON.voicesDir, 'notas.txt')), false, 'a non-voice file travelled');

  // Idempotent: a second run copies nothing.
  const again = await installPhonon(from, { dir });
  assert.equal(again.ok, true);
  assert.equal(again.reason, 'already');
  assert.equal(again.copied, 0);

  // A truncated file must be caught: the marker records sizes, and a half copy is worse than none.
  fs.writeFileSync(path.join(dir, PHONON_FILES[0]), Buffer.alloc(10, 0));
  assert.equal(isInstalled(dir), false, 'a truncated file still counted as installed');
  await installPhonon(from, { dir, force: true });
  assert.equal(isInstalled(dir), true);

  // A missing source file is reported, never half-installed.
  const broken = path.join(scratch, 'broken');
  fs.mkdirSync(broken, { recursive: true });
  fs.writeFileSync(path.join(broken, PHONON_FILES[0]), Buffer.alloc(16, 0));
  const bad = await installPhonon(broken, { dir: path.join(scratch, 'never') });
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'missing-source');
  assert.ok(bad.missing.includes(PHONON_FILES[1]), `expected the tokenizer in missing, got ${JSON.stringify(bad.missing)}`);
  assert.equal(fs.existsSync(path.join(scratch, 'never', 'ready.json')), false, 'a failed install left a marker');

  // clear() leaves nothing behind.
  assert.equal(await clearPhonon(dir), true);
  assert.equal(fs.existsSync(dir), false);
} finally {
  fs.rmSync(scratch, { recursive: true, force: true });
}

console.log(`phononmodel: ${PHONON_FILES.length} ficheros + voces, copia e idempotencia verificadas`);
