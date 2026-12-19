// A shared window (FOL-690, Codex r2) runs only the commands that make sense there; a restart reopens it only on
// a plain start, with the private conversation it left; `/resume find` of the current private conversation
// leaves it, and lines held for the screen go with the session they came from; a profile signed in as someone
// else stops it; `/resume` into it with a line queued is refused. Its own file (180 s per pty file).

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, signIn, stream } from "./fake-platform.ts";
import { hasPty } from "./pty-support.ts";
import { WS, repo, onTerminal, ev, STATE, modelSse, USAGE } from "./shared-pty-support.ts";

function platform(model: (n: number) => unknown = () => modelSse([{ type: "text", text: "Noted the pineapple." }])) {
  const sharedPosts: any[] = [];
  const asked: any[] = [];
  const writers: ((c: string) => void)[] = [];
  const ends: (() => void)[] = [];
  let me: unknown = null;
  const routes = (url: () => string) => ({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    "GET /v1/me": () => me ?? signIn(url()),
    "GET /v1/organization": () => ({ members: [] }),
    "GET /v1/organization/usage": USAGE,
    [`GET ${WS}/shared-agent`]: () => STATE([]),
    [`GET ${WS}/shared-agent/stream`]: () => stream((w, end) => { writers.push(w); ends.push(end); w(ev("state", STATE([]))); }),
    [`POST ${WS}/shared-agent`]: (b: string) => { sharedPosts.push(JSON.parse(b)); return { ok: true, turn: "x", queued: false, runId: "r", revision: 1 }; },
    "POST /v1/messages": (b: string) => { asked.push(JSON.parse(b)); return model(asked.length); },
  });
  return { sharedPosts, asked, writers, ends, routes, setMe: (v: unknown) => (me = v) };
}


/** The prompt can show before the fake platform has seen the stream request: wait for it before ending it. */
async function lastEnd(p: { ends: (() => void)[] }, ms = 10_000): Promise<() => void> {
  const until = Date.now() + ms;
  while (!p.ends.length && Date.now() < until) await new Promise((r) => setTimeout(r, 25));
  const end = p.ends.at(-1);
  if (!end) throw new Error("the shared stream was never opened");
  return end;
}

test("in a shared window, commands of the private conversation are refused, with no picker and nothing done", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const p = platform();
  let s: any;
  s = await serve(p.routes(() => s.url));
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--url", s.url, "--token", "k"], home);
  try {
    let at = await t.until(/\w ❯ /);
    await t.enter("/sessions shared");
    at = await t.until(/shared · acme\/desk ❯ /, at);
    // /status bell off (the old spelling of /theme bell off, which the shared window refuses): refused at once (Codex).
    for (const cmd of ["/export notes.md", "/rename secret", "/where cloud", "/sessions send code-x hi", "/sessions read", "/model", "/init", "/status bell off"]) {
      await t.enter(cmd);
      at = await t.until(/this window is the shared session — \/resume to your own first/, at);
      at = await t.until(/shared · acme\/desk ❯ /, at);
    }
    assert.ok(!fs.existsSync(path.join(d, "notes.md")), "nothing exported");
    assert.equal(fs.existsSync(path.join(home, "code-prefs.json")) ? JSON.parse(fs.readFileSync(path.join(home, "code-prefs.json"), "utf8")).bell : undefined, undefined, "the bell untouched");
    assert.equal(p.asked.length, 0, "no private turn");
    assert.ok(!s.seen.some((x: any) => /\/sessions\/.*\/messages/.test(x.url) && x.method === "POST"), "no inbox message sent");
    // What a shared window may do still runs.
    await t.enter("/status");
    at = await t.until(/shared · acme\/desk · cloud/, at);
    await t.leave();
  } finally {
    t.child.kill("SIGKILL");
    s.close();
  }
});

