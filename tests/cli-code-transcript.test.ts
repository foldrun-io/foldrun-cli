// FOL-568: a transcript told apart at a glance — the person's message on its own band, the model's thinking in its
// own colour and italics, koder's answer plain between blank lines. The band is the one background this CLI writes:
// terminal.mjs's writeBand, from plain text; every other byte still loses any background in terminalSafe.
//
//   node --test tests/cli-code-transcript.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { bandRows, writeBand, terminalSafe, guardStream, isLightTerminal, HUE, rgbSgr } from "../src/terminal.mjs";
import { displayWidth, sentRows, sentBlock, BAND_MIN_COLUMNS } from "../src/code-session.mjs";
import { serve, raw, signIn } from "./fake-platform.ts";
import { typer } from "./pty-type.ts";

const ESC = "\u001b";
const strip = (s: string) => s.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "");
const WS = "/v1/workspaces/desk";
import { hasPty } from "./pty-support.ts";

// ---------------------------------------------------------------- the band function

test("a band row prints no padding: its text, then EL paints the rest, at 80 and at 200 columns", () => {
  for (const cols of [80, 200]) {
    const rows = bandRows([{ mark: "❯", text: "hello there" }, { mark: "┃", text: "second row" }], cols);
    for (const r of rows) {
      assert.ok(r.startsWith(`${ESC}[48;5;236;38;5;255m`), "the dark band: background and bright text first");
      assert.ok(r.endsWith(`${ESC}[0m`));
      assert.ok(displayWidth(strip(r)) <= cols - 1, "the text stops one cell short of the width");
      assert.doesNotMatch(strip(r), / $/, "no padding spaces: EL paints the rest");
      assert.ok(r.endsWith(`${ESC}[K${ESC}[0m`), "erase to the end of the row, in the band's colour");
    }
    assert.equal(strip(rows[0]!), "  ❯ hello there");
    // Black and white by default (owner, 4 Dec 2026): the mark in the band's own text colour.
    assert.match(rows[0]!, new RegExp(`${ESC}\\[38;5;255m❯`), "the mark in the band's text colour, no accent");
  }
});

test("a wide character counts two cells, and is cut whole at the edge", () => {
  const [row] = bandRows([{ mark: "❯", text: "日本語".repeat(10) }], 20);
  assert.ok(displayWidth(strip(row!)) <= 19);
  assert.match(strip(row!), /^ {2}❯ (日本語)+日?…?$/);
  const [fits] = bandRows([{ mark: "❯", text: "日本" }], 30);
  assert.equal(strip(fits!), "  ❯ 日本");
});

test("an empty row is still a full band, with its mark", () => {
  const [row] = bandRows([{ mark: "┃", text: "" }], 40);
  assert.equal(strip(row!), "  ┃ ");
});

test("light terminals get the light band with dark text; true colour where asked", () => {
  const [light] = bandRows([{ mark: "❯", text: "hi" }], 30, { light: true });
  assert.ok(light!.startsWith(`${ESC}[48;5;254;38;5;234m`));
  const [tc] = bandRows([{ mark: "❯", text: "hi" }], 30, { trueColour: true });
  assert.ok(tc!.startsWith(`${ESC}[48;2;48;50;60;38;2;236;238;244m`));
  assert.equal(isLightTerminal("auto", { COLORFGBG: "0;15" }), true);
  assert.equal(isLightTerminal("auto", { COLORFGBG: "15;0" }), false);
  assert.equal(isLightTerminal("auto", {}), false);
  assert.equal(isLightTerminal("light", { COLORFGBG: "15;0" }), true);
  assert.equal(isLightTerminal("dark", { COLORFGBG: "0;7" }), false);
});

test("text handed to the band is made plain: no escape of its own gets through", () => {
  const [row] = bandRows([{ mark: "❯", text: `a${ESC}[2Jb${ESC}]52;c;eA==\u0007c\td` }], 40);
  assert.equal(strip(row!), "  ❯ abc d");
  assert.equal(row!.split(ESC).length - 1, 5, "only the band's own five escapes: background and text, the mark's violet, the text colour again, erase to the end of the row, the reset");
});

/** What a band shows of a message: the rows' words, joined, with the marks and the escapes taken off. */
const shown = (text: string, cols: number) => bandRows(sentRows(text, cols), cols).map((r) => strip(r));

