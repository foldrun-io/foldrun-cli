// Signing in to an MCP server with OAuth from foldrun code on this computer
// (FOL-696, src/code-mcp-oauth.mjs): what a sign-in belongs to, the loopback
// callback, renewal under one lock across processes, the whole login against
// a fake server and authorization server, and the token reaching the
// server's connection.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-")));
process.env.FOLDRUN_HOME = home;

const { resolveServer, resolveAgentServer, connectServer, mcpManager, approveServer } = await import("../src/code-mcp.mjs");
const { loopback, bearerFor, loginServer, logoutServer, readStore, signInOf, signInFetcher, namesAuthorization, withLock, loginProblem } = await import("../src/code-mcp-oauth.mjs");
const core = await import("@foldrun/core/oauth-mcp");
const storeFile = path.join(home, "code-mcp-oauth.json");
const writeStore = (st: unknown) => fs.writeFileSync(storeFile, JSON.stringify(st), { mode: 0o600 });

const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-mcp-oauth-")));
const entry = (name: string, raw: unknown, d = dir, file = path.join(d, ".mcp.json")): any => resolveServer({ name, source: "project", file, raw }, d, { PATH: process.env.PATH, HOME: home, TOK: "t" });

test("a sign-in belongs to the entry — folder, file, name, address — not its headers; never a program's or a sub-agent's", () => {
  const a = entry("linear", { type: "http", url: "https://mcp.example.com/mcp" });
  const withHeader = entry("linear", { type: "http", url: "https://mcp.example.com/mcp", headers: { "X-Org": "${TOK}" } });
  assert.ok(a.oauthId && a.oauthId === withHeader.oauthId);
  assert.notEqual(a.hash, withHeader.hash, "the yes still covers the headers");
  const other = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-mcp-oauth-")));
  assert.notEqual(entry("linear", { type: "http", url: "https://mcp.example.com/mcp" }, other).oauthId, a.oauthId, "another project's entry is not signed in by it");
  assert.notEqual(entry("linear2", { type: "http", url: "https://mcp.example.com/mcp" }).oauthId, a.oauthId);
  assert.notEqual(entry("linear", { type: "http", url: "https://mcp.example.com/other" }).oauthId, a.oauthId);
  assert.equal(entry("kit", { command: "node", args: ["x.mjs"] }).oauthId, undefined);
  const sub = resolveAgentServer({ name: "helper", source: "project", file: path.join(dir, "a.md") }, { name: "linear", raw: { type: "http", url: "https://mcp.example.com/mcp" } }, dir, {}, false);
  assert.equal(sub.oauthId, undefined);
  assert.ok(namesAuthorization({ headers: { AUTHORIZATION: "x" } }));
  assert.ok(!namesAuthorization({ headers: { "X-Auth": "x" } }));
});

