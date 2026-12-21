// What keeps a `foldrun code` turn from hanging: every wait that has no end of its own gets one here, and every bound
// that fires leaves a line in the debug log (code-trace.mjs), so a stall read afterwards says which wait gave up.
//
// Each helper is small and takes its clock and its trace as arguments, so a test fakes the slow thing instead of
// waiting for it. The bounds are generous (a model may think a long time before its first byte); they exist so that
// "never" becomes "after N minutes, with a line saying why".

import { trace as realTrace } from "./code-trace.mjs";

const num = (/** @type {string | undefined} */ v, /** @type {number} */ d) => (Number(v) > 0 ? Number(v) : d);

/** The bounds, each moved by an environment variable (milliseconds). Read at use, so a test can set them. */
export const limits = {
  /** A request sent and no response headers yet. */
  headersMs: () => num(process.env.FOLDRUN_KODER_HEADERS_MS, 5 * 60_000),
  /** A response body that sends nothing between two chunks. */
  bodyIdleMs: () => num(process.env.FOLDRUN_KODER_BODY_IDLE_MS, 2 * 60_000),
  /** The engine's stream silent with no tool, request, question or cloud job open to explain it. */
  quietMs: () => num(process.env.FOLDRUN_KODER_QUIET_MS, 10 * 60_000),
  /** A cloud turn's run still "running" on the platform with no new event for this long (it only says so; it never stops the run). */
  cloudQuietMs: () => num(process.env.FOLDRUN_KODER_CLOUD_QUIET_MS, 10 * 60_000),
  /** After a stop (Ctrl-C), how long the engine's stream has to end by itself before the turn stops waiting for it. */
  stopGraceMs: () => num(process.env.FOLDRUN_KODER_STOP_GRACE_MS, 5_000),
  /** A question in a turn nobody can answer (a script's): how long before it is refused. */
  headlessAskMs: () => num(process.env.FOLDRUN_KODER_HEADLESS_ASK_MS, 5_000),
  /** A child process that never exits (git in a folder on a dead mount): how long before it is killed. */
  childMs: () => num(process.env.FOLDRUN_KODER_CHILD_MS, 30_000),
  /** What the end of a turn waits for (the keyboard handed back). */
  endMs: () => num(process.env.FOLDRUN_KODER_END_MS, 5_000),
};

/**
 * Wait for `p`, at most `ms`: its value, or `fallback` once the time is up (with a "bound" line saying what gave up).
 * The timer never keeps the process alive and is cleared when `p` settles first. A rejection of `p` is passed on.
 * @template T, F
 * @param {Promise<T>} p @param {number} ms @param {string} what @param {F} fallback
 * @param {typeof realTrace} [trace]
 * @returns {Promise<T | F>}
 */
export function bounded(p, ms, what, fallback, trace = realTrace) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      trace("bound", { what, ms });
      resolve(fallback);
    }, Math.ceil(ms));
    timer.unref?.();
    p.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

/**
 * A fetch with deadlines: no response headers within `headersMs`, or no body chunk for `bodyIdleMs`, aborts that
 * request (it rejects, or its body errors) and logs "fetch_timeout". The body is followed on a clone, so the caller
 * still reads the original. `hooks` is the turn's trace of requests (turnTrace().request / .move).
 * `abortAll()` ends every request still open (the turn's end).
 * @param {typeof fetch} real
 * @param {{ request: (url: unknown) => { headers: (s: number) => void, end: (how: string, err?: unknown) => void }, move: () => void }} hooks
 * @param {{ headersMs?: number | (() => number), bodyIdleMs?: number | (() => number), trace?: typeof realTrace, plainUrl?: (u: unknown) => string }} [o]
 */
