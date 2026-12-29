// Cloud /compact (compaction plan B2): one agent run of the conversation with `compact: true`, no folder sent,
// the summary's one-line answers, and the conversation lists: /resume headlines and the runs list label.
// The session tests drive a real terminal (a pty, through python3's pty module): run them outside the sandbox.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { serve, at, failing, WORKSPACES } from "./fake-platform.ts";
import { hintLine } from "../src/code-hints.mjs";
import { summaryLabel } from "../src/commands.mjs";
import { hasPty } from "./pty-support.ts";
import { typer } from "./pty-type.ts";

const WS = "/v1/projects/desk";

function repo(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-code-cc-"));
  const git = (...a: string[]) => execFileSync("git", ["-C", d, "-c", "user.email=t@t", "-c", "user.name=t", ...a]);
  git("init", "-q");
  fs.writeFileSync(path.join(d, "a.txt"), "a\n");
  git("add", "-A");
  git("commit", "-qm", "base");
  return d;
}

function onTerminal(args: string[], home: string) {
  const env = { ...process.env };
  delete env.BASH_ENV;
  delete env.ENV;
  const cli = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");
  const child = spawn("python3", ["-c", "import pty,sys; sys.exit(pty.spawn(sys.argv[1:]) >> 8)", (process.env.KODER_RUNTIME || process.execPath), cli, ...args], {
    env: { ...env, FOLDRUN_CODE_SANDBOX: "off", FOLDRUN_CODE_CLOUD_AT_MEMORY: "0", FOLDRUN_CODE_RESOURCES: process.env.FOLDRUN_TEST_RESOURCES ?? "off", FOLDRUN_HOME: home, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", SHELL: "/bin/sh", TERM: "dumb", COLUMNS: "200" },
  });
  let out = "";
  child.stdout.on("data", (x) => (out += x));
  child.stderr.on("data", (x) => (out += x));
  const done = new Promise<number>((r) => child.on("close", (code) => r(code ?? 1)));
  const until = async (re: RegExp, from = 0, ms = 15_000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const m = re.exec(out.slice(from));
      if (m) return from + m.index + m[0].length;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`waited for ${re} — the screen:\n${out}`);
  };
  return { send: typer(child), until, done, out: () => out, child };
}

const compactRun = (id: string, o: { status?: string; result?: string; lost?: number; compaction?: boolean } = {}) => ({
  id,
  flow: "adhoc:coder",
  status: o.status ?? "completed",
  startedAt: "2026-11-30T01:00:00.000Z",
  finishedAt: "2026-11-30T01:00:05.000Z",
  context: { id: "code-cc", compaction: o.compaction ?? true },
  steps: [{ agent: "coder", group: 1, status: o.status ?? "completed", attempts: 1, costUsd: 0.01, result: o.result ?? "SUMMARY-OF-IT", events: [], history: { seen: ["r1"], lost: o.lost ?? 0, cut: false, historyOk: true } }],
});

