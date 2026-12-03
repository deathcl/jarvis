// El puente de ida y vuelta con el agente local desde la llamada de Fish (spec S9).
//
// La sesión del SDK de Fish vive en este webview, que sí tiene micrófono; el agente local sigue en el sidecar. Cuando
// Fish llama a `escalar_a_lucy`, el puente pregunta al sidecar con `sidecar_send` y espera la respuesta con el mismo
// `id`. La respuesta llega por `__jarvisHost` con `kind: 'fish_escalate_result'`: su `type` exterior es `ui`, el sobre
// que el shell ya entrega a la página (handle_sidecar en main.rs solo enruta los `type` que conoce), así que aquí se
// mira el `kind` y, por si llega suelto, también el `type`.
//
// Nada más vive aquí: sin DOM y sin UI, para poder probarlo en Node con dobles. Quien pinta el estado de la llamada y
// quien engancha `handle` es host.js.
//
// Dos reglas que el mapa cumple, porque del otro lado puede no llegar nada:
// - Plazo: una respuesta que no llega nunca se resolvería sola. Al vencer `timeoutMs` se rechaza y se limpia: es el
//   único cierre posible cuando el sidecar se cayó a mitad de la tarea.
// - Limpieza: un id se va del mapa en cuanto se resuelve, se rechaza o falla el envío. Una segunda respuesta para el
//   mismo id no hace nada (devuelve false: ya no era de nadie), y un id ajeno tampoco.
//
// API: Jarvis.fishCall.create({ send, timeoutMs }) → { escalate(tarea, contexto), handle(msg), pending }
(() => {
  const R = window.Jarvis;
  const RESULT = 'fish_escalate_result';
  // Más que el plazo del sidecar (110 s, fishbridge.mjs), que al vencer contesta «sigue trabajando»: si aun así no
  // llega nada, el sidecar no está y esta espera tiene que acabar.
  const TIMEOUT_MS = 115_000;
  let calls = 0;

  R.fishCall = {
    create({ send, timeoutMs = TIMEOUT_MS } = {}) {
      if (typeof send !== 'function') throw new Error('hace falta `send`: con qué se habla con el sidecar');
      const waiting = new Map(); // id → { resolve, reject, timer }
      return {
        get pending() { return waiting.size; },
        // Pide la tarea al agente local. Se resuelve con lo que devolvió o se rechaza al vencer el plazo.
        escalate(tarea, contexto) {
          const id = `fish-${++calls}`;
          return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
              waiting.delete(id);
              reject(new Error(`el sidecar no contestó a ${id} en ${timeoutMs} ms`));
            }, timeoutMs);
            waiting.set(id, { resolve, reject, timer });
            try { send({ type: 'fish_escalate', id, tarea, contexto }); }
            catch (e) {
              clearTimeout(timer);
              waiting.delete(id);
              reject(e);
            }
          });
        },
        // Un mensaje de la app. Devuelve true si era la respuesta de una petición de aquí (y ya la resolvió).
        handle(msg) {
          const kind = msg?.kind ?? msg?.type;
          if (kind !== RESULT || msg.id == null) return false;
          const id = String(msg.id), wait = waiting.get(id);
          if (!wait) return false; // ya resuelta, vencida o de otra llamada: no es de nadie
          waiting.delete(id);
          clearTimeout(wait.timer);
          // El sidecar manda un resultado o, si ni eso pudo, un error: los dos cierran la espera.
          if (msg.result === undefined && msg.error !== undefined) wait.reject(new Error(String(msg.error)));
          else wait.resolve(msg.result ?? {});
          return true;
        },
      };
    },
  };
})();
