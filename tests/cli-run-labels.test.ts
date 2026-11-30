// FOL-606: a command call is named by where it runs, and runs while it runs.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { runLabel, localCallSummary } from "../src/code-session.mjs";
import { callName, liveJobs, holdForeground, releaseForeground, liveForeground, jobWord } from "../src/commands.mjs";

test("runLabel names a command call by its place", () => {
  for (const n of ["Bash", "bash", "bash_outside"]) {
    assert.equal(runLabel(n, "sandbox"), "Sandbox run");
    assert.equal(runLabel(n, "outside sandbox"), "Unsandboxed run");
    assert.equal(runLabel(n, "foldrun cloud"), "Cloud run");
  }
  assert.equal(runLabel("cloud_jobs", "foldrun cloud"), "Cloud run");
  assert.equal(runLabel("cloud_jobs", "outside sandbox"), "Cloud run");
  assert.equal(runLabel("Read", "sandbox"), null);
  assert.equal(runLabel("web", "foldrun cloud"), null);
});

test("a run line has no place tag; any other tool keeps its tag", () => {
  assert.equal(callName("Bash", "sandbox").tag, "");
  assert.equal(callName("bash_outside", "outside sandbox").label, "Unsandboxed run");
  assert.equal(callName("cloud_jobs", "foldrun cloud").tag, "");
  assert.match(callName("Read", "sandbox").tag, /sandbox/);
  assert.match(callName("web", "foldrun cloud").tag, /foldrun cloud/);
});

test("the cloud wait line counts the running ones and names no sandbox", () => {
  const name = callName("cloud_jobs", "outside sandbox");
  const what = localCallSummary("cloud_jobs", { wait: true }, "/tmp", 2);
  assert.equal(name.label, "Cloud run");
  assert.equal(what, "waiting for 2 running");
  assert.equal(localCallSummary("cloud_jobs", { wait: true }, "/tmp"), "waiting for the ones running");
  assert.doesNotMatch(`${name.label} ${what}${name.tag}`, /outside sandbox/);
});

test("job rows start with sandbox run / unsandboxed run / cloud run", () => {
  assert.equal(jobWord("here").word, "sandbox run");
  assert.equal(jobWord("outside the sandbox").word, "unsandboxed run");
  assert.equal(jobWord("cloud").word, "cloud run");
  const sub = jobWord("here · looker");
  assert.equal(`${sub.word}${sub.rest}`, "sandbox run · looker");
});

test("a foreground command call has a row until its result", () => {
  liveForeground.clear();
  holdForeground("t1", "Bash", { command: "npm test" }, "sandbox");
  holdForeground("t2", "bash_outside", { command: "make" }, "outside sandbox");
  holdForeground("t3", "Bash", { command: "server", run_in_background: true }, "sandbox");
  holdForeground("t4", "Read", { file_path: "a" }, "sandbox");
  const rows = liveJobs();
  assert.deepEqual(rows.map((r) => [r.where, r.label]).sort(), [["sandbox run", "npm test"], ["unsandboxed run", "make"]]);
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

test("an unsandboxed source word reads as unsandboxed run, also for a sub-agent", () => {
  assert.equal(jobWord("unsandboxed run").word, "unsandboxed run");
  const sub = jobWord("unsandboxed run · looker");
  assert.equal(`${sub.word}${sub.rest}`, "unsandboxed run · looker");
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
