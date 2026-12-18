// The shared session as koder's own session (FOL-690), on a real terminal (python3's pty): `/sessions shared`
// opens it — the prompt says so, the history prints, then the stream's lines come in above the prompt without
// losing what is being typed; a plain line is a turn (no `send`, no quotes) sent with its Idempotency-Key, and
// waits during someone else's; `/resume` takes the window back, and the next line is a private turn again.
// A plain restart in the folder reopens it; `/sessions shared watch` after joining another project stays there.
// Its own file: pty files have 180 s each (lessons 519–521); more in cli-shared-live-pty-2.test.ts.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, signIn, stream } from "./fake-platform.ts";
import { hasPty } from "./pty-support.ts";
import { WS, repo, onTerminal, ev, STATE, modelSse, USAGE } from "./shared-pty-support.ts";

const ana = { id: "t1", kind: "turn", by: "Ana", mine: false, prompt: "add a login page", status: "done", answer: "Added the login page.", revision: 1, at: "2026-12-02T10:00:00Z" };
const bijan = { id: "t2", kind: "turn", by: "Bijan", mine: false, prompt: "style the header", status: "running", revision: null, at: "2026-12-02T10:05:00Z" };

function platform(extra: Record<string, (b: string, q: URLSearchParams) => unknown> = {}) {
  const sharedPosts: { body: any; key: unknown; url: string }[] = [];
  const modelCalls: any[] = [];
  const writers: Record<string, (c: string) => void> = {};
  const routes = (url: () => string) => ({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    "GET /v1/projects/other/agents": () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-sh/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(url()),
    "GET /v1/me/invites": () => ({ invites: [] }),
    "GET /v1/organization": () => ({ members: [{ id: "u1", email: "a@x.io", workspaces: null }, { id: "u2", email: "b@x.io", workspaces: ["desk"] }, { id: "u3", email: "c@x.io", workspaces: ["other"] }] }),
    "GET /v1/organization/usage": USAGE,
    [`GET ${WS}/shared-agent`]: () => STATE([ana]),
    "GET /v1/projects/other/shared-agent": () => STATE([], null, 0, "other"),
    [`GET ${WS}/shared-agent/stream`]: () => stream((w) => { writers.desk = w; w(ev("state", STATE([ana]))); }),
    "GET /v1/projects/other/shared-agent/stream": () => stream((w) => { writers.other = w; w(ev("state", STATE([], null, 0, "other"))); }),
    [`POST ${WS}/shared-agent`]: (b: string) => {
      sharedPosts.push({ body: JSON.parse(b), key: undefined, url: WS });
      return { __status: 202, body: { ok: true, turn: "t3", queued: true, position: 1, runId: null } };
    },
    "POST /v1/projects/other/shared-agent": (b: string) => {
      sharedPosts.push({ body: JSON.parse(b), key: undefined, url: "/v1/projects/other" });
      return { __status: 202, body: { ok: true, turn: "o1", queued: false, runId: "r", revision: 0 } };
    },
    "POST /v1/messages": (b: string) => {
      modelCalls.push(JSON.parse(b));
      return modelSse([{ type: "text", text: "Private answer." }]);
    },
    ...extra,
  });
  return { sharedPosts, modelCalls, writers, routes };
}

const waitFor = async (f: () => unknown, ms = 5_000) => {
  const end = Date.now() + ms;
  while (!f() && Date.now() < end) await new Promise((r) => setTimeout(r, 25));
  return f();
};

