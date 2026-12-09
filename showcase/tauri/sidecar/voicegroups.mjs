// Qué herramientas viajan en cada turno. Medido antes de decidir: `draw` sola pesa 18 057 B, más que las otras
// 30 juntas, y su esquema (10 473 B) es el doble de su descripción porque `beats` anida objetos.
//
// El conjunto por defecto es base: ahorra ~23 % y no obliga a un turno previo de activación. `draw` solo viaja
// cuando el mensaje nombra el dibujo, hable o escriba: es el 50 % del catálogo (15.047 B de 30.248 B) y se paga en
// cada turno. La petición se anuncia sola («dibújame», «un diagrama», «un gráfico»), así que dejarla fuera no cuesta
// un viaje extra: al contrario, cargarla siempre costaba 15 KB en las frases que no dibujan nada.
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
export const ALWAYS = new Set(BASE);

/** Palabras que piden un grupo. Se buscan en el mensaje del usuario, sin distinguir mayúsculas ni acentos. */
const HINTS = {
  pantalla: ['pantalla', 'ventana', 'app', 'aplicacion', 'aplicación', 'navegador', 'chrome', 'escribe', 'rellena', 'haz clic', 'abre la', 'ejecuta', 'comando', 'terminal', 'esquiva', 'formulario', 'boton', 'botón'],
  dibujo: ['dibuja', 'dibujame', 'dibújame', 'dibujo', 'muestrame', 'muéstrame', 'ensename', 'enséñame', 'grafico', 'gráfico', 'grafica', 'gráfica', 'diagrama', 'esquema', 'señala', 'senala', 'subraya', 'resalta', 'rodealo', 'ródealo', 'mapa', 'tabla', 'linea de tiempo', 'línea de tiempo', 'paso a paso', 'explica con'],
  trabajos: ['recuerdame', 'recuérdame', 'recordatorio', 'agenda', 'programa', 'cada dia', 'cada día', 'todos los', 'tarea programada'],
  skills: ['skill', 'instala', 'aprende a', 'guarda esto como', 'rutina'],
};

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * Los nombres que se envían este turno. `text` es lo que escribió o dijo la persona: si nombra un dominio, ese
 * grupo viaja con el turno, para no perder un viaje activándolo después. El dibujo entra por la misma puerta que
 * los demás grupos: se pide con palabras, no se adivina.
 */
export function toolsForTurn(text) {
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

/**
 * La firma de un conjunto de herramientas. El agente se construye una vez y guarda las suyas, así que esta firma es
 * lo que dice si el de este turno sirve todavía. Importa que dos frases normales compartan firma: el prefijo
 * (prompt + herramientas) viaja en caché, y un conjunto distinto por turno la rompería en cada frase.
 */
export const listSignature = (list) => list.map((t) => t.name).join(' ');
