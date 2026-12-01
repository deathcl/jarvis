# Análisis de los forks de Roamies

Fecha: 2026-12-01. Fuente: `https://github.com/KenKaiii/Roamies/forks`.

Se revisaron **144 forks**. Se comparó cada uno contra `KenKaiii/Roamies@main` con la API de GitHub
(`compare`) para obtener cuántos commits tiene por delante, qué mensajes trae y qué archivos toca.
**26 tienen trabajo propio**; los otros 118 no aportan nada.

Esto es un mapa para decidir, no una lista de parches. Ninguno de estos commits está fusionado en
upstream, así que su calidad de pruebas es desconocida: se leen como ideas y como código de referencia,
nunca se aplican a ciegas.

## Resumen

| Fork | + | − | Último push | Qué es |
| --- | --: | --: | --- | --- |
| `CreepingEmeraldz/Roamies-4-Linux` | 83 | 0 | 2026-12-01 | El más grande (+83) |
| `Prathu3110/Clanky` | 60 | 40 | 2026-11-21 | Ideas de producto (+60) |
| `andrewezee/Roamies-Increased-Card-Limit-` | 38 | 2 | 2026-11-28 | Overlay en Windows (+38) |
| `riccelso/Roamies` | 29 | 2 | 2026-12-01 | Tu espejo (+29) |
| `hellothere1321/Jarvis` | 24 | 21 | 2026-11-23 | El más ambicioso (+24) |
| `masaya45450721081-spec/Roamies` | 23 | 2 | 2026-11-29 | Voz y personajes (+23) |
| `bardiachatgpt-sudo/Masmasak` | 11 | 2 | 2026-11-30 | Mismo problema que tú (+11) |
| `q0tik/Roamies` | 8 | 23 | 2026-11-21 | El i18n que te falta (+8) |
| `AngelM1015/Roamies` | 7 | 11 | 2026-11-23 | Cuota agotada (+7) |
| `VortexEdge69/Roamies` | 7 | 161 | 2026-11-10 | Hub y móvil (+7) |
| `db4ai/Roamies` | 6 | 161 | 2026-11-11 | Proveedor y voz locales (+6) |
| `diogogmatos/Roamies` | 6 | 23 | 2026-11-26 | Wayland sin seguir el cursor (+6) |
| `pradip8848-s/Roamies` | 6 | 0 | 2026-12-01 | JARVIS personalizado (+6) |
| `Hunter-Pittman/Roamies` | 3 | 102 | 2026-11-16 | Plugins y supervisores (+3) |
| `wearecyberrock/Roamies` | 3 | 147 | 2026-11-14 | Solo licencia (+3) |
| `yunyminaya/Roamies` | 3 | 27 | 2026-11-21 | Vacío (+3, 0 archivos) |
| `JusArcadian/Roamies` | 2 | 142 | 2026-11-13 | Copias de seguridad (+2) |
| `agarw48550/Roamies` | 2 | 69 | 2026-11-19 | Cadena de voz y PIM (+2) |
| `bensalma4/jarvis` | 2 | 0 | 2026-12-01 | Enlace con JARVIS core (+2) |
| `creativeprofit22/Roamies` | 2 | 237 | 2026-11-07 | Helper de voz en Rust (+2) |
| `rashmina-a/Roamies` | 2 | 23 | 2026-11-23 | Config del modelo de voz (+2) |
| `AHAD-tec/Ahad-Jarvis` | 1 | 146 | 2026-11-12 | Proveedores propios (+1) |
| `Nsiowj1/Roamies` | 1 | 147 | 2026-11-12 | Kokoro en vez de Fish (+1) |
| `g-baskin/Roamies` | 1 | 233 | 2026-11-09 | Sin datos (+1) |
| `mwcraig71/Roamies` | 1 | 20 | 2026-11-28 | — |
| `riazmohamed/Roamies` | 1 | 237 | 2026-10-29 | — |

## Los cuatro que importan

### `riccelso/Roamies` (+29 / −2)

