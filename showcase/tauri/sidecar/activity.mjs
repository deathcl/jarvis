// What Jarvis is doing and has done, in plain words, for the panel: "Leyendo notes.md" while a tool runs,
// then "Leyó notes.md" in the recent list. Only names a file, app or site,
// never a path, a command or what was typed.
// Either slash, whatever the OS: a Windows path must never show in full on a Mac, or the other way round.
const base = (p) => String(p ?? '').split(/[\\/]+/).filter(Boolean).at(-1) || 'una carpeta';
const host = (u) => { try { return new URL(String(u)).hostname.replace(/^www\./, ''); } catch { return 'una página'; } };
const short = (s, n = 28) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
const appOf = (t) => { t = String(t ?? '').trim(); return !t || t === 'screen' || t === 'front' || t.startsWith('window:') ? '' : short(t, 20); };

// [while it runs, once it's done] for a tool call; null for the ones that aren't worth a line.
export function describe(name, args = {}) {
  switch (name) {
    case 'take_screenshot': { const a = appOf(args.target); return a ? [`Viendo ${a}`, `Vio ${a}`] : ['Viendo tu pantalla', 'Vio tu pantalla']; }
    case 'list_windows': return ['Revisando tus ventanas', 'Revisó tus ventanas'];
    case 'read_window': { const a = appOf(args.target); return a ? [`Leyendo ${a}`, `Leyó ${a}`] : ['Leyendo una ventana', 'Leyó una ventana']; }
    case 'act_in_app': { const a = appOf(args.target); return a ? [`Trabajando en ${a}`, `Trabajó en ${a}`] : ['Trabajando en una aplicación', 'Trabajó en una aplicación']; }
    case 'draw': return (args.beats ?? []).length ? ['Dibujando en tu pantalla', 'Dibujó en tu pantalla'] : ['Modificando el dibujo', 'Modificó el dibujo'];
    case 'see_photo': return args.url ? [`Viendo una imagen en ${host(args.url)}`, `Vio una imagen en ${host(args.url)}`] : ['Viendo una imagen', 'Vio una imagen'];
    case 'read_file': return [`Leyendo ${short(base(args.path))}`, `Leyó ${short(base(args.path))}`];
    case 'list_files': return [`Buscando en ${short(base(args.dir))}`, `Buscó en ${short(base(args.dir))}`];
    case 'search_files': return ['Buscando en tus archivos', 'Buscó en tus archivos'];
    case 'write_file': return [`Guardando ${short(base(args.path))}`, `Guardó ${short(base(args.path))}`];
    case 'run_command': return ['Ejecutando un comando', 'Ejecutó un comando'];
    case 'web_fetch': return [`Abriendo ${host(args.url)}`, `Leyó ${host(args.url)}`];
    case 'web_search': return ['Buscando en internet', 'Buscó en internet'];
    case 'remember_commitment': return ['Añadiendo un recordatorio', 'Añadió un recordatorio'];
    case 'update_commitment': return ['Actualizando un recordatorio', 'Actualizó un recordatorio'];
    case 'forget_fact': return ['Olvidando', 'Olvidó'];
    case 'start_focus': return ['Iniciando un bloque de concentración', 'Inició un bloque de concentración'];
    case 'stop_focus': return ['Terminando el bloque de concentración', 'Terminó el bloque de concentración'];
    case 'snooze_reminder': return ['Posponiendo un recordatorio', 'Pospuso un recordatorio'];
    case 'use_skill': return [`Siguiendo ${short(args.name)}`, `Siguió ${short(args.name)}`];
    case 'save_skill': return [`Aprendiendo ${short(args.name)}`, `Aprendió: ${short(args.name)}`];
    case 'forget_skill': return ['Olvidando una habilidad', 'Olvidó una habilidad'];
    case 'add_connection': return args.name ? [`Conectando ${short(args.name)}`, `Conectó ${short(args.name)}`] : ['Revisando conexiones', 'Revisó conexiones'];
    case 'remove_connection': return [`Eliminando ${short(args.name)}`, `Eliminó ${short(args.name)}`];
    case 'connection_tools': return [`Revisando ${short(args.server)}`, `Revisó ${short(args.server)}`];
    case 'use_connection': return [`Usando ${short(args.server)}`, `Usó ${short(args.server)}`];
    case 'schedule_job': return [`Programando ${short(args.title)}`, `Programó ${short(args.title)}`];
    case 'update_job': return args.action === 'run_now' ? ['Iniciando una tarea', 'Inició una tarea'] : ['Actualizando una tarea', 'Actualizó una tarea'];
    case 'open': {
      const t = String(args.target ?? '');
      const what = /^https?:\/\//i.test(t) ? host(t) : short(base(t));
      return [`Abriendo ${what}`, `Abrió ${what}`];
    }
    default: return null;
  }
}

// The recent list: newest first, at most `max` lines. A failed tool says so.
export function createActivity({ max = 12, now = () => Date.now() } = {}) {
  const recent = [];
  const running = new Map();
  const add = (kind, text) => { recent.unshift({ at: now(), kind, text }); recent.length = Math.min(recent.length, max); };
  return {
    recent,
    asked(text) { add('ask', short(text, 80)); },
    // A drawing handed part of the work on: said in the list like anything else it did.
    handoff(task) { add('did', `Delegado: ${short(task, 60)}`); },
    // A skill the learning pass kept, so nothing is learned silently.
    learned(name, updated = false) { add('did', `${updated ? 'Mejoró' : 'Aprendió'}: ${short(name, 60)}`); },
    // Every tool is tracked, even ones with no line, so stopped() can say which never finished.
    start(id, name, args) { const d = describe(name, args); running.set(id, d); return d?.[0] ?? null; },
    end(id, isError) { const d = running.get(id); running.delete(id); if (d) add(isError ? 'bad' : 'did', isError ? `No se pudo completar: ${d[1].charAt(0).toLowerCase()}${d[1].slice(1)}` : d[1]); },
    // What it's doing right now (the newest tool still running), or null.
    doing() { return [...running.values()].filter(Boolean).at(-1)?.[0] ?? null; },
    // The request ended: the ids of tools that never reported back (it was cancelled mid-call).
    stopped() { const left = [...running.keys()]; running.clear(); return left; },
  };
}
