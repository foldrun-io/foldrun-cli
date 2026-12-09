import { test } from "node:test";
import assert from "node:assert/strict";
import { queueOf, jobWord } from "../src/commands.mjs";

const quiet = <T>(f: () => T): T => {
  const log = console.log;
  console.log = () => {};
  try {
    return f();
  } finally {
    console.log = log;
  }
};

test("/queue edit N brings that message back to the line, and Tab puts the changed one back in its place (owner, 4 Dec 2026)", () => {
  const s: any = {};
  const q = queueOf(s);
  quiet(() => ["first", "second", "third"].forEach((t) => q.add(t)));
  assert.deepEqual(q.items(), ["first", "second", "third"]);
  assert.equal(quiet(() => q.add("/queue edit 2")), "second");
  assert.deepEqual(q.items(), ["first", "third"]);
  assert.equal(quiet(() => q.add("second, changed")), true);
  assert.deepEqual(q.items(), ["first", "second, changed", "third"], "back in its own place");
  assert.equal(quiet(() => q.add("/queue edit 9")), true, "nothing there: said, nothing taken");
  assert.deepEqual(q.items(), ["first", "second, changed", "third"]);
});

test("↑ / Tab on an empty line edits the last queued message, and it goes back last", () => {
  const s: any = {};
  const q = queueOf(s);
  quiet(() => ["a", "b"].forEach((t) => q.add(t)));
  assert.equal(quiet(() => q.back()), "b");
  quiet(() => q.add("b2"));
  assert.deepEqual(q.items(), ["a", "b2"]);
  quiet(() => q.add("c"));
  assert.deepEqual(q.items(), ["a", "b2", "c"], "a new message after an edit goes at the end");
});

test("a sub-agent's row is an Agent row, here or in the cloud — never a Run (owner, 4 Dec 2026: show background agents)", () => {
  assert.equal(jobWord({ place: "here", agent: true }).word, "Agent");
  assert.equal(jobWord({ place: "here", agent: true }).place, "here");
  assert.equal(jobWord({ place: "cloud", agent: true }).word, "Agent");
  assert.equal(jobWord({ place: "cloud" }).word, "Run");
});

test("sub-agents asked for in one reply run at the same time: the tool is sideBySide, and each line says whose it is (owner, 4 Dec 2026)", async () => {
  const fs = await import("node:fs");
  const src = fs.readFileSync(new URL("../src/commands.mjs", import.meta.url), "utf8");
  const tool = src.slice(src.indexOf("name: AGENT_TOOL, description: sub.description"), src.indexOf("name: AGENT_TOOL, description: sub.description") + 600);
  assert.match(tool, /sideBySide: true/, "the engine runs several at once only for a sideBySide tool");
  assert.equal((src.match(/\$\{subTag\(job\.description\)\}/g) ?? []).length, 2, "both kinds of sub-agent tag their lines");
});

test("a running command's row shows what it last printed, and shows whatever /theme jobs says, at once (FOL-625)", async () => {
  const { holdForeground, foregroundOutput, releaseForeground, liveJobs } = await import("../src/commands.mjs");
  holdForeground("t1", "Bash", { command: "for i in 1 2 3; do echo step $i; sleep 6; done" }, "sandbox");
  let row = liveJobs().find((j: any) => j.key === "main:t1");
  assert.match(String(row?.label), /^for i in/, "the command until it prints");
  foregroundOutput("main", "t1", "step 1\nstep ");
  foregroundOutput("main", "t1", "2\n\x1b[32mstep 3\x1b[0m\r\n");
  row = liveJobs().find((j: any) => j.key === "main:t1");
  assert.equal(row?.label, "› step 3", "the last whole line, without colours");
  foregroundOutput("main", "t1", "50%\r75%\r");
  assert.equal(liveJobs().find((j: any) => j.key === "main:t1")?.label, "› 75%", "a redrawn progress line");
  releaseForeground("t1");
  assert.equal(liveJobs().some((j: any) => j.key === "main:t1"), false);
  const fs = await import("node:fs");
  const src = fs.readFileSync(new URL("../src/commands.mjs", import.meta.url), "utf8");
  assert.match(src, /filter\(\(j\) => jobsOn\(\) \|\| j\.agent === true \|\| j\.key !== undefined\)/, "read on every redraw, not once at the turn's start (Codex)");
  assert.match(src, /jobsPref = \{ at: Date\.now\(\), on: want === "on" \};/, "/theme jobs sets the running turn's choice at once");
  assert.equal((src.match(/onToolOutput: /g) ?? []).length, 2, "the turn and a sub-agent here (a sandbox: own worker gets its options as JSON: no function)");
});