**Tu espejo (+29).** De aquí viene tu base: su `live.mjs` es **byte por byte idéntico** al tuyo. Añade second brain, área de pantalla, agente Codex, `--new`/`--compress`/`--ask`, `APPEND_SYSTEM.md`, compresión configurable, selector de modelo Parakeet (estándar / portugués brasileño / ultra), words-on-finish, skills sin tope, webhook local con token. Tienes su Live; te falta lo demás.

Commits propios:

- `5a4d828d` feat(live): Gemini Live speech-to-speech mode
- `58b46b73` feat(brain): second brain folders and panel page
- `98e01a01` feat(agent): ask about a screen area and a Codex agent engine
- `d1948df7` feat(app): wire live mode, second brain, area ask and Codex into the app
- `651abdc2` docs: list this fork's additions
- `9bd161da` chore: name this fork throughout and fix the paths the rename left
- `fe280c6b` fix: make the window tools behave the way the app expects
- `f2202691` feat(cli): --new starts a new conversation from the keys
- `afe1ab44` feat(cli): --compress folds the older turns on demand
- `1fbf0c04` feat(prompt): instructions the user adds, from ~/Jarvis/APPEND_SYSTEM.md
- `e58b3d5c` feat(compact): the compactAtPct setting says when a conversation is folded
- `0b3fb924` feat(compact): fold from half of the request budget by default
- `3be04dad` fix(panel): the compression control sits like the other pickers, and shows in the preview
- `38b4802e` feat(voice): the speech model is picked in the panel (Parakeet: standard, Brazilian Portuguese, Ultr
- `ce3f17ba` feat(voice): Live words, a setting to show the words only once you finish talking
- `e9cbb19f` feat(skills): no cap on saved skills (there were 60, the newest by file time)
- `4a3c51b7` feat(skills): search_skills finds a skill by its subject, and a request lists only the skills that f
- `a1ecacc8` feat(panel): a search on the Skills tab, once there is more than a page of them
- `b07a1c94` fix(skills): a search takes a phrase, the short list is nearer to the request, and it rides with eac
- `61b19768` feat(context): the request budget is the model's window
- `662a5248` feat(context): the last five messages are never folded
- `19a50541` feat(panel): fold from 20, 30 or 40 %
- `9017549a` feat(cli): --ask carries the text to send
- `28088528` feat(webhook): a local hook that asks and gets the reply
- `df17fa2b` feat(panel): the webhook switch, its port and its token
- `a71a0d85` refactor(webhook): a script's request is named script, not hook like the server
- `e8797c9b` test(webhook): the port picked on the General page moves the webhook
- `1699dc61` fix(webhook): the limits hold from the moment a request arrives
- `64bd1ac6` test(webhook): the switch-off waits for the state that says so

### `bardiachatgpt-sudo/Masmasak` (+11 / −2)

**Mismo problema que tú (+11).** Idioma y motor de voz elegibles en Windows y Linux: Parakeet local o Gemini en la nube. Detalle técnico valioso: Parakeet TDT 0.6B v3 **ya lee español**, así que el motor Gemini no te hace falta. Su `scribe.mjs` es el manual de cómo pedir una transcripción a Gemini sin pensar, con modelo de respaldo y alfabetos mixtos. **Analizado en detalle abajo.**

Commits propios:

- `b2c80c81` Add a speech language and engine choice (Persian, Gemini) for Windows and Linux
- `c693c111` Connect the voice helper to Gemini: a finished take is read by the app
- `285e3680` Gemini speech: log every step, give up after a deadline, read here on any failure
- `3c9ccdab` Gemini speech: say why a request failed, and put the log where it is read
- `6573f416` Gemini speech: thinking off, limits that fit the measured speed, a model setting
- `b9338669` Gemini speech: retry any 400 without the thinking setting; compare the newer models
- `f8a5121d` Gemini speech: gemini-3.5-flash-lite first, gemini-3.8-flash as the backup
- `4ea1cf63` Gemini speech: expect Persian mixed with English, keep each word in its own script
- `4c5ec520` Merge feature/farsi-gemini-speech: Persian and Gemini speech recognition on Windows
- `b2462fbf` Jason: its own name, installer, updates and a daily merge of Roamies
- `8c20c217` Merge feature/jason-app: Jason, an installed Windows app with its own updates and a daily Roamies me

### `q0tik/Roamies` (+8 / −23)

**El i18n que te falta (+8).** Selector EN/RU real: `panel.en.js` / `panel.ru.js` (1.372 líneas cada uno) y `onboarding.*.js` (1.454 cada uno), elegidos por `localStorage` con recarga. El sidecar guarda `uiLang` y las respuestas del agente lo respetan. **Analizado en detalle abajo.**

Commits propios:

- `5b948b8b` fix(voice): ignore empty final transcripts from SFSpeechRecognizer; translate panel UI to Russian
- `a151a259` feat(i18n): translate onboarding wizard to Russian
- `e739d75c` feat(i18n): add English/Russian language switcher in onboarding and panel
- `bce4a3f8` feat(i18n): localize showcase demo beats and onboarding intro chat for Russian
- `1acada74` feat: add MCP JSON import/view, .md skill import, EN/RU header toggle, Russian prompts/voice, remove
- `b35859b7` feat: rebrand fork to Qbdy v0.2.0, add Miso (cat) and Prism (rainbow crystal), add About Qbdy page w
- `1de513ea` chore: update window titles to Qbdy
- `ca4deb18` fix(dither): restore jarvis/people render branch condition

## Los demás, documentados

### `CreepingEmeraldz/Roamies-4-Linux` (+83 / −0, 2026-12-01)

**El más grande (+83).** Linux de verdad: overlay layer-shell para niri/sway/Hyprland/river/Wayfire/labwc, AT-SPI para leer y actuar en ventanas, OCR con tesseract para apuntar a palabras, selector de área (`--snap`), CPU en reposo optimizada, AppImage autoactualizable. Trae además «esperar y reintentar» los límites de cuota, `--ask` que interrumpe, y el aviso de límite con cuenta atrás. Si Jarvis va a soportar Linux, esto es la referencia.

- `e3c1225b` Linux: layer-shell overlay for niri, sway, Hyprland, river, Wayfire, labwc
- `4823092f` Linux: cursor mode on niri from a screen-capture pointer helper
- `1e38202f` pointer helper: ask for cursor metadata up to 1024x1024, as OBS does
- `0d23d846` pointer helper: ROAMIES_POINTER_MODE to try other cursor modes
- `beca608d` pointer helper: check for PipeWire 1.4.8, which niri needs to send the cursor as metadata
- `78b91ce4` Linux layer-shell: send each screen's position to the page again, so drawings land where asked
- `53ac74eb` Linux: readable rate-limit errors; Cursor size offered on native Wayland
- `04b1293d` errors: rate-limit cause is E2B (E2A is taken upstream)
- … y 75 más

### `Prathu3110/Clanky` (+60 / −40, 2026-11-21)

**Ideas de producto (+60).** Personalidades (Butler/Teacher/Sassy) con tono, color de fantasma y voz cada una; Kokoro como voz local gratis en vez de VoiceStudio; rediseño visual completo; grafo de memoria; router local «Laya» en Rust que decide antes de llamar al modelo. Nada de esto son arreglos, son features.

- `f7ff7f8f` Add Clanky plan, CLAUDE.md and modified-fork note to README
- `d9416844` Add Omnigraph memory graph: schema, stored queries, branch policy, serve script
- `ff1bfa67` Sidecar: add confirmed graph lessons for the front app to each request
- `5ba1989a` Laya: crate skeleton with stdio protocol and decide() stub
- `6f5f04f4` Laya: parity cases generated from the regex router
- `6e483202` Sidecar: Laya client and trace log (not wired in yet)
- `6c17bc96` Sidecar: run Laya in shadow mode and trace each request
- `fc895fc9` Laya: eval script grading both routers on the trace
- … y 52 más

### `andrewezee/Roamies-Increased-Card-Limit-` (+38 / −2, 2026-11-28)

**Overlay en Windows (+38).** 20 tarjetas en vez de 8, tarjetas que se quedan abiertas hasta cerrarlas, redimensionar por los cuatro bordes, `WM_MOUSEACTIVATE` para que un clic no pause el vídeo de fondo, rueda del ratón sin robar el foco, sincronización de alturas. Muy concreto y muy copiable si el overlay te molesta.

- `b6b62a14` Increase max cards shown from 8 to 20
- `4a51d73f` Allow 20 cards across center screen without early pruning
- `8b2e3854` Fill outer corners first before encroaching into center screen
- `f82bfb9f` Require all geometry vertices to be connected by lines
- `b136feee` Keep answer card, lists, and drawings open until manually closed
- `35743dcc` Keep Windows overlay always on top after monitor sleep
- `6eae2292` Automatically log every conversation turn to Master_Log.md
- `81ad19b6` Prevent false background researcher and Scout subagent triggers
- … y 30 más

### `hellothere1321/Jarvis` (+24 / −21, 2026-11-23)

**El más ambicioso (+24).** Dictado a cualquier app con Shift derecho; planificador con Google Calendar/Tasks y `.ics`; reuniones grabadas y transcritas en local; bóveda de contraseñas con relleno solo en el sitio exacto; **corregir nombres mal oídos desde una lista que mantiene el usuario**; importar datos de VowenLite. Enorme, pero el corrector de nombres es directamente útil.

- `df4a1dda` Rename the app to Jarvis and stop updating from upstream Roamies
- `5b1d306c` Dictation into any app: hold Right Shift, Parakeet transcribes, the text is typed at the cursor
- `8a4475f9` Answer simple commands on this PC before calling the AI model
- `94d4e0f9` Parse iCalendar (.ics) files for calendar feeds
- `b8a69854` Planner core: tasks, events, repeats and natural-language dates
- `57862d34` Fix misheard names in transcripts from a list the user keeps
- `90b11b96` Google Calendar and Tasks sync for the planner
- `573dcdbd` Meetings: record the microphone and computer sound, transcribe on this PC
- … y 16 más

### `masaya45450721081-spec/Roamies` (+23 / −2, 2026-11-29)

**Voz y personajes (+23).** Hub watcher, looks Capri y Nou, voces Qwen/macOS con presupuesto mensual, ventana de consola (chat/memoria/trabajo), enlace con iPhone. El commit `10df7dfa` «Reply in the language of the user's message» es una idea pequeña y barata.

- `551dc7dd` Add hub watcher, Capri and Nou looks, Qwen/macOS voices with monthly budget
- `e0ef3f0a` Per-look colours and a Capri that looks like Capri
- `35d741a7` Merge pull request #1 from masaya45450721081-spec/muse/voice-hub-characters
- `2f737019` Fix macOS voice: say needs a WAVE file, extract its PCM
- `4767cefa` Merge pull request #2 from masaya45450721081-spec/muse/fix-macvoice-wav
- `6b611795` Nou: smooth high-resolution orb rendering
- `8981148e` Merge pull request #3 from masaya45450721081-spec/muse/nou-smooth-render
- `ec1e22a3` Nou smooth: concept restyle in botanical colours
- … y 15 más

### `AngelM1015/Roamies` (+7 / −11, 2026-11-23)

**Cuota agotada (+7).** Cuando Claude Code choca con el límite semanal o de crédito, cae a Ollama (`llm_switcher.py`) en vez de dar E20. Detecta el error real del SDK y limpia la fuga técnica antes del TTS. Pequeño y quirúrgico.

- `b0b86559` Fork defaults: JARVIS look/voice, attribution, upstream sync
- `196aed81` Set fork updater pubkey and endpoints
- `fe5d5a53` Fork: JARVIS defaults, AngelM1015 attribution & updater feed, OpenClaw/Hermes bridge tools, guardrai
- `73cfd819` Fix E20: recognize Claude Code SDK weekly/credit limit errors
- `b4bf4c54` sidecar: fall back to llm_switcher.py (Ollama) when Claude Code hits usage/auth limits
- `e8f1cbfa` sidecar: strip technical leakage before TTS; parse Ollama fallback body cleanly
- `32d4daa7` sidecar: catch model-unavailable errors, fall back to Ollama instead of E20

### `VortexEdge69/Roamies` (+7 / −161, 2026-11-10)

**Hub y móvil (+7).** Servidor VPS `jarvis-hub` con sincronización de escritorio, app Android, despliegue en un comando. Proyecto aparte, no un parche.

- `29de0317` Add Jarvis Hub: VPS server, desktop sync, phone client
- `29b67734` Hub docs: add devices with node directly
- `559e2ce5` Jarvis: Android app, one-command deploy, safe auto-updates
- `e3f2b90b` Hub: sign the brain in with a Claude subscription link instead of an API key
- `4e1b41e7` login.sh: pick the glibc or musl Claude Code build that matches the system
- `7fac5764` login.sh: fix pasting in the Claude sign-in prompt
- `051e72ca` Hub: fix rejected device tokens, nginx setup, notes in the brain view

### `db4ai/Roamies` (+6 / −161, 2026-11-11)

**Proveedor y voz locales (+6).** Gateway LLM local (DGX/IGX) y TTS Qwen3 local, ofrecidos también en la guía de instalación. Alternativa a depender de Fish Audio.

- `e3c83bb9` Add Local Light LLM provider and LocalVoice TTS modules with tests
- `25cf6b5a` Fix Local voice module: syntax error, infinite abort recursion, streaming tests
- `6a51ca95` Merge remote-tracking branch 'origin/main'
- `528dc0d9` Wire the Local DGX/IGX gateway and local Qwen3-TTS voice into the app
- `406fbf70` Offer the Local gateway in the setup guide, not just the panel
- `5b5a4555` Let the setup guide speak with the DGX voice, no Fish sign-up

### `diogogmatos/Roamies` (+6 / −23, 2026-11-26)

**Wayland sin seguir el cursor (+6).** `--at X,Y`, overlay que no persigue al puntero, recorte de captura a la pantalla correcta, DPI de WebKitGTK contado al mapear píxeles. Complementa a CreepingEmeraldz.

- `010dcacc` Linux/Wayland: don't follow or flee the cursor; add fork Linux build workflow
- `058a6d60` Linux/Wayland: --at X,Y hands the running app the cursor position
- `d04d28c4` --at: wake the overlay's frame loop so the sample lands before the action
- `22e87487` --at: move the overlay to the cursor's screen, and trust --at while XWayland's cursor is stale
- `ea70e28d` Linux: cut screenshots to the screen the sidekick is on
- `05ce11c3` Linux: count WebKitGTK's DPI zoom when mapping page px to window px

### `pradip8848-s/Roamies` (+6 / −0, 2026-12-01)

**JARVIS personalizado (+6).** Memoria cifrada, finanzas AUD, conectores OAuth, docs KOI, e instalador Windows 11 sin secretos. Mejoras de fiabilidad de la palabra de activación y sensibilidad configurable.

- `7e508b3f` Phase 1: audit docs, wake-word reliability fixes, configurable sensitivity & timeouts
- `9f608281` Pradip JARVIS: encrypted memory, AUD finance, OAuth connectors, KOI docs & wake UI
- `60092f88` Add zero-secret Windows 11 installer GitHub Actions workflow
- `b29cdfa1` Disable updater signing for personal Windows installer
- `ee765c92` Disable updater signing in tauri.conf.json for personal build
- `3b883a6d` Use --no-sign and guaranteed artifact upload for Windows installer

### `Hunter-Pittman/Roamies` (+3 / −102, 2026-11-16)

**Plugins y supervisores (+3).** Memoria opcional Hindsight, supervisores «Orca» con modos e interrupciones, sistema de plugins con runtime. Arquitectura interesante, mucha superficie.

- `56200b37` Add optional Hindsight memory with setup and panel toggle
- `902519a2` Add Orca supervisors with modes and interruption rules
- `d6ebdb32` Add Agent Plugins support and bundle the Orca integration

### `wearecyberrock/Roamies` (+3 / −147, 2026-11-14)

**Solo licencia (+3).** Cambia MIT por GNU AGPL v3. Relevante legalmente si distribuyes: revisa que tu fork cumpla.

- `a9bf8714` Add LICENSE file
- `3d8d412b` Clean up README by removing initial sections
- `1bd9beb8` Switch repository license from MIT to GNU AGPL v3

### `yunyminaya/Roamies` (+3 / −27, 2026-11-21)

**Vacío (+3, 0 archivos).** Solo merges y cambios de CI revertidos. Nada que tomar.

- `616326e3` chore(ci): sincronizar el fork con el original (Atencora)
- `2d5f0db0` chore(ci): quitar el sync automático (Atencora)
- `4fd15937` Merge branch 'KenKaiii:main' into main

### `JusArcadian/Roamies` (+2 / −142, 2026-11-13)

**Copias de seguridad (+2).** No trae código nuevo útil: son 114 archivos de `backups/` con versiones de `sidekick.mjs`. Ruido.

- `ce62ceac` Nora v0.5.1
- `874039f9` Nora v0.6

### `agarw48550/Roamies` (+2 / −69, 2026-11-19)

**Cadena de voz y PIM (+2).** Cartesia TTS, guardián de recursos, memoria de pantalla, cadena de voz a prueba de actualizaciones, OpenRouter speech. Trae `third_party/localbird` completo (Electron + Swift + C#).

- `392a88e4` Add opt-in Mac upgrades: Cartesia TTS, resource guard, screen memory, PIM
- `4156973c` Add update-safe voice chain, OpenRouter speech, and self-configure.

### `bensalma4/jarvis` (+2 / −0, 2026-12-01)

**Enlace con JARVIS core (+2).** Conexión MCP automática y notas habladas, actualizaciones desactivadas, build solo Windows. Simple.

- `6c6fdf20` JARVIS build: link to JARVIS core (auto MCP connection + spoken notes), updates off, Windows-only bu
- `3d1223d3` Panel: JARVIS title, credit Roamies by Ken Kai

### `creativeprofit22/Roamies` (+2 / −237, 2026-11-07)

**Helper de voz en Rust (+2).** El primer `voice-rs` para Windows con sherpa/zipformer. Es el ancestro conceptual de tu `voice-win`; hoy tu versión está muy por delante.

- `c0bc1cd2` Add Windows voice helper (roamies-voice, Rust): live on-device speech-to-text with the Mac helper's 
- `49309473` Add Windows CI job for the voice helper

### `rashmina-a/Roamies` (+2 / −23, 2026-11-23)

**Config del modelo de voz (+2).** Poca cosa: campos para configurar el modelo y ajustes de detección de la palabra de activación. Ya superado por tu `voicemodel.mjs`.

- `35b1b27d` Add voice model config ability and fixed wake word detection errors
- `70244cd9` Bump release version to 0.1.50

### `AHAD-tec/Ahad-Jarvis` (+1 / −146, 2026-11-12)

**Proveedores propios (+1).** Proveedores compatibles con OpenAI y NVIDIA NIM, con `custom.mjs` y pruebas. Útil si quieres dejar de depender de los proveedores incluidos.

- `33b4e1f5` Add custom OpenAI-compatible providers and NVIDIA NIM

### `Nsiowj1/Roamies` (+1 / −147, 2026-11-12)

**Kokoro en vez de Fish (+1).** Cambia todo el TTS a Kokoro-82M local. Alternativa gratuita y sin red, pero reescribe `speaker.mjs` entero.

- `ec35f4bf` Switch text-to-speech from Fish Audio to local Kokoro-82M

### `g-baskin/Roamies` (+1 / −233, 2026-11-09)

**Sin datos (+1).** La API no devolvió archivos. Probablemente solo un merge.

- `c9a13eea` Add local macOS run notes and fix flaky reminder test

### `mwcraig71/Roamies` (+1 / −20, 2026-11-28)

—

- `69df1527` Disable in-app updater for the fork

### `riazmohamed/Roamies` (+1 / −237, 2026-10-29)

—

- `b9cf8603` Local build notes; CLAUDE.md points at AGENTS.md