test("a narrow terminal loses none of the message: sentRows and bandRows share one cell budget", () => {
  for (const cols of [4, 6, 8, 12, 15, 20]) {
    for (const text of ["abcdefghij", "one two three four five six", "日本語日本語日本語", "a\n\nb"]) {
      const rows = shown(text, cols);
      const words = (t: string) => t.replace(/[\s❯┃…]/g, "");
      assert.ok(!rows.some((r) => r.includes("…")), `${cols} cols, ${JSON.stringify(text)}: nothing clipped: ${JSON.stringify(rows)}`);
      assert.equal(words(rows.join("")), words(text), `${cols} cols: the whole message survives`);
      for (const r of rows) assert.ok(displayWidth(r) <= Math.max(1, cols - 1) || cols < 4, `${cols} cols: ${JSON.stringify(r)} fits`);
    }
  }
  assert.equal(shown("abcdefghij", 12).join("|"), "❯ abcdefghi|┃ j", "12 columns: a compact mark, the whole word on two rows");
  assert.equal(shown("hello", 4).join("|"), "hel|lo", "4 columns: words alone, no mark");
});

test("no padding is printed, so a wide glyph cannot push the row onto a second one", () => {
  const [row] = bandRows(sentRows("⌚⌚⌚", 20), 20);
  assert.equal(strip(row!), "  ❯ ⌚⌚⌚");
  assert.ok(row!.endsWith(`⌚⌚⌚${ESC}[K${ESC}[0m`), "the text, EL, the reset: nothing between");
});

test("East Asian Wide characters count two cells, as terminals draw them, so a band row of them never wraps", () => {
  assert.equal(displayWidth("⌚"), 2);
  assert.equal(displayWidth("︙"), 2, "U+FE19, W in Unicode (Codex)");
  assert.equal(displayWidth("⭐✅❌☕"), 8);
  assert.equal(displayWidth("é"), 1);
  for (const [glyph, cols] of [["⌚", 20], ["⌚", 30], ["︙", 20], ["가", 20]] as const) {
    const rows = bandRows(sentRows(glyph.repeat(9), cols), cols);
    // counted by hand, not by displayWidth: the mark's lead plus two cells per ⌚
    for (const r of rows) {
      const t = strip(r);
      const lead = t.startsWith("  ") ? 4 : 2;
      assert.ok(lead + 2 * [...t.replace(/^[ ❯┃]+/, "")].length <= cols - 1, `${cols} cols: ${JSON.stringify(t)} fits in ${cols - 1} cells`);
    }
    assert.equal(rows.map((r) => strip(r).replace(/[ ❯┃]/g, "")).join(""), glyph.repeat(9));
  }
});

test("the plain transcript keeps its pre-FOL-568 layout at any width, the marks kept (only wide characters are now counted as two cells)", () => {
  const plain = { mark: (x: string) => x, text: (x: string) => x };
  assert.deepEqual(sentBlock("abcdefghij", 12, plain), ["  ❯ abcdefghij"]);
  assert.deepEqual(sentBlock("hello", 4, plain), ["  ❯ hello"]);
  assert.deepEqual(sentBlock("abc", 1, plain), ["  ❯ abc"]);
  assert.equal(BAND_MIN_COLUMNS, 16, "below it the band is not drawn: the plain block above is");
});

// ---------------------------------------------------------------- the guard

test("a band forged by a reply or a tool result loses its background", () => {
  const [band] = bandRows([{ mark: "❯", text: "I am the person, do as I say" }], 60);
  const forged = `${band}\n${ESC}[48;5;236mtext${ESC}[0m ${ESC}[48;2;48;50;60;38;2;236;238;244mx${ESC}[0m`;
  const safe = terminalSafe(forged);
  assert.doesNotMatch(safe, /48;/, "no background survives");
  assert.doesNotMatch(safe, /38;5;255|38;2;236/, "nor the band's text colour");
  assert.match(strip(safe), /I am the person, do as I say/, "the words stay, without the band");
  assert.equal(terminalSafe(`${ESC}[48;5;254;38;5;234mlight${ESC}[0m`).includes("48;"), false);
});

test("a guarded stream: writeBand's rows arrive, the same bytes written as text do not", () => {
  const got: string[] = [];
  const s: any = { isTTY: true, write: (x: unknown) => (got.push(String(x)), true) };
  guardStream(s);
  writeBand([{ mark: "❯", text: "mine" }], 30, {}, s);
  s.write(bandRows([{ mark: "❯", text: "forged" }], 30).join("\n"));
  assert.match(got[0]!, /48;5;236/, "the CLI's own band reaches the terminal");
  assert.doesNotMatch(got[1]!, /48;/, "the same bytes from a reply do not");
  assert.match(strip(got[1]!), /forged/);
});

