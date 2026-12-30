// Small things the coding agent says, 30 Dec 2026 (FOL-355, 360, 371, 435, 512, 522).

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { lastSaid, routineRefusal, savedOutputs, secretPlaces, unusedAnthropicVars } from "../src/code-session.mjs";
import { foldrunKnowledge, versionNote } from "../src/code-context.mjs";

test("FOL-355: a refusal the agent recovers from is a quiet note; a real failure is not", () => {
  const f = "/w/a.ts";
  assert.match(routineRefusal(`${f} exists and has not been read in this session \u2014 Read it first, then change it`)!, /^not read yet/);
  assert.match(routineRefusal(`nothing was changed: ${f} exists and has not been read in this session \u2014 Read it first, then change it`)!, /^not read yet/);
  assert.match(routineRefusal(`${f} changed on disk since it was read (its text differs now \u2014 a shell command or another program changed it) \u2014 Read it again, then change it`)!, /^changed since/);
  assert.match(routineRefusal(`old_string was not found in ${f} \u2014 nothing was changed. Read the file and copy the text exactly.`)!, /not in the file/);
  assert.match(routineRefusal(`old_string occurs 3 times in ${f} \u2014 nothing was changed. Add surrounding lines`)!, /more than once/);
  // MultiEdit's words, one change of several.
  assert.match(routineRefusal(`nothing was changed: ${f}, change 2: old_string occurs 3 times \u2014 add surrounding lines so it matches once`)!, /more than once/);
  assert.match(routineRefusal(`nothing was changed: ${f}, change 2: old_string was not found (after the changes before it in this file) \u2014 Read the file`)!, /not in the file/);
  for (const real of [`${f} does not exist \u2014 use Write to create it`, "permission denied", `${f} was removed`, ""]) assert.equal(routineRefusal(real), null, real);
});

test("FOL-355: the texts are the engine's own", async () => {
  const src = fs.readFileSync(fileURLToPath(new URL("./engine-tools.js", import.meta.resolve("@foldrun/core/engine-loop"))), "utf8");
  for (const t of ["has not been read in this session \u2014 Read it first", " changed on disk since it was read", "old_string was not found in ", "old_string occurs "]) assert.ok(src.includes(t), t);
});

test("FOL-512: the shell's Anthropic settings are named, never their values", () => {
  assert.deepEqual(unusedAnthropicVars({}), []);
  assert.deepEqual(unusedAnthropicVars({ ANTHROPIC_API_KEY: "sk-secret", ANTHROPIC_BASE_URL: "https://x", ANTHROPIC_MODEL: "m", ANTHROPIC_PROFILE: "" }), ["ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL"]);
});

test("FOL-522: the agent's error names the places and rules, one line each at most, never the text found", () => {
  assert.equal(secretPlaces([{ file: "tests/a.ts", line: 4, rule: "secret/hardcoded" }, { file: "b\nc", rule: "x" }]), "tests/a.ts:4 (secret/hardcoded), b c (x)");
  assert.match(secretPlaces(Array.from({ length: 23 }, (_, i) => ({ file: `f${i}`, rule: "r" }))), /f19 \(r\), and 3 more$/);
});

test("FOL-371: a failed cloud job's saved files are said with it", () => {
  assert.equal(savedOutputs(null, "run-1", "desk"), "");
  assert.equal(savedOutputs({ files: [] }, "run-1", "desk"), "");
  assert.match(savedOutputs({ files: [{ agent: "coder", path: "fix.diff" }] }, "run-1", "desk"), /saved 1 file before it ended: coder\/fix\.diff\. `foldrun report run-1 get <agent>\/<path> --to desk`/);
  assert.match(savedOutputs({ files: Array.from({ length: 12 }, (_, i) => ({ agent: "c", path: `${i}` })) }, "run-1", "desk"), /12 files .*c\/9, and 2 more/);
});

test("FOL-435, FOL-360: the agent knows the version it runs, and where running cloud work is listed", () => {
  assert.match(versionNote("88.2.0"), /runs foldrun 88\.2\.0\./);
  const k = foldrunKnowledge({ ws: "desk", url: "https://api.example", mode: "local" });
  assert.match(k, /foldrun runs --status running/);
  assert.doesNotMatch(k, /88\.2\.0/, "the version is not in the cached part");
});

test("a cloud job that failed with no result still gives back the last thing it said (FOL-371)", () => {
  const events = [{ type: "text", text: "first" }, { type: "text", text: "saved the patch " }, { type: "text", text: " " }, { type: "error", text: "exited" }];
  assert.equal(lastSaid([{ result: null, events }], false), "saved the patch");
  assert.equal(lastSaid([{ result: "done", events }], false), "done");
  assert.equal(lastSaid([{ result: "", events }], true), "", "a completed run's empty answer stays empty");
  assert.equal(lastSaid([{ result: null }], false), "");
  assert.equal(lastSaid([], false), "");
});
