// The session box (tester Hosein and the owner, 6 Dec 2026): one box about 90% of the terminal's width, the status
// line's fields side by side with the project and the plan's use, the last message under them; always on the screen
// (under the prompt, and under the working line while a turn runs), the scrollback whole. Layout first, then a real
// terminal at 80, 120 and 200 columns.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { boxLayout, boxWidth, planField, BOX_MIN_COLS, BYPASS_FIELD } from "../src/code-statusline.mjs";
import { displayWidth } from "../src/cells.mjs";
import { serve, raw, signIn, stream } from "./fake-platform.ts";
import { hasPty, ptySkipReason } from "./pty-support.ts";
import { Screen } from "./screen-grid.ts";

const FIELDS = ["project desk", "fix the login page", "sonnet 5.5", "effort high", "plan Pro · month 42% used", "12.3k tokens", "cache 4m left", "81% cached", "this computer", "this request: koder $0.012", "session: koder $0.196 · Claude Code $0.163", "acme", "code-lt"];

for (const cols of [80, 120, 200]) {
  test(`the box at ${cols} columns: 90% wide, every row the same width, fields in at most three rows, the last message on one`, () => {
    const rows = boxLayout({ title: "◆ koder from foldrun.io 53.1.0", fields: FIELDS, asked: "make the login page remember the email\nand show errors under the field", cols });
    const w = boxWidth(cols);
    assert.ok(w >= Math.floor(cols * 0.9) - 3 && w <= Math.floor(cols * 0.9), `width ${w} at ${cols}`);
    for (const r of rows) assert.equal(displayWidth(r.text), w + 2, `${JSON.stringify(r.text)} is ${displayWidth(r.text)} cells, not ${w + 2}`);
    assert.ok(displayWidth(rows[0].text) < cols, "the last column stays free");
    const fieldRows = rows.filter((r) => r.kind === "fields");
    assert.ok(fieldRows.length >= 1 && fieldRows.length <= 3);
    const asked = rows.filter((r) => r.kind === "asked");
    assert.equal(asked.length, 1);
    assert.match(asked[0].body ?? "", /^❯ make the login page remember the email and show errors/);
    assert.equal(rows[0].kind, "top");
    assert.match(rows[0].text, /◆ koder from foldrun\.io 53\.1\.0/);
    assert.equal(rows.at(-1)?.kind, "bottom");
    // Fewer, longer rows as the terminal widens.
    if (cols === 200) assert.ok(fieldRows.length <= 2, fieldRows.map((r) => r.body).join("\n"));
  });
}

test("no box below BOX_MIN_COLS: the caller draws the plain status rows", () => {
  assert.deepEqual(boxLayout({ title: "t", fields: FIELDS, cols: BOX_MIN_COLS - 1 }), []);
  assert.ok(boxLayout({ title: "t", fields: FIELDS, cols: BOX_MIN_COLS }).length > 2);
});

test("wide characters and emoji: every row still the box's width, nothing cut inside a character", () => {
  for (const cols of [60, 61, 80, 97]) {
    const rows = boxLayout({ title: "◆ koder 從 foldrun", fields: ["project 東京デスク", "会話の名前がとても長い場合は切られます", "👍🏽 done", "شبکه فارسی"], asked: "日本語のメッセージ👍🏽をここに書きます、とても長い文章です。".repeat(3), cols });
    for (const r of rows) assert.equal(displayWidth(r.text), boxWidth(cols) + 2, `${cols}: ${r.text}`);
  }
});

test("control characters in a message or a field never reach the box", () => {
  const rows = boxLayout({ title: "t\x1b[31m", fields: ["a\x07b"], asked: "hi\x1b]2;owned\x07 there", cols: 80 });
  for (const r of rows) assert.doesNotMatch(r.text, /[\x00-\x1f\x7f]/);
});

