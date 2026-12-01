# Checklist de integración

Qué se toma de cada repositorio, en qué orden y con qué riesgo. El mapa completo de los 144 forks está en
[`upstream-forks-research.md`](./upstream-forks-research.md); esto es solo la lista de trabajo.

Los números vienen de la API de GitHub (`stats.total` por commit) y del tamaño real de cada archivo, no de una
estimación. «Riesgo» usa la lista del proyecto: 1 datos, 2 seguridad, 3 contratos compartidos, 4 concurrencia,
5 entrega/entorno, 6 sin prueba que detecte la regresión.

## Reglas de la partida

1. **Una rama por bloque.** Nada se mezcla con la traducción ya cerrada en `feat/spanish-localization`.
2. **Adaptar, no aplicar.** Todas estas piezas usan `showcase/roamies/`; el proyecto usa `showcase/jarvis/`. El
   parche falla en la ruta, no en la lógica. Se reescribe la ruta y se relee el contenido.
3. **Prueba primero.** Cada punto entra con su prueba; si el fork no la trae, se escribe antes de tocar el código.
4. **Un commit revisable por punto.** Si un punto pasa de ~400 líneas, se parte.
5. **Nada se fusiona a `main` sin que CI esté verde.**

---

## Bloque 0 — Sin adaptar: ya funcionan

| # | Qué | De dónde | Estado |
|---|---|---|---|
| 0.1 | `ee31166` y `ca0bc1e` (subidas de `tauri` y `tauri-build`) | KenKaiii | Tocar solo `Cargo.toml`/`Cargo.lock`. Sin conflicto con nada. |

---

## Bloque 1 — Barato, seguro y directamente útil

Ordenados por relación valor/coste. Todos son de `riccelso/Roamies`, tu upstream real.

### 1.1 · Instrucciones propias del usuario — `1fbf0c04`

- **Qué**: un archivo en `~/Jarvis/` cuyas instrucciones se suman al prompt de sistema. Pieza nueva:
  `appendix.mjs` (1.884 B).
- **Coste**: 180 líneas, 7 archivos. **Riesgo: item 3** — cambia el prompt que ya se envía, así que hay que
  comprobar que sin el archivo todo sigue exactamente igual.
- **Por qué primero**: es la pieza que te dejaría enseñarle a Lucy tu forma de trabajar sin tocar código.

### 1.2 · Presupuesto de contexto por modelo — `61b19768`

- **Qué**: la ventana de contexto de la petición pasa a ser la del modelo elegido, no un número fijo.
- **Coste**: 68 líneas, 7 archivos. **Riesgo: item 3** — afecta a todas las conversaciones.
- **Prueba**: que con un modelo de ventana pequeña no se corte texto, y con uno grande no se mande de más.

### 1.3 · Los últimos cinco mensajes nunca se pliegan — `662a5248`

- **Qué**: protección contra el resumen que se come el hilo inmediato.
- **Coste**: 89 líneas, 4 archivos. **Riesgo: none** — es una restricción que solo puede recortar el daño.
- **Ojo**: depende de que exista el plegado de contexto. Ver 1.4.

### 1.4 · `compactAtPct` — el umbral de compresión configurable — `e58b3d5c` + `3be04dad` + `19a50541`

- **Qué**: ajuste que dice a qué porcentaje del contexto se comprime, con control en el panel (20/30/40 %).
- **Coste**: 117 + 8 + 12 = 137 líneas, 10 archivos. **Riesgo: item 3** — cambia cómo se arma cada petición.
- **Nota**: ahora mismo el proyecto **no tiene** ningún plegado. Si no quieres introducir este concepto todavía,
  se salta el bloque 1.3 y 1.4 juntos y se queda para cuando decidas si quieres compactación.

### 1.5 · `--new` desde la terminal — `f2202691`

- **Qué**: empieza una conversación nueva sin abrir la ventana.
- **Coste**: 121 líneas, 5 archivos. **Riesgo: none** — comando nuevo, no cambia nada existente.

