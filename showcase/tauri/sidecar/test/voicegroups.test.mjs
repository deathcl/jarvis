// Qué herramientas viajan en cada turno: base + dibujo siempre, el resto cuando el turno lo pide.
import assert from 'node:assert/strict';
import { ALWAYS, BASE, ON_DEMAND, filterTools, listSignature, toolsForTurn } from '../voicegroups.mjs';

{ // Base + dibujo siempre; lo demás, no.
  const keep = toolsForTurn('hola, ¿cómo estás?');
  for (const n of BASE) assert.ok(keep.has(n), `${n} viaja siempre`);
  assert.ok(keep.has('draw'), 'draw viaja siempre: pedirla después costaría un viaje en el peor momento');
  assert.ok(!keep.has('act_in_app'), 'la pantalla no viaja sin pedirla');
  assert.ok(!keep.has('install_skill'), 'las skills no viajan sin pedirlas');
  console.log('voice groups base: passed');
}

{ // Un turno que nombra el dominio lo arrastra consigo, para no pagar la activación después.
  assert.ok(toolsForTurn('abre el navegador y busca el precio').has('act_in_app'), 'hablar del navegador trae la pantalla');
  assert.ok(toolsForTurn('haz clic en el botón de guardar').has('act_in_app'), 'pedir un clic trae la pantalla');
  assert.ok(toolsForTurn('recuérdame llamar mañana').has('schedule_job'), 'un recordatorio trae los trabajos');
  assert.ok(toolsForTurn('instala una skill de recetas').has('install_skill'), 'una skill se trae a sí misma');
  console.log('voice groups on demand: passed');
}

{ // Sin acentos y sin mayúsculas: lo que llega de voz viene sucio.
  assert.ok(toolsForTurn('ABRE EL NAVEGADOR').has('act_in_app'));
  assert.ok(toolsForTurn('recuerdame').has('schedule_job'), 'sin tilde también');
  console.log('voice groups normalization: passed');
}

{ // filterTools respeta lo que no pertenece a ningún grupo: agentes, MCP, about.
  const tools = [
    { name: 'draw' }, { name: 'act_in_app' }, { name: 'send_agent' }, { name: 'about_jarvis' }, { name: 'connection_tools' },
  ];
  const kept = filterTools(tools, 'hola').map((t) => t.name);
  assert.deepEqual(kept, ['draw', 'send_agent', 'about_jarvis', 'connection_tools'], 'las de fuera de los grupos nunca se quitan');
  const withScreen = filterTools(tools, 'abre el navegador').map((t) => t.name);
  assert.ok(withScreen.includes('act_in_app'), 'y el grupo pedido se añade');
  console.log('voice groups filter: passed');
}

{ // En un turno hablado el dibujo solo viaja si el mensaje lo pide: es la herramienta más pesada y se paga en
  // cada frase. En el chat escrito sigue yendo siempre, donde nadie espera hablando.
  assert.ok(toolsForTurn('hola, ¿cómo estás?').has('draw'), 'en el chat escrito draw va siempre');
  assert.ok(!toolsForTurn('hola, ¿cómo estás?', { voice: true }).has('draw'), 'hablando no, si nadie pide dibujo');
  for (const pedido of ['dibújame un diagrama del motor', 'muéstrame cómo se conecta', 'un gráfico de la subida', 'explícame paso a paso el proceso']) {
    assert.ok(toolsForTurn(pedido, { voice: true }).has('draw'), `hablando, «${pedido}» trae draw`);
  }
  assert.ok(filterTools([{ name: 'draw' }, { name: 'about_jarvis' }], 'hola', { voice: true }).every((t) => t.name !== 'draw'), 'filterTools respeta el turno hablado');
  assert.ok(filterTools([{ name: 'draw' }], 'dibújame el sol', { voice: true }).length === 1, 'y la trae cuando se pide');
  console.log('voice groups spoken turn: passed');
}

{ // El agente guarda sus herramientas al construirse, así que la firma del conjunto decide si se rehace. Lo que no
  // puede pasar es que dos frases normales cambien de firma: entonces el prefijo dejaría de estar en caché.
  const t = [{ name: 'draw' }, { name: 'about_jarvis' }];
  const sig = (text, opts) => listSignature(filterTools(t, text, opts));
  assert.equal(listSignature(t), 'draw about_jarvis', 'la firma son los nombres, en orden');
  assert.notEqual(sig('hola', { voice: true }), sig('dibújame el sol', { voice: true }), 'pedir dibujo cambia la firma');
  assert.equal(sig('hola', { voice: true }), sig('qué hora es', { voice: true }), 'dos frases habladas sin dibujo comparten firma');
  assert.notEqual(sig('hola'), sig('hola', { voice: true }), 'hablado y escrito no comparten firma');
  console.log('voice groups signature: passed');
}

{ // El peso: el conjunto de voz es una fracción de todo.
  const total = Object.values(ON_DEMAND).flat().length + BASE.length;
  assert.ok(BASE.length + ON_DEMAND.dibujo.length < total, 'voz base + dibujo es menos que todo');
  assert.equal(new Set([...BASE, ...Object.values(ON_DEMAND).flat()]).size, total, 'sin solapamientos');
  console.log('voice groups coverage: passed');
}