test("BYPASS stays the first field", () => {
  const rows = boxLayout({ title: "t", fields: [BYPASS_FIELD, ...FIELDS], cols: 80 });
  assert.ok(rows[1].body?.startsWith(BYPASS_FIELD));
});

test("planField: the name and the window nearest its limit; null when the platform says nothing", () => {
  assert.equal(planField({ credits: { plan: { name: "Pro" }, allowance: { windows: [{ name: "week", usedPct: 10 }, { name: "month", usedPct: 42 }] } } }), "plan Pro · month 42% used");
  assert.equal(planField({ credits: { plan: { name: "Max" }, allowance: { windows: [{ name: "month", usedPct: null }] } } }), "plan Max");
  assert.equal(planField({ credits: { plan: { name: "Pro\x1b[2J" }, allowance: null } }), "plan Pro[2J");
  assert.equal(planField({}), null);
  assert.equal(planField(null), null);
});

// ------------------------------------------------------------------ on a terminal

const WS = "/v1/workspaces/desk";
const CLI = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");

function repo(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-code-box-"));
  const git = (...a: string[]) => execFileSync("git", ["-C", d, "-c", "user.email=t@t", "-c", "user.name=t", ...a]);
  git("init", "-q");
  fs.writeFileSync(path.join(d, "a.txt"), "a\n");
  git("add", "-A");
  git("commit", "-qm", "base");
  return d;
}

function sse(text: string) {
  const ev = (e: Record<string, unknown>) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
  return raw(
    ev({ type: "message_start", message: { id: "m", model: "claude-sonnet-test", usage: { input_tokens: 1200, output_tokens: 1 } } }) +
      ev({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }) +
      ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text } }) +
      ev({ type: "content_block_stop", index: 0 }) +
      ev({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 5 } }) +
      ev({ type: "message_stop" }),
    "text/event-stream",
  );
}

/** koder on a pseudo-terminal `cols` wide and `rows` tall; the bytes it wrote, and keys typed into it. */
function onTerminal(args: string[], home: string, cols: number, rows: number, extra: Record<string, string> = {}) {
  const env: Record<string, string | undefined> = { ...process.env };
  delete env.BASH_ENV;
  delete env.ENV;
  const py = `import pty,sys,os,fcntl,struct,termios,select\npid,fd=pty.fork()\nif pid==0:\n  fcntl.ioctl(0,termios.TIOCSWINSZ,struct.pack('HHHH',${rows},${cols},0,0))\n  os.execvp(sys.argv[1],sys.argv[1:])\nwhile True:\n  r,_,_=select.select([fd,0],[],[])\n  try:\n    if fd in r:\n      d=os.read(fd,65536)\n      if not d: break\n      os.write(1,d)\n    if 0 in r:\n      d=os.read(0,65536)\n      if not d: break\n      os.write(fd,d)\n  except OSError: break\n_,st=os.waitpid(pid,0)\nsys.exit(os.WEXITSTATUS(st) if os.WIFEXITED(st) else 128+os.WTERMSIG(st))`;
  const child = spawn("python3", ["-c", py, process.env.KODER_RUNTIME || process.execPath, CLI, ...args], {
    env: { ...env, FOLDRUN_CODE_SANDBOX: "off", FOLDRUN_CODE_RESOURCES: process.env.FOLDRUN_TEST_RESOURCES ?? "off", FOLDRUN_HOME: home, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", SHELL: "/bin/sh", TERM: "xterm-256color", FOLDRUN_NO_AUTO_UPDATE: "1", ...extra },
  });
  const watchdog = setTimeout(() => child.kill("SIGKILL"), 85_000);
  watchdog.unref();
  child.on("close", () => clearTimeout(watchdog));
  let out = "";
  // Decoded as a stream: a character cut between two reads is put together, not shown as two broken halves.
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (x) => (out += x));
  child.stderr.on("data", (x) => (out += x));
  const done = new Promise<number>((r) => child.on("close", (code) => r(code ?? 1)));
  const until = async (re: RegExp, from = 0, ms = 20_000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const m = re.exec(out.slice(from));
      if (m) return from + m.index + m[0].length;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`waited for ${re} — the screen:\n${out.slice(from)}`);
  };
  const settle = (ms = 400) => new Promise((r) => setTimeout(r, ms));
  return { send: (t: string) => child.stdin.write(t), until, done, settle, out: () => out };
}

