// Atribución exacta de bytes del payload de un turno de voz: qué herramientas viajan y cuánto pesa cada una.
// Reproduce las condiciones de sidekick.mjs (focus, jobs, skills, allowActions) y el filtro de voicegroups.mjs.
import { z } from 'zod';
import { createTools } from './tools.mjs';
import { filterTools } from './voicegroups.mjs';

const noop = () => {};
const { tools } = createTools({
  allowActions: () => true,
  skipAllow: () => true,
  focus: { start: noop, stop: noop },
  jobs: { changed: noop, run: noop },
  skills: { changed: noop, used: noop },
  ask: async () => ({ ok: false }),
  ui: noop,
});

const wire = (t) => {
  const description = String(t.description ?? '');
  let schema = {};
  try { schema = z.toJSONSchema(t.parameters, { io: 'input' }); } catch { schema = {}; }
  return {
    name: t.name,
    description: description.length,
    schema: JSON.stringify(schema).length,
    total: JSON.stringify({ name: t.name, description, input_schema: schema }).length,
  };
};

const all = tools.map(wire);
const tok = (b) => Math.round(b / 3.6);

// Un turno hablado típico: conversación, sin palabras que pidan pantalla, trabajos ni skills.
const said = 'hola lucy, cuéntame algo interesante';
const spoken = (text, opts) => new Set(filterTools(tools, text, opts).map((t) => t.name));
const row = (sent) => all.filter((r) => sent.has(r.name)).sort((a, b) => b.total - a.total);
const sent = spoken(said);
const turn = row(sent);

// El chat escrito y el turno hablado no envían lo mismo: hablando, el dibujo solo viaja si se pide.
const written = row(spoken(said));
const voiced = row(spoken(said, { voice: true }));
const drawing = row(spoken('dibújame un diagrama del motor', { voice: true }));

const sum = (rows, k) => rows.reduce((n, r) => n + r[k], 0);
const totalAll = sum(all, 'total'), totalTurn = sum(turn, 'total');

console.log(`todas: ${all.length} herramientas · ${totalAll.toLocaleString('en')} B · ${tok(totalAll).toLocaleString('en')} tok`);
console.log(`turno escrito: ${written.length} herramientas · ${sum(written, 'total').toLocaleString('en')} B · ${tok(sum(written, 'total')).toLocaleString('en')} tok`);
console.log(`turno hablado: ${voiced.length} herramientas · ${sum(voiced, 'total').toLocaleString('en')} B · ${tok(sum(voiced, 'total')).toLocaleString('en')} tok`);
console.log(`turno hablado pidiendo dibujo: ${drawing.length} herramientas · ${sum(drawing, 'total').toLocaleString('en')} B\n`);
console.log('nombre'.padEnd(24), 'total'.padStart(7), '%'.padStart(6), 'desc'.padStart(6), 'schema'.padStart(7));
for (const r of turn) {
  console.log(r.name.padEnd(24), String(r.total).padStart(7), `${((r.total / totalTurn) * 100).toFixed(1)}%`.padStart(6), String(r.description).padStart(6), String(r.schema).padStart(7));
}
console.log(`\nfuera del turno escrito: ${all.filter((r) => !sent.has(r.name)).map((r) => r.name).join(', ')}`);

const draw = all.find((r) => r.name === 'draw');
console.log(`\ndraw sola: ${draw.total.toLocaleString('en')} B (desc ${draw.description.toLocaleString('en')} · schema ${draw.schema.toLocaleString('en')})`);
console.log(`las otras ${turn.length - 1}: ${(totalTurn - draw.total).toLocaleString('en')} B`);
