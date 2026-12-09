// Jarvis's private ACP v1 adapter for the audited Pi SDK. No shell, tools,
// extensions, project discovery, custom model config or on-disk sessions.
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [sdk, profile] = process.argv.slice(2);
const systemPrompt = 'Help with ordinary software development from the supplied text only. You have no tools or workspace file access. Do not claim to have edited files or executed commands.';
let phase = 0, sessionId, session, cancelled = false;
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');

async function newPiSession() {
  const pkg = JSON.parse(await readFile(join(sdk, 'package.json'), 'utf8'));
  if (pkg.name !== '@earendil-works/pi-coding-agent' || pkg.version !== '1.7.0' || pkg.exports?.['.']?.import !== './dist/index.js') throw new Error();
  const { createAgentSession, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager } = await import(pathToFileURL(join(sdk, 'dist/index.js')).href);
  let settings = {};
  try { settings = JSON.parse(await readFile(join(profile, 'settings.json'), 'utf8')); }
  catch (err) { if (err.code !== 'ENOENT') throw err; }
  const { defaultProvider, defaultModel, defaultThinkingLevel } = settings;
  const cwd = process.cwd();
  const settingsManager = SettingsManager.inMemory({ defaultProvider, defaultModel, defaultThinkingLevel }, { projectTrusted: false });
  const resourceLoader = new DefaultResourceLoader({
    cwd, agentDir: profile, settingsManager, noExtensions: true, noSkills: true,
    noPromptTemplates: true, noThemes: true, noContextFiles: true, systemPrompt,
    appendSystemPromptOverride: () => [],
  });
  await resourceLoader.reload();
  const resources = resourceLoader.getExtensions();
  if (resources.extensions.length || resources.errors.length) throw new Error();
  const modelRuntime = await ModelRuntime.create({ authPath: join(profile, 'auth.json'), modelsPath: null, modelNetworkEnabled: false });
  const result = await createAgentSession({
    cwd, agentDir: profile, modelRuntime, settingsManager, resourceLoader,
    sessionManager: SessionManager.inMemory(cwd), noTools: 'all', tools: [],
  });
  if (result.session.getActiveToolNames().length || !result.session.model) throw new Error();
  return result.session;
}

async function receive(m) {
  if (!m || m.jsonrpc !== '2.0') return;
  const { id, method, params } = m;
  if (method === 'session/cancel' && !Object.hasOwn(m, 'id') && params?.sessionId === sessionId && phase === 4) {
    if (cancelled) return;
    cancelled = true;
    try { await session.abort(); } catch { /* Parent enforces a short kill deadline. */ }
    process.exit(0);
  }
  if (!Number.isSafeInteger(id)) return;
  const reply = (result) => send({ id, result });
  try {
    if (phase === 0 && method === 'initialize' && params?.protocolVersion === 1) {
      phase = 1;
      reply({ protocolVersion: 1, agentInfo: { name: 'jarvis-pi-no-tools', version: '1' }, agentCapabilities: {} });
    } else if (phase === 1 && method === 'session/new' && params?.cwd === process.cwd() && Array.isArray(params.mcpServers) && params.mcpServers.length === 0) {
      phase = 2;
      session = await newPiSession();
      phase = 3;
      sessionId = randomUUID();
      reply({ sessionId });
    } else if (phase === 3 && method === 'session/prompt' && params?.sessionId === sessionId) {
      const prompt = Array.isArray(params.prompt) && params.prompt.length === 1 && params.prompt[0]?.type === 'text' && params.prompt[0].text;
      if (typeof prompt !== 'string' || prompt.length > 4_000 || !prompt.trim()) throw new Error();
      phase = 4;
      if (session.getActiveToolNames().length) throw new Error();
      await session.prompt(`Development brief (no tools):\n${prompt}`, { expandPromptTemplates: false });
      phase = 5;
      if (cancelled) return;
      const message = session.messages.at(-1);
      if (message?.role !== 'assistant' || message.stopReason !== 'stop' || message.content.some((c) => c.type === 'toolCall')) throw new Error();
      const text = message.content.filter((c) => c.type === 'text').map((c) => c.text).join('').trim();
      if (!text || text.length > 16_000) throw new Error();
      send({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } } });
      reply({ stopReason: 'end_turn' });
    } else {
      send({ id, error: { code: -32602, message: 'Unsupported ACP request.' } });
    }
  } catch {
    phase = 5;
    if (!cancelled) send({ id, error: { code: -32000, message: 'Pi could not complete the request in no-tools mode.' } });
  }
}

// Bound raw bytes before decoding: readline would buffer an unbounded partial line.
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
let seen = 0, buffer = '';
process.stdout.on('error', () => process.exit(1));
process.stdin.on('error', () => process.exit(1));
process.stdin.on('end', () => { if (!cancelled) process.exit(0); });
process.stdin.on('data', (chunk) => {
  seen += chunk.length;
  if (seen > 128 * 1024) process.exit(1);
  try {
    buffer += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buffer.indexOf('\n')) !== -1) {
      const message = JSON.parse(buffer.slice(0, nl));
      buffer = buffer.slice(nl + 1);
      void receive(message).catch(() => process.exit(1));
    }
  } catch { process.exit(1); }
});
