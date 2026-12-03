// Proveedores propios: cualquier endpoint compatible con OpenAI (NVIDIA NIM, Ollama, LM Studio, vLLM, Groq,
// Together…), cada uno con su URL base, su clave opcional y los identificadores de modelo que el usuario escribió o
// eligió de /models. NVIDIA NIM viene de serie (su URL rellena, no se puede quitar); los demás se añaden y se
// quitan en la página de Modelos.
//
// Cada uno se vuelve un proveedor de gg-ai ("custom-<slug>") que monta el transporte de Chat Completions de OpenAI
// de gg-ai, y cada modelo un modelo de ejecución de gg-core "<proveedor>/<modelo>", así que el resto de la app (el
// selector de modelo, canRun, el modelo de resumen) los trata como a cualquier otro proveedor. Las claves viven en
// ~/.gg/auth.json como las demás.
import { providerRegistry } from '@kenkaiiii/gg-ai';
import { clearRuntimeModels, registerRuntimeModels } from '@kenkaiiii/gg-core';

export const PREFIX = 'custom-';
export const NVIDIA = {
  id: 'custom-nvidia', name: 'NVIDIA NIM', baseUrl: 'https://integrate.api.nvidia.com/v1', builtin: true,
  keyLink: 'https://build.nvidia.com/settings/api-keys',
  // Solo para empezar; "Cargar modelos" lista todo lo que la clave pueda usar.
  suggested: ['meta/llama-3.3-70b-instruct', 'deepseek-ai/deepseek-v3.2'],
  models: [],
};
const DEFAULT_CONTEXT = 128_000;
const NO_IMAGE = "[An image was here, but this model can't see images. Say so if it matters, and work from the text.]";

export const isCustom = (provider) => typeof provider === 'string' && provider.startsWith(PREFIX);

/** Un identificador de proveedor a partir de un nombre: "Mi Ollama" → "custom-mi-ollama", único frente a `taken`. */
export function slugFor(name, taken = []) {
  const base = PREFIX + (String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) || 'provider');
  let id = base, n = 2;
  while (taken.includes(id)) id = `${base}-${n++}`;
  return id;
}

/** Una URL base como la quiere la API: sin espacios, sin barra final, y sin un /chat/completions pegado al final. */
export function cleanBaseUrl(url) {
  let u = String(url ?? '').trim().replace(/\/+$/, '').replace(/\/chat\/completions$/i, '').replace(/\/models$/i, '');
  if (!u) throw new Error('Escribe la URL base (por ejemplo https://integrate.api.nvidia.com/v1).');
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  let parsed;
  try { parsed = new URL(u); } catch { throw new Error('Esa URL base no parece correcta.'); }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('La URL base tiene que empezar por http:// o https://.');
  return u;
}

export const cleanModelId = (id) => String(id ?? '').trim().slice(0, 200);
export const modelKey = (provider, model) => `${provider}/${model}`;
/** El identificador de modelo que el endpoint quiere, a partir del "<proveedor>/<modelo>" de la app. */
export const wireModel = (provider, id) => (String(id).startsWith(`${provider}/`) ? String(id).slice(provider.length + 1) : String(id));

/** La lista guardada (config.customProviders), con NVIDIA siempre primero. Entradas: { id, name, baseUrl, models: [{ id, vision, context }] }. */
export function normalize(list) {
  const saved = Array.isArray(list) ? list.filter((p) => p && isCustom(p.id)) : [];
  const nv = saved.find((p) => p.id === NVIDIA.id);
  const out = [{ id: NVIDIA.id, name: NVIDIA.name, baseUrl: NVIDIA.baseUrl, builtin: true, models: models(nv?.models) }];
  for (const raw of saved) {
    if (out.some((p) => p.id === raw.id)) continue;
    let baseUrl;
    try { baseUrl = cleanBaseUrl(raw.baseUrl); } catch { continue; }
    out.push({ id: raw.id, name: String(raw.name ?? raw.id).slice(0, 40), baseUrl, builtin: false, keyless: raw.keyless === true, models: models(raw.models) });
  }
  return out;
}
function models(list) {
  const out = [];
  for (const m of Array.isArray(list) ? list : []) {
    const id = cleanModelId(typeof m === 'string' ? m : m?.id);
    if (!id || out.some((x) => x.id === id)) continue;
    const context = Number(m?.context);
    out.push({ id, vision: m?.vision === true, context: Number.isFinite(context) && context >= 2048 ? Math.min(context, 2_000_000) : DEFAULT_CONTEXT });
  }
  return out;
}

