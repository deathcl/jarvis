// La píldora de la llamada (showcase/jarvis/live-button.js, cableada por host.js): verde sin llamada, roja con la
// llamada abierta, con el estado que manda el sidecar y no con lo que la página crea (S3, S4), un `live_toggle` por
// pulsación (S5) y sin píldora donde Live no es el modo de voz.
// Corre con: node test/livebutton.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const GREEN = '#3ddc84', RED = '#ff5a52';
const noop = () => {};
const read = (name) => fs.readFileSync(new URL(`../../../jarvis/${name}`, import.meta.url), 'utf8');

// Una página de mentira con lo que tocan host.js y live-button.js, y nada más. El rectángulo de cada elemento es
// fijo (1000, 500, 84x26), que es donde el cursor tiene que estar para que la píldora cuente como pulsable.
function boot({ linux = null } = {}) {
  const calls = [], nodes = [], ticks = [], bubbles = [];
  const mk = (tag) => {
    const e = {
      tag, style: {}, textContent: '', children: [], attrs: {}, listeners: {},
      rect: { left: 1000, top: 500, width: 84, height: 26 },
      // className y classList son lo mismo, como en el navegador (quien busca la píldora la busca por su clase).
      classList: { s: new Set(), add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); }, contains(c) { return this.s.has(c); },
        toggle(c, on) { const want = on === undefined ? !this.s.has(c) : !!on; if (want) this.s.add(c); else this.s.delete(c); return want; } },
      get className() { return [...e.classList.s].join(' '); },
      set className(v) { e.classList.s = new Set(String(v).split(/\s+/).filter(Boolean)); },
      setAttribute(k, v) { e.attrs[k] = String(v); }, getAttribute(k) { return e.attrs[k] ?? null; },
      addEventListener(t, f) { (e.listeners[t] ??= []).push(f); },
      append(...kids) { e.children.push(...kids); }, appendChild(k) { e.children.push(k); return k; },
      remove: noop, focus: noop, blur: noop,
      getBoundingClientRect: () => ({ ...e.rect, right: e.rect.left + e.rect.width, bottom: e.rect.top + e.rect.height }),
      fire(t, ev = {}) { for (const f of e.listeners[t] ?? []) f({ preventDefault: noop, target: e, ...ev }); },
      get offsetWidth() { return e.rect.width; }, get offsetHeight() { return e.rect.height; },
    };
    nodes.push(e);
    return e;
  };
  const bubble = (kind, opts = {}) => {
    const b = { kind, opts, text: '', closed: false, busy: false,
      set(t) { b.text = t; return b; }, processing() { b.busy = true; return b; },
      close() { b.closed = true; }, end() { b.closed = true; }, append() {}, focus() {}, get open() { return !b.closed; } };
    bubbles.push(b);
    return b;
  };
  const agent = { visible: true, pos: { x: 0, y: 0, r: 10 }, hide: noop, setAuto: noop, show: () => false, act: noop, working: noop, hush: noop, typing: () => false,
    listen: (o) => bubble('listen', o), prompt: (o) => bubble('prompt', o), say: (_, o) => bubble('say', o), think: () => bubble('think') };
  const Jarvis = { ptr: () => false, hitTest: () => false, hitBox: () => null, setSafe: noop, tiles: [{ creature: { agent } }] };
  const win = {
    JARVIS_LINUX: linux,
    __TAURI__: { core: { invoke: (cmd, args) => { calls.push([cmd, args]); return Promise.resolve(true); } } },
    Jarvis,
  };
  const body = mk('body'), head = mk('head');
  const sandbox = {
    window: win, Jarvis, console, Math, JSON, Promise, Set, Map, Array, Object, String, Number, RegExp, Date,
    navigator: { platform: 'MacIntel' }, performance,
    document: { createElement: mk, addEventListener: noop, body, head, documentElement: mk('html'), hidden: false },
    addEventListener: noop, dispatchEvent: noop, Event: class { constructor(t) { this.type = t; } },
    setTimeout: noop, clearTimeout: noop, clearInterval: noop, setInterval: (fn) => { ticks.push(fn); return 0; },
    matchMedia: () => ({ matches: false, addEventListener: noop }), requestAnimationFrame: noop,
    innerWidth: 1512, innerHeight: 982,
  };
  const ctx = vm.createContext(sandbox);
  vm.runInContext(read('live-button.js'), ctx);
  vm.runInContext(read('host.js'), ctx);
  const sent = () => calls.filter(([c]) => c === 'sidecar_send').map(([, a]) => JSON.parse(JSON.stringify(a.msg))); // fuera del realm del vm
  const tick = () => { for (const f of ticks) f(); };
  const pill = () => nodes.find((n) => n.classList.contains('lvb')) ?? null;
  return { host: win.__jarvisHost, ptr: win.__jarvisPtr, calls, sent, tick, pill, nodes, bubbles, Jarvis };
}

// --- cómo se ve el estado, sin DOM ---
{
  const lb = boot().Jarvis.liveButton;
  assert.equal(lb.isOpen('closed'), false, 'sin llamada no hay llamada abierta');
  assert.equal(lb.look('closed').color, GREEN, 'sin llamada: verde');
  assert.equal(lb.look('closed').label, 'Llamar', 'en verde la pulsación abre');
  for (const s of ['connecting', 'listening', 'thinking']) {
    assert.equal(lb.isOpen(s), true, `${s} es una llamada en marcha`);
    assert.equal(lb.look(s).color, RED, `${s}: rojo`);
    assert.equal(lb.look(s).label, 'Colgar', 'en rojo la pulsación cuelga');
  }
}

