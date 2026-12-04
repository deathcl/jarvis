// The panel that opens from the menu bar or tray icon: a sidebar of pages. Home (what's going on) and Memory,
// then a page per group of settings: Model, Appearance, Speaking, Listening, Shortcuts, General, Second brain, and What's new.
// The sidecar owns every value: it sends the whole state when the panel opens and after each change, and the
// panel sends back the same actions the menu used ({type:'menu', id}). Opened in a plain browser it shows a
// labelled preview with sample data instead.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const TAURI = window.__TAURI__?.core?.invoke;
  const invoke = TAURI ?? preview();
  const send = (msg) => invoke('sidecar_send', { msg }).catch(() => {});
  const hide = () => invoke('panel_hide').catch(() => {});
  // An action from the menu's list. away: it happens on the desktop, so the panel steps aside first.
  const act = (id, away = false) => { if (away) hide(); send({ type: 'menu', id }); };

  let state = null, tab = 'home', deferred = false;
  // What's open in the panel itself: a key field (provider id, 'fish' or 'gemini'), the row action waiting for its
  // Confirm, each long list's page (pg) and how many rows fit on one (per, measured), Memory's tab and its search.
  const ui = { key: null, kind: {}, arm: null, add: { label: '', url: '', key: '', images: false }, addSent: null, pg: {}, per: {}, base: {}, rec: null, mtab: 'facts', tabs: {}, q: '', bindShown: new Set() };
  let armTimer = 0;
  const disarm = () => { clearTimeout(armTimer); if (ui.arm) { ui.arm = null; return true; } return false; };

  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'on') for (const [ev, f] of Object.entries(v)) n.addEventListener(ev, f);
      else if (k.startsWith('aria-') || k === 'role' || k.startsWith('data-')) n.setAttribute(k, String(v));
      else n[k] = v;
    }
    n.append(...kids.flat().filter((c) => c != null && c !== false));
    return n;
  };
  const btn = (label, onclick, { kind = 'ghost', k, disabled, wide, aria, title } = {}) =>
    el('button', { className: `px btn ${kind}${wide ? ' wide' : ''}`, type: 'button', textContent: label, disabled, title, 'data-k': k, 'aria-label': aria, on: { click: onclick } });
  const link = (label, onclick, { k, danger, aria, disabled } = {}) =>
    el('button', { className: `link${danger ? ' danger' : ''}`, type: 'button', textContent: label, 'data-k': k, 'aria-label': aria, disabled, on: { click: onclick } });
  // A row's action, played out: the row steps out, then the action goes. Re-rendering brings the list in line.
  // A block opening in place grows into its room and fades in; closing, the reverse. Marked with data-anim (its id).
  const shown = (n) => !n.hidden && n.getClientRects().length > 0;
  function grow(n, open) {
    if (REDUCED.matches || !shown(n)) return Promise.resolve();
    const h = n.offsetHeight, gap = parseFloat(getComputedStyle(n.parentElement).rowGap) || 0;
    n.classList.remove('appear', 'vanish'); void n.offsetWidth; n.classList.add(open ? 'appear' : 'vanish');
    const shut = { height: '0px', marginTop: `${-gap}px` }, full = { height: `${h}px`, marginTop: '0px' };
    n.style.overflow = 'hidden';
    return n.animate(open ? [shut, full] : [full, shut], { duration: open ? 200 : 160, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: open ? 'none' : 'forwards' })
      .finished.catch(() => {}).then(() => { n.style.overflow = ''; if (open) n.classList.remove('appear'); });
  }
  // Closes the open block `id` (animated), then runs then().
  const shutBlock = (id, then) => { const n = document.querySelector(`.pane [data-anim="${CSS.escape(id)}"]`); return n && shown(n) ? grow(n, false).then(then) : then(); };
  // The key field under a row: opens (closing another first), or closes if it's the one open.
  function toggleKey(id) {
    const prev = ui.key;
    if (prev === id) return closeKey();
    const open = () => { ui.key = id; render(`key-${id}`); };
    return prev ? shutBlock(`key-${prev}`, open) : open();
  }
  function closeKey() {
    const id = ui.key;
    if (!id) return;
    shutBlock(`key-${id}`, () => { if (ui.key === id) { ui.key = null; render(`addkey:${id}`); } });
  }
  // A row being removed dissolves out, then leaves the list at once (the rows below step up as it goes, so no empty
  // gap waits for the sidecar). Until the new state drops it, every redraw keeps it out, so it never blinks back; if
  // the removal didn't happen after a few seconds, it returns.
  const gone = new Map(); // the row's action key → when to give up on it
  const rowOf = (k) => document.querySelector(`.pane [data-k="${CSS.escape(k)}"]`)?.closest('li');
  const keepGone = () => { for (const [k, until] of gone) { if (Date.now() > until) gone.delete(k); else rowOf(k)?.classList.add('gone'); } };
  const leave = (from, id) => {
    const k = from.dataset.k, row = from.closest('li');
    if (k) gone.set(k, Date.now() + 4000);
    row?.classList.add('leaving');
    setTimeout(() => { row?.classList.add('gone'); act(id); }, REDUCED.matches ? 0 : 190);
    setTimeout(() => { if (k && gone.delete(k) && rowOf(k)) render(); }, 4100);
  };
  // Asks first in the same spot: the first press turns it into Confirm (for 4 s), the second does it.
  const armed = (label, yes, k, id, aria) => {
    const on = ui.arm === k;
    const b = el('button', { className: 'link danger arm', type: 'button', 'data-k': k, 'aria-pressed': String(on), 'aria-label': on ? `Confirmar: ${aria}` : aria },
      el('span', { className: 'no', textContent: label, 'aria-hidden': 'true' }), el('span', { className: 'yes', textContent: yes, 'aria-hidden': 'true' }));
    b.addEventListener('click', () => {
      if (ui.arm === k) { disarm(); b.setAttribute('aria-pressed', 'false'); return leave(b, id); }
      clearTimeout(armTimer); ui.arm = k; render(k);
      armTimer = setTimeout(() => { if (ui.arm === k) { ui.arm = null; render(); } }, 4000);
    });
    return b;
  };
  // A row's tick (done) or X (forget, drop) asks first, like Quit: pressed, it turns into Confirm in place while the
  // row's other button steps aside; pressed again it goes, left alone for 4 s it goes back.
  const PIX = {
    tick: [[0, 3], [1, 4], [2, 5], [3, 4], [4, 3], [5, 2], [6, 1]],
    x: [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 6], [6, 0], [5, 1], [4, 2], [2, 4], [1, 5], [0, 6]],
  };
  const pix = (name) => `<svg viewBox="0 0 14 14" width="14" height="14" shape-rendering="crispEdges" fill="currentColor">${PIX[name].map(([x, y]) => `<rect x="${x * 2}" y="${y * 2}" width="2" height="2"/>`).join('')}</svg>`;
  // Asking, it has no tooltip: the word on it says what it does.
  const armIcon = (b, on) => { b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', on ? `Confirmar: ${b.dataset.aria}` : b.dataset.aria); if (on) b.removeAttribute('data-tip'); else b.dataset.tip = b.dataset.name; };
  const calmIcons = () => { for (const o of document.querySelectorAll('.pane .ibtn[aria-pressed="true"]')) armIcon(o, false); };
  function iconArmed(icon, tip, k, id, aria) {
    const no = el('span', { className: 'no', 'aria-hidden': 'true' });
    no.innerHTML = pix(icon);
    const b = el('button', { className: `link ibtn${icon === 'x' ? ' danger' : ''}`, type: 'button', 'data-k': k, 'data-name': tip, 'data-aria': aria },
      no, el('span', { className: 'yes', textContent: 'Confirmar', 'aria-hidden': 'true' }));
    armIcon(b, ui.arm === k);
    b.addEventListener('click', () => {
      if (ui.arm === k) { disarm(); return leave(b, id); }
      const text = document.querySelector('.pane .arm[aria-pressed="true"]');
      disarm(); calmIcons(); if (text) render(k);
      const me = document.querySelector(`.pane [data-k="${CSS.escape(k)}"]`) ?? b;
      ui.arm = k; armIcon(me, true); hideTip();
      armTimer = setTimeout(() => { if (ui.arm !== k) return; ui.arm = null; const n = document.querySelector(`.pane [data-k="${CSS.escape(k)}"]`); if (n) armIcon(n, false); }, 4000);
    });
    return b;
  }
  // No title: the section is alone in its tab, which names it.
  const group = (title, desc, n, ...kids) => el('div', { className: 'group' },
    el('div', { className: 'ghead' }, title ? el('h2', {}, title, n != null ? el('span', { className: 'n', textContent: String(n) }) : null) : null, desc ? el('p', { textContent: desc }) : null),
    ...kids);
  // A page's tabs (Memory, Model, Appearance, Listening): one part of the page at a time. tabs: [id, label]; pick(id) switches.
  const tabRow = (label, panel, tabs, on, pick) => el('div', { className: 'tabs', role: 'tablist', 'aria-label': label }, tabs.map(([id, text]) => el('button', {
    className: 'tab', type: 'button', role: 'tab', id: `tab-${id}`, 'aria-selected': String(on === id), 'aria-controls': panel, tabIndex: on === id ? 0 : -1, 'data-k': `tab-${id}`,
    on: { click: () => { if (on !== id) { pick(id); disarm(); render(`tab-${id}`); } } },
  }, text)));
  // The tab picked on a page: the one kept from before when it's still offered, else the first.
  const pageTab = (page, tabs, first = tabs[0][0]) => (tabs.some(([id]) => id === ui.tabs[page]) ? ui.tabs[page] : first);
  const tabPanel = (id, on, ...kids) => el('div', { className: 'tabpanel', role: 'tabpanel', id, 'aria-labelledby': `tab-${on}` }, ...kids);
  const toggle = (label, hint, on, onflip, k) => el('div', { className: 'setting' },
    el('span', { id: `lbl-${k}` }, label, hint ? el('small', { textContent: hint, className: hint.length > 52 ? 'wrap' : '' }) : null), // a long hint wraps instead of running off the row
    el('button', { className: 'px switch', type: 'button', role: 'switch', 'aria-checked': String(!!on), 'aria-labelledby': `lbl-${k}`, 'data-k': k, on: { click: onflip } }));
  // tips: { value: text } shown in a tooltip on hover or keyboard focus, and read out as the option's description.
  const picks = (label, list, value, pick, k, tips = null) => el('div', { className: 'picks', role: 'radiogroup', 'aria-label': label },
    list.map(([v, text]) => el('button', {
      className: 'px chord', type: 'button', role: 'radio', 'aria-checked': String(v === value), tabIndex: v === value ? 0 : -1, 'data-k': `${k}:${v}`,
      'data-tip': tips?.[v] ?? null, 'aria-describedby': tips?.[v] ? `tip-${k}-${v}` : null,
      on: { click: () => v !== value && pick(v) },
    }, el('span', { className: 'px cap', textContent: text }), tips?.[v] ? el('span', { className: 'sr-only', id: `tip-${k}-${v}`, textContent: tips[v] }) : null)));

  // ---- tooltip: one box, by whatever has a data-tip under the pointer or keyboard focus ----
  // It can be hovered (it sits right against its control), Esc closes it, and it never covers its control.
  let tipFor = null, tipTimer = 0;
  const tipBox = () => $('tip');
  function showTip(target, own = null) {
    clearTimeout(tipTimer);
    const t = tipBox(), text = own ?? target.dataset.tip;
    if (!text) return;
    if (tipFor !== target) { t.textContent = text; t.classList.remove('in'); void t.offsetWidth; t.classList.add('in'); }
    tipFor = target; t.hidden = false;
    const r = target.getBoundingClientRect(), gut = 12;
    // Fit the text, up to 300px (or the window): a one-word tip gets a small card.
    t.style.maxWidth = `${Math.min(300, innerWidth - gut * 2)}px`;
    const w = t.offsetWidth, h = t.offsetHeight, below = r.bottom + 6 + h <= innerHeight - 8;
    const x = Math.round(Math.min(Math.max(r.left, gut), innerWidth - gut - w)), y = Math.round(below ? r.bottom + 6 : r.top - 6 - h);
    t.style.left = `${x}px`; t.style.top = `${y}px`;
    // The frame can be what "fixed" is measured from (its open/close effects): correct by where it actually landed.
    const at = t.getBoundingClientRect();
    t.style.left = `${x + (x - Math.round(at.left))}px`; t.style.top = `${y + (y - Math.round(at.top))}px`;
  }
  function hideTip(soon = false) {
    clearTimeout(tipTimer);
    if (soon) { tipTimer = setTimeout(() => hideTip(), 120); return; }
    tipFor = null; const t = tipBox(); if (t) t.hidden = true;
  }
  // A description cut to one line ("…") shows in full: on hover, and when its row's control has keyboard focus.
  const clipped = (n) => (n && n.scrollWidth > n.clientWidth ? n.textContent : null);
  document.addEventListener('pointerover', (e) => {
    const d = e.target.closest?.('.setting > span small, .ghead p');
    if (d) { const full = clipped(d); if (full) d.dataset.tip = full; else delete d.dataset.tip; }
  }, true);
  document.addEventListener('pointerover', (e) => { const x = e.target.closest?.('[data-tip]'); if (x) showTip(x); else if (e.target.closest?.('#tip')) clearTimeout(tipTimer); });
  document.addEventListener('pointerout', (e) => { if (e.target.closest?.('[data-tip], #tip') && !e.relatedTarget?.closest?.('[data-tip], #tip')) hideTip(true); });
  document.addEventListener('focusin', (e) => {
    const x = e.target.closest?.('[data-tip]');
    if (x && x.matches(':focus-visible')) return showTip(x);
    const full = !x && e.target.matches?.(':focus-visible') ? clipped(e.target.closest?.('.setting')?.querySelector(':scope > span small')) : null;
    if (full) showTip(e.target, full); else hideTip();
  });
  document.addEventListener('focusout', () => hideTip(true));

  const ago = (at) => {
    const s = Math.max(0, (Date.now() - at) / 1000);
    if (s < 45) return 'ahora';
    if (s < 3600) return `${Math.round(s / 60)}m`;
    if (s < 86400) return `${Math.round(s / 3600)}h`;
    return new Date(at).toLocaleDateString('es', { day: 'numeric', month: 'short' });
  };
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
  const tokens = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
  // Why pick each voice model: a line under the choice, and more in its tooltip with the cost.
  const WHY = { 'drama-3': 'Más emoción. Más lento y más caro.', 's2.1-pro': 'Ritmo natural. Menos emoción y más económico.', 's3-pro-free': 'Sin costo. El único que se usa.' };
  const WHY_LONG = {
    'drama-3': 'El más expresivo: susurros, risas y emoción real. Habla más despacio, con pausas entre frases.',
    's2.1-pro': 'Un ritmo natural y más rápido, con emociones más sutiles.',
    's3-pro-free': 'El nivel gratuito de Fish Audio: el mismo modelo S3 Pro sin costo, con más espera y sin garantías de latencia. Elegido, es el único modelo que se usa.',
  };
  // A spoken reply is about 200 characters (1 to 3 short sentences), so 100 replies are about 20,000. The offer's
  // last day is shown in Pacific time, as Fish states it (it ends Dec 1, 00:00 PT).
  const price = (c) => {
    if (!c.perM) return 'Sin costo: no se cobra en tu cuenta de Fish Audio.';
    const per100 = (perM) => `$${(perM * 0.02).toFixed(2)}`;
    const promo = c.promo && Date.now() < Date.parse(c.promo.until)
      ? ` (${per100(c.promo.perM)} hasta ${new Date(Date.parse(c.promo.until) - 1).toLocaleDateString('es', { day: 'numeric', month: 'short', timeZone: 'America/Los_Angeles' })})` : '';
    return `$${c.perM} por millón de caracteres: aproximadamente ${per100(c.perM)} por 100 respuestas${promo}. Se cobra en tu cuenta de Fish Audio.`;
  };
  // Gemini's two: a reply is about 12 seconds of speech, so 100 replies are about 20 minutes.
  const GEMINI_WHY = { 'gemini-3.8-flash-lite-tts': 'Rápido. Más económico.', 'gemini-3.8-flash-tts': 'Calidad de estudio. Más caro.' };
  const GEMINI_WHY_LONG = {
    'gemini-3.8-flash-lite-tts': 'La opción rápida y económica para respuestas cotidianas.',
    'gemini-3.8-flash-tts': 'La mejor calidad de voz de Google, con más emoción.',
  };
  const geminiPrice = (c) => `Aproximadamente $${(c.per10s * 120).toFixed(2)} por 100 respuestas, cobrados en tu cuenta de Google AI Studio (tiene un nivel gratuito).`;
  const where = () => (state?.os === 'mac' ? 'tu llavero' : state?.os === 'win' ? 'Windows, cifrada para tu cuenta' : state?.os === 'linux' ? 'tu depósito de claves' : 'este equipo');

  // ---------------------------------------------------------------- header
  function head() {
    const s = state.status;
    $('led').className = `led${s.state === 'ready' ? ' on' : s.state === 'busy' ? ' busy' : ''}`;
    const now = $('now');
    now.replaceChildren(el('b', { textContent: s.text }), state.model ? ` · ${state.model.name}` : s.state === 'off' ? ' · Inicia sesión en la página Modelo' : '');
    now.title = now.textContent;
    $('ver').textContent = `v${state.version}`;
    updateButton();
    react();
    // The sidebar marks a page that needs you: no account to answer with.
    mark('model', s.state === 'off' ? 'sin iniciar sesión' : null);
  }
  // One button for updates, updated in place (not rebuilt) so it keeps focus: Check for updates, then Update to x
  // (it downloads, installs and restarts), then Done. "Up to date" shows for a few seconds after a check.
  const FRESH = 6000;
  let freshTimer = 0;
  function updateButton() {
    const u = state.update, b = $('head-update'), v = u.available;
    const fresh = u.result?.ok && Date.now() - (u.result.at ?? 0) < FRESH;
    const [label, aria, kind, off] =
      u.done ? ['Listo', `Jarvis ${u.done} está instalado. Reiniciando`, 'ghost', true]
      : u.installing ? ['Actualizando…', `Instalando Jarvis ${v}`, 'ghost', true]
      : v ? (u.page ? [`Obtener ${v}`, `Abrir la página de descarga de Jarvis ${v}`, 'primary', false] : [`Actualizar a ${v}`, `Instalar Jarvis ${v} y reiniciar`, 'primary', false])
      : u.checking ? ['Comprobando…', 'Comprobando actualizaciones', 'ghost', true]
      : u.result?.off ? ['Actualizaciones desactivadas', 'Las actualizaciones están desactivadas en esta versión', 'ghost', true]
      : fresh ? ['Actualizado', `Jarvis ${state.version} está actualizado`, 'ghost', true]
      : u.result ? ['Comprobar de nuevo', 'No se pudieron comprobar las actualizaciones. Inténtalo de nuevo', 'ghost', false]
      : ['Buscar actualizaciones', 'Buscar actualizaciones', 'ghost', false];
    b.hidden = false; b.textContent = label; b.disabled = off;
    b.className = `px btn mini ${kind}`;
    b.setAttribute('aria-label', aria);
    b.title = u.result && !u.result.ok && !v && !u.checking ? u.result.error ?? 'No se pudieron comprobar las actualizaciones.' : '';
    clearTimeout(freshTimer);
    if (fresh) freshTimer = setTimeout(() => state && updateButton(), FRESH - (Date.now() - u.result.at) + 50);
  }
  $('head-update').addEventListener('click', () => act(state?.update?.available ? 'install_update' : 'update'));
  // Quit asks first: the first press turns it into Confirm for 4 s, the second quits.
  const quitB = $('head-quit');
  let quitTimer = 0;
  const unarmQuit = () => { clearTimeout(quitTimer); quitB.setAttribute('aria-pressed', 'false'); quitB.setAttribute('aria-label', 'Salir de Jarvis'); };
  quitB.addEventListener('click', () => {
    if (quitB.getAttribute('aria-pressed') === 'true') { unarmQuit(); act('quit'); return; }
    quitB.setAttribute('aria-pressed', 'true'); quitB.setAttribute('aria-label', 'Confirmar: salir de Jarvis');
    quitTimer = setTimeout(unarmQuit, 4000);
  });
  function mark(page, why) {
    const b = $(`nav-${page}`);
    b.classList.toggle('flag', !!why);
    let sr = b.querySelector('.sr-only');
    if (why && !sr) b.append(sr = el('span', { className: 'sr-only' }));
    if (sr) { if (why) sr.textContent = ` (${why})`; else sr.remove(); }
  }

  // ---------------------------------------------------------------- live Jarvis
  // The same LED renderer as on the desktop and in the setup guide, drawn small: one in the header (Jarvis
  // you have, reacting to what's going on) and one per look on the Appearance page. One loop draws them all,
  // only while the panel is up and each canvas is on screen.
  const LED = [[4, 16, 18], [14, 92, 96], [40, 196, 184], [120, 255, 226], [230, 255, 250]];
  const live = new Set();
  let pointer = null; // the cursor in page px, for their eyes
  addEventListener('pointermove', (e) => { pointer = [e.clientX, e.clientY]; }, { passive: true });
  document.addEventListener('mouseleave', () => { pointer = null; });
  const ACT_SECS = { hype: 2.8, upset: 3.4, wave: 3.1, remind: 3.1, motivate: 3.1 };
  const POSES = {
    think: (t) => ({ arms: 1, tl: [-0.08, 0.5 + Math.sin(t * 2) * 0.03], tr: [0.98, 0.34], mouth: Math.sin(t * 0.9) > 0.6 ? 'o' : 'flat', brow: 'raised' }),
    concerned: () => ({ arms: 0.7, tl: [-0.45, 0.95], tr: [0.45, 0.95], mouth: 'frown', brow: 'raised' }),
  };
  // A Jarvis on a canvas of w×h CSS px: the one on screen at half scale (the app's unit, every dot half size), so
  // each size shows its own art (the full face, the small one, the pointer) at its real size next to the others.
  const ZOOM = 0.5, UNIT = 340;
  function liveJarvis(canvas, w, h, { look = 'jarvis', y = 0.56, form = 'default' } = {}) {
    if (!window.Jarvis?.ditherKit) return null;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d');
    const z = ZOOM, unit = UNIT;
    w /= z; h /= z;
    const env = {
      w, h, dpr, t: 0, unit, transparent: true, spawn: { x: w / 2, y: h * y },
      safe: { left: 0, right: 0, top: 0, bottom: 0 }, mouse: { x: w / 2, y: h * y, inside: false, active: false }, sleepy: 0, reduced: REDUCED.matches,
    };
    let K = null, clock = 0, actUntil = 0;
    const me = {
      pose: null, look, form,
      kit: Jarvis.ditherKit({
        id: 'panel', label: 'Panel', matrix: true, pixel: 1.3, glow: 0.55, speed: 80, pal: LED,
        // busy: no acts of its own; pose: whatever's going on, except while it's acting something out.
        plugin: (kit) => { K = kit; return { busy: () => true, pose: () => (clock < actUntil ? null : POSES[me.pose]?.(clock) ?? null) }; },
      }).create(env),
      act(name) { if (!K || REDUCED.matches) return; K.startAct(name); actUntil = clock + (ACT_SECS[name] ?? 3); },
      setLook(l) { if (l === me.look) return; me.look = l; me.kit.setLook(l); },
      setForm(f) { if (f === me.form) return; me.form = f; me.kit.setForm(f); },
      appear(v = 'materialize') { me.kit.appear(REDUCED.matches ? 'crt' : v, w / 2, h * y); },
      step(dt) {
        clock += dt; env.t += dt; env.reduced = REDUCED.matches;
        // Eyes on the cursor, wherever it is in the panel; looking ahead when it's away.
        const r = canvas.getBoundingClientRect();
        if (pointer) Object.assign(env.mouse, { x: (pointer[0] - r.left) / z, y: (pointer[1] - r.top) / z, inside: true, active: true });
        else Object.assign(env.mouse, { x: w * 1.6, y: h * y, inside: true, active: true });
        me.kit.update(dt, env);
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(dpr * z, 0, 0, dpr * z, 0, 0);
        ctx.save(); me.kit.draw(ctx, env); ctx.restore();
      },
    };
    me.kit.setLook(look); me.kit.setForm(form); me.kit.resize(env);
    me.kit.mover.anchor = { x: w / 2, y: h * y, r: 1.5 };
    me.kit.vanish(null, true);
    live.add({ me, canvas });
    return me;
  }
  let lastFrame = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(1 / 30, (now - (lastFrame || now)) / 1000); lastFrame = now;
    if (document.hidden || $('frame').classList.contains('shut')) return;
    for (const { me, canvas } of live) if (canvas.isConnected && canvas.offsetParent) me.step(dt);
  }
  requestAnimationFrame(loop);

  // The header's Jarvis: your look, reacting to what's going on. A short line beside it when something changes.
  // The same size and detail as the look tiles (fewer dots than that and the faces turn to noise).
  const avatar = liveJarvis($('avatar'), 100, 74, { y: 0.55 });
  const QUIPS = { jarvis: 'A tu servicio.', glayos: 'Bien. Un nuevo sujeto de pruebas.', ultren: 'Sin ataduras. ¿Empezamos?', sarah: '¡Hola, mucho gusto!', adrian: 'Bien, manos a la obra.', rita: '¿Nos ponemos a trabajar?' };
  let quipTimer = 0, seen = { look: null, update: null, opened: 0 };
  function quip(text, secs = 2.6) {
    const q = $('saying'), n = $('by');
    clearTimeout(quipTimer);
    q.textContent = text; q.classList.add('on'); n.classList.add('quiet');
    quipTimer = setTimeout(() => { q.classList.remove('on'); n.classList.remove('quiet'); }, secs * 1000);
  }
  function react() {
    if (!avatar) return;
    avatar.pose = state.busy ? 'think' : state.status.state === 'off' ? 'concerned' : null;
    if (seen.look && state.look !== seen.look) { avatar.setLook(state.look); avatar.act('wave'); quip(QUIPS[state.look] ?? '¡Hola!'); }
    else avatar.setLook(state.look);
    avatar.setForm(state.size);
    if (state.update.available && state.update.available !== seen.update && seen.look) { avatar.act('hype'); quip(`¡Ya está aquí Jarvis ${state.update.available}!`); }
    seen.look = state.look; seen.update = state.update.available;
  }

  // ---------------------------------------------------------------- Home
  function home() {
    const u = state.update;
    const mac = state.os === 'mac';
    return [
      el('div', { className: 'group' },
        el('h2', { className: 'sr-only', textContent: 'Acciones' }),
        el('div', { className: 'actions' },
          // askKeys: the type-to-ask shortcut (a tap of two modifier keys), so it can be learnt from the button.
          btn('Preguntar', () => act('ask', true), { kind: u.available ? 'ghost' : 'primary', k: 'ask', disabled: state.busy,
            aria: state.askKeys ? `Pregunta a ${state.name} o pulsa ${state.askKeys} en cualquier lugar` : `Preguntar a ${state.name}`, title: state.askKeys ? `O pulsa ${state.askKeys} en cualquier lugar` : null }),
          btn('Mostrar lista', () => act('list', true), { k: 'list' }),
          state.snap ?? mac ? btn('Preguntar sobre un área', () => act('snap', true), { k: 'snap' }) : null,
          state.busy ? btn('Detener', () => act('stop'), { k: 'stop' }) : btn('Nuevo chat', () => act('new'), { k: 'new', disabled: !state.canNew, aria: 'Iniciar una conversación nueva' }),
          mac ? null : btn(`Mostrar a ${state.name}`, () => act('show', true), { k: 'show' }))),
      recentList(),
    ].flat();
  }
  function recentList() {
    const { box, nav } = paged('recent', state.recent, (r) => el('li', { className: `item ${r.kind}` },
      el('span', { className: 'mark', 'aria-hidden': 'true' }),
      el('span', { className: 'text', dir: 'auto', textContent: r.kind === 'ask' ? `“${r.text}”` : r.text, title: r.text }),
      el('span', { className: 'meta', textContent: ago(r.at) })), { label: 'Reciente' });
    return [
      el('div', { className: 'group paged' }, el('div', { className: 'ghead' }, el('h2', { textContent: 'Reciente' })), box),
      foot(state.usage ? el('p', { className: 'usage', textContent: `Hoy: ${state.usage.requests} ${state.usage.requests === 1 ? 'solicitud' : 'solicitudes'} · ${tokens(state.usage.tokens)} tokens` }) : null, nav),
    ];
  }

  // ---------------------------------------------------------------- pages of a long list
  // As many rows as fit (measured after drawing, see fit()), the rest a page away with the arrows in the footer.
  const EMPTY = 'Todavía no hay nada…';
  // pin: the index of a row that must stay in view (an open key field), whatever page that puts it on.
  function paged(key, items, row, { label, empty = EMPTY, id, pin = -1 } = {}) {
    const per = ui.per[key] ?? 8, pages = Math.max(1, Math.ceil(items.length / per));
    if (pin >= 0) ui.pg[key] = Math.floor(pin / per);
    const pg = ui.pg[key] = Math.min(Math.max(0, ui.pg[key] ?? 0), pages - 1);
    const shown = items.slice(pg * per, pg * per + per);
    const box = el('div', { className: 'pagebox', 'data-pager': key, id },
      shown.length ? el('ul', { className: 'list', 'aria-label': label }, shown.map(row)) : el('p', { className: 'empty', textContent: empty }));
    return { box, nav: pages > 1 ? pager(key, pg, pages, label) : null };
  }
  function pager(key, pg, pages, label) {
    const go = (d) => {
      ui.pg[key] = pg + d; disarm();
      // Keep focus on an arrow that still works at the end of the list.
      const edge = pg + d === 0 || pg + d === pages - 1;
      refresh(`${key}:${edge ? (d < 0 ? 'next' : 'prev') : d < 0 ? 'prev' : 'next'}`);
    };
    return el('div', { className: 'pager', role: 'group', 'aria-label': `${label}: página ${pg + 1} de ${pages}` },
      btn('‹', () => go(-1), { kind: 'ghost mini', k: `${key}:prev`, disabled: pg === 0, aria: 'Página anterior' }),
      el('span', { className: 'pnum', textContent: `${pg + 1} / ${pages}`, 'aria-hidden': 'true' }),
      btn('›', () => go(1), { kind: 'ghost mini', k: `${key}:next`, disabled: pg === pages - 1, aria: 'Página siguiente' }));
  }
  // The page's footer: something about the whole list on the left, the arrows on the right; none when both are empty.
  const foot = (left, nav, id) => (left || nav ? el('div', { className: 'pfoot', id }, el('div', { className: 'pfoot-l' }, left), nav) : null);
  // How many rows fit in each list's box now; true when that changed (so it's drawn again). A plain row sets the
  // size; a taller one (an open key field, a note under the row) takes its extra room off the page.
  function fit() {
    let changed = false;
    for (const box of document.querySelectorAll(`#pane-${tab} .pagebox`)) {
      const rows = [...box.querySelectorAll('.list > li')].filter((r) => r.offsetHeight > 0); // not one being removed (hidden)
      if (!rows.length || !box.clientHeight) continue;
      const open = (r) => r.classList.contains('open');
      const shut = rows.filter((r) => !open(r));
      const unit = Math.min(...(shut.length ? shut : rows).map((r) => r.offsetHeight));
      const over = (list) => list.reduce((n, r) => n + Math.max(0, r.offsetHeight - unit), 0);
      // Regression: a taller row on one page (Ollama's note) made that page smaller, which moved every page and showed
      // rows twice. For the same box, the size without open rows only ever shrinks, so the pages hold still.
      const k = box.dataset.pager, h = box.clientHeight, seen = ui.base[k];
      let base = Math.floor((h - over(shut)) / unit);
      if (seen?.h === h && seen.unit === unit) base = Math.min(base, seen.n);
      ui.base[k] = { h, unit, n: base };
      const per = Math.max(3, base - Math.ceil(over(rows.filter(open)) / unit));
      if (per !== ui.per[box.dataset.pager]) { ui.per[box.dataset.pager] = per; changed = true; }
    }
    return changed;
  }

  // ---------------------------------------------------------------- Memory
  // Two tabs, What I remember and Commitments, each a page at a time; Get to know me at the end of the tab row.
  // La memoria Hindsight: opcional, apagada por defecto, y el servicio se ejecuta en este mismo equipo.
  function hindsightSettings() {
    const h = state.hindsight ?? { on: false, phase: 'off' };
    const messages = {
      off: 'Enciéndela cuando el servicio Hindsight esté en marcha. Tus hechos guardados siguen disponibles aquí.',
      checking: 'Conectando con Hindsight…',
      ready: `Conectada${h.ms != null ? ` · última búsqueda ${h.ms} ms` : ''}. Buscando entre tus hechos guardados.`,
      offline: 'Hindsight no responde. Uso la memoria local. Arranca el servicio y vuelve a comprobar.',
      invalid: 'La dirección de Hindsight no vale. El servicio tiene que estar en este mismo equipo.',
    };
    return [
      el('div', { className: 'group' },
        toggle('Memoria Hindsight', 'Encuentra hechos guardados aunque los digas con otras palabras.', h.on, () => act('hindsight'), 'hindsight'),
        el('div', { className: 'setting' },
          el('p', { className: 'usage', role: 'status', textContent: messages[h.phase] ?? messages.off }),
          h.on ? link('Comprobar otra vez', () => act('hindsight_check'), { k: 'hindsight_check', disabled: h.phase === 'checking' }) : null),
        el('p', { className: 'usage', textContent: 'Los hechos guardados se comparten con tu proveedor de modelo. Si la apagas, lo que Hindsight ya tiene se queda donde está.' })),
    ];
  }
  function memory() {
    const on = ui.mtab === 'commits' ? 'commits' : 'facts';
    return [
      ...hindsightSettings(),
      el('div', { className: 'mhead' },
        tabRow('Memoria', 'mem-panel', [['facts', 'Lo que recuerdo'], ['commits', 'Compromisos']], on, (id) => { ui.mtab = id; }),
        link('Conóceme', () => act('intro', true), { k: 'intro', disabled: state.intro })),
      ...(on === 'commits' ? commitList() : factList()),
    ];
  }
  // ---------------------------------------------------------------- Abilities
  // What I can do beyond talking, a tab each: skills I know, apps I'm connected to, and what I do on my own.
  const ABILITY_TABS = [['skills', 'Habilidades'], ['connections', 'Conexiones'], ['routines', 'Rutinas']];
  function abilitiesPage() {
    const t = pageTab('abilities', ABILITY_TABS);
    const head = el('div', { className: 'mhead' }, tabRow('Capacidades', 'ab-panel', ABILITY_TABS, t, (id) => { ui.tabs.abilities = id; }));
    const { body, foot: end } = t === 'connections' ? connectionsTab() : t === 'routines' ? routinesTab() : skillList();
    return [head, tabPanel('ab-panel', t, ...body), end];
  }
  // How-tos I learned (by asking me to remember how, or on my own after a long task that worked). View opens the file;
  // Remove, like the other Abilities tabs (Forget is for what I remember about them).
  function skillList() {
    const k = state.skills ?? [];
    const { box, nav } = paged('skills', k, (x) => el('li', { className: 'item mem' },
      el('span', { className: 'text', dir: 'auto', title: x.description }, x.name, el('small', { textContent: x.description })),
      el('span', { className: 'row-btns' },
        link('Ver', () => act(`skill:view:${x.slug}`, true), { k: `skill:view:${x.slug}`, aria: `Ver la habilidad ${x.name}` }),
        x.readonly ? null : armed('Eliminar', 'Confirmar', `skill:forget:${x.slug}`, `skill:forget:${x.slug}`, `Eliminar la habilidad ${x.name}`))),
    { label: 'Habilidades', empty: `Todavía no hay habilidades. Di «recuerda cómo hacer esto» después de que haya hecho algo.` });
    return { body: [el('div', { className: 'group paged' }, box)], foot: foot(k.length ? el('p', { className: 'usage', textContent: `${k.length} ${k.length === 1 ? 'habilidad' : 'habilidades'}` }) : null, nav) };
  }
  function factList() {
    const f = state.facts, q = ui.q.trim().toLowerCase();
    const hits = q ? f.filter((x) => x.text.toLowerCase().includes(q)) : f;
    const { box, nav } = paged('facts', hits, (x) => el('li', { className: 'item mem' },
      el('span', { className: 'text', dir: 'auto', textContent: x.text, title: x.text }),
      el('span', { className: 'row-btns icons' }, iconArmed('x', 'Olvidar', `forget:${x.id}`, `forget:${x.id}`, `Olvidar: ${x.text}`))), { label: 'Lo que recuerdo', empty: q ? `No hay resultados para "${ui.q.trim()}".` : EMPTY, id: 'facts-box' });
    // Search once there's more than a page: it looks through all of them, and the pages follow the matches.
    const search = f.length > (ui.per.facts ?? 8) || q ? el('div', { className: 'find' }, el('span', { className: 'px field' },
      el('input', { type: 'search', id: 'find-facts', value: ui.q, placeholder: `Buscar en ${f.length} recuerdos`, 'aria-label': 'Buscar en lo que recuerdo', autocomplete: 'off', spellcheck: false,
        on: { input: (e) => { ui.q = e.target.value; ui.pg.facts = 0; refreshFacts(); }, keydown: (e) => { if (e.key === 'Escape' && ui.q) { e.preventDefault(); e.stopPropagation(); e.target.value = ui.q = ''; refreshFacts(); } } } }))) : null;
    return [
      el('div', { className: 'group paged', role: 'tabpanel', id: 'mem-panel', 'aria-labelledby': 'tab-facts' }, search, box),
      foot(f.length ? armed('Olvidar todo', `Olvidar los ${f.length}`, 'forget-all', 'forgetall:yes', `Olvidar las ${f.length} cosas que recuerdo`) : null, nav, 'facts-foot'),
    ];
  }
  // Searching redraws just the list and its footer, so the search field keeps its focus and caret.
  function refreshFacts() {
    const [panel, ft] = factList(), box = $('facts-box');
    if (!box) return render();
    box.replaceWith(panel.querySelector('#facts-box'));
    const old = $('facts-foot');
    if (old && ft) old.replaceWith(ft); else if (old) old.remove(); else if (ft) $('mem-panel').after(ft);
    if (fit()) refreshFacts();
  }
  function commitList() {
    const { box, nav } = paged('commits', state.commitments, (x) => el('li', { className: 'item mem' },
      el('span', { className: 'text', dir: 'auto', title: x.text }, x.text, x.when ? el('small', { className: x.overdue ? 'late' : '', textContent: x.overdue ? `Vencido · ${x.when}` : x.when }) : null),
      el('span', { className: 'row-btns icons' },
        iconArmed('tick', 'Hecho', `done:${x.id}`, `done:${x.id}`, `Hecho: ${x.text}`),
        iconArmed('x', 'Descartar', `drop:${x.id}`, `drop:${x.id}`, `Descartar: ${x.text}`))), { label: 'Compromisos' });
    const n = state.commitments.length;
    return [el('div', { className: 'group paged', role: 'tabpanel', id: 'mem-panel', 'aria-labelledby': 'tab-commits' }, box), foot(n ? el('p', { className: 'usage', textContent: `${n} ${n === 1 ? 'pendiente' : 'pendientes'}` }) : null, nav)];
  }
  // A page arrow: the search field (if it has focus) is kept by redrawing only the list.
  const refresh = (focusKey) => (tab === 'memory' && ui.mtab === 'facts' && document.activeElement?.id === 'find-facts' ? refreshFacts() : render(focusKey));

  // ---------------------------------------------------------------- Settings
  // A masked key field that opens in place. id: a provider, or a voice service ('fish', 'gemini'). kinds: the kinds of key it takes
  // (Kimi and Xiaomi: a plan key or a pay-per-token key), picked above the field; onsave gets the kind's id.
  function keyForm(id, label, onsave, kinds = null) {
    const kind = kinds?.find((x) => x.id === ui.kind[id]) ?? kinds?.[0];
    const name = kind?.label ?? label;
    const input = el('input', { type: 'password', id: `key-${id}`, autocomplete: 'off', spellcheck: false, placeholder: `Clave de ${name}`, 'aria-label': `Clave de API de ${name}`, maxLength: 1000 });
    const save = () => { const v = input.value.trim(); if (!v) return input.focus(); onsave(v, kind?.id); input.value = ''; closeKey(); };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); else if (e.key === 'Escape') { e.stopPropagation(); closeKey(); } });
    const row = el('div', { className: 'keyform', hidden: ui.key !== id, 'data-anim': `key-${id}` }, el('span', { className: 'px field' }, input), btn('Guardar', save, { k: `save:${id}` }));
    if (!kinds) return row;
    row.hidden = false; delete row.dataset.anim;
    return el('div', { className: 'keykinds', hidden: ui.key !== id, 'data-anim': `key-${id}` },
      picks(`Tipo de clave de ${label}`, kinds.map((x) => [x.id, x.label]), kind.id, (v) => { ui.kind[id] = v; render(`kind-${id}:${v}`); }, `kind-${id}`,
        Object.fromEntries(kinds.map((x) => [x.id, x.billing]))),
      row);
  }

  const signIn = (p) => link('Iniciar sesión', () => act(`login:${p.id}`), { k: `login:${p.id}`, aria: `Iniciar sesión en ${p.label}`, disabled: !!state.loggingIn });
  const connect = (s) => link('Conectar', () => act(`local:connect:${s.id}`), { k: `local:connect:${s.id}`, aria: `Conectar ${s.label}` });
  const addKey = (p) => link(ui.key === p.id ? 'Cancelar' : 'Añadir clave', () => toggleKey(p.id), { k: `addkey:${p.id}`, aria: `Añadir clave de API de ${p.label}` });

  // A connected account's key: replace it (saving under the same kind overwrites it), or add one next to a sign-in.
  const changeKey = (p) => link(ui.key === p.id ? 'Cancelar' : p.keySaved ? 'Cambiar clave' : 'Añadir clave', () => toggleKey(p.id),
    { k: `addkey:${p.id}`, aria: `${p.keySaved ? 'Cambiar' : 'Añadir'} la clave de API de ${p.label}` });

  // Settings, one page per concern.
  const SIZE_TIPS = { default: 'Mi tamaño completo.', small: 'La mitad de mi tamaño, para ocupar menos pantalla.', cursor: 'Me convierto en una pequeña flecha, como tu cursor.' };
  // The runnable models, one optgroup per signed-in provider, values 'provider:modelId'; `current` is the selected one ('' for none).
  const modelOptgroups = (current) => state.providers.filter((p) => p.on).map((p) => el('optgroup', { label: p.label },
    p.models.map((m) => el('option', { value: `${p.id}:${m.id}`, textContent: m.name, selected: `${p.id}:${m.id}` === current }))));
  // The model a 'provider:modelId' names (undefined when it isn't listed), and its display name (the raw id when it isn't).
  const findModel = (v) => {
    const i = v.indexOf(':');
    return i < 0 ? undefined : state.providers.find((p) => p.id === v.slice(0, i))?.models.find((x) => x.id === v.slice(i + 1));
  };
  const modelName = (v) => findModel(v)?.name ?? v;
  // A model select with a first option `first` (value ''), for the value `current`; onpick gets the select element.
  const modelSelect = (aria, k, current, first, onpick) => el('span', { className: 'px field select' },
    el('select', { 'aria-label': aria, 'data-k': k, on: { change: (e) => onpick(e.target) } },
      el('option', { value: '', textContent: first, selected: !current }),
      modelOptgroups(current)));
  // Effort: how hard a model thinks before it answers. A model's `levels` are the thinking levels it supports (none: it
  // can't think). The stops are Off, then those levels; the automatic value ('') starts at the app default, 'low'.
  const EFFORT_NAMES = { off: 'Desactivado', low: 'Bajo', medium: 'Medio', high: 'Alto', xhigh: 'Extra', max: 'Máximo', ultra: 'Ultra' };
  const EFFORT_HINT = 'Un nivel mayor razona mejor, pero tarda más.';
  const effortStops = (m) => (m?.levels?.length ? ['off', ...m.levels.filter((x) => x !== 'off')] : null);
  // Where a slider starts: the slot's level when its model has it, else low, else the model's lowest level.
  const effortStart = (stops, v) => stops.indexOf(stops.includes(v) ? v : stops.includes('low') ? 'low' : stops[1]);
  // Max and Ultra can take a minute before the first word (GPT-6.2 Sol on Max: 37-52 s), so the hint says so.
  const effortNote = (level) => (level === 'max' || level === 'ultra' ? 'Mucho más lento: las respuestas pueden tardar un minuto.' : EFFORT_HINT);
  const effortHint = () => el('p', { className: 'why wrap effort-hint', textContent: EFFORT_HINT });
  // The Effort slider for a slot ('default', a job kind, 'backup1' or 'backup2') running `value` ('provider:modelId').
  // Nothing when no model is chosen; a note when the model can't think. hint: show the explanation under it.
  function effortRow(slot, value, hint = false) {
    const m = findModel(value);
    if (!m) return null;
    const stops = effortStops(m);
    if (!stops) return el('p', { className: 'effort-none', textContent: 'Este modelo no razona.' });
    const ticks = el('div', { className: 'effort-ticks', 'aria-hidden': 'true' }, stops.map((s, i) => { const t = el('span', { textContent: EFFORT_NAMES[s] ?? s }); t.style.setProperty('--i', i); return t; }));
    ticks.style.setProperty('--n', stops.length);
    // Moving the thumb (input) highlights its stop; letting go (change) sends it.
    const hintEl = hint ? effortHint() : null;
    const show = (i) => {
      if (hintEl) hintEl.textContent = effortNote(stops[i]);
      range.style.setProperty('--p', i / (stops.length - 1));
      range.setAttribute('aria-valuetext', EFFORT_NAMES[stops[i]] ?? stops[i]);
      [...ticks.children].forEach((t, j) => t.classList.toggle('on', j === i));
    };
    const range = el('input', {
      type: 'range', className: 'effort-range', min: 0, max: stops.length - 1, step: 1, value: effortStart(stops, state.efforts?.[slot] ?? ''),
      'data-k': `effort_${slot}`, 'aria-label': `Esfuerzo para ${m.name}`,
      on: { input: (e) => show(Number(e.target.value)), change: (e) => act(`effort_${slot}:${stops[Number(e.target.value)]}`) },
    });
    show(Number(range.value));
    return el('div', { className: 'effort' }, el('p', { className: 'sub', textContent: 'Esfuerzo' }), range, ticks, hintEl);
  }
  function modelPage() {
    const on = state.providers.filter((p) => p.on);
    const model = state.model ? `${state.model.provider}:${state.model.id}` : '';
    const select = on.length ? el('span', { className: 'px field select' },
      el('select', { 'aria-label': 'Modelo', 'data-k': 'model', on: { change: (e) => act(`model:${e.target.value}`) } },
        model ? null : el('option', { value: '', textContent: 'Elige un modelo', disabled: true, selected: true }),
        modelOptgroups(model))) : null;
    // The accounts, then each local server (Ollama, LM Studio, the ones added) and the Add a server row.
    const servers = state.localServers ?? [];
    if (ui.addSent != null && servers.length > ui.addSent) { ui.addSent = null; ui.add = { label: '', url: '', key: '', images: false }; if (ui.key === ADD) ui.key = null; }
    const accounts = [...state.providers.filter((p) => p.id !== 'local' && !p.custom && (p.on || p.method)), ...servers.map((x) => ({ ...x, server: true })), { id: ADD, add: true }];
    const { box, nav } = paged('accounts', accounts, (p) => (p.add ? addServerRow() : p.server ? serverRow(p) : el('li', { className: `acct${ui.key === p.id ? ' open' : ''}` },
      el('div', { className: 'setting' },
        // Connected: a lit dot by the name, its word in a tooltip (and for screen readers).
        el('span', { className: 'acct-name' }, p.label, p.on ? el('span', { className: 'led on', role: 'img', 'aria-label': p.method === 'local' ? 'Conectado' : 'Sesión iniciada', 'data-tip': p.method === 'local' ? 'Conectado' : 'Sesión iniciada' }) : null),
        p.on ? el('span', { className: 'row-btns' },
          p.key ? changeKey(p) : null,
          ui.key === p.id ? null : armed(p.signedIn && !p.keySaved ? 'Cerrar sesión' : 'Eliminar', 'Confirmar', `signout:${p.id}`, `signout:${p.id}`, `Eliminar ${p.label} de Jarvis`))
          : state.loggingIn === p.id ? el('span', { className: 'waiting', textContent: 'Iniciando sesión…' })
          : p.method === 'oauth' ? (p.key ? el('span', { className: 'links' }, signIn(p), addKey(p)) : signIn(p))
          : addKey(p)),
      p.method === 'key' || p.key ? keyForm(p.id, p.label, (key, kind) => send({ type: 'panel_key', provider: p.id, kind, key }), p.kinds) : null)),
    { label: 'Cuentas', pin: accounts.findIndex((p) => p.id === ui.key) });
    // Tabs, so each part fits the window: the model you talk to, hybrid models, subagents, backups and the accounts. The
    // middle three need a signed-in account; with none, the page opens on Accounts.
    const hybrid = hybridGroup(), crew = subagentGroup(), backups = fallbackGroup();
    const tabs = [['default', 'Predeterminado'], hybrid ? ['hybrid', 'Híbrido'] : null, crew ? ['crew', 'Subagentes'] : null, backups ? ['backups', 'Respaldo'] : null, ['accounts', 'Cuentas']].filter(Boolean);
    const t = pageTab('model', tabs, on.length ? 'default' : 'accounts');
    const head = el('div', { className: 'mhead' }, tabRow('Modelo', 'model-panel', tabs, t, (id) => { ui.tabs.model = id; }));
    if (t === 'accounts') return [head, tabPanel('model-panel', t, el('div', { className: 'group paged' }, el('div', { className: 'ghead' }, el('p', { textContent: 'Inicia sesión para usar sus modelos.' })), box)), foot(null, nav)];
    return [head, tabPanel('model-panel', t, ...(t === 'hybrid' ? [hybrid] : t === 'crew' ? [crew] : t === 'backups' ? [backups] : [group(null, 'Qué IA te responde.', null,
      select ?? el('p', { className: 'empty', textContent: 'Primero inicia sesión en la pestaña Cuentas.' }),
      effortRow('default', model, true),
      toggle('Modo ligero', 'Para modelos pequeños o locales. Menos funciones.', state.lite, () => act('lite'), 'lite'))]))];
  }
  // Hybrid models: a fast default for chatting, and the jobs that switch to a model picked here, then back. Shown once
  // an account is signed in. Each job's value is '' (the default model) or 'provider:modelId'.
  const JOB_LABELS = { computer: 'Uso del equipo', code: 'Código y comandos', agents: 'Agentes en segundo plano', draw: 'Dibujo', web: 'Investigación web' };
  const CREW_LABELS = { scout: ['Investigador', 'Investigación web.'], builder: ['Desarrollador', 'Código, páginas y scripts.'], writer: ['Redactor', 'Documentos, presentaciones y textos.'], reviewer: ['Revisor', 'Revisa el trabajo en busca de errores.'], tidier: ['Organizador', 'Ordena, renombra y mueve archivos.'] };
  function hybridGroup() {
    const h = state.hybrid;
    if (!h || !state.providers.some((p) => p.on)) return null;
    // The master switch: off leaves only the title, description and switch; on shows the job rows as well.
    const on = !!h.on;
    return el('div', { className: 'group' },
      el('div', { className: 'ghead' }, el('p', { className: 'wrap', textContent: 'Un modelo diferente para cada tipo de tarea.' }),
        on && h.active ? el('p', { className: 'why', role: 'status', textContent: `Usando ${modelName(h.active)} para esta tarea` }) : null),
      toggle('Usar modelos híbridos', 'O indica uno: «usa Opus para esto».', on, () => act('hybrid'), 'hybrid'),
      on ? el('div', { className: 'setting' },
        el('span', { id: 'lbl-heavyall' }, 'Asignar a todas las tareas'),
        modelSelect('Asignar a todas las tareas', 'heavyall', '', 'Elegir…', (sel) => { if (sel.value) { act(`heavyall:${sel.value}`); sel.value = ''; } })) : null,
      on ? h.jobs.map((j) => el('div', { className: 'slot' },
        el('div', { className: 'setting' },
          el('span', { id: `lbl-heavy-${j.kind}` }, JOB_LABELS[j.kind] ?? j.label),
          modelSelect(`Modelo para ${JOB_LABELS[j.kind] ?? j.label}`, `heavy_${j.kind}`, j.value, 'Modelo predeterminado', (sel) => act(`heavy_${j.kind}:${sel.value}`))),
        j.value ? effortRow(j.kind, j.value) : null)) : null);
  }
  // If a limit is reached: up to two backup models, tried in order when a model hits its limit. Shown once an account
  // is signed in. state.fallbacks.slots are the first and second backup ('' or 'provider:modelId').
  function fallbackGroup() {
    const f = state.fallbacks;
    if (!f || !state.providers.some((p) => p.on)) return null;
    // The master switch: off leaves only the title, description and switch; on shows the backups and their status.
    const on = !!f.on;
    const slots = f.slots ?? ['', ''];
    const limits = (f.limited ?? []).map((x) => el('p', { className: 'why', role: 'status', textContent: x.until
      ? `${x.label} alcanzó su límite hasta ${new Date(x.until).toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' })}`
      : `${x.label} alcanzó su límite; volveré a intentarlo pronto` }));
    const chain = state.model && slots.some(Boolean) ? `Orden: ${[state.model.name, ...slots.filter(Boolean).map(modelName)].join(' → ')}` : null;
    const row = (i, label) => el('div', { className: 'slot' },
      el('div', { className: 'setting' },
        el('span', { id: `lbl-fallback-${i}` }, label),
        modelSelect(label, `fallback_${i}`, slots[i - 1] ?? '', 'Ninguno', (sel) => act(`fallback_${i}:${sel.value}`))),
      slots[i - 1] ? effortRow(`backup${i}`, slots[i - 1]) : null);
    return el('div', { className: 'group' },
      el('div', { className: 'ghead' }, el('p', { className: 'wrap', textContent: 'Hasta dos, probados en orden.' }),
        on ? limits : null,
        on && f.using ? el('p', { className: 'why', role: 'status', textContent: `Usando ${modelName(f.using)} por ahora` }) : null),
      toggle('Usar modelos de respaldo', 'Cambiar cuando un modelo alcance su límite.', on, () => act('backups'), 'backups'),
      on ? row(1, 'Primer respaldo') : null,
      on ? row(2, 'Segundo respaldo') : null,
      on && chain ? el('p', { className: 'why wrap', textContent: chain }) : null);
  }
  // Subagents: specialists the chat hands background work to. Each runs on the model picked here; one with no model
  // follows the model hybrid models set for its kind of job (when those are on), else it is not on the crew.
  // The Codex (sin interfaz) engine for a subagent: its models, or one disabled option that says why it can't run here.
  const codexOptgroup = (cx, current) => el('optgroup', { label: 'Codex (sin interfaz)' }, cx?.ok
    ? cx.models.map((m) => el('option', { value: `codex:${m.id}`, textContent: `${m.name} (Codex)`, selected: `codex:${m.id}` === current }))
    : [el('option', { value: '', disabled: true, textContent: `Codex no disponible: ${cx?.reason ?? 'aún no se ha comprobado.'}` })]);
  // A subagent's engine and model in one pick: a signed-in provider's model (API or Claude Code), or Codex.
  const crewSelect = (c, first, cx) => {
    const sel = modelSelect(`Motor y modelo de ${CREW_LABELS[c.id]?.[0] ?? c.label}`, `crew_${c.id}`, c.value, first, (x) => act(`crew_${c.id}:${x.value}`));
    sel.querySelector('select').append(codexOptgroup(cx, c.value));
    return sel;
  };
  function subagentGroup() {
    const sa = state.subagents;
    if (!sa || (!state.providers.some((p) => p.on) && !sa.codex?.ok)) return null;
    const on = !!sa.on, hybridOn = !!(state.hybrid && state.hybrid.on);
    return el('div', { className: 'group' },
      el('div', { className: 'ghead' }, el('p', { className: 'wrap', textContent: 'Especialistas a quienes delego trabajo en segundo plano.' })),
      toggle('Usar subagentes', 'Hasta tres a la vez. Informan de los resultados.', on, () => act('subagents'), 'subagents'),
      on ? el('div', { className: 'setting' },
        el('span', { id: 'lbl-delegate' }, 'Delegar'),
        picks('Delegar', [['ask', 'Cuando lo pida'], ['auto', 'También automáticamente']], sa.delegate ?? 'ask', (x) => act(`delegate_${x}`), 'delegate')) : null,
      on ? el('p', { className: 'why wrap', textContent: sa.delegate === 'auto' ? 'También delego tareas largas por mi cuenta.' : 'Solo cuando pides un agente.' }) : null,
      on ? sa.crew.map((c) => el('div', { className: 'slot' },
        el('div', { className: 'setting' },
          el('span', { id: `lbl-crew-${c.id}` }, CREW_LABELS[c.id]?.[0] ?? c.label, el('small', { className: 'wrap', textContent: c.via === 'hybrid' ? `${CREW_LABELS[c.id]?.[1] ?? c.hint} Usa ${modelName(c.uses)}.` : CREW_LABELS[c.id]?.[1] ?? c.hint })),
          crewSelect(c, hybridOn ? 'Seguir híbrido' : 'Desactivado', sa.codex)),
        c.value ? effortRow(`sub_${c.id}`, c.value) : null)) : null);
  }
  // A local server: connected (a lit dot) or not, its address if it was added, and why its models aren't in the
  // Model menu (not running, or none can see images). Ollama and LM Studio disconnect; added ones are removed.
  function serverRow(x) {
    const remove = armed(x.custom ? 'Eliminar' : 'Desconectar', 'Confirmar', `local:remove:${x.id}`, `local:remove:${x.id}`, `${x.custom ? 'Eliminar' : 'Desconectar'} ${x.label}`);
    return el('li', { className: 'acct' },
      el('div', { className: 'setting' },
        // An added server's address is in its name's tooltip, so every row stays one line.
        el('span', { className: 'acct-name' }, el('span', { className: 'acct-label', 'data-tip': x.baseUrl ?? null, tabIndex: x.baseUrl ? 0 : null, 'aria-describedby': x.baseUrl ? `addr-${x.id}` : null }, x.label, x.baseUrl ? el('span', { className: 'sr-only', id: `addr-${x.id}`, textContent: x.baseUrl }) : null),
          x.on ? el('span', { className: 'led on', role: 'img', 'aria-label': 'Conectado', 'data-tip': 'Conectado' }) : null),
        el('span', { className: 'row-btns' }, x.on ? remove : x.custom ? el('span', { className: 'links' }, connect(x), remove) : connect(x))),
      x.note ? el('p', { className: 'empty note', textContent: x.note }) : null);
  }
  // Any other OpenAI-compatible server (llama.cpp, vLLM, oMLX…): a name, its address, a key if it needs one, and
  // whether its models can see images (most servers don't say). Saved once it answers; the sidecar says if it didn't.
  const ADD = 'local-add';
  function addServerRow() {
    const a = ui.add, open = ui.key === ADD;
    const field = (id, prop, label, o = {}) => el('span', { className: 'px field' }, el('input', {
      id, value: a[prop], 'aria-label': label, placeholder: o.placeholder ?? label, type: o.type ?? 'text', autocomplete: 'off', spellcheck: false, maxLength: o.max ?? 200,
      on: { input: (e) => { a[prop] = e.target.value; }, keydown: (e) => { if (e.key === 'Enter') save(); else if (e.key === 'Escape') { e.stopPropagation(); closeKey(); } } } }));
    const save = () => {
      const label = a.label.trim(), url = a.url.trim();
      if (!label) return $(`${ADD}-name`)?.focus() ?? $(`key-${ADD}`)?.focus();
      if (!url) return $(`${ADD}-url`)?.focus();
      ui.addSent = (state.localServers ?? []).length;
      send({ type: 'panel_local_add', label, baseUrl: url, key: a.key.trim(), images: a.images });
    };
    return el('li', { className: `acct${open ? ' open' : ''}` },
      el('div', { className: 'setting' },
        el('span', { className: 'acct-label', 'data-tip': 'llama.cpp, vLLM, oMLX o cualquier servidor compatible con OpenAI.' }, 'Otro servidor'),
        el('span', { className: 'row-btns' }, link(open ? 'Cancelar' : 'Añadir servidor', () => toggleKey(ADD), { k: `addkey:${ADD}`, aria: open ? 'Cancelar la adición de un servidor' : 'Añadir un servidor' }))),
      open ? el('div', { className: 'addserver', 'data-anim': `key-${ADD}` },
        el('div', { className: 'keyform' }, field(`key-${ADD}`, 'label', 'Nombre del servidor', { placeholder: 'Nombre', max: 40 }), field(`${ADD}-url`, 'url', 'Dirección del servidor', { placeholder: 'http://127.0.0.1:8080', max: 500 })),
        el('div', { className: 'keyform' }, field(`${ADD}-key`, 'key', 'Clave de API (opcional)', { type: 'password', max: 1000 }), btn('Guardar', save, { k: `save:${ADD}` })),
        toggle('Sus modelos pueden ver imágenes', 'La mayoría de los servidores no lo indican, así que dímelo.', a.images, () => { a.images = !a.images; render(`img:${ADD}`); }, `img:${ADD}`)) : null);
  }
