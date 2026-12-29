// A long run of tool steps pauses and asks (FOL-600; owner, 30 Nov 2026): at a terminal, after the limit's number of
// tool steps in a row (/permissions steps, 25 unless set) koder asks before the next step's tools run; y goes on for
// as many again, n stops the turn as Esc does. On a real terminal (python3's pty), against a fake platform and gateway.
//
//   node --test tests/cli-code-loops.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { serve, raw, signIn } from "./fake-platform.ts";
import { hasPty } from "./pty-support.ts";
import { typer } from "./pty-type.ts";

const WS = "/v1/projects/desk";

function repo(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-code-loops-"));
  const git = (...a: string[]) => execFileSync("git", ["-C", d, "-c", "user.email=t@t", "-c", "user.name=t", ...a]);
  git("init", "-q");
  fs.writeFileSync(path.join(d, "a.txt"), "a\n");
  git("add", "-A");
  git("commit", "-qm", "base");
  return d;
}

function onTerminal(args: string[], home: string, extraEnv: Record<string, string> = {}) {
  const cli = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");
  const env = { ...process.env };
  delete env.BASH_ENV;
  delete env.ENV;
  const child = spawn("python3", ["-c", "import pty,sys; sys.exit(pty.spawn(sys.argv[1:]) >> 8)", (process.env.KODER_RUNTIME || process.execPath), cli, ...args], {
    env: { ...env, FOLDRUN_CODE_SANDBOX: "off", FOLDRUN_CODE_CLOUD_AT_MEMORY: "0", FOLDRUN_CODE_RESOURCES: "off", FOLDRUN_HOME: home, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", SHELL: "/bin/sh", TERM: "dumb", ...extraEnv },
  });
  let out = "";
  child.stdout.on("data", (x) => (out += x));
  child.stderr.on("data", (x) => (out += x));
  const done = new Promise<number>((r) => child.on("close", (code) => r(code ?? 1)));
  const until = async (re: RegExp, from = 0, ms = 15_000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const m = re.exec(out.slice(from));
      if (m) return from + m.index + m[0].length;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`waited for ${re} — the screen:\n${out}`);
  };
  return { send: typer(child), until, done, out: () => out, child };
}

function sse(content: Array<{ type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown }>) {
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

test("after the limit's tool steps in a row the turn asks: y goes on for as many again, n stops it there (FOL-600)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  // Kept as /permissions steps 5 would keep it.
  fs.writeFileSync(path.join(home, "code-prefs.json"), JSON.stringify({ turnSteps: 5 }));
  let calls = 0;
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-lp/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    // A model that never stops reading: two calls in each step, so the step's tools share one question.
    "POST /v1/messages": () => {
      calls++;
      if (calls > 40) return sse([{ type: "text", text: "(too many)" }]);
      return sse([{ type: "tool_use", id: `r${calls}a`, name: "Read", input: { file_path: path.join(d, "a.txt") } }, { type: "tool_use", id: `r${calls}b`, name: "Glob", input: { pattern: "*.txt" } }]);
    },
  });
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-lp", "--url", s.url, "--token", "k"], home, { COLUMNS: "160" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("read forever\r");
    at = await t.until(/5 tool steps in a row without a word from you[\s\S]*keep going\? \[y\]es, 5 more · \[n\]o, stop here/, at, 30_000);
    assert.equal(calls, 6, "asked once the sixth step asked for tools, before they ran");
    assert.equal((t.out().slice(0, at).match(/keep going\?/g) ?? []).length, 1, "one question for the step's two tools");
    await new Promise((r) => setTimeout(r, 1200));
    t.send("y");
    await new Promise((r) => setTimeout(r, 80));
    t.send("\r");
    at = await t.until(/5 tool steps in a row without a word from you[\s\S]*keep going\?/, at, 30_000);
    assert.equal(calls, 11, "five more, then asked again");
    await new Promise((r) => setTimeout(r, 1200));
    t.send("n");
    await new Promise((r) => setTimeout(r, 80));
    t.send("\r");
    at = await t.until(/stopped after 5 tool steps in a row — type "go on" to carry on from here/, at, 15_000);
    at = await t.until(/■ stopped/, at, 15_000);
    at = await t.until(/\w ❯ /, at);
    assert.equal(calls, 11, "no model call after the no");
    t.send("/quit\r");
    await t.done;
  } finally {
    t.child.kill();
    s.close();
  }
});

test("a step whose calls never reach a permission check (a tool that is not there) is held all the same, before the engine goes on (FOL-600, Codex)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  fs.writeFileSync(path.join(home, "code-prefs.json"), JSON.stringify({ turnSteps: 5 }));
  let calls = 0;
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-lq/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    // The engine refuses a tool it does not have without asking koder anything: the old check never saw these.
    "POST /v1/messages": () => {
      calls++;
      if (calls > 40) return sse([{ type: "text", text: "(too many)" }]);
      return sse([{ type: "tool_use", id: `n${calls}`, name: "NoSuchTool", input: {} }]);
    },
  });
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-lq", "--url", s.url, "--token", "k"], home, { COLUMNS: "160" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("call it\r");
    at = await t.until(/5 tool steps in a row without a word from you[\s\S]*keep going\?/, at, 30_000);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(calls, 6, "held on the sixth reply; no request while it waits");
    await new Promise((r) => setTimeout(r, 900));
    t.send("n");
    await new Promise((r) => setTimeout(r, 80));
    t.send("\r");
    at = await t.until(/■ stopped/, at, 15_000);
    at = await t.until(/\w ❯ /, at);
    assert.equal(calls, 6, "no model call after the no");
    t.send("/quit\r");
    await t.done;
  } finally {
    t.child.kill();
    s.close();
  }
});

test("turnSteps: 25 unless the person set a number, none once they turned it off (FOL-600)", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const was = process.env.FOLDRUN_HOME;
  process.env.FOLDRUN_HOME = home;
  try {
    const { turnSteps, LOOP_ASK_DEFAULT } = await import("../src/commands.mjs");
    assert.equal(LOOP_ASK_DEFAULT, 25);
    assert.equal(turnSteps({}), 25);
    fs.writeFileSync(path.join(home, "code-prefs.json"), JSON.stringify({ turnSteps: 40 }));
    assert.equal(turnSteps({}), 40);
    fs.writeFileSync(path.join(home, "code-prefs.json"), JSON.stringify({ turnSteps: 0 }));
    assert.equal(turnSteps({}), null, "off, kept");
    assert.equal(turnSteps({ turnSteps: 12 }), 12, "this session's word first");
    assert.equal(turnSteps({ turnSteps: null }), null, "off for this session");
  } finally {
    if (was === undefined) delete process.env.FOLDRUN_HOME;
    else process.env.FOLDRUN_HOME = was;
  }
});
