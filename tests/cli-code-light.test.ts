// FOL-273: foldrun code stays light, and leaves nothing running. An idle
// session and one after a turn on this computer are held under a ceiling of
// modules loaded and memory used — what FOL-265 cut, so a change that pulls
// all of core (or a heavy library) back onto the start or a turn fails here
// instead of in someone's terminal. And after /quit, nothing the session
// started is still running.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import module from "node:module";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import { serve, raw, signIn } from "./fake-platform.ts";
import { typer } from "./pty-type.ts";

const WS = "/v1/projects/desk";
const CLI = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");
const PROBE = path.join(import.meta.dirname, "fixtures", "weight-probe.mjs");
import { hasPty, ptySkipReason } from "./pty-support.ts";
const hasHooks = typeof (module as unknown as { registerHooks?: unknown }).registerHooks === "function";
const skip = !hasPty ? ptySkipReason : !hasHooks ? "needs module.registerHooks (Node 22.15+)" : false;

function repo(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-code-light-"));
  const git = (...a: string[]) => execFileSync("git", ["-C", d, "-c", "user.email=t@t", "-c", "user.name=t", ...a]);
  git("init", "-q");
  fs.writeFileSync(path.join(d, "a.txt"), "a\n");
  git("add", "-A");
  git("commit", "-qm", "base");
  return d;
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

function onTerminal(args: string[], home: string, out: string) {
  const env: Record<string, string | undefined> = { ...process.env };
  delete env.BASH_ENV;
  delete env.ENV;
  const child = spawn("python3", ["-c", "import pty,sys; sys.exit(pty.spawn(sys.argv[1:]) >> 8)", (process.env.KODER_RUNTIME || process.execPath), "--import", PROBE, CLI, ...args], {
    env: { ...env, FOLDRUN_CODE_SANDBOX: "off", FOLDRUN_CODE_CLOUD_AT_MEMORY: "0", FOLDRUN_CODE_RESOURCES: process.env.FOLDRUN_TEST_RESOURCES ?? "off", FOLDRUN_HOME: home, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", SHELL: "/bin/sh", TERM: "dumb", FOLDRUN_NO_AUTO_UPDATE: "1", FOLDRUN_WEIGHT_OUT: out },
  });
  // A stuck session must not outlive its test: closing the pty hangs up what runs on it.
  const watchdog = setTimeout(() => child.kill("SIGKILL"), 85_000);
  watchdog.unref();
  child.on("close", () => clearTimeout(watchdog));
  let screen = "";
  child.stdout.on("data", (x) => (screen += x));
  child.stderr.on("data", (x) => (screen += x));
  const done = new Promise<number>((r) => child.on("close", (code) => r(code ?? 1)));
  const until = async (re: RegExp, from = 0, ms = 20_000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const m = re.exec(screen.slice(from));
      if (m) return from + m.index + m[0].length;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`waited for ${re} — the screen:\n${screen}`);
  };
  return { send: typer(child), until, done, child, screen: () => screen };
}

async function localPlatform(model: (n: number) => ReturnType<typeof raw>) {
  let calls = 0;
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/source`]: () => ({ path: "agents/coder/agent.md", content: "---\nname: coder\nmodel: sonnet\n---\nYou code.\n", sha256: "x" }),
    [`GET ${WS}/sessions/code-lt/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/organization/agents-md": () => ({ content: "", exists: false, sha256: null }),
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": () => model(++calls),
  });
  return s;
}

type Weight = { modules: number; builtin: number; rssMb: number; heapMb: number; urls: string[] };
const weigh = (f: string): Weight => JSON.parse(fs.readFileSync(f, "utf8"));