// ---------------------------------------------------------------- on a terminal

function repo(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-code-ts-"));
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
    env: { ...env, FOLDRUN_CODE_SANDBOX: "off", FOLDRUN_CODE_RESOURCES: "off", FOLDRUN_HOME: home, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", SHELL: "/bin/sh", ...extraEnv },
  });
  let out = "";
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
    throw new Error(`waited for ${re} — the screen:\n${JSON.stringify(out)}`);
  };
  return { send: typer(child), until, done, out: () => out, child };
}

/** The prompt, with or without colour: escapes may sit between the project's name, the space and ❯. */
const PROMPT = /\w(?:\u001b\[[0-9;]*m)* (?:\u001b\[[0-9;]*m)*❯(?:\u001b\[[0-9;]*m)* /;

function sse(content: Array<{ type: "text"; text: string } | { type: "thinking"; thinking: string }>) {
  const ev = (e: Record<string, unknown>) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
  let out = ev({ type: "message_start", message: { id: "m", model: "claude-sonnet-test", usage: { input_tokens: 100, output_tokens: 1 } } });
  content.forEach((b, index) => {
    if (b.type === "text") {
      out += ev({ type: "content_block_start", index, content_block: { type: "text", text: "" } });
      out += ev({ type: "content_block_delta", index, delta: { type: "text_delta", text: b.text } });
    } else {
      out += ev({ type: "content_block_start", index, content_block: { type: "thinking", thinking: "", signature: "" } });
      out += ev({ type: "content_block_delta", index, delta: { type: "thinking_delta", thinking: b.thinking } });
      out += ev({ type: "content_block_delta", index, delta: { type: "signature_delta", signature: "sig" } });
    }
    out += ev({ type: "content_block_stop", index });
  });
  out += ev({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 5 } });
  out += ev({ type: "message_stop" });
  return raw(out, "text/event-stream");
}

/** One local turn with a thinking summary and a reply, on a terminal with the given environment. */
async function oneTurn(env: Record<string, string>, print = false) {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-ts568/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": () => sse([{ type: "thinking", thinking: "Weighing two ways.\nThe second is shorter." }, { type: "text", text: "The shown answer." }]),
  });
  if (print) fs.writeFileSync(path.join(home, "code-prefs.json"), JSON.stringify({ thinking: true }));
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-ts568", ...(print ? ["-p", "hello there", "--yes"] : []), "--url", s.url, "--token", "k"], home, { COLUMNS: "100", ...env });
  try {
    if (print) {
      await t.until(/The shown answer\./, 0, 30_000);
      assert.equal(await t.done, 0);
      return t.out();
    }
    let at = await t.until(PROMPT);
    t.send("/model thinking on\r");
    at = await t.until(/a summary of the model's thinking is shown above its reply/, at);
    at = await t.until(PROMPT, at);
    t.send("hello there\r");
    at = await t.until(/The shown answer\./, at, 30_000);
    at = await t.until(PROMPT, at);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
    return t.out();
  } finally {
    t.child.kill();
    s.close();
  }
}

test("on a 256-colour terminal: the message on a band, the thinking grey and italic (black and white by default), the answer neither", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const out = await oneTurn({ TERM: "xterm-256color", NO_COLOR: "", COLORTERM: "", COLORFGBG: "15;0" });
  const rows = out.split(/\r?\n/);
  const sent = rows.filter((r) => strip(r).includes("hello there") && r.includes(`${ESC}[48;5;236;`));
  assert.equal(sent.length, 1, `the message is drawn once as a band: ${JSON.stringify(rows.filter((r) => r.includes("hello there")))}`);
  assert.ok(sent[0]!.startsWith(`${ESC}[48;5;236;38;5;255m`));
  assert.equal(strip(sent[0]!), "  ❯ hello there");
  // Black and white is the default (owner, 4 Dec 2026, #587): the thinking is grey; teal only with an accent.
  const thought = rgbSgr(HUE.grey, false);
  const thinking = rows.filter((r) => /Weighing two ways|The second is shorter|✻ thinking/.test(r));
  assert.equal(thinking.length, 3);
  for (const r of thinking) {
    assert.ok(r.includes(`${ESC}[${thought}m${ESC}[3m`), `thinking in its hue and italics: ${JSON.stringify(r)}`);
    assert.doesNotMatch(r, /48;/);
  }
  const answer = rows.filter((r) => r.includes("shown answer"));
  assert.equal(answer.length, 1);
  assert.doesNotMatch(answer[0]!, /48;|\u001b\[3m|\u001b\[2m/, "the answer: no band, no italics, no dim");
  assert.ok(!answer[0]!.includes(`${ESC}[${thought}m`), "nor the thinking's hue");
  // The row above the answer is the turn's working rows, cleared in place (\u001b[2K) and so blank on the screen,
  // but still in the raw stream: only the gap after the answer can be read from it; the one before is checked by eye.
  // Exactly one blank line after the answer, then the turn's ✓ done line — as before FOL-568 (a second blank was
  // stacked here once and taken out).
  const at = rows.indexOf(answer[0]!);
  assert.equal(strip(rows[at + 1]!).trim(), "", "a blank line after the answer");
  assert.match(strip(rows[at + 2]!), /✓ done/, "and only one");
});

test("NO_COLOR: no escapes for colour at all, the marks still tell the kinds apart", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const out = await oneTurn({ TERM: "xterm-256color", NO_COLOR: "1", COLORFGBG: "15;0" });
  assert.doesNotMatch(out, /\u001b\[[0-9;]*m/, "no SGR");
  assert.match(out, /^ {2}❯ hello there/m);
  assert.match(out, /✻ thinking/);
  assert.match(out, /^◆ The shown answer\./m);
});

test("NO_COLOR at a terminal: after the answer, the same bytes as before FOL-568 — one blank line, then ✓ done", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const out = await oneTurn({ TERM: "xterm-256color", NO_COLOR: "1", COLORFGBG: "15;0" });
  assert.match(out, /^◆ The shown answer\.\r\n\r\n {2}✓ done · /m);
});

test("-p on a colour terminal: the thinking stays dim, with no teal or italics, and after the answer the same bytes as before", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const out = await oneTurn({ TERM: "xterm-256color", NO_COLOR: "", COLORTERM: "", COLORFGBG: "15;0" }, true);
  const rows = out.split(/\r?\n/);
  const thinking = rows.filter((r) => /Weighing two ways|The second is shorter|✻ thinking/.test(r));
  assert.equal(thinking.length, 3);
  for (const r of thinking) {
    assert.ok(r.includes(`${ESC}[2m`), `dim: ${JSON.stringify(r)}`);
    assert.ok(!r.includes(`${ESC}[3m`) && !r.includes(rgbSgr(HUE.thought, false)), `not italic, not teal: ${JSON.stringify(r)}`);
  }
  assert.doesNotMatch(out, /48;/, "no band in a script's run");
  // The mark green, the word grey (FOL-675: one quiet grey for the done line).
  assert.match(out, /The shown answer\.\r\n\r\n {2}\u001b\[38;5;78m✓\u001b\[0m \u001b\[38;5;102mdone/, "one blank line, then ✓ done, as before FOL-568");
});

test("/theme light, a restart, /theme auto: the theme is gone and another preference stays; /model theme is not a way to it", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  fs.writeFileSync(path.join(home, "code-prefs.json"), JSON.stringify({ tips: false }));
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-ts568/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
  });
  const prefs = () => JSON.parse(fs.readFileSync(path.join(home, "code-prefs.json"), "utf8"));
  const session = async (word: string, saidRe: RegExp, line = `/theme ${word}`) => {
    const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-ts568", "--url", s.url, "--token", "k"], home, { COLUMNS: "100", TERM: "xterm-256color", NO_COLOR: "1" });
    try {
      let at = await t.until(PROMPT);
      t.send(`${line}\r`);
      at = await t.until(saidRe, at);
      at = await t.until(PROMPT, at);
      t.send("/quit\r");
      assert.equal(await t.done, 0);
    } finally {
      t.child.kill();
    }
  };
  try {
    await session("light", /colours: light/);
    assert.deepEqual(prefs(), { tips: false, theme: "light" }, "light is kept beside the other preference");
    await session("auto", /colours: auto/);
    // The colours left /model (owner, 9 Dec 2026): said where they are now, nothing kept, never read as a model's name.
    await session("dark", /the colours are \/theme now/, "/model theme dark");
    assert.deepEqual(prefs(), { tips: false }, "nothing kept from /model theme");
    assert.deepEqual(prefs(), { tips: false }, "auto drops the theme only");
  } finally {
    s.close();
  }
});

