// El puente Fish -> agente local: el handler de escalar_a_lucy y el recorte del resultado.
import assert from 'node:assert/strict';
import { ESCALATE_TOOL } from '../fishagent.mjs';
import { fishClientTools, fitResult, makeEscalateHandler, MAX_RESULT_BYTES } from '../fishbridge.mjs';

{ // El handler se registra con el nombre exacto que Fish conoce.
  const tools = fishClientTools({ run: async () => ({ ok: true }) });
  assert.deepEqual(Object.keys(tools), [ESCALATE_TOOL], 'una sola herramienta, con el nombre de Fish');
  assert.equal(typeof tools[ESCALATE_TOOL], 'function');
  console.log('fish bridge wiring: passed');
}

{ // Pasa la tarea tal cual al agente local y devuelve su respuesta como objeto.
  let seen = null;
  const run = makeEscalateHandler({ run: async (arg) => { seen = arg; return { respuesta: 'abierto' }; } });
  const out = await run({ tarea: 'abre el navegador', contexto: 'hablaba de Chrome' }, { callId: 'c1' });
  assert.equal(seen.tarea, 'abre el navegador', 'la tarea llega literal, sin reescribir');
  assert.equal(seen.contexto, 'hablaba de Chrome');
  assert.equal(seen.callId, 'c1');
  assert.deepEqual(out, { respuesta: 'abierto' });
  console.log('fish bridge passthrough: passed');
}

{ // Un texto suelto se envuelve: Fish lee JSON, no una cadena.
  const run = makeEscalateHandler({ run: async () => 'hecho' });
  assert.deepEqual(await run({ tarea: 'x' }), { respuesta: 'hecho' });
  console.log('fish bridge plain text: passed');
}

{ // Sin tarea no se ejecuta nada: se contesta con un error legible.
  let called = false;
  const run = makeEscalateHandler({ run: async () => { called = true; return {}; } });
  const out = await run({}, { callId: 'c2' });
  assert.equal(called, false, 'el agente no corre sin petición');
  assert.equal(out.error, 'sin_tarea');
  assert.deepEqual(await run(null, null), { error: 'sin_tarea', detalle: 'La llamada llegó sin la petición de la persona.' });
  console.log('fish bridge empty task: passed');
}

{ // Un fallo del agente local vuelve como resultado, nunca como excepción: Fish tiene que poder decirlo.
  const run = makeEscalateHandler({ run: async () => { throw new Error('no hay navegador'); } });
  const out = await run({ tarea: 'abre' });
  assert.equal(out.error, 'no_se_pudo');
  assert.match(out.detalle, /no hay navegador/);
  console.log('fish bridge failure: passed');
}

{ // Si el agente local se pasa del plazo, se contesta que sigue: callar haría un timeout de Fish.
  const run = makeEscalateHandler({ run: () => new Promise(() => {}), timeoutMs: 30 });
  const t0 = Date.now();
  const out = await run({ tarea: 'algo lento' });
  const ms = Date.now() - t0;
  assert.equal(out.pendiente, true, 'avisa que sigue trabajando');
  assert.ok(ms >= 25 && ms < 1000, `contesta al vencer el plazo (${ms} ms)`);
  console.log('fish bridge timeout: passed');
}

{ // El resultado se recorta antes del tope del SDK, y lo dice.
  const big = 'x'.repeat(MAX_RESULT_BYTES * 2);
  const out = fitResult({ respuesta: big });
  assert.ok(JSON.stringify(out).length <= MAX_RESULT_BYTES, 'cabe en el canal');
  assert.equal(out.recortado, true, 'dice que se recortó');
  // Uno pequeño pasa intacto.
  assert.deepEqual(fitResult({ respuesta: 'corto' }), { respuesta: 'corto' });
  console.log('fish bridge result cap: passed');
}

{ // onStart se dispara al empezar: ahí el cliente dirá la frase puente pregrabada.
  const events = [];
  const run = makeEscalateHandler({ run: async () => ({ ok: 1 }), onStart: (e) => events.push(e) });
  await run({ tarea: 'mira la pantalla' }, { callId: 'c9' });
  assert.equal(events.length, 1);
  assert.equal(events[0].callId, 'c9');
  assert.equal(events[0].tarea, 'mira la pantalla');
  console.log('fish bridge onStart: passed');
}
