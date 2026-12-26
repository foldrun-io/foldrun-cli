// Following a run on a platform: the stream `invoke --watch` and `logs
// --follow` read. A stalled stream held the terminal for as long as the
// socket lived; now it is reconnected while the run is live and given up
// on, with a message, when it keeps going quiet. And a refused key says
// which account was sent.
//
//   node --test tests/cli-stream.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";

const ROOT = path.join(import.meta.dirname, "..");
const CLI = path.join(ROOT, "bin/foldrun.mjs");

const runRecord = (status: string, n: number) => ({
  id: "r1",
  flow: "daily",
  status,
  steps: [{ agent: "writer", costUsd: 0.01, events: Array.from({ length: n }, (_, i) => ({ type: "text", text: `line ${i + 1}` })) }],
});

// A run whose one step made two tool calls the way step-exec emits them: a
// start event, then a completion sharing the `call` id and carrying `ms`.
// `bash` completes; `grep` is still open when the stream ends.
const toolRecord = () => ({
  id: "r1",
  flow: "daily",
  status: "completed",
  steps: [
    {
      agent: "writer",
      costUsd: 0.01,
      events: [
        { type: "tool", text: "bash", call: "c1" },
        { type: "tool", text: "bash", call: "c1", ms: 1200 },
        { type: "tool", text: "grep", call: "c2" },
      ],
    },
  ],
});

/**
 * A platform whose stream behaves as `streams` says, one entry per
 * connection: "stall" sends one run frame and then nothing; "finish"
 * sends a frame and `done`. The run itself is live until `liveFor`
 * polls have been answered.
 */
