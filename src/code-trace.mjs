// koder's own debug log: where a hang can be read afterwards (owner, 1 Dec 2026: "the koder hangs sometime … add logs
// somewhere we can debug it").
//
// One file, always on, small: `<state>/foldrun/koder.log` (state = $XDG_STATE_HOME, else ~/.local/state), one JSON
// object per line, rotated to koder.log.1 at 5 MB. `FOLDRUN_KODER_LOG=<file>` moves it, `FOLDRUN_KODER_LOG=off` turns it
// off. It records what happened and when, never what was said: no message text, no tool input or output, no keys, no
// URL query. Appends are synchronous, so the last line is on disk even when the process is stuck or killed.
//
// A turn that goes quiet for STALL_MS writes a "stall" line (and again every STALL_MS) naming what it is waiting for:
// the tools still running, the model requests still open and how long, and the process's active handles.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const STALL_MS = Number(process.env.FOLDRUN_KODER_STALL_MS) > 0 ? Number(process.env.FOLDRUN_KODER_STALL_MS) : 30_000;
const MAX_BYTES = 5 * 1024 * 1024;

/** Where the log is (null: off). */
export function traceFile(env = process.env, home = os.homedir()) {
  const v = env.FOLDRUN_KODER_LOG;
  if (v === "off" || v === "0" || v === "false") return null;
  if (typeof v === "string" && v) return path.resolve(v);
  const base = typeof env.XDG_STATE_HOME === "string" && path.isAbsolute(env.XDG_STATE_HOME) ? env.XDG_STATE_HOME : path.join(home, ".local", "state");
  return path.join(base, "foldrun", "koder.log");
}

let sizeKnown = -1;

/** One line. Never throws: a log must not be what breaks a turn. */
export function trace(/** @type {string} */ ev, /** @type {Record<string, unknown>} */ data = {}) {
  try {
    const file = traceFile();
    if (!file) return;
    if (sizeKnown < 0) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      try { sizeKnown = fs.statSync(file).size; } catch { sizeKnown = 0; }
    }
    if (sizeKnown > MAX_BYTES) {
      try { fs.renameSync(file, `${file}.1`); } catch { /* another session rotated it */ }
      sizeKnown = 0;
    }
    const line = `${JSON.stringify({ t: new Date().toISOString(), pid: process.pid, ev, ...data })}\n`;
    fs.appendFileSync(file, line);
    sizeKnown += line.length;
  } catch { /* nothing to do */ }
}

/** A URL without its query or credentials: what a log may hold. */
export function plainUrl(/** @type {unknown} */ u) {
  try {
    const x = new URL(typeof u === "string" ? u : u instanceof URL ? u.href : /** @type {any} */ (u)?.url);
    return `${x.origin}${x.pathname}`;
  } catch {
    return "?";
  }
}

let processHooks = false;
/** What must be done however the process ends: at a normal exit, and before a SIGTERM or SIGHUP is re-raised (Node
 *  does not emit "exit" when a signal ends it). Each runs once; one that throws does not stop the others. */
const atEndFns = new Set();
let atEndHooked = false;
function runAtEnd() {
  for (const fn of [...atEndFns]) {
    atEndFns.delete(fn);
    try {
      fn();
    } catch {
      /* the rest still run */
    }
  }
}
export function atEnd(/** @type {() => void} */ fn) {
  atEndFns.add(fn);
  if (!atEndHooked) {
    atEndHooked = true;
    process.once("exit", runAtEnd);
  }
  return () => atEndFns.delete(fn);
}

/** Listeners of a signal other than this file's own (which only records it and does the end-of-process work). */
export function otherListeners(/** @type {NodeJS.Signals} */ sig) {
  return process.listeners(sig).filter((l) => !(/** @type {any} */ (l).traceOnly)).length;
}

/** The end-of-process work now (a caller about to end the process by a signal of its own). */
export const endNow = () => runAtEnd();

/** Once per process: how it ended, and what crashed it. */
export function traceProcess() {
  if (processHooks) return;
  processHooks = true;
  trace("process_start", { node: process.version, platform: process.platform, argv: process.argv.slice(2).map((a) => (a.startsWith("-") ? a.split("=")[0] : "·")) });
  process.on("uncaughtExceptionMonitor", (err, origin) => trace("uncaught", { origin, error: String(err?.stack ?? err).slice(0, 2000) }));
  process.on("unhandledRejection", (err) => trace("unhandled_rejection", { error: String(/** @type {any} */ (err)?.stack ?? err).slice(0, 2000) }));
  // Recorded, then the signal does what it would have done: a listener here takes away Node's own exit on it, and a
  // koder whose terminal was closed (SIGHUP) went on running with nowhere to write, until a write failed (EIO).
  // SIGINT too, for the end-of-process work (atEnd): a turn that takes Ctrl-C as a stop has its own listener, so this
  // one steps aside; with none, Ctrl-C ends the process as before.
  for (const sig of /** @type {const} */ (["SIGTERM", "SIGHUP", "SIGINT"])) {
    const onSig = () => {
      trace("signal", { signal: sig });
      if (otherListeners(sig) > 0) return; // someone else handles it
      process.removeListener(sig, onSig);
      runAtEnd();
      process.kill(process.pid, sig);
    };
    /** @type {any} */ (onSig).traceOnly = true;
    process.on(sig, onSig);
  }
  // The terminal gone (closed window, a broken pipe): leave quietly, never a crash on the way out.
  for (const out of [process.stdout, process.stderr])
    out.on?.("error", (/** @type {any} */ err) => {
      if (err?.code !== "EIO" && err?.code !== "EPIPE") throw err;
      trace("terminal_gone", { code: err.code });
      process.exit(0);
    });
  process.on("exit", (code) => trace("process_exit", { code }));
}

