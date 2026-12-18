// Joining another team's shared session from koder with the person's own sign-in (FOL-689), on a real terminal:
// `/sessions join acme/other` makes a sign-in for acme from this one (no second login), opens the session as acme
// and a line typed there is a turn sent as acme; `/sessions shared` afterwards lists this folder's project and
// the joined one. Its own file (180 s per pty file).

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, signIn, stream } from "./fake-platform.ts";
import { hasPty } from "./pty-support.ts";
import { WS, repo, onTerminal, ev, STATE, USAGE } from "./shared-pty-support.ts";

test("koder joins another team's shared session with its own sign-in, sends there as that team, and lists it later", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const cfg = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-cfg-"));
  const posts: { url: string; auth: string }[] = [];
  const team = (h: any) => String(h?.authorization ?? "").includes("fr_api_acme_new");
  let s: any;
  s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    "GET /v1/projects/other/agents": () => ({ agents: [{ name: "coder" }] }),
    "GET /v1/me": (_b, _q, h) => ({ ...signIn(s.url), account: team(h) ? "acme" : "mine" }),
    "GET /v1/me/invites": () => ({ invites: [] }),
    "GET /v1/organization": () => ({ members: [] }),
    "GET /v1/organization/usage": USAGE,
    "POST /v1/cli/organization": (b) => ({ key: "fr_api_acme_new", organization: JSON.parse(b).organization, email: "bijan@example.com", role: "editor", workspaces: ["other"], expiresAt: null }),
    [`GET ${WS}/shared-agent`]: () => STATE([]),
    [`GET ${WS}/shared-agent/stream`]: () => stream((w) => w(ev("state", STATE([])))),
    "GET /v1/projects/other/shared-agent": (_b, _q, h) => (team(h) ? STATE([], null, 0, "other") : { __status: 403, body: { error: "not a member" } }),
    "GET /v1/projects/other/shared-agent/stream": (_b, _q, h) => (team(h) ? stream((w) => w(ev("state", STATE([], null, 0, "other")))) : { __status: 403, body: { error: "not a member" } }),
    "POST /v1/projects/other/shared-agent": (_b, _q, h) => {
      posts.push({ url: "other", auth: String(h?.authorization ?? "") });
      return { __status: 202, body: { ok: true, turn: "o1", queued: false, runId: "r", revision: 0 } };
    },
  });
  fs.writeFileSync(path.join(home, "credentials.json"), JSON.stringify({ current: "mine", profiles: { mine: { url: s.url, token: "fr_api_mine", account: "mine", email: "bijan@example.com", minted: true } } }), { mode: 0o600 });
  const t = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk"], home, { FOLDRUN_CONFIG_DIR: cfg });
  try {
    let at = await t.until(/\w ❯ /);
    await t.enter("/sessions join acme/other");
    at = await t.until(/signed in to acme with your own sign-in/, at);
    at = await t.until(/shared · acme\/other ❯ /, at);
    await t.enter("fix it");
    const end = Date.now() + 5_000;
    while (!posts.length && Date.now() < end) await new Promise((r) => setTimeout(r, 25));
    assert.equal(posts.length, 1, t.out());
    assert.match(posts[0]!.auth, /fr_api_acme_new/, "the turn went as acme, never as the own team");
    await t.enter("/resume new");
    at = await t.until(/desk ❯ /, at);
    await t.enter("/sessions shared");
    at = await t.until(/Which shared session\?[\s\S]*mine\/desk[\s\S]*acme\/other/, at);
    await t.send("2");
    at = await t.until(/shared · acme\/other ❯ /, at);
    assert.equal(s.seen.filter((x: any) => x.url === "/v1/cli/organization").length, 1, "the second open reused the sign-in kept for acme");
    const creds = JSON.parse(fs.readFileSync(path.join(home, "credentials.json"), "utf8"));
    assert.equal(creds.current, "mine");
    await t.leave();
  } finally {
    t.child.kill("SIGKILL");
    s.close();
  }
});

