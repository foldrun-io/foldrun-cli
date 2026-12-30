// Idle compaction on a real terminal (a pty, through python3's pty module): left alone after a long conversation, the
// prompt writes a summary just before its cache expires and keeps it aside (6 Dec 2026); back after the cache expired,
// the person is asked whether to go on from it. A key or Ctrl-C while it is written cancels it and nothing else.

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
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-code-idle-"));
  const git = (...a: string[]) => execFileSync("git", ["-C", d, "-c", "user.email=t@t", "-c", "user.name=t", ...a]);
  git("init", "-q");
  fs.writeFileSync(path.join(d, "a.txt"), "a\n");
  git("add", "-A");
  git("commit", "-qm", "base");
  return d;
}

function outerEnv() {
  const env = { ...process.env };
  delete env.BASH_ENV;
  delete env.ENV;
  return env;
}

function onTerminal(args: string[], home: string, extraEnv: Record<string, string> = {}) {
  const cli = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");
  const child = spawn("python3", ["-c", "import pty,sys; sys.exit(pty.spawn(sys.argv[1:]) >> 8)", (process.env.KODER_RUNTIME || process.execPath), cli, ...args], {
    env: { ...outerEnv(), FOLDRUN_CODE_SANDBOX: "off", FOLDRUN_CODE_CLOUD_AT_MEMORY: "0", FOLDRUN_CODE_RESOURCES: process.env.FOLDRUN_TEST_RESOURCES ?? "off", FOLDRUN_HOME: home, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", SHELL: "/bin/sh", TERM: "dumb", ...extraEnv },
  });
  let out = "";
  let exited: number | null = null;
  child.stdout.on("data", (x) => (out += x));
  child.stderr.on("data", (x) => (out += x));
  const done = new Promise<number>((r) => child.on("close", (code) => { exited = code ?? 1; r(exited); }));
  const until = async (re: RegExp, from = 0, ms = 15_000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const m = re.exec(out.slice(from));
      if (m) return from + m.index + m[0].length;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`waited for ${re} — the screen:\n${out}`);
  };
  return { send: typer(child), until, done, out: () => out, child, exited: () => exited };
}

/** What a gateway that honours the request header answers with: it ran no server tool. */
const NONE = { "foldrun-server-tools": "none" };

function sse(text: string, headers: Record<string, string> = {}) {
  const ev = (e: Record<string, unknown>) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
  return raw(
    ev({ type: "message_start", message: { id: "m", model: "claude-sonnet-test", usage: { input_tokens: 100, output_tokens: 1 } } }) +
      ev({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }) +
      ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text } }) +
      ev({ type: "content_block_stop", index: 0 }) +
      ev({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 5 } }) +
      ev({ type: "message_stop" }),
    "text/event-stream",
    headers,
  );
}

const lastUserText = (b: any): string => {
  const m = [...(b.messages ?? [])].reverse().find((x: any) => x.role === "user");
  return typeof m?.content === "string" ? m.content : (m?.content ?? []).map((x: any) => x.text ?? "").join("");
};

const until = async (what: string, fn: () => boolean, ms = 30_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`waited for ${what}`);
};

