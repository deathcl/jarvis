// El CLI de fishsync, aparte a proposito: el sidecar importa fishsync.mjs en su bundle de esbuild, y
// un `process.exit` en el mismo archivo se ejecutaria al arrancar la app. Aqui no lo importa nadie.

import { pathToFileURL } from 'node:url';
import { createSecrets } from './secrets.mjs';
import { DATA_DIR } from './datadir.mjs';
import { ESCALATE_TOOL, SYSTEM_PROMPT, escalateTool, fishPromptProblems } from './fishagent.mjs';
import { agentId, drift, ensureTool, greetingPatch, promptPatch } from './fishsync.mjs';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const write = process.argv.includes('--write');
  const secrets = createSecrets({ hands: process.env.JARVIS_HANDS || '', dataDir: DATA_DIR });
  const key = await secrets.get('fish-audio');
  if (!key) { console.log('no hay clave de Fish en el almacén seguro'); process.exit(1); }
  const agent = await agentId(key);
  console.log(`agente: ${agent.name} (${agent.id}), ${agent.state}`);

  const d = await drift(key, agent.id);
  console.log(`mensaje de sistema: ${d.same ? 'idéntico al repo' : `difiere (repo ${d.bytesRepo} B, Fish ${d.bytesLive} B)`}`);
  if (d.problems.length) console.log('le falta:', d.problems.join('; '));
  console.log(`primer mensaje: ${JSON.stringify(d.firstMessage)}`);
  console.log(`modelo: ${d.model}`);
  console.log(`herramientas adjuntas: ${d.toolIds.length ? d.toolIds.join(', ') : 'ninguna'}`);

  if (!write) {
    console.log('\n(sin --write: no se ha tocado nada)');
    process.exit(0);
  }
  const patched = await call(key, `/v1/agent/agents/${agent.id}/config`, { method: 'PATCH', body: JSON.stringify(promptPatch()) });
  console.log('\nPATCH mensaje ->', patched.status);
  const greeting = await call(key, `/v1/agent/agents/${agent.id}/config`, { method: 'PATCH', body: JSON.stringify(greetingPatch()) });
  console.log('PATCH saludo ->', greeting.status);
  const tool = await ensureTool(key, agent.id);
  console.log(`herramienta ${ESCALATE_TOOL}: ${tool.toolId}${tool.created ? ' (creada)' : ''}${tool.attached ? ' (adjuntada)' : ''}`);
  const after = await drift(key, agent.id);
  console.log(`después: ${after.same ? 'idéntico al repo' : 'todavía difiere'}${after.problems.length ? ` | le falta: ${after.problems.join('; ')}` : ''}`);
  console.log('recuerda: los cambios llegan a las sesiones en vivo al publicar.');
}
