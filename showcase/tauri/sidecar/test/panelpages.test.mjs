// The panel's pages: every sidebar button has its pane and its render function, the About page is gone (nothing
// links to it, and an old request for it opens Home), and the Second brain page is there. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const read = (p) => fs.readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const html = read('../../../panel/index.html'), js = read('../../../panel/panel.js');
const navPages = [...html.matchAll(/data-page="([a-z]+)"/g)].map((x) => x[1]);
const panes = [...html.matchAll(/id="pane-([a-z]+)"/g)].map((x) => x[1]);
const PANES = js.match(/const PANES = \{([^}]+)\}/)[1].split(',').map((x) => x.trim().split(':')[0].trim()).filter(Boolean);
assert.deepEqual(navPages, panes, 'a pane per sidebar button, in order');
assert.deepEqual(PANES, navPages, 'a render function per page, in order');
assert.ok(navPages.includes('secondbrain') && /function secondBrainPage\(\)/.test(js), 'the Second brain page');
assert.match(html, /<html lang="es">/);
assert.match(html, /id="nav-secondbrain"[^>]*>Segundo cerebro</);
// IA propia: NVIDIA NIM de serie y cualquier endpoint compatible con OpenAI.
assert.ok(navPages.includes('custom') && /function customPage\(\)/.test(js), 'la página IA propia');
assert.match(html, /id="nav-custom"[^>]*>IA propia</);
assert.match(js, /type: 'panel_custom'/);
assert.ok(!/console\.log|TODO|FIXME/.test(js.slice(js.indexOf('function customPage()'), js.indexOf('function customPage()') + 6000)), 'sin restos');
// Memoria Hindsight: apagada por defecto, con su estado y su comprobación, y sin jerga en inglés.
assert.match(js, /function hindsightSettings\(\)/);
assert.match(js, /act\('hindsight'\)/);
assert.match(js, /act\('hindsight_check'\)/);
const hInd = js.indexOf('function hindsightSettings()');
const hBlock = js.slice(hInd, js.indexOf('function memory()', hInd));
for (const k of ['off', 'checking', 'ready', 'offline', 'invalid']) {
  assert.ok(hBlock.includes(k + ':'), `la fase ${k} tiene su mensaje`);
}
assert.ok(!/Hindsight (is|unavailable|memory)/.test(hBlock), 'los mensajes van en español');