const get = (port: number, q: string, host = `127.0.0.1:${port}`) =>
  new Promise<number>((resolve, reject) => {
    import("node:http").then(({ request }) => {
      const req = request({ host: "127.0.0.1", port, path: `/callback?${q}`, headers: { host } }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on("error", reject);
      req.end();
    });
  });

test("the loopback: a stray or a wrong Host leaves it open, the first valid answer ends it, a second is not taken", async () => {
  const check = (q: URLSearchParams) => core.checkMcpCallback(q, { state: "S", issuer: "https://auth.example.com" });
  const lb = await loopback(check, { ms: 5000 });
  const waiting = lb.wait();
  assert.equal(await get(lb.port, "state=WRONG&code=x&iss=https://auth.example.com"), 400);
  assert.equal(await get(lb.port, "state=S&code=x&iss=https://auth.example.com", "evil.example.com"), 404);
  assert.equal(await get(lb.port, "state=S&code=good&iss=https://auth.example.com"), 200);
  assert.deepEqual(await waiting, { code: "good" });
  await assert.rejects(get(lb.port, "state=S&code=again&iss=https://auth.example.com"), "closed after the answer");
});

test("the loopback gives up after its time, and when stopped", async () => {
  const check = () => ({ stray: "x" }) as const;
  const lb = await loopback(check, { ms: 100 });
  assert.match(((await lb.wait()) as { failed: string }).failed, /did not come back/);
  const ac = new AbortController();
  const lb2 = await loopback(check, { ms: 5000, signal: ac.signal });
  const w = lb2.wait();
  ac.abort();
  assert.deepEqual(await w, { failed: "stopped" });
});

const signin = (over: Record<string, unknown> = {}) => ({ name: "linear", endpoint: "https://mcp.example.com/mcp", resource: "https://mcp.example.com", issuer: "https://auth.example.com", token_url: "https://auth.example.com/token", client_id: "c1", scopes: "", access_token: "OLD", refresh_token: "R1", at: "x", ...over });

function fakeCore(answer: (rt: string) => Promise<unknown>) {
  const calls: string[] = [];
  return {
    calls,
    core: {
      refreshMcpToken: async (_s: unknown, _c: string, rt: string) => {
        calls.push(rt);
        return answer(rt);
      },
    },
  };
}

test("renewal: the stored token while it lasts; early when it nearly ends; a refused one renewed; a rotation omitted keeps the old refresh token", async () => {
  writeStore({ v: 1, signins: { id1: signin({ expires_at: Date.now() + 3600_000 }) }, clients: {} });
  const f = fakeCore(async () => ({ access_token: "NEW", expires_at: Date.now() + 3600_000 }));
  const bearer = bearerFor("id1", "linear", null, f.core);
  assert.equal(await bearer({}), "OLD");
  assert.equal(f.calls.length, 0);
  assert.equal(await bearer({ rejected: "OLD" }), "NEW");
  assert.equal(readStore().signins.id1!.refresh_token, "R1", "no new refresh token: the old one stays");
  // A late 401 for a token another session already replaced: the winner's token, no second refresh.
  assert.equal(await bearer({ rejected: "OLD" }), "NEW");
  assert.equal(f.calls.length, 1);
  writeStore({ v: 1, signins: { id1: signin({ expires_at: Date.now() + 10_000 }) }, clients: {} });
  assert.equal(await bearer({}), "NEW", "under a minute left: renewed first");
  assert.equal(fs.statSync(storeFile).mode & 0o777, 0o600);
});

test("renewal: a spent refresh token signs out; a passing failure keeps the sign-in; signed out sends nothing", async () => {
  writeStore({ v: 1, signins: { id1: signin() }, clients: {} });
  const passing = fakeCore(async () => { throw Object.assign(new Error("503"), { kind: "transient" }); });
  await assert.rejects(bearerFor("id1", "linear", null, passing.core)({ rejected: "OLD" }), /503/);
  assert.ok(readStore().signins.id1, "kept");
  const spent = fakeCore(async () => { throw Object.assign(new Error("invalid_grant"), { kind: "grant" }); });
  await assert.rejects(bearerFor("id1", "linear", null, spent.core)({ rejected: "OLD" }), /signed out of linear — \/setup mcp login linear/);
  assert.equal(readStore().signins.id1, undefined);
  await assert.rejects(bearerFor("id1", "linear", null, spent.core)({}), /signed out/);
});

test("two koder processes renewing at once spend the refresh token once", async () => {
  writeStore({ v: 1, signins: { id1: signin() }, clients: {} });
  const count = path.join(home, "refreshes.log");
  fs.rmSync(count, { force: true });
  const mod = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "code-mcp-oauth.mjs");
  const child = `
    import fs from "node:fs";
    const { bearerFor } = await import(${JSON.stringify(mod)});
    const core = { refreshMcpToken: async (_s, _c, rt) => {
      fs.appendFileSync(${JSON.stringify(count)}, rt + "\\n");
      await new Promise((r) => setTimeout(r, 300));
      return { access_token: "NEW-" + process.pid, refresh_token: "R2", expires_at: Date.now() + 3600000 };
    } };
    process.stdout.write(await bearerFor("id1", "linear", null, core)({ rejected: "OLD" }));
  `;
  const run = () => new Promise<string>((resolve, reject) => {
    const p = spawn((process.env.KODER_RUNTIME || process.execPath), ["--input-type=module", "-e", child], { env: { ...process.env, FOLDRUN_HOME: home } });
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(err))));
  });
  const [a, b] = await Promise.all([run(), run()]);
  assert.equal(fs.readFileSync(count, "utf8").trim().split("\n").length, 1, "one refresh");
  assert.equal(a, b, "both use the winner's token");
  assert.equal(readStore().signins.id1!.refresh_token, "R2");
});

