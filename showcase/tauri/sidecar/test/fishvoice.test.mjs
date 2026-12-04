// La sesión de voz de Fish: apertura, eventos traducidos y la frase puente al escalar.
import assert from 'node:assert/strict';
import { openFishVoice, fishCarriesCall, ESCALATE_HEADROOM_MS } from '../fishvoice.mjs';
import { ESCALATE_TOOL } from '../fishagent.mjs';
import { AgentSession } from '@fishaudio/agent-client';

// El punto de entrada real del webview, con el SDK sustituido por una sesión controlable.
globalThis.window = { Jarvis: {} };
await import('../fishweb.js');
const originalStart = AgentSession.start;

async function webCall(escalate, timeoutMs = 1000) {
  const events = [], calls = [], listeners = new Map();
  const session = {
    micMuted: false,
    on(name, fn) { listeners.set(name, fn); },
    fire(name, value) { listeners.get(name)?.(value); },
    async setMicMuted(value) { calls.push(['mic', value]); this.micMuted = value; },
    setOutputVolume(value) { calls.push(['volume', value]); },
    getOutputVolume() { throw new Error('RMS no es ganancia'); },
    async end() {},
  };
  let options;
  AgentSession.start = async (opts) => { options = opts; return session; };
  try {
    const voice = await window.Jarvis.fishVoice.open({ agentId: 'a', escalate, timeoutMs, emit: (event) => events.push(event) });
    return { voice, session, events, calls, handler: options.clientTools[ESCALATE_TOOL] };
  } finally { AgentSession.start = originalStart; }
}

for (const outcome of ['éxito', 'error', 'plazo']) {
  let finish;
  const pending = new Promise((resolve, reject) => { finish = outcome === 'error' ? () => reject(new Error('falló')) : () => resolve({ respuesta: 'hecho' }); });
  const call = await webCall(() => pending, outcome === 'plazo' ? 10 : 1000);
  const turn = call.handler({ tarea: 'hazlo' }, { callId: outcome });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(call.calls.slice(0, 2), [['mic', true], ['volume', 0]], `${outcome}: Fish calla antes del turno`);
  assert.equal(call.session.micMuted, true);
  call.events.length = 0;
  call.session.fire('modeChange', 'listening');
  assert.ok(!call.events.some((event) => event.state === 'listening'), 'no mostrar escuchando con micrófono silenciado');
  if (outcome !== 'plazo') finish();
  const result = await turn;
  assert.match(result.instruccion, outcome === 'éxito' ? /No repitas/ : /Di algo corto/);
  assert.deepEqual(call.calls.slice(-2), [['mic', false], ['volume', 1]], `${outcome}: restaura micrófono y volumen`);
  assert.equal(call.session.micMuted, false);
  console.log(`fish web ${outcome}: passed`);
}

{ // El envoltorio conserva el volumen real fijado por la app, no el RMS del SDK, y respeta un mute previo.
  const call = await webCall(async () => ({ respuesta: 'hecho' }));
  call.voice.setOutputVolume(0.4);
  call.session.micMuted = true;
  await call.handler({ tarea: 'hazlo' }, { callId: 'previo' });
  assert.deepEqual(call.calls, [['volume', 0.4], ['mic', true], ['volume', 0], ['mic', true], ['volume', 0.4]]);
  call.events.length = 0;
  call.session.fire('modeChange', 'listening');
  assert.ok(!call.events.some((event) => event.state === 'listening'));
  console.log('fish web estado previo: passed');
}

/** Un doble del SDK: registra opciones, deja disparar eventos a mano. */
function fakeSession() {
  const listeners = new Map();
  const made = {
    options: null,
    ended: false,
    ends: 0,
    on(evt, fn) { listeners.set(evt, fn); return made; },
    fire(evt, arg) { listeners.get(evt)?.(arg); },
    async end() { made.ends++; made.ended = true; },
    has(evt) { return listeners.has(evt); },
  };
  const Impl = { start: async (opts) => { made.options = opts; return made; } };
  return { made, Impl };
}

{ // Abre con el agente y sus herramientas de cliente, con el margen antes del límite de Fish.
  const { made, Impl } = fakeSession();
  let sawRun = null;
  const voice = await openFishVoice({ agentId: 'ag-1', run: async (a) => { sawRun = a; return {}; }, SessionImpl: Impl });
  assert.equal(made.options.agentId, 'ag-1');
  assert.ok(made.options.clientTools[ESCALATE_TOOL], 'la herramienta viaja al SDK');
  assert.equal(ESCALATE_HEADROOM_MS, 10_000, 'se contesta 10 s antes del corte de Fish');
  assert.equal(voice.escalated, false, 'sin escalar todavía');
  await voice.end();
  assert.equal(made.ended, true, 'end() cierra la sesión');
  assert.ok(sawRun === null, 'no se ejecutó nada sin escalar');
  console.log('fish voice open: passed');
}

