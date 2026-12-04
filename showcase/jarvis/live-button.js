// La píldora de la llamada (S3): verde sin llamada (pulsarla la abre) y roja con la llamada abierta (pulsarla la
// cuelga). El color sale del estado que manda el sidecar por host.js (`{kind:'live', state}`), nunca de la pulsación:
// si la sesión se muere sola (red, error del proveedor, plazo) el aviso llega y la píldora vuelve a verde sin que
// nadie la toque, porque cobra por minuto (S4). Vale igual para Gemini y para Fish: es la misma llamada.
// Donde Live no es el modo de voz no hay píldora: el sidecar dice si lo es (`{kind:'live', available}`) y Clásico
// nunca enseña una llamada que no puede abrir.
// La píldora es un elemento de la página, no algo que dibuje el lienzo, así que el host le pregunta su rectángulo
// (`hit`, `rect`) como hace con la tarjeta de investigación: sin eso, el clic se iría a la app de debajo.
// La mirada y el estado, sin DOM, para poder probarlos en Node (sidecar/test/livebutton.test.mjs).
// API: Jarvis.liveButton = { look(state), isOpen(state), show(on), setState(state), hit(x, y), rect(),
//                            state, visible, label, color, onTap }
(() => {
  const R = window.Jarvis;
  const CLOSED = 'closed';
  const GREEN = '#3ddc84', RED = '#ff5a52'; // verde sin llamada, rojo con ella
  // Cualquier estado que no sea «cerrada» es una llamada en marcha: connecting, listening, thinking.
  const isOpen = (state) => String(state ?? CLOSED) !== CLOSED;
  const look = (state) => (isOpen(state)
    ? { color: RED, label: 'Colgar', hint: 'Llamada abierta: pulsa para colgar' }
    : { color: GREEN, label: 'Llamar', hint: 'Llamada cerrada: pulsa para abrir' });
  const css = `
.lvb { position: fixed; z-index: 6; display: none; align-items: center; gap: 8px; box-sizing: border-box;
  padding: 7px 11px; background: rgba(5, 18, 20, .93); border: 1px solid currentColor; cursor: pointer;
  letter-spacing: .06em; text-transform: uppercase; -webkit-user-select: none; user-select: none;
  font: 600 10px/1 "Martian Mono", ui-monospace, Menlo, monospace; }
.lvb.on { display: flex; }
/* Cerrada y sin el cursor encima: solo el punto, sin texto ni caja. Abierta: la etiqueta siempre, porque es el aviso
   de que la llamada cuesta. Con el cursor encima, se abre para dejar claro que se puede pulsar. */
.lvb.idle { padding: 6px; background: transparent; border-color: transparent; }
.lvb.idle .lvb-txt { display: none; }
.lvb.idle:hover { padding: 7px 11px; background: rgba(9, 30, 32, .97); border-color: currentColor; }
.lvb.idle:hover .lvb-txt { display: inline; }
.lvb:hover { background: rgba(9, 30, 32, .97); }
.lvb:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.lvb-dot { width: 7px; height: 7px; background: currentColor; box-shadow: 0 0 7px currentColor; flex: none; }
`;

  let el = null, txt = null, state = CLOSED, shown = false;

  const build = () => {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    el = document.createElement('div');
    el.className = 'lvb';
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    const dot = document.createElement('span');
    dot.className = 'lvb-dot';
    txt = document.createElement('span');
    txt.className = 'lvb-txt';
    el.append(dot, txt);
    // Una pulsación pregunta al sidecar: abre la llamada o cuelga la abierta, y nunca una segunda (S5).
    const tap = () => { if (shown) R.liveButton.onTap?.(); };
    el.addEventListener('click', tap);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(); } });
    document.body.appendChild(el);
  };
  // Pegada a la esquina, dentro del área segura del sistema (la barra de menús, el Dock, las barras de Linux).
  const place = () => {
    const S = R.safe ?? {};
    el.style.right = `${Math.round((S.right ?? 0) + 16)}px`;
    el.style.bottom = `${Math.round((S.bottom ?? 0) + 16)}px`;
  };
  const paint = () => {
    if (!el) return;
    place(); // también aquí: el área segura cambia (la barra de menús, el Dock) sin cambiar de estado
    const l = look(state);
    // `currentColor` pinta el borde y el punto, así que un solo color manda en toda la píldora.
    el.style.color = l.color;
    el.setAttribute('aria-label', l.hint);
    el.setAttribute('title', l.hint);
    txt.textContent = l.label;
    // Opción C: cerrada, solo el LED; abierta, la etiqueta (es el aviso de que la llamada cuesta).
    el.classList.toggle('idle', !isOpen(state));
    if (shown) el.classList.add('on');
    else el.classList.remove('on');
  };

  R.liveButton = {
    isOpen, look, GREEN, RED, onTap: null,
    get state() { return state; },
    get visible() { return shown; },
    get label() { return look(state).label; },
    get color() { return look(state).color; },
    /** El sidecar dice si Live es el modo de voz: sin eso no hay píldora, y en Clásico no aparece nunca. */
    show(on) {
      shown = !!on;
      if (shown && !el) build();
      paint();
    },
    /** El estado de la llamada, tal cual lo cuenta el sidecar. Nunca se pone desde una pulsación. */
    setState(next) {
      state = String(next ?? CLOSED);
      paint();
    },
    /** El cursor está encima (el host deja de ser transparente a los clics: si no, la pulsación no llega). */
    hit(x, y) {
      if (!shown || !el) return false;
      const r = el.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    },
    /** Como la tarjeta: [x, y, ancho, alto] para las zonas de clic de Linux, o null cuando no está. */
    rect() {
      if (!shown || !el) return null;
      const r = el.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height];
    },
  };
  // Al cambiar el tamaño de la pantalla, o el área segura, la esquina se recalcula.
  addEventListener('resize', () => { if (shown) place(); });
})();
