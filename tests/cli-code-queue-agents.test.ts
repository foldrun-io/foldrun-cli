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
