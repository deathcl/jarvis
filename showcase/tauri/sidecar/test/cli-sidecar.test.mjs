// A second launch that asks for a new conversation: `jarvis --new` from the terminal (main.rs sends it as
// { type: 'cli', action: 'new' }) and the same command bound to a key (BIND). The real sidekick.mjs runs with a temp
// home and data dir, and this test plays the shell, answering the clipboard call the app would. Run: npm test
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SIDEKICK = fileURLToPath(new URL('../sidekick.mjs', import.meta.url));
const LAUNCH = '/home/sam/Apps/Jarvis.AppImage'; // how this copy is started (what BIND puts before the flag)
const SAID = 'Empezamos de cero. ¿Qué hacemos?';
const SESSION = '20260101-120000-abcdef';

function start(tmp) {
  const data = path.join(tmp, 'data');
  const env = { ...process.env, HOME: tmp, USERPROFILE: tmp, JARVIS_DATA_DIR: data, JARVIS_LAUNCH: LAUNCH };
  // No real keys, no real hands helper, and no tray work on this computer.
  for (const k of Object.keys(env)) if (/_API_KEY$|^JARVIS_HANDS$|^JARVIS_AGENT$|^JARVIS_EXE$/.test(k)) delete env[k];
  const child = spawn(process.execPath, [SIDEKICK], { env, stdio: ['pipe', 'pipe', 'pipe'] });
  const out = [], waiters = [];
  let buf = '', stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      let m; try { m = JSON.parse(line); } catch { continue; }
      out.push(m);
      for (const w of [...waiters]) if (w.pred(m)) { waiters.splice(waiters.indexOf(w), 1); w.res(m); }
    }
  });
  const next = (pred, what, from = 0, ms = 20000) => {
    const seen = out.slice(from).find(pred);
    if (seen) return Promise.resolve(seen);
    return new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error(`timed out waiting for ${what}\nstderr:\n${stderr.slice(-2000)}`)), ms);
      waiters.push({ pred, res: (m) => { clearTimeout(t); res(m); } });
    });
  };
  const settle = (ms) => new Promise((r) => setTimeout(r, ms));
  const send = (m) => child.stdin.write(`${JSON.stringify(m)}\n`);
  return {
    out, send, next, settle,
    // The menus it sends at startup, and the conversation loaded (resumed) once those are done.
    async ready() { await next((m) => m.type === 'menu', 'the menu at startup'); await settle(500); },
    async stop() { child.stdin.end(); child.kill(); await new Promise((r) => (child.exitCode != null ? r() : child.once('exit', r))); },
  };
}
// A conversation with messages in it, as one saved by an earlier run.
function withConversation(tmp) {
  const sessions = path.join(tmp, 'data', 'Jarvis', 'Data', 'sessions');
  fs.mkdirSync(sessions, { recursive: true });
  const session = {
    version: 1, id: SESSION, startedAt: Date.UTC(2026, 0, 1, 12), lastActiveAt: Date.UTC(2026, 0, 1, 12, 5),
    provider: null, model: null, messages: [{ role: 'user', content: 'Hola' }, { role: 'assistant', content: 'Hola, ¿qué hacemos?' }],
  };
  fs.writeFileSync(path.join(sessions, `${SESSION}.json`), JSON.stringify(session));
}
const said = (from) => (m) => m.type === 'ui' && m.msg?.kind === 'say' && m.msg.text === SAID;
const menusIn = (s, from) => s.out.slice(from).filter((m) => m.type === 'menu');

const tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-cli-')));
try {
  // The command offered for binding in the desktop's own keyboard settings is the new one.
  {
    const home = path.join(tmp, 'keys');
    fs.mkdirSync(home);
    const s = start(home);
    await s.ready();
    const from = s.out.length;
    s.send({ type: 'copy_bind', which: 'new' });
    const clip = await s.next((m) => m.type === 'clipboard', 'the command to bind', from, 10000);
    assert.equal(clip.text, `${LAUNCH} --new`, 'the key runs a second launch asking for a new conversation');
    s.send({ type: 'clipboard_done', id: clip.id, ok: true });
    const copied = await s.next((m) => m.msg?.kind === 'copied' && m.msg?.which === 'new', 'the copy note', from, 10000);
    assert.equal(copied.msg.ok, true);
    await s.stop();
  }

  // From the terminal, with a conversation going: it starts a new one (the menu comes again) and says so.
  {
    const home = path.join(tmp, 'cli');
    fs.mkdirSync(home);
    withConversation(home);
    const s = start(home);
    await s.ready();
    const from = s.out.length;
    s.send({ type: 'cli', action: 'new' });
    await s.next(said(from), 'the "empezamos de cero" line', from, 10000);
    assert.equal(menusIn(s, from).length, 1, 'the menu of a fresh conversation is sent again');
    await s.stop();
  }

  // Nothing said yet (jarvis --new right after starting): it is only said, and no new conversation is made.
  {
    const home = path.join(tmp, 'empty');
    fs.mkdirSync(home);
    const s = start(home);
    await s.ready();
    const from = s.out.length;
    s.send({ type: 'cli', action: 'new' });
    await s.next(said(from), 'the "empezamos de cero" line', from, 10000);
    await s.settle(1000);
    assert.deepEqual(menusIn(s, from), [], 'an empty conversation is not swapped for another');
    await s.stop();
  }

  // The panel's New button (a menu item) keeps working as it did: with a conversation, it starts a new one.
  {
    const home = path.join(tmp, 'menu');
    fs.mkdirSync(home);
    withConversation(home);
    const s = start(home);
    await s.ready();
    const from = s.out.length;
    s.send({ type: 'menu', id: 'new' });
    await s.next(said(from), 'the "empezamos de cero" line', from, 10000);
    assert.equal(menusIn(s, from).length, 1, 'the menu of a fresh conversation is sent again');
    await s.stop();
  }

  console.log('cli-sidecar tests: passed');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