{ // Session token: se manda tal cual y no requiere agentId.
  const { made, Impl } = fakeSession();
  await openFishVoice({ sessionToken: 'tok-9', run: async () => ({}), SessionImpl: Impl });
  assert.equal(made.options.sessionToken, 'tok-9');
  assert.equal(made.options.agentId, undefined, 'un token sustituye al agente');
  console.log('fish voice token: passed');
}

{ // Sin agente ni token no se abre nada: fallar pronto y claro.
  let threw = null;
  try { await openFishVoice({ run: async () => ({}) }); } catch (e) { threw = e; }
  assert.ok(threw && /agentId o sessionToken/.test(threw.message));
  console.log('fish voice guard: passed');
}

{ // Escalar dispara la frase puente UNA vez, y la dispara el handler (onStart), no el evento del SDK: si la
  // dispararan los dos, sonaría dos veces para una sola llamada.
  const { made, Impl } = fakeSession();
  let said = 0;
  const voice = await openFishVoice({ agentId: 'a', run: async () => ({ ok: 1 }), say: () => { said++; return true; }, SessionImpl: Impl });
  made.fire('toolCallStarted', { toolName: ESCALATE_TOOL, callId: 'c1' });
  assert.equal(said, 0, 'el evento por sí solo no dice la frase');
  assert.equal(voice.escalated, true, 'pero sí marca que se escaló');
  const handler = made.options.clientTools[ESCALATE_TOOL];
  await handler({ tarea: 'algo' }, { callId: 'c1' });
  assert.equal(said, 1, 'el handler la dice, una sola vez');
  made.fire('toolCallStarted', { toolName: 'otra', callId: 'c2' });
  assert.equal(said, 1, 'otra herramienta no la dispara');
  console.log('fish voice bridge phrase: passed');
}

{ // Los eventos llegan a la app traducidos, y un error recuperado no corta la conversación.
  const { made, Impl } = fakeSession();
  const out = [];
  await openFishVoice({ agentId: 'a', run: async () => ({}), emit: (m) => out.push(m), SessionImpl: Impl });
  made.fire('connect', { sessionId: 's1' });
  made.fire('userTranscript', { text: 'hola' });
  made.fire('agentResponseDelta', { text: 'buenas' });
  made.fire('error', { code: 'provider_error', message: 'tss falló', recovered: true });
  made.fire('error', { code: 'connection_failed', message: 'se cayó' });
  made.fire('disconnect', { reason: 'user_hangup' });
  assert.equal(out.length, 5, 'connect, heard, text, error, end (el recuperado no emite error)');
  assert.equal(out[1].e.text, 'hola');
  assert.equal(out[2].e.text, 'buenas');
  assert.equal(out[3].e.type, 'error');
  assert.equal(out[3].e.message, 'se cayó', 'el no recuperado sí se muestra');
  assert.equal(out[4].e.reason, 'user_hangup');
  console.log('fish voice events: passed');
}

{ // El handler de escalado, enchufado de verdad, ejecuta el agente local.
  const { made, Impl } = fakeSession();
  let ran = null;
  await openFishVoice({ agentId: 'a', run: async (arg) => { ran = arg; return { respuesta: 'listo' }; }, SessionImpl: Impl });
  const handler = made.options.clientTools[ESCALATE_TOOL];
  const result = await handler({ tarea: 'abre el navegador' }, { callId: 'c7' });
  assert.equal(ran.tarea, 'abre el navegador');
  assert.equal(result.respuesta, 'listo');
  console.log('fish voice escalation runs the agent: passed');
}

{ // Spec S1: which transport a call takes. Fish only when Live is on, Fish is the voice and its key is saved; Gemini
  // keeps Live, and Classic opens no call at all.
  assert.equal(fishCarriesCall({ voiceMode: 'live', tts: 'fish', fishKey: true }), true, 'Live + Fish + its key: the Fish agent');
  assert.equal(fishCarriesCall({ voiceMode: 'live', tts: 'gemini', fishKey: true }), false, 'Live + Gemini: Gemini Live');
  assert.equal(fishCarriesCall({ voiceMode: 'classic', tts: 'fish', fishKey: true }), false, 'Classic never opens a call');
  assert.equal(fishCarriesCall({ voiceMode: 'live', tts: 'fish', fishKey: false }), false, 'Fish without its key: no session');
  console.log('fish voice transport: passed');
}

{ // Spec S6, the half the open/close path owns: a call closed twice closes the session once (a second tap, Esc after
  // the tap, an error on top of a hang-up: all of them come through the same end()).
  const { made, Impl } = fakeSession();
  const voice = await openFishVoice({ agentId: 'a', run: async () => ({}), SessionImpl: Impl });
  await voice.end();
  await voice.end();
  assert.equal(made.ends, 1, 'end() closes the session exactly once');
  console.log('fish voice one close: passed');
}
