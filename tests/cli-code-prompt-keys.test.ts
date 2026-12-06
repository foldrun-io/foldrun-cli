// koder at a real terminal (tester Hosein, 5 Dec 2026): Option+Enter / Shift+Enter / Ctrl+J start a new line in the
// prompt (FOL-746), the bell rings when a turn waits on the person and `/status bell off` stops it (FOL-745), and a
// fresh session in a folder worked on today says the last conversation is one /resume away (FOL-744).
//
//   node --test tests/cli-code-prompt-keys.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, signIn } from "./fake-platform.ts";
import { hasPty } from "./pty-support.ts";
import { WS, repo, onTerminal, modelSse } from "./shared-pty-support.ts";
import { newlineKey, newlineKeys } from "../src/code-session.mjs";

test("newlineKey: Option/Alt+Enter, Shift+Enter (CSI u, modifyOtherKeys) and Ctrl+J; never Enter, a paste or text", () => {
  for (const k of ["\x1b\r", "\x1b\n", "\n", "\x1b[13;2u", "\x1b[13;3u", "\x1b[27;2;13~", "\x1b[27;3;13~"]) assert.equal(newlineKey(k), true, JSON.stringify(k));
  for (const k of ["\r", "a\n", "\n\n", "abc", "\x1b", "\x1b[13;5u", "\x1b[200~\n\x1b[201~", ""]) assert.equal(newlineKey(k), false, JSON.stringify(k));
});

test("newlineKeys: every new-line key in a read becomes end-of-line, \\, Enter, the text around it kept; a paste or anything else is left alone (Codex)", () => {
  const keys = (x: string | Buffer) => newlineKeys(Buffer.isBuffer(x) ? x : Buffer.from(x, "utf8"))?.toString("utf8") ?? null;
  const NL = "\u0005\\\r";
  assert.equal(keys("\x1b\r"), NL);
  assert.equal(keys("first line\n"), `first line${NL}`);
  assert.equal(keys("first\nsecond"), `first${NL}second`);
  assert.equal(keys("a\x1b\rb\x1b[13;2uc"), `a${NL}b${NL}c`);
  assert.equal(keys("سلام\x1b[27;2;13~"), `سلام${NL}`);
  // The rest of a character cut across two reads, then the key: its bytes kept whole for the decoder.
  const e = Buffer.from("é", "utf8");
  assert.deepEqual(newlineKeys(Buffer.concat([e.subarray(1), Buffer.from("x\n")])), Buffer.concat([e.subarray(1), Buffer.from(`x${NL}`, "latin1")]));
  for (const k of ["first line\r", "a\rb\n", "a\x1b[Db\n", "\x1b[200~a\n", "a\tb\n", "a\u0085b\n", "abc", ""]) assert.equal(keys(k), null, JSON.stringify(k));
});