// About: no button, pane, render code or link left.
assert.ok(!navPages.includes('about') && !/nav-about|pane-about/.test(html));
assert.ok(!/aboutPage|function maker|const KEN\b|show\('about'/.test(js), 'no About render code');
for (const f of ['../sidekick.mjs', '../../src-tauri/src/main.rs', '../../../jarvis/host.js', '../../../onboarding/onboarding.js']) {
  let t = ''; try { t = read(f); } catch { continue; }
  assert.ok(!/openPanel\('about'\)|tab: 'about'|"about"\)|page=about/.test(t), `${f} opens no About page`);
}
// Its help links moved to General, and the manual says so.
assert.match(js, /group\('Ayuda', null, null,[^]*Guardar diagnóstico/);
const { aboutJarvis } = await import('../about.mjs');
const man = aboutJarvis({ name: 'R', looks: ['A', 'B'], mac: true, linux: false, snap: true, pointer: true, voice: true, hotkeys: true, wake: true });
assert.ok(!/and About \(|in About/.test(man), 'the manual has no About page');
assert.match(man, /Segundo cerebro \(/);

// A request for a page that's gone (an old 'about') falls back to Home instead of throwing: run show()'s guard.
const guard = js.match(/if \(!PANES\[name\]\) name = [^;]+;/)[0];
const show = vm.runInNewContext(`(name) => { ${guard} return name; }`, { PANES: Object.fromEntries(PANES.map((k) => [k, 1])) });
assert.equal(show('about'), 'home');
assert.equal(show('settings'), 'model');
assert.equal(show('secondbrain'), 'secondbrain');

// ---------- IA propia: los modelos de un proveedor van en su desplegable, no volcados en la página ----------
// Un endpoint lista cientos de identificadores y se adoptan como modelos del proveedor (custom.mjs adoptListed):
// pintar uno por fila dejaba la ventana con un scroll larguísimo. customProvider() se ejecuta aquí tal cual, con un
// DOM de mentira, sobre el árbol que produce: un desplegable por proveedor, y lo elegido en él es lo que mandan los
// enlaces (Usar, visión, Quitar).
const cut = (from, to) => {
  const i = js.indexOf(from);
  assert.ok(i > 0, `panel.js: falta «${from}»`);
  const j = js.indexOf(to, i);
  assert.ok(j > i, `panel.js: falta «${to}» después de «${from}»`);
  return js.slice(i, j);
};
const nodeSrc = cut('const el = (tag, props = {}, ...kids) =>', 'const btn = (label, onclick');
const btnSrc = cut('const btn = (label, onclick', "// A row's action, played out");
const providerSrc = cut('const cf = () =>', 'function customPage() {');

// An element of the fake page: what el(), btn(), link() and customField() touch, and nothing else.
const mk = (tag, kids = []) => {
  const n = {
    tag, className: '', id: '', value: '', textContent: '', hidden: false, disabled: false, style: {}, children: [], listeners: {}, attrs: {},
    setAttribute(k, v) { n.attrs[k] = String(v); }, getAttribute(k) { return n.attrs[k] ?? null; },
    addEventListener(t, f) { (n.listeners[t] ??= []).push(f); },
    append(...c) { n.children.push(...c); }, appendChild(k) { n.children.push(k); return k; },
    remove() {}, focus() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 }),
    querySelector(sel) { return walk(n).find((x) => x.tag === sel) ?? null; },
  };
  n.children.push(...kids);
  return n;
};
const kids = (n) => (n && Array.isArray(n.children) ? n.children.filter((c) => c && typeof c === 'object') : []);
const walk = (root) => kids(root).flatMap((c) => [c, ...walk(c)]);
const byTag = (root, tag) => walk(root).filter((n) => n.tag === tag);
const fire = (n, type, ev = {}) => (n.listeners[type] ?? []).forEach((f) => f({ preventDefault: () => {}, target: n, ...ev }));
// Something the page sent, out of the vm's realm (deepEqual compares prototypes).
const sent = (x) => JSON.parse(JSON.stringify(x));

// customProvider with the panel's real el/btn/link/cf/custom/customField and fakes for the rest of the page.
function bootPanel() {
  const calls = [];
  const ctx = {
    document: { createElement: (t) => mk(t), getElementById: () => null, querySelector: () => null },
    state: { model: null }, ui: { cf: undefined, key: null, arm: null },
    send: (m) => calls.push(['send', m]), custom: (op, extra) => calls.push(['send', { type: 'panel_custom', op, ...extra }]),
    act: (id) => calls.push(['act', id]), render: (k) => calls.push(['render', k]), $: () => null,
    keyForm: (id) => mk('div'), armed: (label, yes, k) => { const b = mk('button'); b.className = 'link danger arm'; b.attrs['data-k'] = k; return b; },
    console, String, Number, Boolean, Object, Array, Set, Map, JSON, Math, Promise, RegExp, Date,
  };
  vm.createContext(ctx);
  const { customProvider: fn, cf } = vm.runInContext(`(() => {\n${nodeSrc}\n${btnSrc}\n${providerSrc}\nreturn { customProvider, cf }; })()`, ctx);
  // The page itself opens the fields before drawing a provider (customPage starts with cf()), so the tree has them.
  return { calls, ui: ctx.ui, state: ctx.state, provider: (p) => { cf(); return fn(p); } };
}
// A provider whose endpoint listed `count` models: all of them are its own models, all of them in the page today.
const customProviderOf = (count) => {
  const models = Array.from({ length: count }, (_, i) => ({ id: `modelo-${String(i).padStart(2, '0')}`, vision: i % 2 === 0 }));
  return { id: 'mio', name: 'Mi Ollama', baseUrl: 'http://127.0.0.1:11434/v1', builtin: false, keyless: true, hasKey: false, ready: true, loading: false, models, listed: models.map((m) => m.id) };
};
const rows = (tree) => walk(tree).filter((n) => n.className === 'setting');

{ // Un desplegable por proveedor, con un modelo por opción, y ninguna fila por modelo.
  const P = bootPanel(), tree = P.provider(customProviderOf(60));
  const sels = byTag(tree, 'select');
  assert.equal(sels.length, 1, 'los modelos de un proveedor van en su propio desplegable');
  assert.equal(sels[0].attrs['aria-label'], 'Modelo de Mi Ollama', 'el desplegable dice de qué proveedor es');
  assert.deepEqual(byTag(sels[0], 'option').map((o) => o.textContent), customProviderOf(60).models.map((m) => m.id), 'un modelo por opción');
  assert.deepEqual(byTag(tree, 'ul').map((u) => u.children.length), [], 'ningún modelo se vuelca como lista en la página');
  // La tarjeta no crece con la lista: 60 modelos ocupan lo mismo que dos.
  assert.equal(rows(P.provider(customProviderOf(60))).length, rows(P.provider(customProviderOf(2))).length, 'la tarjeta no crece con el número de modelos');
  assert.ok(rows(tree).length <= 5, `la tarjeta del proveedor mide lo mismo con 60 modelos que sin ellos (${rows(tree).length} filas)`);
  console.log('custom provider models dropdown: passed');
}

{ // Lo elegido en el desplegable es lo que mandan los enlaces.
  const P = bootPanel();
  const selOf = (tree) => byTag(tree, 'select')[0];
  const linkOf = (tree, k) => walk(tree).find((n) => n.attrs['data-k'] === k);
  // Sin modelo en uso, el desplegable abre en el primero, y Usar lo manda.
  let tree = P.provider(customProviderOf(60));
  assert.equal(byTag(selOf(tree), 'option').find((o) => o.selected).textContent, 'modelo-00', 'abre en el primer modelo');
  fire(linkOf(tree, 'use:mio'), 'click');
  assert.deepEqual(P.calls.at(-1), ['act', 'model:mio:mio/modelo-00'], 'Usar manda el modelo elegido');
  // Elegir otro en el desplegable lo deja elegido (también al repintar) y los enlaces van a por él.
  fire(selOf(tree), 'change', { target: { value: 'modelo-05' } });
  assert.equal(P.ui.cf.pick.mio, 'modelo-05', 'la elección se guarda entre dibujados');
  assert.deepEqual(P.calls.at(-1), ['render', 'pick:mio'], 'y la tarjeta se repinta');
  tree = P.provider(customProviderOf(60));
  assert.equal(byTag(selOf(tree), 'option').find((o) => o.selected).textContent, 'modelo-05', 'el repintado mantiene lo elegido');
  fire(linkOf(tree, 'use:mio'), 'click');
  assert.deepEqual(P.calls.at(-1), ['act', 'model:mio:mio/modelo-05'], 'Usar manda el modelo elegido, no el primero');
  fire(linkOf(tree, 'vis:mio'), 'click');
  assert.deepEqual(sent(P.calls.at(-1)), ['send', { type: 'panel_custom', op: 'vision', id: 'mio', model: 'modelo-05' }], 'la visión es la del elegido');
  fire(linkOf(tree, 'rmm:mio'), 'click');
  assert.deepEqual(sent(P.calls.at(-1)), ['send', { type: 'panel_custom', op: 'remove_model', id: 'mio', model: 'modelo-05' }], 'Quitar quita el elegido');
  // Sin nada elegido aún, el que está en uso abre elegido, lo dice, y no ofrece Usar.
  const Q = bootPanel();
  Q.state.model = { provider: 'mio', id: 'mio/modelo-07', name: 'modelo-07', providerLabel: 'Mi Ollama' };
  const inUse = Q.provider(customProviderOf(60));
  assert.equal(byTag(selOf(inUse), 'option').find((o) => o.selected).textContent, 'modelo-07', 'abre en el que está en uso');
  assert.ok(walk(inUse).some((n) => n.tag === 'small' && /En uso/.test(n.textContent)), 'dice que está en uso');
  assert.equal(linkOf(inUse, 'use:mio'), undefined, 'en uso, no hay nada que usar');
  // Lo que ve el elegido se dice, y su enlace lo cambia: el 05 es impar (solo texto).
  tree = P.provider(customProviderOf(60));
  assert.equal(linkOf(tree, 'vis:mio').textContent, 'Dar visión', 'un modelo de solo texto ofrece darle visión');
  console.log('custom provider model actions: passed');
}

{ // Lo que ya había sigue igual: sin modelos, el aviso; añadir a mano; cargar la lista; sugerencias de NVIDIA.
  const P = bootPanel();
  const empty = { ...customProviderOf(0), models: [], listed: null };
  const tree = P.provider(empty);
  assert.equal(byTag(tree, 'select').length, 0, 'sin modelos no hay desplegable');
  assert.ok(walk(tree).some((n) => n.className === 'empty' && /Todavía no hay modelos/.test(n.textContent)), 'sin modelos, el aviso');
  const input = byTag(tree, 'input').find((n) => n.id === 'addm-mio');
  assert.ok(input, 'el campo para añadir un identificador sigue ahí');
  input.value = 'llama3.2';
  fire(input, 'input');
  fire(walk(tree).find((n) => n.attrs['data-k'] === 'addmb:mio'), 'click');
  assert.deepEqual(sent(P.calls.filter((c) => c[0] === 'send').at(-1)), ['send', { type: 'panel_custom', op: 'add_model', id: 'mio', model: 'llama3.2' }], 'Añadir manda el identificador escrito');
  const listLink = walk(tree).find((n) => n.attrs['data-k'] === 'list:mio');
  assert.equal(listLink.disabled, false, 'con endpoint sin clave se puede cargar la lista');
  fire(listLink, 'click');
  assert.deepEqual(sent(P.calls.at(-1)), ['send', { type: 'panel_custom', op: 'list_models', id: 'mio' }], 'Cargar modelos pide la lista');
  // NVIDIA: lo sugerido que aún no es modelo llega como sugerencias del campo de añadir.
  const nv = P.provider({ ...empty, builtin: true, keyless: false, hasKey: true, suggested: ['meta/llama-3.3-70b-instruct'] });
  assert.deepEqual(byTag(nv, 'datalist').map((d) => d.children.map((o) => o.value)), [['meta/llama-3.3-70b-instruct']], 'las sugerencias siguen en su datalist');
  console.log('custom provider add and list: passed');
}

console.log('panel pages tests: passed');
