// Effort: how hard a model thinks before answering, set per model slot (the default model, each heavy job's model,
// each backup). Each model supports its own levels (getSupportedThinkingLevels); a slider offers Off plus those.
export const SLOTS = ['default', 'computer', 'code', 'agents', 'draw', 'web', 'backup1', 'backup2', 'sub_scout', 'sub_builder', 'sub_writer', 'sub_reviewer', 'sub_tidier'];
export const LADDER = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'];
/** A setting: '' (automatic), 'off' or a level. */
export const isSetting = (v) => v === '' || v === 'off' || LADDER.includes(v);

/**
 * Lo que piensa un turno hablado cuando no se ha elegido nada para él. Medido en la app: con `default: 'max'` el
 * primer token tardaba 1.995–3.498 ms y la persona está esperando oír la respuesta, no viendo cómo se razona.
 */
export const VOICE_EFFORT = 'low';

/**
 * El ajuste que gobierna un turno. El chat escrito y la voz comparten el slot `default`, pero no lo que necesitan:
 * al hablar manda la velocidad, así que un turno hablado usa VOICE_EFFORT. Los slots con nombre propio (dibujo, web,
 * código, agentes) no se tocan: ya son tareas, no conversación.
 */
export function effortSetting({ slot = 'default', voice = false, efforts = {} } = {}) {
  if (voice && slot === 'default') return VOICE_EFFORT;
  return efforts?.[slot] ?? '';
}

/**
 * The level to send for a slot's setting, given what the model supports: null for off (or a model that can't think),
 * the level itself when the model takes it, else the nearest one above it (or the highest it has). `fallback` is what
 * "automatic" means ('low', or null where the app default is off).
 */
export function resolveEffort(setting, supported, fallback = 'low') {
  if (setting === 'off' || !supported?.length) return null;
  const want = setting || fallback;
  if (!want) return null;
  if (supported.includes(want)) return want;
  const at = LADDER.indexOf(want);
  return supported.find((l) => LADDER.indexOf(l) >= at) ?? supported[supported.length - 1];
}