test("logout takes the sign-in away; one not signed in says so", async () => {
  writeStore({ v: 1, signins: { id1: signin() }, clients: {} });
  assert.equal(await logoutServer("id1"), true);
  assert.equal(signInOf("id1"), null);
  assert.equal(await logoutServer("id1"), false);
});

// A server and its authorization server, answered in process.
function world(o: { register?: boolean } = {}) {
  const seen: string[] = [];
  let registered = 0;
  const json = (doc: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(doc), { status, headers: { "content-type": "application/json", ...headers } });
  const fetcher = async (url: string, init: RequestInit = {}) => {
    assert.equal(init.redirect, "error", `no redirect for ${url}`);
    const key = `${init.method ?? "GET"} ${url}`;
    seen.push(key);
    if (key === "POST https://mcp.example.com/mcp") return json({}, 401, { "www-authenticate": 'Bearer resource_metadata="https://mcp.example.com/.well-known/oauth-protected-resource/mcp", scope="read"' });
    if (url === "https://mcp.example.com/.well-known/oauth-protected-resource/mcp") return json({ resource: "https://mcp.example.com/mcp", authorization_servers: ["https://auth.example.com"] });
    if (url === "https://auth.example.com/.well-known/oauth-authorization-server") {
      return json({ issuer: "https://auth.example.com", authorization_endpoint: "https://auth.example.com/authorize", token_endpoint: "https://auth.example.com/token", code_challenge_methods_supported: ["S256"], authorization_response_iss_parameter_supported: true, ...(o.register === false ? {} : { registration_endpoint: "https://auth.example.com/register" }) });
    }
    if (key === "POST https://auth.example.com/register") {
      registered++;
      const body = JSON.parse(String(init.body));
      assert.match(body.redirect_uris[0], /^http:\/\/127\.0\.0\.1:\d+\/callback$/);
      return json({ client_id: `client-${registered}` }, 201);
    }
    if (key === "POST https://auth.example.com/token") {
      const form = new URLSearchParams(String(init.body));
      assert.equal(form.get("resource"), "https://mcp.example.com/mcp");
      assert.equal(form.get("code"), "the-code");
      assert.ok(form.get("code_verifier"));
      return json({ access_token: "tok-ACCESS-9f3", refresh_token: "tok-REFRESH-7c1", token_type: "Bearer", expires_in: 3600, scope: "read" });
    }
    return new Response("no", { status: 404 });
  };
  // The browser: one stray answer first, then the real one, as the authorization server would send it.
  const open = (url: string) => {
    const u = new URL(url);
    const back = new URL(u.searchParams.get("redirect_uri")!);
    const state = u.searchParams.get("state")!;
    assert.equal(u.searchParams.get("resource"), "https://mcp.example.com/mcp");
    assert.equal(u.searchParams.get("code_challenge_method"), "S256");
    (async () => {
      await get(Number(back.port), `state=nope&code=x&iss=https://auth.example.com`);
      await get(Number(back.port), `state=${encodeURIComponent(state)}&code=the-code&iss=${encodeURIComponent("https://auth.example.com")}`);
    })();
    return true;
  };
  return { fetcher, open, seen, registered: () => registered };
}

test("login end to end: discovery, registration, consent, tokens kept for this entry; a second login reuses the client", async () => {
  fs.rmSync(storeFile, { force: true });
  const r = entry("linear", { type: "http", url: "https://mcp.example.com/mcp" });
  const row = { name: "linear", resolved: r, raw: { type: "http", url: "https://mcp.example.com/mcp" } };
  const w = world();
  const said: string[] = [];
  const got = await loginServer(row, { fetchServer: fetch, fetcher: w.fetcher, open: w.open, say: (t: string) => said.push(t), ms: 5000 });
  assert.deepEqual(got, { issuer: "https://auth.example.com", resource: "https://mcp.example.com/mcp", refreshes: true });
  assert.match(readStore().signins[r.oauthId]!.gen, /^[0-9a-f]{16}$/);
  assert.match(said[0]!, /signs in at https:\/\/auth\.example\.com · for https:\/\/mcp\.example\.com\/mcp · asks for: read/);
  const st = readStore();
  assert.equal(st.signins[r.oauthId]!.access_token, "tok-ACCESS-9f3");
  assert.equal(st.signins[r.oauthId]!.client_id, "client-1");
  assert.equal(st.clients["https://auth.example.com"]!.client_id, "client-1");
  assert.ok(!/tok-(ACCESS|REFRESH)/.test(said.join("\n")), "no token is said");
  const again = world();
  await loginServer(row, { fetchServer: fetch, fetcher: again.fetcher, open: again.open, say: () => {}, ms: 5000 });
  assert.equal(again.registered(), 0, "registered once, used again on its port");
});

