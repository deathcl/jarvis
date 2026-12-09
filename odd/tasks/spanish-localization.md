# Spanish localization of Jarvis
Branch: `feat/spanish-localization` · Delivery: ask-on-risk; forecast >400 authored lines, slice by task.
Checks: Node sidecar suite and focused browser, native, installer and speech checks as applicable.

## Specs
- S1: «necesito pasar todo el proyecto a español, incluyendo el idioma de la voz, absolutamente todo a español»
- S2: «me refiero a todo lo visible al usuario mas la voz, obviamente el codigo no»

## Tasks
- T1 · S1–S2 · Speech and assistant responses · sidecar/voice workers and parent · partial, independent proof unavailable for voice defaults · commits: 8e0547e, 572a069, 23d14a0
- T2 · S1–S2 · Desktop UI and native messages · web UI workers and parent/native · done; backend/provider data may still arrive in English · commits: a0d0919, a998723, bdd22ec, e3f2353, ec31e4e, e4f255c, 98f0c3f, f87ebcb, 23d14a0
- T3 · S1–S2 · Installers and user-facing documentation · parent and media worker · done · commits: 725149e, 8af3ae7, 0b787db
- T4 · S1–S2 · Integrated localization and speech verification · done on Windows; real-device audio and macOS pending human check · commit: —
- T6 · S1 · Live call on Windows with the real microphone · done; `cargo test` 36 green, 48 kHz source transcribes in Gemini, real mic at 50 frames/s · commit: 4f212fe
- T7 · S1 · Classic mode went silent with the on-device model gone · done; voicemodel + voicemode green, livecall/livecutin/regress-live/panelpages/looks/errors/secondbrain/brainsetup/cp11-12/highlight green, model re-downloaded and verified in the app · commit: c0d0c02
- T8 · S2 · Provider failure reasons reach the user in English · done; fish/gemini/speaker/voicestudio/livecall/regress-live/e2e-live/spanish-defaults/livecutin green · commit: 05cb930

