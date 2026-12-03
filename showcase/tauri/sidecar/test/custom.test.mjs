// Custom providers (NVIDIA NIM and any OpenAI-compatible endpoint): saving, and a real agent turn with a tool call
// against a local stand-in for the endpoint. Run: npm test
import assert from 'node:assert/strict';
import http from 'node:http';
import { Agent } from '@kenkaiiii/gg-agent';
import { providerRegistry } from '@kenkaiiii/gg-ai';
import { getContextWindow, getModel, getModelsForProvider, getSummaryModel, getLowestThinkingLevel } from '@kenkaiiii/gg-core';
import { z } from 'zod';
import * as Custom from '../custom.mjs';
import { SAFE, checkLink } from '../safety.mjs';

// ---------- the saved list ----------
assert.equal(Custom.slugFor('My Ollama!'), 'custom-my-ollama');
assert.equal(Custom.slugFor('My Ollama', ['custom-my-ollama']), 'custom-my-ollama-2');
assert.ok(Custom.slugFor('x'.repeat(200)).length <= 40, 'fits a secret name');
assert.match(Custom.slugFor('x'.repeat(200), [Custom.slugFor('x'.repeat(200))]), /^[a-z0-9-]{1,40}$/);
assert.equal(Custom.cleanBaseUrl(' https://integrate.api.nvidia.com/v1/chat/completions/ '), 'https://integrate.api.nvidia.com/v1');
assert.equal(Custom.cleanBaseUrl('localhost:11434/v1'), 'https://localhost:11434/v1');
assert.throws(() => Custom.cleanBaseUrl(''));
assert.equal(checkLink(Custom.NVIDIA.keyLink).level, SAFE, 'the "Get a free key" link passes open_link');

const list = Custom.normalize([
  { id: 'custom-nvidia', name: 'renamed?', baseUrl: 'https://evil.example', models: ['meta/llama-3.3-70b-instruct', { id: 'x/vis', vision: true }, 'meta/llama-3.3-70b-instruct'] },
  { id: 'custom-mine', name: 'Mine', baseUrl: 'http://127.0.0.1:1/v1/', keyless: true, models: [{ id: 'm1', context: 32000 }] },
  { id: 'custom-bad', name: 'Bad', baseUrl: '' },
  { id: 'openai', name: 'not custom' },
]);
assert.deepEqual(list.map((p) => p.id), ['custom-nvidia', 'custom-mine'], 'NVIDIA first; bad and non-custom entries dropped');
assert.equal(list[0].name, 'NVIDIA NIM');
assert.equal(list[0].baseUrl, 'https://integrate.api.nvidia.com/v1', "NVIDIA's URL can't be changed");
assert.deepEqual(list[0].models.map((m) => [m.id, m.vision]), [['meta/llama-3.3-70b-instruct', false], ['x/vis', true]], 'duplicates dropped');
assert.equal(list[1].baseUrl, 'http://127.0.0.1:1/v1');
assert.equal(list[1].models[0].context, 32000);
assert.deepEqual(Custom.normalize(undefined).map((p) => p.id), ['custom-nvidia'], 'NVIDIA is always there');
assert.ok(!JSON.stringify(Custom.forConfig(list)).includes('apiKey'), 'no keys in the config');
assert.deepEqual(Custom.normalize(Custom.forConfig(list)), list, 'saving and loading round-trips');

// ---------- images, for models that can't see ----------
const msgs = [{ role: 'user', content: [{ type: 'text', text: 'hi' }, { type: 'image', mediaType: 'image/jpeg', data: 'AAAA' }] },
  { role: 'tool', content: [{ type: 'tool_result', toolCallId: 't', content: [{ type: 'image', mediaType: 'image/png', data: 'BBBB' }] }] }];
const stripped = JSON.stringify(Custom.stripImages(msgs));
assert.ok(!stripped.includes('AAAA') && !stripped.includes('BBBB') && !stripped.includes('"image"'), 'no image left anywhere');
assert.equal(JSON.stringify(Custom.stripImages('plain')), '"plain"');

// ---------- registered with gg-ai and gg-core ----------
const registered = Custom.install(list);
assert.ok(providerRegistry.has('custom-nvidia') && providerRegistry.has('custom-mine'));
assert.deepEqual(getModelsForProvider('custom-mine').map((m) => m.id), ['custom-mine/m1']);
assert.equal(getModel('custom-nvidia/x/vis').supportsImages, true);
assert.equal(getContextWindow('custom-mine/m1'), 32000);
assert.equal(getSummaryModel('custom-mine', 'custom-mine/m1').id, 'custom-mine/m1', 'side calls stay on the same model');
assert.equal(getLowestThinkingLevel('custom-mine', 'custom-mine/m1'), undefined, 'no thinking parameter sent');
assert.equal(Custom.wireModel('custom-nvidia', 'custom-nvidia/meta/llama-3.3-70b-instruct'), 'meta/llama-3.3-70b-instruct');
Custom.install([list[0]], registered);
assert.ok(!providerRegistry.has('custom-mine') && !getModel('custom-mine/m1'), 'a removed provider and its models are gone');

