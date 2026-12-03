// La sesión de voz de Fish: apertura, eventos traducidos y la frase puente al escalar.
import assert from 'node:assert/strict';
import { openFishVoice, ESCALATE_HEADROOM_MS } from '../fishvoice.mjs';
import { ESCALATE_TOOL } from '../fishagent.mjs';

/** Un doble del SDK: registra opciones, deja disparar eventos a mano. */
function fakeSession() {
  const listeners = new Map();
  const made = {
    options: null,
    ended: false,
    on(evt, fn) { listeners.set(evt, fn); return made; },
    fire(evt, arg) { listeners.get(evt)?.(arg); },
    async end() { made.ended = true; },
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
