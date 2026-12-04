import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("crashShape: the error's kind and koder's own frames, never its message or a frame outside the package", async () => {
  const { crashShape } = await import("../src/code-feedback.mjs");
  const here = new URL("../src/code-feedback.mjs", import.meta.url).pathname;
  const err = new TypeError("secret /Users/ana/project/plan.md token=abc");
  err.stack = `TypeError: secret /Users/ana/project/plan.md\n    at doThing (${here}:10:5)\n    at /Users/ana/project/user.js:3:1\n    at x (node:internal/foo:1:1)`;
  const got = crashShape(err);
  assert.equal(got.kind, "TypeError");
  assert.deepEqual(got.frames, ["src/code-feedback.mjs:10:5"], "a position in a file koder ships, no function name");
  assert.doesNotMatch(JSON.stringify(got), /secret|ana|token/);
});

test("recentTrace: this process's lines only, safe fields only, never what was said", async () => {
  const { recentTrace } = await import("../src/code-feedback.mjs");
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "fb-")), "koder.log");
  fs.writeFileSync(file, [
    JSON.stringify({ t: "a", pid: 7, ev: "turn_step", step: "walls", ms: 448 }),
    JSON.stringify({ t: "b", pid: 8, ev: "turn_step", step: "walls", ms: 1 }),
    JSON.stringify({ t: "c", pid: 7, ev: "request", prompt: "my secret plan", text: "reply", what: "rm -rf x", error: "at /home/me/x Bearer abcdefghijklmnop", status: 500 }),
    "not json",
  ].join("\n"));
  const got = recentTrace({ pid: 7, file });
  assert.deepEqual(got, [{ t: "a", ev: "turn_step", step: "walls", ms: 448 }, { t: "c", ev: "request", status: 500 }]);
  assert.deepEqual(recentTrace({ pid: 7, file: null }), []);
});

test("fitContext keeps the context under the platform's limit, dropping the oldest trace lines first", async () => {
  const { fitContext, CONTEXT_BYTES } = await import("../src/code-feedback.mjs");
  const trace = [...Array(2000)].map((_, i) => ({ i, ev: "x".repeat(20) }));
  const ctx = fitContext({ mode: "local" }, trace) as any;
  assert.ok(Buffer.byteLength(JSON.stringify(ctx)) <= CONTEXT_BYTES);
  assert.equal(ctx.trace.at(-1).i, 1999, "the newest kept");
  assert.equal(ctx.mode, "local");
});

test("a crash is kept only once signed in, sent only to its own platform and account, once; kept on a network failure, dropped when malformed", async () => {
  const state = fs.mkdtempSync(path.join(os.tmpdir(), "fb-state-"));
  const was = process.env.XDG_STATE_HOME;
  process.env.XDG_STATE_HOME = state;
  try {
    const fb = await import("../src/code-feedback.mjs");
    const A = { url: "https://a.example", account: "acme" };
    fb.keepCrash(new Error("before sign-in"), "uncaughtException", "1.2.3");
    assert.equal(fs.existsSync(fb.pendingDir()) ? fs.readdirSync(fb.pendingDir()).length : 0, 0, "no binding, nothing kept");
    fb.bindCrashes(A);
    const boom = new Error(`boom at ${os.homedir()}/secret`);
    fb.keepCrash(boom, "uncaughtException", "1.2.3");
    fb.keepCrash(boom, "uncaughtException", "1.2.3");
    const dir = fb.pendingDir();
    const waiting = () => fs.readdirSync(dir).filter((n) => n.endsWith(".json"));
    assert.ok(dir.startsWith(state));
    assert.equal(waiting().length, 1, "the same crash again soon is not kept twice");
    assert.equal((fs.statSync(path.join(dir, waiting()[0]!)).mode & 0o777), 0o600);
    // Another platform: left alone.
    assert.equal(await fb.sendPendingCrashes({ url: "https://b.example", account: "acme" }, async () => assert.fail("sent elsewhere")), 0);
    assert.equal(waiting().length, 1);
    // A network failure: kept for the next start.
    assert.equal(await fb.sendPendingCrashes(A, async () => { throw Object.assign(new Error("offline"), { status: 0 }); }), 0);
    assert.equal(waiting().length, 1);
    // Reports turned off: nothing goes.
    assert.equal(await fb.sendPendingCrashes(A, async () => assert.fail("off"), () => false), 0);
    // Taken: removed, with the same request id every try.
    const sent: any[] = [];
    assert.equal(await fb.sendPendingCrashes(A, async (b, id) => { sent.push([b, id]); return { id: "fb_1" }; }), 1);
    assert.equal(waiting().length, 0);
    const [body, id] = sent[0];
    assert.equal(body.kind, "crash");
    assert.equal(body.requestId, id);
    assert.equal(body.client.name, "koder");
    assert.equal(body.context.error.kind, "Error");
    assert.equal(body.to, undefined, "the binding stays on this computer");
    assert.doesNotMatch(JSON.stringify(body), /boom|secret/);
    // The same crash after its report was sent is still a repeat: not kept (Codex).
    fb.keepCrash(boom, "uncaughtException", "1.2.3");
    assert.equal(waiting().length, 0);
    // Refused as malformed: dropped, never retried forever.
    fb.keepCrash(new TypeError("again"), "uncaughtException", "1.2.3");
    assert.equal(waiting().length, 1);
    assert.equal(await fb.sendPendingCrashes(A, async () => { throw Object.assign(new Error("bad"), { status: 400 }); }), 0);
    assert.equal(waiting().length, 0);
    // A file that is not koder's (a link, or world-readable): never sent.
    fs.writeFileSync(path.join(state, "other.json"), JSON.stringify({ kind: "crash", requestId: "00000000-0000-0000-0000-000000000000", to: A }));
    const mine = waiting().length ? "" : fs.readdirSync(dir).find((n) => n.startsWith("seen-"))!.slice(5, 13);
    fs.symlinkSync(path.join(state, "other.json"), path.join(dir, `${mine}-${Date.now()}-1-0123456789abcdef.json`));
    assert.equal(await fb.sendPendingCrashes(A, async () => assert.fail("link sent")), 0);
  } finally {
    if (was === undefined) delete process.env.XDG_STATE_HOME;
    else process.env.XDG_STATE_HOME = was;
  }
});

test("/status reports off is kept in a file of its own: other preferences written later never undo it", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "fb-home-"));
  const was = process.env.FOLDRUN_HOME;
  process.env.FOLDRUN_HOME = home;
  try {
    const cs = await import("../src/code-session.mjs");
    assert.ok(cs.reportsOffFile().startsWith(home), cs.reportsOffFile());
    assert.equal(cs.crashReportsOn(), true, "on by default");
    assert.equal(cs.setCrashReports(false), true);
    assert.equal(cs.crashReportsOn(), false);
    cs.writeCodePrefs({ theme: "light" });
    assert.equal(cs.crashReportsOn(), false, "a later preference write keeps it off");
    assert.equal(cs.setCrashReports(true), true);
    assert.equal(cs.crashReportsOn(), true);
  } finally {
    if (was === undefined) delete process.env.FOLDRUN_HOME;
    else process.env.FOLDRUN_HOME = was;
  }
});
