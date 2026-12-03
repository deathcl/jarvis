// Sincroniza el agente de voz de Fish con el texto canónico del repo.
//
// Una sola fuente: el mensaje de sistema vive en fishagent.mjs (SYSTEM_PROMPT). Fish guarda una copia, y sin este
// script las dos Lucy divergen en silencio: la de Fish diciendo cosas que la local ya no dice. Se ejecuta a mano
// al desplegar:
//
//   node fishsync.mjs            # enseña qué cambiaría, sin tocar nada
//   node fishsync.mjs --write    # lo aplica al borrador
//
// Los cambios van al borrador: las sesiones en vivo no los oyen hasta publicar (publicar es decisión del usuario).
// La clave sale del almacén seguro de la app y nunca se imprime.
import { pathToFileURL } from 'node:url';
import { createSecrets } from './secrets.mjs';
import { DATA_DIR } from './datadir.mjs';
import { ESCALATE_TOOL, SYSTEM_PROMPT, escalateTool, fishPromptProblems } from './fishagent.mjs';

const API = 'https://api.fish.audio';

/** Lo que se manda en el PATCH, a partir del texto canónico. Puro: se puede probar sin red. */
export function promptPatch(systemPrompt = SYSTEM_PROMPT) {
  return { prompt: { system_prompt: systemPrompt } };
}

/** El primer saludo, en el idioma en que habla. Vacío o ausente no es un problema. */
export const FIRST_MESSAGE = 'Hola, ¿en qué te ayudo?';
export function greetingPatch() {
  return { prompt: { first_message_mode: 'fixed', first_message: FIRST_MESSAGE } };
}

async function call(key, path, init = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { ok: res.ok, status: res.status, body };
}

export async function agentId(key) {
  const r = await call(key, '/v1/agent/agents');
  const list = r.body?.items ?? r.body?.data ?? r.body?.agents ?? (Array.isArray(r.body) ? r.body : []);
  const first = Array.isArray(list) ? list[0] : null;
  if (!first) throw new Error(`no hay agentes en la cuenta (HTTP ${r.status})`);
  return { id: first.agent_id, name: first.name, state: first.publication_state };
}

/** Adjunta la herramienta de cliente si no lo está; devuelve el id que usa el agente. */
export async function ensureTool(key, id) {
  const tools = await call(key, '/v1/agent/tools');
  const list = tools.body?.tools ?? [];
  const mine = list.find((t) => t.name === ESCALATE_TOOL);
  const config = await call(key, `/v1/agent/agents/${id}/config`);
  const attached = config.body?.tools?.tool_ids ?? [];
  if (mine && attached.includes(mine.tool_id)) return { toolId: mine.tool_id, created: false, attached: false };
  if (mine) {
    await call(key, `/v1/agent/agents/${id}/config`, {
      method: 'PATCH',
      body: JSON.stringify({ tools: { ...config.body.tools, tool_ids: [...attached, mine.tool_id] } }),
    });
    return { toolId: mine.tool_id, created: false, attached: true };
  }
  // create + attach
  const made = await call(key, '/v1/agent/tools', { method: 'POST', body: JSON.stringify(escalateTool) });
  if (!made.ok) throw new Error(`no se pudo crear la herramienta (HTTP ${made.status}): ${JSON.stringify(made.body).slice(0, 200)}`);
  const toolId = made.body.tool_id;
  await call(key, `/v1/agent/agents/${id}/config`, {
    method: 'PATCH',
    body: JSON.stringify({ tools: { ...config.body.tools, tool_ids: [...attached, toolId] } }),
  });
  return { toolId, created: true, attached: true };
}

/** Diferencias entre el repo y Fish, sin tocar nada. */
export async function drift(key, id) {
  const cfg = await call(key, `/v1/agent/agents/${id}/config`);
  const live = cfg.body?.prompt?.system_prompt ?? '';
  const problems = fishPromptProblems(live);
  return {
    same: live.trim() === SYSTEM_PROMPT.trim(),
    bytesLive: live.length,
    bytesRepo: SYSTEM_PROMPT.length,
    problems,
    firstMessage: cfg.body?.prompt?.first_message ?? '',
    model: cfg.body?.llm?.model ?? '',
    toolIds: cfg.body?.tools?.tool_ids ?? [],
  };
}
