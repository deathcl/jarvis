# Política de seguridad

Jarvis lee las claves de API y los tokens de OAuth de tu proveedor de IA en tu equipo (`~/.gg/auth.json`). Ejecuta un agente local que puede capturar la pantalla y leer ventanas y archivos. Si habilitas las acciones correspondientes, también puede hacer clic y escribir en otras aplicaciones, modificar archivos y ejecutar comandos. Nos tomamos en serio los avisos de seguridad.

## Versiones compatibles

Solo la [última versión de GitHub](https://github.com/EricTechPro/jarvis/releases/latest) recibe correcciones de seguridad.

## Cómo notificar una vulnerabilidad

**No abras una incidencia pública.** Envía el aviso de forma privada mediante los [avisos de seguridad de GitHub](https://github.com/EricTechPro/jarvis/security/advisories/new).

Incluye:

- Qué puede hacer un atacante y qué necesita para hacerlo, como una página maliciosa, un archivo abierto por el usuario o acceso local.
- Pasos para reproducir el problema o una prueba de concepto.
- La versión y el sistema operativo afectados.

Recibirás confirmación en un plazo de 7 días. Una vez publicada la corrección, el aviso te atribuirá el hallazgo, salvo que prefieras mantener el anonimato.

## Incluido

- El proceso auxiliar del agente y sus herramientas: acceso a archivos, comandos, capturas de pantalla y control de aplicaciones.
- Los controles de seguridad para modificar archivos y ejecutar comandos.
- El entorno de escritorio de Tauri y sus comandos.
- Los procesos auxiliares de voz y control de aplicaciones en macOS.
- Los archivos de memoria, configuración y sesiones en `~/Jarvis/Data/`.

## No incluido

- Que un modelo de IA haga algo que le pediste o que tu configuración permite.
- Ataques que requieran una cuenta o un equipo previamente comprometidos.