test("koder opens the shared session: history, live lines that keep a half-typed line, a plain line is a turn that waits, /resume goes back and the next line is private", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const p = platform();
  let s: any;
  s = await serve(p.routes(() => s.url));
  // A real terminal type, so the prompt's redraw path (the / list, the status line) is the one in use.
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-sh", "--url", s.url, "--token", "k"], home, { TERM: "xterm-256color" });
  try {
    let at = await t.until(/\w ❯ /);
    await t.enter("/sessions shared");
    at = await t.until(/shared · acme\/desk — what you type goes to everyone in this project/, at);
    at = await t.until(/Ana: add a login page[\s\S]*Added the login page\.[\s\S]*→ revision 1/, at);
    at = await t.until(/shared · acme\/desk ❯ /, at);
    assert.ok(await waitFor(() => p.writers.desk), "koder follows the stream");
    // Half a line typed, then the stream's lines arrive: what was typed stays and is sent whole.
    t.send('"then add');
    await new Promise((r) => setTimeout(r, 200));
    p.writers.desk!(ev("state", STATE([ana, bijan], { by: "Bijan", turn: "t2" })));
    p.writers.desk!(ev("live", { turn: "t2", runId: "r2", seq: 1, kind: "text", text: "Styling the header now." }, "t2:1"));
    p.writers.desk!(ev("live", { turn: "t2", runId: "r2", seq: 2, kind: "tool", tool: "Edit", title: "Edit header.css" }, "t2:2"));
    at = await t.until(/Bijan: style the header[\s\S]*Styling the header now\.[\s\S]*⏺ Edit header\.css/, at);
    await new Promise((r) => setTimeout(r, 200));
    t.send(' tests"');
    await new Promise((r) => setTimeout(r, 80));
    t.send("\r");
    at = await t.until(/waits for Bijan's turn/, at);
    assert.equal(p.sharedPosts.length, 1);
    assert.equal(p.sharedPosts[0]!.body.prompt, "then add tests");
    const post = s.seen.find((x: any) => x.method === "POST" && x.url === `${WS}/shared-agent`);
    assert.equal(post.headers["idempotency-key"], p.sharedPosts[0]!.body.request, "the request id is the Idempotency-Key");
    assert.match(String(p.sharedPosts[0]!.body.request), /^[0-9a-f-]{36}$/);
    // Bijan's turn ends; mine starts with its own line.
    p.writers.desk!(ev("state", STATE([ana, { ...bijan, status: "done", answer: "Styling the header now.", revision: 2 }, { id: "t3", kind: "turn", by: "Me", mine: true, prompt: "then add tests", status: "running", revision: null, at: "x" }], { by: "Me", turn: "t3" }, 2)));
    at = await t.until(/→ revision 2[\s\S]*you: then add tests/, at);
    assert.equal(p.modelCalls.length, 0, "nothing went to the private conversation");
    // Back to this window's own conversation, the normal way; the next line is a private turn, not a shared one.
    await t.enter("/resume 1");
    at = await t.until(/back in your own conversation/, at);
    at = await t.until(/desk ❯ /, at);
    await t.enter("just for me");
    at = await t.until(/Private answer\./, at, 30_000);
    assert.equal(p.sharedPosts.length, 1, "the line after leaving is not shared");
    assert.equal(p.modelCalls.length, 1);
    assert.match(JSON.stringify(p.modelCalls[0].messages), /just for me/);
    await t.leave();
  } finally {
    t.child.kill("SIGKILL");
    s.close();
  }
});

test("a plain restart of koder in the folder reopens the shared session the window had", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const p = platform();
  let s: any;
  s = await serve(p.routes(() => s.url));
  const args = ["code", d, "--local", "--no-sandbox", "--to", "desk", "--url", s.url, "--token", "k"];
  const one = onTerminal(args, home);
  try {
    let at = await one.until(/\w ❯ /);
    await one.enter("/sessions shared");
    at = await one.until(/shared · acme\/desk ❯ /, at);
    await one.leave();
  } finally {
    one.child.kill("SIGKILL");
  }
  // Again, without --continue: it opens in the shared session, history first.
  const two = onTerminal(args, home);
  try {
    let at = await two.until(/Ana: add a login page/);
    at = await two.until(/shared · acme\/desk ❯ /, at);
    await two.leave();
  } finally {
    two.child.kill("SIGKILL");
    s.close();
  }
});

test("joined to another project, /sessions shared watch and the next line stay in that project; /sessions list says where the window is", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const p = platform();
  let s: any;
  s = await serve(p.routes(() => s.url));
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--url", s.url, "--token", "k"], home);
  try {
    let at = await t.until(/\w ❯ /);
    await t.enter("/sessions join acme/other");
    at = await t.until(/shared · acme\/other ❯ /, at);
    await t.enter("/sessions shared watch");
    at = await t.until(/shared · acme\/other ❯ /, at);
    await t.enter("/sessions list");
    at = await t.until(/shared · acme\/other — this window[\s\S]*your own conversation/, at);
    await t.enter("fix it");
    assert.ok(await waitFor(() => p.sharedPosts.length === 1), t.out());
    assert.equal(p.sharedPosts[0]!.url, "/v1/projects/other");
    assert.ok(!s.seen.some((x: any) => x.url.startsWith(`${WS}/shared-agent`)), "the project koder started in was never read as the shared session");
    await t.leave();
  } finally {
    t.child.kill("SIGKILL");
    s.close();
  }
});