test("/compact in the cloud: one compact run of the context, nothing else sent; the one-line answers for success, lost turns, an older platform and a failure", { skip: hasPty ? false : "needs python3's pty", timeout: 90_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const runs: Record<string, any> = {
    "run-cc-1": compactRun("run-cc-1"),
    "run-cc-2": compactRun("run-cc-2", { lost: 3 }),
    "run-cc-3": compactRun("run-cc-3", { status: "failed", result: "" }),
    "run-cc-5": compactRun("run-cc-5", { compaction: false }),
  };
  let n = 0;
  const s2 = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-cc/messages`]: () => ({ messages: [] }),
    [`POST ${WS}/agents/coder/run`]: (body) => {
      const b = JSON.parse(body);
      if (b.task === "old") return failing(400, { error: "compact: unknown field" });
      n++;
      // The platform echoes `compact: true` when it took the field; one that ignored it says nothing of it.
      return { ok: true, runId: b.task === "ignored" ? "run-cc-5" : `run-cc-${n}`, context: "code-cc", ...(b.task === "ignored" ? {} : { compact: true }) };
    },
    [`POST ${WS}/runs/run-cc-5/stop`]: () => ({ ok: true }),
    ...Object.fromEntries(Object.entries(runs).map(([id, r]) => [`GET ${WS}/runs/${id}`, () => r])),
  });
  const t = onTerminal(["code", d, "--cloud", "--to", "desk", "--context", "code-cc", "--url", s2.url, "--token", "k"], home);
  try {
    let pos = await t.until(/\w ❯ /);

    t.send("/compact\r");
    pos = await t.until(/cloud conversation summarised — the next cloud turn starts from it\r?\n/, pos);
    assert.doesNotMatch(t.out().slice(pos - 120, pos), /not in it/);
    pos = await t.until(/\w ❯ /, pos);

    t.send("/compact the schema decisions\r");
    pos = await t.until(/cloud conversation summarised — the next cloud turn starts from it \(3 earlier turns were not in it\)/, pos);
    pos = await t.until(/\w ❯ /, pos);

    t.send("/compact old\r");
    pos = await t.until(/does not support summarising a cloud conversation yet/, pos);
    pos = await t.until(/\w ❯ /, pos);

    // A run that failed (its record says so): the conversation is as it was.
    t.send("/compact fail\r");
    pos = await t.until(/the summary was not confirmed — the cloud conversation is as it was/, pos);
    pos = await t.until(/\w ❯ /, pos);

    // An older platform that ignored the field (its start answer does not echo `compact`): the run is stopped, never a summary.
    t.send("/compact ignored\r");
    pos = await t.until(/does not support summarising a cloud conversation yet/, pos);
    pos = await t.until(/\w ❯ /, pos);

    const posts = s2.seen.filter((x) => x.method === "POST" && x.url.endsWith("/agents/coder/run"));
    assert.equal(posts.length, 5);
    const first = JSON.parse(posts[0]!.body);
    assert.equal(first.compact, true);
    assert.equal(first.context, "code-cc");
    assert.equal(first.task, "", "no 'keep' text: an empty task");
    assert.match(String(first.request), /^[0-9a-f-]{36}$/, "a request id, as a turn's start has");
    assert.equal(posts[0]!.headers["idempotency-key"], first.request, "and the same id as the idempotency key");
    for (const k of ["snapshot", "messages", "inputs", "test", "customer"]) assert.ok(!(k in first), `no ${k} field`);
    assert.equal(JSON.parse(posts[1]!.body).task, "the schema decisions", "what the person wants kept is the task");
    assert.equal(s2.seen.filter((x) => x.url.endsWith("/snapshots")).length, 0, "no folder was packed or sent");

    assert.ok(s2.seen.some((x) => x.method === "POST" && x.url.endsWith("/runs/run-cc-5/stop")), "the run of a platform that ignored the field was stopped");

    t.send("/quit\r");
    await t.done;
  } finally {
    t.child.kill("SIGKILL");
    await s2.close();
  }
});

test("hints: both sides say /compact summarises it", () => {
  assert.match(hintLine("big", { tokens: 150_000, side: "cloud" })!, /\/compact summarises it$/);
  assert.match(hintLine("big", { tokens: 150_000, side: "local" })!, /\/compact summarises it$/);
  assert.doesNotMatch(hintLine("big", { tokens: 150_000, side: "cloud" })!, /resume new/);
});

test("a compaction run in a run list is labelled \"conversation summary\"; an ordinary run is not", () => {
  assert.equal(summaryLabel({ context: { id: "c", compaction: true } }, "adhoc:coder"), "adhoc:coder · conversation summary");
  assert.equal(summaryLabel({ context: { id: "c" } }, "adhoc:coder"), "adhoc:coder");
  assert.equal(summaryLabel({}, "daily"), "daily");
});

test("foldrun runs: the summary run of a conversation says so, and the ordinary turn does not", async () => {
  const row = (id: string, compaction: boolean) => ({ id, flow: "adhoc:coder", status: "completed", startedAt: "2026-11-30T01:00:00.000Z", steps: [], context: { id: "code-cc", ...(compaction ? { compaction: true } : {}) } });
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs": () => ({ runs: [row("run-turn", false), row("run-sum", true)] }),
    "/v1/projects/rank-desk/runs": () => ({ runs: [] }),
  });
  try {
    const r = await at(s.url, "runs", "--to", "blog-desk");
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /adhoc:coder · conversation summary[^\n]*run-sum/);
    assert.doesNotMatch(r.out.split("\n").find((l) => l.includes("run-turn")) ?? "", /conversation summary/);
  } finally {
    await s.close();
  }
});

test("/resume names a platform conversation by its last ordinary turn (lastSummary, lastStatus), never by a summary run; the number in a row is the number /resume <n> takes", { skip: hasPty ? false : "needs python3's pty", timeout: 60_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-rr/messages`]: () => ({ messages: [] }),
    [`GET ${WS}/sessions`]: () => ({ sessions: [{ context: "code-other", turns: 4, agent: "coder", lastRun: "run-ordinary", lastStatus: "completed", lastSummary: "Fixed the parser", lastAt: "2026-11-30T01:00:00.000Z" }] }),
  });
  const t = onTerminal(["code", d, "--cloud", "--to", "desk", "--context", "code-rr", "--url", s.url, "--token", "k"], home);
  try {
    let pos = await t.until(/\w ❯ /);
    t.send("/resume\r");
    // The picker: the row carries the conversation's own number, and no position number is put in front of it.
    pos = await t.until(/1\. Fixed the parser[^\n]*in the cloud · last turn completed/, pos);
    const row = /^.*1\. Fixed the parser.*$/m.exec(t.out().slice(pos - 300, pos + 100))?.[0] ?? "";
    assert.doesNotMatch(row, /\d\.\s+1\. Fixed/, row);
    assert.doesNotMatch(t.out().slice(pos - 300, pos), /summary of the conversation|conversation summary/i);
    t.send("\x1b");
    pos = await t.until(/\w ❯ /, pos);
    t.send("/quit\r");
    await t.done;
  } finally {
    t.child.kill("SIGKILL");
    await s.close();
  }
});

