# Integración desde upstream y forks

Portar al proyecto piezas concretas de `KenKaiii/Roamies` y de forks elegidos, en el orden y con el
riesgo que fija `docs/upstream-integration-checklist.md`. No es una fusión: cada punto entra solo,
adaptado a `showcase/jarvis/` (los forks usan `showcase/roamies/`) y con su prueba delante.

Branch: feat/upstream-0-deps (bloque 0), luego una rama por bloque.

## Specs

S1. **Nada se aplica con `git apply`.** Todos los parches de origen usan rutas `showcase/roamies/`;
el proyecto usa `showcase/jarvis/`. El parche falla en la ruta, no en la lógica. Cada punto se
reescribe contra el árbol real y se relee antes de adaptarlo.

S2. **Cada punto entra con su prueba, escrita antes.** Si el fork no trae prueba para la pieza, se
escribe primero y se ve fallar (RED), luego se implementa (GREEN). Sin prueba no hay punto.

S3. **Textos visibles al usuario en español**, como el resto del proyecto: los mensajes, etiquetas y
avisos que la pieza nueva muestre al usuario van en español; identificadores, claves de ajustes y
contratos de IPC se quedan como están.

S4. **Ninguna pieza cambia el comportamiento existente cuando no se usa.** Con su archivo o ajuste
ausente, la app se comporta exactamente como antes. Esto se comprueba con una prueba, no por lectura.

S5. **Un commit revisable por punto**, con Conventional Commit en el formato del proyecto
(`<emoji> [type] scope: subject`). Si el punto pasa de ~400 líneas, se parte.

S6. **La app cerrada antes de compilar.** `tauri-build` reescribe `target/debug/jarvis.exe` y falla
con `PermissionDenied` (código 5) si `jarvis.exe` está corriendo. Hay que cerrarla antes de
`cargo check` o `cargo test`.

S7. **Cada punto se verifica con lo que aplique**: `cargo test` para Rust, `node test/<nombre>.test.mjs`
para el sidecar, y a mano lo que ninguna prueba cubre (por ejemplo, mensajes de ventana de Windows).

S11. **Proveedores propios.** Cualquier endpoint compatible con OpenAI, y NVIDIA NIM de serie, se
dan de alta en el panel (página «IA propia»): URL base, clave de API opcional, modelos con o sin
visión. La clave vive en el almacén seguro del sistema, nunca en la configuración ni en los
registros. Un modelo que no ve las capturas las recibe como una nota, no como una imagen. Se
excluyen del parche original `CUSTOM_BUILD` y el cambio de `createUpdaterArtifacts`, que desactivan
las actualizaciones firmadas.

S12. **Memoria Hindsight opcional.** Un interruptor en la página Memoria que, cuando está encendido,
busca los hechos guardados por significado usando un servicio Hindsight local. Apagado por defecto:
sin interruptor o con el servicio ausente, la app se comporta exactamente como antes y no contacta
con nadie. Los hechos solo salen hacia un servicio literal de loopback (127.0.0.1 o [::1]); cualquier
otra dirección se rechaza y la fase queda «invalid». Un texto con pinta de secreto no se envía. Si
se olvida un hecho, se borra también en el servicio: el manifiesto local es la lista de lo que hay
que borrar, y si está ilegible se falla en cerrado (no se borra nada a ciegas).

## Tasks

| ID | Punto del checklist | Qué | Route | Commit |
| --- | --- | --- | --- | --- |
| T1 | 0.1 | Subidas de `tauri` y `tauri-build` | writer | `1d6dfeb` |
| T2 | 1.1 | Instrucciones propias del usuario (`APPEND_SYSTEM.md`) | writer | |
| T3 | 1.5 | `--new` desde la terminal | writer | |
| T4 | 1.9 | `search_skills` y su caja de búsqueda | writer | |
| T5 | 2.1 | Overlay sigue encima tras dormir el monitor | writer | |
| T6 | 3.1 | Detectar la cuota agotada y no leer el error crudo | writer | |
| T7 | 1.2 | Presupuesto de contexto por modelo | writer | |
| T8 | E2 | Proveedores propios OpenAI y NVIDIA NIM | writer | `a6285e4` |
| T10 | 3.1 | Avisos de saldo agotado y límite semanal | writer | `22ec530` |
| T9 | E3 | Memoria Hindsight opcional (apagada por defecto) | writer | `ee25b2a` |