function fakePlatform(
  streams: ("stall" | "finish" | "tools" | "pretty" | "drop" | "eof" | "503" | "429" | "503-stall" | "heartbeat" | "unknown-eof" | "503-after-2")[],
  { liveFor = Infinity, refuse = false, readsFail = false, reads: readModes = [] as ("ok" | "html" | "500" | "slow" | "503-after" | "429-after-60" | "unknown" | "html-503-after-2")[], slowMs = 200, versionHangs = false } = {},
) {
  let connections = 0;
  /** When each stream connection arrived (ms). */
  const connectTimes: number[] = [];
  /** When each run read arrived (ms). */
  const readTimes: number[] = [];
  /** "503-stall" answers whose socket the client has closed; and how many had been closed when each stream connection came. */
  let stalledClosed = 0;
  const stalledClosedAtConnect: number[] = [];
  let polls = 0;
  let reads = 0;
  let hungUp = 0;
  let versionAsks = 0;
  const sockets = new Set<import("node:stream").Duplex>();
  const timers = new Set<ReturnType<typeof setInterval>>();
  return new Promise<{
    url: string;
    connections: () => number;
    connectTimes: () => number[];
    reads: () => number;
    readTimes: () => number[];
    stalledClosedAtConnect: () => number[];
    hungUp: () => number;
    versionAsks: () => number;
    close: () => void;
  }>((resolve) => {
    const server = http.createServer((req, res) => {
      const url = req.url ?? "";
      // versionHangs: /v1/version (route probing after a stall, FOL-402) is taken and never answered.
      if (url === "/v1/version" && versionHangs) {
        versionAsks++;
        return;
      }
      if (refuse) {
        res.setHeader("content-type", "application/json");
        res.writeHead(403);
        res.end(JSON.stringify({ error: "forbidden" }));
        return;
      }
      if (req.method === "POST" && url.startsWith("/v1/projects/ws/flows/daily/run")) {
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ runId: "r1" }));
        return;
      }
      if (url === "/v1/projects/ws/runs/r1/stream") {
        stalledClosedAtConnect.push(stalledClosed);
        connectTimes.push(performance.now());
        const mode = streams[connections++] ?? "stall";
        // "503-after-2": the stream is busy, come back in two seconds (FOL-579).
        if (mode === "503-after-2") {
          res.writeHead(503, { "content-type": "application/json", "retry-after": "2" });
          res.end(JSON.stringify({ error: "busy" }));
          return;
        }
        // "503-stall": a proxy's 503 headers, part of a body, and then nothing — the socket stays open until the client ends it.
        if (mode === "503-stall") {
          res.writeHead(503, { "content-type": "application/json" });
          res.write('{"error":');
          res.on("close", () => stalledClosed++);
          return;
        }
        // "503" / "429": the stream cannot be reopened just now — a retryable answer (FOL-563).
        if (mode === "503" || mode === "429") {
          res.writeHead(Number(mode), { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "busy" }));
          return;
        }
        res.writeHead(200, { "content-type": "text/event-stream" });
        // "unknown-eof": one frame of this run with a status the platform never sends, then a clean end (FOL-563).
        if (mode === "unknown-eof") {
          res.end(`event: run\ndata: ${JSON.stringify({ id: "r1", status: "unavailable" })}\n\n`);
          return;
        }
        const record = mode === "tools" || mode === "pretty" ? toolRecord() : runRecord(mode === "finish" ? "completed" : "running", connections);
        // "pretty": as the platform sends it — the stored record is indented
        // JSON, and an SSE frame carries each of its lines as its own
        // `data:` line, which a reader joins with "\n" (WHATWG SSE).
        const data = mode === "pretty" ? JSON.stringify(record, null, 2).split("\n").map((l) => `data: ${l}`).join("\n") : `data: ${JSON.stringify(record)}`;
        res.write(`id: v1.3\nevent: run\n${data}\n\n`);
        if (mode === "finish" || mode === "tools" || mode === "pretty") res.end("event: done\ndata: {}\n\n");
        // "drop": the connection is cut under the stream, as a network blip does (FOL-563).
        if (mode === "drop") setTimeout(() => req.socket.destroy(), 50);
        // "eof": the server closes the stream in good order, without `done`, while the run is live (FOL-563).
        if (mode === "eof") res.end();
        // "heartbeat": after the one frame, only SSE comments, every 100 ms, for as long as the socket lives (FOL-563).
        if (mode === "heartbeat") {
          const beat = setInterval(() => res.write(": keep-alive\n\n"), 100);
          timers.add(beat);
          res.on("close", () => clearInterval(beat));
        }
        return;
      }
      if (url === "/v1/projects/ws/runs/r1") {
        // `reads`, one entry per read: "html" a proxy's 200 page, "500" a retryable failure, "slow" the record after
        // `slowMs`; then the record.
        readTimes.push(performance.now());
        const readMode = readModes[reads++] ?? "ok";
        // "429-after-60": too many requests, come back in a minute.
        if (readMode === "429-after-60") {
          res.writeHead(429, { "content-type": "application/json", "retry-after": "60" });
          res.end(JSON.stringify({ error: "slow down" }));
          return;
        }
        // "html-503-after-2": a proxy's 503 page (not JSON) that says come back in two seconds (FOL-579).
        if (readMode === "html-503-after-2") {
          res.writeHead(503, { "content-type": "text/html", "retry-after": "2" });
          res.end("<html><head><title>503 Service Unavailable</title></head></html>");
          return;
        }
        if (readMode === "html") {
          res.writeHead(200, { "content-type": "text/html" });
          res.end("<html><body>proxy says hi</body></html>");
          return;
        }
        if (readMode === "500") {
          res.writeHead(500, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "broken" }));
          return;
        }
        // "503-after": busy, come back in a second — the transport would send a second GET after it.
        if (readMode === "503-after") {
          res.writeHead(503, { "content-type": "application/json", "retry-after": "1" });
          res.end(JSON.stringify({ error: "busy" }));
          return;
        }
        // "unknown": this run, with a status the platform never sends — no verdict.
        if (readMode === "unknown") {
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ id: "r1", status: "unavailable" }));
          return;
        }
        if (readMode === "slow") {
          polls++;
          const record = runRecord(polls > liveFor ? "completed" : "running", connections);
          // The client gave up on the read before its answer.
          res.on("close", () => {
            if (!res.writableEnded) hungUp++;
          });
          setTimeout(() => {
            if (res.destroyed) return;
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify(record));
          }, slowMs);
          return;
        }
        if (readsFail) {
          res.writeHead(503, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "unavailable" }));
          return;
        }
        polls++;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(runRecord(polls > liveFor ? "completed" : "running", connections)));
        return;
      }
      res.writeHead(404);
      res.end("{}");
    });
    server.on("connection", (s) => {
      sockets.add(s);
      s.on("close", () => sockets.delete(s));
    });
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      resolve({
        url: `http://127.0.0.1:${port}`,
        connections: () => connections,
        connectTimes: () => connectTimes,
        reads: () => reads,
        readTimes: () => readTimes,
        stalledClosedAtConnect: () => stalledClosedAtConnect,
        hungUp: () => hungUp,
        versionAsks: () => versionAsks,
        close: () => {
          for (const t of timers) clearInterval(t);
          for (const s of sockets) s.destroy();
          server.close();
        },
      });
    });
  });
}

