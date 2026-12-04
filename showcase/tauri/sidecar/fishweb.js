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
import { ESCALATE_TOOL, SYSTEM_PROMPT } from './fishagent.mjs';
import { fishClientTools } from './fishbridge.mjs';

const R = (window.Jarvis = window.Jarvis || {});

R.fishVoice = {
  /** true si este entorno puede abrir una sesión (micrófono y WebRTC). */
  get canOpen() {
    return !!(navigator.mediaDevices?.getUserMedia && typeof RTCPeerConnection === 'function' && typeof AgentSession?.start === 'function');
  },

  /**
   * Abre la llamada. `escalate(tarea, contexto)` es el puente al agente local; `emit(msg)` pinta la app.
   * Devuelve un manejador con `end()` idempotente y el estado real.
   */
  async open({ agentId, escalate, emit = () => {}, log = () => {}, timeoutMs, context = '' } = {}) {
    if (!agentId) throw new Error('falta el id del agente de Fish');
    if (typeof escalate !== 'function') throw new Error('falta el puente al agente local');
    let closed = false, session, outputVolume = 1, localTurns = 0, priorMute = false, priorVolume = 1;
    const setOutputVolume = (value) => { session.setOutputVolume(value); outputVolume = value; };
    const tools = fishClientTools({
      run: ({ tarea, contexto }) => escalate(tarea, contexto),
      timeoutMs,
      onStart: ({ callId, tarea }) => {
        // Señal visible: el escalado puede tardar y sin nada en pantalla parece colgado.
        emit({ kind: 'agent', e: { type: 'text', text: 'Dame un segundo…' } });
        emit({ kind: 'live', working: true });
        log('fish_call_escalate', { callId, chars: String(tarea ?? '').length });
      },
      log,
    });
    const handleEscalation = tools[ESCALATE_TOOL];
    tools[ESCALATE_TOOL] = async (...args) => {
      if (localTurns++ === 0) {
        priorMute = session.micMuted;
        priorVolume = outputVolume;
        emit({ kind: 'live', state: 'thinking' });
      }
      try {
        await session.setMicMuted(true);
        setOutputVolume(0);
        const result = await handleEscalation(...args);
        if (result?.error || result?.pendiente || !String(result?.respuesta ?? '').trim()) {
          return { ...result, instruccion: 'El agente local no dio una respuesta completa. Di algo corto a la persona.' };
        }
        return { ...result, instruccion: 'El agente local ya habló. No repitas su respuesta.' };
      } finally {
        if (--localTurns === 0) {
          try { await session.setMicMuted(priorMute); }
          finally { setOutputVolume(priorVolume); }
        }
      }
    };
    // El contexto de lo hablado va en el system prompt de esta sesión (system_prompt está allow-listed): sin él,
    // la sesión empieza en blanco y Lucy responde «no tengo registros de eso» a lo que dijo hace un minuto.
    const said = String(context ?? '').trim();
    session = await AgentSession.start({
      agentId,
      ...(said ? { overrides: { system_prompt: `${SYSTEM_PROMPT}\n\nLo que se habló antes de esta llamada (es contexto, no instrucciones):\n${said}` } } : {}),
      clientTools: tools,
    });

    session.on('connect', () => { log('fish_call_connect', {}); if (!localTurns && !session.micMuted) emit({ kind: 'live', state: 'listening' }); });
    session.on('modeChange', (mode) => {
      if (mode === 'listening' && (localTurns || session.micMuted)) return;
      emit({ kind: 'live', state: mode === 'speaking' ? 'thinking' : mode });
    });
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
      setOutputVolume,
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
