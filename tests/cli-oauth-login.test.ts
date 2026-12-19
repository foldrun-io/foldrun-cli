// `foldrun login` signing in the way Claude Code signs in to Claude (16 Dec 2026): PKCE, the browser back to a
// loopback address here, or the dashboard's code to paste (src/oauth-login.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import { CLIENT_ID, pkcePair, authorizeUrl, parsePasted, loopback, exchange, offered, launchBrowser } from "../src/oauth-login.mjs";

test("PKCE: a 43-character verifier and its S256 challenge, a fresh state each time", () => {
  const a = pkcePair();
  const b = pkcePair();
  assert.match(a.verifier, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(a.challenge, crypto.createHash("sha256").update(a.verifier).digest("base64url"));
  assert.notEqual(a.state, b.state);
});

test("the authorize address has Claude Code's parameters, on the platform asked", () => {
  const u = new URL(authorizeUrl("https://api.foldrun.io", { redirectUri: "http://localhost:5/callback", challenge: "c".repeat(43), state: "s", hostname: "my laptop!" }));
  assert.equal(`${u.origin}${u.pathname}`, "https://api.foldrun.io/v1/signin/authorize");
  assert.equal(u.searchParams.get("client_id"), CLIENT_ID);
  assert.equal(u.searchParams.get("response_type"), "code");
  assert.equal(u.searchParams.get("code_challenge_method"), "S256");
  assert.equal(u.searchParams.get("redirect_uri"), "http://localhost:5/callback");
  assert.equal(u.searchParams.get("hostname"), "mylaptop");
  // The same client id as the platform's (foldrun-web server/oauth-sign-in.ts), and no brand's name in it.
  assert.match(CLIENT_ID, /^[0-9a-f-]{36}$/);
});

test("a pasted code: code#state as the page shows it, or the code alone; another sign-in's state is refused", () => {
  const code = "a".repeat(48);
  assert.equal(parsePasted(`  ${code}#st \n`, "st"), code);
  assert.equal(parsePasted(code, "st"), code);
  assert.equal(parsePasted(`${code}#other`, "st"), null);
  assert.equal(parsePasted("", "st"), null);
  assert.equal(parsePasted("not a code!", "st"), null);
});

test("the loopback takes this sign-in's answer once; a wrong state does not end it", async () => {
  const l = await loopback("st");
  try {
    // The literal it listens on, used unchanged (Codex: localhost may be ::1 only).
    assert.match(l.url, /^http:\/\/127\.0\.0\.1:\d+\/callback$/);
    const at = l.url;
    assert.equal((await fetch(`${at}?code=x&state=wrong`)).status, 400);
    assert.equal((await fetch(`${at}?code=thecode&state=st`)).status, 200);
    assert.equal(await l.code, "thecode");
    assert.equal((await fetch(`${at}?code=again&state=st`)).status, 400);
  } finally {
    l.close();
  }
});

test("the loopback says a denial as one", async () => {
  const l = await loopback("st");
  try {
    await fetch(`${l.url}?error=access_denied&state=st`);
    await assert.rejects(l.code, /denied/);
  } finally {
    l.close();
  }
});

test("the token call is Claude Code's JSON, and its answer is a sign-in to store", async () => {
  /** @type {any} */ let sent;
  const post = async (/** @type {string} */ p, /** @type {any} */ init) => {
    sent = { p, ...init, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ access_token: "fr_key", token_type: "Bearer", email: "ana@x.test", account: { email_address: "ana@x.test", team: "acme", role: "admin" } }), { status: 200 });
  };
  const got = await exchange(post, { code: "c", verifier: "v", redirectUri: "http://localhost:5/callback", state: "s" });
  assert.deepEqual(got, { token: "fr_key", email: "ana@x.test", organization: "acme", role: "admin" });
  assert.equal(sent.p, "/v1/signin/token");
  assert.deepEqual(sent.body, { grant_type: "authorization_code", code: "c", redirect_uri: "http://localhost:5/callback", client_id: CLIENT_ID, code_verifier: "v", state: "s" });
  const current = async () => Response.json({ access_token: "fr_key", organization: { organization: "acme", email_address: "ana@x.test", role: "admin" } });
  assert.deepEqual(await exchange(current, { code: "c", verifier: "v", redirectUri: "r", state: "s" }), got);
  const noTeam = async () => new Response(JSON.stringify({ access_token: "fr_x", token_type: "Bearer", account: {} }), { status: 200 });
  await assert.rejects(exchange(noTeam, { code: "c", verifier: "v", redirectUri: "r", state: "s" }));
  const empty = async () => new Response(JSON.stringify({ access_token: "", token_type: "Bearer" }), { status: 200 });
  await assert.rejects(exchange(empty, { code: "c", verifier: "v", redirectUri: "r", state: "s" }));
  const refused = async () => new Response(JSON.stringify({ error: "invalid_grant", error_description: "spent" }), { status: 400 });
  await assert.rejects(exchange(refused, { code: "c", verifier: "v", redirectUri: "r", state: "s" }), /spent/);
});