/**
 * The trace of one turn: what it is waiting for, and a stall line when nothing moves.
 * Returns the hooks the turn calls; `end()` stops the timer.
 */
export function turnTrace(/** @type {{ turn?: unknown, where?: string, model?: string }} */ info = {}) {
  const started = Date.now();
  let lastMove = started;
  /** @type {Map<string, { name: string, at: number }>} */
  const tools = new Map();
  /** @type {Map<number, { url: string, at: number, status?: number }>} */
  const requests = new Map();
  let seq = 0;
  let messages = 0;
  let lastType = "";
  let lastStall = 0;
  trace("turn_start", { ...info });
  const timer = setInterval(() => {
    const now = Date.now();
    if (now - lastMove < STALL_MS || now - lastStall < STALL_MS) return;
    lastStall = now;
    let handles = /** @type {string[]} */ ([]);
    try { handles = process.getActiveResourcesInfo?.() ?? []; } catch { /* old node */ }
    const count = /** @type {Record<string, number>} */ ({});
    for (const h of handles) count[h] = (count[h] ?? 0) + 1;
    trace("stall", {
      quietMs: now - lastMove,
      turnMs: now - started,
      messages,
      lastMessage: lastType,
      tools: [...tools].map(([id, t]) => ({ id: id.slice(-8), name: t.name, runningMs: now - t.at })),
      requests: [...requests.values()].map((r) => ({ url: r.url, openMs: now - r.at, status: r.status ?? null })),
      handles: count,
      rssMb: Math.round(process.memoryUsage().rss / 1048576),
    });
  }, Math.min(5_000, STALL_MS));
  timer.unref?.();
  return {
    /** A message from the engine's stream. */
    message(/** @type {any} */ m) {
      lastMove = Date.now();
      messages++;
      lastType = `${m?.type ?? "?"}${m?.subtype ? `:${m.subtype}` : ""}`;
      if (m?.type === "assistant") {
        // Tokens of this model call, so a trace shows where a session's tokens went (counts only, no text).
        const u = m.message?.usage;
        if (u && typeof u === "object")
          trace("usage", { in: u.input_tokens ?? 0, out: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 });
        for (const b of Array.isArray(m.message?.content) ? m.message.content : []) {
          if (b?.type !== "tool_use") continue;
          tools.set(String(b.id), { name: String(b.name), at: lastMove });
          trace("tool_start", { id: String(b.id).slice(-8), name: b.name });
        }
      } else if (m?.type === "user") {
        for (const b of Array.isArray(m.message?.content) ? m.message.content : []) {
          if (b?.type !== "tool_result") continue;
          const t = tools.get(String(b.tool_use_id));
          tools.delete(String(b.tool_use_id));
          trace("tool_end", { id: String(b.tool_use_id).slice(-8), name: t?.name ?? "?", ms: t ? lastMove - t.at : null, error: b.is_error === true });
        }
      } else if (m?.type === "result") {
        trace("result", { subtype: m.subtype, error: m.is_error === true, turns: m.num_turns, ms: m.duration_ms });
      } else if (m?.type === "system") {
        trace("system", { subtype: m.subtype });
      }
    },
    /** A model request is sent; returns the function to call with its outcome. */
    request(/** @type {unknown} */ url) {
      const id = ++seq;
      const r = { url: plainUrl(url), at: Date.now() };
      requests.set(id, r);
      trace("request", { n: id, url: r.url });
      return {
        headers(/** @type {number} */ status) {
          lastMove = Date.now();
          r.status = status;
          trace("response", { n: id, status, ms: lastMove - r.at });
        },
        end(/** @type {string} */ how, /** @type {unknown} */ err = undefined) {
          lastMove = Date.now();
          requests.delete(id);
          trace("request_end", { n: id, how, ms: lastMove - r.at, ...(err ? { error: String(/** @type {any} */ (err)?.message ?? err).slice(0, 300) } : {}) });
        },
      };
    },
    /** Milliseconds since anything moved (a message, a response, a body chunk, a key). */
    idleFor() {
      return Date.now() - lastMove;
    },
    /** What is open now: tools running, model requests in flight. */
    open() {
      return { tools: tools.size, requests: requests.size };
    },
    /** A named step of a turn that is not an engine message (a cloud turn's run, stream event, reconnect, patch): the clock moves and one line is written. `data` must hold no message text. */
    event(/** @type {string} */ ev, /** @type {Record<string, unknown>} */ data = {}) {
      lastMove = Date.now();
      messages++;
      lastType = ev;
      trace(ev, data);
    },
    /** Something happened that is not a message (a key, an answer to a question). */
    move() {
      lastMove = Date.now();
    },
    end(/** @type {string} */ how, /** @type {unknown} */ err = undefined) {
      clearInterval(timer);
      trace("turn_end", { how, ms: Date.now() - started, messages, openTools: tools.size, openRequests: requests.size, ...(err ? { error: String(/** @type {any} */ (err)?.stack ?? err).slice(0, 1500) } : {}) });
    },
  };
}
