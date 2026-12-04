// Instalación de los modelos de Supertonic: copia del paquete a la carpeta del usuario.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-supertonic-'));
process.env.LOCALAPPDATA = TMP;
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));

const M = await import('../supertonicmodel.mjs');

{ // Una carpeta de origen falsa con los mismos nombres que el paquete real.
  const src = path.join(TMP, 'src');
  fs.mkdirSync(path.join(src, 'onnx'), { recursive: true });
  fs.mkdirSync(path.join(src, 'voice_styles'), { recursive: true });
  for (const f of M.SUPERTONIC.onnx) fs.writeFileSync(path.join(src, 'onnx', f), `x${f.length}`);
  for (const f of M.SUPERTONIC.voices) fs.writeFileSync(path.join(src, 'voice_styles', f), `y${f.length}`);

  assert.equal(M.isInstalled(), false, 'recién empezado no está instalado');

  const first = await M.installSupertonic(src);
  assert.equal(first.ok, true, 'la copia va bien');
  assert.equal(first.copied, M.SUPERTONIC.onnx.length + M.SUPERTONIC.voices.length);
  assert.ok(first.bytes > 0, 'copió bytes de verdad');
  assert.equal(M.isInstalled(), true, 'tras copiar, instalado');

  // Idempotente: la segunda vez no copia nada.
  const again = await M.installSupertonic(src);
  assert.equal(again.ok, true);
  assert.equal(again.copied, 0, 'no vuelve a copiar lo que ya está');
  assert.equal(again.reason, 'already');

  // Un fichero que falta invalida la instalación, aunque la marca siga ahí.
  fs.rmSync(path.join(M.supertonicDir(), 'onnx', 'vocoder.onnx'));
  assert.equal(M.isInstalled(), false, 'si falta un fichero, no está instalado');

  // Reinstalar lo arregla.
  const fix = await M.installSupertonic(src, { force: true });
  assert.equal(fix.ok, true);
  assert.equal(M.isInstalled(), true);
  console.log('supertonic install: passed');
}

{ // Origen incompleto: se dice qué falta en vez de copiar a medias.
  const partial = path.join(TMP, 'partial');
  fs.mkdirSync(path.join(partial, 'onnx'), { recursive: true });
  fs.mkdirSync(path.join(partial, 'voice_styles'), { recursive: true });
  fs.writeFileSync(path.join(partial, 'onnx', 'vocoder.onnx'), 'x');
  const r = await M.installSupertonic(partial, { dir: path.join(TMP, 'dst2') });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'missing-source');
  assert.ok(r.missing.includes('onnx/tts.json'), 'nombra lo que falta');
  console.log('supertonic install partial: passed');
}

{ // Sin origen no se inventa nada.
  assert.deepEqual(await M.installSupertonic(null), { ok: false, reason: 'no-source' });
  console.log('supertonic install guard: passed');
}

{ // El progreso se informa y termina en el total.
  const src = path.join(TMP, 'src');
  const seen = [];
  await M.installSupertonic(src, { dir: path.join(TMP, 'dst3'), force: true, onProgress: (p) => seen.push(p) });
  assert.ok(seen.length > 0, 'informa del progreso');
  const last = seen.at(-1);
  assert.equal(last.done, last.total, 'termina con done == total');
  console.log('supertonic install progress: passed');
}