T2 en detalle: la pieza es `appendix.mjs` de `riccelso/Roamies` (1.884 B, autónoma, sin
dependencias del árbol de ese fork salvo `node:fs`). Se lee `~/Jarvis/APPEND_SYSTEM.md` en cada
petición; ausente o vacío, el prompt queda idéntico a hoy. Se inyecta al final del prompt de sistema,
en su propio bloque, con tope de 6.000 caracteres y aviso de corte.

## Log

L1. «Perfecto, ahora crea un checklist con lo que se va a integrar de cada repo en orden de
importancia y riesgo. El documento dejalo dentro del repo. El modelo dejalo donde esta, por ahora no
hay riesgo de desinstalar nada porque no esta instalado.»

L2. «comienza con el checklist»

L3. Evidencia T1: `tauri-build 2.7.6` ya estaba aplicado en `Cargo.toml:11` (el commit `ee31166` no
aportaba nada nuevo), y `tauri` estaba en 2.12.5, no en 2.12.6 como en upstream. Se subió a 2.12.7
con `cargo update -p tauri --precise 2.12.7`. El lock se movió más que en upstream porque el árbol
tenía `tauri-macros`/`tauri-codegen` en 2.7.4: subieron a 2.7.6, y entró la cadena de `sha2 0.11`
(7 crates nuevos) que pide 2.12.7. Verificado: `cargo check --all-targets` exit 0 y `cargo test`
23 en verde. Las 3 advertencias de `TRAY_ART`/`tray_image` ya existían.

L4. Evidencia S6: el primer `cargo check` falló con `tauri-build-2.7.6/src/lib.rs:163` →
`Os { code: 5, kind: PermissionDenied }` porque `jarvis.exe` estaba corriendo. Cerrada la
app, el mismo comando pasó en 7,31 s.

## Encargo 2: cuatro commits de masaya45450721081-spec (@autorizado, sesión de ~1h)

L5. «Cuando termines el checklist completo, implementa lo siguiente: `6b611795` Nou: smooth
high-resolution orb rendering, `d6ebdb32` Add Agent Plugins support (no orca), `56200b37` Add
optional Hindsight memory with setup and panel toggle, Conexión MCP, `33b4e1f5` Add custom
OpenAI-compatible providers and NVIDIA NIM. Estare ausente un poco mas de una hora, estas
autorizado para completar las implementaciones con sus pruebas pertinentes.»

Los cuatro son de `masaya45450721081-spec/Roamies` (verificado: los mismos SHAs existen en
`Hunter-Pittman/Roamies` y `AHAD-tec/Ahad-Jarvis` como ascendencia común). Tamaño real
(stats.total): 6b611795 = 284 líneas/4 archivos · d6ebdb32 = 3707/54 · 56200b37 = 866/19 ·
33b4e1f5 = 617/10. Ninguno de los módulos que traen existe hoy en el árbol
(`custom.mjs`, `plugins.mjs`, `hindsight.mjs`: no; `mcp.mjs` sí, 288 líneas, y **ningún**
commit de los dos toca `mcp.mjs`).

S8. **«(no orca)» quiere decir no empaquetar Orca**: `bundled-plugins/orca/` y el puente
`orca.mjs` no entran. El runtime de plugins sí, y tiene que funcionar sin Orca instalado.
S9. **«Conexión MCP»** se refiere a que un plugin pueda traer su propio `mcp.json`
(`plugin-schemas/mcp.schema.json` de d6ebdb32). No se reescribe `mcp.mjs`: sus 288 líneas
existentes se quedan como la única implementación de MCP.
S10. Ningún punto del encargo 2 adelanta al encargo 1: el checklist T3-T7 va primero.

Orden de ejecución del encargo 2 (por coste y por dependencia):
  E1 = 6b611795 (284, visual, sin dependencias)
  E2 = 33b4e1f5 (617, proveedores; toca sidekick 166 líneas y el panel 85)
  E3 = 56200b37 (866, memoria opcional apagada por defecto)
  E4 = d6ebdb32 sin `bundled-plugins/orca/` (el más grande: runtime + 8 suites)

L6. **E1 (6b611795) no se puede aplicar: el orbe Nou no existe en este árbol.** El worker paró
antes de escribir y el padre lo confirmó por su cuenta: `R.nou`, `makeOrb`, `lookPals` y `palFor`
dan **0 coincidencias** en `showcase/jarvis/jarvis.js`, `core.js`, `10-dither.js` y `notch.js`,
mientras que en el fork hay 3 en `jarvis.js`. Los `LOOKS` de este árbol son seis
(`jarvis, glayos, ultren, sarah, adrian, rita`) y los del fork son once, con `classic`, `anime`,
`capri` y `nou` de más. El commit suaviza un orbe que aquí no está: no hay destino para el cambio.
Además, el punto no puede vivir dentro de las tres superficies que se le dieron — necesitaría
`core.js`, `sidekick.mjs`, `onboarding.js`, `panel.js` y `looks.test.mjs`. Portar Nou entero y
luego suavizarlo es **otro encargo**, no E1: son cientos de líneas de un look nuevo, y S4 se
rompería (añadiría un look, no cambiaría uno ausente). Queda pendiente de decisión del usuario.

