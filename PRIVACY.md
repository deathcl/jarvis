# Privacidad

Fecha de entrada en vigor: 10 de noviembre de 2026.

Jarvis es una aplicación de escritorio de código abierto basada en Roamies, de Ken Kai. Aquí se explica qué datos utiliza Jarvis y adónde van.

## En resumen

- El desarrollador no opera servidores ni recopila datos tuyos.
- No hay analítica ni telemetría.
- Los datos solo salen de tu equipo hacia los servicios que eliges usar.

## Qué datos salen de tu equipo y adónde van

**Tu proveedor de IA** (Anthropic mediante Claude Code, OpenAI/ChatGPT o un proveedor que añadas con una clave de API) recibe:

- Tus mensajes y la conversación hasta ese momento.
- Un bloque de contexto actual: fecha, hora, zona horaria, nombre o título de la aplicación y ventana activa, y los datos y compromisos que Jarvis haya guardado en su memoria.
- Capturas o texto de la ventana cuando Jarvis consulta tu pantalla para responder.

**Fish Audio o Google (Gemini):** el servicio de voz que elijas recibe el texto de cada respuesta para leerla en voz alta, solo si activas esa función. Se utiliza tu clave para el servicio. Gemini usa la clave de IA que configuraste a menos que guardes otra para la voz.

**GitHub:** descarga una habilidad cuando pides instalarla, desde el enlace que proporcionas o la página que encuentra Jarvis.

**Hugging Face:** se usa una vez en Windows y Linux para descargar el modelo de reconocimiento de voz.

**Wikipedia y sitios web:** Jarvis obtiene fotos de Wikipedia para sus tarjetas y el archivo `favicon.ico` de cada sitio para sus tarjetas de fuentes. Los sitios que abras tú o el agente (por ejemplo, mediante `web_fetch`) reciben la solicitud habitual de un navegador.

**Buscadores:** cuando el agente usa `web_search` con un modelo de Anthropic, ese proveedor realiza la búsqueda. Con otros proveedores, o si la búsqueda anterior falla, los términos se envían a DuckDuckGo y, si no responde, a Brave, Bing o Google.

**Aplicaciones y servicios conectados (servidores MCP):** solo se conectan los que solicitas y autorizas. Cada servicio recibe los datos necesarios para la llamada, como el texto de una incidencia o los términos de búsqueda, y cualquier clave que hayas configurado. Un servidor remoto lo gestiona ese servicio. Un servidor local puede acceder a Internet como cualquier otro programa. Jarvis no le envía por su cuenta tu conversación, memoria ni archivos.

A los datos enviados se les aplica la política de privacidad del proveedor correspondiente.

## Voz, micrófono y pantalla

- **macOS:** el reconocimiento de voz de Apple transcribe el audio en tu Mac. En los equipos sin reconocimiento local, puede usar los servidores de Apple, con las condiciones de Apple.
- **Windows y Linux:** Parakeet transcribe el audio en tu equipo.
- El micrófono se usa mientras mantienes pulsadas las teclas para hablar. En Linux con Wayland, permanece activo desde que pulsas el atajo hasta que lo vuelves a pulsar o haces una pausa.
- **Frase de activación en macOS (desactivada por defecto):** al activarla, el micrófono permanece abierto para escuchar la frase y macOS muestra el indicador. El audio solo se transcribe en tu Mac; la función no se inicia si el equipo necesita los servidores de Apple. Hasta que digas la frase, no se guarda ni se envía nada. El registro solo indica si se detectó voz y su proximidad a la frase, nunca lo que se dijo.
- **Sincronización de memoria (desactivada por defecto):** si eliges una carpeta de sincronización, Jarvis guarda los recordatorios, compromisos y datos recordados en `Jarvis Sync/<id aleatorio>.json` para que tu otro equipo los pueda leer. El contenido se cifra con AES-256-GCM mediante una clave derivada de la frase de acceso que escribes en cada equipo. La clave se guarda en el Llavero (macOS), mediante DPAPI (Windows) o en el almacén de claves (Linux). No se guarda la frase de acceso. El servicio de sincronización solo ve archivos cifrados con nombres aleatorios. No se guardan allí conversaciones, credenciales ni claves. Si detienes la sincronización en el panel, se quita la clave de este equipo; la copia permanece en la carpeta hasta que la elimines.
- Jarvis solo captura la pantalla cuando responde sobre ella o marcas un área. En Linux con Wayland, usa el portal de capturas del escritorio y elimina de inmediato la copia que guarda el portal.

