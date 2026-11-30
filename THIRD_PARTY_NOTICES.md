# Avisos de terceros

Roamies se distribuye bajo la licencia [AGPL-3.0](LICENSE). Utiliza los siguientes componentes, cada uno con su propia licencia.

| Componente | Uso | Licencia |
| --- | --- | --- |
| [Tauri](https://tauri.app) 2 (`tauri`, `tauri-build`) y los complementos `tauri-plugin-single-instance` y `tauri-plugin-updater` | Entorno de escritorio. Véase `showcase/tauri/src-tauri/Cargo.toml`. | MIT o Apache-2.0 |
| [Node.js](https://nodejs.org) v24.22.2 | Entorno de ejecución incluido para el proceso auxiliar. Véase `showcase/tauri/sidecar/fetch-node.sh`. | MIT |
| [@kenkaiiii/gg-agent](https://github.com/KenKaiii/gg-framework), gg-ai y gg-core 5.95.0 | Marco de trabajo del agente. | AGPL-3.0-only |
| [zod](https://zod.dev) 4.6.7 | Validación de esquemas en el proceso auxiliar. | MIT |
| [@anthropic-ai/claude-agent-sdk](https://www.npmjs.com/package/@anthropic-ai/claude-agent-sdk) 0.3.318 | Inicio de sesión con Claude. | Propietaria (no es de código abierto). Aviso original: “© Anthropic PBC. All rights reserved. Use is subject to the Legal Agreements outlined here: https://code.claude.com/docs/en/legal-and-compliance.” |
| Claude Code | Se descarga al iniciar sesión con Claude; no está incluido. | Condiciones de Anthropic |
| Fuentes [Doto](https://github.com/oliverlalan/Doto), [Martian Mono](https://github.com/evilmartians/mono) y [Readex Pro](https://github.com/ThomasJockin/readexpro) (caracteres árabes) | Texto de la aplicación. | SIL Open Font License 1.1. Los textos de licencia están en `showcase/onboarding/fonts/`. |
| Países a escala 1:110m de [Natural Earth](https://www.naturalearthdata.com) | Contornos para las tarjetas de mapa (`showcase/jarvis/world.js`) y nombres de países (`showcase/tauri/sidecar/countries.mjs`). | Dominio público |
| [NVIDIA Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3), [exportación ONNX de istupakov](https://huggingface.co/istupakov/parakeet-tdt-0.6b-v3-onnx) | Modelo de reconocimiento de voz de Windows y Linux. Se descarga durante la configuración; no está incluido. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Bibliotecas de ejecución de Microsoft Visual C++ (`msvcp140.dll`, `msvcp140_1.dll`, `vcruntime140.dll`, `vcruntime140_1.dll`) | Se instalan junto a los componentes auxiliares de Windows. | Condiciones del código redistribuible de Microsoft Visual Studio |
| [parakeet-rs](https://github.com/altunenes/parakeet-rs) 0.4.3 | Ejecuta el modelo de voz en el proceso de reconocimiento. | MIT o Apache-2.0 |

## Lista completa de dependencias

La tabla recoge los componentes principales. Para consultar todas las dependencias, incluidas las indirectas:

```bash
cd showcase/tauri/sidecar && npm ls --all
cd showcase/tauri/src-tauri && cargo tree
cd showcase/tauri/src-tauri/voice-win && cargo tree
```
