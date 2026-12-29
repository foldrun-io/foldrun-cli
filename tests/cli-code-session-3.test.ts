// foldrun code as a person uses it (19 Nov 2026): a real terminal (a pty,
// through python3's pty module), typing /help, !command, a pasted
// two-line message, d at the apply prompt, /undo, /quit — and --continue
// picking the conversation up again. Plus the helpers in code-session.mjs.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {execFileSync, spawn, spawnSync} from "node:child_process";
import {serve, raw, signIn} from "./fake-platform.ts";
import { typer } from "./pty-type.ts";



const WS = "/v1/projects/desk";
import { hasPty } from "./pty-support.ts";

function repo(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-code-sess-"));
  const git = (...a: string[]) => execFileSync("git", ["-C", d, "-c", "user.email=t@t", "-c", "user.name=t", ...a]);
  git("init", "-q");
  fs.writeFileSync(path.join(d, "a.txt"), "a\n");
  git("add", "-A");
  git("commit", "-qm", "base");
  return d;
}


/** The CLI on a pty: send() types, until() waits for output to match. */
/** The test's environment without what makes bash run a file before every
 *  command (CI sets BASH_ENV to its own setup script, which failed inside
 *  the agent's commands — dev-deploy 44642683485). */
function outerEnv() {
  const env = { ...process.env };
  delete env.BASH_ENV;
  delete env.ENV;
  return env;
}

/** A command typed alone opens its list (FOL-259); Enter at once does what it did before. */