test("restart: a plain start reopens the shared session with the private conversation it left; --context elsewhere does not", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const p = platform();
  let s: any;
  s = await serve(p.routes(() => s.url));
  const base = ["code", d, "--local", "--no-sandbox", "--to", "desk", "--url", s.url, "--token", "k"];
  const one = onTerminal([...base, "--context", "code-r1"], home);
  try {
    let at = await one.until(/\w ❯ /);
    await one.enter("/sessions shared");
    at = await one.until(/shared · acme\/desk ❯ /, at);
    await one.leave();
  } finally {
    one.child.kill("SIGKILL");
  }
  const two = onTerminal(base, home);
  try {
    let at = await two.until(/shared · acme\/desk ❯ /);
    await two.enter("/sessions list");
    at = await two.until(/code-r1 — your own conversation/, at);
    await two.leave();
  } finally {
    two.child.kill("SIGKILL");
  }
  const three = onTerminal([...base, "--context", "code-elsewhere"], home);
  try {
    const at = await three.until(/\n\s*desk ❯ /);
    assert.doesNotMatch(three.out(), /shared · acme\/desk ❯/);
    void at;
    await three.leave();
  } finally {
    three.child.kill("SIGKILL");
    s.close();
  }
});

test("/resume find of the private conversation the window left takes it back; a line that arrived meanwhile is not shown there", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const p = platform();
  let s: any;
  s = await serve(p.routes(() => s.url));
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--url", s.url, "--token", "k"], home);
  try {
    let at = await t.until(/\w ❯ /);
    await t.enter("remember the pineapple");
    at = await t.until(/Noted the pineapple\./, at, 30_000);
    at = await t.until(/desk ❯ /, at);
    await t.enter("/sessions shared");
    at = await t.until(/shared · acme\/desk ❯ /, at);
    await t.enter("/resume find pineapple");
    at = await t.until(/go back to which\?/, at, 10_000);
    // A shared line while the question holds the keyboard: it belongs to the shared session.
    p.writers.at(-1)!(ev("state", STATE([{ id: "z", kind: "turn", by: "Bijan", mine: false, prompt: "STALE-SHARED-LINE", status: "running", revision: null, at: "x" }])));
    await new Promise((r) => setTimeout(r, 300));
    await t.enter("1");
    at = await t.until(/back in your own conversation/, at);
    at = await t.until(/\n\s*desk ❯ /, at);
    await new Promise((r) => setTimeout(r, 300));
    assert.doesNotMatch(t.out().slice(at), /STALE-SHARED-LINE/);
    await t.enter("and the mango");
    at = await t.until(/Noted the pineapple\./, at, 30_000);
    assert.equal(p.sharedPosts.length, 0);
    assert.match(JSON.stringify(p.asked.at(-1).messages), /and the mango/);
    await t.leave();
  } finally {
    t.child.kill("SIGKILL");
    s.close();
  }
});

test("the profile signed in as someone else meanwhile: the shared session stops at the next reconnect, never read under the old name", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const p = platform();
  let s: any;
  s = await serve(p.routes(() => s.url));
  const creds = (account: string, email: string, token: string) => fs.writeFileSync(path.join(home, "credentials.json"), JSON.stringify({ current: "acme", profiles: { acme: { url: s.url, token, account, email } } }), { mode: 0o600 });
  creds("acme", "ana@example.com", "fr_api_acme");
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--profile", "acme"], home);
  try {
    let at = await t.until(/\w ❯ /);
    await t.enter("/sessions shared");
    at = await t.until(/shared · acme\/desk ❯ /, at);
    // Counted once the first stream has arrived: the prompt can show before it, and a late one read as a reconnect.
    const end = await lastEnd(p);
    const streams = () => s.seen.filter((x: any) => x.url === `${WS}/shared-agent/stream`);
    const opened = streams().length;
    creds("other-co", "bo@example.com", "fr_api_other");
    end();
    at = await t.until(/now signs in as bo@example\.com[\s\S]*left the shared session/, at, 15_000);
    await new Promise((r) => setTimeout(r, 2_500));
    assert.equal(streams().length, opened, "no stream opened with the other sign-in");
    assert.ok(!streams().some((x: any) => /fr_api_other/.test(String(x.headers?.authorization ?? ""))), "never under the other key");
  } finally {
    t.child.kill("SIGKILL");
    s.close();
  }
});