### 1.6 · `--compress` desde la terminal — `afe1ab44`

- **Qué**: pliega los turnos viejos a mano.
- **Coste**: 201 líneas, 5 archivos. **Riesgo: item 3** — reescribe el historial guardado; con un backup y una
  prueba sobre un archivo de conversación real antes de tocar la versión de producción.

### 1.7 · `--ask "<texto>"` — `9017549a`

- **Qué**: manda una frase desde la terminal y recibe la respuesta.
- **Coste**: 64 líneas, 4 archivos. **Riesgo: none**.

### 1.8 · Sin tope de skills guardadas — `e9cbb19f`

- **Qué**: quita el límite de 60 skills.
- **Coste**: 41 líneas, 3 archivos. **Riesgo: none**.

### 1.9 · `search_skills` — `4a3c51b7` + `a1ecacc8`

- **Qué**: buscar una skill por asunto; pieza nueva `skillsearch.mjs` (6.077 B), más una caja de búsqueda en el
  panel. Tiene lógica de coincidencia, así que **el valor está en sus pruebas**.
- **Coste**: 249 + 107 = 356 líneas, 16 archivos. **Riesgo: none** — herramienta nueva.
- **Aviso**: si se trae la caja de búsqueda, sus textos entran en español, no en inglés.

---

## Bloque 2 — El overlay en Windows

De `andrewezee/Roamies-Increased-Card-Limit-`. Todo es Rust de Windows, pequeño y verificable.

| # | Commit | Qué | Coste | Riesgo |
|---|---|---|---|---|
| 2.1 | `35743dcc` | El overlay sigue encima tras dormir el monitor | 2 líneas, 1 archivo | none |
| 2.2 | `c48c4b02` | `WM_MOUSEACTIVATE` → un clic no roba el foco ni pausa el vídeo de fondo | 33 líneas, 1 archivo | item 3 |
| 2.3 | `b136feee` | Tarjetas y dibujos abiertos hasta cerrarlos | 6 líneas, 3 archivos | none |
| 2.4 | `98f53cbc` | Rueda del ratón sobre el overlay | 146 líneas, 5 archivos | item 3 |

- **2.1 primero**: dos líneas, arregla un fallo real y no puede romper nada.
- **2.2 y 2.4** tocan el manejo de mensajes de la ventana: se prueban a mano en Windows (clic sobre el overlay
  con un vídeo detrás) además de `cargo test`.
- **2.3** cambia cuántas tarjetas caben; verificar que no se solapan.

---

## Bloque 3 — Redes de seguridad

### 3.1 · Caída a Ollama cuando se agota la cuota — `AngelM1015/Roamies`

Esto es lo que responde a «Gemini me da `speech_error` por límite de la cuenta gratuita».

| Commit | Qué | Coste |
|---|---|---|
| `73cfd819` | Reconocer el límite semanal/de crédito del SDK de Claude Code | 6 líneas, 1 archivo |
| `32d4daa7` | Capturar «modelo no disponible» y caer | 7 líneas, 2 archivos |
| `b4bf4c54` | Caer a Ollama vía `llm_switcher.py` | 43 líneas, 1 archivo |
| `e8f1cbfa` | Quitar la fuga técnica antes del TTS | 14 líneas, 2 archivos |

- **Coste total**: 70 líneas. **Riesgo: item 3** — cambia a qué proveedor se le pregunta, y tú ya usas Ollama
  como proveedor local (`local.mjs`), así que hay que encajarlo con lo existente en vez de duplicarlo.
- **Mejor que su `llm_switcher.py`**: el proyecto ya sabe hablar con Ollama. El valor está en los tres primeros
  commits (detectar el límite) y en `e8f1cbfa` (no leerle al usuario un error técnico crudo).

### 3.2 · Corregir nombres mal oídos — `hellothere1321/Jarvis`