// ---------------------------------------------------------------- unit: compactCloud against the fake platform

import { compactCloud, cloudConversations } from "../src/commands.mjs";
import { commandMenu } from "../src/code-session.mjs";

process.env.FOLDRUN_CODE_COMPACT_RETRY_MS = "1";
process.env.FOLDRUN_HOME ??= fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));

function session(url: string, over: Record<string, any> = {}): any {
  return { url, flags: { token: "k", ...(over.flags ?? {}) }, ws: "desk", agent: "coder", dir: fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-cc-dir-")), context: "code-cc", costAccount: "acct", ...over, ...(over.flags ? { flags: { token: "k", ...over.flags } } : {}) };
}
const startsOf = (f: { seen: any[] }) => f.seen.filter((x) => x.method === "POST" && x.url.endsWith("/agents/coder/run"));
const stopsOf = (f: { seen: any[] }) => f.seen.filter((x) => x.method === "POST" && x.url.endsWith("/stop"));

function platform(run: () => unknown, o: { echo?: boolean; stop?: () => unknown; id?: string } = {}) {
  const id = o.id ?? "run-u-1";
  return serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`POST ${WS}/agents/coder/run`]: () => ({ ok: true, runId: id, context: "code-cc", ...(o.echo === false ? {} : { compact: true }) }),
    [`POST ${WS}/runs/${id}/stop`]: o.stop ?? (() => ({ ok: true })),
    [`GET ${WS}/runs/${id}`]: run,
  });
}

test("compact request carries test: true in a test session, and not otherwise", async () => {
  const f = await platform(() => compactRun("run-u-1"));
  try {
    const r = await compactCloud(session(f.url, { flags: { test: true } }), "");
    assert.equal(r.done, true);
    assert.equal(JSON.parse(startsOf(f)[0].body).test, true);
    const r2 = await compactCloud(session(f.url), "");
    assert.equal(r2.done, true);
    assert.ok(!("test" in JSON.parse(startsOf(f)[1].body)));
  } finally {
    f.close();
  }
});