test("a lost token response retries the same exchange and returns its acknowledgement id", async () => {
  const attempts: string[] = [];
  const result = await exchange(async (_path, init) => {
    attempts.push(String(init.body));
    if (attempts.length === 1) throw Error("connection lost after approval");
    return Response.json({ access_token: "fixture", account: { team: "acme" } }, { headers: { "x-foldrun-receipt": "1" } });
  }, { code: "receipt", verifier: "v", redirectUri: "r", state: "s" });
  assert.equal(result.receipt, "receipt");
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0], attempts[1]);
});

test("an older platform without the sign-in is told apart (404), and the code page is used", async () => {
  assert.equal(await offered(async () => new Response("{}", { status: 404 })), false);
  assert.equal(await offered(async () => new Response(JSON.stringify({ error: "invalid_request" }), { status: 400 })), true);
  // A proxy's or an older platform's refusal is not this sign-in (Codex).
  assert.equal(await offered(async () => new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 })), false);
  assert.equal(await offered(async () => new Response(JSON.stringify({ error: "bad gateway" }), { status: 502 })), false);
  assert.equal(await offered(async () => new Response(JSON.stringify({ error: "something else" }), { status: 400 })), false);
  assert.equal(await offered(async () => { throw new Error("down"); }), false);
});

test("a browser that does not start is told apart, so the sign-in offers the code to paste", async () => {
  const fake = (/** @type {(c: EventEmitter) => void} */ act) => () => {
    const child = Object.assign(new EventEmitter(), { unref() {} });
    setTimeout(() => act(child), 5);
    return child;
  };
  assert.equal(await launchBrowser("https://x.test", fake((c) => c.emit("error", new Error("ENOENT"))), 200), false);
  assert.equal(await launchBrowser("https://x.test", fake((c) => c.emit("exit", 3)), 200), false);
  assert.equal(await launchBrowser("https://x.test", fake((c) => c.emit("exit", 0)), 200), true);
  assert.equal(await launchBrowser("https://x.test", fake(() => {}), 50), true);
  assert.equal(await launchBrowser("https://x.test", () => { throw new Error("no"); }, 50), false);
});

test("on Windows the whole address reaches the browser as one argument (no cmd, whose & cuts it)", async () => {
  const was = Object.getOwnPropertyDescriptor(process, "platform");
  Object.defineProperty(process, "platform", { value: "win32" });
  try {
    let got: any[] = [];
    const spawn = (cmd: string, args: string[]) => {
      got = [cmd, args];
      const child = Object.assign(new EventEmitter(), { unref() {} });
      setTimeout(() => child.emit("exit", 0), 5);
      return child;
    };
    const url = "https://api.foldrun.io/v1/signin/authorize?code=true&client_id=x&state=y";
    assert.equal(await launchBrowser(url, spawn, 200), true);
    assert.equal(got[0], "rundll32");
    assert.deepEqual(got[1], ["url.dll,FileProtocolHandler", url]);
  } finally {
    if (was) Object.defineProperty(process, "platform", was);
  }
});

test("token sign-in saves the verified API address when /v1/me names the organization", async (t) => {
  const { run } = await import("../src/commands.mjs");
  const { listProfiles } = await import("../src/credentials.mjs");
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-login-organization-"));
  const old = process.env.FOLDRUN_HOME;
  process.env.FOLDRUN_HOME = dir;
  t.after(() => {
    if (old === undefined) delete process.env.FOLDRUN_HOME;
    else process.env.FOLDRUN_HOME = old;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const app = "https://app.split.example.test", api = "https://api.split.example.test";
  t.mock.method(globalThis, "fetch", async (input: URL | string) => {
    const url = new URL(input);
    assert.ok([api, app].includes(url.origin));
    if (url.pathname === "/v1/version") return Response.json({ urls: { app, api } });
    assert.equal(url.pathname, "/v1/me");
    return Response.json({ organization: "acme", role: "admin", actor: { email: "ana@example.test" } });
  });
  assert.equal(await run("login", [], { url: app, token: "fixture" }, process.cwd(), null), 0);
  assert.deepEqual(listProfiles().map((profile) => [profile.url, profile.app]), [[api, app]]);
});

test("a receipt that cannot be confirmed removes the newly saved credential", async t => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cli-receipt-"));
  const old = process.env.FOLDRUN_HOME;
  process.env.FOLDRUN_HOME = home;
  t.after(() => { if (old === undefined) delete process.env.FOLDRUN_HOME; else process.env.FOLDRUN_HOME = old; fs.rmSync(home, { recursive: true, force: true }); });
  let attempts = 0;
  t.mock.method(globalThis, "fetch", async (input: string) => {
    if (String(input).endsWith("/v1/signin/token")) attempts++;
    return Response.json({}, { status: 409 });
  });
  const { storeSignIn } = await import("../src/commands.mjs");
  await assert.rejects(storeSignIn("https://example.test", { token: "test-key", account: "acme", email: "a@example.test", role: "admin", receipt: "receipt" }, {}, null), /receipt/);
  assert.equal(attempts, 3);
  assert.deepEqual((await import("../src/credentials.mjs")).readCredentials().profiles, {});
});