// Ceilings, set 24 Nov 2026 from what was measured on macOS (Node 26):
// idle 38 modules (14 of them node: built-ins), 45 MB resident, 13 MB heap;
// after one turn 50 modules, 51 MB, 16 MB. The module counts are the sharp
// edge — they do not move with the machine — and sit about 50% above what
// was measured; memory gets a wide margin, since CI machines differ.
const CEILING = {
  // 2 Dec 2026: 60 → 66. The start-of-session sweep (#465, src/code-sweep.mjs, loaded lazily after the prompt)
  // took CI's idle count to 61; still nothing of NEVER below.
  // 5 Dec 2026: 66 → 67. Crash reports (#590, src/code-feedback.mjs) load at the session's start on purpose: a crash
  // is written down synchronously in uncaughtExceptionMonitor, and a writer imported only then runs after the process
  // has already exited (Codex measured it), so the report would be lost.
  // 7 Dec 2026: 67 → 69. koder's brand words (src/brand-words.mjs, what a CloudAgent person reads; slice D, #639)
  // and the verb list it reads (src/koder-args.mjs) load at the start; CI's idle count went to 69.
  // 16 Dec 2026: 69 → 70. src/api-shapes.mjs (the API's old and new field names, a few small readers, no
  // imports of its own) loads at the start with code-cost and code-cloud-jobs, which read run records.
  // 25 Dec 2026: 70 → 72. A flag no command reads stops it before anything runs (src/known-flags.mjs and the table it
  // reads, src/flag-table.mjs), so every start loads both (dev deploy 51785039720).
  // 26 Dec 2026: 72 → 73, and the turn 99 → 100. one-wallet.mjs (170 lines, imports only node:fs and node:path): the
  // status line says the wallet's credits from the first screen, and the relay reads its notice.
  // 28 Dec 2026: 73 → 77, and the turn 101 → 105. The two CLIs: src/package.mjs (which package this is), src/move.mjs
  // and the src/place.mjs it reads (an old koder is moved at a start), and src/folder-repo.mjs (/cloud without git).
  // Our own small files, 740 lines together. CI counted 76 idle, macOS 77. Still nothing of NEVER.
  idle: { modules: 77, heapMb: 40, rssMb: 160 },
  // 4 Dec 2026: 80 → 82. koder's site (src/site.mjs, 253 lines, nothing new under it) is read by
  // commands.mjs; CI's turn count went to 81. Still nothing of NEVER below.
  // 5 Dec 2026: 82 → 83. The same crash-report writer (#590, src/code-feedback.mjs), loaded at the session's start
  // (see idle), is counted after a turn too.
  // 6 Dec 2026: 83 → 84. core 45.1.0's output spool (dist/output-spool.js), imported by engine-tools: a turn's Bash
  // keeps a long output whole (koder-context-plan Part 2). CI's turn count went to 84. Still nothing of NEVER below.
  // 7 Dec 2026: 84 → 86. The same two (slice D, see idle).
  // 16 Dec 2026: 86 → 87. The same src/api-shapes.mjs (see idle), counted after a turn too.
  // 16 Dec 2026: 87 → 90. core #458 (FOL-436, rarely used tools load on demand): a turn reads
  // tool-search, deferred-tools and mcp-specs to offer the tool search; idle is unchanged.
  // 22 Dec 2026: 90 → 97. core 91 (#580, file tools match Claude Code): engine-tools imports confine.js (Glob and
  // symlinks kept inside the workspace), which brings copy-back, input-text, kinds, platform and trigger-filter,
  // and grep-types (Grep's type: table). CI's turn count went to 97 (dev deploy 50832400269). Still nothing of NEVER.
  // 25 Dec 2026: 97 → 99. The same two (see idle).
  // 26 Dec 2026: 99 → 100 (see idle).
  // 28 Dec 2026: 100 → 101. core #672: engine-tools starts and stops a command through host-env (Git's bash on
  // Windows, the whole process tree ended); it imports only node: built-ins. Idle is unchanged.
  // 28 Dec 2026: 101 → 105 (see idle).
  turn: { modules: 105, heapMb: 60, rssMb: 200 },
};
/** What FOL-265 took off the start and the turn: never loaded by either. */
const NEVER = [/@foldrun\/core\/dist\/index\.js$|core[^/]*\/dist\/index\.js$/, /engine-mcp\.js$/, /step-exec\.js$/, /runner\.js$/];

test("an idle session and one after a turn on this computer stay under their ceilings, and never load all of core", { skip, timeout: 90_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const s = await localPlatform(() => sse([{ type: "text", text: "Done." }]));
  const idleOut = path.join(home, "idle.json");
  const turnOut = path.join(home, "turn.json");
  try {
    const args = ["code", d, "--local", "--to", "desk", "--context", "code-lt", "--url", s.url, "--token", "k"];
    const a = onTerminal(args, home, idleOut);
    await a.until(/\w ❯ /);
    a.send("/quit\r");
    assert.equal(await a.done, 0, a.screen());
    const b = onTerminal([...args, "--continue"], home, turnOut);
    let at = await b.until(/\w ❯ /);
    b.send("hello\r");
    at = await b.until(/Done\./, at, 30_000);
    await b.until(/\w ❯ /, at);
    b.send("/quit\r");
    assert.equal(await b.done, 0, b.screen());
    for (const [kind, file] of [["idle", idleOut], ["turn", turnOut]] as const) {
      const w = weigh(file);
      const max = CEILING[kind];
      const said = `${kind}: ${w.modules} modules, ${w.rssMb} MB resident, ${w.heapMb} MB heap`;
      assert.ok(w.modules <= max.modules, `${said} — over ${max.modules} modules`);
      assert.ok(w.heapMb <= max.heapMb, `${said} — over ${max.heapMb} MB heap`);
      assert.ok(w.rssMb <= max.rssMb, `${said} — over ${max.rssMb} MB resident`);
      for (const re of NEVER) assert.ok(!w.urls.some((u) => re.test(u)), `${kind} loaded ${w.urls.find((u) => re.test(u))}`);
    }
  } finally {
    s.close();
  }
});

test("nothing a turn started is left running: a command that leaves a job in the background returns at once, and the job is gone by the next prompt and after /quit", { skip, timeout: 90_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  // A job whose command line carries an id no other process has: only this test's own is found, and ended (Codex).
  const tag = `foldrun-light-${crypto.randomUUID()}`;
  const job = `node -e "setTimeout(() => {}, 3e6)" ${tag}`;
  const running = () => spawnSync("pgrep", ["-f", tag], { encoding: "utf8" }).stdout.trim();
  const s = await localPlatform((n) => (n === 1 ? sse([{ type: "tool_use", id: "b1", name: "Bash", input: { command: `${job} & echo started` } }]) : sse([{ type: "text", text: "Started it." }])));
  let t: ReturnType<typeof onTerminal> | undefined;
  try {
    t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-lt", "--url", s.url, "--token", "k"], home, path.join(home, "w.json"));
    let at = await t.until(/\w ❯ /);
    t.send("start it\r");
    at = await t.until(/allow\? \[y\]es/, at, 30_000);
    const asked = Date.now();
    t.send("y\r");
    // Not the Bash timeout (two minutes): the call returned when the shell ended.
    at = await t.until(/Started it\./, at, 15_000);
    assert.ok(Date.now() - asked < 15_000);
    at = await t.until(/\w ❯ /, at);
    assert.equal(running(), "", "the job ended with the turn");
    t.send("/quit\r");
    assert.equal(await t.done, 0, t.screen());
    assert.equal(running(), "", "and nothing after /quit");
  } finally {
    t?.child.kill();
    for (const pid of running().split("\n").filter(Boolean)) {
      try {
        process.kill(Number(pid), "SIGKILL");
      } catch {
        /* gone */
      }
    }
    s.close();
  }
});