test("idle compaction on a terminal: a key and Ctrl-C only cancel it, what was typed comes back to the prompt and the saved conversation is untouched; left alone the summary is kept aside, nothing changes, and back after the cache expired the person may go on from it", { skip: hasPty ? false : "needs python3's pty", timeout: 150_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const bodies: any[] = [];
  let turns = 0;
  let holdSummaries = true;
  const held: Array<() => void> = [];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-idle/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "GET /v1/organization/usage/rates": () => ({ catalogue: { models: { prices: [{ model: "claude-sonnet-test", inputPerMTok: 3, outputPerMTok: 15 }] } } }),
    // A long first reply puts the kept conversation over the threshold (20k tokens, four characters each).
    "POST /v1/messages": (body) => {
      const b = JSON.parse(body);
      bodies.push(b);
      if (/Write a summary of this conversation/.test(lastUserText(b))) {
        if (holdSummaries) return new Promise((res) => held.push(() => res(sse("SUMMARY-TEXT", NONE))));
        return sse("SUMMARY-TEXT", NONE);
      }
      turns++;
      return sse(turns === 1 ? `OLDREPLYMARK ${"word ".repeat(20_000)}` : "Done.");
    },
  });
  const summaryRequests = () => bodies.filter((b) => /Write a summary of this conversation/.test(lastUserText(b)));
  const saved = () => {
    const f = (fs.readdirSync(home, { recursive: true }) as string[]).map(String).find((x) => x.includes("code-engine") && x.endsWith(".json"));
    return f ? fs.readFileSync(path.join(home, f), "utf8") : "";
  };
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-idle", "--url", s.url, "--token", "k"], home, { COLUMNS: "250", FOLDRUN_CODE_CACHE_TTL_MS: "20000" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("one\r");
    at = await t.until(/OLDREPLYMARK/, at, 30_000);
    at = await t.until(/\w ❯ /, at);

    // (c) Ctrl-C while the summary request is open cancels it only: still here, nothing asked "again", the prompt comes back.
    await until("the first summary request", () => summaryRequests().length === 1);
    const before = at;
    t.send("\x03");
    at = await t.until(/\w ❯ /, at);
    assert.equal(t.exited(), null, "Ctrl-C did not leave foldrun code");
    assert.doesNotMatch(t.out().slice(before), /stopping|Ctrl-C again|■|stopped/, "no turn-stop state was started");

    // (b) Typing while it runs cancels it; the text is on the prompt as typed, and the saved conversation did not change.
    t.send("two\r");
    at = await t.until(/Done\./, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    const file = saved();
    assert.ok(file.includes("OLDREPLYMARK"), "the conversation is saved");
    await until("the second summary request", () => summaryRequests().length === 2);
    t.send("hello");
    at = await t.until(/❯ hello/, at);
    assert.equal(saved(), file, "a cancelled idle compaction wrote nothing");
    assert.equal(t.exited(), null);

    // (a) Left alone it summarises just before the cache expires, and the next request carries the summary.
    holdSummaries = false;
    held.splice(0).forEach((release) => release());
    t.send("\x15");
    t.send("three\r");
    at = await t.until(/Done\./, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    const kept = saved();
    await until("the summary written while away", () => summaryRequests().length === 3, 40_000);
    // Kept aside: nothing said, nothing saved — the conversation is exactly as it was.
    await new Promise((r) => setTimeout(r, 1_000));
    assert.doesNotMatch(t.out().slice(at), /summaris/, "nothing is said while the person is away");
    assert.equal(saved(), kept, "the summary is not swapped in");
    // Back after the cache expired (20 s from the summary's own call, which read the conversation): asked first.
    await new Promise((r) => setTimeout(r, 21_000));
    const sent = bodies.length;
    t.send("four\r");
    at = await t.until(/a summary was written while you were away/, at, 15_000);
    at = await t.until(/go on from the summary\?/, at);
    assert.equal(bodies.length, sent, "nothing is sent before the person answers");
    t.send("s\r");
    at = await t.until(/going on from the summary/, at);
    at = await t.until(/Done\./, at, 30_000);
    assert.notEqual(saved(), kept, "the summary took the conversation's place");
    const next = JSON.stringify(bodies[sent]);
    assert.ok(next.includes("SUMMARY-TEXT"), "the next request carries the summary");
    assert.ok(!next.includes("OLDREPLYMARK"), "…and not the old messages");
    // The summary request offered what the turn before it offered: the cached prefix is the same.
    const normal = bodies.find((b) => !/Write a summary of this conversation/.test(lastUserText(b)))!;
    for (const q of summaryRequests()) {
      assert.deepEqual(q.tools, normal.tools);
      assert.deepEqual(q.system, normal.system);
    }
    // The reply streams before the turn ends: wait for the prompt, or "/quit\r" lands in the turn's keys as one chunk (a paste).
    at = await t.until(/\w ❯ /, at);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    held.splice(0).forEach((release) => release());
    t.child.kill();
    s.close();
  }
});

