// What keeps a koder turn from hanging (src/code-hang.mjs, the bounds wired into commands.mjs and code-mcp.mjs):
// every wait gets an end and a log line. The slow thing is faked; nothing here sleeps for more than a moment.
//
//   node --test tests/code-hang.test.ts

import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.FOLDRUN_KODER_LOG = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "koder-hang-")), "koder.log");
const { bounded, watchedFetch, endsOnAbort, quietWatch, askBounded } = await import("../src/code-hang.mjs");
const { turnTrace } = await import("../src/code-trace.mjs");
const { connectServer } = await import("../src/code-mcp.mjs");

// The bounds unref their timers so koder can exit while one waits. Node 22's test runner
// then sees an empty event loop and cancels a test waiting only on one ("Promise resolution
// is still pending but the event loop has already resolved"); CI runs Node 22, so hold the
// loop open for this file.
const keepAlive = setInterval(() => {}, 1_000);
after(() => clearInterval(keepAlive));

const never = <T>() => new Promise<T>(() => {});
const logged = () => {
  const events: any[] = [];
  return { events, trace: ((ev: string, data: object = {}) => void events.push({ ev, ...data })) as never };
};
const tick = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hooks = () => {
  const ends: string[] = [];
  return { ends, hooks: { request: () => ({ headers: () => {}, end: (how: string) => void ends.push(how) }), move: () => {} } };
};

test("bounded rounds fractional delays up before scheduling the timer", async (t) => {
  const timer = t.mock.method(globalThis, "setTimeout");
  await bounded(Promise.resolve("done"), 1000.25, "fast", "no");
  assert.equal(timer.mock.calls[0].arguments[1], 1001);
});

test("bounded: a wait that never ends gives its fallback after the time, with a log line; one that ends is untouched", async () => {
  const { events, trace } = logged();
  assert.equal(await bounded(never<string>(), 30, "the thing", "gave up", trace), "gave up");
  assert.deepEqual(events, [{ ev: "bound", what: "the thing", ms: 30 }]);
  assert.equal(await bounded(Promise.resolve("done"), 5_000, "fast", "no", trace), "done");
  await assert.rejects(bounded(Promise.reject(new Error("boom")), 5_000, "fails", "no", trace), /boom/);
  assert.equal(events.length, 1, "no line when the bound did not fire");
});

test("fetch: a request that never gets headers is aborted after the deadline, and says so", async () => {
  const { events, trace } = logged();
  const h = hooks();
  // A server that never answers: its fetch ends only when the signal it was given aborts.
  const real = ((_i: unknown, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason)))) as never;
  const w = watchedFetch(real, h.hooks, { headersMs: 40, bodyIdleMs: 1000, trace });
  await assert.rejects(w.fetch("https://m.example/v1/messages"), /no response from/);
  assert.equal(events[0].ev, "fetch_timeout");
  assert.equal(events[0].stage, "response");
  assert.deepEqual(h.ends, ["failed"]);
});

test("fetch: a body that stops halfway is aborted after the idle time, so the reader of it gets an error, not silence", async () => {
  const { events, trace } = logged();
  const h = hooks();
  const real = ((_i: unknown, init: RequestInit) => {
    const body = new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode("data: 1\n\n"));
        init.signal!.addEventListener("abort", () => c.error(init.signal!.reason));
      },
    });
    return Promise.resolve(new Response(body, { status: 200 }));
  }) as never;
  const w = watchedFetch(real, h.hooks, { headersMs: 1000, bodyIdleMs: 40, trace });
  const res = await w.fetch("https://m.example/v1/messages");
  assert.equal(res.status, 200);
  await assert.rejects(res.text(), /no data from/);
  assert.equal(events.find((e) => e.ev === "fetch_timeout")?.stage, "data");
  await tick(10);
  assert.deepEqual(h.ends, ["body error"]);
});