test("login refuses what it cannot sign in: a program, an SSE server, its own Authorization header, a server with no registration and no client id", async () => {
  const base = { fetchServer: fetch, say: () => {}, ms: 2000 };
  await assert.rejects(loginServer({ name: "kit", resolved: entry("kit", { command: "node", args: ["x"] }) }, base), /https address/);
  await assert.rejects(loginServer({ name: "old", resolved: entry("old", { type: "sse", url: "https://mcp.example.com/sse" }) }, base), /SSE/);
  const raw = { type: "http", url: "https://mcp.example.com/mcp", headers: { Authorization: "Bearer ${TOK}" } };
  await assert.rejects(loginServer({ name: "own", resolved: entry("own", raw), raw }, base), /Authorization header/);
  fs.rmSync(storeFile, { force: true });
  const w = world({ register: false });
  await assert.rejects(loginServer({ name: "noreg", resolved: entry("noreg", { type: "http", url: "https://mcp.example.com/mcp" }) }, { ...base, fetcher: w.fetcher, open: w.open }), /--client-id/);
});

test("a signed-in server is connected with a bearer; one signed out without", async () => {
  const r = entry("linear", { type: "http", url: "https://mcp.example.com/mcp" });
  writeStore({ v: 1, signins: { [r.oauthId]: signin({ access_token: "LIVE", expires_at: Date.now() + 3600_000 }) }, clients: {} });
  const specs: any[] = [];
  const o = { dir, env: () => ({}), connect: async (servers: Record<string, any>) => { specs.push(servers.linear); return { tools: [], instructions: [], close: async () => {} }; } };
  await connectServer(o, "linear", r, AbortSignal.timeout(5000));
  assert.equal(typeof specs[0].bearer, "function");
  assert.equal(await specs[0].bearer({}), "LIVE");
  await logoutServer(r.oauthId);
  await connectServer(o, "linear", r, AbortSignal.timeout(5000));
  assert.equal(specs[1].bearer, undefined);
});

test("the sign-in fetcher: the server's own origin goes its way; another host must be https and goes by the public-address door, never redirected", async () => {
  const own: string[] = [];
  const pub: any[] = [];
  const f = signInFetcher("https://mcp.example.com/mcp", (async (u: string, i: RequestInit) => { own.push(`${u} ${i.redirect}`); return new Response("{}"); }) as typeof fetch, {
    requestPublic: async (u: string, i: any) => { pub.push([u, i.redirects, i.method]); return { status: 200, url: u, type: "application/json", body: Buffer.from("{}"), cut: false }; },
  });
  await f("https://mcp.example.com/.well-known/oauth-protected-resource");
  await f("https://auth.example.com/token", { method: "POST", body: "a=b" });
  await assert.rejects(f("http://auth.example.com/token"), /not https/);
  assert.deepEqual(own, ["https://mcp.example.com/.well-known/oauth-protected-resource error"]);
  assert.deepEqual(pub, [["https://auth.example.com/token", false, "POST"]]);
});

