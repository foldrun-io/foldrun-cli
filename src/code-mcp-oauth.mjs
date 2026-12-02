// Signing in to an MCP server with OAuth from `foldrun code` on this
// computer (FOL-696): `/setup mcp login <name>` and `/setup mcp logout <name>`.
//
// The rules, argued with Codex (3 Dec 2026):
//   - only for a server at an https address (Streamable HTTP) that already
//     has the person's yes, and whose entry names no Authorization header;
//   - a sign-in belongs to that entry — this folder, the file it is written
//     in, its name and address — never to the address alone: the same server
//     named in another project is not signed in by it;
//   - requests to the server's own origin go the way its traffic goes (the
//     session's site list, the sandbox's proxy); any other host (the
//     authorization server) must be https and a public address, checked on
//     the address connected to; no request follows a redirect;
//   - the browser comes back to 127.0.0.1 on a port opened before it is
//     sent (RFC 8252 §7.3); a request that is not this sign-in's answer
//     leaves the listener open; the first valid answer ends it;
//   - tokens live in one file only its owner reads (credentialsDir), never
//     in .mcp.json, the transcript or anything the agent sees. One lock
//     covers read, refresh and write, so two sessions never spend the same
//     refresh token, and logout takes the same lock;
//   - a token refused mid-call renews once; a tool call is never sent twice
//     (core's bearerFetch).
// Not here: SSE servers, pushed authorization requests, revoking at the
// issuer on logout, a client metadata document for koder.

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { credentialsDir } from "./credentials.mjs";
import { writePrivate } from "./code-session.mjs";
import { requestHere } from "./web-here.mjs";

/** How long the browser has to come back. */
export const LOGIN_MS = 5 * 60_000;
/** A token this close to its end is renewed before it is used. */
const EARLY_MS = 60_000;
const LOCK_STALE_MS = 30_000;
const LOCK_WAIT_MS = 15_000;

const storeFile = () => path.join(credentialsDir(), "code-mcp-oauth.json");
const lockFile = () => `${storeFile()}.lock`;

/** @typedef {{ name: string, endpoint: string, resource: string, issuer: string, token_url: string, client_id: string, scopes: string, access_token: string, refresh_token?: string, expires_at?: number, at: string, gen: string }} SignIn */
/** @typedef {{ v: 1, signins: Record<string, SignIn>, clients: Record<string, { client_id: string, port: number, at: string }>, ended: Record<string, number> }} Store */

/** @returns {Store} */
export function readStore() {
  try {
    const doc = JSON.parse(fs.readFileSync(storeFile(), "utf8"));
    if (doc && typeof doc === "object" && doc.v === 1) return { v: 1, signins: doc.signins ?? {}, clients: doc.clients ?? {}, ended: doc.ended ?? {} };
  } catch {
    /* none yet, or unreadable: signed out */
  }
  return { v: 1, signins: {}, clients: {}, ended: {} };
}

function writeStore(/** @type {Store} */ st) {
  fs.mkdirSync(credentialsDir(), { recursive: true, mode: 0o700 });
  writePrivate(storeFile(), `${JSON.stringify(st, null, 2)}\n`);
}

/** Whether the process that wrote a lock is still alive (EPERM: alive, not ours to signal). */
function alive(/** @type {number} */ pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return /** @type {any} */ (err).code === "EPERM";
  }
}

/**
 * One holder at a time across every koder on this computer: a file made with
 * O_EXCL holding the holder's pid. It is taken over only when that process is
 * gone — never for being slow, so a holder paused mid-refresh cannot write
 * after another took its place (Codex). `commit` writes only while the lock
 * is still this holder's.
 * @template T @param {(commit: (st: Store) => void) => Promise<T>} fn @param {{ waitMs?: number }} [o] @returns {Promise<T>}
 */
