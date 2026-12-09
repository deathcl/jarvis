// Qué herramientas viajan en cada turno: la base siempre, el resto cuando el turno lo pide.
import assert from 'node:assert/strict';
import { ALWAYS, BASE, ON_DEMAND, filterTools, listSignature, toolsForTurn } from '../voicegroups.mjs';

{ // Base + dibujo siempre; lo demás, no.
  const keep = toolsForTurn('hola, ¿cómo estás?');
  for (const n of BASE) assert.ok(keep.has(n), `${n} viaja siempre`);
  assert.ok(!keep.has('draw'), 'draw no viaja si nadie la pide: son 15.047 B en cada turno');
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
  assert.deepEqual(kept, ['send_agent', 'about_jarvis', 'connection_tools'], 'las de fuera de los grupos nunca se quitan, y draw se va');
  const withScreen = filterTools(tools, 'abre el navegador').map((t) => t.name);
  assert.ok(withScreen.includes('act_in_app'), 'y el grupo pedido se añade');
  console.log('voice groups filter: passed');
}

{ // El dibujo viaja solo cuando el mensaje lo pide: es la herramienta más pesada y se paga en cada turno
  // (15.047 B de los 30.248 B del catálogo). La petición se anuncia sola («dibújame», «un diagrama»), así que
  // dejarla fuera no cuesta un viaje extra.
  assert.ok(!toolsForTurn('hola, ¿cómo estás?').has('draw'), 'sin pedir dibujo, draw no viaja');
  for (const pedido of ['dibújame un diagrama del motor', 'muéstrame cómo se conecta', 'un gráfico de la subida', 'explícame paso a paso el proceso']) {
    assert.ok(toolsForTurn(pedido).has('draw'), `«${pedido}» trae draw`);
  }
  assert.ok(filterTools([{ name: 'draw' }, { name: 'about_jarvis' }], 'hola').every((t) => t.name !== 'draw'), 'filterTools la quita si nadie la pide');
  assert.ok(filterTools([{ name: 'draw' }], 'dibújame el sol').length === 1, 'y la trae cuando se pide');
  console.log('voice groups on demand draw: passed');
}

{ // El agente guarda sus herramientas al construirse, así que la firma del conjunto decide si se rehace. Lo que no
  // puede pasar es que dos frases normales cambien de firma: entonces el prefijo dejaría de estar en caché.
  const t = [{ name: 'draw' }, { name: 'about_jarvis' }];
  const sig = (text) => listSignature(filterTools(t, text));
  assert.equal(listSignature(t), 'draw about_jarvis', 'la firma son los nombres, en orden');
  assert.notEqual(sig('hola'), sig('dibújame el sol'), 'pedir dibujo cambia la firma');
  assert.equal(sig('hola'), sig('qué hora es'), 'dos frases normales comparten firma');
  assert.equal(sig('hola'), 'about_jarvis', 'sin pedir dibujo, la firma no lleva draw');
  console.log('voice groups signature: passed');
}

{ // El peso: el conjunto de voz es una fracción de todo.
  const total = Object.values(ON_DEMAND).flat().length + BASE.length;
  assert.ok(BASE.length + ON_DEMAND.dibujo.length < total, 'voz base + dibujo es menos que todo');
  assert.equal(new Set([...BASE, ...Object.values(ON_DEMAND).flat()]).size, total, 'sin solapamientos');
  console.log('voice groups coverage: passed');
}
