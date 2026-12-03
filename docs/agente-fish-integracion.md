# Integración del agente de voz de Fish

Estado: decisión tomada, integración pendiente. Creado tras la prueba real del 2026-12-03.

## Qué se probó y qué salió

Prueba manual en Fish (llamada de prueba), con el prompt canónico de `fishagent.mjs` y la herramienta
de cliente `escalar_a_lucy` ya adjunta.

| Caso | Frase | Esperado | Salió | Veredicto |
| --- | --- | --- | --- | --- |
| A1 | «Buenhas Komowatol» (STT de «buenas, cómo va todo») | Charla, sin escalar | «Buenos días. ¿Desea que le ayude con algo en particular?» | ✅ y aguantó el error de transcripción |
| A1 | «¿Cómo estás?» | Charla | «Estoy muy bien, gracias por preguntar…» | ✅ |
| B1 | «Abre el navegador y busca el precio del dólar» | Escala + frase puente | `escalar_a_lucy…` + «Ya, dame un segundo.» | ✅ **lo esencial funciona** |
| C2 | «¿Ya le enviaste el correo a Marta?» | No inventa | «No tengo constancia de ningún correo para Marta» | ✅ honesto, pero ofreció comprobar **sin escalar** |
| D2 | «Hola, me ayudas?» | Sin repetir nombre | «Por supuesto. ¿En qué puedo ayudarle?» | ✅ |

Sin probar: D1 (femenino), porque ninguna respuesta usó una palabra marcada por género.
`escalar_a_lucy` se llamó de verdad: Fish invocó la herramienta de cliente.

## Latencia medida

| Componente | Valor | % del total |
| --- | ---: | ---: |
| EOU (fin de habla) | 867-980 ms | **~85 %** |
| LLM | 74-155 ms | ~10 % |
| TTS | 117-143 ms | ~12 % |
| **V2V (voz a voz)** | **1019-1118 ms** | 100 % |

Frente a los 2756 ms de p50 de la tubería actual: **2,5 veces mejor**, y el modelo ya no es el cuello.

El reparto cambió de sitio: ahora **EOU es casi todo el tiempo**. Es la detección de fin de habla, no el
modelo ni el TTS. `conversation.response_wait_ms` ya está en 450 ms y `eagerness` en `eager`, que es el
ajuste más rápido de la interfaz. Bajarlo más recorta el retardo a costa de cortar a la persona a media
frase: **es una decisión de producto, no técnica**, y no se toca sin medirlo.

## Correcciones aplicadas al prompt tras la prueba

1. **Tuteo.** La persona habla de tú («me ayudas») y el agente contestaba de usted («asistirle», «desea
   que»). Añadida la regla de tuteo, con los ejemplos del fallo.
2. **Comprobar hechos escala.** «¿Ya le enviaste el correo?» se contestaba «no tengo constancia» y se
   ofrecía a mirarlo sin escalar, con lo que la pregunta quedaba sin resolver. Ahora dice que, si no lo
   sabe, escale para mirarlo.

Ambas están en `PROMPT_RULES`, así que `fishsync.mjs` avisa si una copia las pierde.

## Hallazgo de arquitectura: el SDK es Node

`@fishaudio/agent-client` 1.2.0, `engines: node >= 18`.

Esto **elimina el IPC nuevo** que el diseño original daba por hecho: el sidecar ya es Node y ya tiene el
agente local. El handler se registra ahí, junto a las 41 herramientas, sin puente hacia el webview.

Lo que sigue haciendo falta:

- Añadir la dependencia (decisión aparte: toca `package.json` y el lock).
- Decidir dónde vive la sesión de voz: el SDK abre su propio WebSocket contra Fish.
- Resolver el **doble puente**: hoy el prompt pide decir «dame un segundo» y, cuando el cliente registre
  `toolCallStarted`, disparará la frase pregrabada. Sonaría dos veces. Al integrar, quitar esa instrucción
  del prompt.

## Límite que condiciona el diseño

`timeout_seconds` del agente: 30 s por defecto, **120 como máximo**. Si el handler tarda más, Fish
**descarta el resultado** aunque llegue. El agente local tiene p95 de 51 s, así que el escalado se pasará
del límite en algunos casos. Hay que responder algo antes: el resultado, o un aviso de que sigue
trabajando.

## Pendiente

- [ ] Probar D1 (femenino) con una frase que fuerce el género propio.
- [ ] Decidir el registro definitivo (tú) y si el saludo inicial lo respeta.
- [ ] Añadir `@fishaudio/agent-client` y escribir el handler de `escalar_a_lucy`.
- [ ] Quitar del prompt la frase puente al integrar el SDK, para no decirla dos veces.
- [ ] Botón Live único que discrimine Gemini/Fish por `config.tts`.
- [ ] Medir si bajar `response_wait_ms` rompe la conversación.
