// La sesión de voz con el agente de Fish: abre el WebSocket, engancha las herramientas de cliente al agente local
// y traduce sus eventos a lo que la app ya sabe mostrar.
//
// Por qué existe aparte de livemode.mjs: ese habla con Gemini Live (WebSocket propio, protocolo propio). Este habla
// con Fish, donde el cerebro y la voz son suyos y lo único nuestro es la herramienta de escalado. Son dos
// transportes distintos con el mismo trabajo hacia la app, así que cada uno vive en su archivo.
//
// Lo que NUNCA hace aquí: decidir. Recibe `run` (el agente local) y `emit` (lo que la app pinta) ya hechos.

import { AgentSession } from '@fishaudio/agent-client';
import { ESCALATE_TOOL } from './fishagent.mjs';
import { fishClientTools } from './fishbridge.mjs';

/** Cuánto antes del límite de Fish se contesta «sigue trabajando». Fish descarta a los 120 s. */
export const ESCALATE_HEADROOM_MS = 10_000;

/**
 * Si la llamada que se abre ahora la lleva el agente de Fish: modo Live, voz de Fish y su clave guardada. Cualquier
 * otra combinación se queda con la llamada de Gemini Live de siempre, y Classic no abre ninguna. Solo responde; quien
 * decide es el despacho de sidekick.mjs.
 */
export const fishCarriesCall = ({ voiceMode, tts, fishKey } = {}) => voiceMode === 'live' && tts === 'fish' && !!fishKey;

/**
 * Abre una sesión de voz. Devuelve un manejador con lo mínimo que la app necesita para colgar y para saber si
 * sigue viva.
 *
 * `say` es la frase puente pregrabada: se dispara al empezar el escalado, no cuando termina, para que el silencio
 * del agente local no se oiga. El modelo ya no la dice (se le quitó del prompt al integrar), así que suena una vez.
 */
export async function openFishVoice({
  agentId,
  sessionToken,
  origin,
  say = () => false,
  emit = () => {},
  run,
  log = () => {},
  timeoutMs = 120_000 - ESCALATE_HEADROOM_MS,
  SessionImpl = AgentSession,
} = {}) {
  if (!agentId && !sessionToken) throw new Error('hace falta agentId o sessionToken');

  let escalatedIn = null; // el turno en que se escaló, para no encadenar dos escalados del mismo turno
  let closed = false; // el cierre es uno solo, venga de donde venga (spec S6)

  const session = await SessionImpl.start({
    ...(sessionToken ? { sessionToken } : { agentId }),
    ...(origin ? { origin } : {}),
    clientTools: fishClientTools({
      run,
      timeoutMs,
      // Al empezar el escalado: la frase puente pregrabada, ya en audio, sin esperar al TTS.
      onStart: ({ callId, tarea }) => {
        escalatedIn = callId;
        const said = say();
        log('fish_escalate_start', { callId, chars: String(tarea ?? '').length, bridge: !!said });
        emit({ kind: 'agent', e: { type: 'tool', id: callId, anim: 'thinking' } });
      },
      log,
    }),
  });

  // Los eventos del SDK, traducidos a lo que la app ya entiende.
  session.on('connect', ({ sessionId }) => { log('fish_voice_connect', { sessionId }); emit({ kind: 'voice', e: { type: 'ready' } }); });
  session.on('modeChange', (mode) => emit({ kind: 'voice', e: { type: 'mode', mode } }));
  session.on('userTranscript', (e) => emit({ kind: 'voice', e: { type: 'heard', text: e.text ?? '' } }));
  session.on('agentResponseDelta', (e) => emit({ kind: 'agent', e: { type: 'text', text: e.text ?? e.delta ?? '' } }));
  session.on('toolCallStarted', ({ toolName, callId }) => {
    if (toolName === ESCALATE_TOOL) {
      // La frase puente la dispara `onStart` del handler, que es quien de verdad ejecuta el agente; aquí solo se
      // marca el turno para que `escalated` diga la verdad aunque el handler no llegue a correr.
      escalatedIn ??= callId;
    }
    log('fish_tool_start', { toolName, callId });
  });
  session.on('toolCallFailed', ({ toolName, callId, error }) => log('fish_tool_failed', { toolName, callId, error: String(error ?? '').slice(0, 200) }));
  session.on('error', (err) => {
    log('fish_voice_error', { code: err?.code, message: String(err?.message ?? '').slice(0, 200), recovered: err?.recovered });
    // Un error recuperado no corta la conversación: el runtime va a contestar igual.
    if (err?.recovered !== true) emit({ kind: 'voice', e: { type: 'error', message: err?.message ?? 'error de voz' } });
  });
  session.on('disconnect', ({ reason }) => { log('fish_voice_end', { reason }); emit({ kind: 'voice', e: { type: 'end', reason } }); });

  return {
    session,
    get escalated() { return escalatedIn !== null; },
    async end() {
      // Colgar dos veces (un segundo toque, Esc después del toque, un error encima del cierre) cierra la sesión una vez:
      // una sesión huérfana sigue facturando, pero colgarla dos veces no tiene que hacer nada distinto.
      if (closed) return;
      closed = true;
      try { await session.end?.(); } catch (e) { log('fish_voice_end_failed', { message: String(e?.message ?? e).slice(0, 120) }); }
    },
  };
}
