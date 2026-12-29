// koder streams its reply (owner, 5 Dec 2026: "it should stream"): each line is drawn, formatted, when it is whole,
// not the whole reply at the turn's end. replyStream is the drawing; the terminal tests hold the model's answer
// half sent and look at the screen.
//
//   CI=1 node --test tests/cli-code-stream.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { replyStream, formatAnswer, formatReply } from "../src/code-session.mjs";
import { serve, stream, signIn } from "./fake-platform.ts";
import { hasPty } from "./pty-support.ts";
import { typer } from "./pty-type.ts";

const id = (x: string) => x;
const STYLE = { bold: id, cyan: id, dim: id, mark: id, answer: id };
const draw = (t: string, first: boolean) => (first ? formatAnswer(t, 80, STYLE) : formatReply(t, 80, STYLE));

const MD = "\n\nHello **there**, a paragraph long enough to say something.\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |\n\nThen code:\n\n```js\nconst x = 1;\n\nconst y = 2;\n```\n\n## Heading\n\nDone.\n\n";

test("streamed in pieces of any size, the reply looks exactly as it does drawn whole", () => {
  const whole = `\n${formatAnswer(MD.trim(), 80, STYLE)}`;
  for (const size of [1, 2, 3, 5, 7, 11, 64, 10_000]) {
    const r = replyStream(draw);
    const out: string[] = [];
    for (let i = 0; i < MD.length; i += size) out.push(...r.push(MD.slice(i, i + size)));
    out.push(...r.end());
    assert.equal(out.join("\n"), whole, `pieces of ${size}`);
    assert.equal(r.shown, true);
    assert.equal(r.text, MD);
  }
});

test("a line is drawn when its newline comes; blank lines, a table and a fence just opened wait", () => {
  const r = replyStream(draw);
  assert.deepEqual(r.push("First line"), [], "not whole yet");
  assert.deepEqual(r.push(" goes on.\n"), ["\n◆ First line goes on."], "the first piece starts the answer: a blank line, then ◆");
  assert.deepEqual(r.push("\n\n"), [], "blank lines wait for what follows them");
  assert.deepEqual(r.push("| a | b |\n|---|---|\n| 1 | 2 |\n"), [], "a table waits for its last row");
  const table = r.push("After.\n");
  assert.equal(table.length, 1);
  assert.equal(table[0], "\n  a │ b\n  ──┼──\n  1 │ 2\n  After.", "one blank line before it (two in a row are one, as drawn whole), the table, the line after");
  assert.deepEqual(r.push("\n```sh\n"), [], "an opened fence waits for its first line");
  assert.deepEqual(r.push("ls -la\n"), ["\n  │ ls -la"]);
  assert.deepEqual(r.push("```\n"), [], "a closing fence draws nothing");
  assert.deepEqual(r.push("Last"), []);
  assert.deepEqual(r.end(), ["  Last"], "at the end the last part is drawn");
  assert.deepEqual(r.end(), [], "and only once");
});

test("blank lines before the first words and after the last are dropped; empty text draws nothing", () => {
  const r = replyStream(draw);
  assert.deepEqual(r.push("\n\n\n"), []);
  assert.deepEqual(r.end(), []);
  assert.equal(r.shown, false);
  const t = replyStream(draw);
  assert.deepEqual([...t.push("\n\nHi.\n\n\n"), ...t.end()], ["\n◆ Hi."]);
});

test("words that go on a reply already begun carry no second ◆", () => {
  const r = replyStream(draw, false);
  assert.deepEqual(r.push("After the search.\n"), ["\n  After the search."]);
});

// ---------------------------------------------------------------- on a terminal