export function watchedFetch(real, hooks, o = {}) {
  const trace = o.trace ?? realTrace;
  const ms = (/** @type {any} */ v, /** @type {() => number} */ d) => (typeof v === "function" ? v() : typeof v === "number" ? v : d());
  /** @type {Set<AbortController>} */
  const open = new Set();
  /** @type {typeof fetch} */
  const wrapped = (input, init) => {
    const req = hooks.request(input);
    const ac = new AbortController();
    open.add(ac);
    // The caller's own stop still stops it.
    for (const sig of [init?.signal, typeof input === "object" && input && "signal" in input ? /** @type {Request} */ (input).signal : undefined]) {
      if (!sig) continue;
      if (sig.aborted) ac.abort(sig.reason);
      else sig.addEventListener("abort", () => ac.abort(sig.reason), { once: true });
    }
    const where = (o.plainUrl ?? ((u) => String(typeof u === "string" ? u : /** @type {any} */ (u)?.url ?? u)))(input);
    const fail = (/** @type {string} */ stage, /** @type {number} */ afterMs) => {
      trace("fetch_timeout", { stage, ms: afterMs, url: where });
      ac.abort(Object.assign(new Error(`no ${stage} from ${where} for ${Math.round(afterMs / 1000)}s: the request was stopped`), { name: "TimeoutError" }));
    };
    const headersMs = Math.ceil(ms(o.headersMs, limits.headersMs));
    const headerTimer = setTimeout(() => fail("response", headersMs), headersMs);
    headerTimer.unref?.();
    /** @type {Promise<Response>} */
    let sent;
    try {
      sent = Promise.resolve(real(input, { ...init, signal: ac.signal }));
    } catch (err) {
      sent = Promise.reject(err);
    }
    return sent.then(
      (res) => {
        clearTimeout(headerTimer);
        req.headers(res.status);
        try {
          const rd = res.clone().body?.getReader();
          if (!rd) {
            req.end("no body");
            open.delete(ac);
          } else {
            const idleMs = Math.ceil(ms(o.bodyIdleMs, limits.bodyIdleMs));
            let idle = setTimeout(() => fail("data", idleMs), idleMs);
            idle.unref?.();
            const finish = (/** @type {string} */ how, /** @type {unknown} */ err = undefined) => {
              clearTimeout(idle);
              open.delete(ac);
              req.end(how, err);
            };
            const pump = () => rd.read().then(
              (r) => {
                if (r.done) return finish("body done");
                hooks.move();
                clearTimeout(idle);
                idle = setTimeout(() => fail("data", idleMs), idleMs);
                idle.unref?.();
                pump();
              },
              (e) => finish("body error", e),
            );
            pump();
          }
        } catch {
          req.end("headers");
          open.delete(ac);
        }
        return res;
      },
      (err) => {
        clearTimeout(headerTimer);
        open.delete(ac);
        req.end("failed", err);
        throw err;
      },
    );
  };
  return { fetch: wrapped, abortAll() { for (const ac of [...open]) ac.abort(new Error("the turn ended")); open.clear(); } };
}

/**
 * The engine's stream, ended when `signal` aborts: the engine is given `graceMs` to end it itself (it should, on its
 * abort); after that the loop stops waiting for it, `iterator.return()` is left to finish on its own, and "stop_grace"
 * is logged. Without this a stream that ignores the abort holds the turn — and Ctrl-C — forever.
 * @template T
 * @param {AsyncIterable<T>} source @param {AbortSignal} signal @param {{ graceMs?: number, trace?: typeof realTrace }} [o]
 * @returns {AsyncGenerator<T>}
 */
export async function* endsOnAbort(source, signal, o = {}) {
  const trace = o.trace ?? realTrace;
  const it = source[Symbol.asyncIterator]();
  // One waiter, for the read under way: a stream of token events attached a handler per event to one pending promise,
  // and a stop then set a grace timer for every one of them (Codex).
  let stopped = signal.aborted;
  /** @type {(() => void) | null} */
  let onStop = null;
  const wake = () => {
    stopped = true;
    onStop?.();
  };
  if (!stopped) signal.addEventListener("abort", wake, { once: true });
  const GRACE = Symbol("grace");
  try {
    for (;;) {
      const next = it.next();
      /** @type {ReturnType<typeof setTimeout> | undefined} */
      let timer;
      const grace = new Promise((res) => {
        const start = () => {
          timer = setTimeout(() => res(GRACE), Math.ceil(o.graceMs ?? limits.stopGraceMs()));
          timer.unref?.();
        };
        if (stopped) start();
        else onStop = start;
      });
      let got;
      try {
        got = await Promise.race([next, grace]);
      } finally {
        onStop = null;
        clearTimeout(timer);
      }
      if (got === GRACE) {
        trace("stop_grace", { ms: o.graceMs ?? limits.stopGraceMs() });
        next.catch(() => {});
        void Promise.resolve(it.return?.()).catch(() => {});
        return;
      }
      const r = /** @type {IteratorResult<T>} */ (got);
      if (r.done) return;
      yield r.value;
    }
  } finally {
    signal.removeEventListener("abort", wake);
  }
}