async function platform(reply: () => unknown = () => sse("Done, the login page keeps the email now.")) {
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/source`]: () => ({ path: "agents/coder/agent.md", content: "---\nname: coder\nmodel: sonnet\n---\nYou code.\n", sha256: "x" }),
    [`GET ${WS}/sessions/code-box/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/billing/coding-plan": () => ({ plan: { plan: "pro" }, allowance: { room: true, extraUsage: false, windows: [{ name: "month", usedPct: 42, resetsAt: "2026-12-31T00:00:00Z" }] }, entitlement: { kind: "subscription" } }),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro" }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": reply,
  });
  return s;
}

/** The box's rows on a screen: from its top corner to its bottom one. */
function boxOn(text: string): string[] {
  // Under the last prompt: the start's header above it is a box too.
  const all = text.split("\n");
  const lines = all.slice(Math.max(0, all.findLastIndex((l) => /desk ❯/.test(l))));
  const at = lines.findLastIndex((l) => /^\s*╭─ ◆ koder/.test(l));
  if (at < 0) return [];
  const end = lines.findIndex((l, i) => i > at && /^\s*╰─+╯/.test(l));
  return end < 0 ? [] : lines.slice(at, end + 1);
}

const SNAPSHOTS = process.env.KODER_BOX_SNAPSHOTS;
const skip = !hasPty ? ptySkipReason : false;

for (const cols of [80, 120, 200]) {
  test(`on a terminal ${cols} wide: the box sits under the prompt with the project, the plan's use and the last message, and the conversation stays in the scrollback`, { skip, timeout: 90_000 }, async () => {
    const d = repo();
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
    const s = await platform();
    try {
      const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-box", "--url", s.url, "--token", "k"], home, cols, 40);
      let at = await t.until(/desk ❯ /);
      t.send("make the login page remember the email\r");
      at = await t.until(/keeps the email now/, at, 30_000);
      await t.until(/desk ❯ /, at);
      await t.settle(800);
      const screen = new Screen(cols, 40);
      screen.write(t.out());
      const box = boxOn(screen.text());
      assert.ok(box.length >= 4, `no box on the screen:\n${screen.text()}`);
      const width = Math.max(...box.map((r) => displayWidth(r.trimEnd())));
      assert.ok(width >= Math.floor(cols * 0.9) - 2 && width < cols, `the box is ${width} of ${cols} columns`);
      const all = box.join("\n");
      assert.match(all, /project desk/);
      assert.match(all, /plan Pro · month 42% used/);
      assert.match(all, /❯ make the login page remember the email/);
      // Under the prompt, never above it: the prompt's row comes first.
      const lines = screen.text().split("\n");
      const promptRow = lines.findLastIndex((l) => /desk ❯/.test(l));
      const boxTop = lines.findLastIndex((l) => /^\s*╭─ ◆ koder/.test(l));
      assert.ok(promptRow >= 0 && boxTop > promptRow, `prompt at ${promptRow}, box at ${boxTop}`);
      if (SNAPSHOTS) fs.writeFileSync(path.join(SNAPSHOTS, `box-${cols}.txt`), `${screen.text()}\n`);
      // The tab says which project; the terminal's own title is given back once at the exit (Codex).
      assert.ok(t.out().includes("\x1b[22;2t\x1b]2;koder · desk\x07"), "the tab's title");
      t.send("/quit\r");
      assert.equal(await t.done, 0);
      assert.equal(t.out().split("\x1b[23;2t").length - 1, 1, "the old title back, once");
    } finally {
      s.close();
    }
  });
}