test("/resume into the shared session with a line queued is refused; the queued line goes to the private conversation", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const p = platform((n) => n === 1 ? modelSse([{ type: "tool_use", id: "b1", name: "Bash", input: { command: "sleep 3; echo slept" } }]) : modelSse([{ type: "text", text: n === 2 ? "First done." : "Follow-up done." }]));
  let s: any;
  s = await serve(p.routes(() => s.url));
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--url", s.url, "--token", "k"], home);
  try {
    let at = await t.until(/\w ❯ /);
    // The shared session is the /resume list's first row once it was opened.
    await t.enter("/sessions shared");
    at = await t.until(/shared · acme\/desk ❯ /, at);
    await t.enter("/resume 1");
    at = await t.until(/\n\s*desk ❯ /, at);
    t.send("one\r");
    at = await t.until(/sleep 3; echo slept[\s\S]*\[y\]es/, at, 30_000);
    t.send("y\r");
    at = await t.until(/Enter: tell the agent now/, at, 5_000);
    await new Promise((r) => setTimeout(r, 300));
    await t.enter("/resume 1");
    at = await t.until(/runs when this turn ends/, at, 5_000);
    t.send("private follow-up");
    await new Promise((r) => setTimeout(r, 80));
    t.send("\t");
    at = await t.until(/queued: goes to the agent when this turn ends/, at, 5_000);
    at = await t.until(/finish or stop the turn first/, at, 30_000);
    at = await t.until(/Follow-up done\./, at, 30_000);
    assert.equal(p.sharedPosts.length, 0);
    assert.match(JSON.stringify(p.asked.at(-1).messages), /private follow-up/);
    await t.leave();
  } finally {
    t.child.kill("SIGKILL");
    s.close();
  }
});

test("access taken away: the stream's end leaves the shared window with one line and no reconnect; a lost claim puts the line back to send again", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const p = platform();
  let posts = 0;
  let s: any;
  s = await serve({
    ...p.routes(() => s.url),
    [`POST ${WS}/shared-agent`]: (b: string) => {
      p.sharedPosts.push(JSON.parse(b));
      return ++posts === 1 ? { __status: 409, body: { error: "the claim was lost", code: "not_started" } } : { ok: true, turn: "x", queued: false, runId: "r", revision: 1 };
    },
  });
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--url", s.url, "--token", "k"], home);
  try {
    let at = await t.until(/\w ❯ /);
    await t.enter("/sessions shared");
    at = await t.until(/shared · acme\/desk ❯ /, at);
    // A lost claim: said, and the line is back on the input; Enter sends it again.
    await t.enter("add the footer");
    at = await t.until(/the turn could not start — send it again/, at);
    at = await t.until(/shared · acme\/desk ❯ add the footer/, at);
    t.send("\r");
    for (let i = 0; i < 100 && p.sharedPosts.length < 2; i++) await new Promise((r) => setTimeout(r, 50));
    assert.equal(p.sharedPosts.length, 2, t.out());
    assert.equal(p.sharedPosts[1].prompt, "add the footer");
    // Access taken away: one line, back to the window's own conversation, never reconnected.
    p.writers.at(-1)!(ev("end", { reason: "access" }));
    (await lastEnd(p))();
    at = await t.until(/you no longer have access to the shared session of acme\/desk/, at);
    // The prompt is drawn again at once (on the same row): it no longer reads "shared".
    at = await t.until(/(?<!\/)desk ❯ /, at);
    await new Promise((r) => setTimeout(r, 2_500));
    assert.equal(s.seen.filter((x: any) => x.url === `${WS}/shared-agent/stream`).length, 1, "not reconnected");
    await t.leave();
  } finally {
    t.child.kill("SIGKILL");
    s.close();
  }
});