test("success needs context.compaction, completed, no stopRequested and history.historyOk === true; anything else is 'not confirmed'", async () => {
  const noHistory = compactRun("run-u-1");
  delete (noHistory.steps[0] as any).history;
  const cases: Array<[string, any, boolean]> = [
    ["a proper compaction run", compactRun("run-u-1"), true],
    ["an ordinary run", compactRun("run-u-1", { compaction: false }), false],
    ["history not exposed", noHistory, false],
    ["historyOk false", (() => { const r: any = compactRun("run-u-1"); r.steps[0].history.historyOk = false; return r; })(), false],
    ["stop requested", { ...compactRun("run-u-1"), stopRequested: true }, false],
    ["failed", compactRun("run-u-1", { status: "failed" }), false],
  ];
  for (const [what, run, ok] of cases) {
    const f = await platform(() => run);
    try {
      const s = session(f.url);
      const r = await compactCloud(s, "");
      assert.equal(r.done, ok, what);
      if (!ok) assert.equal(r.notConfirmed, true, what);
      assert.ok(s.costUsd > 0, `${what}: the run's cost is recorded`);
    } finally {
      f.close();
    }
  }
});

test("a start answer that does not echo compact: the run is stopped (awaited), its cost recorded, never taken as a turn's answer", async () => {
  const f = await platform(() => ({ ...compactRun("run-u-1", { compaction: false }), status: "cancelled" }), { echo: false });
  try {
    const s = session(f.url);
    const r = await compactCloud(s, "");
    assert.equal(r.done, false);
    assert.equal(r.unsupported, true);
    assert.equal(stopsOf(f).length, 1);
    assert.ok(s.costUsd > 0);
  } finally {
    f.close();
  }
});

test("a state that stays unknown after the start is remembered; the next /compact polls that run and starts no new one", async () => {
  let up = false;
  const f = await platform(() => (up ? compactRun("run-u-1") : failing(404, { error: "down" })));
  try {
    const s = session(f.url);
    s.measure = { cloud: { tokens: 1000 } };
    const r = await compactCloud(s, "");
    assert.equal(r.done, false);
    assert.equal(r.unknownRun, "run-u-1");
    assert.equal(s.compactPending.runId, "run-u-1");
    assert.deepEqual(s.measure, { cloud: { tokens: 1000 } }, "the measure is kept");
    assert.ok(f.seen.filter((x) => x.url.endsWith("/runs/run-u-1")).length >= 4, "asked a few times");
    up = true;
    const r2 = await compactCloud(s, "");
    assert.equal(r2.done, true);
    assert.equal(startsOf(f).length, 1, "no second start");
    assert.equal(s.compactPending, undefined, "finished: no longer pending");
    // One hour past: a pending run is not polled any more.
    s.compactPending = { runId: "run-u-1", at: Date.now() - 3_700_000, context: "code-cc" };
    const r3 = await compactCloud(s, "");
    assert.equal(r3.done, true);
    assert.equal(startsOf(f).length, 2, "an hour later it starts afresh");
  } finally {
    f.close();
  }
});

test("Ctrl-C: the stop request is awaited; a refused one says it could not stop; a finished last look is used, with its cost", async () => {
  // Still running, stop accepted.
  let f = await platform(() => {
    queueMicrotask(() => process.emit("SIGINT"));
    return { ...compactRun("run-u-1"), status: "running" };
  });
  try {
    const r = await compactCloud(session(f.url), "");
    assert.equal(r.cancelled, true);
    assert.equal(stopsOf(f).length, 1);
  } finally {
    f.close();
  }
  // Still running, stop refused.
  f = await platform(() => {
    queueMicrotask(() => process.emit("SIGINT"));
    return { ...compactRun("run-u-1"), status: "running" };
  }, { stop: () => failing(404, { error: "no" }) });
  try {
    const r = await compactCloud(session(f.url), "");
    assert.equal(r.done, false);
    assert.equal(r.stopFailed, "run-u-1");
  } finally {
    f.close();
  }
  // The last look already showed it finished: that result is used, and its cost recorded.
  f = await platform(() => {
    queueMicrotask(() => process.emit("SIGINT"));
    return compactRun("run-u-1");
  });
  try {
    const s = session(f.url);
    const r = await compactCloud(s, "");
    assert.equal(r.done, true);
    assert.ok(s.costUsd > 0);
  } finally {
    f.close();
  }
});