function sseTool(name: string, input: Record<string, unknown>, headers: Record<string, string> = NONE) {
  const ev = (e: Record<string, unknown>) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
  return raw(
    ev({ type: "message_start", message: { id: "m", model: "claude-sonnet-test", usage: { input_tokens: 100, output_tokens: 1 } } }) +
      ev({ type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "toolu_1", name, input: {} } }) +
      ev({ type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify(input) } }) +
      ev({ type: "content_block_stop", index: 0 }) +
      ev({ type: "message_delta", delta: { stop_reason: "tool_use" }, usage: { output_tokens: 5 } }) +
      ev({ type: "message_stop" }),
    "text/event-stream",
    headers,
  );
}

async function idleSession(summary: (hold: () => Promise<any>) => any, echo = true) {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const bodies: any[] = [];
  let turns = 0;
  const held: Array<() => void> = [];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-idle/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "GET /v1/organization/usage/rates": () => ({ catalogue: { models: { prices: [{ model: "claude-sonnet-test", inputPerMTok: 3, outputPerMTok: 15 }] } } }),
    "POST /v1/messages": (body) => {
      const b = JSON.parse(body);
      bodies.push(b);
      if (/Write a summary of this conversation/.test(lastUserText(b))) return summary(() => new Promise((res) => held.push(() => res(sse("SUMMARY-TEXT", echo ? NONE : {})))));
      turns++;
      return sse(turns === 1 ? `OLDREPLYMARK ${"word ".repeat(20_000)}` : "Done.");
    },
  });
  const saved = () => {
    const f = (fs.readdirSync(home, { recursive: true }) as string[]).map(String).find((x) => x.includes("code-engine") && x.endsWith(".json"));
    return f ? fs.readFileSync(path.join(home, f), "utf8") : "";
  };
  const summaries = () => bodies.filter((b) => /Write a summary of this conversation/.test(lastUserText(b)));
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-idle", "--url", s.url, "--token", "k"], home, { COLUMNS: "250", FOLDRUN_CODE_CACHE_TTL_MS: "20000" });
  return { t, s, bodies, held, saved, summaries, close: () => { held.splice(0).forEach((r) => r()); t.child.kill(); s.close(); } };
}

test("idle compaction: a summary answered with a tool_use block is aborted — nothing written, the prompt is back, no tool ran (d)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const k = await idleSession(() => sseTool("Read", { file_path: "a.txt" }));
  try {
    let at = await k.t.until(/\w ❯ /);
    k.t.send("one\r");
    at = await k.t.until(/OLDREPLYMARK/, at, 30_000);
    at = await k.t.until(/\w ❯ /, at);
    const file = k.saved();
    assert.ok(file.includes("OLDREPLYMARK"));
    await until("the summary request", () => k.summaries().length === 1);
    at = await k.t.until(/\w ❯ /, at, 30_000);
    const count = k.bodies.length;
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(k.bodies.length, count, "no request followed a tool result: no tool ran");
    assert.doesNotMatch(k.t.out().slice(at - 400), /● Read/, "no tool call was drawn");
    assert.equal(k.saved(), file, "nothing was written");
    assert.equal(k.t.exited(), null);
    k.t.send("/quit\r");
    assert.equal(await k.t.done, 0);
  } finally {
    k.close();
  }
});

for (const [tool, input] of [["todo_write", { todos: [{ content: "MARKTODO", status: "pending" }] }], ["ask_person", { question: "MARKASK?" }], ["Read", { file_path: "a.txt" }]] as [string, Record<string, unknown>][]) {
  test(`a typed /compact runs no tool either: ${tool} is refused before it runs (FOL-630)`, { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
    const k = await idleSession(() => sseTool(tool, input));
    try {
      let at = await k.t.until(/\w ❯ /);
      k.t.send("one\r");
      at = await k.t.until(/OLDREPLYMARK/, at, 30_000);
      at = await k.t.until(/\w ❯ /, at);
      k.t.send("/compact\r");
      const result = () => k.bodies.flatMap((b) => b.messages).flatMap((m: any) => (Array.isArray(m.content) ? m.content : [])).find((c: any) => c.type === "tool_result");
      await until("the call's result", () => result() !== undefined);
      assert.equal(result().is_error, true);
      assert.match(JSON.stringify(result().content), /only writes the summary/);
      // The turn goes on with that answer; the prompt is back before /quit is typed.
      await k.t.until(/conversation shortened/, at, 30_000);
      k.t.send("/quit\r");
      assert.equal(await k.t.done, 0);
    } finally {
      k.close();
    }
  });
}

