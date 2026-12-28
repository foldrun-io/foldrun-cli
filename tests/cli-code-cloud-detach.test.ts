// FOL-648: cloud_jobs `detach: true`. A detached job is not stopped when the turn ends (a plain one is); the person's
// Ctrl-C or leaving the session stops it; its late result is delivered once to the next turn; a folder job's patch is
// kept unapplied; in a script's turn (-p) the job keeps running on the platform and the process does not wait.
//
//   node --test tests/cli-code-cloud-detach.test.ts
//
// The jobs tests start a fake platform on a local port (tests/fake-platform.ts): a sandbox that refuses listening
// sockets refuses them.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve } from "./fake-platform.ts";

process.env.FOLDRUN_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-detach-"));
process.env.FOLDRUN_START_BACKOFF_MS = "0";
const { startCloudJobs, stopCloudPool, stopDetachedJobs, takeCloudLateNote, cloudJobsTool, cloudJobsLines } = await import("../src/commands.mjs");
const { cloudJobsInput, cloudDetachedText } = await import("../src/code-cloud-jobs.mjs");

const flags = { token: "k" };
const pool = (): any => ({ jobs: [], results: [], next: 1, nudged: false, wake: new Set(), stopped: new Set(), unsure: false, unsureSaid: false });
const hooks = (p: any, over: any = {}): any => ({ pool: p, asked: false, at: { turn: 1, tid: null, context: "ctx" }, say: (f: () => void) => f(), approveApply: async () => false, changed: () => {}, approveUpload: async () => false, ...over });
const quiet = async <T>(f: () => Promise<T>): Promise<T> => {
  const log = console.log;
  console.log = () => {};
  try {
    return await f();
  } finally {
    console.log = log;
  }
};
const until = async (ok: () => boolean) => {
  for (let i = 0; i < 400 && !ok(); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(ok(), "timed out");
};

test("detach is accepted as a boolean and refused as anything else", () => {
  const cloud = { agents: ["coder"], own: "coder" };
  assert.deepEqual(cloudJobsInput({ tasks: ["a"], detach: true }, cloud), { folder: true, tasks: ["a"], agent: null, description: "", detach: true });
  assert.ok(!("detach" in (cloudJobsInput({ tasks: ["a"], detach: false }, cloud) as any)));
  assert.ok(!("detach" in (cloudJobsInput({ tasks: ["a"] }, cloud) as any)));
  assert.equal((cloudJobsInput({ tasks: ["a"], folder: false, detach: true }, cloud) as any).detach, true);
  for (const bad of ["yes", 1, null, {}, []]) assert.match((cloudJobsInput({ tasks: ["a"], detach: bad }, cloud) as any).problem, /detach must be true or false/, String(bad));
  assert.match((cloudJobsInput({ wait: true, detach: true }, cloud) as any).problem, /goes alone/);
  const tool = cloudJobsTool({ ...cloud, project: "desk" });
  assert.equal((tool.schema.properties as any).detach.type, "boolean");
  assert.match(tool.description, /detach: true/);
});

test("the detached text for a script's turn says where to look and that the job is not stopped", () => {
  const t = cloudDetachedText(["run-1"], "desk", true);
  assert.match(t, /keep running on the platform and are NOT stopped/);
  assert.match(t, /foldrun runs --to desk/);
  assert.match(t, /foldrun report <run> --to desk/);
  assert.match(t, /cost is read later from the platform/);
});

const fake = async (ids: string[], hold: Promise<void>) =>
  serve({
    "POST /v1/projects/desk/agents/coder/run": (() => {
      let k = 0;
      return () => ({ ok: true, runId: ids[k++] });
    })(),
    ...Object.fromEntries(
      ids.flatMap((id) => [
        [`GET /v1/projects/desk/runs/${id}`, async (_b: any, q: URLSearchParams) => {
          if (q.get("wait")) await hold;
          return { id, status: "completed", steps: [{ result: "Report: done." }] };
        }],
        [`POST /v1/projects/desk/runs/${id}/stop`, () => ({ ok: true })],
      ]),
    ),
  } as any);

const stopsOf = (p: any) => p.seen.filter((x: any) => x.method === "POST" && /\/stop$/.test(x.url)).map((x: any) => x.url.split("/").at(-2));

test("the turn's normal end stops a plain job and leaves a detached one; Ctrl-C and the session's close stop it", async () => {
  const gate = new Promise<void>(() => {});
  const p: any = await fake(["run-plain", "run-det", "run-det2"], gate);
  try {
    const s: any = { url: p.url, flags, ws: "desk", dir: os.tmpdir(), agent: "coder", context: "ctx", here: {}, ledger: [] };
    const pl = pool();
    const turn = new AbortController();
    const h = hooks(pl);
    await quiet(() => startCloudJobs(s, { folder: false, tasks: ["plain"], agent: "coder", description: "" }, turn.signal, h));
    await quiet(() => startCloudJobs(s, { folder: false, tasks: ["detached"], agent: "coder", description: "", detach: true }, turn.signal, h));
    assert.equal(pl.jobs.length, 2);
    assert.equal(pl.jobs[1].detached, true);
    assert.equal(s.cloudLog[1].detached, true);
    assert.notEqual(s.cloudLog[0].detached, true);
    // The turn ends normally.
    await quiet(() => stopCloudPool(s, pl, h.at, "turn-end"));
    assert.deepEqual(stopsOf(p), ["run-plain"], "the stop POST goes only for the plain job");
    // A turn that failed: the same.
    await quiet(() => stopCloudPool(s, pl, h.at, "turn-failure"));
    assert.deepEqual(stopsOf(p), ["run-plain"]);
    // /sessions jobs shows it running and detached.
    const rows = cloudJobsLines(s.cloudLog, "/w").join("\n").replace(/\x1b\[[0-9;]*m/g, "");
    assert.match(rows, /run-det · #2 · (queued|running) · detached/);
    assert.doesNotMatch(rows.split("\n").find((l: string) => l.includes("run-plain")) ?? "", /detached/);
    // The session closes: it is stopped now (once), and a second call sends nothing more.
    await quiet(() => stopDetachedJobs(s, "session"));
    assert.deepEqual(stopsOf(p), ["run-plain", "run-det"]);
    await quiet(() => stopDetachedJobs(s, "session"));
    assert.deepEqual(stopsOf(p), ["run-plain", "run-det"]);
    // Ctrl-C (the person's stop of the turn) stops a detached job too.
    const pl2 = pool();
    const h2 = hooks(pl2);
    await quiet(() => startCloudJobs(s, { folder: false, tasks: ["again"], agent: "coder", description: "", detach: true }, new AbortController().signal, h2));
    await quiet(() => stopCloudPool(s, pl2, h2.at, "person"));
    assert.deepEqual(stopsOf(p), ["run-plain", "run-det", "run-det2"]);
    // The plain job's watcher ends with its turn.
    turn.abort();
  } finally {
    p.close();
  }
});

test("a detached job finishing after the turn is kept, printed once as a row, and delivered once to the next turn", async () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => (release = r));
  const p: any = await fake(["run-late"], gate);
  try {
    const s: any = { url: p.url, flags, ws: "desk", dir: os.tmpdir(), agent: "coder", context: "ctx", here: {}, ledger: [] };
    const pl = pool();
    const turn = new AbortController();
    const h = hooks(pl);
    const answer = await quiet(() => startCloudJobs(s, { folder: false, tasks: ["slow"], agent: "coder", description: "", detach: true }, turn.signal, h));
    assert.match(answer.text, /Detached: run-late are NOT stopped/);
    // The turn ends and aborts its own signal: the watcher goes on.
    await quiet(() => stopCloudPool(s, pl, h.at, "turn-end"));
    turn.abort();
    pl.closed = true;
    assert.deepEqual(stopsOf(p), []);
    const rows: string[] = [];
    const log = console.log;
    console.log = (...a: unknown[]) => void rows.push(a.join(" "));
    try {
      release();
      await until(() => s.cloudLog[0].state === "done");
      await until(() => pl.jobs[0].settled);
    } finally {
      console.log = log;
    }
    assert.equal(rows.filter((r) => /run-late/.test(r)).length, 1, "one returned row");
    assert.equal(pl.jobs[0].counted, true, "its cost is counted when it finishes");
    const note = takeCloudLateNote(s);
    assert.match(note.text, /run run-late, done/);
    assert.match(note.text, /done\./);
    assert.equal(takeCloudLateNote(s).text, "", "once");
  } finally {
    p.close();
  }
});

test("a script's turn (-p): the job is not watched, not stopped, and the note says how to see it", async () => {
  const p: any = await fake(["run-h"], new Promise<void>(() => {}));
  try {
    const s: any = { url: p.url, flags, ws: "desk", dir: os.tmpdir(), agent: "coder", context: "ctx", here: {}, ledger: [], headless: {} };
    const pl = pool();
    const out: string[] = [];
    const log = console.log;
    console.log = (...a: unknown[]) => void out.push(a.join(" "));
    let answer: any;
    try {
      answer = await startCloudJobs(s, { folder: false, tasks: ["x"], agent: "coder", description: "", detach: true }, new AbortController().signal, hooks(pl));
    } finally {
      console.log = log;
    }
    assert.match(answer.text, /foldrun runs --to desk/);
    assert.match(answer.text, /foldrun report <run> --to desk/);
    assert.match(out.join("\n"), /keeps running on the platform and is not stopped/);
    assert.equal((await pl.jobs[0].finished, pl.jobs[0].done), false, "nothing waits for it");
    await quiet(() => stopCloudPool(s, pl, { turn: 1, tid: null, context: "ctx" }, "turn-end"));
    assert.deepEqual(stopsOf(p), []);
    assert.equal(p.seen.filter((x: any) => x.method === "GET" && /runs\/run-h/.test(x.url)).length, 0, "no watcher reads it");
  } finally {
    p.close();
  }
});

test("FOL-521: a cloud job the session starts is told which session started it, so it can report back; the task is listed as written", async () => {
  const p: any = await fake(["run-child"], Promise.resolve());
  try {
    const s: any = { url: p.url, flags, ws: "desk", dir: os.tmpdir(), agent: "coder", context: "code-1a2b3c4d5e6f7a8b", here: {}, ledger: [] };
    const pl = pool();
    const turn = new AbortController();
    const h = hooks(pl);
    await quiet(() => startCloudJobs(s, { folder: false, tasks: ["check the build"], agent: "coder", description: "" }, turn.signal, h));
    const start = p.seen.find((x: any) => x.method === "POST" && /\/agents\/coder\/run$/.test(x.url));
    assert.ok(start, "the job was started");
    const sent = JSON.parse(start.body);
    const taskSent = String(sent.task ?? sent.input?.task ?? "");
    assert.match(taskSent, /^\[You were started by the foldrun code session code-1a2b3c4d5e6f7a8b in project "desk"\./);
    assert.ok(taskSent.endsWith("check the build"), taskSent);
    assert.equal(s.cloudLog.at(-1).task, "check the build", "the session's own list shows the task as written");
    await quiet(() => stopCloudPool(s, pl, h.at, "turn-end"));
    turn.abort();
  } finally {
    p.close();
  }
});