test("/theme box off: the status line under the prompt as before, no box", { skip, timeout: 90_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const s = await platform();
  try {
    const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-box", "--url", s.url, "--token", "k"], home, 100, 40);
    let at = await t.until(/desk ❯ /);
    t.send("/theme box off\r");
    at = await t.until(/session box off/, at);
    at = await t.until(/desk ❯ /, at);
    await t.settle(1_200);
    t.send("x");
    await t.settle(600);
    const screen = new Screen(100, 40);
    screen.write(t.out().slice(at));
    assert.equal(boxOn(screen.text()).length, 0, screen.text());
    assert.match(screen.text(), /code-box/);
    // The tab's title goes with the box and comes back with it: one push, one pop each time (Codex).
    const pops = () => t.out().split("\x1b[23;2t").length - 1;
    const pushes = () => t.out().split("\x1b[22;2t").length - 1;
    assert.equal(pops(), 1, "given back when the box went off");
    t.send("\x15/theme box on\r");
    at = await t.until(/session box on[^\n]*the status line \(none under 23 columns\) instead/, at);
    assert.equal(pushes(), 2);
    // With the status line off, a narrow terminal shows nothing instead: said so (Codex).
    t.send("/theme line off\r");
    at = await t.until(/status line off/, at);
    t.send("/theme box\r");
    at = await t.until(/under 60 columns, nothing under the prompt, the status line being off instead/, at);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
    assert.equal(pops(), 2, "given back once more at the exit");
  } finally {
    s.close();
  }
});

test("below 60 columns: no box, the plain status rows", { skip, timeout: 90_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const s = await platform();
  try {
    const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-box", "--url", s.url, "--token", "k"], home, 50, 30);
    await t.until(/desk ❯ /);
    await t.settle(600);
    const screen = new Screen(50, 30);
    screen.write(t.out());
    assert.equal(boxOn(screen.text()).length, 0, screen.text());
    for (const l of screen.text().split("\n")) assert.ok(displayWidth(l) <= 50);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    s.close();
  }
});