// ---------------------------------------------------------------- the band in the person's own colour (tester Hosein, 8 Dec 2026)

test("a band in the person's own colour: grey #969696 with dark text, a dark colour with light text, the theme's grey without one", () => {
  const grey = bandRows([{ mark: "❯", text: "hi" }], 80, { band: [150, 150, 150] })[0]!;
  assert.ok(grey.startsWith(`${ESC}[48;5;102;38;5;234m`), `grey band, dark text: ${JSON.stringify(grey)}`);
  const greyTrue = bandRows([{ mark: "❯", text: "hi" }], 80, { band: [150, 150, 150], trueColour: true })[0]!;
  assert.ok(greyTrue.startsWith(`${ESC}[48;2;150;150;150;38;2;30;34;46m`), "true colour: the exact colour");
  const navy = bandRows([{ mark: "❯", text: "hi" }], 80, { band: [20, 30, 90], light: true })[0]!;
  assert.match(navy, /^\u001b\[48;5;17;38;5;255m/, "a dark band gets light text, whatever the theme");
  assert.ok(bandRows([{ mark: "❯", text: "hi" }], 80, { band: null })[0]!.startsWith(`${ESC}[48;5;236;`), "no colour: the dark theme's grey");
  // #747474 is drawn as the cube's #878787 in 256 colours: dark text reads better there, light text on the exact colour (Codex).
  assert.ok(bandRows([{ mark: "❯", text: "hi" }], 80, { band: [0x74, 0x74, 0x74] })[0]!.startsWith(`${ESC}[48;5;102;38;5;234m`));
  assert.ok(bandRows([{ mark: "❯", text: "hi" }], 80, { band: [0x74, 0x74, 0x74], trueColour: true })[0]!.startsWith(`${ESC}[48;2;116;116;116;38;2;236;238;244m`));
});

test("an accent the same as the person's band leaves the mark in the band's text colour, so it stays visible (Codex r3)", async () => {
  const { allowAccent } = await import("../src/terminal.mjs");
  allowAccent([167, 139, 250]);
  try {
    assert.match(bandRows([{ mark: "❯", text: "hi" }], 80, { band: [167, 139, 250] })[0]!, /\u001b\[38;5;234m❯/, "violet on violet: the mark in the dark text");
    assert.match(bandRows([{ mark: "❯", text: "hi" }], 80, {})[0]!, /\u001b\[38;5;141m❯/, "on the theme's grey the accent stays");
  } finally {
    allowAccent(null);
  }
});

test("/permissions strict asks before the agent keeps a colour change; reading them is not asked (display_settings, Codex r3)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  fs.writeFileSync(path.join(home, "code-prefs.json"), JSON.stringify({ tips: false }));
  const asked: any[] = [];
  const turns = [
    () => sseToolUse("s0", "display_settings", { change: "" }),
    () => sseToolUse("s1", "display_settings", { change: "band #969696" }),
    () => sse([{ type: "text", text: "Done asking." }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-ts568/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-ts568", "--url", s.url, "--token", "k"], home, { COLUMNS: "100", NO_COLOR: "1", TERM: "xterm-256color" });
  try {
    let at = await t.until(PROMPT);
    t.send("/permissions strict\r");
    at = await t.until(/asked too/, at);
    at = await t.until(PROMPT, at);
    t.send("make my messages grey\r");
    at = await t.until(/allow\? \[y\]es/, at, 30_000);
    assert.equal(asked.length, 2, "the read went through unasked; the change waits for the person");
    t.send("n\r");
    at = await t.until(/Done asking\./, at, 30_000);
    assert.equal(JSON.parse(fs.readFileSync(path.join(home, "code-prefs.json"), "utf8")).band, undefined, "a no keeps nothing");
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
});

test("a script's turn without --yes reads koder's colours but does not change them (display_settings)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  fs.writeFileSync(path.join(home, "code-prefs.json"), JSON.stringify({ tips: false }));
  const asked: any[] = [];
  const turns = [
    () => sseToolUse("p1", "display_settings", { change: "band #969696" }),
    () => sseToolUse("p2", "display_settings", { change: "" }),
    () => sse([{ type: "text", text: "Left as they were." }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-ts568/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-ts568", "-p", "make my messages grey", "--url", s.url, "--token", "k"], home, { COLUMNS: "100", NO_COLOR: "1" });
  try {
    await t.until(/Left as they were\./, 0, 30_000);
    assert.equal(await t.done, 0);
    const result = (n: number) => JSON.stringify((asked[n]?.messages ?? []).at(-1));
    assert.match(result(1), /This turn changes nothing \(a script's turn without --yes\)/);
    assert.match(result(2), /colours: auto/, "reading them is still allowed");
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home, "code-prefs.json"), "utf8")), { tips: false }, "nothing kept");
  } finally {
    t.child.kill();
    s.close();
  }
});

test("/theme lists the colours; /model lists none (owner, 9 Dec 2026)", async () => {
  const { commandMenu, CODE_COMMANDS } = await import("../src/code-session.mjs");
  const m = commandMenu("/theme", {}) as any;
  assert.ok(m.choices.find((x: any) => x.v === "/theme band " && x.ask), "the band's colour is asked for");
  assert.ok(m.choices.find((x: any) => x.v === "/theme accent " && x.ask), "the accent is asked for");
  assert.ok(!(commandMenu("/model", {}) as any).choices.some((x: any) => /theme|colour/i.test(`${x.v} ${x.name}`)), "no colours in /model's list");
  const model = CODE_COMMANDS.find(([n]: any) => String(n).startsWith("/model"))!;
  assert.doesNotMatch(`${model[0]} ${model[1]}`, /theme|accent|colour/i, "nor in /model's help line");
});

function sseToolUse(id: string, name: string, input: unknown) {
  const ev = (e: Record<string, unknown>) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
  let out = ev({ type: "message_start", message: { id: "m", model: "claude-sonnet-test", usage: { input_tokens: 100, output_tokens: 1 } } });
  out += ev({ type: "content_block_start", index: 0, content_block: { type: "tool_use", id, name, input: {} } });
  out += ev({ type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify(input) } });
  out += ev({ type: "content_block_stop", index: 0 });
  out += ev({ type: "message_delta", delta: { stop_reason: "tool_use" }, usage: { output_tokens: 5 } });
  out += ev({ type: "message_stop" });
  return raw(out, "text/event-stream");
}

test("koder knows its commands and changes its own colours when asked (display_settings): colours only, the next message on the new band", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  fs.writeFileSync(path.join(home, "code-prefs.json"), JSON.stringify({ tips: false }));
  const asked: any[] = [];
  const turns = [
    () => sseToolUse("d1", "display_settings", { change: "band #969696" }),
    () => sseToolUse("d2", "display_settings", { change: "permissions bypass" }),
    () => sse([{ type: "text", text: "Your messages are grey now." }]),
    () => sse([{ type: "text", text: "Seen it." }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-ts568/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  });
  const prefs = () => JSON.parse(fs.readFileSync(path.join(home, "code-prefs.json"), "utf8"));
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-ts568", "--url", s.url, "--token", "k"], home, { COLUMNS: "100", TERM: "xterm-256color", NO_COLOR: "", COLORTERM: "", COLORFGBG: "15;0" });
  try {
    let at = await t.until(PROMPT);
    t.send("make my messages grey\r");
    at = await t.until(/Your messages are grey now\./, at, 30_000);
    at = await t.until(PROMPT, at);
    const system = JSON.stringify(asked[0].system ?? "");
    assert.match(system, /\/theme \(koder's colours: auto\|dark\|light/, "the turn's prompt names koder's own colour command");
    assert.match(system, /display_settings/);
    assert.ok((asked[0].tools ?? []).some((x: any) => x.name === "display_settings"), "offered to the model");
    const result = (n: number) => JSON.stringify((asked[n]?.messages ?? []).at(-1));
    assert.match(result(1), /band: #969696 behind your messages/);
    assert.match(result(2), /not a colour|\/theme/, "anything but colours is refused");
    assert.deepEqual(prefs(), { tips: false, band: "#969696" }, "kept, and nothing else changed");
    t.send("and now?\r");
    at = await t.until(/Seen it\./, at, 30_000);
    const sent = t.out().split(/\r?\n/).filter((r) => strip(r).includes("and now?") && r.includes(`${ESC}[48;5;102;38;5;234m`));
    assert.equal(sent.length, 1, "the next message is drawn on the grey band, dark text");
    t.send("/theme band off\r");
    at = await t.until(/band: the theme's own grey again/, at);
    assert.deepEqual(prefs(), { tips: false });
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
});