async function platform(d: string, opts: { write?: boolean } = {}) {
  const bodies: any[] = [];
  const s = await serve({
    "GET /v1/workspaces": () => ({ workspaces: [{ name: "desk" }] }),
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/source`]: () => ({ path: "agents/coder/agent.md", content: "---\nname: coder\nmodel: default\n---\nYou code.\n", sha256: "x" }),
    "GET /v1/me": () => signIn(s.url, {}),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      const body = JSON.parse(String(b));
      bodies.push(body);
      const last = JSON.stringify(body.messages.at(-1));
      if (opts.write && !/tool_result/.test(last)) return modelSse([{ type: "tool_use", id: `w${bodies.length}`, name: "Write", input: { file_path: path.join(d, "new.txt"), content: "x\n" } }]);
      return modelSse([{ type: "text", text: "Done here." }]);
    },
  });
  return { s, bodies };
}

const TERMINAL = { TERM: "xterm-256color" };
// Every koder a test starts, killed when the test ends however it ends: a failed assertion must not leave one waiting.
const live: Array<{ kill: (sig: NodeJS.Signals) => boolean }> = [];
const term = (...a: Parameters<typeof onTerminal>) => {
  const t = onTerminal(...a);
  live.push(t.child);
  return t;
};
const killAll = () => {
  for (const c of live.splice(0)) c.kill("SIGKILL");
};
const userText = (body: any) => body.messages.at(-1).content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("");

for (const [label, key] of [["Option+Enter", "\x1b\r"], ["Shift+Enter (CSI u)", "\x1b[13;2u"], ["Ctrl+J", "\n"]] as const) {
  test(`${label} starts a new line: one message of two lines goes when Enter is pressed`, { timeout: 60_000, skip: hasPty ? false : "no pty" }, async () => {
    const d = repo();
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
    const { s, bodies } = await platform(d);
    try {
      const t = term(["code", d, "--local", "--to", "desk", "--url", s.url, "--token", "k"], home, TERMINAL);
      await t.until(/❯ /, 0, 30_000);
      t.send("first line");
      await new Promise((r) => setTimeout(r, 120));
      t.send(key);
      await new Promise((r) => setTimeout(r, 600));
      assert.equal(bodies.length, 0, "the new-line key sent nothing");
      t.send("second line");
      await new Promise((r) => setTimeout(r, 120));
      t.send("\r");
      await t.until(/Done here\./, 0, 20_000);
      assert.equal(bodies.length, 1);
      assert.match(userText(bodies[0]), /first line\nsecond line/, JSON.stringify(bodies[0].messages.at(-1)));
      await t.leave();
    } finally {
      killAll();
      s.close();
    }
  });
}

test("text and Ctrl+J in one read (keys joined by the terminal): still a new line, nothing sent (Codex)", { timeout: 60_000, skip: hasPty ? false : "no pty" }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const { s, bodies } = await platform(d);
  try {
    const t = term(["code", d, "--local", "--to", "desk", "--url", s.url, "--token", "k"], home, TERMINAL);
    await t.until(/❯ /, 0, 30_000);
    t.send("first line\n");
    await new Promise((r) => setTimeout(r, 600));
    assert.equal(bodies.length, 0, "the joined read sent nothing");
    t.send("second line");
    await new Promise((r) => setTimeout(r, 120));
    t.send("\r");
    await t.until(/Done here\./, 0, 20_000);
    assert.match(userText(bodies[0]), /first line\nsecond line/);
    await t.leave();
  } finally {
    killAll();
    s.close();
  }
});

test("text, Ctrl+J and more text in one read: the text after the key stays on the new line, nothing sent (Codex)", { timeout: 60_000, skip: hasPty ? false : "no pty" }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const { s, bodies } = await platform(d);
  try {
    const t = term(["code", d, "--local", "--to", "desk", "--url", s.url, "--token", "k"], home, TERMINAL);
    await t.until(/❯ /, 0, 30_000);
    t.send("first\nsec");
    await new Promise((r) => setTimeout(r, 600));
    assert.equal(bodies.length, 0, "the joined read sent nothing");
    t.send("ond");
    await new Promise((r) => setTimeout(r, 120));
    t.send("\r");
    await t.until(/Done here\./, 0, 20_000);
    assert.equal(userText(bodies[0]), "first\nsecond");
    await t.leave();
  } finally {
    killAll();
    s.close();
  }
});

test("a paste with no marks whose CR LF is cut across two reads keeps its lines, no blank one (Codex)", { timeout: 60_000, skip: hasPty ? false : "no pty" }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const { s, bodies } = await platform(d);
  try {
    const t = term(["code", d, "--local", "--to", "desk", "--url", s.url, "--token", "k"], home, TERMINAL);
    await t.until(/❯ /, 0, 30_000);
    t.send("one\r\ntwo\r");
    // Two reads: apart long enough not to be joined, inside the prompt's paste window.
    await new Promise((r) => setTimeout(r, 15));
    t.send("\nthree");
    await t.until(/…/, 0, 10_000);
    await new Promise((r) => setTimeout(r, 300));
    t.send("\r");
    await t.until(/Done here\./, 0, 20_000);
    assert.equal(userText(bodies[0]), "one\ntwo\nthree");
    await t.leave();
  } finally {
    killAll();
    s.close();
  }
});

test("a character cut across two reads, then Ctrl+J: the character arrives whole (Codex)", { timeout: 60_000, skip: hasPty ? false : "no pty" }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const { s, bodies } = await platform(d);
  try {
    const t = term(["code", d, "--local", "--to", "desk", "--url", s.url, "--token", "k"], home, TERMINAL);
    await t.until(/❯ /, 0, 30_000);
    const e = Buffer.from("é", "utf8");
    t.child.stdin.write(Buffer.concat([Buffer.from("caf"), e.subarray(0, 1)]));
    await new Promise((r) => setTimeout(r, 150));
    t.child.stdin.write(Buffer.concat([e.subarray(1), Buffer.from("\n")]));
    await new Promise((r) => setTimeout(r, 600));
    assert.equal(bodies.length, 0);
    t.send("second");
    await new Promise((r) => setTimeout(r, 120));
    t.send("\r");
    await t.until(/Done here\./, 0, 20_000);
    assert.equal(userText(bodies[0]), "café\nsecond");
    await t.leave();
  } finally {
    killAll();
    s.close();
  }
});

test("the bell rings once when a turn asks allow?, and /status bell off keeps it quiet", { timeout: 90_000, skip: hasPty ? false : "no pty" }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const { s } = await platform(d, { write: true });
  try {
    const t = term(["code", d, "--local", "--to", "desk", "--url", s.url, "--token", "k"], home, TERMINAL);
    await t.until(/❯ /, 0, 30_000);
    const before = t.out().length;
    await t.enter("write the file");
    const asked = await t.until(/allow\?/, before, 20_000);
    await new Promise((r) => setTimeout(r, 1_500));
    assert.equal((t.out().slice(before).match(/\x07/g) ?? []).length, 1, "one bell for the question");
    t.send("n");
    await new Promise((r) => setTimeout(r, 80));
    t.send("\r");
    await t.until(/Done here\./, asked, 20_000);
    await t.enter("/status bell off");
    await t.until(/sound off/, asked, 10_000);
    const quiet = t.out().length;
    await new Promise((r) => setTimeout(r, 5_200));
    await t.enter("write it again");
    await t.until(/allow\?/, quiet, 20_000);
    await new Promise((r) => setTimeout(r, 1_500));
    assert.equal((t.out().slice(quiet).match(/\x07/g) ?? []).length, 0, "no bell once it is off");
    t.send("n");
    await new Promise((r) => setTimeout(r, 80));
    t.send("\r");
    await t.until(/Done here\./, quiet, 20_000);
    await t.leave();
    assert.match(fs.readFileSync(path.join(home, "code-prefs.json"), "utf8").toString(), /"bell": false/);
  } finally {
    killAll();
    s.close();
  }
});

test("a plain start in a folder worked on today says the last conversation is one /resume away", { timeout: 90_000, skip: hasPty ? false : "no pty" }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const { s } = await platform(d);
  try {
    const one = term(["code", d, "--local", "--to", "desk", "--url", s.url, "--token", "k"], home, TERMINAL);
    await one.until(/❯ /, 0, 30_000);
    assert.doesNotMatch(one.out(), /one \/resume away/, "nothing to go back to the first time");
    await one.enter("build the koder panel");
    await one.until(/Done here\./, 0, 20_000);
    await one.leave();
    const two = term(["code", d, "--local", "--to", "desk", "--url", s.url, "--token", "k"], home, TERMINAL);
    await two.until(/❯ /, 0, 30_000);
    assert.match(two.out(), /a new conversation · your last one here, "build the koder panel" \((just now|\d+ min ago)\), is one \/resume away/);
    await two.leave();
    const three = term(["code", d, "--local", "--to", "desk", "--url", s.url, "--token", "k", "--continue"], home, TERMINAL);
    await three.until(/❯ /, 0, 30_000);
    assert.doesNotMatch(three.out(), /one \/resume away/, "--continue goes back: no line");
    await three.leave();
  } finally {
    killAll();
    s.close();
  }
});

test("↑ on a new line goes back to edit the line above, ↓ comes down again; Enter sends every line in order (tester Hosein, 6 Dec 2026)", { timeout: 60_000, skip: hasPty ? false : "no pty" }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const { s, bodies } = await platform(d);
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
  try {
    const t = term(["code", d, "--local", "--to", "desk", "--url", s.url, "--token", "k"], home, TERMINAL);
    await t.until(/❯ /, 0, 30_000);
    // As in his video: lines ended with \ and Enter.
    for (const l of ["one\\", "two\\"]) {
      t.send(l);
      await pause(120);
      t.send("\r");
      await pause(400);
    }
    t.send("three");
    await pause(150);
    // Up twice to "one", fix it, down twice to "three", add to it.
    t.send("\x1b[A");
    await pause(150);
    t.send("\x1b[A");
    await pause(150);
    t.send(" fixed");
    await pause(150);
    t.send("\x1b[B");
    await pause(150);
    t.send("\x1b[B");
    await pause(150);
    t.send(" more");
    await pause(150);
    assert.equal(bodies.length, 0, "moving between lines sent nothing");
    // Up to "two" and Enter there: the whole message goes, the lines below it included.
    t.send("\x1b[A");
    await pause(150);
    t.send("\r");
    await t.until(/Done here\./, 0, 20_000);
    assert.equal(bodies.length, 1);
    assert.equal(userText(bodies[0]), "one fixed\ntwo\nthree more");
    await t.leave();
  } finally {
    killAll();
    s.close();
  }
});

test("↑ and text in one read edit the line above; a paste of lines there goes before the lines below it (Codex)", { timeout: 60_000, skip: hasPty ? false : "no pty" }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const { s, bodies } = await platform(d);
  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
  try {
    const t = term(["code", d, "--local", "--to", "desk", "--url", s.url, "--token", "k"], home, TERMINAL);
    await t.until(/❯ /, 0, 30_000);
    t.send("A");
    await pause(120);
    t.send("\n");
    await pause(500);
    t.send("B");
    await pause(150);
    // ↑ and a letter joined by the terminal: the letter lands on "A", not on a line from the history.
    t.send("\x1b[Ax");
    await pause(200);
    t.send("\x1b[200~ p\nq\x1b[201~");
    await pause(500);
    assert.equal(bodies.length, 0, "nothing sent before Enter");
    t.send("\r");
    await t.until(/Done here\./, 0, 20_000);
    assert.equal(userText(bodies[0]), "Ax p\nq\nB");
    await t.leave();
  } finally {
    killAll();
    s.close();
  }
});