// --- la píldora en el escritorio ---
{
  const { host, ptr, sent, pill, Jarvis, calls } = boot();
  // Donde Live no es el modo de voz (Classic) el sidecar no la anuncia y no hay píldora: nada que pulsar.
  assert.equal(Jarvis.liveButton.visible, false, 'al arrancar, sin noticias del sidecar, no hay píldora');
  assert.equal(Jarvis.liveButton.hit(1010, 510), false, 'oculta no recibe clics');
  host({ kind: 'live', state: 'closed' });
  assert.equal(Jarvis.liveButton.visible, false, 'el estado de la llamada no la hace aparecer por su cuenta');

  // El sidecar dice que Live es el modo: verde, y la pulsación abre.
  host({ kind: 'live', available: true });
  assert.equal(Jarvis.liveButton.visible, true, 'con Live como modo, la píldora se ve');
  assert.equal(Jarvis.liveButton.color, GREEN, 'sin llamada: verde');
  assert.equal(pill().style.color, GREEN, 'el color que se pinta sale del estado');
  assert.ok(pill().classList.contains('on'), 'la píldora está puesta');
  assert.deepEqual(sent().filter((m) => m.type === 'live_toggle'), [], 'verla no manda nada');

  const tap = () => pill().fire('click');
  tap();
  assert.deepEqual(sent().filter((m) => m.type === 'live_toggle'), [{ type: 'live_toggle' }], 'pulsar manda live_toggle');
  // Nadie pinta la llamada por su cuenta: hasta que el sidecar no dice nada, la píldora sigue verde (S4).
  assert.equal(Jarvis.liveButton.color, GREEN, 'pulsar no cambia el color: manda el sidecar');

  // Dos pulsaciones seguidas no abren dos sesiones: el botón solo manda live_toggle, que cuelga lo abierto (S5).
  tap();
  assert.deepEqual(sent().filter((m) => m.type === 'live_toggle'), [{ type: 'live_toggle' }, { type: 'live_toggle' }], 'una pulsación, un live_toggle');
  assert.deepEqual(sent().map((m) => m.type).filter((t) => t !== 'ui_ready'), ['live_toggle', 'live_toggle'], 'no hay ningún otro mensaje de apertura');

  // El sidecar abre la llamada: rojo, y la pulsación cuelga.
  host({ kind: 'live', state: 'connecting' });
  assert.equal(Jarvis.liveButton.color, RED, 'conectando ya es una llamada abierta');
  assert.equal(pill().style.color, RED, 'el rojo se pinta');
  assert.equal(pill().children.map((c) => c.textContent).find(Boolean), 'Colgar', 'en rojo dice colgar');
  tap();
  assert.deepEqual(sent().filter((m) => m.type === 'live_toggle').at(-1), { type: 'live_toggle' }, 'en rojo la pulsación cuelga (live_toggle)');

  // La sesión se cae sola (red, error del proveedor, plazo): el sidecar lo dice y vuelve a verde sin tocar nada (S4).
  const before = sent().length;
  host({ kind: 'live', state: 'closed' });
  assert.equal(Jarvis.liveButton.color, GREEN, 'la llamada se cerró sola: verde otra vez');
  assert.equal(pill().style.color, GREEN);
  assert.equal(sent().length, before, 'volver a verde no manda nada al sidecar');

  // La ventana es de paso al clic: con el cursor encima de la píldora, cuenta como pulsable; fuera, no.
  const hot = () => calls.filter(([c]) => c === 'set_hot').at(-1)?.[1].hot;
  ptr(1010, 510, performance.now());
  assert.equal(hot(), true, 'el cursor sobre la píldora la hace pulsable');
  ptr(10, 10, performance.now());
  assert.equal(hot(), false, 'fuera de la píldora, el clic sigue yendo a la app de debajo');

  // Y si Live deja de serlo (cambio a Clásico), se va.
  host({ kind: 'live', available: false });
  assert.equal(Jarvis.liveButton.visible, false, 'en Clásico no hay píldora');
  assert.equal(Jarvis.liveButton.hit(1010, 510), false);
}

// --- Linux: la ventana recorta sus zonas de clic, así que la píldora tiene que ir en la lista ---
{
  const { host, tick, pill, calls } = boot({ linux: 'x11' });
  host({ kind: 'live', available: true });
  tick();
  const rects = calls.filter(([c]) => c === 'set_hit_rects').at(-1)?.[1].rects ?? [];
  const covers = (r) => r[0] <= 1000 && r[1] <= 500 && r[0] + r[2] >= 1084 && r[1] + r[3] >= 526;
  const tuples = rects.map((_, i) => rects.slice(i, i + 4)).filter((r) => r.length === 4);
  assert.ok(tuples.some(covers), `la píldora está en las zonas de clic (${JSON.stringify(rects)})`);
  assert.equal(pill().style.right, '16px', 'pegada a la derecha, dentro del área segura');
  assert.equal(pill().style.bottom, '16px', 'y abajo');
}

// --- lo que ya había en onLive sigue igual (la burbuja de escucha de la llamada) ---
{
  const { host, bubbles } = boot();
  const listened = () => bubbles.filter((b) => b.kind === 'listen');
  host({ kind: 'live', available: true });
  host({ kind: 'live', state: 'connecting', hint: 'En vivo · Conectando…' });
  host({ kind: 'live', state: 'listening', hint: 'En vivo · Escuchando…' });
  assert.equal(listened().length > 0, true, 'la llamada sigue abriendo su burbuja de escucha');
  host({ kind: 'live', state: 'closed' });
  assert.ok(listened().every((n) => n.closed), 'colgar sigue cerrando la burbuja');
}

console.log('live button tests: passed');