test("fetch: a body that keeps sending is not cut, and the caller's own stop still stops the request", async () => {
  const { events, trace } = logged();
  const h = hooks();
  const real = (() => {
    let n = 0;
    const body = new ReadableStream({
      async pull(c) {
        await tick(15);
        if (++n > 6) c.close();
        else c.enqueue(new TextEncoder().encode("x"));
      },
    });
    return Promise.resolve(new Response(body));
  }) as never;
  const w = watchedFetch(real, h.hooks, { headersMs: 1000, bodyIdleMs: 60, trace });
  assert.equal(await (await w.fetch("https://m.example/")).text(), "xxxxxx");
  assert.equal(events.length, 0);
  const stop = new AbortController();
  const hung = ((_i: unknown, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(new Error("stopped"))))) as never;
  const w2 = watchedFetch(hung, hooks().hooks, { headersMs: 5_000, trace });
  const p = w2.fetch("https://m.example/", { signal: stop.signal });
  stop.abort();
  await assert.rejects(p, /stopped/);
});

test("fetch: abortAll (the turn's end) ends requests still open", async () => {
  const { trace } = logged();
  const real = ((_i: unknown, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(new Error("the turn ended"))))) as never;
  const w = watchedFetch(real, hooks().hooks, { headersMs: 60_000, trace });
  const p = w.fetch("https://m.example/");
  w.abortAll();
  await assert.rejects(p, /the turn ended/);
});

test("the engine's stream: a stop ends the loop even when the engine ignores it, after the grace, with a log line", async () => {
  const { events, trace } = logged();
  let returned = false;
  const stuck: AsyncIterable<number> = {
    [Symbol.asyncIterator]: () => ({
      next: () => never<IteratorResult<number>>(),
      return: async () => { returned = true; return { done: true, value: undefined }; },
    }),
  };
  const stop = new AbortController();
  const seen: number[] = [];
  const loop = (async () => { for await (const m of endsOnAbort(stuck, stop.signal, { graceMs: 30, trace })) seen.push(m); return "ended"; })();
  setTimeout(() => stop.abort(), 20);
  assert.equal(await loop, "ended");
  assert.equal(events[0].ev, "stop_grace");
  assert.ok(returned, "the engine's iterator is told to finish");
});

test("the engine's stream: messages pass through, and a stream that ends by itself on the stop is not cut", async () => {
  const { events, trace } = logged();
  const stop = new AbortController();
  async function* src() { yield 1; yield 2; await tick(10); }
  const got: number[] = [];
  for await (const m of endsOnAbort(src(), stop.signal, { graceMs: 1000, trace })) got.push(m);
  assert.deepEqual(got, [1, 2]);
  assert.equal(events.length, 0);
});

test("a quiet stream with nothing open to explain it is stopped; one with a tool open is left alone", async () => {
  const { events, trace } = logged();
  let stopped = 0;
  let open = true;
  const t0 = Date.now();
  const off = quietWatch({ idleFor: () => Date.now() - t0, explained: () => open, onQuiet: () => void stopped++, quietMs: 60, tickMs: 20, trace });
  await tick(150);
  assert.equal(stopped, 0, "a tool is running: its silence is expected");
  open = false;
  await tick(80);
  off();
  assert.equal(stopped, 1);
  assert.equal(events[0].ev, "quiet_stop");
});

test("the turn's trace says how long it was quiet and what is open", () => {
  const tt = turnTrace({ where: "test" });
  tt.message({ type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: "Bash" }] } });
  const r = tt.request("https://m.example/v1/messages?k=1");
  assert.deepEqual(tt.open(), { tools: 1, requests: 1 });
  assert.ok(tt.idleFor() < 1000);
  r.end("body done");
  tt.message({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1" }] } });
  assert.deepEqual(tt.open(), { tools: 0, requests: 0 });
  tt.end("ok");
});