function onTerminal(args: string[], home: string, extraEnv: Record<string, string> = {}) {
  const cli = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");
  const size = extraEnv.PTY_SIZE?.split("x");
  const argv = size ? ["/bin/sh", "-c", `stty rows ${size[1]} cols ${size[0]}; exec "$@"`, "sh", (process.env.KODER_RUNTIME || process.execPath), cli, ...args] : [(process.env.KODER_RUNTIME || process.execPath), cli, ...args];
  const child = spawn("python3", ["-c", "import pty,sys; sys.exit(pty.spawn(sys.argv[1:]) >> 8)", ...argv], {
    env: { ...outerEnv(), FOLDRUN_CODE_SANDBOX: "off", FOLDRUN_CODE_CLOUD_AT_MEMORY: "0", FOLDRUN_CODE_RESOURCES: process.env.FOLDRUN_TEST_RESOURCES ?? "off", FOLDRUN_HOME: home, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", SHELL: "/bin/sh", TERM: "dumb", ...extraEnv },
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
  // The CLI's end, bounded: one that does not end is killed and fails with the screen,
  // rather than holding the test file open until CI's job limit (FOL-298 hung there twice, 25 Nov 2026).
  const ended = async (ms = 15_000) => {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, no) => (timer = setTimeout(() => { child.kill("SIGKILL"); no(new Error(`the CLI did not end within ${ms} ms — the screen:\n${out}`)); }, ms)));
    try { return await Promise.race([done, late]); } finally { clearTimeout(timer); }
  };
  return { send: typer(child), until, done, ended, out: () => out, child };
}

function sse(content: Array<{ type: "text"; text: string } | { type: "thinking"; thinking: string } | { type: "tool_use" | "server_tool_use"; id: string; name: string; input: unknown }>, stop?: string, usage: Record<string, number> = {}) {
  const ev = (e: Record<string, unknown>) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
  let out = ev({ type: "message_start", message: { id: "m", model: "claude-sonnet-test", usage: { input_tokens: 100, output_tokens: 1, ...usage } } });
  content.forEach((b, index) => {
    if (b.type === "text") {
      out += ev({ type: "content_block_start", index, content_block: { type: "text", text: "" } });
      out += ev({ type: "content_block_delta", index, delta: { type: "text_delta", text: b.text } });
    } else if (b.type === "thinking") {
      out += ev({ type: "content_block_start", index, content_block: { type: "thinking", thinking: "", signature: "" } });
      if (b.thinking) out += ev({ type: "content_block_delta", index, delta: { type: "thinking_delta", thinking: b.thinking } });
      out += ev({ type: "content_block_delta", index, delta: { type: "signature_delta", signature: "sig" } });
    } else {
      out += ev({ type: "content_block_start", index, content_block: { type: b.type, id: b.id, name: b.name, input: {} } });
      out += ev({ type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.input) } });
    }
    out += ev({ type: "content_block_stop", index });
  });
  out += ev({ type: "message_delta", delta: { stop_reason: stop ?? (content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn") }, usage: { output_tokens: 5 } });
  out += ev({ type: "message_stop" });
  return raw(out, "text/event-stream");
}




test("--local-only with --local or --cloud is refused before anything is asked", () => {
  const cli = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");
  for (const pair of [["--local-only", "--cloud"], ["--local-only", "--local"]]) {
    const r = spawnSync((process.env.KODER_RUNTIME || process.execPath), [cli, "code", ".", ...pair, "--task", "x", "--url", "http://127.0.0.1:9", "--token", "k"], { encoding: "utf8", env: { ...process.env, FOLDRUN_HOME: fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-")) } });
    assert.notEqual(r.status, 0);
    assert.match(r.stdout + r.stderr, /--local-only, --local or --cloud — one of them/);
  }
});

test("a message queued with Tab while a turn runs is sent when that turn has finished, in order; a stopped turn sends none and puts it back on the line", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const turns = [
    () => sse([{ type: "tool_use", id: "q1", name: "Bash", input: { command: "sleep 3" } }]),
    () => sse([{ type: "text", text: "first done" }]),
    () => sse([{ type: "text", text: "second done" }]),
    () => sse([{ type: "text", text: "third done" }]),
    () => sse([{ type: "tool_use", id: "q2", name: "Bash", input: { command: "sleep 20" } }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-qu/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  });
  const lastSaid = (i: number) => {
    const m = asked[i].messages.filter((x: any) => x.role === "user").at(-1);
    return typeof m.content === "string" ? m.content : m.content.map((x: any) => x.text ?? "").join("");
  };
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-qu", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("first\r");
    at = await t.until(/sleep 3[\s\S]*allow\? \[y\]es/, at, 30_000);
    t.send("y\r");
    await new Promise((r) => setTimeout(r, 400));
    // Two messages for after the turn; a third typed, queued, and taken back.
    t.send("second");
    await new Promise((r) => setTimeout(r, 60));
    t.send("\t");
    at = await t.until(/⏭ second · queued: goes to the agent when this turn ends \(#\d+ of 1\)/, at);
    t.send("third");
    await new Promise((r) => setTimeout(r, 60));
    t.send("\t");
    at = await t.until(/⏭ third · queued: goes to the agent when this turn ends \(#\d+ of 2\)/, at);
    t.send("oops");
    await new Promise((r) => setTimeout(r, 60));
    t.send("\t");
    at = await t.until(/⏭ oops · queued: goes to the agent when this turn ends \(#\d+ of 3\)/, at);
    t.send("\t");
    at = await t.until(/editing queued message 3 — change it on your line; Tab puts it back \(2 more queued\)/, at);
    for (let i = 0; i < 4; i++) t.send("\x7f");
    await new Promise((r) => setTimeout(r, 60));
    // A tab inside pasted text is not a request to queue; the queue's own command acts at once.
    t.send("\x1b[200~a\tb\x1b[201~");
    await new Promise((r) => setTimeout(r, 60));
    for (let i = 0; i < 3; i++) t.send("\x7f");
    await new Promise((r) => setTimeout(r, 60));
    t.send("drop me");
    await new Promise((r) => setTimeout(r, 60));
    t.send("\t");
    at = await t.until(/⏭ drop me · queued: goes to the agent when this turn ends \(#\d+ of 3\)/, at);
    t.send("/queue rm 3");
    await new Promise((r) => setTimeout(r, 60));
    t.send("\t");
    at = await t.until(/dropped: drop me/, at);
    at = await t.until(/first done/, at, 30_000);
    at = await t.until(/❯ second · from the queue \(1 more\)/, at);
    at = await t.until(/second done/, at, 30_000);
    at = await t.until(/❯ third · from the queue/, at);
    at = await t.until(/third done/, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    assert.equal(asked.length, 4);
    assert.match(lastSaid(2), /second$/);
    assert.match(lastSaid(3), /third$/);
    // A turn that is stopped sends nothing after it.
    t.send("long one\r");
    at = await t.until(/sleep 20[\s\S]*allow\? \[y\]es/, at, 30_000);
    t.send("y\r");
    await new Promise((r) => setTimeout(r, 400));
    t.send("never sent");
    await new Promise((r) => setTimeout(r, 60));
    t.send("\t");
    at = await t.until(/⏭ never sent · queued: goes to the agent when this turn ends \(#\d+ of 1\)/, at);
    t.send("\x03");
    at = await t.until(/the turn did not finish, so the queued message was not sent — it is on your line/, at, 30_000);
    at = await t.until(/\w ❯ never sent/, at);
    assert.equal(asked.length, 5, "nothing was sent after the stop");
    // It is the person's to send now: Enter does.
    t.send("\r");
    at = await t.until(/\(no more\)/, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    assert.equal(asked.length, 6);
    assert.match(lastSaid(5), /never sent$/);
    t.send("/queue\r");
    at = await t.until(/nothing is queued/, at);
    at = await t.until(/\w ❯ /, at);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
});

test("a line typed and not sent when a turn ends stays on the input line through the queued turn after it, and Enter there sends it into that turn", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const turns = [
    () => sse([{ type: "tool_use", id: "d1", name: "Bash", input: { command: "sleep 3" } }]),
    () => sse([{ type: "text", text: "first done" }]),
    () => sse([{ type: "tool_use", id: "d2", name: "Bash", input: { command: "sleep 3" } }]),
    () => sse([{ type: "text", text: "second done" }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-dq/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  });
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-dq", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("first\r");
    at = await t.until(/sleep 3[\s\S]*allow\? \[y\]es/, at, 30_000);
    t.send("y\r");
    await new Promise((r) => setTimeout(r, 400));
    t.send("second");
    await new Promise((r) => setTimeout(r, 60));
    t.send("\t");
    at = await t.until(/⏭ second · queued: goes to the agent when this turn ends \(#\d+ of 1\)/, at);
    // Typed, never sent: the turn ends with it on the line.
    t.send("my draft");
    at = await t.until(/first done/, at, 30_000);
    at = await t.until(/❯ second · from the queue/, at);
    at = await t.until(/sleep 3[\s\S]*allow\? \[y\]es/, at, 30_000);
    t.send("y\r");
    // The queued turn runs: the draft is on its input line, not held out of sight until the next prompt.
    at = await t.until(/desk\u00a0❯ my draft/, at, 5_000);
    t.send("\r");
    at = await t.until(/↳ my draft · the agent reads it after what it is doing now/, at, 5_000);
    at = await t.until(/second done/, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    // Sent once, into the queued turn; the next prompt starts empty, not with the old draft on it.
    assert.match(JSON.stringify(asked[3]?.messages ?? []), /my draft/);
    await new Promise((r) => setTimeout(r, 300));
    assert.doesNotMatch(t.out().slice(at), /my draft/);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
});

test("on a turn on this computer what is typed shows on the working line — after a permission prompt, while a command runs — and Enter sends it into the turn (FOL-306)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const turns = [
    () => sse([{ type: "tool_use", id: "b1", name: "Bash", input: { command: "sleep 4; echo slept" } }]),
    () => sse([{ type: "text", text: "Finished." }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-ty/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  });
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-ty", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "160" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("one\r");
    at = await t.until(/sleep 4; echo slept[\s\S]*\[y\]es/, at, 30_000);
    t.send("y\r");
    // The command runs: the input line is there before a key is pressed,
    // its hint saying Enter reaches the agent (FOL-325); what is typed now
    // is shown on it as it is typed.
    // The line carries the prompt's lead, the project (owner, 26 Nov 2026).
    at = await t.until(/desk\u00a0❯ Enter: tell the agent now · Tab: queue it for after the turn/, at, 5_000);
    await new Promise((r) => setTimeout(r, 300));
    t.send("also check the readme");
    at = await t.until(/desk\u00a0❯ also check the readme/, at, 5_000);
    t.send("\r");
    at = await t.until(/Finished\./, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
  // It reached the agent in this turn, with the command's result.
  assert.match(JSON.stringify(asked[1]?.messages ?? []), /also check the readme/);
});

for (const how of ["typed", "dismissed", "pasted"] as const) {
  test(`a draft that is the start of a /command (${how}), put back on a queued turn's line: typed, its list shows at once and Enter takes what is shown; put away or pasted, it stays away (FOL-494, Codex)`, { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
    const d = repo();
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
    const asked: any[] = [];
    const turns = [
      () => sse([{ type: "tool_use", id: "d1", name: "Bash", input: { command: "sleep 3" } }]),
      () => sse([{ type: "text", text: "first done" }]),
      () => sse([{ type: "tool_use", id: "d2", name: "Bash", input: { command: "sleep 4" } }]),
      () => sse([{ type: "text", text: "second done" }]),
    ];
    const s = await serve({
      [`GET ${WS}`]: () => ({ name: "desk" }),
      [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
      [`GET ${WS}/sessions/code-dr/messages`]: () => ({ messages: [] }),
      "GET /v1/me": () => signIn(s.url),
      "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
      "POST /v1/messages": (b) => {
        asked.push(JSON.parse(String(b)));
        return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
      },
    });
    const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-dr", "--url", s.url, "--token", "k"], home, { TERM: "xterm-256color", PTY_SIZE: "120x40" });
    try {
      let at = await t.until(/\w ❯ /);
      t.send("first\r");
      at = await t.until(/sleep 3[\s\S]*\[y\]es/, at, 30_000);
      t.send("y\r");
      await new Promise((r) => setTimeout(r, 400));
      t.send("second");
      await new Promise((r) => setTimeout(r, 60));
      t.send("\t");
      at = await t.until(/second · queued: goes to the agent when this turn ends \(#\d+ of 1\)/, at);
      // Typed, never sent: "/re", the start of several commands — its list put away with Esc, or pasted.
      if (how === "pasted") t.send("\x1b[200~/re\x1b[201~");
      else t.send("/re");
      if (how === "dismissed") {
        await new Promise((r) => setTimeout(r, 300));
        t.send("\x1b");
      }
      at = await t.until(/first done/, at, 30_000);
      at = await t.until(/second · from the queue/, at);
      at = await t.until(/sleep 4[\s\S]*\[y\]es/, at, 30_000);
      t.send("y\r");
      // The queued turn's line has the draft, and before any key: its list under it, or none.
      at = await t.until(/❯ \/re/, at, 5_000);
      await new Promise((r) => setTimeout(r, 500));
      const before = t.out().slice(at).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
      const chosen = /❯ (\/re[a-z]+)/.exec(before)?.[1];
      if (how === "typed") assert.ok(chosen, `the list is shown before a key: ${JSON.stringify(before.slice(-600))}`);
      else assert.equal(chosen, undefined, `no list for a line it was put away for: ${JSON.stringify(before.slice(-600))}`);
      t.send("\r");
      // Enter takes exactly what was shown: the chosen command, or the line as it is (no command by that name).
      if (how === "typed") at = await t.until(new RegExp(`⏭ ${(chosen as string).replace("/", "\\/")} · runs when this turn ends`), at, 5_000);
      else at = await t.until(/› \/re · runs now, beside the turn[\s\S]*\/re is not a command — did you mean/, at, 5_000);
      at = await t.until(/second done/, at, 30_000);
      // Never words for the agent.
      assert.doesNotMatch(JSON.stringify(asked.slice(2).map((x) => x.messages.at(-1))), /\/re/);
    } finally {
      t.child.kill();
      s.close();
    }
  });
}

for (const how of ["typed", "dismissed", "pasted"] as const) {
  test(`a /re draft (${how}) left on the line when a turn ends with nothing queued: the prompt opens its list only for one typed, so Enter takes /re as it is otherwise (FOL-494, Codex)`, { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
    const d = repo();
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
    const asked: any[] = [];
    const turns = [
      () => sse([{ type: "tool_use", id: "d1", name: "Bash", input: { command: "sleep 3" } }]),
      () => sse([{ type: "text", text: "first done" }]),
    ];
    const s = await serve({
      [`GET ${WS}`]: () => ({ name: "desk" }),
      [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
      [`GET ${WS}/sessions/code-di/messages`]: () => ({ messages: [] }),
      "GET /v1/me": () => signIn(s.url),
      "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
      "POST /v1/messages": (b) => {
        asked.push(JSON.parse(String(b)));
        return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
      },
    });
    const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-di", "--url", s.url, "--token", "k"], home, { TERM: "xterm-256color", PTY_SIZE: "120x40" });
    try {
      let at = await t.until(/\w ❯ /);
      t.send("first\r");
      at = await t.until(/sleep 3[\s\S]*\[y\]es/, at, 30_000);
      t.send("y\r");
      await new Promise((r) => setTimeout(r, 400));
      if (how === "pasted") t.send("\x1b[200~/re\x1b[201~");
      else t.send("/re");
      if (how === "dismissed") {
        await new Promise((r) => setTimeout(r, 300));
        t.send("\x1b");
      }
      at = await t.until(/first done/, at, 30_000);
      at = await t.until(/desk ❯ (?:\x1b\[[0-9;?]*[A-Za-z])*\/re/, at, 10_000);
      await new Promise((r) => setTimeout(r, 600));
      const before = t.out().slice(at).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
      const chosen = /❯ (\/re[a-z]+)/.exec(before)?.[1];
      if (how === "typed") assert.equal(chosen, "/review", `the prompt's list for a typed line: ${JSON.stringify(before)}`);
      else assert.equal(chosen, undefined, `no list for a line it was put away for: ${JSON.stringify(before)}`);
      t.send("\r");
      if (how === "typed") at = await t.until(/nothing is changed since the last commit — nothing to review/, at, 10_000);
      else at = await t.until(/\/re is not a command — did you mean/, at, 10_000);
      assert.equal(asked.length, 2, "nothing sent to the agent");
      t.send("/quit\r");
      assert.equal(await t.done, 0);
    } finally {
      t.child.kill();
      s.close();
    }
  });
}

test("a message typed during a turn that is wider than the screen wraps onto more rows, every letter in order, the cursor at its end (FOL-499)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const turns = [
    () => sse([{ type: "tool_use", id: "b1", name: "Bash", input: { command: "sleep 6; echo slept" } }]),
    () => sse([{ type: "text", text: "Finished." }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-tw/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  });
  // The status line off: it is drawn under the input during a turn, and this test reads the input rows to the frame's end.
  fs.writeFileSync(path.join(home, "code-prefs.json"), JSON.stringify({ statusLine: false, box: false }));
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-tw", "--url", s.url, "--token", "k"], home, { TERM: "xterm-256color", COLUMNS: "80" });
  // No spaces, so a row's own leading spaces are only the indent.
  const long = Array.from({ length: 190 }, (_, i) => String.fromCharCode(97 + (i % 26)) + (i % 26 === 25 ? "|" : "")).join("");
  try {
    let at = await t.until(/\w ❯ /);
    t.send("one\r");
    at = await t.until(/sleep 6; echo slept[\s\S]*\[y\]es/, at, 30_000);
    t.send("y\r");
    at = await t.until(/Enter: tell the agent now/, at, 5_000);
    for (let k = 0; k < long.length; k += 10) {
      t.send(long.slice(k, k + 10));
      await new Promise((r) => setTimeout(r, 15));
    }
    await new Promise((r) => setTimeout(r, 600));
    // The last frame drawn: from its input line to the end of the frame (synchronized output's close).
    const raw = t.out();
    const from = raw.lastIndexOf("❯");
    const frame = raw.slice(from + 1, raw.indexOf("\x1b[?2026l", from));
    const rows = frame.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").split(/\r?\n/);
    assert.ok(rows.length >= 3, `wrapped onto rows: ${JSON.stringify(rows)}`);
    assert.equal(rows.map((r) => r.trim()).join(""), long, "every letter, in order, none cut with …");
    assert.ok(rows.slice(1).every((r) => /^ {4,}\S/.test(r)), `the rows under the first start under its text: ${JSON.stringify(rows)}`);
    // The cursor on the last row (none up: it is the last row drawn), at the cell after its text: the input
    // line's lead ("  <project> ❯ ") plus that row's text (Codex).
    const lead = raw.slice(raw.lastIndexOf("\n", from) + 1, from).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").split("\r").pop()!;
    const indent = [...lead].length + 2;
    const lastText = rows.at(-1)!.trim();
    assert.ok(frame.endsWith(`\r\x1b[${indent + lastText.length}C\x1b[?25h`), `the cursor after the text: ${JSON.stringify(frame.slice(-40))}`);
    assert.doesNotMatch(frame, /\x1b\[\d+A\r\x1b\[\d+C\x1b\[\?25h$/, "no row up: the cursor stays on the last row");
    // Ctrl-A: the cursor to the start of the message, on the first row — up as many rows as are under it.
    t.send("\x01");
    await new Promise((r) => setTimeout(r, 400));
    const raw2 = t.out();
    const from2 = raw2.lastIndexOf("❯");
    const frame2 = raw2.slice(from2 + 1, raw2.indexOf("\x1b[?2026l", from2));
    assert.ok(frame2.endsWith(`\x1b[${rows.length - 1}A\r\x1b[${indent}C\x1b[?25h`), `the cursor on the first row: ${JSON.stringify(frame2.slice(-40))}`);
    t.send("\x05");
    await new Promise((r) => setTimeout(r, 200));
    t.send("\r");
    at = await t.until(/Finished\./, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    t.send("/quit\r");
    assert.equal(await t.ended(), 0);
  } finally {
    t.child.kill();
    s.close();
  }
  assert.ok(JSON.stringify(asked[1]?.messages ?? []).includes(long), "the whole message reached the agent");
});

test("an input line held to one row on a short screen marks what is cut below it with … (FOL-499, Codex)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  let n = 0;
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-t1/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": () => (++n === 1 ? sse([{ type: "tool_use", id: "b1", name: "Bash", input: { command: "sleep 6; echo slept" } }]) : sse([{ type: "text", text: "Finished." }])),
  });
  // 11 rows: room for one row of the input line only.
  // The status line off: it is drawn under the input during a turn, and this test reads the input rows to the frame's end.
  fs.writeFileSync(path.join(home, "code-prefs.json"), JSON.stringify({ statusLine: false, box: false }));
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-t1", "--url", s.url, "--token", "k"], home, { TERM: "xterm-256color", PTY_SIZE: "80x11" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("one\r");
    at = await t.until(/sleep 6; echo slept[\s\S]*\[y\]es/, at, 30_000);
    t.send("y\r");
    at = await t.until(/Enter: tell the agent now/, at, 5_000);
    t.send("abcdefghij".repeat(20));
    await new Promise((r) => setTimeout(r, 400));
    t.send("\x01");
    await new Promise((r) => setTimeout(r, 400));
    const raw = t.out();
    const from = raw.lastIndexOf("❯");
    const frame = raw.slice(from + 1, raw.indexOf("\x1b[?2026l", from)).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
    assert.match(frame, /^…abcdefghij/, `the one row shown says more is under it: ${JSON.stringify(frame.slice(0, 40))}`);
    assert.equal(frame.split(/\r?\n/).length, 1, "one row");
  } finally {
    t.child.kill();
    s.close();
  }
});

test("a line typed while the turn looks up the plan answers nothing: no question about a key, none made — the sign-in is the key (FOL-306; 29 Nov 2026)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-tk/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/organization/usage": () => new Promise((r) => setTimeout(() => r({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }), 4000)),
    "POST /v1/messages": () => sse([{ type: "text", text: "Done." }]),
  });
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-tk", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "160" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("one\r");
    await new Promise((r) => setTimeout(r, 1500));
    // Typed while the plan is looked up.
    t.send("y\r");
    at = await t.until(/Done\./, at, 15_000);
    assert.doesNotMatch(t.out(), /make it\?|\[y\/N\]/, "no question about the key");
  } finally {
    t.child.kill();
    s.close();
  }
  assert.equal(s.seen.filter((x: any) => x.url === "/v1/keys").length, 0, "no key made");
  assert.equal(s.seen.find((x: any) => x.url === "/v1/messages")?.headers.authorization, "Bearer k", "the sign-in itself");
});

test("a line being typed when a permission prompt comes is drawn again after it, not hidden till the turn ends (FOL-306, Codex)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const turns = [
    () => sse([{ type: "tool_use", id: "b1", name: "Bash", input: { command: "sleep 2; echo first" } }]),
    () => sse([{ type: "tool_use", id: "b2", name: "Bash", input: { command: "sleep 3; echo second" } }]),
    () => sse([{ type: "text", text: "Both ran." }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-td/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  });
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-td", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "160" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("one\r");
    at = await t.until(/sleep 2; echo first[\s\S]*\[y\]es/, at, 30_000);
    t.send("y\r");
    await new Promise((r) => setTimeout(r, 500));
    t.send("draft ");
    at = await t.until(/❯ draft/, at, 5_000);
    at = await t.until(/sleep 3; echo second[\s\S]*\[y\]es/, at, 30_000);
    t.send("y\r");
    // The second command runs: the draft is on the working line again, its space kept (Codex).
    await new Promise((r) => setTimeout(r, 400));
    t.send("words");
    at = await t.until(/❯ draft words/, at, 5_000);
    at = await t.until(/Both ran\./, at, 30_000);
    // And it starts the next message.
    at = await t.until(/\w ❯ draft words/, at, 5_000);
    t.send("\x03\x03");
  } finally {
    t.child.kill();
    s.close();
  }
});

test("a named file is read into text on foldrun's servers: into text for the agent, or just the text with no model call, kept every time and listed in /permissions (FOL-268)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  fs.writeFileSync(path.join(d, "note.m4a"), "fake audio bytes");
  fs.writeFileSync(path.join(d, "scan.pdf"), "%PDF fake");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const extracts: { name: string | null; bytes: number }[] = [];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-f268/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "POST /v1/extract": (b, q) => {
      extracts.push({ name: q.get("name"), bytes: Buffer.byteLength(String(b)) });
      return q.get("name") === "note.m4a" ? { kind: "audio", text: "Meet at nine on Friday.", seconds: 4 } : { kind: "document", text: "Invoice 42\nTotal: 10 USD", pages: 1 };
    },
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return sse([{ type: "text", text: "Friday at nine." }]);
    },
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-f268", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "120" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("when is the meeting? @note.m4a\r");
    at = await t.until(/note\.m4a — audio[\s\S]*Into text for the agent[\s\S]*Just the text/, at);
    t.send("\r");
    at = await t.until(/✓ note\.m4a read into text \(4 s · 23 characters\) — the agent is given the text, not the file/, at, 30_000);
    at = await t.until(/Friday at nine\./, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    const sent = JSON.stringify(asked[0]?.messages ?? []);
    assert.match(sent, /when is the meeting\? @note\.m4a/);
    assert.match(sent, /\[The audio note\.m4a, transcribed on foldrun's servers — you are given its text, not the file:\]\\nMeet at nine on Friday\./);
    // Just the text, every time for documents: no model call, and kept.
    t.send("@scan.pdf\r");
    at = await t.until(/scan\.pdf — document/, at);
    t.send("4");
    at = await t.until(/scan\.pdf · 1 page · 24 characters · read on foldrun's servers, no model call[\s\S]*Invoice 42[\s\S]*Total: 10 USD[\s\S]*nothing was sent to the model/, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    t.send("/permissions\r");
    at = await t.until(/Show them/, at);
    t.send("\r");
    at = await t.until(/documents you name: just give me the text \(kept for every folder\)/, at);
    at = await t.until(/\w ❯ /, at);
    t.send("again @scan.pdf\r");
    at = await t.until(/Invoice 42[\s\S]*nothing was sent to the model/, at, 30_000);
    assert.doesNotMatch(t.out().slice(at - 400), /scan\.pdf — document/, "a kept choice is not asked again");
    at = await t.until(/\w ❯ /, at);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
    assert.equal(asked.length, 1, "just the text makes no model call");
    assert.deepEqual(extracts.map((e) => e.name), ["note.m4a", "scan.pdf", "scan.pdf"]);
    assert.equal(extracts[0]!.bytes, "fake audio bytes".length, "the file's bytes went to the platform");
  } finally {
    t.child.kill();
    s.close();
  }
});

test("an image sent to the model as it is: the token estimate shown, the image block in the turn, nothing uploaded (FOL-268)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const ihdr = Buffer.alloc(16);
  ihdr.writeUInt32BE(13, 0);
  ihdr.write("IHDR", 4, "latin1");
  ihdr.writeUInt32BE(640, 8);
  ihdr.writeUInt32BE(480, 12);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ihdr, Buffer.alloc(64, 7)]);
  fs.writeFileSync(path.join(d, "shot.png"), png);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  let extracted = 0;
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-i268/messages`]: () => ({ messages: [] }),
    // The agent says media: as-is, so the list starts at "as it is" (FOL-268).
    [`GET ${WS}/source`]: (_b, q) => (q.get("path") === "agents/coder/agent.md" ? { content: "---\nname: coder\nmedia: as-is\n---\nYou code.\n", sha256: "x" } : { files: [] }),
    "GET /v1/me": () => signIn(s.url),
    "POST /v1/extract": () => {
      extracted += 1;
      return { text: "never" };
    },
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return sse([{ type: "text", text: "The button is cut off." }]);
    },
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-i268", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "140" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("what is wrong here? @shot.png\r");
    at = await t.until(/shot\.png — image[\s\S]*❯ 3\. Send it to the model as it is\s+about 410 input tokens/, at);
    t.send("\r");
    at = await t.until(/✓ shot\.png goes to the model as it is — about 410 input tokens/, at, 30_000);
    at = await t.until(/The button is cut off\./, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    const user = (asked[0]?.messages ?? []).filter((m: any) => m.role === "user").at(-1);
    const blocks = Array.isArray(user?.content) ? user.content : [];
    assert.ok(blocks.some((b: any) => b.type === "image" && b.source?.media_type === "image/png" && b.source?.data === png.toString("base64")), JSON.stringify(blocks).slice(0, 300));
    assert.ok(blocks.some((b: any) => b.type === "text" && /Sent with this message as an image: shot\.png/.test(b.text)));
    // The next turn still has the image in the conversation, and sends no new one.
    t.send("and now?\r");
    at = await t.until(/The button is cut off\./, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    const second = JSON.stringify(asked[1]?.messages ?? []);
    assert.equal(second.split(png.toString("base64")).length - 1, 1, "the image once, from the conversation");
    t.send("/quit\r");
    assert.equal(await t.done, 0);
    assert.equal(extracted, 0, "an image sent as it is is not uploaded to be read");
  } finally {
    t.child.kill();
    s.close();
  }
});
