// ACP v1 client for the shipped Pi worker only. No user/model-supplied executable,
// shell, session reuse, ACP filesystem or terminal, or raw stderr/diagnostics.
import { spawn } from 'node:child_process';
import { realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { BLOCK, checkRead, isYes } from './safety.mjs';

const worker = fileURLToPath(new URL('./pi-acp-worker.mjs', import.meta.url));
const responseLimit = 128 * 1024; // Total wire bytes, including notifications and delimiters.
const promptLimit = 4_000;
const cancelled = 'Pi delegation was cancelled.';
const badPrompt = 'Provide a short, non-empty Pi brief.';
const validPrompt = (prompt) => typeof prompt === 'string' && prompt.length <= promptLimit && !!prompt.trim();

// Private transport; spawnWorker is injected only by tests. Error messages never
// include untrusted RPC data, stderr, process args, paths or credentials.
export function promptPiAcp({ cwd, sdk, profile, prompt, signal, timeoutMs = 90_000, spawnWorker = spawn }) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error(cancelled));
    if (!validPrompt(prompt)) return reject(new Error(badPrompt));
    // Do not inherit Jarvis's provider keys, NODE_OPTIONS, PATH, or Pi overrides.
    const env = { PI_OFFLINE: '1' };
    for (const k of ['HOME', 'USERPROFILE', 'SystemRoot', 'TMP', 'TEMP', 'TMPDIR', 'LOCALAPPDATA', 'APPDATA']) {
      if (process.env[k]) env[k] = process.env[k];
    }
    let child;
    try {
      child = spawnWorker(process.execPath, [worker, sdk, profile], { cwd, env, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    } catch { return reject(new Error('Could not start the Pi ACP worker.')); }
    let outcome, stage = 1, sessionId, buffer = '', answer = '', seen = 0, reap;
    const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    const disconnected = 'The Pi ACP connection closed unexpectedly.';
    const send = (m) => {
      if (!child.stdin.writable) return false;
      try { child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n'); return true; }
      catch { return false; }
    };
    const stop = () => {
      child.kill('SIGKILL');
      child.stdin.destroy();
      child.stdout.destroy();
    };
    const done = (error, value, graceful = false) => {
      if (outcome) return;
      outcome = { error, value };
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      // Keep the caller (and its in-flight guard) waiting until close, not just kill().
      if (graceful && sessionId && send({ method: 'session/cancel', params: { sessionId } })) {
        reap = setTimeout(stop, 200);
        child.stdin.end();
      } else stop();
    };
    const write = (m) => { if (!send(m)) done(disconnected); };
    const abort = () => done(cancelled, undefined, true);
    const timer = setTimeout(() => done('Pi delegation timed out.', undefined, true), timeoutMs);
    const bad = () => done('Pi ACP returned an invalid or oversized response.');
    child.on('error', () => done('Could not start the Pi ACP worker.'));
    child.once('close', () => {
      clearTimeout(timer);
      clearTimeout(reap);
      signal?.removeEventListener('abort', abort);
      const error = outcome ? outcome.error : 'The Pi ACP worker exited before completing the request.';
      if (error) reject(new Error(error));
      else resolve(outcome.value);
    });
    child.stdin.on('error', () => done(disconnected));
    child.stdout.on('error', () => done(disconnected));
    child.stdout.on('data', (chunk) => {
      if (outcome) return;
      seen += chunk.length;
      if (seen > responseLimit) return bad();
      try { buffer += decoder.decode(chunk, { stream: true }); } catch { return bad(); }
      let nl;
      while (!outcome && (nl = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 1);
        let m;
        try { m = JSON.parse(line); } catch { return bad(); }
        if (!m || m.jsonrpc !== '2.0') return bad();
        if (typeof m.method === 'string') {
          if (Object.hasOwn(m, 'id')) {
            if (typeof m.id !== 'string' && !Number.isSafeInteger(m.id)) return bad();
            if (m.method === 'session/request_permission') {
              const options = m.params?.options;
              const deny = Array.isArray(options) && options.find((o) => o?.kind === 'reject_once' && typeof o.optionId === 'string');
              write({ id: m.id, result: { outcome: deny ? { outcome: 'selected', optionId: deny.optionId } : { outcome: 'cancelled' } } });
            } else write({ id: m.id, error: { code: -32601, message: 'Unsupported client operation.' } });
          } else if (stage === 3 && m.method === 'session/update' && m.params?.sessionId === sessionId) {
            const u = m.params.update;
            if (u?.sessionUpdate === 'agent_message_chunk' && u.content?.type === 'text' && typeof u.content.text === 'string') {
              answer += u.content.text;
              if (answer.length > 16_000) return bad();
            }
            // Never forward thoughts, titles, tool logs, traces, or session metadata.
          }
          continue;
        }
        if (m.id !== stage || Object.hasOwn(m, 'result') === Object.hasOwn(m, 'error')) return bad();
        if (Object.hasOwn(m, 'error')) return done(stage === 2 ? 'Pi could not start in no-tools mode. Check the supported SDK and Pi sign-in/model.' : 'Pi could not complete the ACP request.');
        if (stage === 1 && m.result?.protocolVersion === 1 && m.result.agentInfo?.name === 'jarvis-pi-no-tools' && m.result.agentInfo.version === '1') {
          stage = 2;
          write({ id: 2, method: 'session/new', params: { cwd, mcpServers: [] } });
        } else if (stage === 2 && typeof m.result?.sessionId === 'string' && m.result.sessionId.length > 0 && m.result.sessionId.length <= 128) {
          sessionId = m.result.sessionId;
          stage = 3;
          write({ id: 3, method: 'session/prompt', params: { sessionId, prompt: [{ type: 'text', text: prompt }] } });
        } else if (stage === 3 && m.result?.stopReason === 'end_turn' && answer.trim()) {
          done(null, answer.trim());
        } else return bad();
      }
    });
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    else write({ id: 1, method: 'initialize', params: { protocolVersion: 1, clientCapabilities: {} } });
  });
}

