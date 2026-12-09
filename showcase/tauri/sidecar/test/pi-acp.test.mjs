import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PassThrough, Writable } from 'node:stream';
import { makePiAcpTool, promptPiAcp } from '../pi-acp.mjs';

const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'jarvis-pi-test-')));
const cwd = path.join(root, 'workspace'), sdk = path.join(root, 'sdk'), profile = path.join(root, 'profile');
const env = { JARVIS_PI_ACP_WORKSPACE: cwd, JARVIS_PI_ACP_SDK: sdk, JARVIS_PI_ACP_PROFILE: profile };
const input = { prompt: 'Short harmless question' };
let passed = 0;
async function test(label, fn) {
  await fn();
  passed++;
  console.log(`Pi ACP: ${label}: passed`);
}

function fake(mode = 'success') {
  const calls = [], state = { calls, started: 0, killed: 0, closed: 0 };
  let waiting;
  state.atPrompt = new Promise((resolve) => { waiting = resolve; });
  state.spawnWorker = (exe, args, opts) => {
    state.started++;
    assert.equal(exe, process.execPath);
    assert.match(args[0], /pi-acp-worker\.mjs$/);
    assert.deepEqual(args.slice(1), [sdk, profile]);
    assert.equal(opts.cwd, cwd);
    assert.equal(opts.shell, false);
    assert.deepEqual(opts.stdio, ['pipe', 'pipe', 'ignore']);
    assert.equal(opts.env.PATH, undefined);
    assert.equal(opts.env.NODE_OPTIONS, undefined);
    const child = new EventEmitter();
    const close = () => setImmediate(() => { state.closed++; child.emit('close'); });
    child.stdout = new PassThrough();
    child.kill = (signal) => {
      assert.equal(signal, 'SIGKILL');
      state.killed++;
      close();
      return true;
    };
    const send = (m) => child.stdout.write(Buffer.from(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n'));
    const update = (sessionId, sessionUpdate, text) => send({ method: 'session/update', params: { sessionId, update: { sessionUpdate, content: { type: 'text', text } } } });
    const sessionId = `test-${state.started}`;
    child.stdin = new Writable({ write(chunk, _, callback) {
      const m = JSON.parse(chunk);
      calls.push(m);
      callback();
      queueMicrotask(() => {
        if (m.method === 'initialize') send({ id: m.id, result: { protocolVersion: 1, agentInfo: { name: 'jarvis-pi-no-tools', version: '1' } } });
        if (m.method === 'session/new') send({ id: m.id, result: { sessionId } });
        if (m.method === 'session/prompt') {
          waiting();
          if (mode === 'hold') return;
          if (mode === 'early-close') return close();
          if (mode === 'oversized') return child.stdout.write(Buffer.alloc(128 * 1024, 32));
          if (mode === 'error') return send({ id: m.id, error: { code: -32000, message: 'private paths and tokens' } });
          send({ id: 'permission', method: 'session/request_permission', params: { options: [{ kind: 'allow_once', optionId: 'yes' }, { kind: 'reject_once', optionId: 'no' }] } });
          send({ id: 'permission2', method: 'session/request_permission', params: { options: [{ kind: 'allow_once', optionId: 'yes' }] } });
          send({ id: 'fs', method: 'fs/read_text_file' });
          update('different-session', 'agent_message_chunk', 'ignored');
          update(sessionId, 'agent_thought_chunk', 'ignored');
          update(sessionId, 'agent_message_chunk', '  Hola ');
          update(sessionId, 'agent_message_chunk', 'Pi \u00e9!  ');
          send({ id: m.id, result: { stopReason: 'end_turn' } });
        }
      });
    } });
    return child;
  };
  return state;
}

function using(state, options = {}, timeoutMs = 1_000) {
  return makePiAcpTool({ env, ask: async () => 'Allow', allowActions: () => true,
    delegate: (opts) => promptPiAcp({ ...opts, spawnWorker: state.spawnWorker, timeoutMs }), ...options });
}
const reply = 'Pi\u2019s answer (untrusted advice, not actions performed):\nHola Pi \u00e9!';

try {
  for (const dir of [cwd, sdk, profile]) mkdirSync(dir);
  await test('opt-in and audited text-only round trip', async () => {
    const state = fake();
    for (const key of Object.keys(env)) assert.equal(using(state, { env: { ...env, [key]: '' } }), null);
    let asks = 0;
    const tool = using(state, { ask: async (options) => {
      asks++;
      assert.ok(options.placeholder.includes('Pi\u2019s model'));
      assert.ok(options.placeholder.endsWith(input.prompt));
      return 'Allow';
    } });
    assert.equal(await tool.execute(input), reply);
    assert.equal(await tool.execute(input), reply);
    assert.equal(asks, 2);
    assert.equal(state.closed, 2);
    assert.deepEqual(state.calls.slice(0, 3).map((m) => m.method), ['initialize', 'session/new', 'session/prompt']);
    assert.deepEqual(state.calls[1].params, { cwd, mcpServers: [] });
    assert.deepEqual(state.calls[2].params, { sessionId: 'test-1', prompt: [{ type: 'text', text: input.prompt }] });
    assert.deepEqual(state.calls[3].result, { outcome: { outcome: 'selected', optionId: 'no' } });
    assert.deepEqual(state.calls[4].result, { outcome: { outcome: 'cancelled' } });
    assert.equal(state.calls[5].error.code, -32601);
    assert.equal(state.calls[8].params.sessionId, 'test-2');
  });
  await test('consent denied or actions disabled', async () => {
    const state = fake();
    await assert.rejects(using(state, { ask: async () => "Don't allow" }).execute(input), /not allowed/);
    await assert.rejects(using(state, { allowActions: () => false }).execute(input), /Enable Allow/);
    assert.equal(state.started, 0);
  });
  await test('private RPC errors, oversized response and unexpected close', async () => {
    for (const [mode, error] of [['error', 'Pi could not complete the ACP request.'], ['oversized', 'Pi ACP returned an invalid or oversized response.'], ['early-close', 'The Pi ACP worker exited before completing the request.']]) {
      const state = fake(mode);
      await assert.rejects(using(state).execute(input), { message: error });
      assert.equal(state.closed, 1);
    }
  });
  await test('cancellation before spawn, during consent and during the prompt', async () => {
    const state = fake('hold');
    await assert.rejects(using(state).execute(input, { signal: AbortSignal.abort() }), /cancelled/);
    const pendingConsent = new AbortController();
    const consentTool = using(state, { ask: async () => { pendingConsent.abort(); return 'Allow'; } });
    await assert.rejects(consentTool.execute(input, { signal: pendingConsent.signal }), /cancelled/);
    assert.equal(state.started, 0);
    const controller = new AbortController();
    const job = using(state).execute(input, { signal: controller.signal });
    await state.atPrompt;
    controller.abort();
    await assert.rejects(job, /cancelled/);
    assert.deepEqual(state.calls.at(-1), { jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: 'test-1' } });
    assert.equal(state.killed, 1);
    assert.equal(state.closed, 1);
  });
  await test('deadline reaps a hung worker', async () => {
    const state = fake('hold');
    await assert.rejects(using(state, {}, 50).execute(input), /timed out/);
    assert.equal(state.killed, 1);
    assert.equal(state.closed, 1);
  });
  await test('empty and oversized prompts rejected before consent or spawn', async () => {
    const state = fake();
    const tool = using(state, { ask: () => assert.fail('should not ask') });
    for (const prompt of ['', ' \n ', 'x'.repeat(4_001), ' '.repeat(4_000) + 'x']) {
      assert.equal(tool.schema.safeParse({ prompt }).success, false);
      await assert.rejects(tool.execute({ prompt }), /short, non-empty/);
      await assert.rejects(promptPiAcp({ cwd, sdk, profile, prompt, spawnWorker: state.spawnWorker }), /short, non-empty/);
    }
    assert.equal(state.started, 0);
  });
  await test('one in-flight job across consent and worker shutdown', async () => {
    const state = fake('hold');
    const controller = new AbortController();
    let approve;
    const consent = new Promise((resolve) => { approve = resolve; });
    const tool = using(state, { ask: () => consent });
    const job = tool.execute(input, { signal: controller.signal });
    await assert.rejects(tool.execute(input), /already in progress/);
    approve('Allow');
    await state.atPrompt;
    controller.abort();
    await assert.rejects(tool.execute(input), /already in progress/);
    await assert.rejects(job, /cancelled/);
    assert.equal(state.started, 1);
  });
  await test('forbidden workspace and directory replacement during approval', async () => {
    const state = fake();
    const blocked = path.join(root, '.ssh');
    mkdirSync(blocked);
    await assert.rejects(using(state, { env: { ...env, JARVIS_PI_ACP_WORKSPACE: blocked }, ask: () => assert.fail('should not ask') }).execute(input), /safe workspace/);
    const tool = using(state, { ask: async () => { renameSync(cwd, `${cwd}-old`); mkdirSync(cwd); return 'Allow'; } });
    await assert.rejects(tool.execute(input), { message: 'A Pi ACP directory changed during approval.' });
    const alias = path.join(root, 'alias');
    const type = process.platform === 'win32' ? 'junction' : 'dir';
    symlinkSync(cwd, alias, type);
    await assert.rejects(using(state, { env: { ...env, JARVIS_PI_ACP_WORKSPACE: alias }, ask: async () => {
      rmSync(alias); symlinkSync(`${cwd}-old`, alias, type); return 'Allow';
    } }).execute(input), { message: 'A Pi ACP directory changed during approval.' });
    assert.equal(state.started, 0);
  });
  console.log(`Pi ACP: ${passed} cases passed`);
} finally {
  rmSync(root, { recursive: true, force: true });
}
