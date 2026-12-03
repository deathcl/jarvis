// El puente entre el agente de voz de Fish y el agente local completo.
//
// Fish decide cuándo llamar a `escalar_a_lucy`; el SDK (@fishaudio/agent-client) entrega la llamada aquí; aquí se
// ejecuta el agente local con sus 41 herramientas y su respuesta vuelve como JSON para que Fish la hable. Sin
// túneles y sin exponer el equipo a internet.
//
// Dos límites mandan en el diseño y están medidos, no supuestos:
// - Fish espera como mucho `timeout_seconds` (120 s). Si se pasa, descarta el resultado aunque llegue: por eso el
//   handler responde al llegar el plazo con lo que haya, en vez de quedarse callado.
// - El resultado se serializa y viaja por un canal de datos con tope de 60 000 bytes (MAX_CLIENT_TOOL_RESULT_BYTES).
//   Una respuesta más larga se recorta aquí, antes de que el SDK la convierta en un error.

import { ESCALATE_TOOL } from './fishagent.mjs';

/** El tope del SDK, con margen para el sobre del paquete. */
export const MAX_RESULT_BYTES = 55_000;

/** Lo que Fish espera del handler: un objeto serializable. Nunca un texto suelto: el agente lo lee como JSON. */
const asResult = (value) => (value && typeof value === 'object' ? value : { respuesta: String(value ?? '') });

/**
 * Recorta un resultado para que quepa en el canal. Corta el texto, no el objeto, y deja dicho que se recortó:
 * una respuesta truncada en silencio se lee como una respuesta completa y eso es peor que decir que se cortó.
 */
export function fitResult(result, { maxBytes = MAX_RESULT_BYTES } = {}) {
  const made = asResult(result);
  let text = JSON.stringify(made);
  if (text.length <= maxBytes) return made;
  const key = typeof made.respuesta === 'string' ? 'respuesta' : Object.keys(made)[0] ?? 'respuesta';
  const room = Math.max(200, maxBytes - 400);
  const cut = { ...made, [key]: `${String(made[key] ?? '').slice(0, room)}…`, recortado: true };
  text = JSON.stringify(cut);
  // Si aún no cabe (muchas claves), se manda solo el texto recortado.
  return text.length <= maxBytes ? cut : { respuesta: String(made[key] ?? '').slice(0, room), recortado: true };
}

/**
 * El handler de la herramienta. `run` es el agente local completo: recibe la tarea y devuelve su respuesta.
 *
 * Nunca lanza: un error del agente local tiene que llegarle a Fish como resultado, o la persona oye un fallo del
 * sistema en vez de "no pude hacerlo, y por esto".
 */
export function makeEscalateHandler({ run, timeoutMs = 110_000, onStart = () => {}, log = () => {} }) {
  if (typeof run !== 'function') throw new Error('hace falta `run`: el agente local al que escalar');
  return async function escalate(params, ctx) {
    const args = params && typeof params === 'object' ? params : {};
    const where = ctx && typeof ctx === 'object' ? ctx : {};
    const tarea = String(args.tarea ?? '').trim();
    const contexto = String(args.contexto ?? '').trim();
    const started = Date.now();
    onStart({ callId: where.callId, tarea });
    if (!tarea) return { error: 'sin_tarea', detalle: 'La llamada llegó sin la petición de la persona.' };

    // La carrera contra el plazo: si el agente local se pasa, Fish oiría un timeout. Es mejor oír que sigue.
    let timer = null;
    const late = new Promise((resolve) => {
      timer = setTimeout(() => resolve({ pendiente: true, detalle: 'Sigue trabajando en ello; el resultado no llega a tiempo para esta llamada.' }), timeoutMs);
    });
    try {
      const done = Promise.resolve(run({ tarea, contexto, callId: where.callId })).then(asResult);
      const result = await Promise.race([done, late]);
      log('escalate_done', { callId: where.callId, ms: Date.now() - started, pending: !!result.pendiente });
      return fitResult(result);
    } catch (e) {
      log('escalate_failed', { callId: where.callId, ms: Date.now() - started, message: String(e?.message ?? e).slice(0, 200) });
      return { error: 'no_se_pudo', detalle: String(e?.message ?? e).slice(0, 500) };
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
}

/** Los handlers que se le pasan al SDK al abrir la sesión. */
export function fishClientTools(opts) {
  return { [ESCALATE_TOOL]: makeEscalateHandler(opts) };
}
