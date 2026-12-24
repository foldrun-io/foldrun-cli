import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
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

test("an id that is not a session UUID never reaches a file name", () => {
  const parent = tmp();
  const dir = path.join(parent, "inbox");
  fs.mkdirSync(path.join(dir, "claude"), { recursive: true });
  fs.writeFileSync(path.join(dir, "secret.jsonl"), j({ at: "", from: "x", text: "keep me" }) + "\n");
  fs.writeFileSync(path.join(dir, "claude", ".jsonl"), j({ at: "", from: "x", text: "empty id" }) + "\n");
  for (const bad of ["../../evil", "../secret", "a/b", "", "abc", `${CID}/../x`, `${CID}x`]) {
    assert.throws(() => deliverToPeer("claude", bad, "hi", "koder", { dir }), /session id/, JSON.stringify(bad));
    assert.deepEqual(takeInbox("claude", bad, { dir }), [], JSON.stringify(bad));
  }
  assert.throws(() => deliverToPeer("../x" as any, CID, "hi", "koder", { dir }), /program/);
  assert.deepEqual(takeInbox("../x" as any, CID, { dir }), []);
  assert.ok(fs.existsSync(path.join(dir, "secret.jsonl")), "a file outside the inbox was taken");
  assert.ok(fs.existsSync(path.join(dir, "claude", ".jsonl")));
  assert.deepEqual(fs.readdirSync(parent), ["inbox"], "a file was written outside the inbox");
});

test("messages from several writers at once are none lost while the hook takes them", async () => {
  const dir = tmp();
  const mod = new URL("../src/code-peers.mjs", import.meta.url).href;
  const script = `import { deliverToPeer } from ${JSON.stringify(mod)}; for (let i = 0; i < 200; i++) deliverToPeer("claude", ${JSON.stringify(CID)}, "m" + process.pid + "-" + i + "-" + "z".repeat(200), "w", { dir: ${JSON.stringify(dir)} });`;
  const kids = Array.from({ length: 6 }, () => new Promise<void>((res) => spawn((process.env.KODER_RUNTIME || process.execPath), ["--input-type=module", "-e", script], { stdio: "ignore" }).on("exit", () => res())));
  let finished = false;
  Promise.all(kids).then(() => (finished = true));
  const seen = new Set<string>();
  let n = 0;
  while (!finished) {
    for (const m of takeInbox("claude", CID, { dir })) (n++, seen.add(m.text));
    await new Promise((r) => setImmediate(r));
  }
  for (const m of takeInbox("claude", CID, { dir })) (n++, seen.add(m.text));
  assert.equal(seen.size, 1200, `lost ${1200 - seen.size}`);
  assert.equal(n, 1200, "a message was handed over twice");
});

test("a multi-byte character cut by a read block does not corrupt the line", () => {
  const home = tmp();
  const f = path.join(home, `${CID}.jsonl`);
  const a = j({ type: "user", message: { role: "user", content: "é".repeat(3000) } });
  const prefix = a.indexOf("é");
  // The noise line is sized so the last 1 MiB block starts in the middle of an "é" of the first line.
  const noise = j({ type: "x", pad: "" });
  const L = 1_048_576 + prefix + 1501 * 2 + 1 - Buffer.byteLength(a) - 2 - Buffer.byteLength(noise);
  fs.writeFileSync(f, a + "\n" + noise.slice(0, -2) + "p".repeat(L) + '"}' + "\n");
  const t = transcriptTail(f, "claude");
  assert.ok(t.includes("é".repeat(3000)), "the line was mangled at the block edge");
});

test("a settings file whose hooks are not in the usual shape is refused, not half-written", () => {
  for (const body of ["null", "[]", '{"hooks":[]}', '{"hooks":{"UserPromptSubmit":{}}}']) {
    const f = path.join(tmp(), "settings.json");
    fs.writeFileSync(f, body);
    assert.throws(() => installClaudeHook(f), /not readable JSON|not in the usual shape/, body);
    assert.equal(fs.readFileSync(f, "utf8"), body);
  }
});