L7. Reordenado el resto por coste y dependencia: E2 (617) → E3 (866) → E4 (3707). E1 fuera hasta
que el usuario decida. Se midieron además los archivos de los puntos del checklist: 3.1 (cuota)
toca `claudecode.mjs` y `errors.mjs`; 1.9 (`search_skills`) toca 12 archivos, entre ellos
`skillsearch.mjs` (69 líneas nuevas) y `test/skillsearch.test.mjs` (117).

L8. Punto 1.5 (`--new`) cerrado en `8bf997c`. El worker murió por indisponibilidad con el trabajo
casi hecho; el padre lo terminó y **verificó el rojo de verdad** después de que el primer intento
no imprimiera nada: con `git stash` de solo ese archivo, `node test/cli-sidecar.test.mjs` da
`Error: timed out waiting for the command to bind` y exit 1; con el cambio, `passed` y exit 0.
El `--newer` de Rust estaba en la prueba existente (main.rs:2014), por eso `cargo test` sigue en
23 y no sube.

L9. Punto 1.9 (`search_skills`) cerrado en `829fa87`. Dos hallazgos: (a) `store.mjs:502` ya tenía
la lista de palabras vacías idéntica al fork y solo le faltaba la palabra `export`; (b) la lista
del origen es inglés + portugués, así que aquí se usan las del español, sin acentos porque `fold`
los quita antes. El worker inventó al traducir una aserción que el origen no tiene («transcribir
video» debe devolver uno solo); era falsa — también encaja `comentar-en-youtube`, que tiene
«vídeo» en la descripción — y se corrigió la expectativa, no el código. Rojo comprobado:
`store.mjs` no exporta `STOP`. **No entra la caja de búsqueda del panel** (`a1ecacc8`): es un
paso aparte y el punto se cerraba sin ella.

L10. Punto 3.1 (cuota) cerrado en `276e22b`, recortado. El commit del origen manda el fallo a
`llm_switcher.py` con una ruta personal (directorio personal del colaborador) y a Ollama; aquí no existe
ninguno de los dos, así que eso no entra. Lo que sí faltaba de verdad: las frases «issue with the
selected model», «The model may not exist» y «You may not have access to this model» caían en el
genérico `E20` («Ocurrió un error») porque el regex buscaba solo desde «model» hacia delante y
estas la traen al final. Ahora son `E26` («Ese modelo no está disponible. Elige otro.»), con
prueba de que lo no reconocido sigue en `E20`.

L11. Punto 2.1 (overlay tras dormir la pantalla) cerrado en `b9779dc`, mejor que el origen: no se
añade el segundo hilo de 2 s que trae `35743dcc`, porque este árbol ya tiene `watch_screens`
(main.rs:1393, cada 3 s en todas las plataformas). Se une a él y solo se reafirma cuando se perdió
(`is_always_on_top`, que Tauri 2.12 sí expone), no a ciegas. `cargo check --all-targets` y
`cargo test` (23) en verde, con la app cerrada.

L12. **2.3 (`b136feee`) rechazado.** El checklist lo daba por «riesgo: none», pero su implementación
es un apaño: `if (false && now() > REM.until ...)` en `ink.js` y un `function screenChanged(why) {
return;` al principio en `tools.mjs`, que deja la función muerta y hace que un dibujo viejo siga
sobre una pantalla que cambió — el modelo seguiría viendo coordenadas que ya no valen. No se aplica
tal cual; si se quiere «las tarjetas quedan hasta cerrarlas», se hace quitando el temporizador, no
con un `return` al principio. Queda pendiente de decisión del usuario, como E1.

L13. Puntos 5.1 y 5.3 del checklist ya cumplidos sin tocar nada: `lite.mjs:4` ya dice «Reply in
neutral Spanish by default, even when the input is in another language» (la idea de q0tik
`1acada74`), y los mensajes de cuota `E23`/`E24` ya están en español desde `05cb930`. No se tocan
para no duplicar.

