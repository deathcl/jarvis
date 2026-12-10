# Optimización de payload: prompt y herramientas

Reducir los bytes que viajan en cada turno para bajar el tiempo hasta el primer token.
Medido en la app real (`turn_metrics` en `Jarvis/Data/logs`), no estimado.

## Specs

S1. El prefijo fijo de cada turno (prompt de sistema + herramientas) medía, antes de este trabajo:
`sistema 19.771 B · herramientas 33.563 B (25 tools)`. `cacheRead` fue 15.360 y 24.192 en dos turnos
consecutivos, así que ese prefijo se reenvía entero cada turno y domina el tiempo hasta el primer token
(`front_first_token` 2.108 ms y 1.995 ms).

S2. `draw` sola pesa **18.057 B = 69 % del payload de un turno hablado** (26.197 B con 15 herramientas):
descripción 7.481 B + esquema JSON 10.473 B. Las otras 14 herramientas juntas pesan 8.140 B.

S3. El esquema de `draw` son 9.712 B de unión de variantes de `marks` y **no contiene ni un campo
`description`**: todo su peso es estructura. Su poda exige cambiar la validación, así que no entra aquí.

S4. Se optimiza prosa, no estructura: descripciones de herramientas y prompt de sistema. La validación
del esquema no se toca en este trabajo.

S5. Ninguna capacidad puede perderse. Toda palabra clave que hoy aparece en una descripción (nombre de
marca, tipo de tarjeta, valor de `tone`, acción, límite) debe seguir apareciendo después.

S6. El resultado se mide con `measure-payload.mjs` antes y después, y las dos cifras se reportan.

## Tasks

- T1 · S2, S4, S5 · inline · comprimir la descripción de `draw` de 7.481 B a ≤ 4.500 B sin perder ninguna palabra clave.
- T2 · S2, S4, S5 · inline · comprimir `remember_commitment` (1.361 B) y las descripciones de más de 400 B.
- T3 · S1, S4 · inline · comprimir el prompt de sistema (19.771 B) sin perder ninguna instrucción de comportamiento.
- T4 · S6 · inline · medir antes/después y pasar la suite completa.

## Log

L1. «Ahora falta sacarle la maxima velocidad al modelo optimizando lo que mas se pueda los prompts y payloads de herramientas.»

L2. Verificación de T3: se capturó la petición HTTP del primer turno del sidecar real en Windows con perfil temporal, modo clásico, respuestas de texto, apariencia predeterminada, sin `hands`, segundo cerebro ni apéndice. El proveedor local de prueba (`custom-medicion/m`) recibió 24 herramientas. No se usó el perfil personal de Lucy ni se midió la latencia del modelo.

| Componente del mensaje de sistema capturado | Bytes UTF-8 |
| --- | ---: |
| `stablePrompt()` | 15.366 |
| Salto de línea + `RESPONSE_LANGUAGE` | 1 + 134 |
| `secondBrainBlock` / `appendixBlock` | 0 / 0 |
| **`system()` completo** | **15.501** |

Se separó el bloque estable por el sufijo literal de idioma de `showcase/tauri/sidecar/lite.mjs:4`, según el ensamblaje de `showcase/tauri/sidecar/sidekick.mjs:966`. La longitud del mensaje recibido coincidió con `turn_metrics`: **15.487 unidades UTF-16**, no bytes. A 3,6 B/token, el bloque estable son unos 4.268 tokens y el sistema completo, unos 4.306. El bloque estable queda 1.451 B por debajo de la referencia de 16.817 B y 7.032 B por debajo de la medición anterior de 22.398 B. No consta que los perfiles históricos fueran idénticos; esas diferencias no aíslan el efecto de editar la prosa.

