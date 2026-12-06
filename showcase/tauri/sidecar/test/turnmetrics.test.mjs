// TurnMetrics: the per-turn line (TTFA and friends) and the byte split of what a request carries.
import assert from 'node:assert/strict';

const M = await import('../turnmetrics.mjs');

{ // The byte split: each part counted where it belongs, screenshots at the budget's price.
  const msgs = [
    { role: 'user', content: 'hola' },
    { role: 'assistant', content: 'buenas' },
    { role: 'tool', content: [{ type: 'tool_result', toolCallId: 'a', content: 'x'.repeat(100) }] },
    { role: 'user', content: [{ type: 'text', text: 'mira' }, { type: 'image', source: 'data' }] },
    { role: 'assistant', content: [{ type: 'tool_call', id: 'a', name: 'run_command', args: { command: 'ls' } }] },
  ];
  const b = M.breakdown(msgs, { system: 'sys', toolsBytes: 1000, toolsCount: 29 });
  assert.equal(b.bytes.system, 3, 'the system prompt is its own line');
  assert.equal(b.bytes.tools, 1000, 'tools are counted as serialised');
  assert.equal(b.toolsCount, 29);
  assert.equal(b.bytes.user, 'hola'.length + 'mira'.length, 'user text, not the image bytes');
  assert.equal(b.bytes.assistant, 'buenas'.length + JSON.stringify({ command: 'ls' }).length, 'assistant text and tool args');
  assert.equal(b.bytes.tool, 100, 'tool results by their content');
  assert.equal(b.bytes.images, M.IMAGE_BYTES, 'the screenshot is its own line, at the budget price');
  assert.equal(b.totalBytes, b.bytes.system + b.bytes.tools + b.bytes.user + b.bytes.assistant + b.bytes.tool + b.bytes.images, 'the total is the sum of every line');
  assert.equal(b.approxTokens, Math.round(b.totalBytes / M.BYTES_PER_TOKEN));

  const empty = M.breakdown([], {});
  assert.equal(empty.totalBytes, 0);
  assert.equal(M.breakdown(null, null).bytes.user, 0, 'nothing at all is safe');
  console.log('breakdown: passed');
}

{ // One turn: marks keep the first moment, and the line carries the labels the plan names.
  const lines = [];
  let clock = 1000;
  const tm = M.createTurnMetrics({ log: (kind, data) => lines.push({ kind, ...data }), now: () => clock });
  assert.equal(tm.end(), null, 'no turn started means no line');
  assert.equal(tm.active, false);

  tm.start(7, { model: 'deepseek-flash' });
  assert.equal(tm.active, true);
  clock = 1200; tm.mark('first_token');
  clock = 1300; tm.mark('first_token'); // a second token does not move it
  clock = 1500; tm.mark('first_sentence_ready');
  clock = 2800; tm.mark('fish_first_audio');
  clock = 3000;
  const row = tm.end({ in: 64635, out: 105 });

  assert.equal(lines.length, 1, 'exactly one line per turn');
  assert.equal(lines[0].kind, 'turn_metrics');
  assert.equal(row.turn, 7);
  assert.equal(row.stt_end, 0);
  // El esfuerzo y si el turno se habló viajan en la línea: sin ellos no hay forma de comprobar que un turno hablado
  // piensa menos que uno escrito, ni de comparar dos latencias sabiendo qué se envió en cada una.
  assert.equal(row.in, 64635, 'lo que pasa end() llega a la línea');
  assert.equal(row.out, 105);
  assert.equal(row.front_first_token, 200, 'from the turn start');
  assert.equal(row.first_sentence_ready, 500);
  assert.equal(row.fish_first_audio, 1800);
  assert.equal(row.ttfa, 1800, 'TTFA is silence until the first sound');
  assert.equal(row.agent_total, 2000);
  assert.equal(row.escalated, false, 'no porter yet, so nothing escalated');
  assert.equal(row.in, 64635, 'the provider total rides along');
  assert.equal(tm.active, false, 'a finished turn is cleared');
  assert.equal(tm.end(), null, 'and cannot be ended twice');
  console.log('turn metrics: passed');
}

{ // A turn with nothing spoken reports no TTFA rather than zero, which would read as instant.
  const lines = [];
  const tm = M.createTurnMetrics({ log: (k, d) => lines.push(d), now: () => 5 });
  tm.start(1);
  const row = tm.end();
  assert.equal(row.ttfa, null, 'no audio means no time to it');
  assert.equal(row.front_first_token, null);
  assert.equal(row.agent_total, 0);
  assert.equal(tm.since('fish_first_audio'), null);
  console.log('turn metrics without voice: passed');
}