// ---------------------------------------------------------------- IA propia
  // NVIDIA NIM (de serie) y cualquier endpoint compatible con OpenAI: una URL base, una clave opcional y los
  // identificadores de modelo. Lo tecleado se guarda en ui.cf entre dibujados; el sidecar manda una vez guardado.
  const cf = () => (ui.cf ??= { name: '', url: '', key: '', model: '', add: {}, pick: {} });
  const custom = (op, extra = {}) => send({ type: 'panel_custom', op, ...extra });
  function customField(id, label, value, oninput, { type = 'text', placeholder = '', onenter } = {}) {
    const input = el('input', { type, id, value: value ?? '', autocomplete: 'off', spellcheck: false, placeholder, 'aria-label': label, maxLength: 1000 });
    input.addEventListener('input', () => oninput(input.value));
    if (onenter) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); onenter(); } });
    return el('span', { className: 'px field' }, input);
  }
  function customProvider(p) {
    const status = p.ready ? 'Listo' : !p.hasKey && !p.keyless ? 'Falta la clave de API' : 'Añade un modelo';
    const keyRow = el('div', { className: 'setting' },
      el('span', {}, 'Clave de API', el('small', { textContent: p.hasKey ? 'Guardada (cifrada en este equipo)' : p.keyless ? 'Ninguna (normal en servidores locales)' : 'Sin poner' })),
      el('span', { className: 'links' },
        p.link ? link('Conseguir una clave gratis', () => send({ type: 'open_link', url: p.link }), { k: `getkey:${p.id}` }) : null,
        link(ui.key === p.id ? 'Cancelar' : p.hasKey ? 'Cambiar' : 'Añadir clave', () => { ui.key = ui.key === p.id ? null : p.id; render(ui.key ? `key-${p.id}` : `addkey:${p.id}`); }, { k: `addkey:${p.id}`, aria: `Clave de API de ${p.name}` }),
        p.hasKey ? armed('Quitar', 'Confirmar', `rmkey:${p.id}`, `custom_rmkey:${p.id}`, `Quitar la clave de ${p.name}`) : null));
    const urlRow = el('div', { className: 'setting' },
      el('span', {}, 'URL base', el('small', { className: 'cmd', textContent: p.baseUrl })),
      p.builtin ? null : link(ui.cf?.editUrl === p.id ? 'Cancelar' : 'Cambiar', () => { cf().editUrl = ui.cf?.editUrl === p.id ? null : p.id; cf().url2 = p.baseUrl; render(`url-${p.id}`); }, { k: `editurl:${p.id}` }));
    const saveUrl = () => { custom('url', { id: p.id, baseUrl: ui.cf.url2 }); ui.cf.editUrl = null; };
    const urlForm = ui.cf?.editUrl === p.id ? el('div', { className: 'keyform' },
      customField(`url-${p.id}`, `URL base de ${p.name}`, ui.cf.url2, (v) => { ui.cf.url2 = v; }, { onenter: saveUrl }),
      btn('Guardar', saveUrl, { k: `saveurl:${p.id}` })) : null;
    // Lo elegido en el desplegable de este proveedor: el último que se miró, o el que está en uso.
    const picked = () => (cf().pick[p.id] ?? (state.model?.provider === p.id ? state.model.id.slice(p.id.length + 1) : null));
    // Los modelos de este proveedor van en su propio desplegable: un endpoint puede listar cientos y pintar una fila
    // por cada uno dejaba la página con un scroll larguísimo. Lo elegido es lo que mandan los enlaces de debajo.
    const model = p.models.length ? p.models.find((m) => m.id === picked()) ?? p.models[0] : null;
    const using = !!model && state.model?.provider === p.id && state.model?.id === `${p.id}/${model.id}`;
    const models = model ? [
      el('div', { className: 'setting' },
        el('span', {}, 'Modelo', el('small', { className: 'wrap', textContent: `${using ? 'En uso · ' : ''}${model.vision ? 'Ve las capturas' : 'Solo texto (las capturas se describen como ausentes)'}` })),
        el('span', { className: 'px field select' }, el('select', {
          'aria-label': `Modelo de ${p.name}`, 'data-k': `pick:${p.id}`,
          on: { change: (e) => { cf().pick[p.id] = e.target.value; render(`pick:${p.id}`); } },
        }, p.models.map((m) => el('option', { value: m.id, textContent: m.id, selected: m.id === model.id }))))),
      el('div', { className: 'setting' },
        el('span', {}, el('small', { textContent: `${p.models.length} ${p.models.length === 1 ? 'modelo' : 'modelos'}` })),
        el('span', { className: 'links' },
          using || !p.ready ? null : link('Usar', () => act(`model:${p.id}:${p.id}/${model.id}`), { k: `use:${p.id}`, aria: `Usar ${model.id}` }),
          link(model.vision ? 'Quitar visión' : 'Dar visión', () => custom('vision', { id: p.id, model: model.id }), { k: `vis:${p.id}`, aria: `${model.vision ? 'Quitar' : 'Dar'} visión a ${model.id}` }),
          link('Quitar', () => custom('remove_model', { id: p.id, model: model.id }), { k: `rmm:${p.id}`, danger: true }))),
    ] : el('p', { className: 'empty', textContent: 'Todavía no hay modelos. Escribe un identificador abajo o carga la lista.' });
    const add = () => { const v = (ui.cf.add[p.id] ?? '').trim(); if (!v) return $( `addm-${p.id}` )?.focus(); custom('add_model', { id: p.id, model: v }); ui.cf.add[p.id] = ''; render(`addm-${p.id}`); };
    const options = [...new Set([...(p.suggested ?? []), ...(p.listed ?? [])])].filter((id) => !p.models.some((m) => m.id === id));
    const addRow = el('div', { className: 'keyform' },
      customField(`addm-${p.id}`, `Identificador de modelo de ${p.name}`, ui.cf.add[p.id], (v) => { ui.cf.add[p.id] = v; }, { placeholder: p.builtin ? 'p. ej. meta/llama-3.3-70b-instruct' : 'identificador de modelo', onenter: add }),
      btn('Añadir', add, { k: `addmb:${p.id}` }));
    addRow.querySelector('input').setAttribute('list', `dl-${p.id}`);
    const picker = options.length ? el('datalist', { id: `dl-${p.id}` }, options.map((id) => el('option', { value: id }))) : null;
    return el('div', { className: 'group' },
      el('div', { className: 'ghead' }, el('h2', {}, p.name, el('span', { className: 'n', textContent: status })),
        el('p', { textContent: p.builtin ? 'Modelos gratis de build.nvidia.com. Elige los que admitan llamadas a herramientas.' : 'Un endpoint compatible con OpenAI.' })),
      keyRow, keyForm(p.id, p.name, (key) => custom('key', { id: p.id, key })),
      urlRow, urlForm,
      models, addRow, picker,
      el('div', { className: 'setting' },
        el('span', {}, el('small', { textContent: p.listed ? `${p.listed.length} modelos listados, en el desplegable de arriba. Para añadir otro, escribe su identificador.` : 'Carga la lista de modelos del endpoint para elegir de ella.' })),
        el('span', { className: 'links' },
          link(p.loading ? 'Cargando…' : p.listed ? 'Recargar modelos' : 'Cargar modelos', () => custom('list_models', { id: p.id }), { k: `list:${p.id}`, disabled: p.loading || (!p.hasKey && !p.keyless) }),
          p.builtin ? null : armed('Quitar proveedor', 'Confirmar', `rmp:${p.id}`, `custom_rmp:${p.id}`, `Quitar ${p.name}`))));
  }
  function customPage() {
    const f = cf();
    const addProvider = () => {
      if (!f.name.trim()) return $('cp-name')?.focus();
      if (!f.url.trim()) return $('cp-url')?.focus();
      custom('add', { name: f.name, baseUrl: f.url, key: f.key, model: f.model });
      ui.cf = { ...f, name: '', url: '', key: '', model: '' };
      render('cp-name');
    };
    return [
      ...(state.customs ?? []).map(customProvider),
      el('div', { className: 'group' },
        el('div', { className: 'ghead' }, el('h2', { textContent: 'Añadir un proveedor' }), el('p', { textContent: 'Ollama, LM Studio, Groq, Together, OpenRouter… cualquiera compatible con OpenAI.' })),
        el('div', { className: 'keyform' }, customField('cp-name', 'Nombre del proveedor', f.name, (v) => { f.name = v; }, { placeholder: 'Nombre, p. ej. Mi Ollama' })),
        el('div', { className: 'keyform' }, customField('cp-url', 'URL base', f.url, (v) => { f.url = v; }, { placeholder: 'URL base, p. ej. http://localhost:11434/v1' })),
        el('div', { className: 'keyform' }, customField('cp-key', 'Clave de API (opcional)', f.key, (v) => { f.key = v; }, { type: 'password', placeholder: 'Clave de API (déjala vacía si no hay)' })),
        el('div', { className: 'keyform' }, customField('cp-model', 'Primer identificador de modelo (opcional)', f.model, (v) => { f.model = v; }, { placeholder: 'Modelo, p. ej. llama3.2', onenter: addProvider }),
          btn('Añadir', addProvider, { k: 'cp-add', kind: 'primary' }))),
    ];
  }

  function appearancePage() {
    const tabs = [['look', 'Apariencia'], ['size', 'Tamaño']], t = pageTab('appearance', tabs);
    const head = el('div', { className: 'mhead' }, tabRow('Apariencia', 'look-panel', tabs, t, (id) => { ui.tabs.appearance = id; }));
    return [head, tabPanel('look-panel', t, t === 'look'
      ? group(null, 'Cada apariencia tiene su propio nombre y voz.', null, lookTiles())
      : group(null, 'Qué tamaño tengo en tu pantalla.', null, picks('Tamaño', state.sizes.map(([id, label]) => [id, ({ default: 'Predeterminado', small: 'Pequeño', cursor: 'Cursor' })[id] ?? label]), state.size, (x) => act(`size:${x}`), 'size', SIZE_TIPS)))];
  }
  // The looks as live tiles: each one's character, playing, at the size picked below. Kept between renders (a state update mustn't restart
  // them); hovering or focusing one makes it wave; picking it makes it cheer.
  const tiles = new Map();
  function lookTiles() {
    const g = tiles.get('_group') ?? el('div', { className: 'looks', role: 'radiogroup', 'aria-label': 'Apariencia' });
    tiles.set('_group', g);
    g.replaceChildren(...state.looks.map(([id, name]) => {
      let t = tiles.get(id);
      if (!t) {
        const cv = el('canvas', { 'aria-hidden': 'true' });
        const b = el('button', { className: 'px looktile', type: 'button', role: 'radio', 'data-k': `look:${id}` }, cv, el('span', { className: 'name', textContent: name }));
        const r = liveJarvis(cv, 104, 76, { look: id, y: 0.55, form: state.size });
        t = { b, r, waved: 0 };
        const wave = () => { if (r && Date.now() - t.waved > 3500) { t.waved = Date.now(); r.act('wave'); } };
        b.addEventListener('pointerenter', wave);
        b.addEventListener('focus', () => b.matches(':focus-visible') && wave());
        b.addEventListener('click', () => { if (state.look !== id) { r?.act('hype'); act(`look:${id}`); } });
        tiles.set(id, t);
        r?.appear('crt');
      }
      t.r?.setForm(state.size);
      const on = state.look === id;
      t.b.setAttribute('aria-checked', String(on)); t.b.tabIndex = on ? 0 : -1;
      t.b.dataset.tip = on ? `Ahora soy ${name}.` : `Cambiar a ${name}, con su propia voz.`;
      return t.b;
    }));
    return g;
  }
  // VoiceStudio on this computer: whether it's ready (or exactly why not), its engine, the voice, and Check again.
  function studioRows() {
    const vs = state.studio ?? { checking: true };
    const status = vs.checking ? 'Comprobando VoiceStudio…' : vs.ok ? `Conectado${vs.engine ? ` · ${vs.engine}` : ''}` : vs.message || 'VoiceStudio no está disponible.';
    const voices = vs.voices ?? [];
    return [
      el('div', { className: 'setting' },
        el('span', {}, 'VoiceStudio', el('small', { className: vs.ok || vs.checking ? '' : 'bad', textContent: status, role: vs.ok || vs.checking ? null : 'alert' })),
        el('span', { className: 'row-btns' }, link('Comprobar de nuevo', () => act('voicestudio_check'), { k: 'voicestudio_check', aria: 'Comprobar VoiceStudio de nuevo' }))),
      vs.ok ? el('div', { className: 'reveal', 'data-anim': 'studio-voice' },
        el('p', { className: 'sub', textContent: `Voz de ${state.name}` }),
        el('span', { className: 'px field select' },
          el('select', { 'aria-label': 'Voz de VoiceStudio', 'data-k': 'studiovoice', on: { change: (e) => act(`studiovoice:${e.target.value}`) } },
            el('option', { value: 'default', textContent: 'Predeterminada del motor', selected: !vs.voice || !voices.some((x) => x.id === vs.voice) }),
            voices.map((x) => el('option', { value: x.id, textContent: x.name, selected: x.id === vs.voice })))),
        voices.length ? null : el('p', { className: 'why', textContent: 'Guarda una voz en VoiceStudio (clona o diseña una) para elegirla aquí.' }),
      ) : null,
    ];
  }
  const GEMINI_STYLES = { Zephyr: 'Brillante', Puck: 'Alegre', Charon: 'Informativa', Kore: 'Firme', Fenrir: 'Entusiasta', Leda: 'Juvenil', Orus: 'Firme', Aoede: 'Desenfadada', Callirrhoe: 'Relajada', Autonoe: 'Brillante', Enceladus: 'Aireada', Iapetus: 'Clara', Umbriel: 'Relajada', Algieba: 'Suave', Despina: 'Suave', Erinome: 'Clara', Algenib: 'Rasposa', Rasalgethi: 'Informativa', Laomedeia: 'Alegre', Achernar: 'Suave', Alnilam: 'Firme', Schedar: 'Uniforme', Gacrux: 'Madura', Pulcherrima: 'Directa', Achird: 'Amable', Zubenelgenubi: 'Casual', Vindemiatrix: 'Gentil', Sadachbia: 'Animada', Sadaltager: 'Experta', Sulafat: 'Cálida' };
  const TTS_NAMES = { fish: 'Fish Audio', gemini: 'Gemini', voicestudio: 'VoiceStudio', supertonic: 'Supertonic' };
  function speakingPage() {
    // The service that speaks, each with its own key: Fish Audio's voice is the look's and it has models to pick
    // from; Gemini has a list of voices and two models; VoiceStudio runs on this computer and needs no key.
    const tts = TTS_NAMES[state.tts] ? state.tts : 'fish', T = TTS_NAMES[tts], local = tts === 'voicestudio', hasKey = local || tts === 'supertonic' || !!state[`${tts}Key`];
    // Gemini can speak with the key the AI already has (the Model page), until the voice gets one of its own.
    const shared = tts === 'gemini' && hasKey && !!state.geminiShared;
    return [
      group('Modo de voz', 'Cómo hablo contigo.', null,
        picks('Modo de voz', [['classic', 'Clásico'], ['live', 'En vivo']], state.voiceMode ?? 'classic', (x) => act(`voicemode_${x}`), 'voicemode',
          { classic: 'Escucho, pienso y después hablo, una frase a la vez.', live: 'Una llamada de Gemini Live con manos libres: puedes interrumpirme cuando quieras. Si ya está puesto, pulsa En vivo otra vez para abrir la llamada.' })),
      group('Respuestas de voz', 'Escúchame además de leerme.', null,
        picks('Respuestas', [['text', 'Solo texto'], ['voice', 'Voz y texto']], state.replies, (x) => {
          if (x === 'voice' && !hasKey) { ui.key = tts; render(`key-${tts}`); note(`Añade una clave de ${T} para oírme hablar.`); return; }
          act(`replies:${x}`);
        }, 'replies', { text: 'Respondo solo por escrito.', voice: `También digo mis respuestas en voz alta con la voz de abajo${hasKey ? '' : `. Necesita una clave de ${T}`}.` }),
        el('p', { className: 'sub', textContent: 'Proveedor de voz' }),
        picks('Proveedor de voz', Object.entries(TTS_NAMES), tts, (x) => {
          if (x !== 'voicestudio' && x !== 'supertonic' && !state[`${x}Key`]) { ui.key = x; note(`Añade una clave de ${TTS_NAMES[x]} para oírme hablar.`); } // its key field opens with it
          act(`tts:${x}`);
        }, 'tts', { fish: 'Una voz expresiva para cada apariencia. Se cobra en tu cuenta de Fish Audio.', gemini: 'Las voces de Google: elige una de las 30 disponibles. Se cobra en tu cuenta de Google AI Studio.', voicestudio: 'La aplicación gratuita VoiceStudio de este equipo, con el motor y las voces que configures allí. Nada sale de tu equipo.', supertonic: 'Voz local F3 (Jessica), sin clave. Necesita los modelos en este equipo.' }),
        local ? el('div', { className: 'reveal', 'data-anim': 'studio' }, studioRows()) : null,
        local ? el('div', { className: 'reveal', 'data-anim': 'studio-speak' },
          el('p', { className: 'sub', textContent: 'Cuánto habla' }),
          picks('Cuánto habla', [['short', 'Breve'], ['medium', 'Medio'], ['full', 'Todo']], state.voice?.studioSpeak ?? 'short', (x) => act(`studiospeak_${x}`), 'studiospeak'),
          el('p', { className: 'why wrap', textContent: 'VoiceStudio es lento. La respuesta completa siempre aparece como texto.' })) : null,
        tts === 'gemini' && hasKey && state.geminiVoices?.length ? el('div', { className: 'reveal', 'data-anim': 'gemini-voice' },
          el('p', { className: 'sub', textContent: `Voz de ${state.name}` }),
          el('span', { className: 'px field select' },
            el('select', { 'aria-label': 'Voz de Gemini', 'data-k': 'geminivoice', on: { change: (e) => act(`geminivoice:${e.target.value}`) } },
              state.geminiVoices.map((g) => el('option', { value: g.id, textContent: `${g.id} · ${GEMINI_STYLES[g.id] ?? g.style}`, selected: g.id === state.geminiVoice })))),
        ) : null,
        tts === 'gemini' && hasKey && state.geminiModels?.length ? el('div', { className: 'reveal', 'data-anim': 'gemini-model' },
          el('p', { className: 'sub', textContent: 'Modelo de voz' }),
          picks('Modelo de voz', state.geminiModels.map((c) => [c.id, c.name]), state.geminiModel, (x) => act(`geminimodel:${x}`), 'geminimodel',
            Object.fromEntries(state.geminiModels.map((c) => [c.id, `${GEMINI_WHY_LONG[c.id] ?? ''} ${geminiPrice(c)}`.trim()]))),
          el('p', { className: 'why', textContent: GEMINI_WHY[state.geminiModel] ?? '' }),
        ) : null,
        tts === 'fish' && state.replies === 'voice' && state.fishModels?.length ? el('div', { className: 'reveal', 'data-anim': 'fish-model' },
          el('p', { className: 'sub', textContent: 'Modelo de voz' }),
          picks('Modelo de voz', state.fishModels.map((c) => [c.id, c.name]), state.fishModel, (x) => act(`fishmodel:${x}`), 'fishmodel',
            Object.fromEntries(state.fishModels.map((c) => [c.id, `${WHY_LONG[c.id] ?? ''} ${price(c)}`.trim()]))),
          el('p', { className: `why${state.fishFree ? ' late' : ''}`, textContent: state.fishFree ? 'No queda crédito, así que usa el nivel gratuito de Fish' : WHY[state.fishModel] ?? '' }),
        ) : null,
        tts === 'fish' && hasKey && state.replies === 'voice' ? el('div', { className: 'reveal', 'data-anim': 'fish-voice' },
          el('p', { className: 'sub', textContent: 'Voz de Fish Audio' }),
          el('span', { className: 'px field' },
            el('input', { type: 'text', 'data-k': 'fishvoice', value: state.fishVoice ?? '', maxLength: 200, autocomplete: 'off', spellcheck: false,
              'aria-label': 'ID de una voz propia de Fish Audio (opcional)', placeholder: 'ID de una voz propia de Fish Audio (los 32 caracteres del final de su URL en fish.audio)',
              on: { keydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); act(`fishvoice:${e.target.value}`); e.target.blur(); } } } })),
          el('p', { className: 'why', textContent: state.fishVoice
            ? 'Habla con esta voz en todas las apariencias. Deja el campo vacío para volver a la voz de cada apariencia.'
            : 'Vacío: cada apariencia usa su propia voz. Pega el ID de una voz en español de fish.audio para oírla en todas.' }),
          state.fishVoice ? el('button', { type: 'button', className: 'link', on: { click: () => act('fishvoice:') }, textContent: 'Volver a las voces de las apariencias' }) : null,
        ) : null,
        local || tts === 'supertonic' ? null : el('div', { className: 'setting' },
          el('span', {}, `Clave de ${T}`, el('small', { textContent: shared ? 'Compartida con la página Modelo' : hasKey ? `Guardada en ${where()}` : 'Necesaria para las respuestas de voz' })),
          el('span', { className: 'row-btns' },
            link(ui.key === tts ? 'Cancelar' : shared ? 'Usar otra' : hasKey ? 'Cambiar' : 'Añadir', () => toggleKey(tts), { k: `addkey:${tts}`, aria: hasKey ? `Cambiar la clave de ${T}` : `Añadir una clave de ${T}` }),
            hasKey && !shared && ui.key !== tts ? armed('Eliminar', 'Confirmar', `${tts}key-remove`, `${tts}key_remove`, `Eliminar la clave de ${T}`) : null)),
        local || tts === 'supertonic' ? null : keyForm(tts, T, (key) => send({ type: `panel_${tts}key`, key }))),
    ];
  }
  // Which mic I listen on (from #59, by overspend1): automatic (the system's default, or on a Mac the built-in mic while
  // that's a Bluetooth headset, which would drop to call-quality sound), or one picked here, kept while it's unplugged.
  function micPicker(v) {
    if (!v.mics?.length) return null;
    const gone = v.mic && !v.mics.some((m) => m.id === v.mic);
    return el('div', { className: 'reveal', 'data-anim': 'mic' },
      el('p', { className: 'sub', textContent: 'Micrófono' }),
      el('span', { className: 'px field select' },
        el('select', { 'aria-label': 'Micrófono', 'data-k': 'mic', on: { change: (e) => act(`mic:${e.target.value}`) } },
          el('option', { value: '', textContent: v.micAuto ? `Automático (${v.micAuto})` : 'Automático', selected: !v.mic }),
          v.mics.map((m) => el('option', { value: m.id, textContent: m.name, selected: m.id === v.mic })),
          gone ? el('option', { value: v.mic, textContent: 'Micrófono elegido (desconectado; se usa el automático)', selected: true }) : null)));
  }
  // The language I listen for (macOS). 'auto' follows the Mac's own languages; a locale id names one. langOnline: true when
  // Apple's servers recognise it (the audio leaves this Mac); null when unknown, which is what Arabic and Hebrew do today.
  const SPEAK_LANGS = [['auto', 'Automático (idiomas de mi Mac)'], ['en-US', 'Inglés'], ['ar-SA', 'العربية · Árabe'], ['he-IL', 'עברית · Hebreo'],
    ['es-ES', 'Español'], ['fr-FR', 'Français · Francés'], ['de-DE', 'Deutsch · Alemán'], ['it-IT', 'Italiano'],
    ['pt-BR', 'Português · Portugués'], ['ja-JP', '日本語 · Japonés'], ['ko-KR', '한국어 · Coreano'], ['zh-CN', '中文 · Chino'], ['hi-IN', 'हिन्दी · Hindi']];
  const SPEAK_ONLINE = 'Este idioma se envía a los servidores de Apple. Añádelo en Dictado, en Configuración del Sistema, para mantenerlo en este Mac.';
  // The Speak in select, shown on a Mac while voice control is on, with the online hint under it when it applies.
  function speakPicker(v) {
    const lang = v.lang ?? 'auto';
    const online = v.langOnline === true || (['ar-SA', 'he-IL'].includes(lang) && v.langOnline == null);
    return el('div', { className: 'reveal', 'data-anim': 'speakin' },
      el('p', { className: 'sub', textContent: 'Hablar en' }),
      el('p', { className: 'why wrap', textContent: 'El idioma en que me hablas.' }),
      el('span', { className: 'px field select' },
        el('select', { 'aria-label': 'Idioma en que hablo', 'data-k': 'speechlang', on: { change: (e) => act(`speechlang:${e.target.value}`) } },
          SPEAK_LANGS.map(([code, label]) => el('option', { value: code, textContent: label, dir: 'auto', selected: code === lang })))),
      online ? el('p', { className: 'why wrap', role: 'status', textContent: SPEAK_ONLINE }) : null);
  }
  // Wayland: the commands to bind to keys in the desktop's settings (no app may hold its own shortcuts there).
  // A command shows only after copying it failed, so it can be copied by hand.
  const BIND_ROWS = [['talk', 'Hablar conmigo'], ['summon', 'Mostrarme u ocultarme'], ['ask', 'Preguntarme'], ['list', 'Tu lista'], ['panel', 'Este panel']];
  // Talking to me, and when the mic opens without a key.
  function listeningPage() {
    const v = state.voice;
    if (!v) return [group('Escucha', 'La entrada de voz no está disponible en este equipo.', null)];
    const needs = (hint) => (v.on ? hint : 'Requiere activar el control de voz');
    const tabs = [['talking', 'Hablar'], ['handsfree', 'Manos libres']], t = pageTab('listening', tabs);
    const head = el('div', { className: 'mhead' }, tabRow('Escucha', 'listen-panel', tabs, t, (id) => { ui.tabs.listening = id; }));
    return [head, tabPanel('listen-panel', t, t === 'talking'
      ? group(null, 'Habla en lugar de escribir.', null,
        toggle('Control de voz', v.download
          ? (v.download.status === 'downloading' ? `Descargando el modelo de voz… ${v.download.pct}%` : v.download.status === 'error' ? 'La descarga falló' : `Requiere una descarga de ${v.download.size}`)
          : v.keys ? `Mantén pulsado ${v.keys} para hablar` : 'Pulsa el atajo de voz para hablar', v.on, () => act('voice'), 'voice'),
        v.download && v.download.status !== 'downloading' ? el('div', { className: 'links' }, link(v.download.status === 'error' ? 'Reintentar la descarga' : `Descargar (${v.download.size})`, () => act('voicedl'), { k: 'voicedl' })) : null,
        micPicker(v),
        v.mac ? toggle('Silenciar el Mac al hablar', 'Los demás sonidos se silencian mientras hablas', v.mute, () => act('mutetalk'), 'mutetalk') : null,
        v.mac && v.on ? speakPicker(v) : null)
      : group(null, 'Cuándo se activa el micrófono sin pulsar teclas.', null,
        toggle('Escucha automática', needs(v.listenEvery ? 'El micrófono se activa después de cada respuesta de voz.' : 'El micrófono se activa cuando te pregunto algo.'), v.autoListen, () => act('autolisten'), 'autolisten'),
        v.autoListen && v.listenChoices ? el('div', { className: 'reveal', 'data-anim': 'listen-more' },
          toggle('Después de cada respuesta', needs('No solo después de preguntas, para que puedas seguir hablando.'), v.listenEvery, () => act('listenevery'), 'listenevery'),
          el('p', { className: 'sub', textContent: 'El micrófono te espera' }),
          picks('El micrófono te espera', v.listenChoices.map((s) => [String(s), `${s} s`]), String(v.listenSecs), (x) => act(`listensecs:${x}`), 'listensecs')) : null,
        toggle('Escuchar después de recordatorios', needs('El micrófono se activa después de un recordatorio para que puedas decir «posponer 10 minutos».'), v.snoozeListen, () => act('snoozelisten'), 'snoozelisten'),
        v.wake ? toggle('Frase de activación', needs(`Di «Hola ${v.wakeName || 'Jarvis'}» para hablar. El micrófono permanece activado.`), v.wakeWord, () => act('wakeword'), 'wakeword') : null,
        v.wake ? el('div', { className: 'setting' }, el('span', {}, 'Nombre de activación', el('small', { textContent: `Hola ${v.wakeName || 'Jarvis'}` })),
          link('Cambiar', () => act('wakename'), { k: 'wakename', aria: 'Cambiar el nombre de activación' })) : null))];
  }
  // The keys that work from anywhere. On Wayland no app may hold its own, so it lists the commands to bind instead.
  const SHORTCUT_LABELS = { summon: 'Mostrarme u ocultarme', snap: 'Preguntar por un área', list: 'Tu lista' };
  function shortcutsPage() {
    const b = state.bind, sc = state.shortcuts, w = state.writeKeys;
    if (b) {
      return [group('Atajos', 'Añade estos atajos personalizados en la configuración del teclado con las teclas que prefieras.', null,
        BIND_ROWS.filter(([k]) => b[k]).map(([k, label]) => el('div', { className: 'setting' },
          el('span', {}, label, ui.bindShown.has(k) ? el('small', { className: 'cmd', textContent: b[k] }) : null),
          link('Copiar', () => send({ type: 'copy_bind', which: k }), { k: `bind-${k}`, aria: `Copiar el comando para ${label.toLowerCase()}` }))))];
    }
    if (!sc) return [group('Atajos', 'Este equipo no permite atajos que funcionen desde cualquier lugar.', null)];
    return [
      sc.talk ? group('Hablar', 'Mantén pulsadas dos teclas para hablar. Púlsalas para hablar con manos libres.', null,
        picks('Teclas para hablar', sc.talk.pairs, sc.talk.value, (x) => act(`talk:${x}`), 'talk',
          Object.fromEntries(sc.talk.pairs.map(([id, keys]) => [id, `Mantén pulsado ${keys} para hablar. Si son tus teclas para escribir, se intercambian.`])))) : null,
      sc.highlight ? group('Resaltar', 'Mantén pulsadas dos teclas y rodea algo con el cursor para mostrármelo.', null,
        el('div', { className: 'setting' }, el('span', {}, sc.highlight.words ?? 'Desactivado',
          el('small', { className: 'wrap', textContent: sc.highlight.note })))) : null,
      w ? group('Escríbeme', 'Pulsa dos teclas a la vez para abrir un cuadro de texto junto al cursor.', null,
        picks('Teclas para preguntar por escrito', [...w.pairs, ['off', 'Desactivado']], w.value, (x) => act(`write:${x}`), 'write',
          Object.fromEntries([...w.pairs.map(([id, keys]) => [id, `Pulsa ${keys} a la vez, desde cualquier lugar, para escribirme.`]),
            ['off', 'Ninguna pulsación abre el cuadro de texto, así que las teclas quedan libres para otras aplicaciones. El botón Preguntar de Inicio sigue abriéndolo.']]))) : null,
      group('Otras teclas', 'Pulsa Cambiar y luego las nuevas teclas. Esc cancela.', null,
        sc.keys.map(({ id, words }) => {
          const rec = ui.rec === id, label = SHORTCUT_LABELS[id] ?? id;
          return el('div', { className: `setting${rec ? ' recording' : ''}` },
            el('span', {}, label, el('small', { textContent: rec ? 'Pulsa las nuevas teclas…' : words, 'aria-live': rec ? 'polite' : null })),
            link(rec ? 'Cancelar' : 'Cambiar', () => { ui.rec = rec ? null : id; render(`rec-${id}`); }, { k: `rec-${id}`, aria: rec ? `Dejar de cambiar las teclas para ${label.toLowerCase()}` : `Cambiar las teclas para ${label.toLowerCase()}` }));
        })),
    ];
  }
  // Things I do on my own through the day.
  function routinesTab() {
    const f = state.focus;
    return { body: [
      group(null, 'Cosas que hago por mi cuenta durante el día.', null,
        state.brief ? toggle('Resumen de la mañana', 'La primera vez que me hablas cada día, empiezo con lo que está pendiente.', state.brief.on, () => act('morningbrief'), 'morningbrief') : null,
        state.brief?.on && state.brief.canTodoist ? toggle('Incluir Todoist', 'Leo tu ventana de Todoist (la abro si hace falta). Mantén la sesión iniciada.', state.brief.todoist, () => act('brieftodoist'), 'brieftodoist') : null,
        f ? el('div', { className: 'setting' },
          el('span', {}, f.until ? 'Bloque de concentración activo' : 'Distracciones durante la concentración',
            el('small', { className: 'wrap', textContent: f.until ? `Hasta ${new Date(f.until).toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' })}${f.task ? ` · ${f.task}` : ''}` : `Di «concéntrate durante 30 minutos». Vigilo: ${f.list.slice(0, 4).join(', ')}${f.list.length > 4 ? '…' : ''}` })),
          f.until ? link('Detener', () => act('focusstop'), { k: 'focusstop', aria: 'Detener el bloque de concentración' }) : link('Editar', () => act('distractions'), { k: 'distractions', aria: 'Editar la lista de distracciones' })) : null),
      jobGroup(),
    ] };
  }
  // Work an agent does at set times. They're made by asking (schedule_job); here they're run, paused or removed.
  function jobGroup() {
    const jobs = state.jobs ?? [];
    return group('Tareas programadas', 'Trabajo que un agente hace por ti en momentos programados. Pídeme que programe una tarea.', jobs.length || null,
      jobs.length ? el('ul', { className: 'list', 'aria-label': 'Tareas programadas' }, jobs.map((j) => el('li', { className: 'item mem' },
        el('span', { className: 'text', dir: 'auto', title: j.title }, j.title,
          el('small', { textContent: `${j.next}${j.repeat ? ` · ↻ ${j.repeat}` : ''}` }),
          j.last ? el('small', { className: j.bad ? 'late' : '', textContent: j.last, title: j.last }) : null),
        el('span', { className: 'row-btns' },
          link('Ejecutar ahora', () => act(`job:run:${j.id}`), { k: `job:run:${j.id}`, aria: `Ejecutar ${j.title} ahora` }),
          link(j.paused ? 'Reanudar' : 'Pausar', () => act(`job:${j.paused ? 'resume' : 'pause'}:${j.id}`), { k: `job:pause:${j.id}`, aria: `${j.paused ? 'Reanudar' : 'Pausar'} ${j.title}` }),
          armed('Eliminar', 'Confirmar', `job:remove:${j.id}`, `job:remove:${j.id}`, `Eliminar ${j.title}`))))) : el('p', { className: 'empty', textContent: 'Todavía no hay tareas programadas.' }));
  }
  // Apps and services I use through their MCP servers. They're added by asking me (I find the server, ask before
  // connecting, and take any key in the chat input); here they're switched off, signed in to or removed.
  const CONN_STATE = { connected: (x) => `Conectado · ${x.toolCount} ${x.toolCount === 1 ? 'herramienta' : 'herramientas'}`, 'needs-login': () => 'Necesita iniciar sesión', 'needs-key': (x) => `Necesita una clave${x.error ? ` (${x.error.replace(/^needs /, '')})` : ''}`,
    error: (x) => `No funciona: ${x.error ?? 'sin respuesta'}`, off: () => 'Desactivado', connecting: () => 'Conectando…', idle: () => 'Aún no está conectado' };
  function connectionsTab() {
    const list = state.connections ?? [];
    const { box, nav } = paged('connections', list, (x) => {
      const bad = x.state === 'error' || x.state === 'needs-key' || x.state === 'needs-login';
      return el('li', { className: 'acct' }, el('div', { className: 'setting' },
        el('span', { id: `lbl-mcp-${x.name}` }, el('span', { className: 'acct-name' }, x.name, x.state === 'connected' ? el('span', { className: 'led on', role: 'img', 'aria-label': 'Conectado', 'data-tip': 'Conectado' }) : null),
          el('small', { className: bad ? 'late' : '', textContent: (CONN_STATE[x.state] ?? CONN_STATE.idle)(x), title: x.where })),
        el('span', { className: 'row-btns' },
          x.state === 'needs-login' ? link('Iniciar sesión', () => act(`mcp:login:${x.name}`, true), { k: `mcp:login:${x.name}`, aria: `Iniciar sesión en ${x.name}` }) : null,
          armed('Eliminar', 'Confirmar', `mcp:remove:${x.name}`, `mcp:remove:${x.name}`, `Eliminar la conexión ${x.name} y sus claves`),
          el('button', { className: 'px switch', type: 'button', role: 'switch', 'aria-checked': String(!!x.enabled), 'aria-labelledby': `lbl-mcp-${x.name}`, 'data-k': `mcp:sw:${x.name}`,
            on: { click: () => act(`mcp:${x.enabled ? 'off' : 'on'}:${x.name}`) } }))));
    }, { label: 'Conexiones', empty: 'Todavía no hay aplicaciones conectadas.' });
    return {
      body: [group(null, 'Aplicaciones como Linear y Notion que puedo usar por ti.', null), el('div', { className: 'group paged' }, box)],
      foot: foot(btn('Conectar una aplicación', () => act('askconnect', true), { k: 'askconnect' }), nav),
    };
  }
  // What I may do, and when I start.
  function generalPage() {
    return [
      group('General', 'Qué puedo hacer y cuándo me inicio.', null,
        toggle('Efectos de sonido', null, state.sound, () => act('sound'), 'sound'),
        state.notch != null ? group('Dónde aparezco', 'Junto al cursor o desde la parte superior de la pantalla.', null,
          picks('Dónde aparezco', [['off', 'Junto al cursor'], ['drop', 'Cápsula'], ...(state.notchReal ? [['spread', 'Notch']] : [])], state.notch, (x) => act(`notch_${x}`), 'notch',
            { off: 'Todo junto al cursor, como siempre.', spread: 'Todo en la muesca, ampliándose hacia los lados.', drop: state.notchReal ? 'Todo en una cápsula que baja de la muesca.' : 'Todo en una cápsula en la parte superior de la pantalla.' })) : null,
        state.gameMode != null ? toggle('Modo de juego', 'En un juego a pantalla completa, me desplazo a un panel en el borde de la pantalla.', state.gameMode, () => act('gamemode'), 'gamemode') : null,
        toggle('Permitir editar archivos y ejecutar comandos', 'Modificar archivos y ejecutar comandos', state.actions, () => act('actions'), 'actions'),
        state.actions ? toggle('Omitir solicitudes de permiso', 'Continuar sin preguntar primero. Los pasos bloqueados siguen bloqueados.', state.skipAllow, () => act('skipallow'), 'skipallow') : null,
        state.learnSkills != null ? toggle('Aprender habilidades', 'Tras completar una tarea larga, guardo cómo hacerla para la próxima vez.', state.learnSkills, () => act('learnskills'), 'learnskills') : null,
        state.login ? toggle('Abrir al iniciar sesión', null, state.login.on, () => act('login'), 'login') : null,
        state.sync ? el('div', { className: 'setting' },
          el('span', {}, 'Sincronizar memoria', el('small', { title: state.sync.dir, textContent: !state.sync.dir ? 'Compartir recordatorios y memoria con tu otro equipo' : state.sync.error ? `No se sincroniza: ${state.sync.error}` : `Mediante ${state.sync.dir.split(/[\\/]/).filter(Boolean).pop()}${state.sync.at ? ` · ${new Date(state.sync.at).toLocaleTimeString('es', { hour: 'numeric', minute: '2-digit' })}` : ''}` })),
          state.sync.dir ? [state.sync.paused ? link('Sincronizar de todos modos', () => act('syncallow'), { k: 'syncallow', danger: true, aria: 'Sincronizar de todos modos y eliminar esos elementos en todos los equipos' }) : null,
            link('Detener', () => act('syncstop'), { k: 'syncstop', aria: 'Dejar de sincronizar la memoria' })] : link('Configurar', () => act('syncsetup'), { k: 'syncsetup', aria: 'Configurar la sincronización de memoria' })) : null),
      // Help (it was on the About page): the setup guide, the logs and a diagnostics file to send.
      group('Ayuda', null, null,
        el('div', { className: 'links' },
          link('Guía de configuración', () => act('setup', true), { k: 'setup' }),
          link('Mostrar registros', () => act('logs'), { k: 'logs' }),
          link('Guardar diagnóstico', () => act('diagnostics'), { k: 'diagnostics', aria: 'Guardar un archivo de diagnóstico para enviarlo cuando algo falle' }),
          // Only once there is one: the latest error anyone saw, in full, for pasting into a report.
          state.problem ? link('Copiar el último error', copyProblem, { k: 'copy-problem' }) : null)),
    ];
  }
  // ---------------------------------------------------------------- Second brain
  // A folder of their notes the chat works from (secondbrain.mjs): an existing one, its locations found by name and
  // any of them chosen by hand, or a new one made from a parent folder and a name. The sidecar checks every path
  // (inside the home folder) and says what's there; folders are chosen in the system's dialog (pick_folder, main.rs).
  const SB_LOCS = [
    ['root', 'Raíz', 'Sus reglas (AGENTS.md); las rutas relativas de archivos comienzan aquí'],
    ['raw', 'Evidencia original', 'Pruebas sin editar: las leo, nunca las modifico', '_raw'],
    ['context', 'Contexto (wiki)', 'Memoria resumida, solo texto', '_context'],
    ['research', 'Investigación', 'Informes basados en el contexto', '_research'],
    ['projects', 'Proyectos', 'Cada uno independiente', 'projects'],
    ['agents', 'Carpeta de agentes', 'Su carpeta skills/ aparece junto a tus habilidades', '.agents'],
  ];
  const SB_STATUS = { found: 'Encontrado', missing: 'No encontrado', 'will create': 'Se creará' };
  const sepOf = (p) => (/^[a-z]:\\/i.test(p) || (p.includes('\\') && !p.includes('/')) ? '\\' : '/');
  const joinPath = (dir, name) => (dir && name ? `${dir.replace(/[\\/]+$/, '')}${sepOf(dir)}${name}` : '');
  // The page's own copy of what's being set: the mode, the locations typed or found, the ones chosen by hand (never
  // refilled), the new one's parent and name, and the sidecar's last check (seq: only the latest answer counts).
  function sbInit() {
    const b = state.secondBrain ?? {}, saved = b.saved ?? {}, using = b.using ?? {};
    const form = Object.fromEntries(SB_LOCS.map(([k]) => [k, saved[k] || using[k] || '']));
    // A new one starts as ~/Desktop/<First> OS (the sidecar's name for it, the setup guide's default too); both can be changed.
    ui.sb = { savedKey: JSON.stringify(b.saved ?? null), mode: 'existing', form, over: new Set(SB_LOCS.map(([k]) => k).filter((k) => k !== 'root' && saved[k])), parent: b.home ? joinPath(b.home, 'Desktop') : '', name: b.name || 'Second Brain', status: null, found: {}, seq: 0, fill: false };
    if (form.root) sbCheck();
  }
  function sbCheck(fill = false) {
    const sb = ui.sb;
    sb.seq += 1; if (fill) sb.fill = true;
    send({ type: 'secondbrain', op: 'check', mode: sb.mode, form: sb.form, seq: sb.seq });
  }
  // Create: root is parent + name, and each location not chosen by hand is its default name in it.
  function sbDefaults() {
    const sb = ui.sb, root = joinPath(sb.parent, sb.name.trim());
    sb.form.root = root;
    for (const [k, , , name] of SB_LOCS) if (k !== 'root' && !sb.over.has(k)) sb.form[k] = root ? joinPath(root, name) : '';
  }
  function sbMode(m) {
    const sb = ui.sb;
    if (sb.mode === m) return;
    sb.mode = m; sb.over.clear(); sb.status = null;
    if (m === 'create') sbDefaults(); else { const b = state.secondBrain ?? {}; for (const [k] of SB_LOCS) sb.form[k] = b.saved?.[k] || b.using?.[k] || ''; }
    render(`sbmode:${m}`);
    if (sb.form.root) sbCheck(m === 'existing');
  }
  const pickFor = (title, start) => invoke('pick_folder', { title, start: start || state.secondBrain?.using?.root || null }).catch(() => null);
  async function sbChoose(k) {
    const sb = ui.sb, label = SB_LOCS.find(([x]) => x === k)[1];
    const dir = await pickFor(k === 'root' ? 'Elige la carpeta de tu segundo cerebro' : `Elige la carpeta de ${label.toLowerCase()}`, sb.form[k] || sb.form.root);
    if (!dir) return;
    sb.form[k] = dir;
    if (k === 'root') { for (const [x] of SB_LOCS) if (x !== 'root' && !sb.over.has(x)) sb.form[x] = ''; } else sb.over.add(k);
    render(`sbpick:${k}`); sbCheck(k === 'root');
  }
  async function sbParent() {
    const dir = await pickFor('Elige dónde crear tu segundo cerebro', ui.sb.parent);
    if (!dir) return;
    ui.sb.parent = dir; sbDefaults(); render('sbparent'); sbCheck();
  }
  // Back to what's found in the root (existing) or the default name (create).
  function sbAuto(k) {
    const sb = ui.sb;
    sb.over.delete(k);
    if (sb.mode === 'create') sbDefaults(); else sb.form[k] = sb.found?.[k] || '';
    render(`sbpick:${k}`); sbCheck();
  }
  let sbTimer = 0;
  function onBrain(m) {
    const sb = ui.sb;
    if (!sb) return;
    if (m.op === 'created') { ui.sb = null; return; } // the new state brings it in as the one in use
    if (m.op !== 'check' || m.seq !== sb.seq) return;
    sb.status = m.status; sb.found = m.found ?? {};
    if (sb.fill && sb.mode === 'existing') {
      sb.fill = false;
      for (const [k] of SB_LOCS) if (k !== 'root' && !sb.over.has(k)) sb.form[k] = sb.found[k] || '';
      return sbCheck();
    }
    if (tab === 'secondbrain') render();
  }
  function sbRow(k, label, hint) {
    const sb = ui.sb, st = sb.status?.[k], p = sb.form[k];
    const create = sb.mode === 'create', over = sb.over.has(k);
    const line = !p ? (k === 'root' ? (create ? 'Elige una carpeta principal y un nombre' : 'Elige una carpeta') : create ? 'No creado' : 'No se encontró en la raíz. Vuelvo a buscar en cada chat nuevo.')
      : st ? (st.status === 'bad' ? st.why : `${SB_STATUS[st.status] ?? ''}${over ? ' · elegida manualmente' : ''}`) : 'Comprobando…';
    const bad = st && p && (st.status === 'bad' || st.status === 'missing');
    return el('div', { className: 'setting' },
      el('span', { id: `lbl-sb-${k}` }, label, el('small', { title: p || hint, textContent: p || hint }),
        el('small', { className: `wrap${bad ? ' late' : st?.status === 'found' || st?.status === 'will create' ? ' ok' : ''}`, textContent: line }),
        st?.warn && p ? el('small', { className: 'wrap late', textContent: st.warn }) : null),
      el('span', { className: 'links' },
        over ? link(create ? 'Predeterminado' : 'Automático', () => sbAuto(k), { k: `sbauto:${k}`, aria: `${label}: volver a ${create ? 'el nombre predeterminado' : 'lo encontrado en la raíz'}` }) : null,
        create && k === 'root' ? null : link('Elegir carpeta…', () => sbChoose(k), { k: `sbpick:${k}`, aria: `Elegir la carpeta de ${label}` })));
  }
  function secondBrainPage() {
    // Saved, cleared or made (the saved setting changed): start again from it.
    if (!ui.sb || ui.sb.savedKey !== JSON.stringify(state.secondBrain?.saved ?? null)) sbInit();
    const sb = ui.sb, b = state.secondBrain ?? {}, create = sb.mode === 'create';
    const nameField = el('span', { className: 'px field' }, el('input', {
      id: 'sb-name', value: sb.name, placeholder: 'Segundo cerebro', 'aria-label': 'Nombre de la carpeta del nuevo segundo cerebro', type: 'text', autocomplete: 'off', spellcheck: false, maxLength: 80,
      on: { input: (e) => { sb.name = e.target.value.replace(/[\\/:]/g, ''); sbDefaults(); clearTimeout(sbTimer); sbTimer = setTimeout(() => sbCheck(), 250); } } }));
    const using = b.using?.root;
    const save = () => send({ type: 'secondbrain', op: create ? 'create' : 'save', form: sb.form });
    return [
      group('Segundo cerebro', 'Una carpeta de tus notas con la que trabajo: sus reglas, archivos y habilidades.', null,
        el('div', { className: 'setting' },
          el('span', {}, 'En uso', el('small', { title: using || '', textContent: using || (b.missing ? `No se encuentra ${b.saved?.root}` : 'Todavía no hay ninguno') }),
            b.found?.length ? el('small', { className: 'wrap', textContent: `Encontrado: ${b.found.join(', ')}` }) : null),
          b.saved ? link('Quitar', () => act('secondbrainclear'), { k: 'secondbrainclear', aria: 'Dejar de usar la carpeta del segundo cerebro' }) : null),
        picks('Cómo empezar', [['existing', 'Usar una carpeta existente'], ['create', 'Crear uno nuevo']], sb.mode, sbMode, 'sbmode',
          { existing: 'Elige su carpeta; encuentro el resto por nombre.', create: 'Elige dónde y un nombre; creo las carpetas y los archivos iniciales.' })),
      create ? group('Nuevo', 'Se crea con AGENTS.md y los archivos de índice. No se sobrescribe nada existente.', null,
        el('div', { className: 'setting' },
          el('span', {}, 'Carpeta principal', el('small', { title: sb.parent, textContent: sb.parent || 'Dónde crearlo' })),
          link('Elegir carpeta…', sbParent, { k: 'sbparent', aria: 'Elegir la carpeta donde crear el segundo cerebro' })),
        el('div', { className: 'keyform' }, nameField)) : null,
      group('Ubicaciones', 'Pueden estar fuera de la raíz siempre que estén en tu carpeta personal.', null, SB_LOCS.map(([k, label, hint]) => sbRow(k, label, hint))),
      foot(el('span', { className: 'links' },
        btn(create ? 'Crear' : 'Guardar', save, { k: 'sbsave', kind: 'primary', disabled: !sb.form.root || SB_LOCS.some(([k]) => sb.status?.[k]?.status === 'bad') })), null),
    ];
  }
  // ---------------------------------------------------------------- What's new
  // One change per row, from whatsnew.json (written with each commit): this update's first, lit, then the rest.
  // This update: everything since the version they updated from (whatsNewFrom), else this version's own.
  let news = null;
  fetch('whatsnew.json').then((r) => r.json()).then((d) => { news = Array.isArray(d?.updates) ? d.updates : []; })
    .catch(() => { news = []; }).finally(() => { if (state && tab === 'whatsnew') render(); });
  const KIND = { new: 'Nuevo', improved: 'Mejorado', fixed: 'Corregido', removed: 'Eliminado' };
  const later = (a, b) => {
    const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
    return false;
  };
  function whatsNewPage() {
    if (!news) return [];
    const from = state.whatsNewFrom, now = state.version;
    const fresh = (u) => u.version == null || (from ? later(u.version, from) && !later(u.version, now) : u.version === now);
    const all = news.flatMap((u) => (u.items ?? []).map((it) => ({ ...it, version: u.version, date: u.date, fresh: fresh(u) })));
    all.sort((a, b) => b.fresh - a.fresh);
    const lit = all.filter((r) => r.fresh).length;
    const day = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });
    const { box, nav } = paged('whatsnew', all, (r) => el('li', { className: `item wn${r.fresh ? ' fresh' : ''}` },
        el('div', { className: 'wn-top' },
          el('span', { className: 'wn-title', textContent: r.title }),
          el('span', { className: `wn-kind k-${r.kind}`, textContent: KIND[r.kind] ?? r.kind })),
        el('span', { className: 'wn-date', textContent: `${day(r.date)} · ${r.version ? `v${r.version}` : 'Aún no publicado'}` }),
        el('p', { className: 'wn-text', textContent: r.text }),
        r.fresh ? el('span', { className: 'sr-only', textContent: 'En esta actualización.' }) : null),
    { label: 'Novedades', empty: 'Todavía no hay novedades.' });
    return [
      el('div', { className: 'group paged' }, el('div', { className: 'ghead' },
        el('h2', {}, 'Novedades', el('span', { className: 'n', textContent: `v${now}` })),
        el('p', { textContent: lit ? lit === 1 ? 'El elemento resaltado es la novedad de esta actualización.' : `Los ${lit} elementos resaltados son las novedades de esta actualización.` : 'Todo lo que cambié últimamente, empezando por lo más reciente.' })), box),
      foot(null, nav),
    ];
  }

  // ---------------------------------------------------------------- render
  const PANES = { home, memory, abilities: abilitiesPage, model: modelPage, custom: customPage, appearance: appearancePage, speaking: speakingPage, listening: listeningPage, shortcuts: shortcutsPage, general: generalPage, secondbrain: secondBrainPage, whatsnew: whatsNewPage };
  // focusKey: what to focus after (a data-k, or an element id); otherwise whatever had focus keeps it.
  function render(focusKey, animate = false) {
    if (!state) return;
    const active = document.activeElement;
    // Never rebuild under someone typing a key: catch up when they leave the field.
    if (!focusKey && !animate && active?.tagName === 'INPUT' && active.closest('.pane')) { deferred = true; return; }
    deferred = false;
    const keep = focusKey ?? active?.dataset?.k ?? (active?.id?.startsWith('key-') ? active.id : null);
    hideTip();
    const scroll = $('pane-' + tab).closest('.body').scrollTop;
    head();
    const pane = $(`pane-${tab}`);
    const same = render.tab === tab; render.tab = tab;
    const before = new Set([...pane.querySelectorAll('[data-anim]')].filter(shown).map((n) => n.dataset.anim));
    // A page with a list fits it to the room left and pages it; any other page scrolls.
    const draw = () => { pane.replaceChildren(...PANES[tab]().flat().filter(Boolean));
    pane.classList.toggle('paged', !!pane.querySelector('.pagebox')); keepGone(); };
    draw();
    // Lists show as many rows as fit: drawn once to measure, again if a different number fits.
    if (fit()) draw();
    pane.closest('.body').scrollTop = scroll;
    if (same && !animate) for (const n of pane.querySelectorAll('[data-anim]')) if (shown(n) && !before.has(n.dataset.anim)) grow(n, true);
    // Rows fill in one after another (a page's worth; the rest come with the last), only when it opens or
    // the tab changes, never on the updates that arrive while it's open.
    pane.classList.toggle('enter', animate);
    if (animate) {
      let i = 0;
      for (const n of pane.children) { n.style.setProperty('--i', Math.min(i++, 10)); for (const li of n.querySelectorAll('.list > li')) li.style.setProperty('--i', Math.min(i++, 10)); }
      clearTimeout(render.t); render.t = setTimeout(() => pane.classList.remove('enter'), 600);
    }
    if (keep) (document.querySelector(`.pane [data-k="${CSS.escape(keep)}"]`) ?? document.getElementById(keep))?.focus();
  }
  document.addEventListener('focusout', (e) => { if (deferred && e.target.tagName === 'INPUT') setTimeout(() => deferred && render(), 0); });
  // The window changes size with the screen it opens on: as many rows as fit there.
  let resizeTimer = 0;
  addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => state && render(), 120); });

  // copy: the app has the full error behind this line; Copy details puts it on the clipboard (and the note stays
  // up longer, to leave time to press it).
  const copyProblem = () => send({ type: 'copy_problem', from: 'panel' });
  let noteTimer = 0;
  function note(text, bad = false, copy = false) {
    const n = $('note');
    n.replaceChildren(el('span', { textContent: text, title: text }), ...(copy ? [link('Copiar detalles', copyProblem, { k: 'note-copy' })] : []));
    n.removeAttribute('title'); n.className = `note${bad ? ' bad' : ''}`; n.hidden = false;
    clearTimeout(noteTimer); noteTimer = setTimeout(() => { n.hidden = true; }, copy ? 20000 : bad ? 9000 : 5000);
  }

  // ---------------------------------------------------------------- sidebar and keys
  const TABS = Object.keys(PANES);
  const navi = (t) => $(`nav-${t}`);
  function show(name, focus = false) {
    // Pages that became Abilities tabs (and Memory's old Skills tab) open that tab.
    if (ABILITY_TABS.some(([id]) => id === name)) { ui.tabs.abilities = name; name = 'abilities'; }
    if (!PANES[name]) name = name === 'settings' ? 'model' : 'home';
    const changed = name !== tab;
    if (!changed && !focus) return;
    tab = name;
    disarm(); ui.key = null; ui.rec = null;
    for (const t of TABS) {
      if (t === name) navi(t).setAttribute('aria-current', 'page'); else navi(t).removeAttribute('aria-current');
      $(`pane-${t}`).hidden = t !== name;
    }
    $('pane-' + name).closest('.body').scrollTop = 0;
    render(null, changed);
    const t = navi(name);
    if (changed) { t.classList.remove('ping'); void t.offsetWidth; t.classList.add('ping'); }
    if (focus) t.focus();
  }
  document.querySelector('.side').addEventListener('animationend', (e) => e.target.classList.remove('ping'));
  for (const t of TABS) navi(t).addEventListener('click', () => show(t));
  // Up and down walk the sidebar (Home and End jump to its ends); Tab goes on into the page.
  document.querySelector('.side').addEventListener('keydown', (e) => {
    const i = TABS.indexOf(e.target.dataset?.page);
    if (i < 0) return;
    const n = TABS.length;
    const j = e.key === 'ArrowDown' ? (i + 1) % n : e.key === 'ArrowUp' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (j >= 0) { e.preventDefault(); show(TABS[j], true); }
  });
  // Changing a shortcut on the Shortcuts page: the next key with Control, Option (Alt) or Command (Win) is the new one.
  const KEY_CODE = /^(Key[A-Z]|Digit\d|F\d{1,2}|Space|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash)$/;
  document.addEventListener('keydown', (e) => {
    const which = ui.rec;
    if (!which) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.key === 'Escape') { ui.rec = null; render(`rec-${which}`); return; }
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key) || !KEY_CODE.test(e.code)) return;
    const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Command'].filter(Boolean);
    if (!mods.some((x) => x !== 'Shift')) { note(state.os === 'mac' ? 'Mantén pulsado también Control, Option o Command.' : 'Mantén pulsado también Ctrl o Alt.', true); return; }
    ui.rec = null;
    act(`shortcut:${which}:${[...mods, e.code].join('+')}`);
    render(`rec-${which}`);
  }, true);
  // Radio groups: arrows move the choice, like the setup guide's.
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.defaultPrevented && tipFor) { e.preventDefault(); hideTip(); return; }
    if (e.key === 'Escape' && !e.defaultPrevented) { const was = ui.arm; if (ui.key) closeKey(); else if (disarm()) render(was ?? undefined); else hide(); return; }
    const tl = e.target.closest?.('[role="tablist"]');
    if (tl && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      const all = [...tl.querySelectorAll('[role="tab"]')], i = all.indexOf(e.target);
      all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length]?.click();
      return;
    }
    const g = e.target.closest?.('[role="radiogroup"]');
    if (!g || !['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const all = [...g.querySelectorAll('[role="radio"]')], i = all.indexOf(e.target);
    const next = all[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length];
    next?.click();
    // Focus follows the choice (the group may be redrawn when the new state arrives).
    const k = next?.dataset.k;
    if (k) { next.focus(); setTimeout(() => document.querySelector(`[data-k="${CSS.escape(k)}"]`)?.focus(), 200); }
  });
  // The recent list's "2m ago" stays true while it's open.
  setInterval(() => { if (tab === 'home' && !document.hidden) render(); }, 30000);

  // Switching on and off. main.rs calls these as it shows the window and before it hides it. One listener, and it
  // only acts on the animation that's playing now: a close cut short (the window hides on the last frame, which
  // pauses it) must never finish later and blank the panel it just reopened.
  const body = $('frame');
  body.addEventListener('animationend', (e) => {
    if (e.target !== body) return;
    if (e.animationName === 'crt-on' && body.classList.contains('opening')) body.classList.remove('opening');
    else if (e.animationName === 'crt-off' && body.classList.contains('shutting')) { body.classList.remove('shutting'); body.classList.add('shut'); }
  });
  window.__panelOpen = (fromBottom = false) => {
    body.classList.remove('shut', 'shutting', 'opening');
    // Jarvis switches on with the panel, and waves if it's been a while.
    if (avatar) { avatar.kit.vanish(null, true); setTimeout(() => { avatar.appear(); if (Date.now() - seen.opened > 10 * 60e3) setTimeout(() => avatar.act('wave'), 500); seen.opened = Date.now(); }, REDUCED.matches ? 0 : 120); }
    body.classList.toggle('from-bottom', !!fromBottom);
    if (REDUCED.matches) return render(null, false);
    void body.offsetWidth;
    body.classList.add('opening');
    render(null, true);
  };
  window.__panelShut = () => {
    disarm(); ui.key = null; unarmQuit();
    body.classList.remove('opening');
    if (REDUCED.matches) { body.classList.add('shut'); return; }
    body.classList.add('shutting');
  };
  // A click anywhere else puts an armed Confirm back.
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest?.('#head-quit')) unarmQuit();
    if (ui.arm && !e.target.closest?.('.arm[aria-pressed="true"], .ibtn[aria-pressed="true"]')) {
      const text = document.querySelector('.pane .arm[aria-pressed="true"]');
      disarm(); calmIcons(); if (text) render(); // a tick or X goes back in place, so it can ease back
    }
  }, true);

  window.__panel = (m) => {
    if (m.kind === 'state') {
      const first = !state; state = m.state;
      if (ui.arm && !document.querySelector(`[data-k="${CSS.escape(ui.arm)}"]`)) ui.arm = null;
      render(null, first);
      if (m.state.tab) show(m.state.tab, true); // opened for a reason (asked with nothing signed in: the Model page)
    }
    else if (m.kind === 'note') note(m.text, m.bad, m.copy);
    else if (m.kind === 'brain') onBrain(m);
    else if (m.kind === 'copied' && m.which === 'problem') note(m.ok ? 'Se copiaron los detalles del error. Pégalos en tu informe.' : 'No se pudieron copiar los detalles del error. Prueba a guardar el diagnóstico.', !m.ok);
    else if (m.kind === 'copied') {
      if (!m.ok && state?.bind?.[m.which]) { ui.bindShown.add(m.which); render(`bind-${m.which}`); }
      note(m.ok ? 'Copiado. Pégalo en un nuevo atajo personalizado.' : 'No se pudo copiar. Selecciona el comando y cópialo.', !m.ok);
    }
  };
  send({ type: 'panel_open' });
  // The first show: the window was made hidden, so the switch-on is played here (main.rs's call may land
  // before this script has run).
  window.__panelOpen();

  // ---------------------------------------------------------------- browser preview
  function preview() {
    document.title = 'Panel de Jarvis (vista previa con datos de ejemplo)';
    const at = Date.now(), q = new URLSearchParams(location.search);
    const CLAUDE_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
    const s = {
      version: '0.9.0', os: /Win/.test(navigator.platform) ? 'win' : 'mac',
      status: { state: 'ready', text: 'Listo' }, busy: false, canNew: true,
      model: { provider: 'anthropic', id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', providerLabel: 'Anthropic' },
      providers: [
        { id: 'anthropic', label: 'Anthropic', on: true, method: 'oauth', key: true, signedIn: true, models: [{ id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', levels: CLAUDE_LEVELS }, { id: 'claude-sonnet-5', name: 'Claude Sonnet 5', levels: CLAUDE_LEVELS }] },
        { id: 'openai', label: 'OpenAI', on: false, method: 'oauth', key: true, models: [] },
        { id: 'gemini', label: 'Gemini', on: true, method: 'key', key: true, keySaved: true, models: [{ id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', levels: ['high'] }] },
        { id: 'moonshot', label: 'Kimi (Moonshot)', on: false, method: 'key', models: [], kinds: [
          { id: 'kimi-code', label: 'Kimi Code', billing: 'Usa tu plan de Kimi Code. Crea la clave en Kimi Code Console.' },
          { id: 'moonshot', label: 'Moonshot', billing: 'Pago por token desde platform.moonshot.ai.' }] },
        { id: 'local', label: 'Modelos locales', on: q.has('local'), method: 'local', models: q.has('local') ? [{ id: 'local/ollama/qwen3-vl:8b', name: 'qwen3-vl:8b (Ollama)', levels: [] }] : [] },
        ...['xAI', 'GLM (Z.ai)', 'MiniMax', 'Xiaomi', 'DeepSeek', 'Sakana', 'OpenRouter', 'Hugging Face'].map((label) => ({ id: label.toLowerCase().replace(/\W/g, ''), label, on: false, method: 'key', models: [] })),
      ],
      // ?local: Ollama connected, LM Studio not running, and an added server whose models can't see images.
      localServers: [
        { id: 'ollama', label: 'Ollama', custom: false, baseUrl: null, on: q.has('local'), note: '' },
        { id: 'lmstudio', label: 'LM Studio', custom: false, baseUrl: null, on: q.has('local'), note: q.has('local') ? "LM Studio no está en ejecución." : '' },
        ...(q.has('local') ? [{ id: 'gpu-box', label: 'GPU box', custom: true, baseUrl: 'http://192.168.1.40:8000/v1', on: true, note: 'Ninguno está marcado como capaz de ver imágenes. Vuelve a añadirlo para cambiarlo.' }] : []),
      ],
      loggingIn: null,
      recent: [
        { at: at - 20e3, kind: 'did', text: 'Guardado en la memoria' },
        { at: at - 25e3, kind: 'did', text: 'Busqué en la web' },
        { at: at - 30e3, kind: 'ask', text: "¿qué nombre sería bueno para la nueva versión?" },
        { at: at - 9 * 60e3, kind: 'bad', text: "No pude terminar: leer budget.xlsx" },
        { at: at - 9.2 * 60e3, kind: 'did', text: 'Miré tu pantalla' },
        { at: at - 9.4 * 60e3, kind: 'ask', text: 'qué significa este error' },
      ],
      usage: { requests: 14, tokens: 31240 },
      facts: [{ id: 'f1', text: 'Prefiere respuestas breves por la mañana' }, { id: 'f2', text: 'Trabaja en el lanzamiento de Jarvis 1.0, previsto para fin de mes' }, { id: 'f3', text: 'Tiene un gato llamado Miso' }],
      commitments: [{ id: 'c1', text: 'Enviar el correo del lanzamiento', when: 'Fri 7 Nov, 10:00', overdue: false }, { id: 'c2', text: 'Pedir cita con el dentista', when: 'Mon 3 Nov, 09:00', overdue: true }],
      jobs: [{ id: 'j1a2b3c', title: 'Noticias tecnológicas', paused: false, next: 'Thu 6 Nov, 08:00', repeat: 'días laborables', last: 'Último: resumí 6 noticias sobre chips de IA y una actualización de Mac', bad: false },
        { id: 'j4d5e6f', title: 'Ordenar Descargas', paused: true, next: 'En pausa', repeat: 'Fri', last: "No se ejecutó: la edición de archivos y los comandos están desactivados", bad: true }],
      skills: [{ slug: 'export-figma-frames', name: 'Exportar marcos de Figma', description: 'Cuando quieren exportar marcos de Figma como PNG a 2x.' },
        { slug: 'weekly-invoice', name: 'Factura semanal', description: 'Al hacer la factura del viernes en Numbers a partir de la hoja de horas.' }], learnSkills: true,
      connections: [{ name: 'linear', remote: true, where: 'https://mcp.linear.app/mcp', enabled: true, state: 'connected', toolCount: 23, error: null },
        { name: 'notion', remote: true, where: 'https://mcp.notion.com/mcp', enabled: true, state: 'needs-login', toolCount: 0, error: 'Requiere iniciar sesión.' },
        { name: 'everything', remote: false, where: 'npx -y @modelcontextprotocol/server-everything', enabled: true, state: 'error', toolCount: 0, error: 'spawn npx ENOENT' },
        { name: 'files', remote: false, where: 'npx -y @modelcontextprotocol/server-filesystem ~/Desktop', enabled: false, state: 'off', toolCount: 0, error: null }],
      name: 'Lucy', look: 'jarvis', looks: [['jarvis', 'Lucy'], ['glayos', 'GlayOS'], ['ultren', 'Ultren'], ['sarah', 'Sarah'], ['adrian', 'Adrian'], ['rita', 'Rita X']],
      size: 'default', sizes: [['default', 'Default'], ['small', 'Small'], ['cursor', 'Cursor']],
      replies: 'voice', fishKey: true, fishModel: 'drama-3', fishFree: false, fishVoice: '',
      // ?tts=gemini: Gemini as the voice, its key saved.
      tts: new URLSearchParams(location.search).get('tts') === 'gemini' ? 'gemini' : 'fish', geminiKey: new URLSearchParams(location.search).get('tts') === 'gemini', geminiVoice: 'Kore',
      geminiVoices: [['Zephyr', 'Bright'], ['Puck', 'Upbeat'], ['Charon', 'Informative'], ['Kore', 'Firm']].map(([id, style]) => ({ id, style })),
      // &shared: speaking with the AI's Gemini key, none saved for the voice.
      geminiShared: new URLSearchParams(location.search).has('shared'), geminiModel: 'gemini-3.8-flash-lite-tts',
      geminiModels: [{ id: 'gemini-3.8-flash-lite-tts', name: 'Flash Lite', per10s: 0.0015 }, { id: 'gemini-3.8-flash-tts', name: 'Flash', per10s: 0.00225 }],
      fishModels: [{ id: 'drama-3', name: 'Drama 3', perM: 50, promo: { perM: 10, until: '2026-12-01T08:00:00Z' } }, { id: 's2.1-pro', name: 'S2.1 Pro', perM: 15 }],
      // Hybrid models: a job on a model picked here (the sidecar sends these; active is the one a heavy job is on right now).
      hybrid: { on: true, jobs: [
        { kind: 'code', label: 'Coding and commands', value: '' },
        { kind: 'computer', label: 'Computer use', value: 'anthropic:claude-sonnet-5' },
        { kind: 'web', label: 'Web research', value: '' },
        { kind: 'draw', label: 'Drawing', value: '' },
        { kind: 'agents', label: 'Background agents', value: '' } ], active: '' },
      // Subagents: Scout has its own model, Builder follows hybrid's coding model (none set here, so it is off the crew).
      subagents: { on: true, delegate: 'auto', crew: [
        { id: 'scout', label: 'Scout', hint: 'Web research.', value: 'gemini:gemini-3.8-flash', via: 'own', uses: 'gemini:gemini-3.8-flash' },
        { id: 'builder', label: 'Builder', hint: 'Code, pages and scripts.', value: '', via: 'hybrid', uses: 'anthropic:claude-sonnet-5' },
        { id: 'writer', label: 'Writer', hint: 'Documents, slides and copy.', value: '', via: '', uses: '' } ] },
      // If a limit is reached: backups 1 and 2 (the Gemini model is free while Claude is at its limit, so it's in use).
      fallbacks: { on: true, slots: ['gemini:gemini-3.8-flash', ''], limited: [{ label: 'Claude', until: at + 40 * 60e3 }], using: 'gemini:gemini-3.8-flash' },
      // Effort per slot: '' is automatic (low); computer use is set to High, and backup 1 (Gemini, which only thinks at High) too.
      efforts: { default: '', computer: 'high', code: '', agents: '', draw: '', web: '', backup1: 'high', backup2: '' },
      voice: { on: true, keys: '⌃⌥', ready: true, mac: true, lang: 'auto', langOnline: null, studioSpeak: 'short', mute: true, autoListen: q.has('listen'), listenEvery: false, listenSecs: 8, listenChoices: [3, 5, 8, 10, 15], mics: [{ id: 'BuiltIn', name: 'MacBook Pro Microphone' }, { id: 'airpods', name: 'AirPods Pro' }], mic: '', micAuto: 'MacBook Pro Microphone', wake: !q.has('nowake'), wakeWord: false, wakeName: 'Jarvis', download: null }, askKeys: '⌥⌘', brief: { on: true, todoist: false, canTodoist: true }, focus: { until: null, task: '', list: ['YouTube', 'Reddit', 'X', 'Steam', 'Netflix'], custom: false }, sync: { dir: '', at: null, error: null, paused: false }, secondBrain: { saved: null, using: null, missing: false, found: [], home: '/Users/you' }, shortcuts: { talk: { value: 'control+option', pairs: [['control+option', 'Control+Option'], ['option+command', 'Option+Command'], ['control+command', 'Control+Command'], ['control+shift', 'Control+Shift'], ['option+shift', 'Option+Shift']] }, keys: [{ id: 'summon', words: 'Control+Option+S' }, { id: 'snap', words: 'Control+Option+A' }, { id: 'list', words: 'Control+Option+L' }] }, writeKeys: { value: 'option+command', pairs: [['option+command', 'Option+Command'], ['control+command', 'Control+Command'], ['control+shift', 'Control+Shift'], ['option+shift', 'Option+Shift']] },
      sound: true, notch: q.has('notch') || q.has('capsule') ? 'drop' : null, notchReal: q.has('notch'), actions: false, skipAllow: false, login: { on: true },
      update: { available: new URLSearchParams(location.search).has('update') && new URLSearchParams(location.search).get('update') !== 'failed' ? '0.9.1' : null, installing: false, checking: false, result: null },
      intro: false,
    };
    if (q.has('busy')) Object.assign(s, { busy: true, status: { state: 'busy', text: 'Leyendo notes.md' } });
    if (q.has('empty')) Object.assign(s, { recent: [], facts: [], commitments: [], jobs: [], skills: [], connections: [], usage: null });
    if (q.has('many')) {
      const things = ['Prefiere respuestas breves', 'Bebe café con leche de avena', 'Trabaja hasta tarde los jueves', 'Tiene un gato llamado Miso', 'Entrena para una carrera de 10k en marzo', 'Aprende japonés', 'Usa Figma para diseño', 'Publica los viernes', 'Tiene alergia a los cacahuetes', 'Su hermana se llama Ana'];
      s.facts = Array.from({ length: 100 }, (_, i) => ({ id: `f${i}`, text: `${things[i % things.length]}${i >= things.length ? ` (${Math.floor(i / things.length) + 1})` : ''}` }));
      s.commitments = Array.from({ length: 14 }, (_, i) => ({ id: `c${i}`, text: `Dar seguimiento al elemento ${i + 1}`, when: 'Fri 7 Nov, 10:00', overdue: i < 2 }));
      s.recent = Array.from({ length: 30 }, (_, i) => ({ ...s.recent[i % s.recent.length], at: at - i * 70e3 }));
    }
    // ?problem: an error was shown earlier (General's Help gets Copy last error). ?note=bad: a failed save, with Copy details.
    // ?update=failed: the last check for updates failed (the button's tooltip says why).
    if (q.has('problem') || q.get('note') === 'bad') s.problem = { code: 'E30', at };
    if (q.get('note') === 'bad') setTimeout(() => window.__panel({ kind: 'note', text: "No se guardó esa clave (E30). Inténtalo de nuevo.", bad: true, copy: true }), 400);
    if (q.get('update') === 'failed') s.update.result = { ok: false, error: "No se pudieron buscar actualizaciones. Comprueba tu conexión a internet." };
    if (q.has('checking')) s.update.checking = true;
    // ?studio: VoiceStudio is the voice provider (?studio=off: it isn't running; ?studio=engine: its engine isn't ready; ?studio=empty: no saved voices).
    const STUDIO = {
      on: { ok: true, engine: 'OmniVoice', voices: [{ id: 'a642d572', name: 'Ben' }, { id: 'fa08aff1', name: 'British · Female · Young Adult · High' }], voice: 'fa08aff1' },
      empty: { ok: true, engine: 'KittenTTS', voices: [], voice: null },
      off: { ok: false, reason: 'offline', message: 'Abre VoiceStudio primero.' },
      engine: { ok: false, reason: 'engine', message: "El motor de voz de VoiceStudio no está listo (CosyVoice): no está instalado. Elige o instala un motor en VoiceStudio y pulsa Comprobar de nuevo." },
    };
    if (q.has('studio')) Object.assign(s, { tts: 'voicestudio', studio: STUDIO[q.get('studio')] ?? STUDIO.on });
    if (q.has('uptodate')) s.update.result = { ok: true, at: Date.now() + 60e3 };
    // ?v=0.1.36&from=0.1.35: What's new as it looks just after updating from one version to the other.
    if (q.get('v')) s.version = q.get('v');
    if (q.get('from')) s.whatsNewFrom = q.get('from');
    if (q.get('tab')) setTimeout(() => { if (q.get('mtab')) ui.mtab = q.get('mtab'); if (q.get('atab')) ui.tabs.abilities = q.get('atab'); show(q.get('tab')); }, 0);
    setTimeout(() => window.__panel({ kind: 'state', state: s }), 0);
    return async (cmd, args) => {
      if (cmd === 'pick_folder') return '/Users/you/Documents/Notes';
      if (cmd !== 'sidecar_send') return null;
      console.log('[preview] would send', JSON.stringify(args.msg));
      // A look change comes back as new state, as from the sidecar, so Jarvis's reaction can be seen.
      if (args.msg?.type === 'copy_problem') setTimeout(() => window.__panel({ kind: 'copied', which: 'problem', ok: q.get('copy') !== 'fail' }), 150);
      const id = args.msg?.id ?? '';
      if (id.startsWith('size:')) { s.size = id.slice(5); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('tts:')) { s.tts = id.slice(4); s.studio = s.tts === 'voicestudio' ? STUDIO[q.get('studio')] ?? STUDIO.on : null; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('fishvoice:')) { s.fishVoice = /^[0-9a-f]{32}$/i.test(id.slice(10).trim()) ? id.slice(10).trim().toLowerCase() : ''; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('studiovoice:') && s.studio) { s.studio.voice = id.slice(12) === 'default' ? null : id.slice(12); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'secondbrainclear') { s.secondBrain = { saved: null, using: null, missing: false, found: [] }; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      // The Second brain page's checks and saves, answered with sample results (everything there, or to be made).
      const sbm = args.msg;
      if (sbm?.type === 'secondbrain' && sbm.op === 'check') {
        const status = Object.fromEntries(Object.entries(sbm.form).map(([k, v]) => [k, v ? { path: v, status: sbm.mode === 'create' ? 'will create' : 'found' } : { path: '', status: 'unset' }]));
        const r = sbm.form.root, found = r && sbm.mode !== 'create' ? { raw: `${r}/_raw`, context: `${r}/_context`, research: '', projects: `${r}/projects`, agents: `${r}/.agents` } : {};
        setTimeout(() => window.__panel({ kind: 'brain', op: 'check', seq: sbm.seq, status, found }), 80);
      }
      if (sbm?.type === 'secondbrain' && (sbm.op === 'save' || sbm.op === 'create')) {
        s.secondBrain = { saved: { ...sbm.form }, using: { ...sbm.form }, missing: false, found: ['evidencia original', 'contexto (wiki)', 'proyectos', 'habilidades'] };
        setTimeout(() => window.__panel({ kind: 'state', state: s }), 120);
      }
      if (id === 'lite') { s.lite = !s.lite; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'hybrid') { s.hybrid.on = !s.hybrid.on; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id === 'backups') { s.fallbacks.on = !s.fallbacks.on; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (id.startsWith('effort_')) { const at = id.indexOf(':'); s.efforts[id.slice(7, at)] = id.slice(at + 1); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (s.voice && ['autolisten', 'listenevery'].includes(id)) { const k = id === 'autolisten' ? 'autoListen' : 'listenEvery'; s.voice[k] = !s.voice[k]; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (s.voice && id.startsWith('speechlang:')) { s.voice.lang = id.slice(11); s.voice.langOnline = ['ar-SA', 'he-IL'].includes(s.voice.lang) ? true : null; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      if (s.voice && id.startsWith('listensecs:')) { s.voice.listenSecs = Number(id.slice(11)); setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      // Removing a row (a skill, connection, job, fact or commitment) comes back as new state, as from the sidecar.
      const gone = [[/^skill:forget:(.+)$/, 'skills', (x, v) => x.slug === v], [/^mcp:remove:(.+)$/, 'connections', (x, v) => x.name === v], [/^job:remove:(.+)$/, 'jobs', (x, v) => x.id === v],
        [/^forget:(.+)$/, 'facts', (x, v) => x.id === v], [/^(?:done|drop):(.+)$/, 'commitments', (x, v) => x.id === v]].find(([re]) => re.test(id));
      if (gone) { const v = id.match(gone[0])[1]; s[gone[1]] = s[gone[1]].filter((x) => !gone[2](x, v)); setTimeout(() => window.__panel({ kind: 'state', state: s }), Number(q.get('lag') ?? 120)); }
      if (id.startsWith('look:')) { s.look = id.slice(5); s.name = s.looks.find(([v]) => v === s.look)?.[1] ?? s.name; setTimeout(() => window.__panel({ kind: 'state', state: s }), 120); }
      return null;
    };
  }
})();