test("sub-agents started together share the turn's model turns: each holds its part up front (Codex, 4 Dec 2026)", async () => {
  const fs = await import("node:fs");
  const src = fs.readFileSync(new URL("../src/commands.mjs", import.meta.url), "utf8");
  assert.match(src, /const left = Math\.min\(AGENT_TURNS_EACH, AGENT_TURNS_A_TURN - agentTurns - agentTurnsHeld\);/);
  assert.match(src, /agentTurnsHeld -= hold\.n;/, "given back when it ends");
  assert.match(src, /await before;[\s\S]{0,400}?cloudJobs\.jobs\.some\(\(\/\*\* @type \{any\} \*\/ j\) => !j\.settled\) \|\| cloudJobs\.results\.length[\s\S]{0,1500}?return await overflowJob\(job, signal\);/, "cloud-overflow jobs one at a time, and only alone");
  assert.match(src, /if \(!ok\) agentTurns \+= hold\.n;/, "a failed one is charged what is left of its share");
  assert.match(src, /const out = Math\.min\(k, hold\.n\);\s*hold\.n -= out;\s*agentTurnsHeld -= out;/, "what it used leaves its share at once: never charged twice");
});

test("/queue send N takes that message out to go into the running turn; with no way in it stays (FOL-637, 5 Dec 2026)", () => {
  const s: any = {};
  const q = queueOf(s);
  quiet(() => ["first", "second", "third"].forEach((t) => q.add(t)));
  assert.equal(q.take(1), "second", "the reader hands it to the turn as Enter would");
  assert.deepEqual(q.items(), ["first", "third"]);
  assert.equal(q.take(5), null, "nothing there: nothing taken");
  // A turn that takes nothing mid-turn (a cloud turn): the line reaches the queue's own handler, and nothing moves.
  assert.equal(quiet(() => q.add("/queue send 1")), true);
  assert.deepEqual(q.items(), ["first", "third"]);
  // A new message after a send goes at the end, in typing order.
  quiet(() => q.add("fourth"));
  assert.deepEqual(q.items(), ["first", "third", "fourth"]);
  assert.equal(s.queueOrder.length, 3, "the typing order stays in step with the queue");
});

test("/queue send while an edit is open gives the edit up: the next message goes last, not into the old place (Codex, FOL-637)", () => {
  const s: any = {};
  const q = queueOf(s);
  quiet(() => ["A", "B", "C", "D"].forEach((t) => q.add(t)));
  assert.equal(quiet(() => q.add("/queue edit 2")), "B");
  q.forgetEdit();
  assert.equal(q.take(0), "A", "the line held the send instead of the edit");
  quiet(() => q.add("E"));
  assert.deepEqual(q.items(), ["C", "D", "E"]);
});

test("a refused /queue send (no way into the turn) also gives up an open edit (Codex, FOL-637)", () => {
  const s: any = {};
  const q = queueOf(s);
  quiet(() => ["A", "B", "C"].forEach((t) => q.add(t)));
  assert.equal(quiet(() => q.add("/queue edit 2")), "B");
  assert.equal(quiet(() => q.add("/queue send 1")), true);
  quiet(() => q.add("D"));
  assert.deepEqual(q.items(), ["A", "C", "D"]);
});