export async function withLock(fn, o = {}) {
  fs.mkdirSync(credentialsDir(), { recursive: true, mode: 0o700 });
  const until = Date.now() + (o.waitMs ?? LOCK_WAIT_MS);
  const mine = `${process.pid} ${crypto.randomBytes(8).toString("hex")}`;
  for (;;) {
    try {
      fs.writeFileSync(lockFile(), mine, { flag: "wx", mode: 0o600 });
      break;
    } catch (err) {
      if (/** @type {any} */ (err).code !== "EEXIST") throw err;
      try {
        const held = fs.readFileSync(lockFile(), "utf8");
        const pid = Number(held.split(" ")[0]);
        // A holder that died, or a file no holder wrote whole (and old enough not to be mid-write).
        const gone = Number.isInteger(pid) && pid > 0 ? !alive(pid) : Date.now() - fs.statSync(lockFile()).mtimeMs > LOCK_STALE_MS;
        if (gone && fs.readFileSync(lockFile(), "utf8") === held) fs.rmSync(lockFile(), { force: true });
      } catch {
        /* gone already */
      }
      if (Date.now() > until) throw new Error("another foldrun session is renewing an MCP sign-in — try again in a moment");
      await new Promise((r) => setTimeout(r, 40 + Math.random() * 60));
    }
  }
  const ours = () => {
    try {
      return fs.readFileSync(lockFile(), "utf8") === mine;
    } catch {
      return false;
    }
  };
  const commit = (/** @type {Store} */ st) => {
    if (!ours()) throw new Error("the MCP sign-in lock was lost — nothing was written; try again");
    writeStore(st);
  };
  try {
    return await fn(commit);
  } finally {
    if (ours()) fs.rmSync(lockFile(), { force: true });
  }
}

/** The sign-in an entry has, if any (no token in what is returned to show). */
export function signInOf(/** @type {string | undefined} */ id) {
  if (!id) return null;
  const e = readStore().signins[id];
  return e ? { issuer: e.issuer, resource: e.resource, scopes: e.scopes, at: e.at, gen: String(e.gen ?? "") } : null;
}

/**
 * The fetcher for one server's sign-in: its own origin the way its traffic
 * goes (`server`), every other host https, public and never redirected.
 * @param {string} endpoint @param {typeof fetch} server
 * @param {{ requestPublic?: typeof requestHere }} [o]
 */
export function signInFetcher(endpoint, server, o = {}) {
  const own = new URL(endpoint).origin;
  const req = o.requestPublic ?? requestHere;
  return async (/** @type {string} */ url, /** @type {RequestInit} */ init = {}) => {
    const u = new URL(url);
    if (u.origin === own) return server(url, { ...init, redirect: "error" });
    if (u.protocol !== "https:") throw new Error(`${u.host} is not https — refused`);
    const headers = Object.fromEntries(new Headers(init.headers).entries());
    const r = await req(url, { method: init.method ?? "GET", ...(typeof init.body === "string" ? { body: init.body } : {}), headers, redirects: false, ...(init.signal ? { signal: init.signal } : {}) });
    const empty = [101, 204, 205, 304].includes(r.status);
    return new Response(empty ? null : r.body, { status: r.status, headers: r.type ? { "content-type": r.type } : {} });
  };
}

/** Open a URL in the person's browser, with no shell between (Codex). */
export function openInBrowser(/** @type {string} */ url) {
  const [cmd, args] = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] : ["xdg-open", [url]];
  try {
    const p = spawn(cmd, args, { stdio: "ignore", detached: true, shell: false });
    p.on("error", () => undefined);
    p.unref();
    return true;
  } catch {
    return false;
  }
}

const PAGE = (/** @type {string} */ title, /** @type {string} */ text) =>
  `<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>foldrun</title><body style="font:16px system-ui;margin:4em auto;max-width:32em"><h1 style="font-size:1.3em">${title}</h1><p>${text}</p></body>`;

/**
 * The loopback listener: bound before the browser is sent, so the port is
 * known. Each request is read by `check`; a stray one is answered and the
 * listener stays; the first final answer is taken synchronously and ends it.
 * @param {(q: URLSearchParams) => { code: string } | { stray: string } | { failed: string }} check
 * @param {{ port?: number, signal?: AbortSignal, ms?: number }} o
 */