test("while a turn runs the box stays under the working line, and a long reply scrolls into the scrollback whole", { skip, timeout: 90_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const ev = (e: Record<string, unknown>) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
  const long = Array.from({ length: 80 }, (_, i) => `line ${i + 1} of the reply`).join("\n");
  // The reply waits for the test (Codex): the checks below run while the turn is surely still working.
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  const s = await platform(() =>
    stream((write, end) => {
      write(ev({ type: "message_start", message: { id: "m", model: "claude-sonnet-test", usage: { input_tokens: 100, output_tokens: 1 } } }));
      write(ev({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }));
      // Held until the test lets it go: the turn is running.
      void held.then(() => {
        write(ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: long } }));
        write(ev({ type: "content_block_stop", index: 0 }));
        write(ev({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 5 } }));
        write(ev({ type: "message_stop" }));
        end();
      });
    }),
  );
  try {
    const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-box", "--url", s.url, "--token", "k"], home, 100, 30);
    let at = await t.until(/desk ❯ /);
    t.send("tell me eighty lines\r");
    // The working frame with the box under it, seen, not guessed from a sleep.
    const sent = await t.until(/tell me eighty lines/, at);
    await t.until(/╭─ ◆ koder/, sent, 30_000);
    await t.settle(500);
    const mid = new Screen(100, 30);
    mid.write(t.out());
    const midText = mid.text().split("\n");
    const working = midText.findLastIndex((l) => /working|thinking|⠋|⠙|⠹|⠸|⠼|⠴|⠦|⠧|⠇|⠏/.test(l));
    const top = midText.findLastIndex((l) => /^\s*╭─ ◆ koder/.test(l));
    assert.ok(working >= 0 && top > working, `the box is not under the working line:\n${mid.text()}`);
    assert.ok(midText.slice(top).some((l) => /❯ tell me eighty lines/.test(l)), mid.text());
    // Typed while it works: the input line above the box, the cursor back on it after the typed text.
    const before = t.out().length;
    t.send("abc");
    await t.until(/c/, before, 10_000);
    await t.settle(400);
    const typing = new Screen(100, 30);
    typing.write(t.out());
    const rowsNow = typing.text().split("\n");
    assert.match(rowsNow[typing.y] ?? "", /❯ abc$/, typing.text());
    assert.equal(typing.x, (rowsNow[typing.y] ?? "").length, "the cursor after what was typed");
    assert.match(rowsNow[typing.y + 1] ?? "", /^\s*╭─ ◆ koder/, typing.text());
    t.send("\x7f\x7f\x7f");
    await t.settle(300);
    // A draft longer than its row: the box steps aside while the turn works too (Codex).
    const draft = "w".repeat(130);
    t.send(draft);
    await t.settle(800);
    const wrapped = new Screen(100, 30);
    wrapped.write(t.out());
    assert.ok(!/╭─ ◆ koder/.test(wrapped.text().split("\n").slice(wrapped.y - 3).join("\n")), wrapped.text());
    t.send("\x7f".repeat(draft.length));
    await t.settle(500);
    release();
    at = await t.until(/line 80 of the reply/, at, 30_000);
    await t.until(/desk ❯ /, at);
    await t.settle(600);
    const end = new Screen(100, 30);
    end.write(t.out());
    // Every line of the reply is on the screen or in the scrollback, in order, and no box row went into the scrollback.
    const seen = [...end.scrollback, ...end.text().split("\n")].filter((l) => /^.*line \d+ of the reply/.test(l)).map((l) => Number(/line (\d+)/.exec(l)?.[1]));
    assert.deepEqual(seen, Array.from({ length: 80 }, (_, i) => i + 1));
    assert.ok(!end.scrollback.some((l) => /│ project desk ·|❯ tell me eighty lines\s+│/.test(l)), end.scrollback.join("\n"));
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    release();
    s.close();
  }
});

test("the box's message: this conversation's last, never in the shared session, cut before it is measured (Codex)", async () => {
  const { askedNow } = await import("../src/commands.mjs");
  const s: Record<string, unknown> = { context: "c1", lastAsked: { context: "c1", text: "fix it" }, transcript: [] };
  assert.equal(askedNow(s), "fix it");
  // /new or /resume: another conversation on the same session object.
  s.context = "c2";
  assert.equal(askedNow(s), null);
  s.transcript = [{ you: "earlier there" }];
  assert.equal(askedNow(s), "earlier there");
  s.shared = { account: "a", project: "p" };
  assert.equal(askedNow(s), null, "the private message stays out of the shared session");
  delete s.shared;
  s.lastAsked = { context: "c2", text: "x".repeat(500_000) };
  assert.equal(askedNow(s)?.length, 1000);
});

test("every turn the session sends by itself is known by its words, so none of them takes the box's message (Codex)", async () => {
  const { SESSION_OWN_TURNS } = await import("../src/commands.mjs");
  const src = fs.readFileSync(path.join(import.meta.dirname, "..", "src/commands.mjs"), "utf8");
  const labels = [...src.matchAll(/runTurn\w*\([^;\n]*?,\s*"(\([^"]*\))"\)/g)].map((m) => m[1]);
  assert.ok(labels.length >= 4, labels.join(", "));
  for (const l of labels) assert.ok(SESSION_OWN_TURNS.has(l), `${l} is not in SESSION_OWN_TURNS`);
});