test("Ctrl-C while the start's outcome is unknown: never 'stopped'; the request id is kept an hour; the next /compact looks it up (none: still pending, found: polled, no second start)", async () => {
  let request = "";
  let rows: any[] = [];
  const f = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`POST ${WS}/agents/coder/run`]: (body) => {
      request = JSON.parse(body).request;
      queueMicrotask(() => process.emit("SIGINT"));
      return { ok: true };
    },
    [`GET ${WS}/runs`]: () => ({ runs: rows.map((r) => ({ ...r, request })) }),
    [`POST ${WS}/runs/run-u-1/stop`]: () => ({ ok: true }),
    [`GET ${WS}/runs/run-u-1`]: () => compactRun("run-u-1"),
  });
  try {
    const s = session(f.url);
    const r = await compactCloud(s, "");
    assert.equal(r.cancelled, undefined, "never 'stopped'");
    assert.equal(r.startLost, request);
    assert.equal(s.compactPending.request, request);
    assert.equal(s.compactPending.context, "code-cc");
    const r2 = await compactCloud(s, "");
    assert.equal(r2.startLost, request, "not found: still pending");
    assert.equal(startsOf(f).length, 1, "no second start");
    assert.equal(s.compactPending.request, request);
    rows = [{ id: "run-u-1" }];
    const r3 = await compactCloud(s, "");
    assert.equal(r3.done, true);
    assert.equal(startsOf(f).length, 1, "found: polled, no second start");
    assert.equal(s.compactPending, undefined);
    // Not found after the hour: forgotten, a new start.
    s.compactPending = { request, at: Date.now() - 3_700_000, context: "code-cc" };
    await compactCloud(s, "");
    assert.equal(startsOf(f).length, 2);
  } finally {
    f.close();
  }
});

