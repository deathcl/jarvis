// El agente de voz de Fish: su mensaje de sistema y su herramienta de escalado.
import assert from 'node:assert/strict';
import { SYSTEM_PROMPT, escalateTool, ESCALATE_TOOL, fishPromptProblems, PROMPT_RULES } from '../fishagent.mjs';

{ // El mensaje de sistema: dentro de presupuesto y con todas las reglas que tapan fallos reales.
  assert.ok(SYSTEM_PROMPT.length > 400, 'no es un mensaje vacío');
  const tokens = Math.round(SYSTEM_PROMPT.length / 3.6);
  assert.ok(tokens <= 900, `cabe en un cerebro pequeño (${tokens} tok aprox)`);
  assert.deepEqual(fishPromptProblems(SYSTEM_PROMPT), [], 'no le falta ninguna regla');
  assert.ok(SYSTEM_PROMPT.includes('${customer_name}'), 'usa la variable de Fish para el nombre');
  console.log(`fish agent prompt: passed (${SYSTEM_PROMPT.length} B, ~${tokens} tok)`);
}

{ // Una copia a la que le falta una regla se detecta, con el motivo.
  const broken = SYSTEM_PROMPT.replace(/Eres femenina[^\n]*/, '');
  const problems = fishPromptProblems(broken);
  assert.equal(problems.length, 1, 'una regla menos, un aviso');
  assert.match(problems[0], /femenino/);
  assert.ok(PROMPT_RULES.length >= 5, 'se comprueban las cinco reglas');
  // Vacío: no está completo, y decirlo es el punto.
  assert.equal(fishPromptProblems('').length, PROMPT_RULES.length);
  console.log('fish prompt drift: passed');
}

{ // La declaración de la herramienta: el nombre que la app registrará, y el JSON que Fish acepta.
  assert.equal(ESCALATE_TOOL, 'escalar_a_lucy');
  assert.match(ESCALATE_TOOL, /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/, 'el nombre cumple el patrón de Fish');
  assert.equal(escalateTool.name, ESCALATE_TOOL, 'el handler y la declaración usan el mismo nombre');
  assert.equal(escalateTool.tool_type, 'client');
  assert.equal(escalateTool.parameter_mode, 'strict');
  assert.equal(escalateTool.expects_response, true, 'la app tiene que devolver el resultado');
  assert.ok(escalateTool.timeout_seconds >= 30 && escalateTool.timeout_seconds <= 120, 'dentro del rango de Fish');
  assert.equal(escalateTool.parameters.type, 'object');
  assert.deepEqual(escalateTool.parameters.required, ['tarea'], 'la tarea es obligatoria');
  assert.equal(escalateTool.parameters.additionalProperties, false, 'strict no admite campos de más');
  assert.ok(escalateTool.parameters.properties.tarea.description.includes('palabras exactas'), 'pide las palabras exactas');
  assert.ok(escalateTool.description.length < 600, 'una descripción que quepa en la interfaz');
  console.log('fish client tool: passed');
}