const ESC_RE = /\u001b\[[0-9;?]*[A-Za-z]/g;
const WS = "/v1/projects/desk";
const PROMPT = /\w(?:\u001b\[[0-9;]*m)* (?:\u001b\[[0-9;]*m)*❯(?:\u001b\[[0-9;]*m)* /;
const ev = (e: Record<string, unknown>) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
const start = ev({ type: "message_start", message: { id: "m", model: "claude-sonnet-test", usage: { input_tokens: 100, output_tokens: 1 } } });
const stop = (reason: string) => ev({ type: "message_delta", delta: { stop_reason: reason }, usage: { output_tokens: 5 } }) + ev({ type: "message_stop" });

function repo(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-code-stream-"));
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
  const child = spawn("python3", ["-c", "import pty,sys; sys.exit(pty.spawn(sys.argv[1:]) >> 8)", process.env.KODER_RUNTIME || process.execPath, cli, ...args], {
    env: { ...env, FOLDRUN_CODE_SANDBOX: "off", FOLDRUN_CODE_CLOUD_AT_MEMORY: "0", FOLDRUN_CODE_RESOURCES: "off", FOLDRUN_HOME: home, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", SHELL: "/bin/sh", ...extraEnv },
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

async function session(messages: () => unknown, run: (t: ReturnType<typeof onTerminal>) => Promise<void>) {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-stream/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": messages,
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-stream", "--url", s.url, "--token", "k"], home, { COLUMNS: "100", TERM: "xterm-256color", NO_COLOR: "1" });
  try {
    await run(t);
  } finally {
    t.child.kill();
    s.close();
  }
}

test("the first paragraph is on the screen while the model is still writing the rest", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  let release = () => {};
  const rest = new Promise<void>((r) => (release = r));
  let restSent = false;
  await session(
    () =>
      stream((write, end) => {
        write(start + ev({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }));
        write(ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "The first paragraph, sent at once.\n\n" } }));
        void rest.then(() => {
          restSent = true;
          write(ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "The second paragraph, sent later." } }));
          write(ev({ type: "content_block_stop", index: 0 }) + stop("end_turn"));
          end();
        });
      }),
    async (t) => {
      let at = await t.until(PROMPT);
      t.send("hello\r");
      at = await t.until(/◆ The first paragraph, sent at once\./, at, 30_000);
      assert.equal(restSent, false, "drawn before the rest of the reply was sent");
      release();
      at = await t.until(/The second paragraph, sent later\./, at, 30_000);
      at = await t.until(/✓ done/, at);
      await t.until(PROMPT, at);
      t.send("/quit\r");
      assert.equal(await t.done, 0);
      const plain = t.out().replace(ESC_RE, "");
      assert.equal(plain.split("The first paragraph").length - 1, 1, "each paragraph drawn once");
      assert.equal(plain.split("The second paragraph").length - 1, 1);
      // Between them only the working rows (cleared in place on the screen): no second ◆.
      const between = plain.slice(plain.indexOf("The first paragraph"), plain.indexOf("The second paragraph"));
      assert.doesNotMatch(between, /◆/, "one answer: ◆ once");
    },
  );
});

test("words before a tool call stream as the answer, not again as a ▸ line; the reply after the call streams too", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  let n = 0;
  await session(
    () =>
      stream((write, end) => {
        if (n++ === 0) {
          write(start + ev({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }));
          write(ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Let me read the file." } }));
          write(ev({ type: "content_block_stop", index: 0 }));
          write(ev({ type: "content_block_start", index: 1, content_block: { type: "tool_use", id: "r1", name: "Read", input: {} } }));
          write(ev({ type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: JSON.stringify({ file_path: "a.txt" }) } }));
          write(ev({ type: "content_block_stop", index: 1 }) + stop("tool_use"));
        } else {
          write(start + ev({ type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }));
          write(ev({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "It says a." } }));
          write(ev({ type: "content_block_stop", index: 0 }) + stop("end_turn"));
        }
        end();
      }),
    async (t) => {
      let at = await t.until(PROMPT);
      t.send("read it\r");
      at = await t.until(/It says a\./, at, 30_000);
      at = await t.until(/✓ done/, at);
      await t.until(PROMPT, at);
      t.send("/quit\r");
      assert.equal(await t.done, 0);
      const plain = t.out().replace(ESC_RE, "");
      assert.equal(plain.split("Let me read the file.").length - 1, 1, `drawn once: ${JSON.stringify(plain)}`);
      assert.doesNotMatch(plain, /▸ Let me read/);
      assert.match(plain, /◆ Let me read the file\.[\s\S]*Read[\s\S]*◆ It says a\./, "the words, then the call, then the reply");
      assert.equal(plain.split("It says a.").length - 1, 1, "the reply is not printed again at the turn's end");
    },
  );
});

test("a line held back (a goal's verdict) waits: drawn when more follows it, handed to the last piece when it ends the reply", () => {
  const isVerdict = (l: string) => /^GOAL MET\.?$/.test(l.trim());
  const pieces: Array<{ t: string; last: boolean }> = [];
  const r = replyStream((t, first, last) => (pieces.push({ t, last }), draw(t.split("\n").filter((l) => !(last && isVerdict(l))).join("\n"), first)), true, isVerdict);
  assert.deepEqual(r.push("Checked the file.\nGOAL MET\n"), ["\n◆ Checked the file."], "the verdict waits");
  assert.deepEqual(r.end(), [], "ending the reply, it is the last piece's to drop");
  assert.deepEqual(pieces.at(-1), { t: "GOAL MET", last: true });
  const k = replyStream(draw, true, isVerdict);
  k.push("GOAL MET\n");
  assert.deepEqual(k.push("But one more thing.\n"), ["\n◆ GOAL MET\n  But one more thing."], "not the last line: drawn as written");
});

test("a held table is drawn once, when the line after it is whole, however many words that line came in", () => {
  let draws = 0;
  const r = replyStream((t, first) => (draws++, draw(t, first)));
  r.push("| a | b |\n|---|---|\n");
  for (let i = 0; i < 200; i++) r.push("x");
  assert.equal(draws, 0);
  r.push("\n");
  assert.equal(draws, 1, "the table and the line after it, in one piece");
});

test("a long table streamed row by row is read once, not again with every row", () => {
  const r = replyStream(draw);
  r.push("| n | sq |\n|---|---|\n");
  const t0 = Date.now();
  for (let i = 0; i < 20_000; i++) r.push(`| ${i} | ${i * i} |\n`);
  const held = Date.now() - t0;
  assert.ok(held < 1_500, `20,000 rows held in ${held} ms`);
  const out = r.push("After.\n");
  assert.equal(out.length, 1);
  assert.equal(out[0]!.split("\n").length, 20_004, "the blank line that starts the answer, header, rule, every row and the line after");
});

test("a table a blank line has followed is finished: drawn without waiting for the next table to end", () => {
  const r = replyStream(draw);
  r.push("| a |\n|---|\n| 1 |\n");
  const out = r.push("\n| b |\n");
  assert.equal(out.length, 1);
  assert.match(out[0]!, /a[\s\S]*1/);
  assert.doesNotMatch(out[0]!, /\bb\b/, "the second table still waits");
});