test("a screen too short for the box while a turn runs: the plain status rows, not nothing (Codex)", { skip, timeout: 90_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const ev = (e: Record<string, unknown>) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
  const s = await platform(() =>
    stream((write, end) => {
      write(ev({ type: "message_start", message: { id: "m", model: "claude-sonnet-test", usage: { input_tokens: 100, output_tokens: 1 } } }));
      setTimeout(() => {
        write(ev({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }));
        write(ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "ok" } }));
        write(ev({ type: "content_block_stop", index: 0 }));
        write(ev({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 5 } }));
        write(ev({ type: "message_stop" }));
        end();
      }, 2_500);
    }),
  );
  try {
    const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-box", "--url", s.url, "--token", "k"], home, 100, 9);
    const at = await t.until(/desk ❯ /);
    t.send("hi\r");
    await t.settle(1_000);
    t.send("a");
    await t.settle(500);
    const screen = new Screen(100, 9);
    screen.write(t.out().slice(at));
    assert.ok(!/╭─ ◆ koder/.test(screen.text()), screen.text());
    assert.match(screen.text(), /code-box/, screen.text());
    t.send("\x7f");
    await t.until(/desk ❯ /, at + 10, 30_000);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    s.close();
  }
});

test("after --continue or /resume the box shows the person's own last words, not the session's labels (Codex)", async () => {
  const { askedNow } = await import("../src/commands.mjs");
  const s: Record<string, unknown> = { context: "c1", transcript: [{ you: "first ask" }, { you: "(checked the goal once more)" }] };
  assert.equal(askedNow(s), "first ask");
  s.transcript = [{ you: "fix login\n(sent while the agent worked: only the tests)" }];
  assert.equal(askedNow(s), "only the tests");
  s.transcript = [{ you: "mine" }, { you: "Read the message from the other session and answer it." }];
  assert.equal(askedNow(s), "mine");
  s.transcript = [];
  s.recapThen = { you: "(went on toward the goal)" };
  assert.equal(askedNow(s), null);
});

test("a plan with credit shows the credit used, as billing does; its windows only for a plan without (Codex)", async () => {
  const { planField } = await import("../src/code-statusline.mjs");
  const credit = { usd: 400, usedUsd: 28.7, leftUsd: 371.3 };
  assert.equal(planField({ credits: { plan: { name: "Pro" }, allowance: { windows: [], credit } } }), "plan Pro · credit 7% used");
  assert.equal(planField({ credits: { plan: { name: "Pro" }, allowance: { windows: [{ name: "month", usedPct: 15 }], credit } } }), "plan Pro · credit 7% used");
  assert.equal(planField({ credits: { plan: { name: "Pro" }, allowance: { windows: [{ name: "month", usedPct: 15 }] } } }), "plan Pro · month 15% used");
});