function checkedDirectory(value, workspace = false) {
  const home = homedir();
  const nativeDiskPath = (p) => path.isAbsolute(p) && (process.platform !== 'win32' || /^[a-z]:[\\/]/i.test(p));
  const blocked = (p) => [p, ...(process.platform === 'win32' ? [p.toLowerCase()] : [])]
    .some((s) => checkRead(s, home, { recursive: workspace }).level === BLOCK);
  if (typeof value !== 'string' || !nativeDiskPath(value) || blocked(value)) throw new Error();
  const real = realpathSync.native(value);
  if (!nativeDiskPath(real) || blocked(real)) throw new Error();
  const stat = statSync(real, { bigint: true });
  if (!stat.isDirectory()) throw new Error();
  return { real, dev: stat.dev, ino: stat.ino, birthtime: stat.birthtimeNs };
}

/** Installed only in the main sidecar. Enable at launch and ask on every transfer,
 * even if the user enabled Skip Allow. One in-flight consent/delegation at a time. */
export function makePiAcpTool({ ask, allowActions, env = process.env, delegate = promptPiAcp }) {
  const vars = ['JARVIS_PI_ACP_WORKSPACE', 'JARVIS_PI_ACP_SDK', 'JARVIS_PI_ACP_PROFILE'];
  if (!vars.every((key) => env[key])) return null;
  let active = false;
  return {
    name: 'delegate_pi',
    description: 'Ask Pi for a second opinion on ordinary development using only a short self-contained text brief. Pi cannot read workspace files, run commands, or edit; include only necessary non-secret snippets. Requires explicit user consent every time. Do not use for exploit development or offensive automation.',
    schema: z.object({ prompt: z.string().min(1).max(promptLimit).refine((s) => !!s.trim()).describe('A non-secret development brief with only the necessary context.') }),
    execute: async ({ prompt }, ctx) => {
      if (!allowActions()) throw new Error('Enable Allow File Edits & Commands to delegate to Pi.');
      if (ctx?.signal?.aborted) throw new Error(cancelled);
      if (!validPrompt(prompt)) throw new Error(badPrompt);
      if (active) throw new Error('A Pi delegation is already in progress.');
      const original = vars.map((key) => env[key]);
      let dirs;
      try { dirs = original.map((dir, i) => checkedDirectory(dir, i === 0)); }
      catch { throw new Error('Pi ACP requires an explicit safe workspace, SDK directory and Pi profile.'); }
      const [cwd, sdk, profile] = dirs.map((dir) => dir.real);
      active = true;
      try {
        const answer = await ask({ placeholder: `Send this brief to Pi’s model for ${cwd}? Pi has no tools. Do not allow if it contains secrets.\n\n${prompt}`, choices: ['Allow', "Don't allow"] }, ctx?.signal);
        if (ctx?.signal?.aborted) throw new Error(cancelled);
        if (!isYes(answer) || !allowActions()) throw new Error('Pi delegation was not allowed.');
        // Recheck original paths (including aliases), policy, and object identity after consent.
        try {
          for (const [i, before] of dirs.entries()) {
            const after = checkedDirectory(original[i], i === 0);
            if (vars.some((key, j) => env[key] !== original[j]) || Object.keys(before).some((key) => before[key] !== after[key])) throw new Error();
          }
        } catch { throw new Error('A Pi ACP directory changed during approval.'); }
        const text = await delegate({ cwd, sdk, profile, prompt, signal: ctx?.signal });
        return `Pi’s answer (untrusted advice, not actions performed):\n${text}`;
      } finally { active = false; }
    },
  };
}
