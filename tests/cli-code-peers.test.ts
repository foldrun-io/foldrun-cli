import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { claudeSessions, resolveClaudeId, claudeRef, claudeArgs, framedMessage, parseClaudeAnswer, askClaudeCode } from "../src/code-peers.mjs";

const ID = "8de16a69-d270-453c-a0d0-7f1f93ae54b2";

test("claude:<id> is a Claude Code session, anything else is not", () => {
  assert.equal(claudeRef(`claude:${ID}`), ID);
  assert.equal(claudeRef(`CLAUDE:${ID.toUpperCase()}`), ID);
  assert.equal(claudeRef("claude:nope"), null);
  assert.equal(claudeRef("claude:8de16a69"), "8de16a69");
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
  assert.match((parseClaudeAnswer(JSON.stringify({ result: "", num_turns: 12 })) as any).error, /no text \(12 turns/);
  assert.ok(claudeArgs(ID, "x").includes("--append-system-prompt"));
  assert.ok(claudeArgs(ID, "x").some((a) => a.includes("disableAllHooks")), "a session's Stop hook must not loop the copy");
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

test("sessions kept by Claude Code are listed with their folder, and a start of an id finds one", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cc-home-"));
  const dir = path.join(home, "projects", "-w");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${ID}.jsonl`), JSON.stringify({ type: "user", cwd: "/work/app" }) + "\n");
  fs.writeFileSync(path.join(dir, "memory.md"), "x");
  const list = claudeSessions({ home });
  assert.equal(list.length, 1);
  assert.deepEqual([list[0].id, list[0].cwd], [ID, "/work/app"]);
  assert.deepEqual(resolveClaudeId("8de16a", list), { id: ID });
  assert.ok("error" in resolveClaudeId("ffffff", list));
  assert.deepEqual(resolveClaudeId(ID, []), { id: ID });
});
