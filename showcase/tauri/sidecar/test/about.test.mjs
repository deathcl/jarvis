import assert from 'node:assert/strict';
import { aboutJarvis } from '../about.mjs';

// The app's manual for about_jarvis: each platform's own wording, and only the features this copy has.
const base = { name: 'JARVIS', looks: ['JARVIS', 'GlayOS', 'Sarah'], mac: false, linux: false, snap: false, pointer: false, voice: false, hotkeys: false };
const mac = aboutJarvis({ ...base, mac: true, snap: true, pointer: true, voice: true, hotkeys: true, wake: true });
const win = aboutJarvis(base);
const linux = aboutJarvis({ ...base, linux: true, voice: true, wake: true });
assert.match(mac, /aparece en la barra de menús de la parte superior de la pantalla/);
assert.match(mac, /Mostrar a JARVIS, Preguntar a JARVIS…, Preguntar sobre un área…, Detener y Salir de Jarvis/);
assert.match(mac, /aspecto: JARVIS, GlayOS o Sarah/);
assert.match(mac, /Frase de activación: di “Hola Jarvis”/);
assert.match(mac, /Proveedor de voz: Phonon, Fish Audio, Gemini o Supertonic/);
assert.match(mac, /JARVIS_PHONON_DIR/);
assert.match(mac, /Phonon es el proveedor por defecto[^]*elegir la voz y la expresividad en el panel/);
assert.match(mac, /Supertonic también es local/);
for (const t of [mac, win, linux]) assert.doesNotMatch(t, new RegExp(['Voice', 'Studio'].join(''), 'i'));
assert.match(win, /parte inferior derecha de la barra de tareas/);
assert.ok(!/Preguntar sobre un área|Frase de activación|Control por voz|cursor con una flecha pequeña/.test(win), 'features this copy lacks are left out');
assert.match(linux, /extensión AppIndicator/);
assert.match(linux, /Las actualizaciones desde la aplicación están desactivadas/);
assert.match(linux, /Frase de activación: di “Hola Jarvis”/, 'the wake word on Windows and Linux too (#97)');
// The settings pages as the panel names them (Speaking, Listening, Shortcuts, General since the split; Routines is an Abilities tab).
assert.match(mac, /Voz \(Respuestas:[^]*Escucha \(Control por voz[^]*Atajos \([^]*General \(Efectos de sonido/);
assert.match(linux, /Atajos \(copia los comandos/, 'no global keys there: the commands to bind');
for (const t of [mac, win, linux]) assert.ok(!/Comportamiento \(|, Voz \(/.test(t), 'no old page names');
// The Model page's local servers (#63, #66): Ollama, LM Studio and any other server, as the panel names them.
assert.match(win, /Modelo \(.*Ollama y LM Studio tienen las opciones Conectar o Desconectar.*Otro servidor permite Añadir servidor.*modelos pueden ver imágenes/);
for (const t of [mac, win, linux]) {
  assert.match(t, /Guardar diagnósticos/);
  assert.match(t, /github\.com\/EricTechPro\/jarvis/);
  assert.ok(!/\$\{|undefined/.test(t), 'every part is filled in');
}
console.log('about tests: passed');
// Scheduled jobs, skills and connections: one Abilities page with a tab each, and that they're made by asking.
for (const t of [mac, win, linux]) {
  assert.match(t, /Memoria: dos pestañas, Lo que recuerdo[^]*y Compromisos \(/);
  assert.match(t, /Capacidades: tres pestañas: Habilidades \(abre el archivo SKILL.md con Ver[^]*Conexiones \([^]*y Rutinas \(resumen matutino[^]*Aprender habilidades está desactivado en General/);
  assert.ok(!/, (Rutinas|Conexiones) \(/.test(t.slice(t.indexOf('Páginas de configuración'))), 'not settings pages any more');
  assert.match(t, /Tareas programadas: un agente en segundo plano trabaja a las horas indicadas\. Pide a Jarvis que las cree \(schedule_job\)[^]*ejecutar ahora, pausar o reanudar y quitar/);
  assert.match(t, /Conexiones \(aplicaciones y servicios que usas mediante servidores MCP[^]*Conectar una aplicación o pídele a Jarvis que lo conecte/);
}
assert.match(mac, /en el Llavero\. Tareas programadas/);
assert.match(win, /en el almacén de claves de Windows\. Tareas programadas/);
console.log('about (jobs, skills, connections) tests: passed');