test("koder started on a project it chose by itself that this sign-in may not open asks which project, and does not exit (FOL-689)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  let s: any;
  s = await serve({
    "GET /v1/projects/secret": () => ({ __status: 403, body: { error: "this workspace is not one you were given access to" } }),
    "GET /v1/projects": () => ({ workspaces: [{ name: "desk" }] }),
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    "GET /v1/me": () => ({ ...signIn(s.url), account: "acme" }),
    "GET /v1/organization": () => ({ members: [] }),
    "GET /v1/organization/usage": USAGE,
  });
  // This folder was last used with a project of the team this sign-in was not given (another sign-in used it here).
  fs.writeFileSync(path.join(home, "credentials.json"), JSON.stringify({ current: "acme", profiles: { acme: { url: s.url, token: "fr_api_acme", account: "acme", email: "bijan@example.com", minted: true } } }), { mode: 0o600 });
  fs.writeFileSync(path.join(home, "code-sessions.json"), JSON.stringify({ [fs.realpathSync(d)]: { ws: "secret", mode: "local", localOnly: true, engine: "foldrun", context: "code-old", at: new Date().toISOString() }, [path.resolve(d)]: { ws: "secret", mode: "local", localOnly: true, engine: "foldrun", context: "code-old", at: new Date().toISOString() } }), { mode: 0o600 });
  const t = onTerminal(["code", d, "--local", "--no-sandbox"], home);
  try {
    let at = await t.until(/secret is not one of the projects you were given in this organization[\s\S]*Which project\?/);
    await t.send("1");
    at = await t.until(/desk ❯ /, at);
    await t.leave();
  } finally {
    t.child.kill("SIGKILL");
    s.close();
  }
});

test("koder started again in the folder reopens a joined team's session with that team's sign-in, never the window's own (review, FOL-689)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const cfg = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-cfg-"));
  const team = (h: any) => String(h?.authorization ?? "").includes("fr_api_acme_new");
  const asOwn: string[] = [];
  let s: any;
  s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    "GET /v1/me": (_b, _q, h) => ({ ...signIn(s.url), account: team(h) ? "acme" : "mine" }),
    "GET /v1/me/invites": () => ({ invites: [] }),
    "GET /v1/organization": () => ({ members: [] }),
    "GET /v1/organization/usage": USAGE,
    "POST /v1/cli/organization": (b) => ({ key: "fr_api_acme_new", organization: JSON.parse(b).organization, email: "bijan@example.com", role: "editor", workspaces: ["other"], expiresAt: null }),
    "GET /v1/projects/other/shared-agent": (_b, _q, h) => (team(h) ? STATE([], null, 0, "other") : (asOwn.push("read"), { __status: 404, body: { error: "no such project" } })),
    "GET /v1/projects/other/shared-agent/stream": (_b, _q, h) => (team(h) ? stream((w) => w(ev("state", STATE([], null, 0, "other")))) : (asOwn.push("stream"), { __status: 404, body: { error: "no such project" } })),
  });
  fs.writeFileSync(path.join(home, "credentials.json"), JSON.stringify({ current: "mine", profiles: { mine: { url: s.url, token: "fr_api_mine", account: "mine", email: "bijan@example.com", minted: true } } }), { mode: 0o600 });
  const first = onTerminal(["code", d, "--local", "--no-sandbox", "--to", "desk"], home, { FOLDRUN_CONFIG_DIR: cfg });
  try {
    let at = await first.until(/\w ❯ /);
    await first.enter("/sessions join acme/other");
    at = await first.until(/shared · acme\/other ❯ /, at);
    await first.leave();
  } finally {
    first.child.kill("SIGKILL");
  }
  const again = onTerminal(["code", d, "--local", "--no-sandbox"], home, { FOLDRUN_CONFIG_DIR: cfg });
  try {
    await again.until(/shared · acme\/other ❯ /);
    assert.deepEqual(asOwn, [], "nothing of acme's session was asked with the window's own sign-in");
    await again.leave();
  } finally {
    again.child.kill("SIGKILL");
    s.close();
  }
});