// Awaited, never spawnSync — the fake platform answers from this process.
function run(args: string[], extraEnv: Record<string, string> = {}): Promise<{ out: string; code: number }> {
  return new Promise((resolve) => {
    const child = spawn((process.env.KODER_RUNTIME || process.execPath), [CLI, ...args], {
      env: { ...process.env, FOLDRUN_HOME: "/nonexistent/foldrun-home", FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", ...extraEnv },
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => resolve({ out, code: code ?? 1 }));
  });
}

// Allow the initial loopback POST time to complete under suite load.
// FOLDRUN_FOLLOW_BACKOFF_MS=0: a reconnect does not wait (FOL-563).
const QUICK = { FOLDRUN_TIMEOUT: "2", FOLDRUN_FOLLOW_BACKOFF_MS: "0" };

// The idle clock uses four times the environment timeout. --timeout keeps HTTP requests on their own clock.
const SHORT_IDLE = { ...QUICK, FOLDRUN_TIMEOUT: "0.25" };

test("a stream that goes quiet is reconnected, and the lines already printed are not printed again", async () => {
  const p = await fakePlatform(["stall", "finish"]);
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--timeout", "2", "--url", p.url, "--token", "k"], SHORT_IDLE);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /went quiet for 1s; reconnecting · attempt 1/);
    assert.equal(p.connections(), 2);
    assert.equal((r.out.match(/line 1$/gm) ?? []).length, 1, "the first line is printed once across both connections");
    assert.match(r.out, /✓.*completed/);
  } finally {
    p.close();
  }
});

test("a run that cannot be seen past the budget is given up on, with where to look, and is not stopped (FOL-563)", async () => {
  // The stream answers once, then is refused every time; every status read fails (FOL-579: the stream is tried between
  // reads, and a stream that answered would be contact — so it must fail too for sight to be lost).
  const p = await fakePlatform(["eof", ...Array(200).fill("503")], { readsFail: true });
  try {
    const started = performance.now();
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], { ...QUICK, FOLDRUN_FOLLOW_BACKOFF_MS: "100", FOLDRUN_FOLLOW_BUDGET_MS: "1500" });
    assert.notEqual(r.code, 0);
    assert.match(r.out, /retrying \(network\) · attempt 1/);
    assert.match(r.out, /lost sight of r1 for \d+s/);
    assert.match(r.out, /NOT stopped/);
    assert.match(r.out, /foldrun logs r1 --to ws --follow/);
    assert.match(r.out, /\/dashboard\/ws\/runs\/r1/);
    assert.ok(performance.now() - started < 15_000, "it did not wait on the socket");
  } finally {
    p.close();
  }
});

test("a stream that drops five times while the run is live is resumed each time and ends with the finished run (FOL-563)", async () => {
  const p = await fakePlatform(["drop", "drop", "drop", "drop", "drop", "finish"]);
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], QUICK);
    assert.equal(r.code, 0, r.out);
    assert.equal(p.connections(), 6, r.out);
    assert.match(r.out, /retrying \(network\) · attempt 1/);
    assert.equal((r.out.match(/retrying \(network\)/g) ?? []).length, 5, r.out);
    assert.doesNotMatch(r.out, /reconnecting \(/);
    assert.match(r.out, /✓.*completed/);
  } finally {
    p.close();
  }
});

test("R6-3. a stream that ends in good order without `done` while the run is live is reconnected, not taken as the end", async () => {
  const p = await fakePlatform(["eof", "eof", "finish"]);
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], QUICK);
    assert.equal(r.code, 0, r.out);
    assert.equal(p.connections(), 3, r.out);
    assert.ok(p.reads() >= 2, "the run was read after each early end");
    assert.match(r.out, /stream ended while the run is still live; retrying \(network\) · attempt 1/);
    assert.match(r.out, /✓.*completed/);
  } finally {
    p.close();
  }
});