- **Qué**: una lista de nombres propios que mantiene el usuario, aplicada a las transcripciones.
- **Coste**: dentro de un fork de +24 commits; hay que aislar el commit concreto antes de estimar.
- **Riesgo: item 3** — se aplica a **todo** texto dictado.
- **Estado**: es la idea más útil de ese fork para un uso diario en español, pero **requiere su propio
  reconocimiento previo**: localizar el commit, leer su lista de casos y estimar. Va después del bloque 1.

---

## Bloque 4 — Más caros, decidir después

| # | Qué | De dónde | Coste | Por qué espera |
|---|---|---|---|---|
| 4.1 | Selector de modelo Parakeet (estándar / portugués / ultra) | riccelso `38b4802e` | 365 líneas, 9 archivos | Trae sistemas de escritura que no usas; el modelo actual ya lee español |
| 4.2 | Webhook local con token | riccelso `28088528` + `df17fa2b` + `e8797c9b` | 651 líneas, 7 archivos | **Riesgo: item 2** — abre un puerto que puede pedirle cosas al agente. Exige token, origen y pruebas de rechazo |
| 4.3 | Linux completo | `CreepingEmeraldz/Roamies-4-Linux` | +83 commits | Solo si el proyecto va a soportar Linux; es un frente entero, no un parche |

---

## Bloque 5 — Ideas sueltas, sin código

No son parches; son frases que valen por sí solas.

| # | Idea | De dónde | Dónde va |
|---|---|---|---|
| 5.1 | Al prompt de sistema: «responde siempre en el idioma del usuario, aunque acabes de leer documentación en inglés» | q0tik `1acada74` | El prompt de `sidekick.mjs`. Una línea |
| 5.2 | Que el prompt de transcripción avise de palabras inglesas dentro de una frase española | Masmasak `scribe.mjs` | El prompt de voz. Evita «meeting» escrito fonéticamente |
| 5.3 | Detectar y no repetir el error de cuota con mensaje propio en español | AngelM1015 | Ya parcialmente hecho en `05cb930`; revisar qué falta |

---

## Lo que NO se integra

| Qué | Por qué |
|---|---|
| `bardiachatgpt-sudo/Masmasak` — motor Gemini de reconocimiento | Parakeet TDT 0.6B v3 **ya lee español** (`LOCAL_LANGS` incluye `es`). Coste: mandar la voz a Google y gastar la misma cuota gratuita que ya falla. Cero mejora en español |
| `q0tik/Roamies` — i18n EN/RU | Son **dos copias enteras** de `panel.js` (1.372 líneas) y `onboarding.js` (1.454). El proyecto ya tradujo los originales; esto duplicaría 3.000 líneas y obligaría a tocar cada cambio dos veces. Se copian sus dos ideas (5.1), no su arquitectura |
| `Prathu3110/Clanky`, `masaya45450721081-spec`, `VortexEdge69`, `db4ai`, `Hunter-Pittman` | Features de producto o proyectos paralelos, no arreglos. Quedan documentados en el mapa |
| `wearecyberrock/Roamies` — AGPL v3 | Solo cambia la licencia. **Revisar antes de distribuir**, pero no se integra |
| `JusArcadian/Roamies` | 114 archivos de `backups/`: ruido, ningún código nuevo |

---

## Orden de ejecución recomendado

```
0.1  subidas de tauri                     ← 0 riesgo, 2 archivos
1.1  instrucciones propias      ← la de más valor por línea
1.5  --new                      ← CLI barata
1.9  buscar skills
2.1  overlay tras dormir        ← 2 líneas
3.1  detectar cuota agotada     ← lo que más te está doliendo hoy
1.2  presupuesto por modelo
1.6  --compress                 (con backup)
1.8  sin tope de skills
2.2 / 2.4  trampas de ventana en Windows
3.2  corrector de nombres       (requiere reconocimiento previo)
--- línea de decisión: a partir de aquí, valorar ---
1.3 / 1.4  compactación        ← solo si quieres el concepto
4.2  webhook local             ← es seguridad
4.1  selector Parakeet
```

**Estado**: nada de esta lista está empezado. Cada punto entra en su propia rama con su prueba delante.
