<div align="center">

<img src="docs/art/jarvis-orb.gif" width="180" alt="JARVIS, un orbe luminoso que ondula al hablar">

<h1>Jarvis</h1>

<p><strong>Habla con tu computadora como con Jarvis.</strong></p>

<p>Ve tu pantalla, señala, dibuja, hace clic y usa herramientas, con tus notas como contexto.</p>

<p>
<img alt="Plataformas" src="https://img.shields.io/badge/macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-escritorio-1f883d?style=flat-square">
<img alt="Modelos" src="https://img.shields.io/badge/Gemini%20%C2%B7%20Claude%20%C2%B7%20ChatGPT%20%C2%B7%20locales-modelos-d97757?style=flat-square">
<img alt="Licencia" src="https://img.shields.io/badge/licencia-AGPL--3.0-0969da?style=flat-square">
</p>

<p>⭐ Dale una estrella · <a href="https://www.skool.com/erictech">Únete a la comunidad →</a></p>

<p>🎤 Charla de DevFest Vancouver 2026: <a href="slides/Gemini%20Live%20Agents.pdf"><strong>Diapositivas originales de Gemini Live Agents (PDF)</strong></a> · <a href="slides/">Carpeta de la presentación</a></p>

<p><a href="#install">Instalación</a> · <a href="#how-it-works">Cómo funciona</a> · <a href="#second-brain">Segundo cerebro</a> · <a href="#models">Modelos</a> · <a href="#safety">Seguridad</a></p>

</div>

<a id="install"></a>

## Instalación

macOS y Linux:

```bash
curl -fsSL https://raw.githubusercontent.com/EricTechPro/jarvis/main/get.sh | bash
```

Windows (PowerShell):

```powershell
curl.exe -fsSL https://raw.githubusercontent.com/EricTechPro/jarvis/main/get.ps1 | powershell -NoProfile -ExecutionPolicy Bypass -Command -
```

Para compilar desde el código fuente:

```bash
git clone https://github.com/EricTechPro/jarvis.git
cd jarvis/showcase/tauri
(cd sidecar && npm ci && npm test)
./build.sh
```

- Requiere Rust, Node.js 22 o posterior y los [requisitos previos de Tauri](https://v2.tauri.app/start/prerequisites/).

<a id="how-it-works"></a>

## Cómo funciona

1. Mantén pulsadas las teclas ⌃ + ⌥ y habla.
2. Jarvis consulta tus notas.
3. Te responde en voz alta.
4. Señala, dibuja o hace clic en la pantalla.

<p align="center"><img src="docs/art/jarvis-shows-you-how.gif" width="49%" alt="Jarvis rodea el botón en el que hay que hacer clic"> <img src="docs/art/jarvis-explains.gif" width="49%" alt="Jarvis dibuja una respuesta en la pantalla"></p>

<a id="second-brain"></a>

## Segundo cerebro

Tu carpeta de notas es la memoria de Jarvis.

```
your-notes/
├── AGENTS.md
├── _context/
│   └── index.md
├── _raw/
├── _research/
├── projects/
│   └── index.md
└── .agents/
```

Ejemplo de instrucciones para `AGENTS.md`:

```md
# AGENTS.md

- Lee primero _context.
- Cita _raw, pero no lo modifiques.
- Guarda los resultados en _research.
```

Cada conversación empieza con tu `AGENTS.md`.

<a id="shortcuts"></a>

## Atajos

| Acción | macOS | Windows y Linux |
| --- | --- | --- |
| Hablar | ⌃ + ⌥ | Ctrl + Alt |
| Resaltar | Mantén ⌃ + ⌘ y dibuja un círculo | — |
| Escribir | ⌥ + ⌘ | Ctrl + Mayús |
| Mostrar | ⌃ + ⌥ + S | Ctrl + Mayús + S |

<a id="models"></a>

## Modelos

| Modelo | Acceso |
| --- | --- |
| Gemini | Clave gratuita en [AI Studio](https://aistudio.google.com/apikey) |
| Claude | Suscripción |
| ChatGPT | Suscripción |
| Local | Ollama o LM Studio |

Los modelos locales necesitan visión, uso de herramientas y **al menos 32 000 tokens de contexto**.

<a id="safety"></a>

## Seguridad

Las acciones de riesgo están desactivadas de forma predeterminada:

```jsonc
// Cambia estos ajustes en el panel. Las reglas fijas no se pueden desactivar.
{
  "allowActions": false, // edición de archivos, comandos y control de aplicaciones
  "skipAllow":    false, // pide confirmación antes de las acciones de riesgo
  "rawReadOnly":  true,  // regla fija: nunca se escribe en _raw
  "telemetry":    false  // regla fija: el desarrollador no recibe datos
}
```

Los datos solo se envían al modelo que elijas. Consulta la [política de privacidad](PRIVACY.md).

<a id="settings"></a>

## Configuración

Copia uno de estos ejemplos en `~/Jarvis/Data/settings.json`: [modo clásico](docs/settings.classic.example.json) o [modo en vivo](docs/settings.live.example.json). Las claves se guardan en el almacén de credenciales del sistema.

---

<a id="credits"></a>

## Créditos

- Basado en [Roamies](https://github.com/KenKaiii/Roamies), de Ken Kai.
- Agente: [gg-framework](https://github.com/KenKaiii/gg-framework), de Ken Kai.
- Modificado por Eric Tech el 22 de noviembre de 2026: nuevo nombre, segundo cerebro y actualización automática desactivada.
- Licencia: [AGPL-3.0](LICENSE). Comparte el código fuente si distribuyes una versión modificada.
- [Avisos de terceros](THIRD_PARTY_NOTICES.md).

<sub>Ilustraciones de Ken Kai. Sin afiliación con Marvel, Disney ni Valve. <a href="https://github.com/EricTechPro/jarvis/issues">Solicitar la retirada de contenido</a>.</sub>

<p align="center"><sub>Creado por Eric Tech</sub></p>