test("R6-4. a 503 or 429 when the stream is reopened is retried inside the budget, not the end of the watch", async () => {
  const p = await fakePlatform(["503", "429", "finish"]);
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], QUICK);
    assert.equal(r.code, 0, r.out);
    assert.equal(p.connections(), 3, r.out);
    assert.match(r.out, /HTTP 503; retrying \(network\)/);
    assert.match(r.out, /HTTP 429; retrying \(network\)/);
    assert.match(r.out, /✓.*completed/);
  } finally {
    p.close();
  }
});

test("R6-5. a backoff that uses up the budget ends the watch: no status read after the deadline", async () => {
  const p = await fakePlatform(["eof", "finish"], { reads: ["500"] });
  try {
    const started = performance.now();
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], { ...QUICK, FOLDRUN_FOLLOW_BACKOFF_MS: "5000", FOLDRUN_FOLLOW_BUDGET_MS: "1500" });
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out, /lost sight of r1/);
    assert.match(r.out, /NOT stopped/);
    assert.equal(p.reads(), 1, "the wait was cut to the deadline and nothing was read after it");
    assert.equal(p.connections(), 1, "the watch was not resumed");
    assert.ok(performance.now() - started < 5_000, "never waited longer than the time left");
  } finally {
    p.close();
  }
});

test("R6-5. a run read that comes back after the deadline does not resume the watch", async () => {
  const p = await fakePlatform(["eof", "finish"], { reads: ["slow"], slowMs: 1600 });
  try {
    // EOF starts the read immediately. Its answer falls between the 1.1 s follow budget and the 2 s HTTP timeout.
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], { ...QUICK, FOLDRUN_FOLLOW_BUDGET_MS: "1100" });
    assert.notEqual(r.code, 0, r.out);
    // The read is ended at the deadline (R7-2), so its late answer is never seen.
    assert.match(r.out, /lost sight of r1 for \d+s while it is perhaps still running/);
    assert.equal(p.reads(), 1);
    assert.equal(p.hungUp(), 1);
    assert.equal(p.connections(), 1, "a late read did not buy a reconnect");
  } finally {
    p.close();
  }
});

test("R6-6. a 200 that is not the run (a proxy's HTML page) is neither contact nor a finished run: it is read again", async () => {
  // EOF triggers the status read immediately.
  const p = await fakePlatform(["eof", "finish"], { reads: ["html"] });
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], QUICK);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /answer was not run r1; retrying \(network\)/);
    // FOL-579: after the page, the stream is tried again (not a second read), and it brings the finished run.
    assert.equal(p.reads(), 1, "the page, then back to the stream");
    assert.equal(p.connections(), 2, "the live run was followed again");
    assert.match(r.out, /✓.*completed/);
  } finally {
    p.close();
  }
});

test("R7-1. a wait after a live run read that uses up the budget ends the watch: the stream is not reopened past the deadline", async () => {
  const p = await fakePlatform(["eof", "finish"]);
  try {
    const started = performance.now();
    // After EOF the read says running (contact); the 5 s backoff is cut to the 1.5 s left, and then the deadline.
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], { ...QUICK, FOLDRUN_FOLLOW_BACKOFF_MS: "5000", FOLDRUN_FOLLOW_BUDGET_MS: "1500" });
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out, /lost sight of r1 for \d+s while it is still running/);
    assert.match(r.out, /NOT stopped/);
    assert.equal(p.reads(), 1, r.out);
    assert.equal(p.connections(), 1, "no reconnect after the deadline: its first frame would have reset the clock");
    assert.doesNotMatch(r.out, /✓.*completed/);
    assert.ok(performance.now() - started < 5_000);
  } finally {
    p.close();
  }
});

test("R7-2. a status read is one GET: a 503 with Retry-After is not retried by the transport past the deadline", async () => {
  const p = await fakePlatform(["eof", "finish"], { reads: ["503-after"] });
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], { ...QUICK, FOLDRUN_FOLLOW_BACKOFF_MS: "5000", FOLDRUN_FOLLOW_BUDGET_MS: "1500" });
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out, /lost sight of r1/);
    assert.equal(p.reads(), 1, "no second GET from the transport's own retry");
    assert.equal(p.connections(), 1);
  } finally {
    p.close();
  }
});

