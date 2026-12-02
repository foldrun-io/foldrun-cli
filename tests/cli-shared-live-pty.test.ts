// The shared session as koder's own session (FOL-690), on a real terminal (python3's pty): `/sessions shared`
// opens it — the prompt says so, the history prints, then the stream's lines come in above the prompt; a plain
// line is a turn (no `send`, no quotes), a line typed during someone else's turn waits for it; `/resume` takes
// the window back to its own conversation. Its own file: pty files have 180 s each (lessons 519–521).

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { serve, signIn, stream } from "./fake-platform.ts";
import { hasPty } from "./pty-support.ts";

const WS = "/v1/workspaces/desk";

function repo(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-shared-pty-"));
  const git = (...a: string[]) => execFileSync("git", ["-C", d, "-c", "user.email=t@t", "-c", "user.name=t", ...a]);
  git("init", "-q");
  fs.writeFileSync(path.join(d, "a.txt"), "a\n");
  git("add", "-A");
  git("commit", "-qm", "base");
  return d;
}

function onTerminal(args: string[], home: string) {
  const cli = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");
  const env: NodeJS.ProcessEnv = { ...process.env, FOLDRUN_CODE_SANDBOX: "off", FOLDRUN_CODE_RESOURCES: "off", FOLDRUN_HOME: home, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", SHELL: "/bin/sh", TERM: "dumb", COLUMNS: "160" };
  delete env.BASH_ENV;
  delete env.ENV;
  const child = spawn("python3", ["-c", "import pty,sys; sys.exit(pty.spawn(sys.argv[1:]) >> 8)", process.execPath, cli, ...args], { env });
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
  const ended = async (ms = 15_000) => {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, no) => (timer = setTimeout(() => { child.kill("SIGKILL"); no(new Error(`the CLI did not end within ${ms} ms — the screen:\n${out}`)); }, ms)));
    try { return await Promise.race([done, late]); } finally { clearTimeout(timer); }
  };
  return { send: (t: string) => child.stdin.write(t), until, ended, out: () => out, child };
}

const ev = (event: string, data: unknown, id?: string) => `${id ? `id: ${id}\n` : ""}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
const STATE = (turns: unknown[], busy: unknown = null, revision = 1) => ({ ok: true, workspace: "desk", revision, snapshot: "a".repeat(64), busy, turns, waiting: [] });

test("koder opens the shared session: history, live lines from the stream, a plain line is a turn that waits, /resume goes back", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const ana = { id: "t1", kind: "turn", by: "Ana", mine: false, prompt: "add a login page", status: "done", answer: "Added the login page.", revision: 1, at: "2026-12-02T10:00:00Z" };
  const bijan = { id: "t2", kind: "turn", by: "Bijan", mine: false, prompt: "style the header", status: "running", revision: null, at: "2026-12-02T10:05:00Z" };
  let write: any = null;
  const posts: any[] = [];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-sh/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/team": () => ({ members: [{ id: "u1", email: "a@x.io", workspaces: null }, { id: "u2", email: "b@x.io", workspaces: ["desk"] }, { id: "u3", email: "c@x.io", workspaces: ["other"] }] }),
    "GET /v1/account/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    [`GET ${WS}/shared-agent`]: () => STATE([ana]),
    [`GET ${WS}/shared-agent/stream`]: () => stream((w) => {
      write = w;
      w(ev("state", STATE([ana])));
    }),
    [`POST ${WS}/shared-agent`]: (b) => {
      posts.push(JSON.parse(b));
      return { __status: 202, body: { ok: true, turn: "t3", queued: true, position: 1, runId: null } };
    },
    "POST /v1/messages": () => { throw new Error("a shared line must never be a private turn"); },
  });
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-sh", "--url", s.url, "--token", "k"], home);
  const enter = async (line: string) => {
    t.send(line);
    await new Promise((r) => setTimeout(r, 80));
    t.send("\r");
  };
  try {
    let at = await t.until(/\w ❯ /);
    await enter("/sessions shared");
    at = await t.until(/shared · acme\/desk — what you type goes to everyone in this project/, at);
    at = await t.until(/Ana: add a login page[\s\S]*Added the login page\.[\s\S]*→ revision 1/, at);
    at = await t.until(/shared · acme\/desk ❯ /, at);
    // Bijan's turn starts on the stream: his line and the agent's words and tools come in above the prompt.
    await t.until(/./, at, 100).catch(() => undefined);
    for (let i = 0; i < 100 && !write; i++) await new Promise((r) => setTimeout(r, 50));
    assert.ok(write, "koder follows the stream");
    write(ev("state", STATE([ana, bijan], { by: "Bijan", turn: "t2" })));
    write(ev("live", { turn: "t2", runId: "r2", seq: 1, kind: "text", text: "Styling the header now." }, "t2:1"));
    write(ev("live", { turn: "t2", runId: "r2", seq: 2, kind: "tool", tool: "Edit", title: "Edit header.css" }, "t2:2"));
    at = await t.until(/Bijan: style the header[\s\S]*Styling the header now\.[\s\S]*⏺ Edit header\.css/, at);
    // A plain line, typed during Bijan's turn: a shared turn, said to wait for his.
    await enter('"then add tests"');
    at = await t.until(/waits for Bijan's turn/, at);
    assert.equal(posts.length, 1);
    assert.equal(posts[0].prompt, "then add tests");
    assert.match(String(posts[0].request), /^[0-9a-f-]{36}$/);
    // Bijan's turn ends; mine starts with its own line.
    write(ev("state", STATE([ana, { ...bijan, status: "done", answer: "Styling the header now.", revision: 2 }, { id: "t3", kind: "turn", by: "Me", mine: true, prompt: "then add tests", status: "running", revision: null, at: "x" }], { by: "Me", turn: "t3" }, 2)));
    at = await t.until(/→ revision 2[\s\S]*you: then add tests/, at);
    // Back to this window's own conversation, the normal way.
    await enter("/resume 1");
    at = await t.until(/back in your own conversation/, at);
    at = await t.until(/desk ❯ /, at);
    assert.doesNotMatch(t.out().slice(at), /shared · acme\/desk ❯/);
    t.send("\x03");
    await new Promise((r) => setTimeout(r, 150));
    t.send("\x03");
    await t.ended();
  } finally {
    t.child.kill("SIGKILL");
    s.close();
  }
});
