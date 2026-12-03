// El puente correlacionado de la llamada de Fish (showcase/jarvis/fish-call.js): cada petición al agente local
// vuelve a quien la hizo, y una que no vuelve se suelta al vencer su plazo. Run: node test/fishcall.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// Sin DOM: el módulo solo necesita un `window` donde colgarse y temporizadores de verdad para el plazo.
const window = { Jarvis: {} };
vm.runInNewContext(fs.readFileSync(new URL('../../../jarvis/fish-call.js', import.meta.url), 'utf8'),
  { window, setTimeout, clearTimeout, Promise, Map, Set, Error, String, JSON });
const create = window.Jarvis.fishCall.create;

// Un doble del sidecar: guarda lo que la página mandó y contesta cuando la prueba se lo dice.
const sidecar = () => {
  const sent = [];
  return { sent, send: (m) => sent.push(m) };
};
// El rechazo, sin pelear con el realm del `vm` (el error se crea allí dentro).
const failed = (p) => p.then(() => null, (e) => e);

{ // Una respuesta que llega resuelve la petición que la hizo, y el id se va del mapa.
  const door = sidecar();
  const call = create({ send: door.send });
  const done = call.escalate('abre el navegador', 'hablaba de Chrome');
  assert.equal(door.sent.length, 1, 'sale una petición');
  assert.equal(door.sent[0].type, 'fish_escalate');
  assert.equal(door.sent[0].tarea, 'abre el navegador');
  assert.equal(door.sent[0].contexto, 'hablaba de Chrome');
  assert.ok(door.sent[0].id, 'la petición lleva su id');
  assert.equal(call.pending, 1, 'queda esperando');
  assert.equal(call.handle({ kind: 'fish_escalate_result', id: door.sent[0].id, result: { respuesta: 'abierto' } }), true);
  assert.deepEqual(await done, { respuesta: 'abierto' });
  assert.equal(call.pending, 0, 'el id se va del mapa al resolverse');
  // Lo que no era suyo no toca nada: ni una segunda respuesta del mismo id, ni un id que nadie pidió.
  assert.equal(call.handle({ kind: 'fish_escalate_result', id: door.sent[0].id, result: { respuesta: 'otra' } }), false);
  assert.equal(call.handle({ kind: 'fish_escalate_result', id: 'nadie', result: {} }), false);
  assert.equal(call.handle({ kind: 'live', state: 'closed' }), false);
  console.log('fish call answer: passed');
}

{ // Una respuesta que no llega: al vencer el plazo se rechaza y el mapa queda limpio.
  const door = sidecar();
  const call = create({ send: door.send, timeoutMs: 30 });
  const t0 = Date.now();
  const done = call.escalate('algo que se perdió');
  assert.equal(call.pending, 1);
  const err = await failed(done);
  const ms = Date.now() - t0;
  assert.ok(err, 'no se resuelve sola: rechaza');
  assert.match(String(err.message), /no contestó/);
  assert.ok(ms >= 25 && ms < 1000, `vence en su plazo (${ms} ms)`);
  assert.equal(call.pending, 0, 'el id se limpia al vencer');
  // La respuesta que llega tarde ya no es de nadie.
  assert.equal(call.handle({ kind: 'fish_escalate_result', id: door.sent[0].id, result: { respuesta: 'tarde' } }), false);
  console.log('fish call timeout: passed');
}

{ // Dos a la vez: cada una se queda con su respuesta, lleguen en el orden que lleguen.
  const door = sidecar();
  const call = create({ send: door.send });
  const a = call.escalate('primera');
  const b = call.escalate('segunda');
  assert.equal(door.sent.length, 2, 'salen las dos');
  assert.notEqual(door.sent[0].id, door.sent[1].id, 'cada petición lleva su propio id');
  assert.equal(call.pending, 2);
  // Al revés de como se pidieron: la segunda contesta primero.
  assert.equal(call.handle({ kind: 'fish_escalate_result', id: door.sent[1].id, result: { respuesta: 'B' } }), true);
  assert.equal(call.pending, 1, 'solo se resuelve la suya');
  assert.equal(call.handle({ kind: 'fish_escalate_result', id: door.sent[0].id, result: { respuesta: 'A' } }), true);
  assert.deepEqual(await b, { respuesta: 'B' });
  assert.deepEqual(await a, { respuesta: 'A' });
  assert.equal(call.pending, 0, 'el mapa queda vacío');
  console.log('fish call two at once: passed');
}

{ // Un error del sidecar rechaza la petición y también la saca del mapa.
  const door = sidecar();
  const call = create({ send: door.send });
  const done = call.escalate('esto va a fallar');
  assert.equal(call.handle({ kind: 'fish_escalate_result', id: door.sent[0].id, error: 'no_se_pudo' }), true);
  const err = await failed(done);
  assert.ok(err, 'un error no se resuelve como resultado');
  assert.match(String(err.message), /no_se_pudo/);
  assert.equal(call.pending, 0);
  console.log('fish call error: passed');
}

{ // Si el envío ni siquiera sale, la petición se rechaza y nada queda esperando.
  const call = create({ send: () => { throw new Error('no hay puente'); } });
  const err = await failed(call.escalate('sin sidecar'));
  assert.ok(err);
  assert.match(String(err.message), /no hay puente/);
  assert.equal(call.pending, 0, 'no queda un id huérfano en el mapa');
  console.log('fish call send failure: passed');
}