test("R7-2. a status read's timeout is cut to the time left in the budget", async () => {
  // FOLDRUN_TIMEOUT=0.5: a read may take 0.5 s and the stream goes quiet at 2 s. With a 2.3 s budget about 0.3 s
  // is left when the read starts; it answers at 0.45 s, so the read is given up on at the deadline, not waited on.
  const p = await fakePlatform(["stall", "finish"], { reads: ["slow"], slowMs: 450 });
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], { FOLDRUN_TIMEOUT: "0.5", FOLDRUN_FOLLOW_BACKOFF_MS: "0", FOLDRUN_FOLLOW_BUDGET_MS: "2300" });
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out, /lost sight of r1/);
    assert.match(r.out, /did not answer GET .* within 0\.\d+s/);
    assert.equal(p.reads(), 1);
    assert.equal(p.hungUp(), 1, "the read was ended at the deadline");
    assert.equal(p.connections(), 1);
  } finally {
    p.close();
  }
});

test("R9-1. a run read while the stream keeps failing is handed to onRun, as a stream frame is (a question it shows opens)", async () => {
  const p = await fakePlatform(["503", "finish"]);
  const set = { FOLDRUN_HOME: fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-")), FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", ...QUICK };
  const keep = Object.fromEntries(Object.keys(set).map((k) => [k, process.env[k]]));
  Object.assign(process.env, set);
  try {
    const { followRemote } = await import("../src/commands.mjs");
    const got: { status: string; connections: number }[] = [];
    const end = await followRemote(p.url, { token: "k" }, "ws", "r1", new Map(), new Map(), {
      quiet: true,
      onRun: (r: any) => got.push({ status: r.status, connections: p.connections() }),
    });
    assert.equal(end?.status, "completed");
    assert.equal(p.reads(), 1, "the run was read once, after the 503");
    assert.deepEqual(got[0], { status: "running", connections: 1 }, "the read's record reached onRun before the stream was reopened");
    assert.equal(got.at(-1)?.status, "completed", "and the stream's frames after it");
  } finally {
    for (const [k, v] of Object.entries(keep)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    p.close();
  }
});

test("R9-2. a status read answered 503 with Retry-After is not followed by another ask before then", async () => {
  const p = await fakePlatform(["503", "finish"], { reads: ["503-after"] });
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], { ...QUICK, FOLDRUN_FOLLOW_BUDGET_MS: "10000" });
    assert.equal(r.code, 0, r.out);
    // Since FOL-579 the next ask after a failed read is the stream; it waited for Retry-After: 1 all the same.
    const [read] = p.readTimes();
    const next = p.connectTimes()[1]!;
    assert.ok(next - read >= 900, `the next ask waited for Retry-After: 1 (it came after ${next - read} ms)`);
    assert.match(r.out, /✓.*completed/);
  } finally {
    p.close();
  }
});

test("R9-2. a Retry-After longer than the budget is waited only to the deadline, then the watch ends", async () => {
  const p = await fakePlatform(["503", "finish"], { reads: ["429-after-60"] });
  try {
    const started = performance.now();
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], { ...QUICK, FOLDRUN_FOLLOW_BUDGET_MS: "1500" });
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out, /lost sight of r1/);
    assert.equal(p.reads(), 1, "not read again before Retry-After, nor after the deadline");
    assert.equal(p.connections(), 1);
    assert.ok(performance.now() - started < 6_000, "the 60 s Retry-After was cut to the time left");
  } finally {
    p.close();
  }
});

test("a busy status read exhausts the watch budget before the stream can reopen", async () => {
  const transport = `
    globalThis.fetch = async (url, init) => {
      if (init.method === "POST") return Response.json({ runId: "r1" });
      if (new URL(url).pathname.endsWith("/stream")) {
        console.error("opened stream");
        return Response.json({ error: "unavailable" }, { status: 503 });
      }
      console.error("read status");
      return Response.json({ code: "busy_account" }, { status: 429, headers: { "retry-after": "60" } });
    };
  `;
  const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", "https://platform.test", "--token", "k"], {
    ...QUICK, FOLDRUN_FOLLOW_BUDGET_MS: "500",
    NODE_OPTIONS: "--import=data:text/javascript;base64," + Buffer.from(transport).toString("base64"),
  });
  assert.notEqual(r.code, 0, r.out);
  assert.match(r.out, /lost sight of r1/);
  assert.equal(r.out.match(/read status/g)?.length, 1);
  assert.equal(r.out.match(/opened stream/g)?.length, 1);
});