export async function loopback(check, o = {}) {
  const server = http.createServer();
  /** @type {(v: { code: string } | { failed: string }) => void} */
  let settle = () => undefined;
  const answer = new Promise((resolve) => (settle = resolve));
  let done = false;
  let port = 0;
  server.on("request", (req, res) => {
    const reply = (/** @type {number} */ status, /** @type {string} */ body) => {
      res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" });
      res.end(body);
    };
    let u;
    try {
      u = new URL(req.url ?? "/", "http://127.0.0.1");
    } catch {
      return reply(400, PAGE("Not this", "This address is foldrun's sign-in callback."));
    }
    // Exact host and port: a page that rebinds a name to 127.0.0.1 sends its own Host (RFC 8252 §8.3).
    if (done || req.method !== "GET" || u.pathname !== "/callback" || req.headers.host !== `127.0.0.1:${port}`) return reply(404, PAGE("Not this", "This address is foldrun's sign-in callback."));
    const got = check(u.searchParams);
    if ("stray" in got) return reply(400, PAGE("Not this sign-in", "This answer is not the one foldrun is waiting for. Go back to the terminal."));
    done = true;
    settle(got);
    if ("code" in got) reply(200, PAGE("Answer received", "Go back to the terminal: it says when the sign-in is done."));
    else reply(400, PAGE("Not signed in", "The sign-in did not finish. The terminal says why."));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(o.port ?? 0, "127.0.0.1", () => resolve(undefined));
  });
  port = /** @type {any} */ (server.address()).port;
  const ms = o.ms ?? LOGIN_MS;
  const wait = async () => {
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;
    const onAbort = () => settle({ failed: "stopped" });
    o.signal?.addEventListener("abort", onAbort, { once: true });
    try {
      return await Promise.race([answer, new Promise((resolve) => (timer = setTimeout(() => resolve({ failed: `the browser did not come back within ${Math.round(ms / 60_000)} minutes` }), ms)))]);
    } finally {
      clearTimeout(timer);
      o.signal?.removeEventListener("abort", onAbort);
      done = true;
      server.close();
      server.closeAllConnections?.();
    }
  };
  return { port, redirectUri: `http://127.0.0.1:${port}/callback`, wait: /** @type {() => Promise<{ code: string } | { failed: string }>} */ (wait), close: () => server.close() };
}

/** Whether an entry's raw headers name Authorization, in any case. */
export const namesAuthorization = (/** @type {any} */ raw) => Object.keys(raw?.headers ?? {}).some((h) => h.toLowerCase() === "authorization");

/** Why this row cannot sign in, or null — asked before anything is reached (Codex). */
export function loginProblem(/** @type {{ name: string, resolved?: any, raw?: any }} */ row) {
  const r = row.resolved;
  if (!r || "problem" in r) return `${row.name} cannot be started, so it cannot be signed in to`;
  if (r.spec.type !== "http") return r.spec.type === "sse" ? "sign-in works with Streamable HTTP servers (type http), not the older SSE transport" : "sign-in is for a server at an https address; a program started here takes its keys from env";
  if (!r.oauthId) return "this server cannot hold a sign-in";
  // https only: a token is never sent in the clear, not even to this computer (Codex).
  if (!String(r.spec.url).startsWith("https://")) return "sign-in needs an https address";
  if (namesAuthorization(row.raw)) return `${row.name}'s entry sends its own Authorization header — remove it to sign in with OAuth instead`;
  return null;
}

/**
 * `/setup mcp login`: discover, register (or a client id given), consent in
 * the browser, store. Returns what to tell the person.
 * @param {{ name: string, resolved: any, raw?: any }} row the session's row, with the person's yes
 * @param {{ fetchServer: typeof fetch, clientId?: string, say: (s: string) => void, open?: (url: string) => boolean, signal?: AbortSignal, fetcher?: any, core?: any, ms?: number, current?: () => Promise<boolean> }} o
 *   `current`: whether the entry still has the person's yes as it had at the start — asked before the code is exchanged and again before it is kept.
 */
