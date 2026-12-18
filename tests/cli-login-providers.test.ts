// `foldrun login --with github|gitlab` (FOL-539): the platform's device
// sign-in, polled until approved, and the same key `foldrun login` stores;
// a slow-down is honoured, a provider the platform does not offer is said,
// a wrong word refused, and a link the platform asks for is passed on.
//
//   node --test tests/cli-login-providers.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, cli, failing } from "./fake-platform.ts";

const me = { account: "acme", role: "admin", workspaces: null, actor: { kind: "user", id: "u", name: "a@acme.test", email: "a@acme.test" } };

test("--with github: the code is shown, the poll waits through pending and slow_down, and the key is stored", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-login-gh-"));
  let polls = 0;
  try {
    const s = await serve({
      "POST /v1/auth/providers/github/device": () => ({ device: "sealed-1", user_code: "WDJB-MJHT", verification_uri: "https://github.com/login/device", verification_uri_complete: null, interval: 1, expires_in: 60 }),
      "POST /v1/auth/providers/github/device/token": () => {
        polls++;
        if (polls === 1) return { status: "pending" };
        if (polls === 2) return { status: "pending", interval: 1 };
        return { status: "approved", token: "fr_gh_key", email: "a@acme.test", account: "acme", role: "admin" };
      },
      "/v1/me": () => me,
    });
    const r = await cli(["login", "--with", "github", "--url", s.url, "--no-browser"], { env: { FOLDRUN_HOME: home } });
    s.close();
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /Enter this code at GitHub:\s+WDJB-MJHT/);
    assert.match(r.out, /signed in to .* as a@acme\.test/);
    assert.match(r.out, /`foldrun profiles` lists every organization signed in here/);
    const posted = s.seen.filter((x) => x.url === "/v1/auth/providers/github/device/token").map((x) => JSON.parse(x.body));
    assert.deepEqual(posted[0], { device: "sealed-1" });
    assert.equal(polls, 3);
    const stored = JSON.parse(fs.readFileSync(path.join(home, "credentials.json"), "utf8"));
    assert.ok(JSON.stringify(stored).includes("fr_gh_key"), "the key is kept");
    assert.ok(JSON.stringify(stored).includes('"minted":true'), "logout may revoke it");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("--with gitlab where the platform offers none: said, nothing stored", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-login-gl-"));
  try {
    const s = await serve({ "POST /v1/auth/providers/gitlab/device": () => failing(404, { error: "signing in with that provider is not available here" }) });
    const r = await cli(["login", "--with", "gitlab", "--url", s.url, "--no-browser"], { env: { FOLDRUN_HOME: home } });
    s.close();
    assert.notEqual(r.code, 0);
    assert.match(r.out, /signing in with GitLab is not offered/);
    assert.equal(fs.existsSync(path.join(home, "credentials.json")), false);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("--with takes github or gitlab only, and not with --token", async () => {
  const bad = await cli(["login", "--with", "bitbucket", "--url", "http://127.0.0.1:9"]);
  assert.notEqual(bad.code, 0);
  assert.match(bad.out, /--with takes github or gitlab/);
  const both = await cli(["login", "--with", "github", "--token", "x", "--url", "http://127.0.0.1:9"]);
  assert.notEqual(both.code, 0);
  assert.match(both.out, /one or the other/);
});

test("an address whose login is not linked yet: the platform's word is passed on, nothing stored", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-login-link-"));
  try {
    const s = await serve({
      "POST /v1/auth/providers/github/device": () => ({ device: "sealed-2", user_code: "AAAA-BBBB", verification_uri: "https://github.com/login/device", interval: 1, expires_in: 60 }),
      "POST /v1/auth/providers/github/device/token": () => failing(409, { error: "a@acme.test already has a login here that is not linked to github yet — sign in once in the browser", code: "link_required" }),
    });
    const r = await cli(["login", "--with", "github", "--url", s.url, "--no-browser"], { env: { FOLDRUN_HOME: home } });
    s.close();
    assert.notEqual(r.code, 0);
    assert.match(r.out, /not linked to github yet/);
    assert.equal(fs.existsSync(path.join(home, "credentials.json")), false);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