test("a run recovered by its request id that is no summary (context.compaction !== true) is stopped, its cost recorded, never left as a turn", async () => {
  let stopped = false;
  const f = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/runs`]: () => ({ runs: [{ id: "run-u-1", request: "req-1" }] }),
    [`POST ${WS}/runs/run-u-1/stop`]: () => ((stopped = true), { ok: true }),
    [`GET ${WS}/runs/run-u-1`]: () => ({ ...compactRun("run-u-1", { compaction: false }), status: stopped ? "cancelled" : "running" }),
  });
  try {
    const s = session(f.url);
    s.compactPending = { request: "req-1", at: Date.now(), context: "code-cc" };
    const r = await compactCloud(s, "");
    assert.equal(r.unsupported, true);
    assert.equal(stopsOf(f).length, 1);
    assert.ok(s.costUsd > 0, "cost recorded");
    assert.equal(s.compactPending, undefined);
    assert.equal(startsOf(f).length, 0);
  } finally {
    f.close();
  }
});

test("a start whose answer was lost and that startRun itself recovers by its request id is checked too: an ordinary run is stopped, never left to finish as a turn", async () => {
  let stopped = false;
  process.env.FOLDRUN_START_BACKOFF_MS = "0";
  const f = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    // The send reached the platform, its answer did not reach us.
    [`POST ${WS}/agents/coder/run`]: () => failing(502, { error: "bad gateway" }),
    [`GET ${WS}/runs`]: (_b, q) => ({ runs: q.get("request") ? [{ id: "run-u-1", request: q.get("request") }] : [] }),
    [`POST ${WS}/runs/run-u-1/stop`]: () => ((stopped = true), { ok: true }),
    [`GET ${WS}/runs/run-u-1`]: () => ({ ...compactRun("run-u-1", { compaction: false }), status: stopped ? "cancelled" : "running" }),
  });
  try {
    const s = session(f.url);
    const r = await compactCloud(s, "");
    assert.equal(r.unsupported, true, JSON.stringify(r));
    assert.equal(stopsOf(f).length, 1, "the ordinary run is stopped");
    assert.ok(s.costUsd > 0, "cost recorded");
  } finally {
    delete process.env.FOLDRUN_START_BACKOFF_MS;
    f.close();
  }
});

test("a failed stop keeps the run pending; the next /compact polls it and starts no second run", async () => {
  let refuse = true;
  const f = await platform(() => {
    if (refuse) queueMicrotask(() => process.emit("SIGINT"));
    return refuse ? { ...compactRun("run-u-1"), status: "running" } : compactRun("run-u-1");
  }, { stop: () => (refuse ? failing(404, { error: "no" }) : { ok: true }) });
  try {
    const s = session(f.url);
    const r = await compactCloud(s, "");
    assert.equal(r.stopFailed, "run-u-1");
    assert.equal(s.compactPending.runId, "run-u-1");
    refuse = false;
    const r2 = await compactCloud(s, "");
    assert.equal(r2.done, true);
    assert.equal(startsOf(f).length, 1);
    assert.equal(s.compactPending, undefined);
  } finally {
    f.close();
  }
});

test("missing echo and the detail cannot be read: the run id stays pending, cost not known yet; the next /compact records the cost once", async () => {
  let up = false;
  const f = await platform(() => (up ? { ...compactRun("run-u-1", { compaction: false }), status: "cancelled" } : failing(404, { error: "down" })), { echo: false });
  try {
    const s = session(f.url);
    const r = await compactCloud(s, "");
    assert.equal(r.unsupported, true);
    assert.equal(r.costUnknown, "run-u-1");
    assert.equal(s.compactPending.runId, "run-u-1");
    assert.ok(!s.costUsd, "no cost yet");
    up = true;
    const r2 = await compactCloud(s, "");
    assert.equal(r2.unsupported, true);
    assert.equal(r2.costUnknown, undefined);
    assert.equal(startsOf(f).length, 1);
    assert.equal(s.compactPending, undefined);
    const once = s.costUsd;
    assert.ok(once > 0);
    assert.equal(stopsOf(f).length, 1, "stopped once");
    await compactCloud(s, "");
    assert.equal(startsOf(f).length, 2, "after that a fresh start; the first run's cost is not added again");
    assert.ok(s.costUsd < once * 3);
  } finally {
    f.close();
  }
});

test("/resume: the number in a row is the number /resume <n> takes, and no automatic numbering is added", () => {
  const past = [
    { context: "c1", said: "Fixed the parser", at: "2026-11-30T01:00:00.000Z", mode: "cloud" },
    { context: "c2", said: "Wrote the docs", at: "2026-11-29T01:00:00.000Z", mode: "local" },
  ];
  const menu = commandMenu("/resume", { past } as any)!;
  assert.equal(menu.numbered, false);
  const rows = menu.choices.filter((x) => /^\/resume \d+$/.test(x.v));
  assert.equal(rows.length, 2);
  for (const x of rows) assert.ok(x.name.startsWith(`${x.v.slice("/resume ".length)}. `), `${x.name} agrees with ${x.v}`);
  assert.equal(rows[0]!.name, "1. Fixed the parser");
});

test("/resume: a conversation kept on this computer shows the platform's last ordinary turn status too", async () => {
  const f = await serve({
    [`GET ${WS}/sessions`]: () => ({ sessions: [
      { context: "code-kept", lastStatus: "failed", lastSummary: "x", lastAt: "2026-11-30T01:00:00.000Z" },
      { context: "code-other", lastStatus: "completed", lastSummary: "Fixed the parser", lastAt: "2026-11-30T01:00:00.000Z" },
    ] }),
  });
  try {
    const s = session(f.url, { context: "code-now", past: [{ context: "code-kept", said: "kept here", at: "2026-11-30T00:00:00.000Z", mode: "local" }] });
    const list = await cloudConversations(s);
    assert.equal(list.length, 2);
    assert.equal(list[0].context, "code-kept");
    assert.equal(list[0].lastStatus, "failed");
    assert.equal(list[0].said, "kept here");
    assert.equal(list[1].lastStatus, "completed");
  } finally {
    f.close();
  }
});

test("hint, local+cloud: the cloud size/break hint says how to reach /compact", () => {
  assert.match(hintLine("big", { tokens: 150_000, side: "cloud", away: true })!, /\/where cloud, then \/compact summarises it$/);
  assert.match(hintLine("break", { tokens: 150_000, minutes: 70, side: "cloud", away: true })!, /\/where cloud, then \/compact summarises it/);
  assert.doesNotMatch(hintLine("big", { tokens: 150_000, side: "cloud" })!, /\/where cloud/);
});
