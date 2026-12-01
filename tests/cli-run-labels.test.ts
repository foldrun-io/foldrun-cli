// FOL-606: a command call is named by where it runs, and runs while it runs.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { runLabel, localCallSummary } from "../src/code-session.mjs";
import { callName, liveJobs, holdForeground, releaseForeground, liveForeground, jobWord } from "../src/commands.mjs";

test("runLabel: a command call is Run, whatever its place", () => {
  for (const n of ["Bash", "bash", "bash_outside", "cloud_jobs"]) assert.equal(runLabel(n), "Run");
  assert.equal(runLabel("Read"), null);
  assert.equal(runLabel("web"), null);
});

test("a run line has one quiet place tag; file tools have none", () => {
  assert.match(callName("Bash", {}, { sandboxed: true }).tag, /sandbox/);
  assert.equal(callName("bash_outside", {}, { sandboxed: true }).label, "Run");
  assert.match(callName("cloud_jobs", {}, { sandboxed: true }).tag, /cloud/);
  assert.equal(callName("Read", {}, { sandboxed: true }).tag, "");
  assert.match(callName("web", {}, { sandboxed: true, web: "cloud" }).tag, /cloud/);
});

test("the cloud wait line counts the running ones and is Run · cloud", () => {
  const name = callName("cloud_jobs", { wait: true }, { sandboxed: true });
  const what = localCallSummary("cloud_jobs", { wait: true }, "/tmp", 2);
  assert.equal(name.label, "Run");
  assert.equal(what, "waiting for 2 running");
  assert.equal(localCallSummary("cloud_jobs", { wait: true }, "/tmp"), "waiting for the ones running");
  assert.match(name.tag, /cloud/);
  assert.doesNotMatch(`${name.label} ${what}${name.tag}`, /outside sandbox/);
});

test("job rows are Run with their place", () => {
  assert.equal(jobWord({ place: "sandbox" }).word, "Run");
  assert.equal(jobWord({ place: "outside sandbox" }).place, "outside sandbox");
  assert.equal(jobWord({ place: "cloud" }).place, "cloud");
  const sub = jobWord({ place: "sandbox", name: "looker" });
  assert.equal(`${sub.word}${sub.rest}`, "Run · looker");
});

test("a foreground command call has a row until its result", () => {
  liveForeground.clear();
  holdForeground("t1", "Bash", { command: "npm test" }, "sandbox");
  holdForeground("t2", "bash_outside", { command: "make" }, "outside sandbox");
  holdForeground("t3", "Bash", { command: "server", run_in_background: true }, "sandbox");
  holdForeground("t4", "Read", { file_path: "a" }, "sandbox");
  const rows = liveJobs();
  assert.deepEqual(rows.map((r) => [r.place, r.label]).sort(), [["outside sandbox", "make"], ["sandbox", "npm test"]]);
  releaseForeground("t1");
  assert.deepEqual(liveJobs().map((r) => r.label), ["make"]);
  liveForeground.clear();
  assert.equal(liveJobs().length, 0);
});

test('"cloud job #" is no longer printed in src', () => {
  for (const f of ["commands.mjs", "code-session.mjs", "code-cloud-jobs.mjs"]) {
    const text = fs.readFileSync(path.join(import.meta.dirname, "..", "src", f), "utf8");
    for (const line of text.split("\n")) if (!/^\s*(\/\/|\*|\/\*)/.test(line)) assert.doesNotMatch(line, /cloud job #/, line.slice(0, 120));
  }
});

test("two foreground calls with the same command have a row each", () => {
  liveForeground.clear();
  holdForeground("a1", "Bash", { command: "sleep 5" }, "sandbox");
  holdForeground("a2", "Bash", { command: "sleep 5" }, "sandbox");
  assert.equal(liveJobs().length, 2);
  releaseForeground("a1");
  assert.equal(liveJobs().length, 1);
  liveForeground.clear();
});

test("the same tool_use id in the parent and a child keeps the parent's row", () => {
  liveForeground.clear();
  holdForeground("x1", "Bash", { command: "parent" }, "sandbox");
  holdForeground("x1", "Bash", { command: "child" }, "sandbox", "child-1");
  assert.equal(liveJobs().length, 2);
  releaseForeground("x1", "child-1");
  assert.deepEqual(liveJobs().map((r) => r.label), ["parent"]);
  liveForeground.clear();
});

test("a wait with nothing counted yet uses the uncounted wording", () => {
  assert.equal(localCallSummary("cloud_jobs", { wait: true }, "/tmp", 0), "waiting for the ones running");
});