/** Lo que se guarda en sidekick.json: sin claves, y NVIDIA solo por sus modelos. */
/** A provider's listed identifiers become selectable models.
 * Listing them was only ever for show, so a provider added without a model stayed unusable: its card listed fifty
 * names and the Model page offered nothing. Anything already set up keeps its own vision and context. */
export function adoptListed(models, ids, { limit = 200, context = 128_000 } = {}) {
  const have = new Set(models.map((m) => m.id));
  const added = [];
  for (const raw of ids ?? []) {
    const id = cleanModelId(raw);
    if (!id || have.has(id) || added.length >= limit) continue;
    have.add(id);
    added.push({ id, vision: false, context });
  }
  return [...models, ...added];
}
export const forConfig = (list) => list.map(({ id, name, baseUrl, keyless, models: ms }) => ({ id, name, baseUrl, ...(keyless ? { keyless: true } : {}), models: ms }));

/** Cambia cada imagen (en mensajes y resultados de herramienta) por una nota corta, para modelos que no ven. */
export function stripImages(value) {
  if (Array.isArray(value)) return value.map(stripImages);
  if (!value || typeof value !== 'object') return value;
  if (value.type === 'image') return { type: 'text', text: NO_IMAGE };
  const out = {};
  for (const [k, v] of Object.entries(value)) out[k] = k === 'data' && typeof v === 'string' ? v : stripImages(v);
  return out;
}

/**
 * Registra los proveedores y sus modelos en gg-ai y gg-core, reemplazando lo registrado antes.
 * `local` es el transporte compatible con OpenAI de gg-ai para servidores propios; acepta cualquier URL base.
 */
export function install(list, registered = new Set()) {
  for (const id of registered) providerRegistry.unregister(id);
  registered.clear();
  clearRuntimeModels((m) => isCustom(m.provider));
  const local = providerRegistry.get('local');
  if (!local) throw new Error('gg-ai no tiene el transporte compatible con OpenAI');
  for (const p of list) {
    registered.add(p.id);
    const byId = new Map(p.models.map((m) => [modelKey(p.id, m.id), m]));
    providerRegistry.register(p.id, {
      stream: (options) => {
        const m = byId.get(options.model);
        const wire = wireModel(p.id, options.model);
        return local.stream({
          ...options,
          baseUrl: options.baseUrl ?? p.baseUrl,
          // local le quita el "local/<endpoint>/" al identificador; la parte del endpoint se ignora.
          model: `local/${p.id}/${wire}`,
          apiKey: options.apiKey || 'none',
          webSearch: false,
          messages: m?.vision ? options.messages : stripImages(options.messages),
          ...(m?.vision ? {} : { supportsImages: false }),
        });
      },
    });
    registerRuntimeModels(p.models.map((m) => ({
      id: modelKey(p.id, m.id), name: m.id, provider: p.id,
      contextWindow: m.context, maxOutputTokens: 8192,
      supportsThinking: false, supportsImages: !!m.vision, supportsVideo: false,
      costTier: 'low', maxThinkingLevel: 'low',
    })));
  }
  return registered;
}

/** Los identificadores de modelo que lista un endpoint en GET /models (formato OpenAI: { data: [{ id }] }), ordenados. */
export async function listModels(baseUrl, apiKey, { fetchImpl = fetch, timeoutMs = 15_000 } = {}) {
  const res = await fetchImpl(`${cleanBaseUrl(baseUrl)}/models`, {
    headers: { Accept: 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (res.status === 401 || res.status === 403) throw new Error('El endpoint rechazó esa clave de API.');
  if (!res.ok) throw new Error(`El endpoint respondió ${res.status} al pedirle la lista de modelos.`);
  const body = await res.json().catch(() => null);
  const ids = (Array.isArray(body?.data) ? body.data : Array.isArray(body?.models) ? body.models : Array.isArray(body) ? body : [])
    .map((m) => cleanModelId(typeof m === 'string' ? m : m?.id ?? m?.name)).filter(Boolean);
  return [...new Set(ids)].sort((a, b) => a.localeCompare(b));
}