test("idle compaction: a two-line bracketed paste during the held summary cancels it and is ONE unsent draft with both lines (e)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const k = await idleSession((hold) => hold());
  try {
    let at = await k.t.until(/\w ❯ /);
    k.t.send("one\r");
    at = await k.t.until(/OLDREPLYMARK/, at, 30_000);
    at = await k.t.until(/\w ❯ /, at);
    const file = k.saved();
    await until("the summary request", () => k.summaries().length === 1);
    k.t.send("\x1b[200~first pasted line\nsecond pasted line\x1b[201~");
    at = await k.t.until(/second pasted line/, at, 10_000);
    const screen = k.t.out().slice(at - 600);
    assert.match(screen, /first pasted line/);
    const count = k.bodies.length;
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(k.bodies.length, count, "the paste was not sent");
    assert.equal(k.saved(), file, "nothing was written");
    // Enter sends the one draft: one request, both lines in it.
    k.t.send("\r");
    await until("the draft is sent", () => k.bodies.length === count + 1, 30_000);
    const sent = lastUserText(k.bodies[count]);
    assert.ok(sent.includes("first pasted line") && sent.includes("second pasted line"), `both lines in one message: ${JSON.stringify(sent)}`);
    assert.equal(k.bodies.filter((b) => lastUserText(b).includes("pasted line")).length, 1, "exactly one message carries the paste");
    at = await k.t.until(/Done\./, at, 30_000);
    at = await k.t.until(/\w ❯ /, at);
    k.t.send("/quit\r");
    assert.equal(await k.t.done, 0);
  } finally {
    k.close();
  }
});

test("idle compaction: every summary request asks for foldrun-server-tools: none; a gateway that does not echo it ends the attempt — nothing written, prompt back, never tried again this session (f)", { skip: hasPty ? false : "needs python3's pty", timeout: 150_000 }, async () => {
  // This gateway answers the summary with a complete reply, but without saying it ran no server tool.
  const k = await idleSession(() => sse("SUMMARY-TEXT"), false);
  try {
    let at = await k.t.until(/\w ❯ /);
    k.t.send("one\r");
    at = await k.t.until(/OLDREPLYMARK/, at, 30_000);
    at = await k.t.until(/\w ❯ /, at);
    const file = k.saved();
    await until("the summary request", () => k.summaries().length === 1);
    at = await k.t.until(/\w ❯ /, at, 30_000);
    const asked = k.s.seen.filter((x) => x.method === "POST" && x.url === "/v1/messages" && /Write a summary of this conversation/.test(lastUserText(JSON.parse(x.body))));
    assert.equal(asked.length, 1);
    assert.equal(asked[0].headers["foldrun-server-tools"], "none", "the request carries the header");
    assert.equal(k.saved(), file, "nothing was written");
    assert.doesNotMatch(k.t.out().slice(at - 300), /summarised before its cache expired/);
    assert.equal(k.t.exited(), null);
    // A second idle period in the same session: no second attempt.
    k.t.send("two\r");
    at = await k.t.until(/Done\./, at, 30_000);
    at = await k.t.until(/\w ❯ /, at);
    await new Promise((r) => setTimeout(r, 14_000));
    assert.equal(k.summaries().length, 1, "idle compaction is not tried again this session");
    assert.doesNotMatch(k.t.out().slice(at), /could not be summarised/);
    k.t.send("/quit\r");
    assert.equal(await k.t.done, 0);
  } finally {
    k.close();
  }
});
