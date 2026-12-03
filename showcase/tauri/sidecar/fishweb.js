// Entrada del webview para la llamada con el agente de Fish.
//
// El SDK de Fish captura el micrófono (createMediaStreamSource + livekit/WebRTC), así que SOLO puede correr aquí,
// en la página. El agente local sigue en el sidecar y se alcanza por el puente (fish-call.js + fish_escalate).
//
// Vive aqui, junto al paquete, porque esbuild resuelve node_modules desde el archivo de entrada: desde
// showcase/jarvis/ no encontraria @fishaudio/agent-client. Compila a dist/jarvis/fish-voice.bundle.js.
//
// Este archivo es el punto de entrada de esbuild: importa el SDK y el handler de `fishbridge.mjs` para que haya una
// sola definición de la herramienta y del contrato del resultado, y compila a un archivo que desktop.html carga con
// <script src>. Sin bundler no se puede cargar un módulo npm desde la página.

import { AgentSession } from '@fishaudio/agent-client';
import { ESCALATE_TOOL } from './fishagent.mjs';
import { fishClientTools } from './fishbridge.mjs';

const R = (window.Jarvis = window.Jarvis || {});

R.fishVoice = {
  /** true si este entorno puede abrir una sesión (micrófono y WebRTC). */
  get canOpen() {
    return !!(navigator.mediaDevices?.getUserMedia && typeof RTCPeerConnection === 'function' && typeof AgentSession?.start === 'function');
  },

  /**
   * Abre la llamada. `escalate(tarea, contexto)` es el puente al agente local; `say()` la frase puente pregrabada;
   * `emit(msg)` lo que la app pinta. Devuelve un manejador con `end()` idempotente y el estado real.
   */
  async open({ agentId, escalate, say = () => false, emit = () => {}, log = () => {}, timeoutMs } = {}) {
    if (!agentId) throw new Error('falta el id del agente de Fish');
    if (typeof escalate !== 'function') throw new Error('falta el puente al agente local');
    let closed = false;
    const session = await AgentSession.start({
      agentId,
      clientTools: fishClientTools({
        // El handler es el mismo del sidecar: plazo, recorte y error como resultado ya están probados allí. Lo único
        // que cambia es de dónde sale la respuesta del agente local.
        run: ({ tarea, contexto }) => escalate(tarea, contexto),
        timeoutMs,
        onStart: ({ callId }) => { say(); log('fish_call_escalate', { callId }); },
        log,
      }),
    });

    session.on('connect', () => { log('fish_call_connect', {}); emit({ kind: 'live', state: 'listening' }); });
    session.on('modeChange', (mode) => emit({ kind: 'live', state: mode === 'speaking' ? 'thinking' : mode }));
    session.on('userTranscript', (e) => emit({ kind: 'live', heard: e.text ?? '' }));
    session.on('agentResponseDelta', (e) => emit({ kind: 'live', heard: e.text ?? e.delta ?? '' }));
    session.on('error', (err) => {
      log('fish_call_error', { code: err?.code, message: String(err?.message ?? '').slice(0, 200) });
      // Un error recuperado no corta la llamada: el runtime va a contestar igual.
      if (err?.recovered !== true) emit({ kind: 'live', state: 'closed' });
    });
    session.on('disconnect', ({ reason }) => { log('fish_call_end', { reason }); emit({ kind: 'live', state: 'closed' }); });

    return {
      session,
      tool: ESCALATE_TOOL,
      get open() { return !closed; },
      async end() {
        if (closed) return;
        closed = true;
        try { await session.end?.(); } catch (e) { log('fish_call_end_failed', { message: String(e?.message ?? e).slice(0, 120) }); }
        emit({ kind: 'live', state: 'closed' });
      },
    };
  },
};
