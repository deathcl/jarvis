// TurnMetrics: one line per voice turn saying how long until the user heard something (TTFA) and what the
// model was actually sent, split by component. Labels are the ones the plan names, so a log line can be read
// next to it: stt_end (turn start), front_first_token, first_sentence_ready, fish_first_audio (= TTFA),
// escalated, agent_total_s, input_tokens per component.
//
// Nothing here decides anything: it only measures. The token split is an estimate from bytes (the same
// 3.6 bytes per token the context budget uses) because the provider reports one total; when the real input
// count arrives it is logged next to the estimate so the two can be compared.

export const BYTES_PER_TOKEN = 3.6;

// One screenshot costs this much in the context budget (see store.mjs), whatever its base64 length; charging
// it to the image line, not to the message's role, keeps the split honest.
export const IMAGE_BYTES = 6000;

const textLen = (c) => (typeof c === 'string'
  ? c.length
  : Array.isArray(c)
    ? c.reduce((n, p) => n + (p?.type === 'image' ? 0 : String(p?.text ?? p?.content ?? '').length + (p?.args ? JSON.stringify(p.args).length : 0)), 0)
    : 0);
const imgLen = (c) => (Array.isArray(c) ? c.reduce((n, p) => n + (p?.type === 'image' ? IMAGE_BYTES : 0), 0) : 0);

/**
 * Bytes of each part of a request: the system prompt, the tools exactly as they are serialised, and the
 * messages by role. A screenshot is counted as 6000 bytes because that is what the context budget charges
 * for one, not its base64 size.
 */
export function breakdown(messages, opts = {}) {
  const { system = '', toolsBytes = 0, toolsCount = 0 } = opts ?? {};
  const bytes = { system: String(system ?? '').length, tools: Math.max(0, Number(toolsBytes) || 0), user: 0, assistant: 0, tool: 0, images: 0 };
  for (const m of messages ?? []) {
    if (!m) continue;
    const n = textLen(m.content);
    if (m.role === 'tool') {
      bytes.tool += n;
      for (const r of (Array.isArray(m.content) ? m.content : [])) bytes.images += imgLen(r?.content);
    } else if (m.role === 'assistant') bytes.assistant += n;
    else if (m.role === 'user') { bytes.user += n; bytes.images += imgLen(m.content); }
    else if (m.role === 'system') bytes.system += n;
  }
  const total = Object.values(bytes).reduce((a, b) => a + b, 0);
  return { bytes, toolsCount, totalBytes: total, approxTokens: Math.round(total / BYTES_PER_TOKEN) };
}

/**
 * One turn at a time (voice turns do not overlap). `mark(name)` records the first time each step happens, so
 * a repeated call never overwrites the real moment. `end()` logs one line and returns it.
 */
export function createTurnMetrics({ log = () => {}, now = () => Date.now() } = {}) {
  let turn = null;
  const gap = (a, b) => (a == null || b == null ? null : Math.round(b - a));

  return {
    start(id, extra = {}) {
      turn = { id, t0: now(), marks: {}, extra: {}, ...extra };
    },
    mark(name) {
      if (turn && turn.marks[name] == null) turn.marks[name] = now();
    },
    /** Time from the turn's start to a named mark, e.g. `since('stt_end')` for the speaker's own figures. */
    since(name) { return turn ? gap(turn.t0, turn.marks[name]) : null; },
    /** Merge fields without ending the turn: a turn may take several model calls, each with its own usage. */
    add(extra = {}) { if (turn) Object.assign(turn.extra, extra); },
    end(extra = {}) {
      if (!turn) return null;
      const t1 = now();
      const marks = turn.marks;
      const row = {
        turn: turn.id,
        // What the user feels: silence until the first sound.
        ttfa: gap(turn.t0, marks.fish_first_audio ?? null),
        stt_end: 0,
        front_first_token: gap(turn.t0, marks.front_first_token ?? marks.first_token ?? null),
        first_sentence_ready: gap(turn.t0, marks.first_sentence_ready ?? null),
        fish_first_audio: gap(turn.t0, marks.fish_first_audio ?? null),
        agent_total: gap(turn.t0, t1),
        escalated: turn.escalated === true,
        ...turn.extra,
        ...extra,
      };
      log('turn_metrics', row);
      turn = null;
      return row;
    },
    get active() { return turn !== null; },
  };
}
