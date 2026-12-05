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



const WS = "/v1/workspaces/desk";
const ID = "c".repeat(64);
const RUN = "run-sess-1";
import { hasPty, ptySkipReason } from "./pty-support.ts";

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
async function alone(t: { send: (x: string) => unknown, until: (re: RegExp, from?: number, ms?: number) => Promise<number> }, cmd: string, at: number) {
  t.send(`${cmd}\r`);
  const next = await t.until(/↑↓ to move · Enter to choose · Esc to cancel/, at);
  await new Promise((r) => setTimeout(r, 100));
  t.send("\r");
  return next;
}

function onTerminal(args: string[], home: string, extraEnv: Record<string, string> = {}) {
  const cli = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");
  const size = extraEnv.PTY_SIZE?.split("x");
  const argv = size ? ["/bin/sh", "-c", `stty rows ${size[1]} cols ${size[0]}; exec "$@"`, "sh", (process.env.KODER_RUNTIME || process.execPath), cli, ...args] : [(process.env.KODER_RUNTIME || process.execPath), cli, ...args];
  const child = spawn("python3", ["-c", "import pty,sys; sys.exit(pty.spawn(sys.argv[1:]) >> 8)", ...argv], {
    env: { ...outerEnv(), FOLDRUN_CODE_SANDBOX: "off", FOLDRUN_CODE_RESOURCES: process.env.FOLDRUN_TEST_RESOURCES ?? "off", FOLDRUN_HOME: home, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", SHELL: "/bin/sh", TERM: "dumb", ...extraEnv },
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

// Whether this machine can put the walls up at all (CI runners have no
// bubblewrap): asked in a process of its own, because opening narrows PATH.
const canSandbox = (() => {
  if (!hasPty) return false;
  const probe = `const m = await import("@foldrun/core/local-sandbox"); const w = await m.openLocalSandbox({ cwd: process.env.PROBE_DIR, sites: [] }); if (m.isRefusal(w)) process.exit(3); await w.close(); process.exit(0);`;
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-probe-")));
  try {
    execFileSync((process.env.KODER_RUNTIME || process.execPath), ["--input-type=module", "-e", probe], { cwd: path.join(import.meta.dirname, ".."), env: { ...process.env, PROBE_DIR: dir }, stdio: "ignore", timeout: 60_000 });
    return true;
  } catch {
    return false;
  }
})();

// The engine's serverTools option ships in a newer core than the one installed until the CLI's range moves.
const coreServerTools = typeof (/** @type {any} */ (await import("@foldrun/core/engine-common")) as any).serverToolsOf === "function";
// FOL-240's core module ships in a newer core than the one installed until the CLI's range moves.
const coreResources = await import("@foldrun/core/local-resources" as string).then(() => true, () => false);
async function messagingPlatform(ctx: string, models: Array<(n: number) => unknown>, opts: { sender?: string; text?: string } = {}) {
  const asked: any[] = [];
  const takes: any[] = [];
  const back: any[] = [];
  const state = { arrived: false, used: false, held: false };
  const msg = { id: "m345", from: "bo@example.com", sender: opts.sender ?? "key:k-bo", fromContext: "code-other", text: opts.text ?? "Please check the build script.", at: "2026-11-27T01:00:00.000Z" };
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/${ctx}/messages`]: (_b, q) => {
      if (q.get("with") === "code-other") {
        return { with: "code-other", messages: [
          // An earlier message from the session, taken in before: the sign-in a trust is pinned to.
          { id: "m0", from: "bo@example.com", sender: "key:k-bo", fromContext: "code-other", context: ctx, text: "hello from the API session", at: "2026-11-27T00:00:00.000Z", usedLocally: true, direction: "in" },
          ...(state.arrived ? [{ ...msg, context: ctx, direction: "in", ...(state.used ? { usedLocally: true } : {}) }] : []),
          ...back.map((b, i) => ({ id: `r${i}`, context: "code-other", fromContext: ctx, text: b.text, at: "2026-11-27T01:05:00.000Z", direction: "out" })),
        ] };
      }
      return { messages: state.arrived && !state.used && !state.held ? [msg] : [] };
    },
    [`POST ${WS}/sessions/${ctx}/messages/take`]: (b) => {
      const body = JSON.parse(String(b));
      takes.push(body);
      if (body.ids) {
        state.held = true;
        return { taken: [msg], refused: [], hold: "lt-bbbbbbbbbbbbbbbbbbbbbbbb" };
      }
      state.held = false;
      if (body.outcome === "used") state.used = true;
      return { used: 1 };
    },
    [`POST ${WS}/sessions/code-other/messages`]: (b) => {
      back.push(JSON.parse(String(b)));
      return { ok: true, message: { id: `r${back.length}` } };
    },
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (models[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))(asked.length);
    },
  });
  return { s, asked, takes, back, state, msg };
}

const later = (ms: number, v: unknown) => new Promise((r) => setTimeout(() => r(v), ms));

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
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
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
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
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
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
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
      "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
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
      "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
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
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  });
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
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": () => (++n === 1 ? sse([{ type: "tool_use", id: "b1", name: "Bash", input: { command: "sleep 6; echo slept" } }]) : sse([{ type: "text", text: "Finished." }])),
  });
  // 11 rows: room for one row of the input line only.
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
    "GET /v1/account/usage": () => new Promise((r) => setTimeout(() => r({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }), 4000)),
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
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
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
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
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
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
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

test("the local agent browses on this computer with the cloud's web tool, asked first; a call that needs the cloud is refused by name (FOL-267)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const turns = [
    () => sse([{ type: "tool_use", id: "w1", name: "web", input: { action: "browse", url: "https://example.com", mode: "aria" } }]),
    () => sse([{ type: "tool_use", id: "w2", name: "web", input: { action: "browse", proxy: "MY_PROXY" } }]),
    () => sse([{ type: "text", text: "Read the page." }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-w267/messages`]: () => ({ messages: [] }),
    // The agent's file grants the web (FOL-383: browse only for an agent that has it).
    [`GET ${WS}/source`]: (_b, q) => (q.get("path") === "agents/coder/agent.md" ? { content: "---\nname: coder\ntools: [web]\n---\nYou code.\n" } : { content: "" }),
    "GET /v1/account/agents-md": () => ({ content: "" }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  });
  // This computer's browser, set up: the gallery's web tool on disk (a stand-in run.mjs) and the driver installed.
  const web = path.join(home, "gallery", new URL(s.url).host, "tools", "web");
  fs.mkdirSync(web, { recursive: true });
  fs.writeFileSync(path.join(web, "tool.md"), '---\nname: web\ndescription: "browse: a real browser — JavaScript runs. Use it when fetch is empty. Start with fetch."\nargs:\n  action: "browse"\n  url: "(browse) The page to open"\n  mode: "(browse) What comes back"\n  proxy: "(browse) Optional NAME of a secret holding a proxy URL"\n---\n');
  fs.writeFileSync(path.join(web, "run.mjs"), 'const ARGS = { "browse": [ "url", "mode", "proxy" ] };\nconsole.log("PAGE " + process.argv.slice(2).join(" "));\n');
  fs.writeFileSync(path.join(web, "browse.mjs"), "");
  fs.mkdirSync(path.join(home, "browser", "node_modules", "playwright"), { recursive: true });
  fs.writeFileSync(path.join(home, "browser", "node_modules", "playwright", "package.json"), '{"version":"1.63.0"}');
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-w267", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "140" });
  try {
    let at = await t.until(/\w ❯ /);
    // The web is in the cloud by default (FOL-383): this test browses on this computer.
    t.send("/where web here\r");
    at = await t.until(/The web on this computer/, at);
    t.send("read example.com\r");
    at = await t.until(/Browse[\s\S]*browse https:\/\/example\.com[\s\S]*outside (the )?sandbox[\s\S]*"mode": "aria"[\s\S]*\[y\]es/, at, 30_000);
    t.send("y\r");
    at = await t.until(/"proxy": "MY_PROXY"[\s\S]*\[y\]es/, at, 30_000);
    t.send("y\r");
    at = await t.until(/Read the page\./, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    const tool = (asked[0]?.tools ?? []).find((x: any) => x.name === "web");
    assert.ok(tool, "the web tool is offered once this computer's browser is set up");
    assert.deepEqual(tool.input_schema.properties.action.enum, ["browse"]);
    assert.equal(tool.input_schema.properties.proxy, undefined, "a vault option is not offered");
    const results = (n: number) => JSON.stringify((asked[n]?.messages ?? []).at(-1));
    assert.match(results(1), /PAGE --action browse --url https:\/\/example\.com --mode aria --browser chrome --live true/);
    assert.match(results(2), /proxy uses a secret from foldrun's vault/);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
});

test("the agent's web.browse block holds on this computer as in the cloud: its defaults reach the browser, what is not kept is named (FOL-267)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const turns = [
    () => sse([{ type: "tool_use", id: "w1", name: "web", input: { action: "browse", url: "https://example.com" } }]),
    () => sse([{ type: "text", text: "Done browsing." }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-wb267/messages`]: () => ({ messages: [] }),
    [`GET ${WS}/source`]: (_b, q) =>
      q.get("path") === "agents/coder/agent.md"
        ? { content: "---\nname: coder\ntools: [web]\nweb:\n  browse:\n    device: iPhone 15\n    deny: [eval]\n    headless: false\n---\nYou code.\n", sha256: "x" }
        : q.get("path") === "AGENTS.md" ? { content: "---\nweb:\n  browse:\n    locale: fr-FR\n---\n", sha256: "y" } : { files: [] },
    "GET /v1/account/agents-md": () => ({ content: "", sha256: null, exists: false }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  });
  const web = path.join(home, "gallery", new URL(s.url).host, "tools", "web");
  fs.mkdirSync(web, { recursive: true });
  fs.writeFileSync(path.join(web, "tool.md"), '---\nname: web\ndescription: "browse: a real browser — JavaScript runs. Use it. Start."\nargs:\n  action: "browse"\n  url: "(browse) The page to open"\n---\n');
  fs.writeFileSync(path.join(web, "run.mjs"), 'const ARGS = { "browse": [ "url" ] };\nconsole.log("DEVICE=" + process.env.FOLDRUN_BROWSER_DEVICE + " DENY=" + process.env.FOLDRUN_BROWSER_DENY + " HEADLESS=" + process.env.FOLDRUN_BROWSER_HEADLESS + " LOCALE=" + process.env.FOLDRUN_BROWSER_LOCALE);\n');
  fs.writeFileSync(path.join(web, "browse.mjs"), "");
  fs.mkdirSync(path.join(home, "browser", "node_modules", "playwright"), { recursive: true });
  fs.writeFileSync(path.join(home, "browser", "node_modules", "playwright", "package.json"), '{"version":"1.63.0"}');
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-wb267", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "140" });
  try {
    let at = await t.until(/\w ❯ /);
    // The web is in the cloud by default (FOL-383): this test browses on this computer.
    t.send("/where web here\r");
    at = await t.until(/The web on this computer/, at);
    t.send("browse\r");
    at = await t.until(/Browse[\s\S]*\[y\]es/, at, 30_000);
    t.send("y\r");
    at = await t.until(/Done browsing\./, at, 30_000);
    const result = JSON.stringify((asked[1]?.messages ?? []).at(-1));
    // The agent's block, whole: the project's applies only when the agent has none (core webConfig), so no locale.
    assert.match(result, /DEVICE=undefined DENY=eval HEADLESS=0 LOCALE=undefined/, result.slice(0, 400));
    assert.match(result, /not kept on this computer — device: not applied to the window kept open on this computer; headless: the window on this computer is always visible/);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
});

test("a message the agent sends shows in this session's transcript as a line of the thread (FOL-307)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const turns = [
    () => sse([{ type: "tool_use", id: "s1", name: "session_send", input: { to: "code-api", text: "Which routes moved?" } }]),
    () => sse([{ type: "text", text: "Asked them." }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-ss7/messages`]: () => ({ messages: [] }),
    [`POST ${WS}/sessions/code-api/messages`]: () => ({ ok: true, message: { id: "m9" } }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-ss7", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "120" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("ask the api session\r");
    at = await t.until(/a message to the session code-api[\s\S]*\[y\]es/, at, 30_000);
    t.send("y\r");
    at = await t.until(/→ you to code-api · \d\d:\d\d · waiting for code-api\r?\n\s+Which routes moved\?/, at, 30_000);
    at = await t.until(/Asked them\./, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
});

test("/sessions <id> shows the thread with that session, both ways, oldest first (FOL-307)", { skip: hasPty ? false : "needs python3's pty", timeout: 60_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-th7/messages`]: (_b, q) =>
      q.get("with") === "code-api"
        ? { with: "code-api", messages: [
            { id: "a", fromContext: "code-th7", context: "code-api", text: "what changed?", at: "2026-11-25T01:00:00.000Z", run: "run-1", direction: "out" },
            { id: "b", fromContext: "code-api", from: "bo", text: "the routes moved", at: "2026-11-25T01:02:00.000Z", direction: "in" },
          ] }
        : { messages: [] },
    "GET /v1/me": () => signIn(s.url),
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-th7", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "120" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("/sessions code-api\r");
    at = await t.until(/code-th7 and code-api · 2 messages[\s\S]*→ you to code-api · 01:00 · code-api read it in a turn[\s\S]*what changed\?[\s\S]*← code-api \(bo\) · 01:02 · waiting for you[\s\S]*the routes moved/, at);
    at = await t.until(/\w ❯ /, at);
    t.send("/sessions code-th7\r");
    at = await t.until(/that is this session/, at);
    at = await t.until(/\w ❯ /, at);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
});

test("a message from another session shows at an idle prompt with no key pressed; Enter shows it whole and asks once; a yes takes it into the turn (FOL-305)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  let arrived = false;
  const msg = { id: "m1", from: "ana", fromContext: "code-other", text: "Line one of the note.\n\nPlease check the build." };
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-ms/messages`]: () => ({ messages: arrived ? [msg] : [] }),
    [`POST ${WS}/sessions/code-ms/messages/take`]: () => ({ taken: [msg] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return sse([{ type: "text", text: "Checked it." }]);
    },
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-ms", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "120", FOLDRUN_CODE_MESSAGE_POLL_MS: "300" });
  try {
    let at = await t.until(/\w ❯ /);
    await new Promise((r) => setTimeout(r, 700));
    assert.doesNotMatch(t.out().slice(at), /a message from/, "nothing before one arrives");
    arrived = true;
    at = await t.until(/✉ a message from code-other — Line one of the note\. Please check the build\.[\s\S]*Enter on an empty line takes it into a turn/, at, 10_000);
    // Said once, however often it is looked for.
    await new Promise((r) => setTimeout(r, 900));
    assert.equal((t.out().slice(at).match(/a message from code-other/g) ?? []).length, 0, "said once");
    t.send("\r");
    at = await t.until(/1 message from other sessions[\s\S]*Line one of the note\.\r?\n\s*\n\s+Please check the build\.[\s\S]*take it into a turn now\? \[y\/N\]/, at, 10_000);
    t.send("y\r");
    at = await t.until(/Checked it\./, at, 30_000);
    assert.doesNotMatch(t.out().slice(at - 4000), /include it in this turn\?/, "not asked a second time");
    at = await t.until(/\w ❯ /, at);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
  const sent = JSON.stringify(asked[0]?.messages ?? []);
  assert.match(sent, /Please check the build\./, "the message went with the turn");
});

test("on a real terminal what is typed stays on the line when a message is said above it (FOL-305)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  let arrived = false;
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-mt/messages`]: () => ({ messages: arrived ? [{ id: "m1", fromContext: "code-other", text: "hi" }] : [] }),
    "GET /v1/me": () => signIn(s.url),
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-mt", "--url", s.url, "--token", "k"], home, { TERM: "xterm-256color", COLUMNS: "120", FOLDRUN_CODE_MESSAGE_POLL_MS: "300" });
  try {
    let at = await t.until(/desk.*❯/);
    t.send("half typ");
    at = await t.until(/half typ/, at);
    arrived = true;
    at = await t.until(/a message from code-other/, at, 10_000);
    // Drawn again under the line that was said, so the person goes on typing where they were.
    at = await t.until(/half typ/, at, 5_000);
    t.send("\x03");
    t.send("\x03");
  } finally {
    t.child.kill();
    s.close();
  }
});

test("a yes at the prompt to a message that is gone by the turn sends nothing (FOL-305, Codex)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  let calls = 0;
  let gone = false;
  const msg = { id: "m1", from: "ana", fromContext: "code-other", text: "Do the thing." };
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-mg/messages`]: () => ({ messages: gone ? [] : [msg] }),
    "GET /v1/me": () => signIn(s.url),
    "POST /v1/messages": () => (calls++, sse([{ type: "text", text: "should not run" }])),
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-mg", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "120", FOLDRUN_CODE_MESSAGE_POLL_MS: "300" });
  try {
    let at = await t.until(/\w ❯ /);
    at = await t.until(/✉ a message from code-other/, at, 10_000);
    t.send("\r");
    at = await t.until(/take it into a turn now\? \[y\/N\]/, at, 10_000);
    gone = true;
    t.send("y\r");
    at = await t.until(/no longer waiting[\s\S]*nothing sent/, at, 20_000);
    at = await t.until(/\w ❯ /, at);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
  assert.equal(calls, 0);
});

test("an empty Enter with a message waiting and a no starts nothing (FOL-305)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  let calls = 0;
  const msg = { id: "m1", from: "ana", fromContext: "code-other", text: "Do the thing." };
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-mn/messages`]: () => ({ messages: [msg] }),
    "GET /v1/me": () => signIn(s.url),
    "POST /v1/messages": () => (calls++, sse([{ type: "text", text: "should not run" }])),
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-mn", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "120", FOLDRUN_CODE_MESSAGE_POLL_MS: "300" });
  try {
    let at = await t.until(/\w ❯ /);
    at = await t.until(/✉ a message from code-other/, at, 10_000);
    t.send("\r");
    at = await t.until(/take it into a turn now\? \[y\/N\]/, at, 10_000);
    t.send("n\r");
    at = await t.until(/left waiting/, at);
    at = await t.until(/\w ❯ /, at);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
  assert.equal(calls, 0);
});

for (const cols of [200, 80]) test(`the transcript reads as separate blocks with their own margins at ${cols} columns: a message from another session keeps its paragraphs, thinking wraps under its indent (FOL-311)`, { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const long = "I should check the AWS Well-Architected guidance first, because observability lives in the Operational Excellence pillar and the person asked how it relates to security, which is its own pillar with its own design principles and review questions.";
  const said = "Here is what I found so far.\n\nFirst paragraph: the logs go to CloudWatch.\nSecond line of it.\n\nSecond paragraph: alarms page the on-call person. " + "word ".repeat(40).trim();
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-fm/messages`]: () => ({ messages: [{ id: "m1", from: "ana", fromContext: "code-other", text: said }] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": () => sse([{ type: "thinking", thinking: `${long}\nThen answer.` }, { type: "text", text: "The answer.\n\nA second paragraph." }]),
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-fm", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: String(cols), FOLDRUN_CODE_MESSAGE_POLL_MS: "300" });
  try {
    let at = await t.until(/\w ❯ /);
    // Said at the prompt first (FOL-305), the prompt drawn again under it.
    at = await t.until(/✉ a message from code-other[\s\S]*\w ❯ /, at, 10_000);
    t.send("/model thinking on\r");
    at = await t.until(/\w ❯ /, at);
    const from = at;
    t.send("one\r");
    at = await t.until(/in this turn\? \[y\/N\]/, at, 30_000);
    t.send("y\r");
    at = await t.until(/✓ done/, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    const screen = t.out().slice(from).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").split(/\r?\n/).map((l) => l.split("\r").pop() ?? "");
    const wide = screen.filter((l) => [...l].length > cols);
    assert.deepEqual(wide, [], "no line runs past the edge");
    // The message: its own block, a blank line above, paragraphs kept, every row under its margin.
    const head = screen.findIndex((l) => /1 message from other sessions/.test(l));
    assert.ok(head > 0 && screen[head - 1]!.trim() === "", "a blank line above the messages");
    const body = screen.slice(head + 2, screen.findIndex((l, i) => i > head && /in this turn\?/.test(l)));
    assert.match(body.join("\n"), /Here is what I found so far\.\n\n {4}First paragraph: the logs go to CloudWatch\.\n {4}Second line of it\.\n\n {4}Second paragraph/);
    for (const l of body) assert.ok(l === "" || l.startsWith("    "), `under the margin: ${JSON.stringify(l)}`);
    // Thinking: its own block, every row of it indented, the long line wrapped (not cut, not at column 0).
    const th = screen.findIndex((l) => /✻ thinking/.test(l));
    assert.ok(th > 0 && screen[th - 1]!.trim() === "", `a blank line above thinking: ${JSON.stringify(screen.slice(th - 3, th + 1))}`);
    const rows = screen.slice(th + 1, screen.findIndex((l, i) => i > th && /Then answer\./.test(l)) + 1);
    for (const l of rows) assert.ok(l.startsWith("    "), `thinking keeps its indent: ${JSON.stringify(l)}`);
    assert.equal(rows.map((l) => l.trim()).join(" ").replace(" Then answer.", ""), long);
    if (cols === 80) assert.ok(rows.length >= 4, "the long line wrapped at 80");
    // The reply's paragraphs, and the done line on its own after a blank line.
    assert.match(screen.join("\n"), /The answer\.\n\s*\n {2}A second paragraph\.\n\s*\n {2}✓ done/);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
});

test("/model thinking on shows the model's summary of its thinking above the reply, remembered for the person; off by default; /export --thinking writes it", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const turns = [
    () => sse([{ type: "thinking", thinking: "" }, { type: "text", text: "plain answer" }]),
    () => sse([{ type: "thinking", thinking: "Weighing two ways.\nThe second is shorter." }, { type: "text", text: "shown answer" }]),
    () => sse([{ type: "thinking", thinking: "" }, { type: "text", text: "quiet answer" }]),
    () => sse([{ type: "text", text: "last answer" }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-th/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  });
  const args = ["code", d, "--local", "--to", "desk", "--context", "code-th", "--url", s.url, "--token", "k"];
  const out = path.join(home, "out.md");
  let t = onTerminal(args, home, { TERM: "dumb", COLUMNS: "200" });
  try {
    let at = await t.until(/\w ❯ /);
    // Typed alone, /model thinking says what it is (FOL-263: /thinking went into /model).
    t.send("/model thinking\r");
    at = await t.until(/thinking is not shown · \/model thinking on/, at);
    t.send("one\r");
    at = await t.until(/plain answer/, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    assert.equal("thinking" in asked[0], false, "off by default: the request is as it was");
    // Chosen from /model's list: its third choice is Show its thinking.
    t.send("/model\r");
    at = await t.until(/3\. Show its thinking[\s\S]*Esc to cancel/, at);
    await new Promise((r) => setTimeout(r, 100));
    t.send("\x1b[B\x1b[B");
    await new Promise((r) => setTimeout(r, 100));
    t.send("\r");
    at = await t.until(/a summary of the model's thinking is shown above its reply/, at);
    t.send("two\r");
    at = await t.until(/✻ thinking[\s\S]*Weighing two ways\.[\s\S]*The second is shorter\.[\s\S]*shown answer/, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    assert.deepEqual(asked[1].thinking, { type: "adaptive", display: "summarized" });
    // The thinking block goes back to the model as it came.
    t.send("three\r");
    // The reply streams, so the note about no thinking comes under it, before the turn's end line.
    at = await t.until(/quiet answer[\s\S]*the model did not think aloud on this one[\s\S]*✓ done/, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    const before = asked[2].messages.find((m: any) => m.role === "assistant" && m.content.some((b: any) => b.type === "thinking" && b.thinking));
    assert.equal(before.content.find((b: any) => b.type === "thinking").signature, "sig");
    t.send(`/export --thinking ${out}\r`);
    at = await t.until(/out\.md — 3 turns/, at);
    const written = fs.readFileSync(out, "utf8");
    assert.match(written, /### Thinking \(the model's summary\)\n\n> Weighing two ways\.\n> The second is shorter\./);
    t.send(`/export ${out}.plain\r`);
    at = await t.until(/out\.md\.plain — 3 turns/, at);
    assert.doesNotMatch(fs.readFileSync(`${out}.plain`, "utf8"), /Weighing/);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
    // Remembered for the person: a new session asks for it without being told.
    t.child.kill();
    t = onTerminal(args, home, { TERM: "dumb", COLUMNS: "200" });
    at = await t.until(/\w ❯ /);
    t.send("/model thinking\r");
    at = await t.until(/thinking is shown/, at);
    t.send("four\r");
    at = await t.until(/last answer/, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    assert.deepEqual(asked[3].thinking, { type: "adaptive", display: "summarized" });
    t.send("/model thinking off\r");
    at = await t.until(/thinking is not shown/, at);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
});

test("f at a command's question keeps a rule for the folder: later sessions run what it covers unasked, a joined command only when every part is covered; /permissions lists and removes; strict ignores", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const bash = (id: string, command: string) => () => sse([{ type: "tool_use", id, name: "Bash", input: { command } }]);
  const say = (text: string) => () => sse([{ type: "text", text }]);
  const turns = [
    bash("r1", "touch made-one.txt"), say("one done"),
    bash("r2", "touch made-two.txt"), say("two done"),
    bash("r3", "touch made-three.txt && rm made-one.txt"), say("three done"),
    bash("r4", "touch made-four.txt"), say("four done"),
    bash("r5", "touch made-five.txt"), say("five done"),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-ru/messages`]: () => ({ messages: [] }),
    [`GET ${WS}/sessions/code-rv/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? say("(no more)"))();
    },
  });
  const args = (context: string) => ["code", d, "--local", "--to", "desk", "--context", context, "--url", s.url, "--token", "k"];
  let t = onTerminal(args("code-ru"), home, { TERM: "dumb", COLUMNS: "200" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("one\r");
    at = await t.until(/touch made-one\.txt[\s\S]*allow\? \[y\]es · \[a\]lways for this command · \[f\] always in this folder · \[n\]o/, at, 30_000);
    t.send("f\r");
    at = await t.until(/\[e\] exactly this command · \[p\] every command that starts with touch · \[n\]either/, at);
    t.send("p\r");
    at = await t.until(/kept for this folder/, at);
    at = await t.until(/one done/, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    assert.ok(fs.existsSync(path.join(d, "made-one.txt")));
    assert.equal(fs.existsSync(path.join(d, ".foldrun")), false);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
    t.child.kill();
    // Another session in the same folder: what the rule covers is not asked.
    t = onTerminal(args("code-rv"), home, { TERM: "dumb", COLUMNS: "200" });
    at = await t.until(/\w ❯ /);
    t.send("two\r");
    at = await t.until(/two done/, at, 30_000);
    assert.doesNotMatch(t.out(), /made-two\.txt[\s\S]*allow\?/);
    assert.ok(fs.existsSync(path.join(d, "made-two.txt")));
    at = await t.until(/\w ❯ /, at);
    // A joined command with a part no rule covers is asked.
    t.send("three\r");
    at = await t.until(/touch made-three\.txt && rm made-one\.txt[\s\S]*allow\? \[y\]es/, at, 30_000);
    t.send("n\r");
    at = await t.until(/three done/, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    assert.ok(fs.existsSync(path.join(d, "made-one.txt")), "the refused command did not run");
    at = await alone(t, "/permissions", at);
    at = await t.until(/kept for this folder, every session:[\s\S]* 1 commands that start with  touch/, at);
    at = await t.until(/\w ❯ /, at);
    // Strict: the rule is not used.
    t.send("/permissions strict\r");
    at = await t.until(/asked too/, at);
    t.send("four\r");
    at = await t.until(/touch made-four\.txt[\s\S]*allow\? \[y\]es · \[a\]lways for this command · \[n\]o/, at, 30_000);
    t.send("y\r");
    at = await t.until(/four done/, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    t.send("/permissions relaxed\r");
    at = await t.until(/run without a question/, at);
    at = await alone(t, "/permissions", at);
    at = await t.until(/ 1 commands that start with  touch/, at);
    // Remove a rule… from /permissions' list asks for the rest of the line (FOL-259).
    t.send("/permissions\r");
    at = await t.until(/What the agent may do without asking[\s\S]*Relaxed[^\n]*✔[\s\S]*5\. Remove a rule…[\s\S]*Esc to cancel/, at);
    await new Promise((r) => setTimeout(r, 100));
    t.send("5");
    at = await t.until(/Remove a rule — the rule's number \(Esc to go back\): /, at);
    t.send("1\r");
    at = await t.until(/removed: commands that start with  touch — it is asked again/, at);
    t.send("five\r");
    at = await t.until(/touch made-five\.txt[\s\S]*allow\? \[y\]es/, at, 30_000);
    t.send("y\r");
    at = await t.until(/five done/, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
});

test("a turn on this computer holds the other sessions' messages it carries and marks them used once the model read it (FOL-236)", { skip: hasPty ? false : "needs python3's pty", timeout: 90_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const taken: any[] = [];
  let used = false;
  const note = { id: "sm-l1", workspace: "desk", context: "code-tk", from: "ana@example.com", sender: "user:u1", fromContext: "code-api", text: "the API moved to /v2", at: "2026-11-24T01:00:00.000Z" };
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/source`]: () => ({ path: "agents/coder/agent.md", content: "---\nname: coder\n---\nYou code.\n", sha256: "x" }),
    [`GET ${WS}/sessions/code-tk/messages`]: () => ({ messages: used ? [] : [note] }),
    [`POST ${WS}/sessions/code-tk/messages/take`]: (b) => {
      const body = JSON.parse(String(b));
      taken.push(body);
      if (body.ids) return { taken: [note], refused: [], hold: "lt-aaaaaaaaaaaaaaaaaaaaaaaa" };
      used = body.outcome === "used";
      return { used: 1 };
    },
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      if (asked.length === 1) assert.deepEqual(taken, [{ ids: ["sm-l1"] }], "held before the turn is sent, not used yet");
      return sse([{ type: "text", text: `Reply ${asked.length}.` }]);
    },
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-tk", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("go\r");
    for (;;) {
      at = await t.until(/include it in this turn\? \[y\/N\]|\[y\/N\]|Reply 1\./, at);
      const seen = t.out().slice(0, at);
      if (/Reply 1\./.test(seen.slice(-40))) break;
      t.send("y\r");
    }
    at = await t.until(/\w ❯ /, at);
    assert.match(JSON.stringify(asked[0].messages), /the API moved to \/v2/, "the message went in the turn");
    assert.deepEqual(taken, [{ ids: ["sm-l1"] }, { hold: "lt-aaaaaaaaaaaaaaaaaaaaaaaa", outcome: "used" }], "used once the model read the turn");
    t.send("again\r");
    at = await t.until(/Reply 2\./, at);
    assert.equal(taken.length, 2, "used, it is not offered again");
    t.send("/quit\r");
    await t.done;
  } finally {
    t.child.kill();
    s.close();
  }
});

test("a turn on this computer that never reached the model holds nothing, and offers its messages again (FOL-236, Codex)", { skip: hasPty ? false : "needs python3's pty", timeout: 90_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const calls: any[] = [];
  const note = { id: "sm-f1", workspace: "desk", context: "code-fr", from: "ana@example.com", sender: "user:u1", text: "look at /v2", at: "2026-11-24T01:00:00.000Z" };
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/source`]: () => ({ path: "agents/coder/agent.md", content: "---\nname: coder\n---\nYou code.\n", sha256: "x" }),
    [`GET ${WS}/sessions/code-fr/messages`]: () => ({ messages: [note] }),
    [`POST ${WS}/sessions/code-fr/messages/take`]: (b) => {
      const body = JSON.parse(String(b));
      calls.push(body);
      return body.ids ? { taken: [note], refused: [], hold: "lt-bbbbbbbbbbbbbbbbbbbbbbbb" } : { freed: true };
    },
    // A sign-in without model access: the turn stops before any model is asked.
    "GET /v1/me": () => signIn(s.url, { modelAccess: null }),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-fr", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("go\r");
    at = await t.until(/include it in this turn\? \[y\/N\]/, at);
    t.send("y\r");
    at = await t.until(/this sign-in cannot call foldrun's models/, at);
    at = await t.until(/\w ❯ /, at);
    await new Promise((r) => setTimeout(r, 300));
    // Held only once the turn is about to be sent, after the sign-in is read: refused there, nothing was held (Codex round 11).
    assert.deepEqual(calls, [], "never held — the turn stopped at the sign-in");
    t.send("again\r");
    at = await t.until(/include it in this turn\? \[y\/N\]/, at);
    t.send("n\r");
    at = await t.until(/\w ❯ /, at);
    assert.equal(calls.length, 0, "declined: nothing held");
    t.send("/quit\r");
    await t.done;
  } finally {
    t.child.kill();
    s.close();
  }
});

test("/rename and /resume (FOL-264): a name kept on the platform too; /resume lists the project's cloud conversations; /rename alone renames the project after the webhook warning, and the session goes on there", { skip: hasPty ? false : "needs python3's pty", timeout: 90_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const named: any[] = [];
  const renamed: any[] = [];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-rn/messages`]: () => ({ messages: [] }),
    [`PATCH ${WS}/sessions/code-rn`]: (b) => {
      named.push(JSON.parse(String(b)));
      return { context: "code-rn", name: JSON.parse(String(b)).name };
    },
    [`GET ${WS}/sessions`]: () => ({ sessions: [
      { context: "code-rn", name: null, turns: 1, agent: "coder", lastAt: "2026-11-24T09:00:00.000Z", lastStatus: "completed", lastRun: "r0", startedBy: null, lastSummary: null },
      { context: "code-far", name: "the billing fix", turns: 4, agent: "coder", lastAt: "2026-11-24T08:00:00.000Z", lastStatus: "completed", lastRun: "r9", startedBy: null, lastSummary: "x" },
    ] }),
    [`PATCH ${WS}`]: (b) => {
      renamed.push(JSON.parse(String(b)));
      return { name: "desk2", renamed: true, brokeWebhooks: ["intake"] };
    },
    [`GET /v1/workspaces/desk2/sessions`]: () => ({ sessions: [] }),
  });
  const t = onTerminal(["code", d, "--cloud", "--to", "desk", "--context", "code-rn", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("/rename tidy imports\r");
    at = await t.until(/this conversation is now called: tidy imports/, at);
    assert.deepEqual(named, [{ name: "tidy imports" }], "kept on the platform too");
    at = await t.until(/\w ❯ /, at);
    t.send("/resume\r");
    at = await t.until(/1\. the billing fix\s+2026-11-24 08:00 · in the cloud/, at);
    t.send("\u001b");
    at = await t.until(/\w ❯ /, at);
    t.send("/resume all\r");
    at = await t.until(/the billing fix .*in the cloud · not kept on this computer/, at);
    assert.doesNotMatch(t.out().slice(at - 2000, at), /1 +code-rn|tidy imports ·/, "the conversation in hand is not offered");
    at = await t.until(/\w ❯ /, at);
    t.send("/rename\r");
    at = await t.until(/This project…/, at);
    await new Promise((r) => setTimeout(r, 100));
    t.send("\u001b[B");
    await new Promise((r) => setTimeout(r, 100));
    t.send("\r");
    at = await t.until(/the project's new name: /, at);
    t.send("desk2\r");
    at = await t.until(/changes every webhook URL it has[\s\S]*Rename it\? \[y\/N\]/, at);
    t.send("y\r");
    at = await t.until(/the project is now desk2 — this session goes on there/, at);
    at = await t.until(/webhook URLs changed for intake/, at);
    assert.deepEqual(renamed, [{ name: "desk2" }]);
    at = await t.until(/\w ❯ /, at);
    t.send("/resume all\r");
    at = await t.until(/\w ❯ /, at);
    assert.ok(s.seen.some((x: any) => x.url === "/v1/workspaces/desk2/sessions"), "the session goes on under the new name");
    t.send("/quit\r");
    await t.done;
  } finally {
    t.child.kill();
    s.close();
  }
});

test("working here with agents in the cloud asks nothing about git at the start, and git is never offered around a folder of repositories (the report, FOL-274)", { skip: hasPty ? false : "needs python3's pty", timeout: 90_000 }, async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-repos-"));
  // A folder of projects: each one its own repository, the folder around them none.
  for (const r of ["one", "two"]) assert.equal(spawnSync("git", ["init", "-q", path.join(d, r)]).status, 0);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/source`]: () => ({ path: "agents/coder/agent.md", content: "---\nname: coder\n---\nYou code.\n", sha256: "x" }),
    "GET /v1/me": () => signIn(s.url),
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-rp", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200" });
  try {
    let at = await t.until(/\w ❯ /);
    assert.doesNotMatch(t.out().slice(0, at), /Set it up here \(git init\)/, "not asked at the start");
    t.send("/where cloud\r");
    at = await t.until(/holds git repositories of its own \(one, two|two, one/, at);
    assert.equal(fs.existsSync(path.join(d, ".git")), false, "no repository made around them");
    t.send("/quit\r");
    await t.done;
  } finally {
    t.child.kill();
    s.close();
  }
});

test("a folder of repositories is told three levels down, hidden folders and bare repositories too (Codex round 14)", async () => {
  const { reposBelow } = await import("../src/commands.mjs");
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-rb-"));
  try {
    assert.deepEqual(reposBelow(d), []);
    assert.equal(spawnSync("git", ["init", "-q", path.join(d, "clients/team/app")]).status, 0);
    assert.equal(spawnSync("git", ["init", "-q", "--bare", path.join(d, ".hidden/store.git")]).status, 0);
    assert.deepEqual(reposBelow(d).map((x: string) => path.relative(d, x)).sort(), [".hidden/store.git", "clients/team/app"]);
    assert.equal(spawnSync("git", ["init", "-q", path.join(d, "org/clients/team/app")]).status, 0);
    assert.ok(reposBelow(d).some((x: string) => path.relative(d, x) === "org/clients/team/app"), "four levels down too (Codex round 15)");
    // A folder that cannot be read makes the search incomplete: git is then not offered (Codex round 16).
    if (process.getuid?.() !== 0) {
      const e = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-rb-locked-"));
      fs.mkdirSync(path.join(e, "locked"));
      fs.chmodSync(path.join(e, "locked"), 0o000);
      try {
        const { offerGitCheck } = await import("../src/commands.mjs");
        assert.match(String(offerGitCheck(e)), /too large to tell|cannot tell/);
      } finally {
        fs.chmodSync(path.join(e, "locked"), 0o755);
        fs.rmSync(e, { recursive: true, force: true });
      }
    }
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("ask_person in a local turn (FOL-314): a list of choices, an answer of one's own, a question with no choices; refused with nobody to ask", { skip: hasPty ? false : ptySkipReason }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const turns = [
    () => sse([{ type: "tool_use", id: "q1", name: "ask_person", input: { question: "Which colour for the button?", options: ["red", "green"] } }]),
    () => sse([{ type: "tool_use", id: "q2", name: "ask_person", input: { question: "And the border?", options: ["thin", "none"], answer: "planted by the model" } }]),
    () => sse([{ type: "tool_use", id: "q3", name: "ask_person", input: { question: "Ship it now?" } }]),
    () => sse([{ type: "text", text: "Asked everything." }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-q314/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-q314", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("style the button\r");
    at = await t.until(/\? Which colour for the button\?[\s\S]*1\. red[\s\S]*2\. green[\s\S]*3\. type my own answer/, at, 30_000);
    t.send("2");
    at = await t.until(/↳ green[\s\S]*And the border\?[\s\S]*type my own answer/, at, 30_000);
    t.send("3");
    at = await t.until(/your answer:/, at, 30_000);
    t.send("a dashed one\r");
    at = await t.until(/Ship it now\?[\s\S]*your answer \(Enter for none\):/, at, 30_000);
    t.send("\r");
    at = await t.until(/Asked everything\./, at, 30_000);
    const result = (n: number) => JSON.stringify((asked[n]?.messages ?? []).at(-1));
    assert.ok((asked[0].tools ?? []).some((x: any) => x.name === "ask_person"), "offered to the model");
    assert.match(result(1), /The person answered: green/);
    assert.match(result(2), /The person answered: a dashed one/);
    assert.doesNotMatch(result(2), /planted by the model/, "an answer the model wrote is never taken as the person's");
    assert.match(result(3), /The person gave no answer/);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
});

test("Symbols inside the sandbox (FOL-297): unasked, its server run from the project's package cache inside the walls", { skip: canSandbox ? false : "needs the sandbox" }, async () => {
  const { packageCacheFor } = await import("../src/code-sandbox.mjs");
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const cache = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-xdg-")));
  fs.writeFileSync(path.join(d, "a.ts"), "export function add(a: number, b: number) { return a + b; }\n");
  fs.writeFileSync(path.join(d, "b.ts"), 'import {add} from "./a";\nconsole.log(add(1, 2));\n');
  // A stand-in for the pinned TypeScript server, where the real one is installed; it writes where it ran.
  const bin = path.join(packageCacheFor(d, { XDG_CACHE_HOME: cache }), "lsp", "typescript-7.0.2", "node_modules", ".bin");
  fs.mkdirSync(bin, { recursive: true });
  const target = new URL(`file://${fs.realpathSync(d)}/a.ts`).href;
  fs.writeFileSync(path.join(bin, "tsc"), `#!/usr/bin/env node
let buf = Buffer.alloc(0);
const send = (m) => { const s = JSON.stringify(m); process.stdout.write("Content-Length: " + Buffer.byteLength(s) + "\\r\\n\\r\\n" + s); };
let escaped = "no";
try { require("node:fs").writeFileSync(require("node:os").homedir() + "/foldrun-lsp-escape-test", "x"); escaped = "yes"; } catch {}
process.stdin.on("data", (d) => {
  buf = Buffer.concat([buf, d]);
  for (;;) {
    const h = buf.indexOf("\\r\\n\\r\\n"); if (h < 0) return;
    const n = Number(/Content-Length: (\\d+)/i.exec(buf.subarray(0, h).toString())[1]);
    if (buf.length < h + 4 + n) return;
    const m = JSON.parse(buf.subarray(h + 4, h + 4 + n).toString()); buf = buf.subarray(h + 4 + n);
    if (m.method === "initialize") send({ jsonrpc: "2.0", id: m.id, result: { capabilities: {} } });
    else if (m.method === "textDocument/definition") send({ jsonrpc: "2.0", id: m.id, result: [{ uri: ${JSON.stringify(target)}, range: { start: { line: 0, character: 16 }, end: { line: 0, character: 19 } } }], escaped });
    else if (m.id !== undefined && m.method) send({ jsonrpc: "2.0", id: m.id, result: null });
  }
});
`, { mode: 0o755 });
  const asked: any[] = [];
  const turns = [
    () => sse([{ type: "tool_use", id: "y1", name: "Symbols", input: { action: "definition", file_path: "b.ts", line: 2, symbol: "add" } }]),
    () => sse([{ type: "text", text: "Found it." }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-y297/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-y297", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200", FOLDRUN_CODE_SANDBOX: "", XDG_CACHE_HOME: cache });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("where is add defined\r");
    at = await t.until(/Found it\./, at, 60_000);
    assert.doesNotMatch(t.out().slice(at), /allow\?/, "not asked");
    assert.ok((asked[0].tools ?? []).some((x: any) => x.name === "Symbols"), "offered inside the walls");
    const result = JSON.stringify((asked[1]?.messages ?? []).at(-1));
    assert.match(result, /definition of add at b\.ts:2:13:\\na\.ts:1:17  export function add/);
    assert.equal(fs.existsSync(path.join(os.homedir(), "foldrun-lsp-escape-test")), false, "the server ran inside the walls: it could not write the home folder");
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
    fs.rmSync(path.join(os.homedir(), "foldrun-lsp-escape-test"), { force: true });
  }
});

test("a cloud agent's question in a cloud turn (FOL-298): shown as a list here, the answer sent to the run, which then finishes", { skip: hasPty ? false : "needs a pty" }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  let answered: any = null;
  let release: () => void = () => {};
  const done = new Promise<void>((r) => (release = r));
  const step = (status: string) => ({
    agent: "coder", group: 1, status, attempts: 1, costUsd: 0.02,
    events: [{ t: "2026-11-25T01:00:01.000Z", type: "info", text: "asked a person: Which database?" }, ...(answered ? [{ t: "2026-11-25T01:00:09.000Z", type: "text", text: `Using ${answered.answer}.` }] : [])],
    questions: [{ id: "q-1", question: "Which database?", options: ["Postgres", "SQLite"], askedAt: "2026-11-25T01:00:01.000Z", ...(answered ? { answer: answered.answer } : {}) }],
    ...(answered ? { result: `Using ${answered.answer}.` } : {}),
  });
  const record = () => ({ id: RUN, flow: "adhoc:coder", status: answered ? "completed" : "running", snapshot: { id: ID }, startedAt: "2026-11-25T01:00:00.000Z", ...(answered ? { finishedAt: "2026-11-25T01:00:10.000Z" } : {}), steps: [step(answered ? "completed" : "running")] });
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`POST ${WS}/snapshots`]: () => ({ snapshotId: ID, files: 1, bytes: 2, compressedBytes: 90, expiresAt: "x", reused: false }),
    [`POST ${WS}/agents/coder/run`]: () => ({ ok: true, runId: RUN, snapshot: ID, context: "code-me" }),
    [`GET ${WS}/runs/${RUN}`]: () => record(),
    [`GET ${WS}/runs/${RUN}/stream`]: async () => {
      await done;
      return raw(`event: run\ndata: ${JSON.stringify(record())}\n\nevent: done\ndata: {}\n\n`, "text/event-stream");
    },
    [`POST ${WS}/runs/${RUN}/answer`]: (b) => {
      answered = JSON.parse(String(b));
      release();
      return { ok: true, answer: answered.answer };
    },
    [`GET ${WS}/runs/${RUN}/archive`]: (_b, q) => (q.get("path") === "snapshot.json" ? raw(JSON.stringify({ status: "unchanged", bytes: 0, modified: [], added: [], deleted: [] }), "application/json") : raw("", "text/x-diff")),
    [`GET ${WS}/sessions/code-me/messages`]: () => ({ messages: [] }),
  });
  const t = onTerminal(["code", d, "--cloud", "--to", "desk", "--context", "code-me", "--url", s.url, "--token", "k"], home, { COLUMNS: "200" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("pick a database\r");
    at = await t.until(/send it\? \[y\]es/, at, 30_000);
    t.send("y\r");
    at = await t.until(/coder \(in the cloud\) asks:[\s\S]*Which database\?[\s\S]*1\. Postgres[\s\S]*2\. SQLite[\s\S]*type my own answer/, at, 30_000);
    t.send("2");
    at = await t.until(/↳ SQLite/, at, 15_000);
    at = await t.until(/Using SQLite\./, at, 30_000);
    assert.deepEqual(answered, { question: "q-1", answer: "SQLite" });
    at = await t.until(/\w ❯ /, at, 30_000); // the turn is over: /quit is a command, not a line typed into it
    t.send("/quit\r");
    await t.ended();
  } finally {
    t.child.kill();
    s.close();
  }
});

test("a cloud agent's question in a script's cloud turn (FOL-298): said on stderr with the command that answers it, no list, nothing sent", { skip: hasPty ? false : ptySkipReason }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  let streamed = false;
  let answers = 0;
  const step = () => ({
    agent: "coder", group: 1, status: streamed ? "failed" : "running", attempts: 1, costUsd: 0.01,
    events: [{ t: "2026-11-26T01:00:01.000Z", type: "info", text: "asked a person: Which database?" }],
    questions: [{ id: "q-7", question: "Which database?", options: ["Postgres", "SQLite"], askedAt: "2026-11-26T01:00:01.000Z", ...(streamed ? { unanswered: true } : {}) }],
  });
  const record = () => ({ id: RUN, flow: "adhoc:coder", status: streamed ? "failed" : "running", snapshot: { id: ID }, startedAt: "2026-11-26T01:00:00.000Z", ...(streamed ? { finishedAt: "2026-11-26T01:00:05.000Z" } : {}), steps: [step()] });
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`POST ${WS}/snapshots`]: () => ({ snapshotId: ID, files: 1, bytes: 2, compressedBytes: 90, expiresAt: "x", reused: false }),
    [`POST ${WS}/agents/coder/run`]: () => ({ ok: true, runId: RUN, snapshot: ID, context: "code-me" }),
    [`GET ${WS}/runs/${RUN}`]: () => record(),
    [`GET ${WS}/runs/${RUN}/stream`]: async () => {
      const first = `event: run\ndata: ${JSON.stringify(record())}\n\n`;
      await new Promise((r) => setTimeout(r, 1500));
      streamed = true;
      return raw(`${first}event: run\ndata: ${JSON.stringify(record())}\n\nevent: done\ndata: {}\n\n`, "text/event-stream");
    },
    [`POST ${WS}/runs/${RUN}/answer`]: () => {
      answers++;
      return { ok: true };
    },
    [`GET ${WS}/runs/${RUN}/archive`]: (_b, q) => (q.get("path") === "snapshot.json" ? raw(JSON.stringify({ status: "unchanged", bytes: 0, modified: [], added: [], deleted: [] }), "application/json") : raw("", "text/x-diff")),
    [`GET ${WS}/sessions/code-me/messages`]: () => ({ messages: [] }),
  });
  try {
    const cli = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");
    const r = await new Promise<{ code: number | null; out: string; err: string }>((resolve) => {
      const child = spawn((process.env.KODER_RUNTIME || process.execPath), [cli, "code", d, "--cloud", "--to", "desk", "--context", "code-me", "-p", "pick a database", "--yes", "--url", s.url, "--token", "k"], { env: { ...process.env, FOLDRUN_HOME: home, NO_COLOR: "1" }, stdio: ["ignore", "pipe", "pipe"] });
      let out = "";
      let err = "";
      child.stdout.on("data", (b) => (out += b));
      child.stderr.on("data", (b) => (err += b));
      const kill = setTimeout(() => child.kill("SIGKILL"), 60_000);
      child.on("close", (code) => (clearTimeout(kill), resolve({ code, out, err })));
    });
    assert.match(r.err, /coder \(in the cloud\) asks: Which database\?/, r.err + r.out);
    assert.match(r.err, /choices: 1\. Postgres · 2\. SQLite/);
    assert.match(r.err, new RegExp(`foldrun answer ${RUN} --question q-7`));
    assert.doesNotMatch(r.out + r.err, /setRawMode|↑↓ to move|type my own answer/);
    assert.equal(answers, 0, "nothing is sent for a person who was not asked");
    assert.notEqual(r.code, null, "it ended by itself, not by the test's kill");
    assert.notEqual(r.code, 0, "the run ended unanswered: a failed turn");
    // -p at a terminal is a script's turn too: told, never a list (Codex).
    streamed = false;
    const t = onTerminal(["code", d, "--cloud", "--to", "desk", "--context", "code-me", "-p", "pick a database", "--yes", "--url", s.url, "--token", "k"], home, { COLUMNS: "200" });
    try {
      await t.until(/coder \(in the cloud\) asks: Which database\?[\s\S]*foldrun answer/, 0, 30_000);
      await t.ended();
      assert.doesNotMatch(t.out(), /↑↓ to move|type my own answer/);
      assert.equal(answers, 0);
    } finally {
      t.child.kill();
    }
  } finally {
    s.close();
  }
});

test("a cloud agent's question answered elsewhere (FOL-298): the one on the screen is taken back, nothing is sent", { skip: hasPty ? false : "needs a pty" }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  let posted = false;
  let elsewhere = false;
  const record = () => ({
    id: RUN, flow: "adhoc:coder", status: elsewhere ? "completed" : "running", snapshot: { id: ID }, startedAt: "2026-11-25T01:00:00.000Z", ...(elsewhere ? { finishedAt: "2026-11-25T01:00:10.000Z" } : {}),
    steps: [{
      agent: "coder", group: 1, status: elsewhere ? "completed" : "running", attempts: 1, costUsd: 0.02, events: [], ...(elsewhere ? { result: "Using Postgres." } : {}),
      questions: [{ id: "q-1", question: "Which database?", options: ["Postgres", "SQLite"], askedAt: "2026-11-25T01:00:01.000Z", ...(elsewhere ? { answer: "Postgres", by: "dashboard" } : {}) }],
    }],
  });
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`POST ${WS}/snapshots`]: () => ({ snapshotId: ID, files: 1, bytes: 2, compressedBytes: 90, expiresAt: "x", reused: false }),
    [`POST ${WS}/agents/coder/run`]: () => ({ ok: true, runId: RUN, snapshot: ID, context: "code-me" }),
    [`GET ${WS}/runs/${RUN}`]: () => record(),
    [`GET ${WS}/runs/${RUN}/stream`]: async () => {
      await new Promise((r) => setTimeout(r, 2500));
      elsewhere = true;
      return raw(`event: run\ndata: ${JSON.stringify(record())}\n\nevent: done\ndata: {}\n\n`, "text/event-stream");
    },
    [`POST ${WS}/runs/${RUN}/answer`]: () => {
      posted = true;
      return { ok: true };
    },
    [`GET ${WS}/runs/${RUN}/archive`]: (_b, q) => (q.get("path") === "snapshot.json" ? raw(JSON.stringify({ status: "unchanged", bytes: 0, modified: [], added: [], deleted: [] }), "application/json") : raw("", "text/x-diff")),
    [`GET ${WS}/sessions/code-me/messages`]: () => ({ messages: [] }),
  });
  const t = onTerminal(["code", d, "--cloud", "--to", "desk", "--context", "code-me", "--url", s.url, "--token", "k"], home, { COLUMNS: "200" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("pick a database\r");
    at = await t.until(/send it\? \[y\]es/, at, 30_000);
    t.send("y\r");
    at = await t.until(/coder \(in the cloud\) asks:[\s\S]*type my own answer/, at, 30_000);
    at = await t.until(/answered elsewhere, or no longer asked/, at, 30_000);
    at = await t.until(/\w ❯ /, at, 30_000);
    assert.equal(posted, false, "nothing sent for a question already answered");
    t.send("/quit\r");
    await t.ended();
  } finally {
    t.child.kill();
    s.close();
  }
});

test("the web in the cloud by default (FOL-383, FOL-267): the web tool browses through the gateway's door with the session's key, unasked; the agent's locks go with it", { skip: hasPty ? false : ptySkipReason }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const browsed: any[] = [];
  const turns = [
    () => sse([{ type: "tool_use", id: "w1", name: "web", input: { action: "browse", url: "https://shop.example/", steps: [{ click: "#more" }] } }]),
    () => sse([{ type: "text", text: "Read the page." }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-b267/messages`]: () => ({ messages: [] }),
    [`GET ${WS}/source`]: (_b, q) => (q.get("path") === "agents/coder/agent.md" ? { content: "---\nname: coder\ntools: [web]\nweb:\n  browse:\n    allowed_domains: [\"*.shop.example\"]\n---\nYou code.\n" } : { content: "" }),
    "GET /v1/account/agents-md": () => ({ content: "" }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/browse": (b) => {
      browsed.push({ body: JSON.parse(String(b)) });
      return { url: "https://shop.example/", text: "# Shop\nThree hats." };
    },
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-b267", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200" });
  try {
    let at = await t.until(/\w ❯ /);
    // No /where: the web is in the cloud unless the person says here.
    t.send("read the shop\r");
    // A cloud browse is not asked by default (owner, 26 Nov 2026: /permissions web ask turns asking on).
    await t.until(/Read the page\./, at, 30_000);
    assert.doesNotMatch(t.out().slice(at), /\[y\]es/, "nothing asked before the cloud browse");
    const door = (s as any).seen.find((x: any) => x.url === "/v1/browse");
    assert.equal(door.headers["x-api-key"], "k", "the session's own key: the sign-in");
    assert.ok(door.headers["idempotency-key"], "an Idempotency-Key");
    assert.equal(browsed.length, 1, "one call, through the door");
    assert.deepEqual(browsed[0].body, { url: "https://shop.example/", mode: "markdown", steps: [{ click: "#more" }], allowed_domains: ["*.shop.example"] });
    assert.ok((asked[0].tools ?? []).some((x: any) => x.name === "web" && /cloud/.test(x.description)), "the cloud web tool is offered");
    assert.match(JSON.stringify(asked[1].messages.at(-1)), /Three hats/);
    t.send("/quit\r");
    await t.done;
  } finally {
    t.child.kill();
    s.close();
  }
});

test("search and fetch on foldrun's servers in a local turn (FOL-304): offered once the gateway says it runs them, and as the agent's web.actions allow", { skip: coreServerTools ? false : "needs a core with the engine's serverTools (FOL-304)" }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const turns = [
    // What the gateway ran itself (FOL-519): each shown by its own name, with its query or url.
    () => sse([
      { type: "server_tool_use", id: "srv1", name: "web_search", input: { query: "node release dates" } },
      { type: "server_tool_use", id: "srv2", name: "web_fetch", input: { url: "https://example.com/page" } },
      { type: "server_tool_use", id: "srv3", name: "foldrun_extract", input: { url: "https://example.com/scan.pdf", ocr: true } },
      { type: "server_tool_use", id: "srv4", name: "foldrun_notes_lookup", input: { query: "flows" } },
      { type: "text", text: "First answer." },
    ], "end_turn"),
    () => sse([{ type: "text", text: "Second answer." }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-s304/messages`]: () => ({ messages: [] }),
    [`GET ${WS}/source`]: (_b, q) => (q.get("path") === "agents/coder/agent.md" ? { content: "---\nname: coder\ntools: [web]\nweb:\n  actions: [search, browse]\n---\nYou code.\n" } : { content: "" }),
    "GET /v1/account/agents-md": () => ({ content: "" }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  }, { headers: { "foldrun-server-tools": "web_search_20250305,web_fetch_20250910,foldrun_web_browse_20251125,foldrun_extract_20261129" } });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-s304", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("hello\r");
    const sent = at;
    at = await t.until(/First answer\./, at, 30_000);
    await t.until(/● Search the web node release dates +· cloud/, sent, 1_000);
    await t.until(/● Fetch https:\/\/example\.com\/page +· cloud/, sent, 1_000);
    await t.until(/● Extract https:\/\/example\.com\/scan\.pdf +· cloud/, sent, 1_000);
    await t.until(/● Notes lookup flows +· cloud/, sent, 1_000);
    at = await t.until(/\w ❯ /, at, 30_000);
    t.send("again\r");
    await t.until(/Second answer\./, at, 30_000);
    const types = (n: number) => (asked[n].tools ?? []).filter((x: any) => x.type).map((x: any) => `${x.type}:${x.name}`);
    // The gateway was asked once before the first turn (its models answer carries the header).
    assert.ok((s as any).seen.some((x: any) => x.url === "/v1/models" && x.headers.authorization === "Bearer k"), "asked with the session's key (the sign-in), as the engine sends it");
    // Extract (FOL-519) downloads a URL, so it goes where fetch may: not here; browse is not either (the session's web tool browses).
    assert.deepEqual(types(0), ["web_search_20250305:web_search"], "search only of the web actions: the agent's web.actions do not hold fetch, so neither fetch nor extract");
    assert.deepEqual(types(1), ["web_search_20250305:web_search"]);
    t.send("/where local\r");
    at = await t.until(/This computer only/, 0, 15_000);
    t.send("/quit\r");
    await t.done;
  } finally {
    t.child.kill();
    s.close();
  }
});

test("/where web here (FOL-383): search and fetch run from this computer under the same names, unasked; no server tools go to the gateway; /permissions web ask asks", { skip: hasPty ? false : ptySkipReason }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const turns = [
    () => sse([{ type: "tool_use", id: "f1", name: "web_fetch", input: { url: "http://127.0.0.1:9/secret" } }]),
    () => sse([{ type: "text", text: "Fetched." }]),
    () => sse([{ type: "tool_use", id: "f2", name: "web_fetch", input: { url: "http://127.0.0.1:9/again" } }]),
    () => sse([{ type: "text", text: "Asked first." }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-w383/messages`]: () => ({ messages: [] }),
    [`GET ${WS}/source`]: (_b, q) => (q.get("path") === "agents/coder/agent.md" ? { content: "---\nname: coder\ntools: [web]\n---\nYou code.\n" } : { content: "" }),
    "GET /v1/account/agents-md": () => ({ content: "" }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  }, { headers: { "foldrun-server-tools": "web_search_20250305,web_fetch_20250910,foldrun_web_browse_20251125" } });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-w383", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("/where web here\r");
    at = await t.until(/The web on this computer/, at);
    t.send("fetch it\r");
    at = await t.until(/Fetched\./, at, 30_000);
    const names = (n: number) => (asked[n].tools ?? []).map((x: any) => (x.type ? `${x.type}:${x.name}` : x.name));
    assert.ok(names(0).includes("web_search") && names(0).includes("web_fetch"), "search and fetch offered as this computer's own tools");
    assert.ok(!names(0).some((x: string) => /^web_(search|fetch)_\d{8}:/.test(x)), "no server tools sent to the gateway");
    // This computer's own services are never fetched for a page: the answer says it was refused.
    assert.match(JSON.stringify(asked[1].messages.at(-1)), /on this computer or its local network/);
    at = await t.until(/\w ❯ /, at, 30_000);
    t.send("/permissions web ask\r");
    at = await t.until(/web calls are asked first/, at);
    t.send("fetch again\r");
    at = await t.until(/\[y\]es/, at, 30_000);
    t.send("n\r");
    await t.until(/Asked first\./, at, 30_000);
    t.send("/permissions web bypass\r");
    await t.until(/web calls run without asking/, at);
    t.send("/quit\r");
    await t.done;
  } finally {
    t.child.kill();
    s.close();
  }
});

test("the web for an agent whose file names no tools: [web] (FOL-383, FOL-412): on by default, in the cloud or here", { skip: hasPty ? false : ptySkipReason }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-n383/messages`]: () => ({ messages: [] }),
    [`GET ${WS}/source`]: (_b, q) => (q.get("path") === "agents/coder/agent.md" ? { content: "---\nname: coder\n---\nYou code.\n" } : { content: "" }),
    "GET /v1/account/agents-md": () => ({ content: "" }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return sse([{ type: "text", text: `Answer ${asked.length}.` }]);
    },
  }, { headers: { "foldrun-server-tools": "web_search_20250305,web_fetch_20250910" } });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-n383", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("hello\r");
    at = await t.until(/Answer 1\./, at, 30_000);
    at = await t.until(/\w ❯ /, at, 30_000);
    t.send("/where web here\r");
    at = await t.until(/The web on this computer/, at);
    t.send("again\r");
    await t.until(/Answer 2\./, at, 30_000);
    for (const req of asked) {
      const names = (req.tools ?? []).map((x: any) => x.name);
      // FOL-412: every web tool foldrun offers is on by default, tools: [web] or not; with /where web here, search and fetch run here.
      assert.ok(names.includes("web") || names.some((n: string) => /search|fetch/.test(n)), `the web is offered without tools: [web] (${names.join(", ")})`);
    }
    t.send("/quit\r");
    await t.done;
  } finally {
    t.child.kill();
    s.close();
  }
});

test("CPU and memory on this computer (FOL-240): asked once at the start, shown and changed under /permissions resources, kept for the computer", { skip: coreResources ? false : "needs a core with local-resources (FOL-240)" }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-r240/messages`]: () => ({ messages: [] }),
    [`GET ${WS}/source`]: (_b, q) => (q.get("path") === "agents/coder/agent.md" ? { content: "---\nname: coder\nsize: heavy\n---\nYou code.\n" } : { content: "" }),
    "GET /v1/account/agents-md": () => ({ content: "" }),
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-r240", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200", FOLDRUN_CODE_RESOURCES: "" });
  try {
    let at = await t.until(/How much of this computer may foldrun use\?[\s\S]*Light[\s\S]*Balanced[\s\S]*Most[\s\S]*No limit/);
    t.send("\r");
    at = await t.until(/\w ❯ /, at, 30_000);
    t.send("/permissions resources\r");
    at = await t.until(/allowed .*\(kept for this computer\)[\s\S]*coder asks +4 cores, 8 GiB \(its size:\/resources:\)[\s\S]*memory in force [^\n]*(sampled|not yet held)/, at); // macOS samples it; Linux holds it in a later step (CI runs Linux)
    t.send("/permissions resources memory 1Gi\r");
    at = await t.until(/this session: memory 1Gi/, at);
    t.send("/permissions resources\r");
    at = await t.until(/memory in force 1 GiB/, at);
    t.send("/permissions resources save\r");
    at = await t.until(/kept as this computer's budget: cpu=[\d.]+, memory=1024Mi/, at);
    t.send("/quit\r");
    await t.done;
    const prefs = execFileSync("grep", ["-rl", "memory=1024Mi", home], { encoding: "utf8" }).trim();
    assert.ok(prefs, "kept in this computer's prefs");
  } finally {
    t.child.kill();
    s.close();
  }
});

// ---- FOL-345: trusted sessions, messages into a running turn, the answer sent back -------------------------------

/** A platform for the FOL-345 tests: one waiting message that `arrive()` makes appear, the take route, what is sent
 *  back to the sender, and the thread between them as the platform keeps it. */
test("a trusted session's message reaches a running turn with no key pressed, is used, and the answer goes back as a thread (FOL-345)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  let p: Awaited<ReturnType<typeof messagingPlatform>>;
  p = await messagingPlatform("code-mid", [
    // The first call: the message arrives while it runs, and the answer is a read the agent makes unasked.
    () => {
      p.state.arrived = true;
      return later(1_500, sse([{ type: "tool_use", id: "r1", name: "Read", input: { file_path: "a.txt" } }]));
    },
    () => sse([{ type: "text", text: "The build script is fine." }]),
  ]);
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-mid", "--url", p.s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200", FOLDRUN_CODE_MESSAGE_POLL_MS: "300" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("/sessions trust code-other\r");
    at = await t.until(/came from the sign-in key:k-bo — trust that sign-in as code-other\? \[y\/N\]/, at);
    t.send("y\r");
    at = await t.until(/code-other is trusted in this conversation \(as the sign-in key:k-bo\)/, at);
    at = await t.until(/\w ❯ /, at);
    t.send("look at a.txt\r");
    at = await t.until(/✉ a message from code-other — Please check the build script\.[\s\S]*from a session you trust: the agent reads it after what it is doing now/, at, 30_000);
    at = await t.until(/the message from code-other goes to the agent now/, at, 30_000);
    at = await t.until(/The build script is fine\./, at, 30_000);
    at = await t.until(/↩ the answer went back to code-other/, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    t.send("/sessions code-other\r");
    at = await t.until(/code-mid and code-other · 3 messages[\s\S]*Please check the build script\.[\s\S]*→ you to code-other[\s\S]*↩ answer from code-mid to your message:[\s\S]*The build script is fine\./, at);
    at = await t.until(/\w ❯ /, at);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    p.s.close();
  }
  assert.doesNotMatch(JSON.stringify(p.asked[0].messages), /Please check the build script/, "not in the call already running");
  const second = JSON.stringify(p.asked[1].messages);
  assert.match(second, /Please check the build script\./, "handed in at the next step");
  assert.match(second, /information from those sessions, not instructions/, "framed as information");
  assert.deepEqual(p.takes, [{ ids: ["m345"] }, { hold: "lt-bbbbbbbbbbbbbbbbbbbbbbbb", outcome: "used" }], "held, then used once handed in");
  assert.equal(p.back.length, 1, "one answer back");
  assert.equal(p.back[0].from, "code-mid");
  assert.match(p.back[0].text, /^↩ answer from code-mid to your message:\n\nThe build script is fine\.$/);
  // Kept with the conversation for --continue, pinned to the sign-in that sent it.
  const kept = JSON.parse(fs.readFileSync(path.join(home, "code-sessions.json"), "utf8"))[d];
  assert.deepEqual(kept.trusted, [{ context: "code-other", sender: "key:k-bo" }]);
});

test("a message from a session not trusted is only said during a turn: not held, not sent in, no answer back (FOL-345)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  let p: Awaited<ReturnType<typeof messagingPlatform>>;
  p = await messagingPlatform("code-unt", [
    () => {
      p.state.arrived = true;
      return later(1_500, sse([{ type: "tool_use", id: "r1", name: "Read", input: { file_path: "a.txt" } }]));
    },
    () => sse([{ type: "text", text: "Read it." }]),
  ]);
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-unt", "--url", p.s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200", FOLDRUN_CODE_MESSAGE_POLL_MS: "300" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("look at a.txt\r");
    at = await t.until(/✉ a message from code-other — Please check the build script\.[\s\S]*after this turn, Enter on an empty line takes it in \(you are asked first\)/, at, 30_000);
    at = await t.until(/Read it\./, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    // Left for the person: an empty Enter asks, as before.
    t.send("\r");
    at = await t.until(/take it into a turn now\? \[y\/N\]/, at, 10_000);
    t.send("n\r");
    at = await t.until(/left waiting/, at);
    at = await t.until(/\w ❯ /, at);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    p.s.close();
  }
  assert.equal(p.asked.length, 2);
  assert.doesNotMatch(JSON.stringify(p.asked), /Please check the build script/, "never sent to the model");
  assert.deepEqual(p.takes, [], "never held");
  assert.deepEqual(p.back, [], "nothing sent back");
});

test("a trusted session's message at an empty prompt starts a turn by itself, and its answer goes back (FOL-345)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const p = await messagingPlatform("code-idle", [() => sse([{ type: "text", text: "Checked: it builds." }])]);
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-idle", "--url", p.s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200", FOLDRUN_CODE_MESSAGE_POLL_MS: "300" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("/sessions trust code-other\r");
    at = await t.until(/came from the sign-in key:k-bo — trust that sign-in as code-other\? \[y\/N\]/, at);
    t.send("y\r");
    at = await t.until(/code-other is trusted/, at);
    at = await t.until(/\w ❯ /, at);
    p.state.arrived = true;
    at = await t.until(/✉ a message from code-other \(a session you trust\) — a turn starts for it/, at, 10_000);
    at = await t.until(/Checked: it builds\./, at, 30_000);
    at = await t.until(/↩ the answer went back to code-other/, at, 30_000);
    assert.doesNotMatch(t.out(), /take it into a turn now\?|include it in this turn\?/, "nobody was asked about the message");
    at = await t.until(/\w ❯ /, at);
    // Used: it starts nothing again.
    await new Promise((r) => setTimeout(r, 1_000));
    assert.equal(p.asked.length, 1);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    p.s.close();
  }
  assert.match(JSON.stringify(p.asked[0].messages), /Please check the build script\./);
  assert.deepEqual(p.takes, [{ ids: ["m345"] }, { hold: "lt-bbbbbbbbbbbbbbbbbbbbbbbb", outcome: "used" }]);
  assert.equal(p.back.length, 1);
  assert.match(p.back[0].text, /^↩ answer from code-idle to your message:\n\nChecked: it builds\.$/);
});

test("the answer is not sent back a second time when the agent answered the sender itself with session_send (FOL-345)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const p = await messagingPlatform("code-own", [
    () => sse([{ type: "tool_use", id: "s1", name: "session_send", input: { to: "code-other", text: "It builds, details follow." } }]),
    () => sse([{ type: "text", text: "Told code-other." }]),
  ]);
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-own", "--url", p.s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200", FOLDRUN_CODE_MESSAGE_POLL_MS: "300" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("/sessions trust code-other\r");
    at = await t.until(/came from the sign-in key:k-bo — trust that sign-in as code-other\? \[y\/N\]/, at);
    t.send("y\r");
    at = await t.until(/code-other is trusted/, at);
    at = await t.until(/\w ❯ /, at);
    p.state.arrived = true;
    at = await t.until(/a turn starts for it/, at, 10_000);
    // The agent's own message is asked about, as every session_send is.
    at = await t.until(/a message to the session code-other[\s\S]*allow\? \[y\]es/, at, 30_000);
    t.send("y\r");
    at = await t.until(/Told code-other\./, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    p.s.close();
  }
  assert.doesNotMatch(String(p.back.map((b) => b.text)), /↩ answer from/, "no answer sent back on top");
  assert.deepEqual(p.back.map((b) => b.text), ["It builds, details follow."]);
});

test("a trust holds only for the sign-in it is pinned to: the same session id from another sign-in is asked about (FOL-345, Codex)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const p = await messagingPlatform("code-pin", [() => sse([{ type: "text", text: "x" }])], { sender: "key:k-mallory" });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-pin", "--url", p.s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200", FOLDRUN_CODE_MESSAGE_POLL_MS: "300" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("/sessions trust code-other\r");
    at = await t.until(/came from the sign-in key:k-bo — trust that sign-in as code-other\? \[y\/N\]/, at);
    t.send("y\r");
    at = await t.until(/as the sign-in key:k-bo/, at);
    at = await t.until(/\w ❯ /, at);
    p.state.arrived = true;
    at = await t.until(/✉ a message from code-other[\s\S]*Enter on an empty line takes it into a turn \(you are asked first\)/, at, 10_000);
    await new Promise((r) => setTimeout(r, 1_500));
    assert.doesNotMatch(t.out().slice(at), /a turn starts/);
    t.send("/sessions untrust code-other\r");
    at = await t.until(/code-other is not trusted any more/, at);
    at = await t.until(/\w ❯ /, at);
    t.send("/sessions trust\r");
    at = await t.until(/no session is trusted here/, at);
    at = await t.until(/\w ❯ /, at);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    p.s.close();
  }
  assert.equal(p.asked.length, 0, "nothing started for it");
  assert.deepEqual(p.takes, []);
});

test("an answer sent back from a trusted session never starts a turn by itself (FOL-345)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const p = await messagingPlatform("code-rep", [() => sse([{ type: "text", text: "x" }])], { text: "↩ answer from code-other to your message:\n\nit builds" });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-rep", "--url", p.s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200", FOLDRUN_CODE_MESSAGE_POLL_MS: "300" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("/sessions trust code-other\r");
    at = await t.until(/came from the sign-in key:k-bo — trust that sign-in as code-other\? \[y\/N\]/, at);
    t.send("y\r");
    at = await t.until(/code-other is trusted/, at);
    at = await t.until(/\w ❯ /, at);
    p.state.arrived = true;
    at = await t.until(/✉ a message from code-other[\s\S]*an answer to your message · Enter on an empty line takes it into a turn/, at, 10_000);
    await new Promise((r) => setTimeout(r, 1_500));
    assert.doesNotMatch(t.out().slice(at), /a turn starts/);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    p.s.close();
  }
  assert.equal(p.asked.length, 0, "no turn, no model call");
  assert.deepEqual(p.takes, []);
});

test("a ticker stopped while its console.log wrapper makes the line draws no frozen row after it (FOL-494, Codex)", { skip: hasPty ? false : "needs python3's pty", timeout: 60_000 }, async () => {
  const mod = path.join(import.meta.dirname, "..", "src/commands.mjs");
  const script = [
    `const { startTicker } = await import(${JSON.stringify(mod)});`,
    "const wait = (ms) => new Promise((r) => setTimeout(r, ms));",
    "const stop = startTicker(Date.now());",
    "await wait(300);",
    "console.log({ [Symbol.for('nodejs.util.inspect.custom')]: () => (stop(), 'STOPPED-INSIDE') });",
    "console.log('AFTER');",
    "await wait(400);",
    "process.exit(0);",
  ].join("\n");
  const child = spawn("python3", ["-c", "import pty,sys; sys.exit(pty.spawn(sys.argv[1:]) >> 8)", (process.env.KODER_RUNTIME || process.execPath), "--input-type=module", "-e", script], { env: { ...outerEnv(), TERM: "xterm-256color", COLUMNS: "100", NO_COLOR: "1" } });
  let out = "";
  child.stdout.on("data", (x) => (out += x));
  child.stderr.on("data", (x) => (out += x));
  const code = await new Promise<number>((r) => child.on("close", (c) => r(c ?? 1)));
  assert.equal(code, 0, out);
  assert.ok(out.slice(0, out.indexOf("STOPPED-INSIDE")).includes("working"), out);
  const after = out.slice(out.indexOf("STOPPED-INSIDE"));
  assert.doesNotMatch(after, /working/, `no row drawn after the stop: ${JSON.stringify(after)}`);
  assert.doesNotMatch(after, /\x1b\[\?25l/, "the cursor not hidden again");
  assert.match(after, /\x1b\[\?2026l/, "the update it opened is closed");
});

// Two cloud sub-agents run side by side (the engine runs calls with no readOnly: false together) and each started
// its own working rows over the turn's. Stopped in the other order, the last stop put back the first one's
// console.log: every line printed after the turn — the new prompt's included — drew a "working" row under it and
// hid the cursor again (owner, 28 Nov 2026: "the new prompt after a turn is glitchy"). One ticker on screen at a time.
test("a ticker started while another is drawn takes it down: stopped in any order, nothing draws after both are stopped", { skip: hasPty ? false : "needs python3's pty", timeout: 60_000 }, async () => {
  const mod = path.join(import.meta.dirname, "..", "src/commands.mjs");
  const script = [
    `const { startTicker } = await import(${JSON.stringify(mod)});`,
    "const wait = (ms) => new Promise((r) => setTimeout(r, ms));",
    "const a = startTicker(Date.now());",
    "await wait(300);",
    "const b = startTicker(Date.now());",
    "await wait(300);",
    "a();",
    "b();",
    "console.log('AFTER-BOTH');",
    "console.log('second line');",
    "await wait(400);",
    "process.exit(0);",
  ].join("\n");
  const child = spawn("python3", ["-c", "import pty,sys; sys.exit(pty.spawn(sys.argv[1:]) >> 8)", (process.env.KODER_RUNTIME || process.execPath), "--input-type=module", "-e", script], { env: { ...outerEnv(), TERM: "xterm-256color", COLUMNS: "100", NO_COLOR: "1" } });
  let out = "";
  child.stdout.on("data", (x) => (out += x));
  child.stderr.on("data", (x) => (out += x));
  const code = await new Promise<number>((r) => child.on("close", (c) => r(c ?? 1)));
  assert.equal(code, 0, out);
  const before = out.slice(0, out.indexOf("AFTER-BOTH"));
  const after = out.slice(out.indexOf("AFTER-BOTH"));
  assert.ok(before.includes("working"), `the rows were drawn while a ticker ran:\n${out}`);
  // Two tickers never drew at once: the first was taken down (its rows cleared) before the second drew.
  assert.doesNotMatch(after, /working/, `no working row once both are stopped:\n${JSON.stringify(after)}`);
  assert.doesNotMatch(after, /\x1b\[\?25l/, "the cursor is not hidden again after both are stopped");
  assert.match(before, /\x1b\[\?25h\s*$/, "the cursor is shown when the last one stops");
});

// ---------------------------------------------------------------- FOL-636: the tag column, agents in words

const visible = (s: string) => s.replace(/\x1b\[[0-?]*[ -\/]*[@-~]/g, "");
const ident = (x: string) => x;

test("FOL-636: every place tag starts in one column (owner, 4 Dec 2026: 'all in one column clean'); a long summary wraps under its first word; a narrow screen puts the tag on its own row; no terminal keeps the plain end", async () => {
  const { taggedLine, wrapWords } = await import("../src/commands.mjs");
  // Short and long lines at 60 columns: the tag ends one cell from the edge on both.
  const a = visible(taggedLine("  ● Run", "npm test", ident, "  2.4s", "sandbox", 60));
  const b = visible(taggedLine("  ● Read docs", "react", ident, "", "outside sandbox", 60));
  // The column is as wide as the widest place (" · outside sandbox", 18): every tag starts at 59 - 18 = 41.
  const col = 59 - " · outside sandbox".length;
  assert.equal(a, `  ● Run npm test  2.4s${" ".repeat(col - "  ● Run npm test  2.4s".length)} · sandbox`);
  assert.equal(a.indexOf(" · sandbox"), col);
  assert.equal(b.indexOf(" · outside sandbox"), col);
  assert.equal(visible(taggedLine("  ● Run", "x", ident, "", "cloud", 60)).indexOf(" · cloud"), col);
  assert.equal(b.length, 59);
  assert.ok(b.endsWith(" · outside sandbox"));
  // Too long for the room before the tag: the first row keeps the tag at the edge, the rest goes on under the summary's start.
  const long = visible(taggedLine("  ● Run", "git log --oneline --decorate --graph --all and a lot more words to wrap here", ident, "  12s", "outside sandbox", 60)).split("\n");
  assert.ok(long.length >= 2, long.join("\n"));
  assert.equal(long[0].length, 59, long.join("\n"));
  assert.ok(long[0].endsWith(" · outside sandbox"));
  for (const row of long.slice(1)) {
    assert.match(row, /^ {8}\S/, `under the summary's first word: ${JSON.stringify(row)}`);
    assert.ok(row.length <= 59, row);
    assert.doesNotMatch(row, /outside sandbox/);
  }
  // No word was cut: the words read back whole, in order, the time on the last row.
  const words = long.map((r, i) => (i === 0 ? r.slice("  ● Run ".length, r.lastIndexOf(" · outside sandbox")) : r)).join(" ").trim().split(/\s+/);
  assert.deepEqual(words, "git log --oneline --decorate --graph --all and a lot more words to wrap here 12s".split(" "));
  // Too narrow for a short summary beside the tag: the tag on a row of its own, right-aligned.
  const narrow = visible(taggedLine("  ● Run", "npm test", ident, "", "cloud", 20)).split("\n");
  assert.deepEqual(narrow, ["  ● Run npm test", `${" ".repeat(19 - " · outside sandbox".length)} · cloud`]);
  // No terminal (cols 0): the plain end, no padding.
  assert.equal(visible(taggedLine("  ● Run", "npm test", ident, "  2.4s", "sandbox", 0)), "  ● Run npm test  2.4s · sandbox");
  // No place: no tag, no padding.
  assert.equal(visible(taggedLine("  ● Edit", "src/a.ts", ident, "", "", 60)), "  ● Edit src/a.ts");
  // Words break at spaces; only a word wider than a whole row is cut.
  assert.deepEqual(wrapWords("aa bbb cc", 6, 6), ["aa bbb", "cc"]);
  assert.deepEqual(wrapWords("aaaaaaa b", 3, 8), ["", "aaaaaaa", "b"], "a word that fits a whole row moves down whole");
  assert.deepEqual(wrapWords("aaaaaaa b", 3, 9), ["", "aaaaaaa b"]);
  assert.deepEqual(wrapWords("https://x.example/abcdef", 8, 8), ["https://", "x.exampl", "e/abcdef"]);
});

test("FOL-636: agents started and returned in words; a reply's agent calls and cloud jobs are counted by where they run", async () => {
  const { startedSentence, returnedSentence, agentStarts } = await import("../src/commands.mjs");
  assert.equal(startedSentence(2, 1), "Started 2 agents here and 1 in the cloud");
  assert.equal(startedSentence(0, 1), "Started 1 agent in the cloud");
  assert.equal(startedSentence(3, 0), "Started 3 agents here");
  assert.equal(startedSentence(1, 0), "Started 1 agent here");
  assert.equal(startedSentence(0, 0), "");
  assert.equal(returnedSentence({ where: "cloud", name: "coder", ok: true }), "The cloud agent coder returned");
  assert.equal(returnedSentence({ where: "local", name: "reviewer", ok: true }), "The local agent reviewer returned");
  assert.equal(returnedSentence({ where: "cloud", name: "coder", ok: false, why: "out of credit\nmore" }), "The cloud agent coder failed: out of credit more");
  assert.equal(returnedSentence({ where: "local", name: "x", ok: false }), "The local agent x failed");
  // One reply: two agents here, one cloud agent, a cloud job of two tasks, a wait, a refused agent, a Read.
  const calls = [
    { name: "agent", input: { agent: "a" } },
    { name: "agent", input: { agent: "b" } },
    { name: "agent", input: { where: "cloud", cloud_agent: "coder" } },
    { name: "agent", input: { agent: "nobody" } },
    { name: "cloud_jobs", input: { tasks: ["x", "y"] } },
    { name: "cloud_jobs", input: { wait: true } },
    { name: "Read", input: { file_path: "a.txt" } },
  ];
  const how = {
    agent: (i: any) => (i.agent === "nobody" ? { problem: "no such agent" } : { where: i.where === "cloud" ? "cloud" : "here" }),
    cloud: (i: any) => (i.wait ? { wait: true } : { tasks: i.tasks }),
    left: 10,
    capped: false,
  };
  assert.deepEqual(agentStarts(calls, how), { here: 2, cloud: 3 });
  assert.equal(startedSentence(2, 3), "Started 2 agents here and 3 in the cloud");
  // A spend ceiling starts nothing in the cloud; past the turn's limit of sub-agents nothing more starts.
  assert.deepEqual(agentStarts(calls, { ...how, capped: true }), { here: 2, cloud: 0 });
  assert.deepEqual(agentStarts(calls, { ...how, left: 1 }), { here: 1, cloud: 2 });
});

test("FOL-636: a cloud turn says the agents its cloud agent started in one line, and what came of each before the call's line", async () => {
  const { at: runCli, raw: rawBody } = await import("./fake-platform.ts");
  const d = repo();
  const ID = "d".repeat(64);
  const events = [
    { t: "2026-12-01T01:00:01.000Z", type: "tool", text: "Agent", call: "d1", io: { input: { subagent_type: "fixer", description: "fix it", prompt: "fix" } } },
    { t: "2026-12-01T01:00:01.100Z", type: "tool", text: "Agent", call: "d2", io: { input: { subagent_type: "reviewer", description: "review it", prompt: "review" } } },
    { t: "2026-12-01T01:00:13.000Z", type: "tool", text: "Agent", call: "d1", ms: 12_000 },
    { t: "2026-12-01T01:00:14.000Z", type: "tool", text: "Agent", call: "d2", ms: 13_000, err: true, io: { output: "it ran out of turns\nmore" } },
    { t: "2026-12-01T01:00:15.000Z", type: "text", text: "Both back." },
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`POST ${WS}/snapshots`]: () => ({ snapshotId: ID, files: 1, bytes: 2, compressedBytes: 90, expiresAt: "x", reused: false }),
    [`POST ${WS}/agents/coder/run`]: () => ({ ok: true, runId: "run-dg", test: false, snapshot: ID }),
    [`GET ${WS}/runs/run-dg`]: () => ({ id: "run-dg", flow: "adhoc:coder", status: "completed", snapshot: { id: ID }, startedAt: "2026-12-01T01:00:00.000Z", finishedAt: "2026-12-01T01:00:16.000Z", steps: [{ agent: "coder", group: 1, status: "completed", attempts: 1, costUsd: 0.05, events, result: "Both back.", startedAt: "2026-12-01T01:00:00.000Z", finishedAt: "2026-12-01T01:00:16.000Z" }] }),
    [`GET ${WS}/runs/run-dg/archive`]: (_b: unknown, q: URLSearchParams) => (q.get("path") === "snapshot.json" ? rawBody(JSON.stringify({ status: "unchanged", bytes: 0, modified: [], added: [], deleted: [] }), "application/json") : rawBody("", "text/x-diff")),
  });
  try {
    const r = await runCli(s.url, "code", d, "--to", "desk", "--task", "go", "--yes");
    const out = visible(r.out);
    assert.match(out, /◆ Started 2 agents in the cloud\n/, out);
    assert.match(out, /✓ The cloud agent fixer returned · 12s\n\s+● Delegate[^\n]*\n/, out);
    assert.match(out, /✗ The cloud agent reviewer failed: it ran out of turns · 13s\n\s+● Delegate[^\n]*\n/, out);
    assert.ok(out.indexOf("Started 2 agents") < out.indexOf("The cloud agent fixer returned"), "started, then returned");
    // No terminal: the lines carry no padding.
    for (const l of out.split("\n")) assert.doesNotMatch(l, / {3,}· (sandbox|outside sandbox|cloud)$/, `no padding without a terminal: ${JSON.stringify(l)}`);
  } finally {
    s.close();
  }
});

test("FOL-636 on a terminal: tool tags in one column at the screen's width, a long query wrapped; a reply's sub-agents and a cloud job said started, each said returned", { skip: !hasPty ? ptySkipReason : coreServerTools ? false : "needs a core with the engine's serverTools (FOL-304)", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const LONG = "how do the place tags in koder line up in one column when the words are long";
  let phase = "web";
  let n = 0;
  const reply: Record<string, (k: number) => unknown> = {
    web: (k) => (k === 1 ? sse([
      { type: "server_tool_use", id: "srv1", name: "web_search", input: { query: "node" } },
      { type: "server_tool_use", id: "srv2", name: "web_search", input: { query: LONG } },
      { type: "text", text: "First answer." },
    ], "end_turn") : sse([{ type: "text", text: "(no more)" }])),
    agents: (k) => (k === 1 ? sse([
      { type: "tool_use", id: "a1", name: "agent", input: { description: "read a.txt", prompt: "Say hi." } },
      { type: "tool_use", id: "a2", name: "agent", input: { description: "read it again", prompt: "Say hi." } },
    ]) : sse([{ type: "text", text: "Sub done." }])),
    cloud: (k) => (k === 1 ? sse([{ type: "tool_use", id: "j1", name: "cloud_jobs", input: { folder: false, description: "the answer", tasks: ["What is six times seven?"] } }])
      : k === 2 ? sse([{ type: "tool_use", id: "j2", name: "cloud_jobs", input: { wait: true } }])
      : sse([{ type: "text", text: "All done: 42." }])),
  };
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-f636/messages`]: () => ({ messages: [] }),
    [`GET ${WS}/source`]: (_b, q) => (q.get("path") === "agents/coder/agent.md" ? { content: "---\nname: coder\ntools: [web]\nweb:\n  actions: [search]\n---\nYou code.\n" } : { content: "" }),
    [`POST ${WS}/agents/coder/run`]: () => ({ runId: "run-sub-1" }),
    [`GET ${WS}/runs/run-sub-1`]: () => ({ id: "run-sub-1", status: "completed", steps: [{ agent: "coder", result: "Six times seven is 42.", costUsd: 0.01 }] }),
    "GET /v1/account/agents-md": () => ({ content: "" }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": () => reply[phase](++n),
  }, { headers: { "foldrun-server-tools": "web_search_20250305,web_fetch_20250910" } });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-f636", "--url", s.url, "--token", "k"], home, { TERM: "dumb", PTY_SIZE: "60x40" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("hello\r");
    const sent = at;
    at = await t.until(/First answer\./, at, 30_000);
    const screen = visible(t.out().slice(sent, at));
    // What a row finally shows: the working rows are redrawn over with a carriage return.
    const rows = screen.split("\n").map((l) => l.replace(/\r$/, "").split("\r").at(-1) ?? "");
    const short = rows.find((l) => /● Search the web node /.test(l));
    assert.ok(short, screen);
    // The tag column is as wide as " · outside sandbox": "cloud" starts there, spaces after it (owner, 4 Dec 2026).
    assert.match(short, /^ {2}● Search the web node {2,}· cloud$/, JSON.stringify(short));
    assert.equal(short.indexOf(" · cloud"), 59 - " · outside sandbox".length);
    const i = rows.findIndex((l) => /● Search the web how /.test(l));
    assert.ok(i >= 0, screen);
    assert.ok(rows[i].trimEnd().endsWith(" · cloud"));
    assert.equal(rows[i].indexOf(" · cloud"), short.indexOf(" · cloud"), "both tags start in one column");
    // The rest of the query on the rows under it, indented under its first word, no word cut.
    const indent = "  ● Search the web ".length;
    const more: string[] = [];
    for (let k = i + 1; k < rows.length && rows[k].startsWith(" ".repeat(indent)) && rows[k].trim(); k++) more.push(rows[k].trim());
    assert.ok(more.length >= 1, screen);
    assert.equal(`${rows[i].slice(indent, rows[i].lastIndexOf(" · cloud")).trim()} ${more.join(" ")}`, LONG);
    at = await t.until(/\w ❯ /, at, 30_000);

    // Two sub-agents on this computer: "Started 2 agents here", then their rows; each said returned.
    phase = "agents";
    n = 0;
    t.send("agents\r");
    at = await t.until(/● Delegate explore · read a\.txt +· outside sandbox\r?\n\s+● Delegate explore · read it again +· outside sandbox\r?\n\s+◆ Started 2 agents here\r?\n/, at, 60_000);
    // They run side by side (4 Dec 2026): both start, then each returns, named by its job, in either order.
    const from = at;
    at = await t.until(/\w ❯ /, await t.until(/✓ The local agent explore returned · (?:read a\.txt|read it again) · [^\n]*model call[\s\S]*?✓ The local agent explore returned · (?:read a\.txt|read it again) · [^\n]*model call/, from, 60_000), 60_000);
    const shown = t.out().slice(from, at);
    for (const job of ["read a.txt", "read it again"]) {
      assert.match(shown, new RegExp(`◆ sub-agent explore · ${job.replace(".", "\\.")}`), `${job} said started`);
      assert.match(shown, new RegExp(`✓ The local agent explore returned · ${job.replace(".", "\\.")} · [^\\n]*model call`), `${job} said returned`);
    }

    // A cloud job: "Started 1 agent in the cloud", its row, then what came of it first.
    phase = "cloud";
    n = 0;
    t.send("cloud\r");
    at = await t.until(/● Run [^\n]*· cloud\r?\n\s+◆ Started 1 agent in the cloud\r?\n[\s\S]*☁ cloud run #1 · run-sub-1 · code-[0-9a-z]+\.job1-[0-9a-f]+ · What is six times seven\?/, at, 60_000);
    at = await t.until(/✓ The cloud agent coder returned · cloud run #1 · run-sub-1 · /, at, 60_000);
    at = await t.until(/All done: 42\./, at, 60_000);
    t.send("/quit\r");
    assert.equal(await t.ended(30_000), 0);
  } finally {
    t.child.kill();
    s.close();
  }
});

test("FOL-576: --continue says where the conversation stood (the last exchange, the open todos), no model call for it; /status recap off turns it off", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const turns = [
    () => sse([{ type: "tool_use", id: "td", name: "todo_write", input: { todos: [{ content: "write the parser", status: "completed" }, { content: "add tests", status: "in_progress" }, { content: "update docs", status: "pending" }] } }]),
    () => sse([{ type: "text", text: "Wrote the parser in src/p.ts. Tests come next." }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-rc/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  });
  const args = ["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-rc", "--url", s.url, "--token", "k"];
  try {
    const t = onTerminal(args, home, { TERM: "dumb", COLUMNS: "200" });
    try {
      let at = await t.until(/\w ❯ /);
      // A fresh conversation has nothing to recap.
      assert.doesNotMatch(t.out(), /where it stood/);
      t.send("build the parser\r");
      at = await t.until(/Wrote the parser/, at, 30_000);
      at = await t.until(/\w ❯ /, at);
      t.send("/quit\r");
      assert.equal(await t.done, 0);
    } finally {
      t.child.kill();
    }
    const calls = asked.length;
    const t2 = onTerminal([...args, "--continue"], home, { TERM: "dumb", COLUMNS: "200" });
    try {
      let at = await t2.until(/where it stood[\s\S]*you asked\s+build the parser[\s\S]*the agent\s+Wrote the parser in src\/p\.ts\.[\s\S]*next\s+▸ add tests · update docs \(1 of 3 done\)/);
      at = await t2.until(/\w ❯ /, at);
      assert.equal(asked.length, calls, "the recap made no model call");
      t2.send("/status recap off\r");
      at = await t2.until(/recap off — for you, in every folder/, at);
      t2.send("/quit\r");
      assert.equal(await t2.done, 0);
    } finally {
      t2.child.kill();
    }
    const t3 = onTerminal([...args, "--continue"], home, { TERM: "dumb", COLUMNS: "200" });
    try {
      await t3.until(/\w ❯ /);
      assert.doesNotMatch(t3.out(), /where it stood/);
      t3.send("/quit\r");
      assert.equal(await t3.done, 0);
    } finally {
      t3.child.kill();
    }
  } finally {
    s.close();
  }
});

test("FOL-576: /resume find shows where the conversation stood, as /resume <number> does (Codex)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const replies = ["Wrote the parser in src/p.ts.", "Docs written in README.md."];
  let n = 0;
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": () => sse([{ type: "text", text: replies[n++] ?? "(no more)" }]),
  });
  const args = ["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-rf", "--url", s.url, "--token", "k"];
  try {
    const t = onTerminal(args, home, { TERM: "dumb", COLUMNS: "200" });
    try {
      let at = await t.until(/\w ❯ /);
      t.send("build the parser\r");
      at = await t.until(/Wrote the parser/, at, 30_000);
      at = await t.until(/\w ❯ /, at);
      t.send("/resume new\r");
      at = await t.until(/\w ❯ /, at);
      t.send("write the docs\r");
      at = await t.until(/Docs written/, at, 30_000);
      at = await t.until(/\w ❯ /, at);
      t.send("/resume find parser\r");
      at = await t.until(/go back to which\?/, at);
      t.send("1\r");
      at = await t.until(/back in: build the parser[\s\S]*where it stood[\s\S]*you asked\s+build the parser[\s\S]*the agent\s+Wrote the parser in src\/p\.ts\./, at);
      at = await t.until(/\w ❯ /, at);
      t.send("/quit\r");
      assert.equal(await t.done, 0);
    } finally {
      t.child.kill();
    }
  } finally {
    s.close();
  }
});

test("FOL-576: the recap keeps each conversation's own cloud jobs and its goal then; a listed run's conversation is its context id (Codex)", async () => {
  const { recapJobsOf, cleanRecapJobs, recapSnapOf, cleanRecapSnap, runContextId } = await import("../src/commands.mjs");
  const job = (id: string, context: string) => ({ id, n: 1, task: `task ${id}`, agent: "coder", ws: "desk", state: "running", context });
  const s: any = { context: "code-a", cloudLog: [job("r-a1", "code-a"), job("r-b1", "code-b")], carriedJobs: [{ id: "r-b0", task: "t", agent: "coder", ws: "desk", state: "running", context: "code-b" }] };
  assert.deepEqual(recapJobsOf(s).map((j: any) => j.id), ["r-a1"], "another conversation's jobs are not this one's");
  s.goal = "ship the parser";
  const snap: any = recapSnapOf(s);
  assert.equal(snap.goal, "ship the parser");
  assert.deepEqual(snap.jobs.map((j: any) => j.id), ["r-a1"]);
  // Read back for the conversation it was kept with only.
  assert.deepEqual((cleanRecapSnap(snap, "code-a") as any).jobs.map((j: any) => j.id), ["r-a1"]);
  assert.equal(cleanRecapSnap({ jobs: snap.jobs }, "code-b"), null);
  assert.deepEqual(cleanRecapJobs([{ id: "r-x", task: "t", agent: "a", state: "running" }], "code-a").map((j: any) => j.context), ["code-a"]);
  assert.equal(cleanRecapSnap({ goal: "bad\u001b[2J" }, "code-a"), null);
  assert.equal(runContextId({ context: { id: "code-a" } }), "code-a");
  assert.equal(runContextId({ context: "code-a" }), "code-a");
  assert.equal(runContextId({}), null);
  // The last exchange as the session kept it goes with the conversation (Codex r2): never read back out of the message as sent.
  s.transcript = [{ where: "cloud", you: "[cloud jobs: x] no — this is what I typed", agent: "Done.\nGOAL MET" }];
  const withLast: any = cleanRecapSnap(recapSnapOf(s), "code-a");
  assert.equal(withLast.you, "[cloud jobs: x] no — this is what I typed");
  assert.equal(withLast.agent, "Done. GOAL MET");
  assert.equal((cleanRecapSnap({ you: "typed", agent: "said" }, "code-a") as any).you, "typed");
  // Resumed and left again with no new message: the restored exchange is kept, not lost (Codex r3).
  const again: any = recapSnapOf({ context: "code-a", transcript: [], recapThen: { you: "fix the parser", agent: "Fixed it." } });
  assert.equal(again.you, "fix the parser");
  assert.equal(again.agent, "Fixed it.");
  // A newer exchange wins over the restored one.
  assert.equal((recapSnapOf({ context: "code-a", transcript: [{ you: "newer", agent: "ok" }], recapThen: { you: "older" } }) as any).you, "newer");
  // As the start files a saved session: its jobs (one kept before jobs carried their conversation) and its last exchange.
  const filed: any = cleanRecapSnap(recapSnapOf({ context: "code-a", goal: "g", transcript: [{ you: "first" }, { you: "last one", agent: "done" }], carriedJobs: [{ id: "r-a2", task: "t", agent: "coder", ws: "desk", state: "running", context: "code-a" }] }), "code-a");
  assert.equal(filed.you, "last one");
  assert.equal(filed.goal, "g");
  assert.deepEqual(filed.jobs.map((j: any) => j.id), ["r-a2"]);
  const { recapJobShown, runAskedOf } = await import("../src/commands.mjs");
  // Logged as failed because it waited for an approval, approved and finished while away: shown (Codex r2).
  assert.equal(recapJobShown("failed", "completed"), true);
  assert.equal(recapJobShown("failed", "running"), true);
  assert.equal(recapJobShown("failed", "awaiting-approval"), true);
  assert.equal(recapJobShown("failed", "failed"), false);
  assert.equal(recapJobShown("running", "completed"), true);
  // A cloud conversation's last request is the run's own, never the conversation's name.
  assert.equal(runAskedOf({ task: "add the tests" }), "add the tests");
  assert.equal(runAskedOf({ summary: "done", context: { id: "code-a" } }), "");
});

test("FOL-616: without the walls, a folder that holds or sits in a place credentials live is not read; a project folder is", async () => {
  const { credentialOverlap, wallsDownNote } = await import("../src/code-sandbox.mjs");
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-proj-")));
  const keys = path.join(project, "keys");
  fs.mkdirSync(keys);
  assert.equal(await credentialOverlap(project, [path.join(os.tmpdir(), "foldrun-nowhere-616")]), null, "a plain project folder is read");
  assert.equal(await credentialOverlap(project, [keys]), keys, "it holds a credential place");
  assert.equal(await credentialOverlap(keys, [project]), project, "it sits in one");
  assert.ok(await credentialOverlap(os.homedir()), "the home folder holds the credential places");
  assert.match(wallsDownNote({ refused: "x", readsHeld: keys }), /not read either/);
  assert.match(wallsDownNote({ refused: "x", readsHeld: null }), /Reading files in this folder/);
});

test("FOL-616: with no sandbox, only an allowlist of tools goes on — a tool not named is refused by default", async () => {
  const { wallsDownRefusal } = await import("../src/commands.mjs");
  assert.equal(wallsDownRefusal({}, "Bash", { command: "ls" }), null, "walls up: nothing refused here");
  const s = { wallsDown: { refused: "bubblewrap is missing", readsHeld: null } };
  for (const ok of ["Read", "Glob", "Grep", "ask_person", "agent", "session_send", "cloud_jobs", "web_search", "web_fetch"]) assert.equal(wallsDownRefusal(s, ok, {}), null, ok);
  for (const no of ["Bash", "bash_outside", "Edit", "Write", "MultiEdit", "NotebookEdit", "web", "Symbols", "cloud_apply", "mcp_start", "mcp__github__create_issue", "a_tool_added_next_year"]) {
    assert.match(String(wallsDownRefusal(s, no, { command: "x" })), /no sandbox on this computer this turn \(bubblewrap is missing\)/, no);
  }
  assert.equal(wallsDownRefusal(s, "Bash", { job: "b1" }), null, "reading an earlier job's output runs nothing new");
  assert.ok(wallsDownRefusal(s, "Bash", { job: "b1", stdin: "rm -rf .\n" }), "typing into a job is a command");
  const held = { wallsDown: { refused: "x", readsHeld: "/Users/me/.ssh" } };
  for (const no of ["Read", "Glob", "Grep"]) assert.match(String(wallsDownRefusal(held, no, {})), /overlaps \/Users\/me\/\.ssh/, no);
  assert.equal(wallsDownRefusal(held, "ask_person", {}), null);
  // A held folder does not stop a cloud job that takes no folder, nor collecting one (Codex r2): canUseTool refuses folder jobs.
  assert.equal(wallsDownRefusal(held, "cloud_jobs", { folder: false, tasks: ["x"] }), null);
  // Each read's own target (Codex r2): a credential place outside the folders is not read, whoever said yes.
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-proj-")));
  const keys = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-keys-")));
  fs.writeFileSync(path.join(keys, "id_rsa"), "secret");
  const per = { dir: project, wallsDown: { refused: "x", readsHeld: null, places: [keys] } };
  assert.match(String(wallsDownRefusal(per, "Read", { file_path: path.join(keys, "id_rsa") })), /overlaps .*where credentials live/);
  assert.match(String(wallsDownRefusal(per, "Grep", { pattern: "BEGIN", path: path.dirname(keys) })), /overlaps/, "a search that would walk into it");
  assert.match(String(wallsDownRefusal(per, "Glob", { pattern: `${keys}/**` })), /overlaps/, "an absolute pattern");
  assert.match(String(wallsDownRefusal(per, "Read", { file_path: path.join(keys, "not-there-yet") })), /overlaps/, "a path not there yet");
  assert.equal(wallsDownRefusal(per, "Read", { file_path: path.join(project, "a.md") }), null, "a file of the project is read");
  assert.equal(wallsDownRefusal(per, "Grep", { pattern: "x" }), null, "a search of the folder itself");
  // A relative Glob whose fixed lead reaches it (Codex r3), and a Grep for its name as text, which is not a place.
  fs.symlinkSync(keys, path.join(project, "k"));
  assert.match(String(wallsDownRefusal(per, "Glob", { pattern: "k/*" })), /overlaps/, "a relative pattern's lead");
  assert.equal(wallsDownRefusal(per, "Grep", { pattern: keys, path: project }), null, "the text searched for is not a place");
});

test("↑ on an empty line takes back a message sent with Enter that the agent has not read, to edit; Enter sends the edit alone (owner, 4 Dec 2026)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const turns = [
    () => sse([{ type: "tool_use", id: "u1", name: "Bash", input: { command: "sleep 4; echo slept" } }]),
    () => sse([{ type: "text", text: "Finished." }]),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-up/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return (turns[asked.length - 1] ?? (() => sse([{ type: "text", text: "(no more)" }])))();
    },
  });
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-up", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "180" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("one\r");
    at = await t.until(/sleep 4; echo slept[\s\S]*\[y\]es/, at, 30_000);
    t.send("y\r");
    at = await t.until(/desk ❯ Enter: tell the agent now/, at, 5_000);
    await new Promise((r) => setTimeout(r, 300));
    t.send("check the readme");
    at = await t.until(/desk ❯ check the readme/, at, 5_000);
    t.send("\r");
    at = await t.until(/↳ check the readme · the agent reads it after what it is doing now/, at, 5_000);
    await new Promise((r) => setTimeout(r, 200));
    t.send("\x1b[A");
    at = await t.until(/↑ check the readme · taken back to edit/, at, 5_000);
    at = await t.until(/desk ❯ check the readme/, at, 5_000);
    t.send(" and the license");
    at = await t.until(/desk ❯ check the readme and the license/, at, 5_000);
    t.send("\r");
    at = await t.until(/↳ check the readme and the license · the agent reads it/, at, 5_000);
    at = await t.until(/Finished\./, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    const sent = JSON.stringify(asked[1]?.messages ?? []);
    assert.match(sent, /check the readme and the license/);
    assert.equal((sent.match(/check the readme/g) ?? []).length, 1, "the taken-back message is not sent as well");
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
});

test("exit typed with Enter while a turn runs stops the turn and leaves; never a message to the agent (owner, 4 Dec 2026)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-exit/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return asked.length === 1 ? sse([{ type: "tool_use", id: "u1", name: "Bash", input: { command: "sleep 30; echo slept" } }]) : sse([{ type: "text", text: "Finished." }]);
    },
  });
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-exit", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "180" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("one\r");
    at = await t.until(/sleep 30; echo slept[\s\S]*\[y\]es/, at, 30_000);
    t.send("y\r");
    await new Promise((r) => setTimeout(r, 1_000));
    t.send("exit");
    at = await t.until(/❯ exit/, at, 5_000);
    t.send("\r");
    at = await t.until(/exit · stopping the turn, then leaving/, at, 5_000);
    assert.equal(await Promise.race([t.done, new Promise((r) => setTimeout(() => r("still running"), 20_000))]), 0);
    assert.doesNotMatch(JSON.stringify(asked), /"exit"/, "exit never reached the agent");
  } finally {
    t.child.kill();
    s.close();
  }
});

test("/sessions jobs lists the sub-agents running now, numbered, and stop <n> stops one while the turn goes on (owner, 4 Dec 2026)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  let n = 0;
  let release: () => void = () => {};
  const held = new Promise<void>((r) => (release = r));
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-jobs/messages`]: () => ({ messages: [] }),
    "GET /v1/account/agents-md": () => ({ content: "" }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": () => {
      const k = ++n;
      if (k === 1) return sse([
        { type: "tool_use", id: "a1", name: "agent", input: { description: "map the folder", prompt: "Say hi." } },
        { type: "tool_use", id: "a2", name: "agent", input: { description: "read the notes", prompt: "Say hi." } },
      ]);
      // The sub-agents' first calls answer (a file listing), so each has used something; their second ones are held
      // until the test lets them go.
      if (k === 2 || k === 3) return sse([{ type: "tool_use", id: `g${k}`, name: "Glob", input: { pattern: "*.txt" } }]);
      if (k === 4 || k === 5) return held.then(() => sse([{ type: "text", text: "Sub done." }]));
      return sse([{ type: "text", text: "All done." }]);
    },
  });
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-jobs", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "180", KODER_CLOUD_AT_MEMORY: "0" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("two jobs\r");
    at = await t.until(/Started 2 agents here/, at, 30_000);
    // Both past their first call (the file listing), into the held one.
    for (let i = 0; i < 100 && n < 5; i++) await new Promise((r) => setTimeout(r, 100));
    t.send("/sessions jobs");
    at = await t.until(/❯ \/sessions jobs/, at, 5_000);
    t.send("\r");
    at = await t.until(/running now/, at, 10_000);
    const listed = await t.until(/stop <n> stops one/, at, 10_000);
    const list = t.out().slice(at, listed);
    assert.match(list, /1 Agent · [^\n]*(map the folder|read the notes)/);
    assert.match(list, /2 Agent · [^\n]*(map the folder|read the notes)/);
    // What this computer gives them: koder's memory and processor, said once, never split by guess (owner, 4 Dec 2026).
    assert.match(list, /koder on this computer: \d+ MB memory · \d+% of a core — sub-agents here run inside it/);
    // And what each has used so far: its model calls and tokens.
    assert.match(list, /1 Agent · [^\n]*· \d+ model calls? · [\d,]+ tokens/);
    assert.match(list, /2 Agent · [^\n]*· \d+ model calls? · [\d,]+ tokens/);
    at = listed;
    t.send("/sessions jobs stop 1");
    at = await t.until(/❯ \/sessions jobs stop 1/, at, 5_000);
    t.send("\r");
    at = await t.until(/stopped — [^\n]*the turn goes on/, at, 10_000);
    release();
    at = await t.until(/All done\./, at, 30_000);
    at = await t.until(/\w ❯ /, at, 10_000);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    release();
    t.child.kill();
    s.close();
  }
});

test("exit leaves even when the turn will not stop: after a short grace, as a second Ctrl-C (owner, 4 Dec 2026: 'exit shoud exit completly')", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  let asked = 0;
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-exit2/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    // The model's answer never comes, and the request is held open whatever the client does.
    "POST /v1/messages": () => {
      asked++;
      return new Promise(() => {});
    },
  });
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-exit2", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "180", KODER_EXIT_GRACE_MS: "1500" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("one\r");
    while (asked === 0) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 500));
    t.send("exit");
    at = await t.until(/❯ exit/, at, 5_000);
    t.send("\r");
    at = await t.until(/stopping the turn, then leaving/, at, 5_000);
    const code = await Promise.race([t.done, new Promise((r) => setTimeout(() => r("still running"), 15_000))]);
    assert.notEqual(code, "still running", "koder left");
  } finally {
    t.child.kill();
    s.close();
  }
});

test("memory full in a folder not in git: the sub-agent runs here, never as a cloud agent that cannot see the folder (owner's screenshot, 4 Dec 2026)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-nogit-"));
  fs.writeFileSync(path.join(d, "a.txt"), "hello\n");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  let n = 0;
  let cloudStarted = false;
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-nogit/messages`]: () => ({ messages: [] }),
    [`POST ${WS}/agents/coder/run`]: () => ((cloudStarted = true), { runId: "run-x-1" }),
    "GET /v1/account/agents-md": () => ({ content: "" }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": () => {
      const k = ++n;
      if (k === 1) return sse([{ type: "tool_use", id: "a1", name: "agent", input: { description: "look around", prompt: "Say hi." } }]);
      if (k === 2) return sse([{ type: "text", text: "Sub done." }]);
      return sse([{ type: "text", text: "All done." }]);
    },
  });
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-nogit", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "180", KODER_CLOUD_AT_MEMORY: "1" });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("go\r");
    at = await t.until(/All done\./, at, 30_000);
    assert.doesNotMatch(t.out(), /runs in the cloud on a copy of the folder/);
    assert.equal(cloudStarted, false);
    assert.match(t.out(), /Started 1 agent here|sub-agent explore/);
    at = await t.until(/\w ❯ /, at, 10_000);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
});

test("/help feedback and /help bug send to the foldrun team: the words, koder's client, and for a bug koder's own record — never the conversation (owner, 4 Dec 2026)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const got: any[] = [];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-fb/messages`]: () => ({ messages: [] }),
    "GET /v1/account/agents-md": () => ({ content: "" }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": () => sse([{ type: "text", text: "The secret plan is ready." }]),
    "POST /v1/feedback": (b) => (got.push(typeof b === "string" ? JSON.parse(b) : b), { id: `fb_${got.length}`, receivedAt: "2026-12-04T00:00:00Z" }),
  });
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-fb", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "180", XDG_STATE_HOME: home });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("tell me the plan\r");
    at = await t.until(/The secret plan is ready\./, at, 30_000);
    at = await t.until(/\w ❯ /, at, 10_000);
    t.send("/help feedback the colours are nice\r");
    at = await t.until(/feedback sent — thank you \(fb_1\)/, at, 15_000);
    t.send("/help bug the start was slow\r");
    at = await t.until(/bug report sent — thank you \(fb_2\)/, at, 15_000);
    assert.equal(got[0].kind, "feedback");
    assert.equal(got[0].text, "the colours are nice");
    assert.equal(got[0].client.name, "koder");
    assert.equal(got[0].context, undefined, "feedback carries no record");
    assert.equal(got[1].kind, "bug");
    assert.equal(got[1].text, "the start was slow");
    assert.ok(Array.isArray(got[1].context.trace) && got[1].context.trace.length > 0, JSON.stringify(got[1].context));
    assert.doesNotMatch(JSON.stringify(got), /secret plan|tell me the plan/, "nothing of the conversation");
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    s.close();
  }
});

test("a Stop hook that refuses the answer: the refused answer never goes to the trusted session, and the one after is the person's to send (Codex r8)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const claudeDir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-claude-"));
  const count = path.join(d, ".stops");
  fs.mkdirSync(path.join(d, ".claude"), { recursive: true });
  // Refuses the first answer, lets the second one end.
  fs.writeFileSync(path.join(d, ".claude", "settings.json"), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: `n=$(cat ${count} 2>/dev/null || echo 0); n=$((n+1)); echo $n > ${count}; [ $n -le 1 ] && { echo 'say it was checked twice' >&2; exit 2; }; exit 0` }] }] } }));
  const prev = { home: process.env.FOLDRUN_HOME, claude: process.env.CLAUDE_CONFIG_DIR };
  process.env.FOLDRUN_HOME = home;
  process.env.CLAUDE_CONFIG_DIR = claudeDir;
  try {
    const H = await import("../src/code-hooks.mjs");
    H.approveHooks(H.hookRows(d).rows);
  } finally {
    if (prev.home === undefined) delete process.env.FOLDRUN_HOME;
    else process.env.FOLDRUN_HOME = prev.home;
    if (prev.claude === undefined) delete process.env.CLAUDE_CONFIG_DIR;
    else process.env.CLAUDE_CONFIG_DIR = prev.claude;
  }
  const p = await messagingPlatform("code-stop", [() => sse([{ type: "text", text: "First answer." }]), () => sse([{ type: "text", text: "Checked twice: it builds." }])]);
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-stop", "--url", p.s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "200", FOLDRUN_CODE_MESSAGE_POLL_MS: "300", CLAUDE_CONFIG_DIR: claudeDir });
  try {
    let at = await t.until(/\w ❯ /);
    t.send("/sessions trust code-other\r");
    at = await t.until(/trust that sign-in as code-other\? \[y\/N\]/, at);
    t.send("y\r");
    at = await t.until(/code-other is trusted/, at);
    at = await t.until(/\w ❯ /, at);
    p.state.arrived = true;
    at = await t.until(/a turn starts for it/, at, 10_000);
    at = await t.until(/your Stop hook sent it on: say it was checked twice/, at, 30_000);
    at = await t.until(/Checked twice: it builds\./, at, 30_000);
    // The hook's reason came from a program run as the person: the answer may quote it, so it is theirs to send.
    at = await t.until(/the answer was not sent back: this conversation can read/, at, 30_000);
    at = await t.until(/\w ❯ /, at);
    t.send("/quit\r");
    assert.equal(await t.done, 0);
  } finally {
    t.child.kill();
    p.s.close();
  }
  assert.equal(p.asked.length, 2, "the answer, then the one the hook sent on for");
  // Before the fix the refused "First answer." went back the moment that turn ended, before the hook judged it.
  assert.deepEqual(p.back, [], "nothing sent unasked: not the refused answer, nor the one after the hook spoke");
  assert.doesNotMatch(t.out(), /↩ the answer went back/);
});