test("FOL-579 1. a proxy's HTML 503 on the status read that says Retry-After: 2 is not asked again before then", async () => {
  const p = await fakePlatform(["503", "finish"], { reads: ["html-503-after-2"] });
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], { ...QUICK, FOLDRUN_FOLLOW_BUDGET_MS: "15000" });
    assert.equal(r.code, 0, r.out);
    const [read] = p.readTimes();
    const next = p.connectTimes()[1]!;
    assert.ok(next - read >= 1900, `waited for the page's Retry-After: 2 (the next ask came after ${next - read} ms)`);
    assert.match(r.out, /✓.*completed/);
  } finally {
    p.close();
  }
});

test("FOL-579 2. the stream's own 503 with Retry-After: 2 is honoured after a live status read: the reconnect waits for it", async () => {
  const p = await fakePlatform(["503-after-2", "finish"]);
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], { ...QUICK, FOLDRUN_FOLLOW_BUDGET_MS: "15000" });
    assert.equal(r.code, 0, r.out);
    const [first, second] = p.connectTimes();
    assert.ok(second! - first! >= 1900, `the reconnect waited for Retry-After: 2 (it came after ${second! - first!} ms)`);
    assert.ok(p.reads() >= 1, "the run was read in between");
    assert.match(r.out, /✓.*completed/);
  } finally {
    p.close();
  }
});

test("FOL-579 3. while the status read keeps failing, the stream is tried again between reads: a stream that is back ends the watch", async () => {
  // Every status read fails (503); the stream fails once, then is back with the finished run.
  const p = await fakePlatform(["503", "finish"], { readsFail: true });
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], { ...QUICK, FOLDRUN_FOLLOW_BUDGET_MS: "20000" });
    assert.equal(r.code, 0, r.out);
    assert.equal(p.connections(), 2, "the stream was tried again after the failed read");
    assert.equal(p.reads(), 1, "one failed read, not a loop of them for the whole budget");
    assert.match(r.out, /✓.*completed/);
  } finally {
    p.close();
  }
});

test("FOL-579 4. the stream's Retry-After: 2 still stands when the status read in between fails with none: the stream is not reopened early", async () => {
  // The stream says come back in two seconds; the status read fails (503, no Retry-After); the stream must still wait.
  const p = await fakePlatform(["503-after-2", "finish"], { readsFail: true });
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], { ...QUICK, FOLDRUN_FOLLOW_BUDGET_MS: "15000" });
    assert.equal(r.code, 0, r.out);
    const [first, second] = p.connectTimes();
    assert.ok(second! - first! >= 1900, `the stream waited for its own Retry-After: 2 across the failed read (it came back after ${second! - first!} ms)`);
    assert.match(r.out, /✓.*completed/);
  } finally {
    p.close();
  }
});

test("R9-3. a stream answered 503 whose body stalls is closed before the reconnect: no socket left per try", async () => {
  const p = await fakePlatform(["503-stall", "503-stall", "finish"]);
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], QUICK);
    assert.equal(r.code, 0, r.out);
    assert.equal(p.connections(), 3, r.out);
    assert.match(r.out, /HTTP 503; retrying \(network\)/);
    // Each stalled answer was ended by the client before it opened the next stream.
    assert.deepEqual(p.stalledClosedAtConnect(), [0, 1, 2]);
    assert.match(r.out, /✓.*completed/);
  } finally {
    p.close();
  }
});

test("R7-3. a stream that sends only heartbeats goes quiet: comments are not run frames", async () => {
  const p = await fakePlatform(["heartbeat", "finish"]);
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--timeout", "2", "--url", p.url, "--token", "k"], SHORT_IDLE);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /went quiet for 1s; reconnecting · attempt 1/);
    assert.equal(p.reads(), 1, "the run was read");
    assert.equal(p.connections(), 2);
    assert.match(r.out, /✓.*completed/);
  } finally {
    p.close();
  }
});

