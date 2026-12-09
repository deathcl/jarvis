# Vía de voz propia para Fish y botón de llamada

Feature: el modo Live gana un segundo transporte (el agente de Fish) y una indicación visible de si la
llamada está abierta, porque Fish cobra por minuto.

## Specs

S1. Con `voiceMode: live` y `tts: fish`, el atajo de hablar abre una sesión del agente de Fish
    (`openFishVoice`, ya existe en `fishvoice.mjs`) en lugar del cerebro de Gemini. Con `tts: gemini`
    sigue siendo Gemini Live. Con `voiceMode: classic` no cambia nada.

S2. Fish **no** se enchufa como cerebro de `createLiveCall`: `livecall.mjs` alimenta el cerebro con audio
    empujado (`brain.pushAudio`) y el SDK de Fish captura el micrófono él mismo. Son dos dueños del
    micrófono. Fish es una vía paralela con su propio ciclo de vida.

S3. La UI muestra el estado de la llamada de forma inequívoca: **verde = cerrada** (pulsar abre),
    **rojo = abierta** (pulsar cuelga). Aplica a Gemini y a Fish por igual: es la misma llamada aunque
    cambie el transporte.

S4. El estado se deriva de una única fuente de verdad por llamada, no de lo que la UI crea. Si la sesión
    muere por su cuenta (red, error del proveedor, timeout), el indicador pasa a rojo→verde sin que el
    usuario pulse nada. Nadie debe creer que sigue en llamada cuando ya no lo está, porque cobra por minuto.

S5. No se puede abrir una segunda sesión mientras haya una abierta. Pulsar el botón en rojo siempre
    cuelga, nunca abre otra.

S6. Al colgar, `openFishVoice(...).end()` se llama exactamente una vez, también cuando el cierre viene de
    un error o del fin del proceso. Una sesión huérfana sigue facturando.

S7. Todo cambio de estado se registra en el log diario (`fish_voice_*` ya existen; el nuevo estado se
    registra con el mismo estilo), para poder auditar minutos facturados contra el log.

## Tasks

- T1 (S1, S2): el despacho del atajo y del botón elige transporte; Fish abre `openFishVoice` y se cierra
  con su `end()`. Gemini no cambia. `npm test` en `showcase/tauri/sidecar` en verde salvo
  `safety.test.mjs` (EPERM de symlink preexistente en Windows).
- T2 (S3, S4, S5): el indicador verde/rojo en la UI, con el estado tomado del ciclo de vida real de la
  llamada, incluido el cierre por error.
- T3 (S6, S7): un único cierre idempotente y la línea de log por transición.

## Log

L1 (usuario): «Yo creo que al modo live tanto de gemini como ahora de fish le falta un boton que indique
el inicio de la llamada (verde) y para colgar la llamada (rojo), es importante esto porque cobran por
minuto entonces es clave saber si la sesion por algun motivo sigue abierta o si esta cerrada.»

L2 (usuario): «A. confirmo via propia» — Fish no es cerebro de `createLiveCall`, es vía paralela.

## Corrección (L3): el SDK corre en el webview, no en el sidecar

L3 (padre): la spec original suponía que `@fishaudio/agent-client` podía abrir la sesión desde el sidecar.
Falso, verificado: sus métodos públicos son `sendUserMessage`, `sendUserActivity`, `interrupt`,
`setMicMuted`, `setInputDevice`, `setOutputDevice`, `startAudio`, `end`; captura el micrófono con
`createMediaStreamSource(stream)` y `livekit-client` (WebRTC). `engines: node >= 18` declara
compatibilidad de empaquetado, **no** que use APIs de Node. En el sidecar no hay `navigator.mediaDevices`.

S8 (sustituye al medio de S2). La sesión del SDK de Fish vive en el webview, que sí tiene micrófono.
El agente local sigue en el sidecar. El puente es el que ya existe: el webview manda con
`sidecar_send` y recibe por `__jarvisHost` (host.js:8).

S9. El puente es petición/respuesta correlacionada: el handler de `escalar_a_lucy` manda
`{ type: 'fish_escalate', id, tarea, contexto }` y espera la respuesta `{ type: 'fish_escalate_result',
id, result }`. Un id que no llega no se resuelve nunca: hace falta plazo y limpieza del mapa.