test("lines that are valid JSON but not a message are skipped", () => {
  for (const l of ["null", "5", '"s"', "[]", j({ type: "user", message: null }), j({ type: "user", message: { role: "user", content: [null, 3, { text: 1 }] } }), j({ type: "response_item", payload: null })]) {
    assert.equal(lineText(l, "claude"), null, l);
    assert.equal(lineText(l, "codex"), null, l);
  }
});

test("a cloud job is a conversation named after its session, valid as a context id", async () => {
  const { cloudJobContext } = await import("../src/commands.mjs");
  const id = cloudJobContext("code-8dcde1eb5204dc5f", 2, "11111111-2222-3333-4444-555555555555");
  assert.match(id, /^[\x21-\x7e]{1,200}$/);
  assert.equal(id, "code-8dcde1eb5204dc5f.job2-111111");
  assert.match(cloudJobContext("x".repeat(300), 1, "r".repeat(40)), /^[\x21-\x7e]{1,200}$/);
});

test("a registration that failed is tried again as the inbox is looked at, until it succeeds; a refused one later; one that is done, never (FOL-611)", async () => {
  const http = await import("node:http");
  let up = false;
  const seen: string[] = [];
  const server = http.createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    if (!req.url!.endsWith("/owner")) return res.end(JSON.stringify({ messages: [] }));
    const context = req.url!.split("/").at(-2)!;
    seen.push(context);
    res.statusCode = context === "code-taken" ? 403 : up ? 201 : 400;
    res.end(JSON.stringify(res.statusCode === 201 ? { ok: true, created: true } : { error: "no" }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  try {
    const { registerSessionOwner, registerAgain, watchMessages } = await import("../src/commands.mjs");
    const s: any = { url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, flags: { token: "k_test" }, ws: "desk", context: "code-r1" };
    const again = async (later: number) => { registerAgain(s, Date.now() + later); await s.registering; };
    assert.equal((await registerSessionOwner(s)).ok, false);
    await again(1_000);
    assert.equal(seen.length, 1, "not at every look");
    await again(61_000);
    assert.equal(seen.length, 2);
    up = true;
    // The watch itself does it, once the wait is over.
    s.registerFailed.again = 0;
    const stop = watchMessages(s, () => {});
    for (let i = 0; i < 200 && s.registeredAs !== "code-r1"; i++) await new Promise((r) => setTimeout(r, 25));
    stop?.();
    assert.equal(s.registeredAs, "code-r1");
    await again(3_600_000);
    assert.equal(seen.length, 3, "registered: not again");
    s.context = "code-taken";
    await again(0);
    await again(61_000);
    assert.deepEqual(seen.slice(3), ["code-taken"], "a conversation switched to is asked for once; a refusal waits longer");
    await again(11 * 60_000);
    assert.equal(seen.length, 5);
    s.localOnly = true;
    s.context = "code-private";
    await again(0);
    assert.equal(seen.length, 5, "a session that stays on this computer is never told to the platform");
  } finally {
    server.close();
  }
});

test("a new session registers with the platform, and an id someone else owns is reported, not fatal", async () => {
  const http = await import("node:http");
  const seen: string[] = [];
  const server = http.createServer((req, res) => {
    seen.push(`${req.method} ${req.url}`);
    res.setHeader("content-type", "application/json");
    if (req.url!.includes("/code-taken/")) {
      res.statusCode = 403;
      return res.end(JSON.stringify({ error: "session code-taken belongs to someone else" }));
    }
    res.statusCode = 201;
    res.end(JSON.stringify({ ok: true, created: true }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  try {
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const { registerSessionOwner } = await import("../src/commands.mjs");
    const flags = { token: "k_test" } as never;
    assert.deepEqual(await registerSessionOwner({ url, flags, ws: "desk", context: "code-new1" }), { ok: true, created: true });
    const taken = await registerSessionOwner({ url, flags, ws: "desk", context: "code-taken" });
    assert.equal(taken.ok, false);
    assert.match(taken.reason!, /belongs to someone else/);
    assert.deepEqual(seen, ["POST /v1/projects/desk/sessions/code-new1/owner", "POST /v1/projects/desk/sessions/code-taken/owner"]);
  } finally {
    server.close();
  }
});

test("registration remembers the session it made this person's; trust is kept on the platform both ways, the other side only when it is theirs too (FOL-466)", async () => {
  const http = await import("node:http");
  const seen: string[] = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.push(`${req.method} ${req.url} ${body}`);
      res.setHeader("content-type", "application/json");
      // code-bob is another person's: its side is refused.
      if (req.url!.startsWith("/v1/projects/desk/sessions/code-bob/")) {
        res.statusCode = 403;
        return res.end(JSON.stringify({ error: "code-bob belongs to someone else" }));
      }
      res.statusCode = req.url!.endsWith("/owner") ? 201 : 200;
      res.end(JSON.stringify({ ok: true, created: true, grants: [] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  try {
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const { registerSessionOwner, platformTrust } = await import("../src/commands.mjs");
    const flags = { token: "k_test" } as never;
    const s: Record<string, unknown> = { url, flags, ws: "desk", context: "code-me1" };
    await registerSessionOwner(s as never);
    assert.equal(s.registeredAs, "code-me1");
    assert.match(await platformTrust(s, "code-mine2", "grant"), /both ways/);
    assert.match(await platformTrust(s, "code-bob", "grant"), /^kept on the platform — /);
    assert.match(await platformTrust(s, "code-bob", "revoke"), /^ended on the platform$/);
    assert.equal(await platformTrust({ ...s, localOnly: true }, "code-bob", "grant"), "", "this computer only: nothing leaves");
    assert.deepEqual(seen.slice(1).map((l) => l.replace(/ (\{.*)?$/, "")), [
      "POST /v1/projects/desk/sessions/code-me1/trust",
      "POST /v1/projects/desk/sessions/code-mine2/trust",
      "POST /v1/projects/desk/sessions/code-me1/trust",
      "POST /v1/projects/desk/sessions/code-bob/trust",
      "DELETE /v1/projects/desk/sessions/code-me1/trust?with=code-bob&direction=both ",
      "DELETE /v1/projects/desk/sessions/code-bob/trust?with=code-me1&direction=both ",
    ].map((l) => l.trim()));
    assert.match(seen[1]!, /"with":"code-mine2","direction":"both"/);
  } finally {
    server.close();
  }
});

test("what koder reports of a conversation: outside once it used a tool beyond the folder, a cloud turn, MCP or an added folder (FOL-466)", async () => {
  const { noteOutside, sessionOutside, placeWords } = await import("../src/commands.mjs");
  const s: Record<string, unknown> = {};
  assert.equal(sessionOutside(s), false);
  for (const t of ["Read", "Edit", "Grep", "Glob", "Write", "TodoWrite", "session_send", "tool_search", "MultiEdit"]) noteOutside(s, t);
  assert.equal(sessionOutside(s), false, "the person's own files are not outside");
  noteOutside(s, "Bash");
  assert.equal(sessionOutside(s), true, "a command may have downloaded anything");
  for (const t of ["mcp__docs__read", "web", "cloud_jobs", undefined]) {
    const x: Record<string, unknown> = {};
    noteOutside(x, t);
    assert.equal(sessionOutside(x), true, String(t));
  }
  assert.equal(sessionOutside({ privateSeen: true }), true);
  assert.equal(sessionOutside({ extraDirs: ["/x"] }), true);
  assert.equal(placeWords({ fromPlace: "cloud" }), "in foldrun's cloud");
  assert.equal(placeWords({ fromPlace: "local" }), "from their own computer or app");
  assert.equal(placeWords({ fromPlace: "mars" }), "");
});
