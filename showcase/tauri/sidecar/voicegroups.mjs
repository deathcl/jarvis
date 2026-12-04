// Qué herramientas viajan en cada turno. Medido antes de decidir: `draw` sola pesa 17 958 B, más que las otras
// 30 juntas, y su esquema (10 473 B) es el doble de su descripción porque `beats` anida objetos.
//
// El conjunto por defecto es voz base + dibujo: ahorra ~23 % y no obliga a un turno previo de activación. Cargar
// `draw` bajo demanda costaría un viaje de ~1,6 s justo en el turno que quiere dibujar, que es el peor momento.
//
// Lo que se queda fuera (pantalla, trabajos, skills) se activa cuando el turno lo pide: son dominios que se anuncian
// solos ("abre la app", "recuérdame", "instala una skill") y no hacen falta para conversar.

/** Siempre en el turno: conversar, buscar, recordar, leer y mirar. */
export const BASE = [
  'open', 'web_search', 'web_fetch',
  'remember_commitment', 'update_commitment', 'list_commitments', 'snooze_reminder', 'show_list', 'forget_fact',
  'search_files', 'read_file', 'list_files', 'take_screenshot', 'see_photo',
];

/** Se quedan fuera salvo que el turno las pida. */
export const ON_DEMAND = {
  pantalla: ['read_window', 'act_in_app', 'list_windows', 'plan_steps', 'run_command', 'write_file', 'start_focus', 'stop_focus'],
  dibujo: ['draw'],
  trabajos: ['schedule_job', 'update_job', 'list_jobs'],
  skills: ['install_skill', 'save_skill', 'use_skill', 'search_skills', 'forget_skill'],
};

/** Las que nunca se quitan, para que el agente no pierda capacidades que no se anuncian solas. */
export const ALWAYS = new Set([...BASE, ...ON_DEMAND.dibujo]);

/** Palabras que piden un grupo. Se buscan en el mensaje del usuario, sin distinguir mayúsculas ni acentos. */
const HINTS = {
  pantalla: ['pantalla', 'ventana', 'app', 'aplicacion', 'aplicación', 'navegador', 'chrome', 'escribe', 'rellena', 'haz clic', 'abre la', 'ejecuta', 'comando', 'terminal', 'esquiva', 'formulario', 'boton', 'botón'],
  trabajos: ['recuerdame', 'recuérdame', 'recordatorio', 'agenda', 'programa', 'cada dia', 'cada día', 'todos los', 'tarea programada'],
  skills: ['skill', 'instala', 'aprende a', 'guarda esto como', 'rutina'],
};

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * Los nombres que se envían este turno. `text` es lo que escribió o dijo la persona: si nombra un dominio, ese
 * grupo viaja con el turno, para no perder un viaje activándolo después.
 */
export function toolsForTurn(text, { all = null } = {}) {
  const t = norm(text);
  const keep = new Set(ALWAYS);
  for (const [grupo, palabras] of Object.entries(HINTS)) {
    if (!palabras.some((p) => t.includes(norm(p)))) continue;
    for (const n of ON_DEMAND[grupo]) keep.add(n);
  }
  return keep;
}

/** Filtra la lista real de herramientas del sidecar. */
export function filterTools(tools, text) {
  const keep = toolsForTurn(text);
  // Una herramienta que no está en ningún grupo (agentes, MCP, about, web) nunca se quita.
  const known = new Set([...BASE, ...Object.values(ON_DEMAND).flat()]);
  return tools.filter((t) => !known.has(t.name) || keep.has(t.name));
}