export async function loginServer(row, o) {
  const core = o.core ?? (await import("@foldrun/core/oauth-mcp").catch(() => null));
  if (!core || typeof core.exchangeMcpCode !== "function") throw new Error("this foldrun's core cannot sign in to an MCP server — update foldrun (npm i -g foldrun@latest)");
  const problem = loginProblem(row);
  if (problem) throw new Error(problem);
  const r = row.resolved;
  const endpoint = r.spec.url;
  const begun = Date.now();
  const fetcher = o.fetcher ?? signInFetcher(endpoint, o.fetchServer);
  const signIn = await core.discoverMcpSignIn(endpoint, fetcher);
  if (signIn.client.par_required) throw new Error(`${signIn.client.issuer} requires pushed authorization requests (PAR), which koder does not send yet`);
  o.say(`${row.name} signs in at ${signIn.client.issuer} · for ${signIn.resource}${signIn.scopes ? ` · asks for: ${signIn.scopes}` : ""}`);
  const issuer = signIn.client.issuer;
  const kept = readStore().clients[issuer];
  const md = /** @type {any} */ (signIn.client.metadata ?? {});
  const regEndpoint = typeof md.registration_endpoint === "string" && md.registration_endpoint.startsWith("https://") ? md.registration_endpoint : signIn.registration?.kind === "dynamic" ? signIn.registration.registration_endpoint : null;
  // A client registered before is used again on its own port; a port taken since registers anew.
  /** @type {Awaited<ReturnType<typeof loopback>> | null} */
  let lb = null;
  let clientId = o.clientId;
  const state = crypto.randomBytes(32).toString("base64url");
  const check = (/** @type {URLSearchParams} */ q) => core.checkMcpCallback(q, { state, issuer });
  if (!clientId && kept) lb = await loopback(check, { port: kept.port, ...(o.signal ? { signal: o.signal } : {}), ...(o.ms ? { ms: o.ms } : {}) }).catch(() => null);
  if (lb && kept) clientId = kept.client_id;
  if (!lb) lb = await loopback(check, { ...(o.signal ? { signal: o.signal } : {}), ...(o.ms ? { ms: o.ms } : {}) });
  try {
    if (!clientId) {
      if (!regEndpoint) throw new Error(`${issuer} takes no registration from koder — register an app there with the redirect http://127.0.0.1/callback, then /setup mcp login ${row.name} --client-id <its id>`);
      const reg = await core.registerMcpClient(regEndpoint, [lb.redirectUri], fetcher, { name: "foldrun code", ...(signIn.scopes ? { scope: signIn.scopes } : {}) });
      if (reg.client_secret) throw new Error(`${issuer} gave koder a client secret; koder signs in as a public client only`);
      clientId = reg.client_id;
      await withLock(async (commit) => {
        const st = readStore();
        st.clients[issuer] = { client_id: reg.client_id, port: /** @type {any} */ (lb).port, at: new Date().toISOString() };
        commit(st);
      });
    }
    const { verifier, challenge } = core.pkcePair();
    const url = core.mcpAuthorizeUrl(signIn, { clientId, redirectUri: lb.redirectUri, state, codeChallenge: challenge });
    const opened = (o.open ?? openInBrowser)(url);
    o.say(`${opened ? "your browser opens the sign-in; if it does not, open" : "open this in your browser"}: ${url}`);
    const got = await lb.wait();
    if ("failed" in got) throw new Error(`not signed in: ${got.failed}`);
    // The yes may have been taken back, or the server removed, while the browser was open (Codex).
    const gone = "not signed in: the server was removed, changed or its yes taken back while you signed in";
    if (o.current && !(await o.current())) throw new Error(gone);
    const tokens = await core.exchangeMcpCode(signIn, clientId, { code: got.code, codeVerifier: verifier, redirectUri: lb.redirectUri }, fetcher);
    if (o.current && !(await o.current())) throw new Error(gone);
    await withLock(async (commit) => {
      const st = readStore();
      if ((st.ended[r.oauthId] ?? 0) >= begun) throw new Error("not signed in: you signed out of it while this sign-in was open");
      st.signins[r.oauthId] = {
        name: row.name, endpoint, resource: signIn.resource, issuer, token_url: signIn.client.token_url, client_id: /** @type {string} */ (clientId), scopes: tokens.scope ?? signIn.scopes,
        access_token: tokens.access_token, ...(tokens.refresh_token ? { refresh_token: tokens.refresh_token } : {}), ...(tokens.expires_at !== undefined ? { expires_at: tokens.expires_at } : {}), at: new Date().toISOString(),
        // Changes with each sign-in, never with a renewal: what "always" for a tool was given under (Codex).
        gen: crypto.randomBytes(8).toString("hex"),
      };
      commit(st);
    });
    return { issuer, resource: signIn.resource, refreshes: Boolean(tokens.refresh_token) };
  } finally {
    lb.close();
  }
}