test("planField with the wallet: the plan, the credits left (rounded down), each cap holding the credit, and no room said", () => {
  const credit = { usd: 500, usedUsd: 20, leftUsd: 480 };
  const wallet = { totalUsd: 124.009, creditsPerUsd: 100 };
  assert.equal(planField({ credits: { plan: { name: "Pro" }, allowance: { windows: [], credit } } }, wallet), "Pro · 12,400 credits left");
  const week = { name: "week", usedPct: 40, capped: true };
  assert.equal(planField({ credits: { plan: { name: "Pro" }, allowance: { windows: [week, { name: "month", usedPct: 4 }], credit } } }, wallet), "Pro · 12,400 credits left · weekly cap 40%", "the month is the credit's, not a cap");
  assert.equal(planField({ credits: { plan: { name: "Pro" }, allowance: { windows: [{ ...week, usedPct: 100 }], credit, room: false } } }, wallet), "Pro · plan limit reached · 12,400 credits left · weekly cap 100%");
  const paid = { credits: { plan: { name: "Pro" }, allowance: { windows: [{ ...week, usedPct: 100 }], credit, room: false, extraUsage: true } } };
  assert.equal(planField(paid, { ...wallet, payg: true }), "Pro · plan used up · pay as you go · 12,400 credits left · weekly cap 100%", "the wallet will carry on");
  assert.equal(planField(paid, { ...wallet, payg: false }), "Pro · plan limit reached · 12,400 credits left · weekly cap 100%", "the switch is on, but it would not pay (its limit, no money): a stop (Codex)");
  assert.equal(planField(paid, null), "plan Pro · plan used up · credit 4% used · weekly cap 100%", "not known whether it would pay: said as used up only");
  // No rate: dollars. No wallet total (a project-scoped member): the plan alone, as before, with its caps.
  assert.equal(planField({ credits: { plan: { name: "Pro" }, allowance: { windows: [], credit } } }, { totalUsd: 12.5, creditsPerUsd: null }), "Pro · $12.50 left");
  assert.equal(planField({ credits: { plan: { name: "Pro" }, allowance: { windows: [week], credit } } }, { creditsPerUsd: 100 }), "plan Pro · credit 4% used · weekly cap 40%");
  // An account on its wallet alone.
  assert.equal(planField({}, wallet), "12,400 credits left");
  assert.equal(planField({}, null), null);
  assert.equal(planField({}, { ...wallet, paygOff: true }), "pay as you go off · 12,400 credits left", "the wallet alone, nothing paid runs (Codex)");
  assert.equal(planField({}, { ...wallet, walletOnly: true, payg: false }), "limit reached · 12,400 credits left", "the wallet alone at its monthly limit (Codex)");
  assert.equal(planField({}, { ...wallet, walletOnly: true, payg: true }), "12,400 credits left");
  // A plan with no credit set: its own windows, not caps.
  assert.equal(planField({ credits: { plan: { name: "Pro" }, allowance: { windows: [{ name: "month", usedPct: 42 }] } } }, wallet), "Pro · 12,400 credits left · month 42%");
});

test("the box's message is kept with each turn and with a left conversation's recap, so --continue and /resume show it as it was (Codex)", async () => {
  const { askedNow, recapSnapOf, cleanRecapSnap } = await import("../src/commands.mjs");
  const long = "a".repeat(400);
  const transcript = [{ where: "local", you: `x\n(sent while the agent worked: ${long} · only the tests)`, asked: "only the tests", agent: "done" }];
  assert.equal(askedNow({ context: "c", transcript }), "only the tests");
  const snap = cleanRecapSnap(JSON.parse(JSON.stringify(recapSnapOf({ context: "c", transcript }))), "c");
  assert.equal(snap?.asked, "only the tests");
  assert.equal(askedNow({ context: "c", transcript: [], recapThen: { you: snap?.you, asked: snap?.asked } }), "only the tests");
  // Live first: the transcript is not read while the session knows it.
  assert.equal(askedNow({ context: "c", lastAsked: { context: "c", text: "now" }, transcript }), "now");
});

test("after --continue a turn the session starts by itself keeps the restored message with it (Codex)", async () => {
  const { askedNow, recapSnapOf } = await import("../src/commands.mjs");
  // As runTurnOnce files the turn: the message in effect is the restored one, so the snapshot still has it.
  const s: Record<string, unknown> = { context: "c", transcript: [{ where: "local", you: "make it faster", agent: "done" }] };
  const asked = askedNow(s);
  (s.transcript as unknown[]).push({ where: "local", you: "(checked the goal once more)", agent: "met", asked });
  assert.equal(recapSnapOf(s)?.asked, "make it faster");
});

test("a full box at 80 columns still shows the session's id, its return address (Codex)", async () => {
  const { boxLayout } = await import("../src/code-statusline.mjs");
  // The order sessionBoxRows gives: project, conversation, id, plan, then the rest.
  const fields = ["project desk", "fix the login page so it remembers the email", "code-ab12cd", "plan Pro · credit 7% used", "claude-sonnet-test", "effort high", "12.3k tokens", "cache 5m left", "this computer", "$1.23 spent", "someone@example.com"];
  const rows = boxLayout({ title: "◆ koder", fields, asked: "hi", cols: 80 });
  assert.ok(rows.some((r: { body?: string }) => (r.body ?? "").includes("code-ab12cd")), rows.map((r: { text: string }) => r.text).join("\n"));
});