test("the lock: a holder that died is taken over; a live one is waited for, never taken; a lost lock writes nothing", async () => {
  const lock = path.join(home, "code-mcp-oauth.json.lock");
  const dead = spawn((process.env.KODER_RUNTIME || process.execPath), ["-e", ""]);
  const pid = await new Promise<number>((r) => dead.on("close", () => r(dead.pid!)));
  fs.writeFileSync(lock, `${pid}:old`);
  assert.equal(await withLock(async () => "got it"), "got it");
  assert.ok(!fs.existsSync(lock), "released");
  // A live holder (the test's parent stands in: alive, not us), however old its file.
  fs.writeFileSync(lock, `${process.ppid}:slow`);
  fs.utimesSync(lock, new Date(0), new Date(0));
  await assert.rejects(withLock(async () => "never", { waitMs: 300 }), /another foldrun session/);
  assert.equal(fs.readFileSync(lock, "utf8"), `${process.ppid}:slow`, "not taken over for being slow");
  fs.rmSync(lock);
  writeStore({ v: 1, signins: {}, clients: {}, ended: {} });
  await assert.rejects(withLock(async (commit: any) => {
    fs.writeFileSync(lock, "999999:someone-else");
    commit({ v: 1, signins: { x: signin() }, clients: {}, ended: {} });
  }), /lock was lost/);
  assert.deepEqual(readStore().signins, {}, "nothing written");
  fs.rmSync(lock, { force: true });
});

test("two koder processes recovering one dead lock hold it one at a time", async () => {
  const lock = path.join(home, "code-mcp-oauth.json.lock");
  const dead = spawn((process.env.KODER_RUNTIME || process.execPath), ["-e", ""]);
  const pid = await new Promise<number>((r) => dead.on("close", () => r(dead.pid!)));
  fs.writeFileSync(lock, `${pid}:crashed`);
  const log = path.join(home, "holds.log");
  fs.rmSync(log, { force: true });
  const mod = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "code-mcp-oauth.mjs");
  const child = `
    import fs from "node:fs";
    const { withLock } = await import(${JSON.stringify(mod)});
    await withLock(async () => {
      fs.appendFileSync(${JSON.stringify(log)}, "in " + process.pid + "\\n");
      await new Promise((r) => setTimeout(r, 250));
      fs.appendFileSync(${JSON.stringify(log)}, "out " + process.pid + "\\n");
    });
  `;
  const run = () => new Promise<void>((resolve, reject) => {
    const p = spawn((process.env.KODER_RUNTIME || process.execPath), ["--input-type=module", "-e", child], { env: { ...process.env, FOLDRUN_HOME: home } });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(err))));
  });
  await Promise.all([run(), run(), run()]);
  const lines = fs.readFileSync(log, "utf8").trim().split("\n");
  assert.equal(lines.length, 6);
  for (let i = 0; i < 6; i += 2) {
    assert.match(lines[i]!, /^in /);
    assert.equal(lines[i + 1], lines[i]!.replace("in", "out"), "each hold ends before the next begins");
  }
});

test("forget that cannot sign out takes nothing back", async () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-mcp-oauth-")));
  fs.writeFileSync(path.join(d, ".mcp.json"), JSON.stringify({ mcpServers: { linear: { type: "http", url: "https://mcp.example.com/mcp" } } }));
  const m = mcpManager({ dir: d, env: () => ({}), connect: async () => ({ tools: [], instructions: [], close: async () => {} }) });
  const row: any = (await m.look()).rows.find((x: any) => x.name === "linear");
  approveServer(row.resolved.hash, "linear", d);
  writeStore({ v: 1, signins: { [row.resolved.oauthId]: signin({ gen: "g" }) }, clients: {}, ended: {} });
  process.env.FOLDRUN_KODER_MCP_LOCK_MS = "300";
  try {
    await withLock(async () => {
      await assert.rejects(m.forget(row), /another foldrun session/);
    }, { waitMs: 1000 });
  } finally {
    delete process.env.FOLDRUN_KODER_MCP_LOCK_MS;
  }
  assert.ok(signInOf(row.resolved.oauthId), "still signed in");
  assert.equal(((await m.look()).rows.find((x: any) => x.name === "linear") as any).state === "waiting", false, "the yes is kept");
});

test("a login still open when its server is signed out of, or its yes taken back, keeps nothing", async () => {
  const r = entry("linear", { type: "http", url: "https://mcp.example.com/mcp" });
  const row = { name: "linear", resolved: r, raw: { type: "http", url: "https://mcp.example.com/mcp" } };
  fs.rmSync(storeFile, { force: true });
  const w = world();
  const open = (url: string) => {
    logoutServer(r.oauthId).then(() => w.open(url));
    return true;
  };
  await assert.rejects(loginServer(row, { fetchServer: fetch, fetcher: w.fetcher, open, say: () => {}, ms: 5000 }), /signed out of it while/);
  assert.equal(signInOf(r.oauthId), null);
  const w2 = world();
  await assert.rejects(loginServer(row, { fetchServer: fetch, fetcher: w2.fetcher, open: w2.open, say: () => {}, ms: 5000, current: async () => false }), /yes taken back/);
  assert.equal(signInOf(r.oauthId), null);
});

