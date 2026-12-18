// What koder says about the shared sessions when it starts and while it is outside them (FOL-688), on a real
// terminal: the start says what is new since the person last looked, in every team they can reach, and how to open
// each; outside the shared session of the window's own project (one they joined) a quiet line says when someone
// joins, starts or ends a turn — and nothing of the person's own; entering it marks their join. Its own file
// (180 s per pty file).

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, signIn, stream } from "./fake-platform.ts";
import { hasPty } from "./pty-support.ts";
import { WS, repo, onTerminal, ev, STATE, USAGE } from "./shared-pty-support.ts";

const waitFor = async (f: () => unknown, ms = 5_000) => {
  const end = Date.now() + ms;
  while (!f() && Date.now() < end) await new Promise((r) => setTimeout(r, 25));
  return f();
};

test("koder starts with what is new in the shared sessions, says quietly what others do in its project's, and entering is a join", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const writers: ((c: string) => void)[] = [];
  const looks: unknown[] = [];
  const ana = { id: "t1", kind: "turn", by: "Ana", mine: false, prompt: "add a login page", status: "done", answer: "Added.", revision: 1, at: "2026-12-08T10:00:00Z" };
  const base = { ...STATE([ana]), members: [{ by: "you@x.io", mine: true, at: "2026-12-08T09:00:00Z" }] };
  let s: any;
  s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/me/invites": () => ({ invites: [] }),
    "GET /v1/organization": () => ({ members: [] }),
    "GET /v1/organization/usage": USAGE,
    "GET /v1/me/shared": () => ({
      sessions: [
        { team: "acme", project: "desk", current: true, revision: 1, busy: null, lastAt: "2026-12-08T10:00:00Z", joinedAt: "2026-12-08T09:00:00Z", seenAt: "x", unseen: 2, unseenBy: ["Ana"] },
        { team: "other", project: "web", current: false, revision: 4, busy: null, lastAt: "2026-12-08T10:00:00Z", joinedAt: null, seenAt: null, unseen: 5, unseenBy: ["Sara", "Kim"] },
        { team: "acme", project: "quiet", current: true, revision: 0, busy: null, lastAt: null, joinedAt: null, seenAt: null, unseen: 0, unseenBy: [] },
      ],
    }),
    [`GET ${WS}/shared-agent`]: () => base,
    [`GET ${WS}/shared-agent/stream`]: () => stream((w) => { writers.push(w); w(ev("state", base)); }),
    [`POST ${WS}/shared-agent/seen`]: (b: string) => {
      looks.push(JSON.parse(b));
      return { ok: true, joined: false, joinedAt: "x", seenBefore: "y" };
    },
  });
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk", "--url", s.url, "--token", "k"], home);
  try {
    let at = await t.until(/\w ❯ /);
    at = await t.until(/shared · acme\/desk — 2 new since you last looked from Ana · \/sessions shared\b/, 0);
    await t.until(/shared · other\/web — 5 new since you last looked from Sara, Kim · \/sessions shared other\/web/, 0);
    assert.ok(!/acme\/quiet/.test(t.out()), "a session with nothing new is not mentioned");
    // The window's own project, which this person joined, is watched quietly from outside.
    assert.ok(await waitFor(() => writers.length === 1), "koder follows its project's shared session from outside");
    writers[0]!(ev("state", { ...base, members: [...base.members, { by: "Bijan", mine: false, at: "2026-12-08T10:30:00Z" }] }));
    at = await t.until(/shared · acme\/desk — Bijan joined · \/sessions shared/, at);
    const bijan = { id: "t2", kind: "turn", by: "Bijan", mine: false, prompt: "style the header", status: "running", revision: null, at: "2026-12-08T10:31:00Z" };
    const mineTurn = { id: "t3", kind: "turn", by: "you@x.io", mine: true, prompt: "my own", status: "running", revision: null, at: "2026-12-08T10:32:00Z" };
    writers[0]!(ev("state", { ...base, turns: [ana, bijan, mineTurn], members: [...base.members, { by: "Bijan", mine: false, at: "2026-12-08T10:30:00Z" }] }));
    at = await t.until(/Bijan started a turn: style the header/, at);
    assert.ok(!/my own/.test(t.out()), "the person's own turn is not news to them");
    assert.equal(looks.length, 0, "watching from outside is not a look");
    // Entering it: the history, and the join is marked.
    // Entering it: the list says what is new in each (every team), this folder's first; Enter opens it.
    await t.enter("/sessions shared");
    at = await t.until(/Which shared session\?[\s\S]*acme\/desk\s+this folder's project · 2 new[\s\S]*other\/web\s+shared with you · 5 new/, at);
    t.send("\r");
    at = await t.until(/shared · acme\/desk ❯ /, at);
    assert.ok(await waitFor(() => looks.some((l: any) => l?.join === true)), `entering marks the join: ${JSON.stringify(looks)}`);
    await t.leave();
  } finally {
    t.child.kill("SIGKILL");
    s.close();
  }
});