L3. T1 tiene un objetivo independiente: la descripción de `draw` quedó en 4.770 B en el [catálogo verificado](../../docs/prompts-herramientas.md#herramientas-por-tamaño), 270 B por encima del límite de 4.500 B. Los 10.473 B del esquema no cuentan para ese límite.

L4. «continua con draw». T1 cumple el límite: la descripción de Windows pasó de 4.770 a 4.372 B UTF-8 (−398 B). Con el aviso adicional de Wayland son 4.493 B. El esquema JSON compacto conserva sus 10.473 B y su SHA-256 `a2269361c85c48b5686ca3471994679b482961feeff44ce71bfd893e37deaa57`. En el catálogo del escritorio, el turno con dibujo pasó de 30.537 a 30.139 B; el turno sin dibujo sigue en 15.207 B. Por separado, `node measure-payload.mjs` mide en su subconjunto 23.158 → 22.760 unidades UTF-16 con dibujo y 7.832 → 7.832 sin él.

Verificación final en Windows: pasaron los 122 archivos de prueba del sidecar ejecutados (0 fallos, código de salida 0). Solo se excluyó `safety.test.mjs`, según la regla del proyecto para Windows.

L5. «1 y luego 2». El arreglo del medidor (`39c412a`) conserva las cifras históricas de L4, pero corrige la unidad y el subtotal: el subconjunto con dibujo mide **22.766 B UTF-8 = 14.932 de `draw` + 7.834 de las otras 14 herramientas**. No es el cuerpo completo de una petición.

L6. A/B en Windows con la petición escrita «dibújame un diagrama del motor». A usa la descripción anterior a `0919244`; B, la recortada. Mismo modelo (`deepseek-flash`), esfuerzo `low`, hora mostrada al modelo, perfil sintético vacío y 25 herramientas. Se comprobó la primera petición serializada de cada variante sin red antes de hacer inferencia. Al retirar solo `draw.description` los cuerpos dieron el mismo SHA-256 (`dc7bea8b16295d7ee2e0759147eff9a99a5e52028702401c089b21e0eae67261`). La descripción pasó de 4.770 a 4.372 B UTF-8; el **cuerpo completo inicial, de 46.833 a 46.435 B UTF-8**: 398 B menos (0,85 %). No es una medición del tráfico total del turno.

| Turno | Variante | `front_first_token` (ms) | Primer evento entre texto y herramienta | Primera petición: `in` / `cacheRead` (tokens) | Segmentos de dibujo emitidos |
| ---: | :---: | ---: | --- | ---: | ---: |
| 1 | A | 10.400 | `draw` | 169 / 13.440 | 1 |
| 2 | B | 4.633 | texto | 209 / 13.312 | 1 |
| 3 | B | 2.721 | texto | 209 / 13.312 | 1 |
| 4 | A | 5.745 | texto | 169 / 13.440 | 2 |
| 5 | A | 3.361 | texto | 169 / 13.440 | 2 |
| 6 | B | 2.738 | texto | 209 / 13.312 | 1 |

La mediana de los tres turnos por variante fue **5.745 ms en A y 2.738 ms en B**. Solo entre los turnos que dieron texto primero: **4.553 ms en A (n=2) y 2.738 ms en B (n=3)**. En el primer turno A hubo dos llamadas a `draw` antes del primer texto. `front_first_token` mide desde el inicio del turno hasta el primer texto, no hasta el primer byte HTTP. Todas las primeras peticiones tuvieron caché caliente y `cacheWrite=0`, pero no el mismo número de tokens en caché. Con tan pocas muestras y recorridos distintos, la mediana menor de B no demuestra que ahorrar 398 B causara la mejora.

Los seis turnos emitieron al menos un diagrama del motor, según sus eventos `draw`; dos turnos A emitieron además un diagrama de flujo. En el último B, «Motor de cuatro tiempos · un cilindro» contiene cilindro, bujía, pistón, biela y cigüeñal. Los acuses del ensayo de latencia fueron simulados: estos eventos prueban lo que el sidecar envió al visor, no lo que apareció en la ventana nativa.

**Comprobación visual independiente.** Se reprodujo el evento del turno 6, sin editarlo ni volver a consultar al modelo, en `Jarvis.ink.play()` de `showcase/desktop.html`. En la pestaña se vio el motor con las etiquetas «Cilindro», «Biela» y «Cigüeñal»; el propio visor emitió `draw_started` y `draw_done`. Esto verifica el renderizado web de esa respuesta, no el recorrido completo por la ventana Tauri. La superposición de Windows está excluida de capturas por diseño y no había un escritorio de pruebas disponible para observarla directamente. No se capturó el escritorio personal.

L7. «veamos pruebas con la latencia entonces, lanza la app». Repetición del A/B con la caché igualada. Para separar el efecto de los 398 B del historial de caché, cada turno envió un nonce propio idéntico en ambas variantes y contrabalanceado en orden `ABBABAABBAABABBA` (8 + 8). El nonce solo entra en la primera petición del turno: después de una llamada a herramienta el último mensaje es el resultado, y añadirlo ahí rompía el bucle (un turno falló con `E20` y quedó fuera). En las 16 primeras peticiones reales, el cuerpo normalizado —sin nonce y sin `draw.description`— dio el mismo SHA-256 por turno, así que la única diferencia entre variantes siguió siendo la descripción.

| Turno | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 |
| :--- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| Variante | A | B | B | A | B | A | A | B | B | A | A | B | A | B | B | A |
| `front_first_token` (ms) | 1.985 | 7.161 | 3.754 | 7.054 | 5.769 | 6.220 | 4.245 | 6.940 | 2.696 | 2.075 | 3.217 | 3.432 | 6.973 | 6.629 | 3.497 | 3.969 |

Mediana **4.107 ms en A y 4.761,5 ms en B**: la variante recortada fue **654,5 ms más lenta**, en la dirección contraria a L6. Las medias fueron 4.467 y 4.985 ms y los rangos 1.985–7.054 y 2.696–7.161 ms, con solapamiento casi completo. Una prueba de permutación sobre la diferencia de medianas (20.000 remuestreos) da p ≈ 0,95: estas 16 muestras no sostienen ninguna diferencia. La descomposición temporal lo explica: la mediana desde la petición hasta el primer texto (4.092 ms en A, 4.747 ms en B) coincide con la del turno completo, es decir, prácticamente todo el tiempo transcurre esperando la generación después de las cabeceras HTTP.

Conclusión: los 398 B son reales en la definición y en el cuerpo inicial, pero **no producen un cambio de latencia medible**. La ventaja de L6 fue un artefacto de la caché y del orden, no del recorte. Este ensayo tiene 16 muestras y ~2 s de dispersión; descarta efectos grandes y deja sin resolver diferencias por debajo de ese ruido.

Los archivos del ensayo (`trial-*`, `results2.jsonl`, `rows2.jsonl`, `norm.jsonl`) vivían en el directorio temporal y la limpieza del sistema los eliminó después de la corrida. Las cifras de esta nota salen de la salida del propio ensayo, y la tabla se comprobó recomputando medianas, medias, rangos y la prueba de permutación sobre sus 16 valores.

**Lanzamiento aislado de la app.** `target/debug` quedó reconstruido con `bash ./build.sh dev` y su `sidecar/sidekick.mjs` contiene la descripción B (`tools.mjs` y el bundle, verificados por texto). Jarvis arrancó con `JARVIS_DATA_DIR` temporal y perfil sintético: `v0.2.12`, `deepseek-flash`, 24 herramientas y registro del día dentro del directorio temporal. La ventana de configuración se capturó sin datos personales; la superposición a pantalla completa salió negra, como se espera de `WDA_EXCLUDEFROMCAPTURE`. La app reescribió `settings.json` con los valores de fábrica en un arranque intermedio (`openai`/`gpt-6-luna`, onboarding pendiente); se restauró el perfil sintético y se confirmó en el registro el arranque con `deepseek-flash`. Por eso la observación de esta nota es de arranque y panel, no de un turno escrito en la ventana nativa.

**Límite del aislamiento: `JARVIS_DATA_DIR` no cubre el webview.** `datadir.mjs` desvía la carpeta de datos del sidecar, pero el almacenamiento del panel vive en `%LOCALAPPDATA%\com.erictech.jarvis\EBWebView`, indexado por el identificador de Tauri (`tauri.conf.json`) y no por esa variable. En la corrida, ese directorio se escribió a las 11:18, el mismo minuto en que cambió el `settings.json` temporal, y el perfil temporal terminó con `size:"small"` y `replies:"voice"` —los dos valores del perfil real— mientras `voice` seguía en `false`, que era el valor fijado a mano. Es decir: las preferencias de interfaz del perfil personal se colaron en el perfil sintético. Los datos del sidecar (memoria, chats, registro) sí quedaron aislados; lo que no queda aislado es el estado de interfaz. Un ensayo que necesite aislamiento completo debe redirigir también el almacenamiento del webview, con un directorio de usuario propio o un identificador distinto. Cerrar con `Stop-Process -Name jarvis -Force` alcanza además a cualquier instancia abierta, no solo a la del ensayo.

Al iniciar este entregable, la rama acumulaba 85 commits desde `origin/main` y 16.015 líneas de cambios sin archivos de bloqueo (13.271 inserciones + 2.744 eliminaciones). El arreglo del medidor y los resultados del ensayo quedan en commits separados.
