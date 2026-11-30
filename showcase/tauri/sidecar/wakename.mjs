// The wake word's name: Jarvis ("Hey Jarvis"), or one the user picks ("Hey Friday"). The voice helper
// (voice/main.swift, WakeWord.setName) applies the same rule; this one turns a typed name into one to save, or says
// why not, before it gets that far.
export const DEFAULT_WAKE_NAME = 'Jarvis';
// Words people say all the time: as a wake name, "Hey there"-style chatter would wake Jarvis.
const COMMON = new Set(['hello', 'there', 'okay', 'yeah', 'thanks', 'sorry', 'right', 'what', 'this', 'that', 'with', 'have',
  'just', 'like', 'about', 'would', 'could', 'really', 'maybe', 'guys', 'everyone', 'everybody', 'buddy', 'listen', 'look',
  'siri', 'alexa', 'google']);

/** Typed text → { ok: true, name } (name '' means back to Jarvis) or { ok: false, why }. */
export function cleanWakeName(raw) {
  const t = String(raw ?? '').trim().replace(/^(hey|hi|hola)[\s,]+/i, '');
  if (!t || /^jarvis$/i.test(t)) return { ok: true, name: '' };
  if (/\s/.test(t)) return { ok: false, why: 'Una sola palabra, por favor, como Friday.' };
  const w = t.replace(/[^\p{L}]/gu, '');
  if (w.length !== t.length) return { ok: false, why: 'Solo letras, por favor.' };
  if (w.length < 4) return { ok: false, why: 'Al menos 4 letras para evitar activaciones por error.' };
  if (w.length > 20) return { ok: false, why: 'Como máximo, 20 letras.' };
  if (COMMON.has(w.toLowerCase())) return { ok: false, why: `«${w}» es una palabra habitual o activa otro asistente. Elige un nombre.` };
  return { ok: true, name: w[0].toUpperCase() + w.slice(1).toLowerCase() };
}

export const wakeName = (config) => config?.wakeName || DEFAULT_WAKE_NAME;