/** `/setup mcp logout` (and forget, rm): the sign-in goes from this computer, and a sign-in still open for it is not kept. */
export async function logoutServer(/** @type {string | undefined} */ id) {
  if (!id) return false;
  return withLock(async (commit) => {
    const st = readStore();
    const had = Boolean(st.signins[id]);
    delete st.signins[id];
    st.ended[id] = Date.now();
    commit(st);
    return had;
  });
}

/**
 * The `bearer` core's MCP client asks for each request. Fast path: the
 * stored token while it has more than a minute left. Renewal under the lock:
 * read again (another session may have renewed, or the person signed out),
 * then refresh; a refresh token the server spent or revoked signs out, a
 * passing failure keeps it.
 * `gen`: the sign-in the connection was made with; another sign-in since (another session) is not used by it.
 * @param {string} id @param {string} name @param {any} fetcher @param {any} [core] @param {string} [gen]
 */
export function bearerFor(id, name, fetcher, core, gen) {
  const out = () => new Error(`signed out of ${name} — /setup mcp login ${name}`);
  const changed = () => new Error(`${name} was signed in again since it started — /setup mcp restart ${name}`);
  return async (/** @type {{ rejected?: string }} */ { rejected } = {}) => {
    const fresh = (/** @type {SignIn} */ e) => e.expires_at === undefined || e.expires_at - Date.now() > EARLY_MS;
    const now = readStore().signins[id];
    if (!now) throw out();
    if (gen !== undefined && String(now.gen ?? "") !== gen) throw changed();
    if (rejected === undefined && fresh(now)) return now.access_token;
    const c = core ?? (await import("@foldrun/core/oauth-mcp"));
    return withLock(async (commit) => {
      const e = readStore().signins[id];
      if (!e) throw out();
      if (gen !== undefined && String(e.gen ?? "") !== gen) throw changed();
      // Another session renewed it while this one waited.
      if (fresh(e) && (rejected === undefined || e.access_token !== rejected)) return e.access_token;
      if (!e.refresh_token) {
        if (rejected === undefined && e.expires_at && e.expires_at > Date.now()) return e.access_token;
        throw out();
      }
      let t;
      try {
        t = await c.refreshMcpToken({ client: { token_url: e.token_url, issuer: e.issuer }, resource: e.resource }, e.client_id, e.refresh_token, fetcher);
      } catch (err) {
        if (/** @type {any} */ (err)?.kind === "grant") {
          const st = readStore();
          if (st.signins[id]?.refresh_token === e.refresh_token) {
            delete st.signins[id];
            commit(st);
          }
          throw out();
        }
        throw err;
      }
      const st = readStore();
      // Signed out or in again while the refresh was out: what came back is not kept.
      if (st.signins[id]?.refresh_token !== e.refresh_token || st.signins[id]?.gen !== e.gen) throw out();
      st.signins[id] = { ...e, access_token: t.access_token, refresh_token: t.refresh_token ?? e.refresh_token, ...(t.expires_at ? { expires_at: t.expires_at } : {}), at: new Date().toISOString() };
      if (t.expires_at === undefined) delete st.signins[id].expires_at;
      commit(st);
      return t.access_token;
    });
  };
}