test("an older transcript that ends in an automatic turn still files the person's message with its recap (Codex)", async () => {
  const { recapSnapOf } = await import("../src/commands.mjs");
  const s = { context: "c", transcript: [{ where: "local", you: "make it faster", agent: "on it" }, { where: "local", you: "(went on toward the goal)", agent: "done" }] };
  assert.equal(recapSnapOf(s)?.asked, "make it faster");
});

test("a full box at 80 columns shows what the session cost before the model and the cache (Codex)", async () => {
  const { sessionBoxRows } = await import("../src/commands.mjs");
  const fields = ["fix the login page so it remembers the email", "code-ab12cd", "claude-sonnet-test", "effort high", "12.3k tokens", "cache 5m left", "88% cached", "this computer", "this request: koder $0.12 · Claude Code $0.40", "session: koder $1.23 · Claude Code $4.10"];
  const rows: string[] = sessionBoxRows({ ws: "desk", context: "code-ab12cd", planUse: "plan Pro · credit 7% used" }, { cols: 80, rows: 40, fields });
  const text = rows.join("\n").replace(/\x1b\[[0-9;]*m/g, "");
  assert.match(text, /session: koder \$1\.23/, text);
  assert.match(text, /code-ab12cd/, text);
});

test("a long first message as the conversation's name still leaves the session's cost in a full box at 80 columns (Codex)", async () => {
  const { sessionBoxRows } = await import("../src/commands.mjs");
  const label = "please make the login page remember the email the person typed last time they came";
  const fields = [label, "code-ab12cd", "claude-sonnet-test", "effort high", "12.3k tokens", "cache 5m left", "this computer", "session: koder $1.23 · Claude Code $4.10"];
  const rows: string[] = sessionBoxRows({ ws: "desk", context: "code-ab12cd", planUse: "plan Pro · credit 7% used" }, { cols: 80, rows: 40, fields });
  const text = rows.join("\n").replace(/\x1b\[[0-9;]*m/g, "");
  assert.match(text, /session: koder \$1\.23/, text);
});

test("the session's own turns are known by their origin; a person's words that read like one are kept as theirs (Codex)", async () => {
  const { askedNow } = await import("../src/commands.mjs");
  // A person typed exactly a label: the turn is filed with it as its message.
  assert.equal(askedNow({ context: "c", transcript: [{ you: "(went on toward the goal)", asked: "(went on toward the goal)" }] }), "(went on toward the goal)");
  // The session's own turn, whatever its words: passed over.
  assert.equal(askedNow({ context: "c", transcript: [{ you: "make it faster" }, { you: "anything at all", own: true }] }), "make it faster");
  // The label alone pulls nothing in the source: every call goes through the origin marker.
  const src = fs.readFileSync(path.join(import.meta.dirname, "..", "src/commands.mjs"), "utf8");
  const calls = [...src.matchAll(/(\S+)\s+(runTurn\w*)\([^;\n]*?,\s*"\([^"]*\)"\)/g)];
  assert.ok(calls.length >= 4, `found ${calls.length}`);
  for (const m of calls) assert.equal(m[1], "=>", `not inside sessionsOwn: ${m[0].slice(0, 80)}`);
});

test("the id is taken from its slot, never by its text: a shared session's 'cloud' stays (Codex)", async () => {
  const { sessionBoxRows } = await import("../src/commands.mjs");
  const rows: string[] = sessionBoxRows({ ws: "desk", context: "cloud", shared: { account: "a", project: "p" } }, { cols: 120, rows: 40, fields: ["shared · a/p", "claude-sonnet-test", "cloud"] });
  assert.match(rows.join("\n").replace(/\x1b\[[0-9;]*m/g, ""), /claude-sonnet-test · cloud/);
});