test("R7-3. an open stream is ended at the budget's deadline, counted from the last run frame, whatever its idle clock", async () => {
  const p = await fakePlatform(["heartbeat", "finish"]);
  try {
    const started = performance.now();
    // FOLDRUN_TIMEOUT=5: the idle clock alone would be 20 s; the 1.5 s budget ends the stream first.
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], { FOLDRUN_TIMEOUT: "5", FOLDRUN_FOLLOW_BACKOFF_MS: "0", FOLDRUN_FOLLOW_BUDGET_MS: "1500" });
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out, /went quiet for [12]s — lost sight of r1/); // ~1.5 s: rounds either way (CI flake 29 Nov)
    assert.match(r.out, /NOT stopped/);
    assert.equal(p.reads(), 0, "no read past the deadline");
    assert.equal(p.connections(), 1);
    assert.ok(performance.now() - started < 8_000, "the heartbeats did not hold it open");
  } finally {
    p.close();
  }
});

test("R7-4. a run read with a status the platform never sends is a bad read, retried, not the end of the watch", async () => {
  const p = await fakePlatform(["eof", "finish"], { reads: ["unknown"] });
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], QUICK);
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /✗ unavailable/);
    assert.match(r.out, /answer was not run r1; retrying \(network\)/);
    // FOL-579: after the bad read, the stream again, which brings the finished run.
    assert.equal(p.reads(), 1, "the unknown status, then back to the stream");
    assert.equal(p.connections(), 2);
    assert.match(r.out, /✓.*completed/);
  } finally {
    p.close();
  }
});

test("R8-1. a stream frame with a status the platform never sends is ignored: a clean end after it is not the run ending", async () => {
  const p = await fakePlatform(["unknown-eof", "finish"]);
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], QUICK);
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /unavailable/, "the invalid frame was neither shown nor returned");
    assert.match(r.out, /stream ended while the run is still live/);
    assert.equal(p.reads(), 1, "the run was read after the early end");
    assert.equal(p.connections(), 2, "the live run was followed again");
    assert.match(r.out, /✓.*completed/);
  } finally {
    p.close();
  }
});

test("R8-2. a status read that times out at the deadline does not then probe routes past it", async () => {
  // The API has an approved front (loopback, test-only): a stalled read would ask /v1/version of the main name and
  // then of the front, up to 6 s each. Both take the ask and never answer.
  const front = http.createServer(() => {});
  const frontSockets = new Set<import("node:stream").Duplex>();
  front.on("connection", (s) => {
    frontSockets.add(s);
    s.on("close", () => frontSockets.delete(s));
  });
  let frontAsks = 0;
  front.on("request", () => frontAsks++);
  await new Promise<void>((ok) => front.listen(0, "127.0.0.1", () => ok()));
  const frontUrl = `http://127.0.0.1:${(front.address() as { port: number }).port}`;
  const p = await fakePlatform(["stall", "finish"], { reads: ["slow"], slowMs: 450, versionHangs: true });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-r8-2-"));
  try {
    const started = performance.now();
    // As R7-2: the read starts with about 0.3 s left and is ended at the deadline.
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], {
      FOLDRUN_HOME: home,
      FOLDRUN_TEST_FRONTS: JSON.stringify({ [p.url]: [frontUrl] }),
      FOLDRUN_TIMEOUT: "0.5",
      FOLDRUN_FOLLOW_BACKOFF_MS: "0",
      FOLDRUN_FOLLOW_BUDGET_MS: "2300",
    });
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out, /lost sight of r1/);
    assert.equal(p.hungUp(), 1, "the read was ended at the deadline");
    assert.equal(p.versionAsks(), 0, "no route probing at the main name after the deadline");
    assert.equal(frontAsks, 0, "nor at the front");
    assert.ok(performance.now() - started < 6_000, `the watch ended at the deadline, not after route probing (${performance.now() - started} ms)`);
  } finally {
    p.close();
    for (const s of frontSockets) s.destroy();
    front.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("R8-3. a request clock that is not whole milliseconds (1.001 s) is sent, not refused by AbortSignal.timeout", async () => {
  // 1.001 × 1000 is 1000.9999999999999, which AbortSignal.timeout refuses before fetch runs: the start and every status
  // read failed as "could not reach" and the watch was retried until its budget.
  const p = await fakePlatform(["eof", "finish"]);
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"], { FOLDRUN_TIMEOUT: "1.001", FOLDRUN_FOLLOW_BACKOFF_MS: "0", FOLDRUN_FOLLOW_BUDGET_MS: "3000" });
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /could not reach|out of range/);
    assert.equal(p.reads(), 1, "the status read went out");
    assert.equal(p.connections(), 2);
    assert.match(r.out, /✓.*completed/);
  } finally {
    p.close();
  }
});