S10. Lo que ya existe se conserva: `fishbridge.mjs` (handler, recorte de resultado, plazo) se registra
igual, solo cambia quién lo instala. `fishagent.mjs` y `fishsync.mjs` no se tocan.

## Capa C (L5): el agente local toma el turno cuando el tema se hunde

L5 (usuario): «la C de todas maneras, es lo que se pidió». Fish atiende charla y escalado simple; cuando el
tema se pone profundo, el agente local toma el turno **y habla él**.

S11. Reparto de turnos. Fish sigue siendo el portero para charla, confirmaciones y preguntas simples. El
     agente local toma el turno cuando hay que ejecutar algo en el computador o cuando el tema necesita su
     contexto completo (historial, hechos guardados, 41 herramientas).

S12. Quien habla. En un turno tomado por el agente local, la respuesta la dice **la voz local** (el camino
     de `speaker.mjs`), no Fish. Fish no la repite: el turno es del agente local de principio a fin.

S13. Sin bucle de audio. Durante el turno local, Fish **no puede oír**: su micrófono queda silenciado
     (`setMicMuted(true)`) y su salida a volumen 0. Si Fish siguiera oyendo su propia voz por el altavoz,
     contestaría a sí mismo. Al terminar el turno se restaura exactamente el estado anterior (mute y volumen).

S14. La frase puente no se duplica. Al iniciar un turno local ya suena la frase pregrabada; Fish no dice
     nada más en ese turno (ya está en el prompt) y el agente local no saluda.

S15. Vuelta al portero. Cuando el turno local termina, Fish recupera el micrófono y el volumen, y sigue la
     conversación. El resultado del turno local entra en el historial del agente local (ya ocurre) y en el
     contexto de Fish en la siguiente sesión (S4 de la capa anterior).

S16. Si el turno local falla o se pasa del plazo, se restaura el estado de Fish **igual** (mute y volumen),
     aunque el turno no haya producido respuesta. Un fallo no puede dejar a la persona muda en una llamada.

S17. La UI distingue quién habla: mientras el agente local tiene el turno, el indicador no puede sugerir que
     Fish escucha. Al menos, no debe mostrar «escuchando» mientras el micrófono está silenciado.

## Correcciones tras la revisión de puerta (L6)

El crítico tumbó tres supuestos de S12-S14 y uno de S13. Verificado a mano por el padre:

L6.1 `session.getOutputVolume()` **no** devuelve la ganancia configurada: en `dist/index.js:739` devuelve
     `_outputAnalyser.getVolume()`, el nivel RMS de la señal, mientras `setOutputVolume` escribe en
     `_output` (`:736`). Leerlo para restaurar corrompe el estado. **La ganancia se rastrea en nuestro
     envoltorio**, que es el único que la fija.
L6.2 `fishRun` usa `enqueue(pedido, { silent: true })` (`sidekick.mjs:1581`), así que la voz local **no
     habla**: contradice S12 tal como estaba. En la capa C el turno local debe sonar (`silent: false`) y
     el que calla es Fish.
L6.3 `window.Jarvis.speech.beat` **no existe**: solo hay `Jarvis.voiceOut` (`voice-out.js:71`). `say()`
     devolvía `false` siempre, así que la frase puente **nunca ha sonado desde la página**. Se agrava
     porque el prompt ya no la dice (L4): hoy no hay frase puente en ningún sitio. La sirve el sidecar,
     que es quien tiene `speaker.mjs`, no la página.

S18 (sustituye el mecanismo de S13). Silenciar Fish es `setMicMuted(true)` (existe, `index.d.ts:277`) y
     su salida a 0 con `setOutputVolume(0)`. El valor previo se guarda en el envoltorio, no se lee del SDK.
     La restauración va en `finally`: éxito, error y plazo.
S19 (sustituye S14). La frase puente la toca el **sidecar** al arrancar el escalado (`onStart`), con el
     mismo `speaker` que ya la tiene: `speech.start()` + `beat()` + `end()`. La página no la pide.
S20. Un turno local que falla deja a Fish restaurado y **con la palabra**: si el agente local no produce
     texto, Fish dice algo corto en vez de dejar silencio.
