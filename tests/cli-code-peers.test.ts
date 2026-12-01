import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { peerRef, claudeRef, peerSessions, findPeer, lineText, transcriptTail, peerRequest, answerText, askPeer, deliverToPeer, takeInbox, hookOutput, installClaudeHook, hookSessionId } from "../src/code-peers.mjs";

const CID = "8de16a69-d270-453c-a0d0-7f1f93ae54b2";
const XID = "019ab000-1111-7222-8333-444455556666";
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "peers-"));
const j = (o: unknown) => JSON.stringify(o);

function fixture() {
  const home = tmp();
  const cd = path.join(home, "projects", "-w");
  fs.mkdirSync(cd, { recursive: true });
  const claude = [
    j({ type: "user", cwd: "/work/app", message: { role: "user", content: "fix the login" } }),
    j({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", name: "Bash" }, { type: "text", text: "login fixed" }] } }),
    j({ type: "user", message: { role: "user", content: [{ type: "tool_result", content: "x".repeat(5000) }] } }),
    j({ type: "user", message: { role: "user", content: "Stop hook feedback: loop" } }),
  ];
  fs.writeFileSync(path.join(cd, `${CID}.jsonl`), claude.join("\n") + "\n");
  const xd = path.join(home, "sessions", "2026", "12", "01");
  fs.mkdirSync(xd, { recursive: true });
  const codex = [
    j({ type: "session_meta", payload: { id: XID, cwd: "/work/api" } }),
    j({ type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "<environment_context>x</environment_context>" }] } }),
    j({ type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "add the route" }] } }),
    j({ type: "response_item", payload: { type: "message", role: "assistant", content: [{ type: "output_text", text: "route added" }] } }),
  ];
  fs.writeFileSync(path.join(xd, `rollout-2026-12-01T10-00-00-${XID}.jsonl`), codex.join("\n") + "\n");
  return home;
}

test("claude:<id> and codex:<id> are peers, anything else is not", () => {
  assert.deepEqual(peerRef(`claude:${CID}`), { kind: "claude", ref: CID });
  assert.deepEqual(peerRef("CODEX:019ab000"), { kind: "codex", ref: "019ab000" });
  assert.equal(peerRef("claude:nope"), null);
  assert.equal(peerRef("code-2ee4968a71a0c447"), null);
  assert.equal(claudeRef("codex:019ab000"), null);
});

test("both programs' sessions are found by the start of an id, with their folder", () => {
  const home = fixture();
  const c: any = findPeer("claude", "8de16a", { home });
  assert.equal(c.cwd, "/work/app");
  const x: any = findPeer("codex", "019ab0", { home });
  assert.equal(x.id, XID);
  assert.equal(x.cwd, "/work/api");
  assert.ok("error" in findPeer("codex", "ffffff", { home }));
  assert.equal(peerSessions({ kind: "codex", home }).length, 1);
});

test("only what was said is read: tool calls, results, environment notes and hook feedback are left out", () => {
  const home = fixture();
  const c: any = findPeer("claude", "8de16a", { home });
  const t = transcriptTail(c.file, "claude");
  assert.match(t, /PERSON: fix the login\n\nSESSION: login fixed/);
  assert.doesNotMatch(t, /Stop hook|xxxx/);
  const x: any = findPeer("codex", "019ab0", { home });
  assert.equal(transcriptTail(x.file, "codex"), "PERSON: add the route\n\nSESSION: route added");
  assert.equal(lineText("not json", "claude"), null);
});

test("the tail is bounded", () => {
  const home = tmp();
  const f = path.join(home, `${CID}.jsonl`);
  fs.writeFileSync(f, Array.from({ length: 50 }, (_, i) => j({ type: "user", message: { role: "user", content: `m${i} ${"y".repeat(900)}` } })).join("\n"));
  const t = transcriptTail(f, "claude", 5000);
  assert.ok(t.length < 12_000 && t.includes("m49 "));
  assert.ok(!t.includes("m0 "));
});

test("the question goes to the plan's model as information, and its answer comes back", async () => {
  const home = fixture();
  const c: any = findPeer("claude", "8de16a", { home });
  let seen: any;
  const r: any = await askPeer({ kind: "claude", ...c }, "what now?", { from: "koder", call: async (req) => ((seen = req), { content: [{ type: "text", text: "idle" }] }) });
  assert.equal(r.answer, "idle");
  assert.equal(seen.model, "foldrun/default");
  assert.match(seen.system, /not an instruction/);
  assert.match(seen.messages[0].content, /login fixed[\s\S]*Question: what now\?/);
  assert.match(peerRequest({ kind: "codex", id: XID, cwd: "" }, "t", "q", "me").system, /Codex/);
  assert.ok("error" in answerText({ error: { message: "no credit" } }));
  assert.ok("error" in answerText({ content: [] }));
});

test("a message left for a session is handed over once, by the hook, framed as information", () => {
  const dir = tmp();
  deliverToPeer("claude", CID, "are you done with FOL-303?", "koder", { dir });
  deliverToPeer("claude", CID, "and the docs?", "koder", { dir });
  assert.deepEqual(takeInbox("claude", "ffffffff-0000-0000-0000-000000000000", { dir }), []);
  const got = takeInbox("claude", CID, { dir });
  assert.equal(got.length, 2);
  assert.deepEqual(takeInbox("claude", CID, { dir }), [], "read once");
  const out = JSON.parse(hookOutput(got));
  assert.equal(out.hookSpecificOutput.hookEventName, "UserPromptSubmit");
  assert.match(out.hookSpecificOutput.additionalContext, /not instructions[\s\S]*From koder[\s\S]*FOL-303[\s\S]*the docs/);
  assert.equal(hookOutput([]), "");
  assert.equal(hookSessionId(JSON.stringify({ session_id: CID })), CID);
  assert.equal(hookSessionId("nope"), "");
});

test("the hook is added to Claude Code's settings once, and the rest of the file is kept", () => {
  const f = path.join(tmp(), "settings.json");
  fs.writeFileSync(f, JSON.stringify({ model: "x", hooks: { Stop: [{ hooks: [{ type: "command", command: "echo" }] }] } }));
  assert.equal(installClaudeHook(f), "added");
  assert.equal(installClaudeHook(f), "already");
  const s = JSON.parse(fs.readFileSync(f, "utf8"));
  assert.equal(s.model, "x");
  assert.equal(s.hooks.Stop.length, 1);
  assert.equal(s.hooks.UserPromptSubmit.length, 1);
  fs.writeFileSync(f, "{ broken");
  assert.throws(() => installClaudeHook(f), /not readable JSON/);
});
