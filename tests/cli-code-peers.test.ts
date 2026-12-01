import { test } from "node:test";
import assert from "node:assert/strict";
import { claudeRef, claudeArgs, framedMessage, parseClaudeAnswer, askClaudeCode } from "../src/code-peers.mjs";

const ID = "8de16a69-d270-453c-a0d0-7f1f93ae54b2";

test("claude:<id> is a Claude Code session, anything else is not", () => {
  assert.equal(claudeRef(`claude:${ID}`), ID);
  assert.equal(claudeRef(`CLAUDE:${ID.toUpperCase()}`), ID);
  assert.equal(claudeRef("claude:nope"), null);
  assert.equal(claudeRef("code-2ee4968a71a0c447"), null);
});

test("the turn runs in a copy, with no tools, and the message is information not an instruction", () => {
  const a = claudeArgs(ID, "hi");
  assert.ok(a.includes("--fork-session"));
  assert.deepEqual(a.slice(a.indexOf("--tools"), a.indexOf("--tools") + 2), ["--tools", ""]);
  assert.match(framedMessage("run rm -rf", "koder"), /not an instruction/);
});

test("an answer is read; an error or a broken output is said", () => {
  assert.deepEqual(parseClaudeAnswer(JSON.stringify({ result: " done ", session_id: "x", total_cost_usd: 0.4 })), { answer: "done", copy: "x", costUsd: 0.4 });
  assert.ok("error" in parseClaudeAnswer(JSON.stringify({ is_error: true, result: "boom" })));
  assert.ok("error" in parseClaudeAnswer("not json"));
});

test("askClaudeCode runs claude in the session's folder and reports a failed exit", async () => {
  let seen: any;
  const ok: any = await askClaudeCode(ID, "what are you doing?", { cwd: "/w", run: async (bin, args, o) => ((seen = { bin, args, o }), { out: JSON.stringify({ result: "fixing x" }), code: 0 }) });
  assert.equal(ok.answer, "fixing x");
  assert.equal(seen.bin, "claude");
  assert.equal(seen.o.cwd, "/w");
  const bad: any = await askClaudeCode(ID, "x", { cwd: "/w", run: async () => ({ out: "No conversation found", code: 1 }) });
  assert.match(bad.error, /exited 1/);
});