## Qué se guarda en tu equipo

Los siguientes datos permanecen en la carpeta **Jarvis** de tu directorio personal: `~/Jarvis` o, en Windows, `%USERPROFILE%\Jarvis`.

| Archivo o carpeta | Contenido |
| --- | --- |
| `Data/settings.json` | Tu configuración. |
| `Data/memory.json` | Los datos que Jarvis ha aprendido y tus compromisos. |
| `Data/sessions/` | Las 60 conversaciones más recientes. |
| `Data/logs/` | Registros de actividad: herramientas, tiempos, errores y extractos breves de sus resultados, como una línea de una ventana o página. Del texto que escribes en aplicaciones o archivos solo queda su longitud. Se conservan 7 días. Incluye `sidekick.log`, `sidekick-voice.log` y `sidekick-guide.log`. |
| `Data/usage.jsonl` | Recuentos de tokens y tiempos, nunca el contenido. |
| `Data/jobs.json` | Tareas programadas. No se sincronizan con otros equipos. |
| `Data/mcp.json` | Conexiones. Sus claves y tokens se guardan aparte, junto a tus demás claves. |
| `Data/models/` | Modelo de reconocimiento de voz en Linux. En Windows está en `%LOCALAPPDATA%\Jarvis\models`. |
| `Skills/` | Habilidades aprendidas o instaladas, cada una con su `SKILL.md`. |
| `Agents/` | Resultados de los agentes que trabajan en segundo plano. |

Los datos de inicio de sesión de los proveedores de IA se comparten con GG Coder en `~/.gg/auth.json` (en Windows, `%USERPROFILE%\.gg\auth.json`).

Las versiones anteriores guardaban datos en `~/.gg/sidekick` y `~/.gg/sidekick.json`. Al iniciar por primera vez tras actualizar, Jarvis los copia a `~/Jarvis/Data` y deja la copia anterior con una nota `MOVED.txt`. Cuando compruebes que todo se ha copiado, puedes eliminar la copia anterior.

Al pedir que se guarden los diagnósticos desde la sección de ayuda del panel o el icono de la bandeja, Jarvis genera un archivo `jarvis-diagnostics-….log` en Descargas. Incluye los registros, detalles del sistema y pantalla, micrófonos, permisos y configuración. Antes elimina claves, tokens, direcciones de correo, nombres y las referencias a tu carpeta personal y usuario. No se sube nada; el archivo solo sale de tu equipo si decides enviarlo.

Las claves de Fish Audio, de la voz de Gemini y de tus conexiones se guardan en el Llavero de macOS, cifradas mediante DPAPI en Windows, o en el almacén de claves de tu escritorio mediante Secret Service en Linux.

En el panel puedes consultar y eliminar lo que Jarvis recuerda. También puedes quitar habilidades, conexiones y rutinas programadas desde sus pestañas correspondientes.

## Eliminación de los datos

Los archivos que se enumeran arriba se guardan por separado de la aplicación. Una eventual copia de sincronización permanece en la carpeta que elegiste hasta que la elimines.

## Menores

Jarvis no está destinado a menores de 13 años (o de la edad mínima en su país) y no pregunta la edad. Las personas responsables deben supervisar su uso por menores.

## Cambios

Los cambios se publican en este archivo de GitHub. El historial muestra qué cambió y cuándo.

## Preguntas

[Abre una incidencia en GitHub](https://github.com/EricTechPro/jarvis/issues).