test("a connection keeps to the sign-in it was made with; tool keys change with each sign-in", async () => {
  writeStore({ v: 1, signins: { id1: signin({ gen: "g1" }) }, clients: {}, ended: {} });
  const b = bearerFor("id1", "linear", null, {}, "g1");
  assert.equal(await b({}), "OLD");
  writeStore({ v: 1, signins: { id1: signin({ gen: "g2", access_token: "OTHER" }) }, clients: {}, ended: {} });
  await assert.rejects(b({}), /signed in again since it started — \/setup mcp restart linear/);
  const r = entry("linear", { type: "http", url: "https://mcp.example.com/mcp" });
  const keys: string[] = [];
  const o = { dir, env: () => ({}), connect: async () => ({ tools: [{ name: "mcp__linear__issues", description: "d", input_schema: {} }], instructions: [], close: async () => {} }) };
  for (const gen of ["a", "b"]) {
    writeStore({ v: 1, signins: { [r.oauthId]: signin({ gen }) }, clients: {}, ended: {} });
    const got: any = await connectServer(o, "linear", r, AbortSignal.timeout(5000));
    keys.push(got.tools[0].key);
  }
  assert.notEqual(keys[0], keys[1]);
});

test("forget (and rm) delete the sign-in with the yes; a server that failed for want of it starts with it", async () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-mcp-oauth-")));
  fs.writeFileSync(path.join(d, ".mcp.json"), JSON.stringify({ mcpServers: { linear: { type: "http", url: "https://mcp.example.com/mcp" } } }));
  let signedIn = false;
  const m = mcpManager({ dir: d, env: () => ({}), connect: async (servers: Record<string, any>) => {
    if (!servers.linear.bearer) throw new Error("401 Unauthorized");
    return { tools: [], instructions: [], close: async () => {} };
  } });
  let row: any = (await m.look()).rows.find((x: any) => x.name === "linear");
  approveServer(row.resolved.hash, "linear", d);
  assert.match(String(await m.restart(row, AbortSignal.timeout(5000))), /401/);
  row = (await m.look()).rows.find((x: any) => x.name === "linear");
  assert.equal(row.state, "failed");
  writeStore({ v: 1, signins: { [row.resolved.oauthId]: signin({ gen: "g" }) }, clients: {}, ended: {} });
  signedIn = true;
  assert.equal(await m.restart(row, AbortSignal.timeout(5000)), null);
  row = (await m.look()).rows.find((x: any) => x.name === "linear");
  assert.equal(row.state, "on");
  assert.equal(row.signedIn.issuer, "https://auth.example.com");
  await m.forget(row);
  assert.equal(signInOf(row.resolved.oauthId), null);
  assert.ok(signedIn);
});

test("login is refused before anything is reached: a program, plain http, its own Authorization", () => {
  assert.match(loginProblem({ name: "kit", resolved: entry("kit", { command: "node", args: ["x"] }) })!, /https address/);
  assert.match(loginProblem({ name: "loc", resolved: entry("loc", { type: "http", url: "http://localhost:3000/mcp" }) })!, /needs an https/);
  assert.equal(loginProblem({ name: "ok", resolved: entry("ok", { type: "http", url: "https://mcp.example.com/mcp" }) }), null);
});

test("forget takes back a yes given for this session only", async () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-mcp-oauth-")));
  fs.writeFileSync(path.join(d, ".mcp.json"), JSON.stringify({ mcpServers: { linear: { type: "http", url: "https://mcp.example.com/mcp" } } }));
  const m = mcpManager({ dir: d, env: () => ({}), connect: async () => ({ tools: [], instructions: [], close: async () => {} }) });
  let row: any = (await m.look()).rows.find((x: any) => x.name === "linear");
  assert.equal(await m.approveForSession(row, AbortSignal.timeout(5000)), null);
  await m.forget(row);
  row = (await m.look()).rows.find((x: any) => x.name === "linear");
  assert.equal(row.state, "waiting");
});
