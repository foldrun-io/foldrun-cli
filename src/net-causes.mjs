// What on this computer or its network is in the way, in words a person can
// act on (FOL-481, owner 29 Nov 2026: "tell them all types of error like this
// one" — a tester's VPN app had left a proxy variable pointing at itself, and
// with the VPN off every call was refused and shown as a model error).
//
// Two halves: localFaults() looks at this computer before anything is sent
// (proxy variables, TLS switches, ANTHROPIC_* in the shell); causeOf() reads
// an error a call threw (Node's codes, undici's, a certificate's) and says
// what it means. Both return { cause, fix } — never a guess presented as
// fact: where the code is ambiguous, the words say "likely".

import net from "node:net";

const PROXY_VARS = ["https_proxy", "HTTPS_PROXY", "http_proxy", "HTTP_PROXY", "all_proxy", "ALL_PROXY"];
const UNSET = "unset http_proxy https_proxy all_proxy HTTP_PROXY HTTPS_PROXY ALL_PROXY NODE_USE_ENV_PROXY";

/** @typedef {{ cause: string, fix: string, level?: "fail" | "warn" }} Fault */

/** Whether NO_PROXY sends `host` (on HTTPS, port 443) around the proxy: names, suffixes (`.x`, `*.x`), or `*`. */
export function bypassed(/** @type {string | undefined} */ host, /** @type {NodeJS.ProcessEnv} */ env = process.env) {
  if (!host) return false;
  const h = host.toLowerCase();
  return (env.NO_PROXY ?? env.no_proxy ?? "").split(",").some((raw) => {
    const m = raw.trim().toLowerCase().match(/^(.*?)(?::(\d+))?$/);
    const name = (m?.[1] ?? "").replace(/^\*?\./, "."), port = m?.[2];
    if (!name || (port && port !== "443")) return false;
    if (name === "*") return true;
    const bare = name.replace(/^\./, "");
    return h === bare || h.endsWith(`.${bare}`);
  });
}

/** The commands for this computer's shell. */
function shellWords(/** @type {string} */ platform) {
  return platform === "win32"
    ? { unsetProxy: "Remove-Item Env:http_proxy, Env:https_proxy, Env:all_proxy -ErrorAction SilentlyContinue — and remove them from your user environment variables", setup: "irm https://foldrun.ir/claude-code.ps1 | iex", profile: "your user environment variables" }
    : { unsetProxy: UNSET, setup: "curl -fsSL https://foldrun.ir/claude-code.sh | bash", profile: "your shell profile (~/.zshrc, ~/.bashrc, ~/.profile)" };
}

/** Whether something listens at host:port, within `ms`. */
export function listening(/** @type {string} */ host, /** @type {number} */ port, ms = 1500) {
  return new Promise((resolve) => {
    const s = net.connect({ host, port });
    const done = (/** @type {boolean} */ ok) => {
      s.destroy();
      resolve(ok);
    };
    s.setTimeout(Math.ceil(ms), () => done(false));
    s.once("connect", () => done(true));
    s.once("error", () => done(false));
  });
}

