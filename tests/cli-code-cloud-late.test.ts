// FOL-642: the session's own record of its cloud jobs. `/sessions jobs` lists them (run id, state, age, last event),
// a job that finishes while no turn waits is kept and taken once into the next turn, and a patch kept in a temp file
// is shown with the command that puts it in.
//
//   node --test tests/cli-code-cloud-late.test.ts
//
// The job test starts a fake platform on a local port (tests/fake-platform.ts): a sandbox that refuses listening
// sockets refuses it.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { serve } from "./fake-platform.ts";

process.env.FOLDRUN_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-late-"));
process.env.FOLDRUN_START_BACKOFF_MS = "0";
const { startCloudJobs, cloudJobState, cloudJobsLines, takeCloudLateNote, cloudReapplyCommand, applyPatch } = await import("../src/commands.mjs");

const flags = { token: "k" };
const pool = (): any => ({ jobs: [], results: [], next: 1, nudged: false, wake: new Set(), stopped: new Set(), unsure: false, unsureSaid: false });
const hooks = (p: any): any => ({ pool: p, asked: false, at: { turn: 1, tid: null, context: "ctx" }, say: (f: () => void) => f(), approveApply: async () => false, changed: () => {}, approveUpload: async () => false });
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

test("the four states: queued, running, done, failed", () => {
  assert.equal(cloudJobState("queued"), "queued");
  assert.equal(cloudJobState("running"), "running");
  assert.equal(cloudJobState("completed"), "done");
  for (const x of ["failed", "stopped", "timed_out", "cancelled"]) assert.equal(cloudJobState(x), "failed", x);
});

test("/sessions jobs rows: run id, state, age, last event; a kept patch with the real command to put it in", () => {
  const now = Date.now();
  const log: any[] = [
    { id: "run-a", n: 1, task: "t", ws: "desk", startedAt: now - 95_000, state: "running", event: "reading the tests", context: "ctx" },
    { id: "run-b", n: 2, task: "t", ws: "desk", startedAt: now - 5_000, state: "failed", event: "failed — its patch does not apply", context: "ctx", patchPath: "/tmp/foldrun-patch-x/run-b.patch" },
  ];
  const lines = cloudJobsLines(log, "/work/app", now).join("\n").replace(/\x1b\[[0-9;]*m/g, "");
  assert.match(lines, /run-a · #1 · running · .*ago · reading the tests/);
  assert.match(lines, /run-b · #2 · failed · .*ago · failed — its patch does not apply/);
  assert.match(lines, /kept at \/tmp\/foldrun-patch-x\/run-b\.patch — put it in with: foldrun report run-b patch --to desk --apply --dir "\/work\/app"/);
  assert.doesNotMatch(lines.split("\n")[0], /kept at/);
});

test("the re-apply command is one that exists: foldrun report <run-id> patch --apply --dir", () => {
  assert.equal(cloudReapplyCommand("run-1", "desk"), "foldrun report run-1 patch --to desk --apply --dir <folder>");
  const src = fs.readFileSync(new URL("../src/commands.mjs", import.meta.url), "utf8");
  assert.match(src, /async function reportPatchCmd\(runId, flags, layout\)/);
  assert.match(src, /flags\.apply !== true/);
});

test("a finished job is taken into the next turn once, of its own conversation only; a turn never sent gives it back", () => {
  const s: any = { context: "ctx", cloudLog: [
    { id: "run-1", n: 1, task: "t", ws: "desk", startedAt: 0, state: "done", event: "completed", context: "ctx", held: "#1 (done): fix it Its report: all fixed.", told: false, patchPath: "/tmp/p/run-1.patch" },
    { id: "run-2", n: 2, task: "t", ws: "desk", startedAt: 0, state: "done", event: "completed", context: "other", held: "#2 other", told: false },
    { id: "run-3", n: 3, task: "t", ws: "desk", startedAt: 0, state: "running", event: "started", context: "ctx" },
  ] };
  const first = takeCloudLateNote(s);
  assert.match(first.text, /run run-1, done/);
  assert.match(first.text, /all fixed/);
  assert.match(first.text, /patch is at \/tmp\/p\/run-1\.patch/);
  assert.doesNotMatch(first.text, /run-2|run-3/);
  assert.equal(takeCloudLateNote(s).text, "", "exactly once");
  for (const e of first.taken) e.told = false;
  assert.match(takeCloudLateNote(s).text, /run-1/, "given back, it waits for the next turn");
});

test("a git patch that does not apply: the error carries the kept file", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-late-repo-"));
  const git = (...a: string[]) => execFileSync("git", ["-C", dir, ...a], { encoding: "utf8" });
  git("init", "-q");
  fs.writeFileSync(path.join(dir, "a.txt"), "one\n");
  git("add", ".");
  git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "x");
  const patch = "diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-nope\n+two\n";
  await assert.rejects(quiet(() => applyPatch(dir, patch, { yes: true }, "run-z")), (err: any) => {
    assert.match(String(err.patchPath), /run-z\.patch$/);
    assert.equal(fs.readFileSync(err.patchPath, "utf8"), patch);
    return true;
  });
});

test("a job on the fake platform: listed while it runs, kept when it finishes after the turn, taken once", async () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((r) => (release = r));
  const p = await serve({
    "POST /v1/workspaces/desk/agents/coder/run": () => ({ ok: true, runId: "run-late" }),
    "GET /v1/workspaces/desk/runs/run-late": async (_b, q) => {
      if (q.get("wait")) await gate;
      return { id: "run-late", status: "completed", steps: [{ result: "Report: the task is done." }] };
    },
  });
  try {
    const s: any = { url: p.url, flags, ws: "desk", dir: os.tmpdir(), agent: "coder", context: "ctx", here: {}, ledger: [] };
    const pl = pool();
    const answer = await quiet(() => startCloudJobs(s, { folder: false, tasks: ["do it"], agent: "coder", description: "" }, new AbortController().signal, hooks(pl)));
    assert.ok(!answer.isError, answer.text);
    assert.equal(s.cloudLog.length, 1);
    assert.equal(s.cloudLog[0].id, "run-late");
    assert.match(s.cloudLog[0].state, /queued|running/);
    assert.equal(takeCloudLateNote(s).text, "", "nothing finished yet");
    // The turn ends first; the job finishes after.
    pl.closed = true;
    release();
    await until(() => s.cloudLog[0].state === "done");
    await until(() => pl.jobs[0].settled);
    assert.match(s.cloudLog[0].event, /completed/);
    const note = takeCloudLateNote(s);
    assert.match(note.text, /run run-late, done/);
    assert.match(note.text, /the task is done/);
    assert.equal(takeCloudLateNote(s).text, "");
  } finally {
    p.close();
  }
});
