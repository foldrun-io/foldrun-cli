// The shared session (FOL-690) and the window's own conversation never mix, on a real terminal: a line queued
// during a private turn is not sent to the shared session (opening it then is refused), and `/resume find`
// picking a private conversation leaves the shared session. Codex r1. Its own file (180 s per pty file).

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, signIn, stream } from "./fake-platform.ts";
import { hasPty } from "./pty-support.ts";
import { WS, repo, onTerminal, ev, STATE, modelSse, USAGE } from "./shared-pty-support.ts";

function routes(url: () => string, model: (body: any, n: number) => unknown, sharedPosts: any[]) {
  let n = 0;
  return {
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-q/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(url()),
    "GET /v1/organization": () => ({ members: [] }),
    "GET /v1/organization/usage": USAGE,
    [`GET ${WS}/shared-agent`]: () => STATE([]),
    [`GET ${WS}/shared-agent/stream`]: () => stream((w) => w(ev("state", STATE([])))),
    [`POST ${WS}/shared-agent`]: (b: string) => {
      sharedPosts.push(JSON.parse(b));
      return { ok: true, turn: "x", queued: false, runId: "r", revision: 1 };
    },
    "POST /v1/messages": (b: string) => model(JSON.parse(b), ++n),
  };
}

test("a line queued during a private turn never goes to the shared session; opening it during the turn is refused", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const sharedPosts: any[] = [];
  const asked: any[] = [];
  let s: any;
  s = await serve(routes(() => s.url, (body, n) => {
    asked.push(body);
    if (n === 1) return modelSse([{ type: "tool_use", id: "b1", name: "Bash", input: { command: "sleep 3; echo slept" } }]);
    return modelSse([{ type: "text", text: n === 2 ? "First done." : "Follow-up done." }]);
  }, sharedPosts));
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-q", "--url", s.url, "--token", "k"], home);
  try {
    let at = await t.until(/\w ❯ /);
    t.send("one\r");
    at = await t.until(/sleep 3; echo slept[\s\S]*\[y\]es/, at, 30_000);
    t.send("y\r");
    at = await t.until(/Enter: tell the agent now/, at, 5_000);
    await new Promise((r) => setTimeout(r, 300));
    // A follow-up queued: goes to the agent when this turn ends, then the shared session asked for while the turn runs.
    t.send("private follow-up");
    await new Promise((r) => setTimeout(r, 80));
    t.send("\t");
    at = await t.until(/queued: goes to the agent when this turn ends/, at, 5_000);
    await t.enter("/sessions shared");
    at = await t.until(/finish or stop the turn first/, at, 10_000);
    at = await t.until(/Follow-up done\./, at, 30_000);
    assert.equal(sharedPosts.length, 0, "the queued line was not sent to the shared session");
    assert.match(JSON.stringify(asked.at(-1).messages), /private follow-up/);
    await t.leave();
  } finally {
    t.child.kill("SIGKILL");
    s.close();
  }
});

test("/resume find picking a private conversation leaves the shared session; the next line is private", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const sharedPosts: any[] = [];
  const asked: any[] = [];
  let s: any;
  s = await serve(routes(() => s.url, (body) => {
    asked.push(body);
    return modelSse([{ type: "text", text: "Noted the pineapple." }]);
  }, sharedPosts));
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-q", "--url", s.url, "--token", "k"], home);
  try {
    let at = await t.until(/\w ❯ /);
    await t.enter("remember the pineapple");
    at = await t.until(/Noted the pineapple\./, at, 30_000);
    at = await t.until(/desk ❯ /, at);
    await t.enter("/resume new");
    at = await t.until(/a fresh conversation/, at);
    await t.enter("/sessions shared");
    at = await t.until(/shared · acme\/desk ❯ /, at);
    await t.enter("/resume find pineapple");
    at = await t.until(/go back to which\?/, at, 10_000);
    await t.enter("1");
    at = await t.until(/back in/, at);
    at = await t.until(/desk ❯ /, at);
    await t.enter("and the mango");
    at = await t.until(/Noted the pineapple\./, at, 30_000);
    assert.equal(sharedPosts.length, 0, "nothing typed after leaving went to the shared session");
    assert.match(JSON.stringify(asked.at(-1).messages), /and the mango/);
    await t.leave();
  } finally {
    t.child.kill("SIGKILL");
    s.close();
  }
});