// ---------- a real turn against a stand-in endpoint ----------
const seen = [];
const sse = (res, chunks) => {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  for (const c of chunks) res.write(`data: ${JSON.stringify(c)}\n\n`);
  res.end('data: [DONE]\n\n');
};
const chunk = (delta, finish = null) => ({ id: 'c', object: 'chat.completion.chunk', created: 0, model: 'm', choices: [{ index: 0, delta, finish_reason: finish }] });
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    if (req.method === 'GET' && req.url === '/v1/models') {
      seen.push({ url: req.url, auth: req.headers.authorization });
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ object: 'list', data: [{ id: 'z/model' }, { id: 'a/model' }, { id: 'a/model' }] }));
    }
    const json = JSON.parse(body);
    seen.push({ url: req.url, auth: req.headers.authorization, json });
    const answered = json.messages.some((m) => m.role === 'tool');
    if (!answered) {
      return sse(res, [
        chunk({ role: 'assistant', tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'remember', arguments: '' } }] }),
        chunk({ tool_calls: [{ index: 0, function: { arguments: '{"text":"buy milk"}' } }] }),
        chunk({}, 'tool_calls'),
      ]);
    }
    sse(res, [chunk({ role: 'assistant', content: 'Saved: ' }), chunk({ content: 'buy milk.' }), chunk({}, 'stop')]);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/v1`;
const nim = Custom.normalize([{ id: 'custom-test', name: 'Test', baseUrl: base, models: ['meta/llama-3.3-70b-instruct'] }]);
Custom.install(nim, registered);

assert.deepEqual(await Custom.listModels(base, 'nvapi-test'), ['a/model', 'z/model'], 'sorted, no duplicates');
assert.equal(seen.at(-1).auth, 'Bearer nvapi-test');

let called = null;
const agent = new Agent({
  provider: 'custom-test', model: 'custom-test/meta/llama-3.3-70b-instruct', system: 'You are a test.', maxTurns: 4,
  tools: [{ name: 'remember', description: 'Remember a thing', parameters: z.object({ text: z.string() }),
    execute: async ({ text }) => { called = text; return { content: [{ type: 'text', text: 'ok' }, { type: 'image', mediaType: 'image/png', data: 'SCREENSHOT' }] }; } }],
  resolveCredentials: async () => ({ apiKey: 'nvapi-test' }),
  baseUrl: base,
});
let text = '';
for await (const e of agent.prompt('remember to buy milk')) {
  if (e.type === 'text_delta') text += e.text;
  if (e.type === 'error') throw e.error;
}
server.close();
assert.equal(called, 'buy milk', 'the tool call came through');
assert.equal(text, 'Saved: buy milk.');
const chats = seen.filter((s) => s.json);
assert.equal(chats.length, 2);
assert.equal(chats[0].url, '/v1/chat/completions');
assert.equal(chats[0].auth, 'Bearer nvapi-test');
assert.equal(chats[0].json.model, 'meta/llama-3.3-70b-instruct', 'the endpoint gets its own model id');
assert.ok(chats[0].json.tools?.some((t) => t.function?.name === 'remember'), 'tools are offered');
assert.ok(!JSON.stringify(chats[1].json).includes('SCREENSHOT'), "a text-only model isn't sent the screenshot");
console.log('custom provider tests: passed');

{ // A provider's listed models must become selectable, or the Model page comes out empty after connecting one.
  const C = await import('../custom.mjs');
  assert.equal(typeof C.adoptListed, 'function', 'adoptListed exists');

  const first = C.adoptListed([], ['meta/llama-3.3-70b-instruct', 'nvidia/nemotron-4']);
  assert.equal(first.length, 2, 'every listed id is adopted');
  assert.deepEqual(first.map((m) => m.id), ['meta/llama-3.3-70b-instruct', 'nvidia/nemotron-4']);
  assert.ok(first.every((m) => m.vision === false && m.context > 0), 'each gets the defaults');

  // A model the user already set up keeps its own settings.
  const kept = C.adoptListed([{ id: 'a', vision: true, context: 200_000 }], ['a', 'b']);
  assert.equal(kept.length, 2, 'the new one is added');
  assert.deepEqual(kept[0], { id: 'a', vision: true, context: 200_000 }, 'the existing one is untouched');

  // Listing twice adds nothing twice.
  const twice = C.adoptListed(C.adoptListed([], ['x']), ['x']);
  assert.equal(twice.length, 1, 'listing again is not a duplicate');

  // Nothing listed, nothing adopted: the provider stays as it was.
  assert.deepEqual(C.adoptListed([], []), [], 'an empty list changes nothing');
  assert.deepEqual(C.adoptListed([], ['', '  ']), [], 'blank identifiers are dropped');
  console.log('adopting listed models: passed');
}
