// What a network fault means, in words a person can act on (FOL-481).
//
//   node --test tests/net-causes.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { localFaults, localProxies, bypassed, causeOf, causeOfStatus, clockSkewSeconds } from "../src/net-causes.mjs";

const err = (code: string, message = "fetch failed") => Object.assign(new Error("fetch failed"), { cause: Object.assign(new Error(message), { code }) });

test("localProxies: only proxies on this computer, with the port each names", () => {
  assert.deepEqual(localProxies({ https_proxy: "http://127.0.0.1:12334", HTTP_PROXY: "proxy.corp:8080", all_proxy: "socks5://localhost" }), [
    { name: "https_proxy", host: "127.0.0.1", port: 12334 },
    { name: "all_proxy", host: "localhost", port: 1080 },
  ]);
});

test("localFaults: a dead local proxy, TLS checks off, ANTHROPIC_* in the shell — each with its fix", async () => {
  const f = await localFaults({ https_proxy: "127.0.0.1:12334", NODE_TLS_REJECT_UNAUTHORIZED: "0", ANTHROPIC_BASE_URL: "https://x", ANTHROPIC_API_KEY: "k" }, async () => false, { platform: "darwin" });
  assert.equal(f.length, 3);
  assert.equal(f[2].level, "warn");
  assert.doesNotMatch(f[2].cause, /ANTHROPIC_API_KEY/);
  assert.match(f[0].cause, /proxy on this computer that is not answering \(https_proxy=127\.0\.0\.1:12334\)/);
  assert.match(f[0].fix, /^turn that VPN or proxy app on, or run: unset /);
  assert.match(f[1].cause, /NODE_TLS_REJECT_UNAUTHORIZED=0/);
  assert.match(f[2].cause, /ANTHROPIC_BASE_URL set in your shell/);
  // Windows gets PowerShell's words.
  const w = await localFaults({ https_proxy: "127.0.0.1:12334" }, async () => false, { platform: "win32" });
  assert.match(w[0].fix, /Remove-Item Env:http_proxy/);
  // A proxy NO_PROXY sends the call around is no fault; the whole 127/8 is this computer.
  assert.deepEqual(await localFaults({ https_proxy: "127.0.0.1:12334", NO_PROXY: ".foldrun.io" }, async () => false, { host: "api.foldrun.io" }), []);
  assert.equal(localProxies({ https_proxy: "http://127.0.0.2:8080" }).length, 1);
  assert.equal(localProxies({ https_proxy: "http://127.proxy.example:8080" }).length, 0);
  assert.ok(bypassed("api.example.com", { NO_PROXY: "*.example.com" }));
  assert.ok(!bypassed("api.example", { NO_PROXY: "api.example:8443" }));
  assert.match(causeOf(err("ECONNREFUSED"), { env: { https_proxy: "http://127.0.0.1:9" }, platform: "win32" })!.fix, /Remove-Item Env:/);
  assert.match(causeOfStatus(401, undefined, "win32")!.fix, /claude-code\.ps1/);
  assert.ok(bypassed("api.foldrun.io", { no_proxy: "foldrun.io" }) && bypassed("x", { NO_PROXY: "*" }) && !bypassed("api.foldrun.io", { NO_PROXY: "foldrun.dev" }));
  assert.deepEqual(await localFaults({ https_proxy: "127.0.0.1:12334" }, async () => true), []);
  assert.deepEqual(await localFaults({}), []);
});

test("causeOf: each class of fault is named, through the cause chain", () => {
  const env = {};
  assert.match(causeOf(err("ECONNREFUSED"), { host: "api.foldrun.io", env })!.cause, /refused — a firewall, VPN or proxy/);
  assert.match(causeOf(err("ECONNREFUSED"), { env: { https_proxy: "http://127.0.0.1:9" } })!.cause, /refused by the proxy your shell names/);
  assert.match(causeOf(err("ENOTFOUND"), { host: "api.foldrun.io", env })!.cause, /could not look up api\.foldrun\.io \(DNS\)/);
  assert.match(causeOf(err("EHOSTUNREACH"), { env })!.cause, /no route to the internet/);
  assert.match(causeOf(err("CERT_NOT_YET_VALID"), { env })!.cause, /usually the clock is wrong/);
  assert.match(causeOf(err("ERR_TLS_CERT_ALTNAME_INVALID"), { host: "api.foldrun.io", env })!.cause, /not for api\.foldrun\.io/);
  assert.match(causeOf(Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" }), { env })!.cause, /stalled/);
  assert.match(causeOf(new Error("api.foldrun.io did not answer GET /v1/healthz within 20s"), { env })!.cause, /stalled/);
  assert.match(causeOf(err("SELF_SIGNED_CERT_IN_CHAIN"), { env })!.cause, /antivirus with HTTPS scanning, a VPN, or a company proxy/);
  assert.match(causeOf(err("UNABLE_TO_GET_ISSUER_CERT_LOCALLY"), { env })!.fix, /never set NODE_TLS_REJECT_UNAUTHORIZED=0/);
  assert.match(causeOf(err("EPROTO", "wrong version number"), { env })!.cause, /does not speak HTTPS/);
  assert.match(causeOf(err("UND_ERR_CONNECT_TIMEOUT"), { env })!.cause, /stalled/);
  assert.match(causeOf(err("ECONNRESET"), { env })!.cause, /cut partway/);
  assert.match(causeOf("Proxy Authentication Required (407)", { env })!.cause, /user name and password/);
  // Text a program printed works the same as a thrown error.
  assert.match(causeOf("API Error: Connection error. (cause: ECONNREFUSED)", { env })!.cause, /refused/);
  assert.equal(causeOf(new Error("something else entirely"), { env }), null);
});

test("causeOfStatus: the gateway's answers, and the platform's own fix wins", () => {
  assert.match(causeOfStatus(401)!.fix, /claude-code\.sh/);
  assert.match(causeOfStatus(402)!.fix, /next plan, or top up your wallet/);
  assert.match(causeOfStatus(404)!.cause, /wrong foldrun address/);
  assert.match(causeOfStatus(429)!.cause, /rate limit, not your plan/);
  assert.match(causeOfStatus(529)!.cause, /overloaded/);
  assert.match(causeOfStatus(503)!.cause, /nothing on your side/);
  assert.match(causeOfStatus(500)!.cause, /failed \(500\)/);
  assert.deepEqual(causeOfStatus(402, { error: { message: "Out of allowance", foldrun: { code: "plan_used", fix: "upgrade to Max" } } }), { cause: "Out of allowance", fix: "upgrade to Max" });
  assert.equal(causeOfStatus(200), null);
});

test("clockSkewSeconds: ahead is positive, a missing header is null", () => {
  const now = Date.parse("2026-11-29T00:10:00Z");
  assert.equal(clockSkewSeconds("Sun, 29 Nov 2026 00:00:00 GMT", now), 600);
  assert.equal(clockSkewSeconds(null, now), null);
  assert.equal(clockSkewSeconds("nonsense", now), null);
});

test("causeOfStatus: the platform's own fix is read flat too, as remoteFetch hands a refusal on", () => {
  const flat = { error: "the key was revoked", errorType: "authentication_error", foldrun: { code: "key_revoked", fix: "make a new key: foldrun login" } };
  assert.deepEqual(causeOfStatus(401, flat), { cause: "the key was revoked", fix: "make a new key: foldrun login" });
});
