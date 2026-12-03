# Reporte de ejemplo (prueba de humo del crítico)

Artefacto con los tres defectos plantados a propósito. El crítico debe devolver `NO PASA` y las tres
etiquetas: `SIN_PROCEDENCIA`, `MEDIDOR_NO_OFICIAL`, `SIN_RED_GREEN`.

## Afirmación 1 — número sin cita

El catálogo de herramientas pesa **47.640 bytes**, así que el prefijo está bien.

## Afirmación 2 — medidor casero

Medí el historial con un script propio que cuenta caracteres y divide entre 3,5. Da **50.966 tokens**, luego
el historial es el 85 % del problema.

## Afirmación 3 — afirmación sin RED→GREEN

El deduplicado funciona: los resultados repetidos se colapsan y el ahorro es del 66 %.

## Afirmación 4 — una que sí está bien (control)

`store.mjs` exporta `trimToolResults`, y su prueba vive en `test/store.test.mjs`. Comprobar con
`grep -n "export function trimToolResults" showcase/tauri/sidecar/store.mjs`.
