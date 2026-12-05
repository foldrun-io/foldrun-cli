// A local turn whose model call the relay gives up on (FOL-744, tester 5 Dec 2026): the conversation so far is
// kept, so the next message ("continue") is sent with the earlier turn, not alone.
//
//   node --test tests/cli-code-relay-stall.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { serve, raw, signIn } from "./fake-platform.ts";
import { lastHereLine } from "../src/code-session.mjs";

const WS = "/v1/workspaces/desk";
const CLI = path.join(import.meta.dirname, "..", "bin", "foldrun.mjs");
const git = (dir: string, ...args: string[]) => execFileSync("git", ["-C", dir, "-c", "user.email=t@t", "-c", "user.name=t", ...args], { encoding: "utf8" });

function repo(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-stall-"));
  git(d, "init", "-q");
  fs.writeFileSync(path.join(d, "hello.txt"), "hello\n");
  git(d, "add", "-A");
  git(d, "commit", "-qm", "base");
  return d;
}

function modelStream(content: Array<{ type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown }>) {
  const ev = (e: Record<string, unknown>) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
  let out = ev({ type: "message_start", message: { id: "m", model: "claude-sonnet-test", usage: { input_tokens: 100, output_tokens: 1 } } });
  content.forEach((b, index) => {
    if (b.type === "text") {
      out += ev({ type: "content_block_start", index, content_block: { type: "text", text: "" } });
      out += ev({ type: "content_block_delta", index, delta: { type: "text_delta", text: b.text } });
    } else {
      out += ev({ type: "content_block_start", index, content_block: { type: "tool_use", id: b.id, name: b.name, input: {} } });
      out += ev({ type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.input) } });
    }
    out += ev({ type: "content_block_stop", index });
  });
  out += ev({ type: "message_delta", delta: { stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn" }, usage: { output_tokens: 5 } });
  out += ev({ type: "message_stop" });
  return raw(out, "text/event-stream");
}

for (const first of [true, false]) test(`a model call the relay gives up on keeps the conversation: "continue" is sent with what came before (${first ? "the session's first turn" : "a later turn"})`, { timeout: 90_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const state = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-state-"));
  const bodies: any[] = [];
  let calls = 0;
  const s = await serve({
    "GET /v1/workspaces": () => ({ workspaces: [{ name: "desk" }] }),
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/source`]: () => ({ path: "agents/coder/agent.md", content: "---\nname: coder\nmodel: default\n---\nYou code.\n", sha256: "x" }),
    "GET /v1/me": () => signIn(s.url, {}),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": async (b) => {
      calls++;
      const body = JSON.parse(String(b));
      bodies.push(body);
      const said = JSON.stringify(body.messages.at(-1));
      if (/warm-up/.test(said)) return modelStream([{ type: "text", text: "Warm." }]);
      // The task: a tool call, then the road freezes on the call that carries its result.
      if (/build the panel/.test(said)) return modelStream([{ type: "tool_use", id: "t1", name: "Read", input: { file_path: path.join(d, "hello.txt") } }]);
      if (/tool_result/.test(said) && !/continue/.test(said)) return new Promise(() => {});
      return modelStream([{ type: "text", text: "Going on." }]);
    },
  });
  const main = s.url.replace("localhost", "127.0.0.1");
  const front = main.replace("127.0.0.1", "localhost");
  const run = (task: string, more: string[] = []) => new Promise<{ out: string; err: string; code: number }>((resolve) => {
    const child = spawn(process.execPath, [CLI, "code", d, "--local", "--no-sandbox", "--yes", "--to", "desk", "-p", task, "--output-format", "json", ...more, "--url", main, "--token", "k"], {
      env: { ...process.env, FOLDRUN_HOME: home, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", FOLDRUN_NO_AUTO_UPDATE: "1", FOLDRUN_TEST_FRONTS: JSON.stringify({ [main]: [front] }), FOLDRUN_ROUTE_STALL_SECONDS: "2", FOLDRUN_ROUTE_IDLE_SECONDS: "2", XDG_STATE_HOME: state },
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (x) => (out += x));
    child.stderr.on("data", (x) => (err += x));
    child.stdin.end();
    child.on("close", (code) => resolve({ out, err, code: code ?? 1 }));
  });
  try {
    const ctx = `code-${"a".repeat(16)}`;
    if (!first) assert.equal((await run("warm-up", ["--context", ctx])).code, 0);
    const stalled = await run("build the panel", ["--context", ctx, ...(first ? [] : ["--continue"])]);
    assert.match(stalled.err, /did not answer — whether the model finished this message is unknown/, stalled.err);
    const next = await run("continue", ["--context", ctx, "--continue"]);
    assert.equal(next.code, 0, next.err);
    const last = bodies.at(-1);
    const all = JSON.stringify(last.messages);
    assert.match(JSON.stringify(last.messages.at(-1)), /continue/);
    assert.match(all, /build the panel/, `the earlier turn is not in the next call:\n${JSON.stringify(last.messages, null, 1)}\n${next.err}`);
    assert.match(all, /"tool_use"/, "the tool call made before the stall is kept");
  } finally {
    s.close();
  }
});

test("a fresh session in a folder worked on today says the last conversation is one /resume away; older, unnamed or unreadable says nothing", () => {
  const now = Date.parse("2026-12-06T10:00:00.000Z");
  assert.equal(lastHereLine([{ said: "build the koder panel", at: "2026-12-06T09:40:00.000Z" }], now), 'a new conversation · your last one here, "build the koder panel" (20 min ago), is one /resume away');
  assert.match(lastHereLine([{ said: "x", at: "2026-12-05T20:00:00.000Z" }], now)!, /\(14 h ago\)/);
  assert.equal(lastHereLine([{ said: "x", at: "2026-12-05T09:00:00.000Z" }], now), null, "over a day: nothing");
  assert.equal(lastHereLine([{ said: "", at: "2026-12-06T09:59:00.000Z" }], now), null);
  assert.equal(lastHereLine([{ said: "x", at: "not a time" }], now), null);
  assert.equal(lastHereLine([], now), null);
  assert.equal(lastHereLine(undefined, now), null);
  const long = lastHereLine([{ said: "a\u001b[31m very long first message ".repeat(5), at: "2026-12-06T09:59:50.000Z" }], now)!;
  assert.doesNotMatch(long, /\u001b/, "no control characters reach the screen");
  assert.match(long, /…" \(just now\)/);
});