/**
 * The stream's quiet watch: every `tickMs`, when nothing was heard for `quietMs()` and `explained()` says nothing open
 * accounts for it (a tool, a request, a question, a cloud job), `onQuiet()` is called once (and "quiet_stop" logged).
 * Returns the stop function.
 * @param {{ idleFor: () => number, explained: () => boolean, onQuiet: () => void, quietMs?: number, tickMs?: number, trace?: typeof realTrace }} o
 */
export function quietWatch(o) {
  const trace = o.trace ?? realTrace;
  let fired = false;
  const limit = o.quietMs ?? limits.quietMs();
  const timer = setInterval(() => {
    if (fired || o.explained()) return;
    const quiet = o.idleFor();
    if (quiet < limit) return;
    fired = true;
    trace("quiet_stop", { quietMs: quiet, limitMs: limit });
    o.onQuiet();
  }, o.tickMs ?? Math.max(50, Math.min(5_000, Math.floor(limit / 4))));
  timer.unref?.();
  return () => clearInterval(timer);
}

/**
 * A cloud turn's quiet notice: the run is still going on the platform but nothing new came for `cloudQuietMs()` (and
 * `explained()` says nothing open accounts for it). Once, `say(minutes)` tells the person; the run is never stopped
 * here (Ctrl-C does that). Logged as "cloud_quiet" (no text). Returns the stop function.
 * @param {{ idleFor: () => number, explained: () => boolean, say: (minutes: number) => void, quietMs?: number, tickMs?: number, trace?: typeof realTrace }} o
 */
export function cloudQuietWatch(o) {
  const trace = o.trace ?? realTrace;
  return quietWatch({
    idleFor: o.idleFor,
    explained: o.explained,
    quietMs: o.quietMs ?? limits.cloudQuietMs(),
    tickMs: o.tickMs,
    trace: (_ev, d) => trace("cloud_quiet", d),
    onQuiet: () => o.say(Math.max(1, Math.round(o.idleFor() / 60_000))),
  });
}

/**
 * A question put to the person, bounded: it ends with `fallback` when the turn stops (`signal`), and — when nobody
 * can answer (`headless`) — after `headlessMs`. `withdraw` is called then, so the keyboard it held is given back.
 * @template T
 * @param {() => Promise<T>} ask @param {T} fallback
 * @param {{ signal?: AbortSignal, headless?: boolean, headlessMs?: number, withdraw?: () => void, trace?: typeof realTrace }} [o]
 * @returns {Promise<T>}
 */
export function askBounded(ask, fallback, o = {}) {
  const trace = o.trace ?? realTrace;
  return new Promise((resolve, reject) => {
    let over = false;
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;
    const end = (/** @type {string} */ why) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      o.signal?.removeEventListener("abort", onAbort);
      if (why) {
        trace("question_ended", { why });
        try { o.withdraw?.(); } catch { /* nothing to give back */ }
      }
    };
    const onAbort = () => {
      if (over) return;
      end("stopped");
      resolve(fallback);
    };
    if (o.signal?.aborted) return onAbort();
    o.signal?.addEventListener("abort", onAbort, { once: true });
    if (o.headless) {
      timer = setTimeout(() => {
        if (over) return;
        end("headless");
        resolve(fallback);
      }, Math.ceil(o.headlessMs ?? limits.headlessAskMs()));
      timer.unref?.();
    }
    let p;
    try { p = ask(); } catch (e) { end(""); return reject(e); }
    p.then(
      (v) => { if (over) return; end(""); resolve(v); },
      (e) => { if (over) return; end(""); reject(e); },
    );
  });
}