test("a run that finished while the stream was quiet is reported from the record, not waited on", async () => {
  const p = await fakePlatform(["stall"], { liveFor: 0 });
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--timeout", "2", "--url", p.url, "--token", "k"], SHORT_IDLE);
    assert.equal(r.code, 0, r.out);
    assert.equal(p.connections(), 1, "no reconnect for a run that is over");
    assert.match(r.out, /✓.*completed/);
  } finally {
    p.close();
  }
});

test("a tool call — a start then a completion sharing its id — prints one line, with the duration", async () => {
  const p = await fakePlatform(["tools"]);
  try {
    // No stall here, so no short clock: 0.25 s a request failed it on a busy machine.
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"]);
    assert.equal(r.code, 0, r.out);
    // The bug printed every call twice, once per event; now the paired
    // events of `bash` collapse to a single line, and it carries the ms. It is titled Run (FOL-608).
    const bash = (r.out.match(/^.*\bRun\b.*$/gm) ?? []);
    assert.equal(bash.length, 1, `bash printed once, not per event:\n${r.out}`);
    assert.match(bash[0], /1200ms/);
    // `grep` never completed; its start is flushed once, without a duration.
    // An unknown name shows as its name in words (FOL-608): grep → Grep.
    const grep = (r.out.match(/^.*\bGrep\b.*$/gm) ?? []);
    assert.equal(grep.length, 1, `grep start printed once:\n${r.out}`);
    assert.doesNotMatch(grep[0], /ms/);
    assert.match(r.out, /✓.*completed/);
  } finally {
    p.close();
  }
});

test("a frame whose JSON spans many data: lines — as the platform sends it — is read whole (19 Nov 2026)", async () => {
  // The CLI read only the first `data:` line ("{"), failed to parse it and
  // dropped every frame silently: no live run ever showed its tool calls.
  const p = await fakePlatform(["pretty"]);
  try {
    // No stall here, so no short clock: 0.25 s a request failed it on a busy machine.
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url, "--token", "k"]);
    assert.equal(r.code, 0, r.out);
    assert.equal((r.out.match(/^.*\bRun\b.*1200ms.*$/gm) ?? []).length, 1, r.out);
    assert.match(r.out, /✓.*completed/);
  } finally {
    p.close();
  }
});

test("toolSummary: the command, file or pattern from a captured input; nothing without one", async () => {
  const { toolSummary, plainText } = await import("../src/commands.mjs");
  // Agent output cannot drive the terminal (Codex): escape sequences and controls are dropped.
  assert.equal(toolSummary(JSON.stringify({ command: "ls\u001b[2K\u001b[1A\rapply it? \u001b]0;title\u0007ok" })), "ls apply it? ok");
  assert.equal(plainText("a\u001b[31mred\u001b[0m\u009b2Jb\u0000c\nd"), "aredbc\nd");
  assert.equal(toolSummary(JSON.stringify({ command: "node   --test\n" })), "node --test");
  assert.equal(toolSummary(JSON.stringify({ file_path: "snapshot/calc.mjs", content: "x" })), "snapshot/calc.mjs");
  assert.equal(toolSummary(JSON.stringify({ pattern: "mul\\(" })), "mul\\(");
  assert.equal(toolSummary(undefined), "");
  assert.equal(toolSummary("{not json"), "");
  assert.equal(toolSummary(JSON.stringify({ other: 1 })), "");
});

test("a refused key on logs --url and invoke --watch names the account that was sent", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const p = await fakePlatform([], { refuse: true });
  try {
    fs.writeFileSync(
      path.join(home, "credentials.json"),
      JSON.stringify({ current: "acme", profiles: { acme: { url: p.url, token: "k", account: "acme", role: "viewer", email: "a@acme.test" } } }),
    );
    const refused = await run(["logs", "--to", "ws", "--url", p.url], { FOLDRUN_HOME: home });
    assert.notEqual(refused.code, 0);
    assert.match(refused.out, /forbidden — acting as acme {2}acme · viewer · a@acme\.test/);
    assert.match(refused.out, /--profile <name> picks one/);
    const watched = await run(["invoke", "daily", "--to", "ws", "--watch", "--url", p.url], { FOLDRUN_HOME: home });
    assert.notEqual(watched.code, 0);
    assert.match(watched.out, /forbidden — acting as acme/);
  } finally {
    p.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});