## Log
- L1: necesito pasar todo el proyecto a español, incluyendo el idioma de la voz, absolutamente todo a español
- L2: me refiero a todo lo visible al usuario mas la voz, obviamente el codigo no
- L3: Preserve code identifiers and existing command and configuration contracts. Read-only surface mapping completed: separate sidecar and speech helpers, browser UI, native shell, and public docs/installers. Audio behavior requires runtime checks beyond unit tests.
- L4: `npm ci` succeeded. The web and docs workers initially could not load skills outside the workspace; the parent loaded both exact skills and resumed workers with in-scope guidance; after repeated docs skill denial the parent took over that slice.
- L5: Focused wake, speech, Live and Rust wake tests passed. Full Node suite stopped on `test/safety.test.mjs:541` (`EPERM` creating symlink on Windows). Swift is unavailable. Continued speech defaults and dynamic panel work with narrowed surfaces.
- L6: Installer help and unknown-option tests fail before localization and pass after. `bash -n`, PowerShell parsing and permission plist parsing passed. Native labels and public documents are being localized inline.
- L7: Confidence: independent isolated Node wake/source tests passed on `8e0547e`; standalone Rust wake passed locally (independent harness linker failed); Swift and real microphone/TTS unavailable. Local Spanish defaults, Lite, Live, Gemini, Fish, speaker and Live regression tests passed on `572a069`. Independent defaults verification could not prepare its scratch (`payload exceeded 256 MiB`, then `source input changed during preparation` on exact-file correction); no probes were run. No further retry in that route.
- L8: `npm run build` failed because Windows cmd could not run `./bundle.sh`; `bash ./bundle.sh` passed. Panel page structure and in-app manual tests pass. README, privacy, security, notices and slides README local references verified.
- L9: Windows `bash ./build.sh dev` built the helpers and app (exit 0), solving the raw `cargo check --locked` missing-helper failure. The independent NSIS schema comparison passed; `npm exec --yes --package=@tauri-apps/cli@2.10.0 -- tauri build --debug --bundles nsis` built `Jarvis_0.2.12_x64-setup.exe` in debug mode (exit 0).
- L10: Windows Parakeet downloaded its pinned model and validated checksums. The real helper transcribed a synthetic 16 kHz es-ES WAV, producing `Hola Jarvis. Abre el navegador, por favor.` (exit 0). No real mic/activation or cloud/local configurable provider audio playback was tested.
- L11: Public docs/installer slice exceeds the advisory 400 planned lines due to translation of existing text; preserve cohesive docs and installer help. Local slice boundary recorded at `725149e`; packaging risk isolated in `8af3ae7`. No publishing authorized.
- L12: «continua». The remaining three workers (release history 0.1.34→0.1.22 done; panel dynamic labels and speech-provider text) failed on provider quota after the first finished. The parent completed the unstarted surfaces itself: `sidekick.mjs` say()/panelNote() messages, routine row statuses, VoiceStudio status messages, onboarding voice page, and the matching test expectations (cp11-12-guide, cp11-12-sidecar, speaker, voicestudio). Headless Chrome captured panel, onboarding and slides in Spanish; panel preview rows verified in Spanish. Focused tests passed: cp11-12-guide, cp11-12-sidecar, lite, spanish-defaults, speaker, secondbrain, wintray, about, panelpages, errors, intro, wakename, regress-live, livecall, voicestudio, gemini, whatsnew, brainsetup-panel. Six work-unit commits: ec31e4e, e4f255c, 98f0c3f, f87ebcb, 23d14a0, 0b787db.
- L13: Residual English that reaches the user only from external data: upstream provider errors (`e.message`), model names, server notes, billing descriptions, and text inside slide images. Not localized by design.
- L14: User ran the Windows app and reported: «Al pulsar conectar una aplicacion en capacidades, sale el texto en ingles "Connect my". Cuando se cambian las voces y se escucha el audio de prueba para excuchar como suenan, aun se escuchan en ingles, dicen "this is how i sound", tanto para Fish Audio como para Gemini. En inicio - mostrar lista y Preguntar, sale todo en ingles. La voz al parecer sigue configurada en idioma ingles (en-EN) porque el acento es de una persona de habla inglesa hablando español.» Then: «Entonces seria bueno añadir el ID de la voz que quiere el usuario en el manu donde esta Fish Audio». Decision (ask_user_choice): campo de ID de voz en Fish + instrucción de español para Gemini. Both workers for this tranche failed at start (provider `invalid_request`); the parent did the work.
- L15: Done: `typeToAsk('Conecta mi ')`, every `ask()` placeholder/prompt, menu/panel status texts (Pensando, Iniciando sesión, Listo, Sin sesión iniciada), shortcut conflict text, sync folder/passphrase prompts, `yday`→`ayer`, error when the sync folder is not writable; sample sentences («La voz está activada. Así sueno.», «Así sueno.», «Esta es mi nueva voz.»); list overlay in `ink.js` (Hoy, Después, Nada para hoy, Aún no hay nada en tu lista, +N más, hecho, tarde). New behavior: `config.fishVoice` (a fish.audio voice id, 32 hex, accepted bare or as the model page URL via `cleanVoiceId` in `fish.mjs`; '' = each look's own voice), panel field «ID de una voz propia de Fish Audio» on Voz under the Fish model picker, action `fishvoice:<id>`; `speechRequest` in `gemini.mjs` now sends `system_instruction` telling the model to speak the text's language with a neutral es-ES accent. Tests: fish (+cleanVoiceId cases), gemini (request shape + instruction assertion), askbar updated; 16 focused suites green; panel field verified in headless Chrome at `?tts=fish&tab=speaking`.
- Risk: item 3 (gemini.mjs `speechRequest` adds a field to a request a consumed test pins; the pinned test was updated to the new shape, other fields byte-identical).
- L16: User: «las voces de Fish Audio se escuchan perfecto, apero hay mucha latencia, revisa si se esta haciendo streaming o si se esta esperando a la frase completa que puede ser la causa. En Gemini no se escucha ninguna voz, revisa que pasa.»
  Findings (evidence): Fish already streams per sentence: `start` carries `text: ''`, each `say()` sends a `text` event plus `flush` (the API defines flush as "forces immediate synthesis of all buffered text"), and `voice-out.js` schedules every 16-bit PCM chunk as it lands. Nothing waits for a full sentence.
  Gemini root cause, proven against the live endpoint: `POST /v1beta/interactions` rejects `system_instruction` (`400 invalid_request`, "The value is invalid for 'system_instruction'"). That field was borrowed from `generateContent` and does not exist here: every TTS request failed, so no voice ever arrived. Removing it returns `200` with real audio (`step.delta` events carrying `{mime_type: 'audio/l16', channels: 1, sample_rate: 24000, data}`; a one-sentence probe yields 2.11 s of PCM), which is exactly the shape `gemini.mjs` already reads (`m.delta.type === 'audio'`, `m.delta.data`). Language and accent belong in `speech_metadata.style`, which the client already sends per sentence (`GEMINI_PACE`).
  Latency causes fixed: (a) `speech.prewarm?.().catch(() => {})` in `setTts`: `prewarm()` is synchronous, so `.catch` threw a `TypeError` before the sample was spoken; now `speech.prewarm()`. (b) Fish had no `warmDelay`, so picking a voice cleared the beat cache and opened up to 30 beat sockets at once (`FISH_MODELS`/`SPANISH_BEATS`), competing with the sample and the reply; Fish now shares the 15 s `warmDelay` Gemini already had. `latency: 'balanced'` and `chunk_length: 100` are left alone: the API documents `low` as the fastest but lower-quality mode, so lowering it is a quality decision, not a latency bug.
  Tests: `test/speaker.test.mjs` gains the new-behaviour case (a freshly picked Fish voice opens no sockets; the reply opens one and says its beat live) and `setup()` pins `warmDelay: 0` because those older cases test the beat cache, not the delay. `test/gemini.test.mjs` asserts the style carries the Spanish accent and that the request has only documented fields. 14 focused suites green, `node --check` clean, `git diff --check` clean.
- Risk: item 3 (a consumed TTS request shape changes: `gemini.mjs` drops an invalid field; `speaker.mjs` `PROVIDERS.fish` gains `warmDelay`, which `createSpeaker` callers can override; both pinned tests updated).
- L17: User: «continua» (after the guide-preview screenshots). Closed the last English in what the user sees and hears, then went
  back to Fish latency with the real logs of this machine (`<app-data>/logs/`).
  Localization, committed `4c90867`: `ink.js` retry chip «Reintentar»; the guide preview speaks Spanish (`¡La voz está activada!`,
  `Solo texto a partir de ahora.`, `Esta es mi nueva voz.`, `Así sueno.`), the reply cards say «Solo texto / Respondo en mis
  burbujas» and «Voz + texto / La voz está activada / VoiceStudio tiene que estar abierto / Necesita una clave de …», the refused
  key and the VoiceStudio hint are Spanish, and `sidekick.mjs` `LOOK_GREETINGS` —the line that is actually spoken when the look
  changes and was still English— now matches the panel and the guide word for word.
  Two suites were pinning the old contract and were corrected, not relaxed: `looks` asserted that a saved `fishVoice` is never used
  (true before the panel's own-voice feature, now a real feature) and now asserts it is only used through `cleanVoiceId` and never
  reaches the request raw; `efforthint` asserted the English effort note and now asserts the Spanish one.
  Fish latency, root cause from this machine's logs, committed `47a054d`: with `fishModel: "s2.1-pro"` pinned in settings,
  `speech_error {"model":"s2.1-pro","heard":false,"message":"Could not reach Fish Audio"}` fired on 7 of 7 attempts and every one of
  those replies only spoke after retrying on `s2.1-pro-free` (first audio arrived about 2.2 seconds after the error), so half of the
  wait on those replies was an attempt the account cannot use. `check()` made it permanent: after a failure it set
  `model = model === freeModel ? pref : model`, i.e. straight back to the unreachable pick.
  Fix: `speaker.mjs` keeps `good`, the model that last sent audio for the current key and voice; the next reply and the prewarmed
  socket start on it (`startModel()`), and it is cleared when the key, voice, pick or service changes. `check()` uses `startModel()`
  instead of dragging the model back to the pick. RED first: the new `speaker` case reproduced the pinned-pick path and failed with
  «the model that spoke opens the next reply, not the unreachable pick»; all 21 suites green after the fix (`safety` still cannot run
  on Windows, symlink `EPERM`).
  Also in those logs, for the record: 32 `speech_error` entries are Gemini rate limiting (21 on `gemini-3.8-flash-lite-tts`, 11 on
  `gemini-3.8-flash-tts`), which is why Gemini sometimes went silent; `first_audio` on that path is 1.7-3.3 s.
  `gemini-3.8-live` is not a new option to integrate: it is already the Live voice mode (`voicemode.mjs` `DEFAULT_LIVE_MODEL`,
  `live.mjs`, `livebrain.mjs`), the settings here already say `voiceMode: "live"` with `liveVoice: "Sadaltager"`, and the log holds
  one `live_start`. Analysis handed to the user with what switching implies.
- L18: User: «ya lo probe, deja fijado en Fish Audio s2.1-pro-free para que no elija mas modelos. En Gemini no esta tomando el
  microfono en modo live, corrigelo.»
  Fish Audio pinned: the free model is a real pick of its own instead of a hidden fallback. `fish.mjs` `FISH_MODELS` and
  `FISH_CHOICES` now end with `s2.1-pro-free` (`perM: 0`, no price, no promo), `speaker.mjs` walks `chain()` from the pick
  and `retryAfter(m, a, tried)` closes the rules: a free pick retries nothing (it reports), no credit retries the free tier
  at most twice, anything else takes the next model down that hasn't been tried. RED first in `test/speaker.test.mjs`
  ("speaker free pick tests", the pinned-pick case failed asserting a second socket); `test/fish.test.mjs` expects the free
  model at `perM === 0`. The panel says «Sin costo» for it. Commits `4254195`, `849404a`, `626a5d6` (+88/−24 over six
  files); speaker, fish, panelpages, voicemode, about and cp11-12-guide green. The user's own
  `$USERPROFILE/Jarvis/Data/settings.json` was switched to `fishModel: "s2.1-pro-free"`.
  Log evidence for the latency report, same log: `s6` on the free model had its first audio at 7396 ms, and `s7` on
  `gemini-3.8-flash-lite-tts` hit a rate limit; that rate limiting, not streaming, is what makes Gemini sometimes mute.
- Risk: item 3 (speaker.mjs is shared by every provider; what changes is which model a reply starts on, pinned by the new
  free-pick case and the existing provider/prewarm ones).
- L19: Live mic on Windows, root cause: `voice-win`'s `handle()` had no `live_capture`/`live_mode` arm, so the sidecar's
  `{type:'live_capture', on}` and Rust's `{cmd:'live_mode'}` were dropped into `_ => {}`: the call asked for a microphone
  nobody opened. macOS had the whole contract in `voice/main.swift` + `voice/livemic.swift`, and both the Rust bridge and the
  sidecar halves were already wired for it. Ported it: `audio.rs` gains `Sink::live(on)` (a callback sink: no take buffer,
  no resampler, no level events, so device/channel handling and `--test-audio` are reused), new `live.rs` is the twin of
  `livemic.swift` (21 ms frames of 16 kHz s16le mono, hand-rolled `base64`, one `{"type":"pcm","data":…}` per frame, and no
  new dependency), and `main.rs` gains `live_mode` (the chord taps the call and no take starts; the wake word only listens
  while no call has the mic, then emits `live_wake`), `live_capture` (the call's own mic, with the Mac helper's `live_mic`
  error: `permission` when Windows blocks it, `failed` with the system's words otherwise) and `live_mic_error`.
  `sidekick.mjs`'s gate was Mac-only (`const liveTalk = () => MAC && …`), so on Windows the helper was never started with
  Live on: now `canLive(platform)` in `platform.mjs` (macOS and Windows). `livecall.mjs`'s `mic_permission` card no longer
  says macOS. Evidence: `cargo test` 34 passed (the three Windows live cases plus the three `live::` frame/base64 ones, RED
  first), focused suites `livecall`, `voicemode`, `regress-live`, `e2e-live`, `livecutin`, `speaker`, `fish`, `panelpages`,
  `about` green, and a real run of the built helper with a 440 Hz WAV as the mic: capture refused outside Live mode, 148
  frames of exactly 640 bytes (320 samples, 20 ms at 16 kHz) with peak 11999 (the tone went through untouched), and nothing
  but the frame in flight after the call's mic closed. Commits `bce33b6`, `d32d308`, `de21338`.
- Risk: item 3 (a new IPC message pair — `pcm` out, `live_capture` in — now shared by both helpers, and `sidekick.mjs`'s
  `voiceConfig` starts the Windows helper where it used to skip it; pinned by the new live cases and the existing contract
  tests) and item 6 (no automated test covers a real microphone; the WAV run is the closest check here).
- Risk: none (string-only changes; identifiers, IPC, keys, protocols and API parameters preserved). The Fish fix is `Risk: item 3`
  only in the sense that `speaker.mjs` is shared by every provider; the observable contract it changes is which model a reply starts
  on, and that is pinned by the new speaker case plus the existing provider/prewarm cases.

- L20 — «he presionado clasico y en vivo pero ninguno activa el modo live de gemini, ni tampoco se si esta usando 3.8-live»:
  `settings.json` sí tiene `voiceMode: 'live'`, `liveModel: 'gemini-3.8-live'`, `liveVoice: 'Sadaltager'`, así que ni el modo ni el
  modelo eran el problema. Dos causas reales: (1) el helper de Windows cerraba el wake al entrar en Live (`set_live_mode` llamaba
  `stop_wake()` y `stop_audio()`), de modo que ni la frase ni el atajo podían originar una llamada, al contrario que macOS
  (`wakeAllowed = !(liveMode && liveWanted)`); (2) pulsar «En vivo» con el modo ya en `live` no hacía nada visible: la página no
  emite un pick de su propio valor. Arreglado: `set_live_mode` deja el wake escuchando (solo cancela una toma en curso) y el
  micrófono de la llamada releva al del wake una sola vez; `voicemode_live` con Live ya puesto abre/cierra la llamada; cambiar a
  Live lo dice en voz alta y la ayuda del panel lo explica. Tests: `cargo test` 35 verdes en `voice-win`; todas las suites del
  sidecar verdes salvo `safety`, que no corre en Windows (`EPERM` en el symlink).
- L21 — Evidencia de las llamadas: `live_start` aparece seguido de un evento de memoria,
  y desde el siguiente reinicio no hay ni un `live_*`: coincide con el helper que cerraba el wake. `fish_account
  {"ok":true,"model":"s2.1-pro-free"}` en cada arranque: Fish fijo y con cuenta válida.
- L22 — Causa raíz de «recibió señal del micrófono pero no transcribió»: el micrófono real sale a **48 kHz** (medido: 149,8 tramas/s)
  mientras las tramas se declaran `audio/pcm;rate=16000`, porque `Sink::feed` devolvía las muestras del camino live sin pasar por el
  remuestreador. Gemini oía la voz al triple de velocidad: `live_end` con `micSecs: 382`, `turns: 0`. Arreglo: una llamada recibe las
  muestras ya remuestreadas a 16 kHz (`audio.rs`), prueba nueva `a_live_call_gets_16_khz_whatever_the_device_rate` (RED 48 000, GREEN
  16 000). Verificación: micrófono real a 50,0 tramas/s; WAV español a 48 kHz por el helper → tramas → Gemini transcribe «Hola, Jarvis.
  Esto es una prueba de micrófono…» y responde en español. Commit 4f212fe.
- L23 — La API Live no era el problema: con texto responde en español y con voz real a 16 kHz transcribe; el VAD automático cierra el
  turno en cuanto llega silencio después de hablar. La app no registraba `voiceActivity`, que es lo que ocultaba el fallo.
- L24 — «ahora solo funciona el modo en vivo, el clasico no esta funcionando». Causa raíz, medida: el modelo de dictado Parakeet
  (`<app-data>/models/<speech-model>`, 639 MB, descargado el 30/11) ya no estaba en el disco; la carpeta
  `<app-data>/models` había desaparecido entera. Sin modelo, `voice_config` envía `enabled: VOICE_OK && (liveTalk() || (config.voice &&
  voiceReady()))`, y en Clásico ambas ramas son falsas → `stop_voice()` mata el helper: sin helper no hay tecla de hablar ni palabra de
  activación. Prueba: `sidekick-voice.log` termina en la línea 684, justo al cambiar a Clásico, sin un solo `live mode off` después. En Live
  funciona porque `liveTalk()` fuerza `enabled: true` sin necesitar el modelo local.
- L25 — El fallo silencioso se arregla en código: `fetchModelOnStart` (voicemodel.mjs) decide cuándo la app baja el modelo por su cuenta, y
  el sidecar lo aplica al arrancar y al cambiar a Clásico (`ensureVoiceModel`), con una línea hablada y la descarga en vez de una voz
  muerta. Prueba RED: `SyntaxError: no export named 'fetchModelOnStart'`; GREEN: `voice model download tests: passed` y `voice mode tests:
  passed`. Modelo restaurado en disco y verificado con la app.
- L26: Barrido final de inglés en lo que se oye: los motivos de fallo de voz viajan al overlay tal cual (`voiceProblemText` los pega tras
  «La voz no está disponible: …»), así que el usuario oía «Gemini is rate limiting (the free allowance may be used up for now)» y «Could not
  reach Fish Audio». Ahora `fish.mjs` y `gemini.mjs` lanzan sus errores en español («No se pudo conectar con Fish Audio», «Gemini está
  limitando las peticiones (puede que la cuota gratuita esté agotada por ahora)», «Gemini no envió audio», «Fish Audio dejó de enviar audio»,
  «Fish Audio cerró la conexión», «Fish Audio tardó demasiado en conectar», «Fish Audio no pudo terminar de hablar»), con las pruebas de
  `fish`, `gemini` y `speaker` ajustadas al texto nuevo y sin relajar ninguna comprobación. Commit `05cb930`.
- L27: Modelo Parakeet restaurado con el descargador de la propia app (`downloadModel` de voicemodel.mjs, sumas de verificación incluidas):
  670 MB, `ready.json` `{"id":"parakeet-tdt-0.6b-v3-int8","at":"<timestamp>"}`, `isReady(modelDir()) === true`. La app
  reconstruida y relanzada: el helper arranca sin `speech model not downloaded yet`, registra `model ready in 2.4s (8 threads)`,
  `wake: listening` y `wake: heard N words, not the phrase` — el modelo transcribe audio real del micrófono, que es exactamente lo que
  faltaba para que Clásico oyera.