test("a question nobody can answer: refused after seconds in a script's turn, ended at once by the turn's stop, and its prompt withdrawn", async () => {
  const { events, trace } = logged();
  let withdrawn = 0;
  const NO = { behavior: "deny" };
  const t0 = Date.now();
  assert.deepEqual(await askBounded(() => never(), NO, { headless: true, headlessMs: 30, withdraw: () => void withdrawn++, trace }), NO);
  assert.ok(Date.now() - t0 < 1000);
  assert.deepEqual(events.map((e) => e.why), ["headless"]);
  assert.equal(withdrawn, 1);
  const stop = new AbortController();
  const p = askBounded(() => never(), NO, { signal: stop.signal, withdraw: () => void withdrawn++, trace });
  stop.abort();
  assert.deepEqual(await p, NO);
  assert.equal(withdrawn, 2);
  // Answered in time: the answer, no line, the prompt left alone.
  assert.equal(await askBounded(async () => "yes", "no", { headless: true, headlessMs: 1000, withdraw: () => void withdrawn++, trace }), "yes");
  assert.equal(withdrawn, 2);
  assert.equal(events.length, 2);
  // A question the interactive person has not answered yet is not cut.
  let answer: (v: string) => void = () => {};
  const slow = askBounded(() => new Promise<string>((r) => (answer = r)), "no", { trace });
  await tick(50);
  answer("ok");
  assert.equal(await slow, "ok");
});

test("an MCP server that never answers its start is given up on after the bound, its connection stopped and closed if it arrives late", async () => {
  process.env.FOLDRUN_KODER_MCP_START_MS = "40";
  try {
    let seen: AbortSignal | undefined;
    let closed = 0;
    let arrive: (c: unknown) => void = () => {};
    const o = { dir: os.tmpdir(), env: () => ({}), connect: (_spec: unknown, opts: { signal: AbortSignal }) => { seen = opts.signal; return new Promise((r) => (arrive = r)); } };
    const user = new AbortController();
    await assert.rejects(connectServer(o as never, "slow", { spec: { type: "stdio", command: "x", args: [] }, hash: "h" } as never, user.signal), /did not start within/);
    assert.equal(seen?.aborted, true, "the engine's connect is told to stop (the program is killed)");
    arrive({ tools: [], close: async () => void closed++ });
    await tick(10);
    assert.equal(closed, 1, "a connection that arrives late is closed, never left running");
  } finally {
    delete process.env.FOLDRUN_KODER_MCP_START_MS;
  }
});

test("commands.mjs uses the bounds: each question, the stream, the fetch, the turn's end and git", () => {
  const src = fs.readFileSync(new URL("../src/commands.mjs", import.meta.url), "utf8");
  assert.match(src, /askBounded\(ask, fallback, \{ signal: abort\.signal, headless: Boolean\(s\.headless\)/);
  assert.equal((src.match(/\}, NO_ANSWER\);/g) ?? []).length, 2, "ask_person and the tool question");
  assert.match(src, /withQuestion\(\(\) => agreeToUpload\([^\n]*\(false\)\)\)/);
  // The main stream is held at the steps limit (FOL-600) over the same bounded stream.
  assert.match(src, /for await \(const m of heldAtLimit\(endsOnAbort\([^\n]*\(q\), abort\.signal\)\)\)/);
  assert.match(src, /for await \(const m of endsOnAbort\([^\n]*\(child\), childAbort\.signal\)\)/);
  assert.match(src, /watchedFetch\(/);
  assert.match(src, /watched\.abortAll\(\)/);
  assert.match(src, /bounded\(typeAhead\.stop\(true\)/);
  assert.match(src, /bounded\(midTaking/);
  assert.match(src, /timeout: hangLimits\.childMs\(\), killSignal: "SIGKILL"/);
  assert.doesNotMatch(src, /new Promise\(\(r\) => setTimeout\(r, 5_000\)\)\]\)/, "no bare race-with-a-timer left at the turn's end");
});