L14. E2 (proveedores propios) entregado en `a6285e4`: `custom.mjs` con NVIDIA NIM de serie y
cualquier endpoint compatible con OpenAI, la página «IA propia» del panel, la clave en el almacén
seguro, visión por modelo y aviso en lugar de imagen para los que no ven. Rojo comprobado quitando
la página del panel (`AssertionError: la página IA propia`, `panelpages.test.mjs:19`) y verde al
reponerla; en verde `custom`, `prompt`, `toolschema`, `looks`, `about`, `errors`, `skillsearch`,
`cli-sidecar`, `appendix` y `panelpages`. Excluidos `CUSTOM_BUILD = true` y
`createUpdaterArtifacts: false`, que matan las actualizaciones firmadas.

L15. E3 se parte en dos, porque el parche original mezcla una función opcional con una instalación
de Docker: entra la memoria opcional (S12, apagada por defecto, verificable sin red con un servicio
de mentira) y **no** entra `setup-hindsight.mjs` ni `hindsight-provider.mjs`, que arrancan un
contenedor `ghcr.io/vectorize-io/hindsight` y reenvían las credenciales de ChatGPT del usuario.
Poner ese servicio en marcha es decisión del usuario, no del agente.

L16. E3 entregado en `ee25b2a`. El escritor portó los dos módulos y añadió las dos dependencias que
faltaban en este árbol (`safety.checkMemoryEndpoint`, `store.onFactsChanged`). Sus pruebas se
compararon línea a línea con el original del fork: la única diferencia en `hindsight.test.mjs` es
`ROAMIES_DATA_DIR` → `JARVIS_DATA_DIR` (el store de Jarvis no lee HOME), y en
`hindsight-settings.test.mjs` solo se quitó el import y la prueba de `hindsight-service.mjs`, que
no forma parte del encargo. Ninguna aserción inventada. Además se renombró
`ROAMIES_HINDSIGHT_URL` → `JARVIS_HINDSIGHT_URL` para no dejar marca ajena en este árbol.
Comprobado que sin interruptor no hay ninguna llamada de red (fetcher que falla: 0 llamadas).

L17. Resto de 3.1 (`73cfd819`) entregado en `22ec530`, adaptado al español de este árbol y no
copiado: «out of credits»/«usage credits» → E23; «weekly limit»/«reached your limit for this
period» → E24. Primer intento mío demasiado ancho (`reached your.{0,20}limit`): capturaba «your
context limit», que es conversación larga (E25). Estrechado a las formas reales. Comprobado que
«your context limit» sigue en E20 igual que antes del cambio, así que no se gana nada ahí pero
tampoco se pierde.

L18. Punto 5.2 descartado tras comprobarlo: no hay dónde ponerlo. Parakeet (Windows y Linux) es un
modelo acústico y `parakeet-rs` no acepta prompt de transcripción; en macOS el ayudante usa
`SFSpeechRecognizer`/SpeechAnalyzer, que tampoco. El único campo que admitiría una pista es
`inputAudioTranscription` del modo Live de Gemini, pero `languageCodes` no aparece en el SDK
incluido (`dist/sidekick.mjs`), así que añadirlo sería inventar un campo. La idea del fork era para
Whisper, que aquí no se usa.

L19. E4 (`d6ebdb32`) sigue fuera de alcance, y por más motivos de los anotados en L15. El runtime
MCP en sí es portable (solo `test/orcaplugin.test.mjs` necesita Orca), pero el cableado de
`sidekick.mjs` hace `const orca = plugins.service('orca')` y pasa ese servicio a
`createSupervisors`, y `supervisors.mjs` **no existe en este árbol**: aquí no hay subsistema de
supervisores. Portarlo sin Orca exige además 3 dependencias npm nuevas
(`@modelcontextprotocol/sdk`, `ajv`, `yaml`) y el parche reescribe `orca.mjs` (161 líneas fuera).
Es un frente propio, no un punto del checklist.

L20. E1 descartado por el usuario, no por imposibilidad técnica. Sí se pudo ver antes de decidir: el orbe de
`6b611795` es autónomo (`makeOrb`, `smoothGeom`, `smoothDraw` en `jarvis.js`, sin dependencias del resto de la
app), así que se armó una página de vista previa fuera del repositorio
(`%TEMP%/orb-preview/index.html`) con el `jarvis.js` real del commit y su paleta, verificada antes de abrirla
(geometría con 2 anillos, 39 llamadas de dibujo: `ellipse`, `arc`, `setLineDash`). Veredicto del usuario: no le
gusta, esperaba un orbe 3D mejor que el de Jarvis y no un render suave del mismo. Cerrado sin portar nada.
Aprendido: para decidir un cambio visual, una vista previa con el código real cuesta minutos y evita portar
~270 líneas de un look que se iba a rechazar.