/** The proxy variables that point at this computer, as {name, host, port}. */
export function localProxies(/** @type {NodeJS.ProcessEnv} */ env = process.env) {
  /** @type {{ name: string, host: string, port: number }[]} */
  const out = [];
  for (const name of PROXY_VARS) {
    const v = env[name];
    if (!v) continue;
    try {
      const u = new URL(/:\/\//.test(v) ? v : `http://${v}`);
      const host = u.hostname.replace(/^\[|\]$/g, "");
      if (!(/^127\.\d+\.\d+\.\d+$/.test(host) || ["localhost", "::1", "0.0.0.0"].includes(host))) continue;
      const port = Number(u.port || (u.protocol === "https:" ? 443 : u.protocol.startsWith("socks") ? 1080 : 80));
      out.push({ name, host: host === "0.0.0.0" ? "127.0.0.1" : host, port });
    } catch {
      // an unreadable proxy value is reported by whatever reads it
    }
  }
  return out;
}

/**
 * What on this computer would get in the way of a call, before one is made.
 * `host` is where the call goes: a proxy NO_PROXY sends it around is no fault.
 * @param {NodeJS.ProcessEnv} [env]
 * @param {(host: string, port: number) => Promise<boolean>} [isUp]
 * @param {{ host?: string, platform?: string }} [o]
 * @returns {Promise<Fault[]>}
 */
export async function localFaults(env = process.env, isUp = listening, o = {}) {
  const words = shellWords(o.platform ?? process.platform);
  /** @type {Fault[]} */
  const faults = [];
  const dead = [];
  if (!bypassed(o.host, env)) for (const p of localProxies(env)) if (!(await isUp(p.host, p.port))) dead.push(`${p.name}=${p.host}:${p.port}`);
  if (dead.length)
    faults.push({
      level: "fail",
      cause: `your shell sends connections through a proxy on this computer that is not answering (${dead.join(", ")}) — usually a VPN app that is turned off; Claude Code, npm and curl then fail`,
      fix: `turn that VPN or proxy app on, or run: ${words.unsetProxy}`,
    });
  if (env.NODE_TLS_REJECT_UNAUTHORIZED === "0")
    faults.push({
      level: "fail",
      cause: "NODE_TLS_REJECT_UNAUTHORIZED=0 is set: Node accepts any certificate, so anything on the way can read your key",
      fix: `remove it from ${words.profile}; if a certificate error made you set it, the cause is something opening HTTPS on the way (an antivirus, VPN or proxy)`,
    });
  // ANTHROPIC_API_KEY is a credential for local runs (the model line says so);
  // these two point Claude Code somewhere other than its settings.
  const anth = ["ANTHROPIC_BASE_URL", "ANTHROPIC_AUTH_TOKEN"].filter((v) => env[v]);
  if (anth.length)
    faults.push({
      level: "warn",
      cause: `${anth.join(" and ")} set in your shell win over Claude Code's settings, so Claude Code uses that, not what the foldrun setup wrote`,
      fix: `if Claude Code should use foldrun, remove ${anth.length > 1 ? "them" : "it"} from ${words.profile}, open a new terminal, then run: ${words.setup}`,
    });
  return faults;
}

const CERT_INTERCEPT = new Set([
  "SELF_SIGNED_CERT_IN_CHAIN",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "UNABLE_TO_GET_ISSUER_CERT",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "CERT_UNTRUSTED",
]);
const CERT_TIME = new Set(["CERT_NOT_YET_VALID", "CERT_HAS_EXPIRED"]);

/** Every code and message along an error's cause chain. */
function codesOf(/** @type {unknown} */ err) {
  const codes = new Set();
  const words = [];
  const seen = new Set();
  const walk = (/** @type {any} */ e) => {
    if (e == null || seen.has(e)) return;
    seen.add(e);
    if (typeof e === "string") return void words.push(e);
    if (typeof e.code === "string") codes.add(e.code);
    if (e.name === "TimeoutError") codes.add("TimeoutError");
    if (typeof e.message === "string") words.push(e.message);
    if (Array.isArray(e.errors)) e.errors.forEach(walk);
    walk(e.cause);
  };
  walk(err);
  const text = words.join(" ");
  for (const m of text.matchAll(/\b(E[A-Z]{3,}|UND_ERR_[A-Z_]+|[A-Z_]*CERT[A-Z_]*)\b/g)) codes.add(m[1]);
  return { codes, text };
}

/**
 * What a failed call means, from the error it threw (or the text a program
 * printed), or null when nothing here recognises it.
 * @param {unknown} err @param {{ host?: string, env?: NodeJS.ProcessEnv, platform?: string }} [o]
 * @returns {Fault | null}
 */
export function causeOf(err, o = {}) {
  const { codes, text } = codesOf(err);
  const host = o.host ?? "the server";
  const env = o.env ?? process.env;
  const words = shellWords(o.platform ?? process.platform);
  const has = (/** @type {string[]} */ ...c) => c.some((x) => codes.has(x));
  const proxied = PROXY_VARS.some((v) => env[v]) && !bypassed(o.host, env);
  if (has("ECONNREFUSED"))
    return proxied && localProxies(env).length
      ? { cause: "the connection was refused by the proxy your shell names, on this computer — usually a VPN app that is turned off", fix: `turn that VPN or proxy app on, or run: ${words.unsetProxy}` }
      : { cause: `the connection to ${host} was refused — a firewall, VPN or proxy on this computer is blocking it`, fix: "turn off or allow foldrun in that firewall or VPN app, then try again; foldrun doctor shows where it stops" };
  if (has("ENOTFOUND", "EAI_AGAIN", "EAI_NONAME"))
    return { cause: `this computer could not look up ${host} (DNS) — no internet, or the DNS server is failing`, fix: "check that other sites open; if they do, set your DNS to 1.1.1.1 or 8.8.8.8, or try another network" };
  if (has("ENETUNREACH", "EHOSTUNREACH", "ENETDOWN"))
    return { cause: "this computer has no route to the internet", fix: "check the Wi-Fi or cable, then try again" };
  if ([...codes].some((c) => CERT_TIME.has(c)))
    return { cause: `the certificate ${host} showed is expired or not yet valid by this computer's clock — usually the clock is wrong`, fix: "set the date, time and time zone to automatic in your system settings and try again; if the clock is right, tell foldrun support (the certificate may really have expired)" };
  if (has("ERR_TLS_CERT_ALTNAME_INVALID") || /does not match certificate|altnames/i.test(text))
    return { cause: `the certificate that answered is not for ${host} — something on the way (a filter, a VPN, or a proxy) answered in its place`, fix: "try without that VPN or proxy, or on another network; never set NODE_TLS_REJECT_UNAUTHORIZED=0 to get past it" };
  if ([...codes].some((c) => CERT_INTERCEPT.has(c)) || /self[- ]signed certificate|unable to (get|verify).*certificate/i.test(text))
    return {
      cause: "something on this computer or network is opening the encrypted connection and showing its own certificate — an antivirus with HTTPS scanning, a VPN, or a company proxy",
      fix: "turn off HTTPS/SSL scanning in your antivirus, or try without that VPN or proxy; never set NODE_TLS_REJECT_UNAUTHORIZED=0 to get past it",
    };
  if (has("EPROTO", "ERR_SSL_WRONG_VERSION_NUMBER") || /wrong version number|packet length too long/i.test(text))
    return { cause: "the encrypted connection was answered by something that does not speak HTTPS — usually a proxy variable pointing at the wrong kind of proxy (SOCKS given as http://)", fix: `check the proxy address your shell sets, or run: ${words.unsetProxy}` };
  if (/\b407\b|proxy authentication required/i.test(text))
    return { cause: "your proxy asks for a user name and password", fix: "put them in the proxy variable (http://user:pass@host:port), or ask whoever runs the proxy" };
  if (has("ETIMEDOUT", "TimeoutError", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT") || /timed? ?out|aborted due to timeout|did not answer .* within/i.test(text))
    return {
      cause: `the connection to ${host} stalled — the network on the way froze it (in Iran the filter does this to many foreign addresses)`,
      fix: "try again; on foldrun's own addresses the CLI moves to a working front by itself; foldrun doctor shows where it stops",
    };
  if (has("ECONNRESET", "UND_ERR_SOCKET", "EPIPE") || /socket hang up|other side closed|terminated/i.test(text))
    return { cause: `the connection to ${host} was cut partway — the network on the way, a VPN reconnecting, or a filter`, fix: "try again; if it keeps happening, foldrun doctor shows where it stops" };
  return null;
}

/**
 * What an HTTP answer from foldrun's gateway means, by status — the cause
 * and the fix a person needs, not the raw body. The platform's own words
 * (error.foldrun.fix) win where it sent them.
 * @param {number} status @param {any} [body] @param {string} [platform]
 * @returns {Fault | null}
 */
export function causeOfStatus(status, body, platform = process.platform) {
  const setup = shellWords(platform).setup;
  // In the envelope (error.foldrun) or flat, as remoteFetch hands a refusal on (foldrun at the top).
  const said = body?.error?.foldrun ?? body?.foldrun;
  const message = typeof body?.error === "string" ? body.error : body?.error?.message;
  if (said?.fix) return { cause: String(message ?? said.code ?? `answered ${status}`), fix: String(said.fix) };
  switch (true) {
    case status === 401:
      return { cause: "the gateway did not accept the key (401) — it was deleted, or belongs to another foldrun address", fix: `run the setup again to make a new key: ${setup}` };
    case status === 402:
      return { cause: "your plan's allowance is used up and the wallet cannot pay (402)", fix: "move up to the next plan, or top up your wallet: dash.foldrun.io → Billing" };
    case status === 403:
      return { cause: "this key may not do that (403) — its limits or role do not allow it", fix: "see the key on dash.foldrun.io's API keys page, or make a new one with the setup" };
    case status === 404:
      return { cause: "that address has no such route (404) — Claude Code is pointed at the wrong foldrun address (a dashboard instead of the API), or the model name is unknown", fix: `run the setup again, which writes the right address: ${setup}` };
    case status === 407:
      return { cause: "your proxy asks for a user name and password (407)", fix: "put them in the proxy variable (http://user:pass@host:port)" };
    case status === 413:
      return { cause: "the request was too big for the way it went (413)", fix: "send less at once (fewer or smaller files in one message)" };
    case status === 429:
      return { cause: "too many requests at once (429) — a rate limit, not your plan", fix: "wait a minute and try again" };
    case status === 529:
      return { cause: "the model provider is overloaded right now (529)", fix: "try again in a minute; nothing is wrong on your side" };
    case status >= 500:
      return { cause: `foldrun's server or the provider behind it failed (${status}) — nothing on your side`, fix: "try again in a minute; if it stays, tell foldrun support the time it happened" };
    default:
      return null;
  }
}

/**
 * How far this computer's clock is from the server's, in seconds, from a
 * Date header; null when the header is missing or unreadable.
 * @param {string | null | undefined} dateHeader @param {number} [now]
 */
export function clockSkewSeconds(dateHeader, now = Date.now()) {
  const t = dateHeader ? Date.parse(dateHeader) : NaN;
  return Number.isNaN(t) ? null : Math.round((now - t) / 1000);
}
