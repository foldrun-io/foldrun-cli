// `foldrun login` (`koder login` on CloudAgent) the way Claude Code signs in to Claude (owner, 16 Dec 2026:
// "do it exactly anthropic format"): OAuth 2.1's authorization code with PKCE (RFC 7636), a public client,
// the browser coming back to a loopback address on this computer (RFC 8252 §7.3). Nothing is typed: the
// person approves in the browser and the terminal finishes by itself. With no browser here (a server over
// SSH, `--no-browser`), the dashboard shows the code to paste back, `code#state`, as Claude Code's own
// console callback does. What comes back is an ordinary API key (the platform's /v1/signin/token), on the
// API keys page as `cli · <machine>`.

import crypto from "node:crypto";
import http from "node:http";

/** The CLI's client id at the platform (foldrun-web server/oauth-sign-in.ts CLI_CLIENT_ID): one public
 *  client, no secret, the same for both brands. */
export const CLIENT_ID = "3e54a510-abc0-46c1-9623-f71307455bd5";
export const SCOPE = "user:inference user:profile";

/** A fresh verifier (43 characters of base64url, RFC 7636 §4.1), its S256 challenge and a state. */
export function pkcePair() {
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  const state = crypto.randomBytes(32).toString("base64url");
  return { verifier, challenge, state };
}

/**
 * Start a browser and say whether it started (Codex): the program ran and did not exit with an error within a
 * moment. `open`, `xdg-open` and `start` hand the page over and exit 0; a missing opener, or one with no
 * browser to hand to, errors or exits non-zero, and the sign-in then offers the code to paste.
 */
export function launchBrowser(/** @type {string} */ target, /** @type {any} */ spawn, wait = 1500) {
  return new Promise((resolve) => {
    let child;
    try {
      // Windows: not `cmd /c start`, which reads each `&` in the address as a new command and opens it cut short
      // (Codex); the URL handler takes the whole address as one argument.
      const opener = process.platform === "darwin" ? "open" : process.platform === "win32" ? "rundll32" : "xdg-open";
      const args = process.platform === "win32" ? ["url.dll,FileProtocolHandler", target] : [target];
      child = spawn(opener, args, { detached: true, stdio: "ignore" });
    } catch {
      return resolve(false);
    }
    const timer = setTimeout(() => (child.unref?.(), resolve(true)), Math.ceil(wait));
    child.on("error", () => (clearTimeout(timer), resolve(false)));
    child.on("exit", (/** @type {number | null} */ code) => (clearTimeout(timer), resolve(code === 0)));
  });
}

/** The address the browser opens: the platform's /v1/signin/authorize with Claude Code's parameters. */
export function authorizeUrl(/** @type {string} */ platform, /** @type {{ redirectUri: string, challenge: string, state: string, hostname?: string }} */ o) {
  const u = new URL("/v1/signin/authorize", platform);
  u.searchParams.set("code", "true");
  u.searchParams.set("client_id", CLIENT_ID);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("redirect_uri", o.redirectUri);
  u.searchParams.set("scope", SCOPE);
  u.searchParams.set("code_challenge", o.challenge);
  u.searchParams.set("code_challenge_method", "S256");
  u.searchParams.set("state", o.state);
  if (o.hostname) u.searchParams.set("hostname", o.hostname.replace(/[^\w.-]/g, "").slice(0, 64));
  return u.toString();
}

/** What a person pasted: `code#state` as the page shows it (or the code alone). Null when it is not one, or
 *  its state is not this sign-in's. */
export function parsePasted(/** @type {string} */ text, /** @type {string} */ state) {
  const t = String(text ?? "").trim();
  if (!t) return null;
  const [code, said] = t.split("#");
  if (!code || !/^[A-Za-z0-9_-]{16,128}$/.test(code)) return null;
  if (said !== undefined && said !== state) return null;
  return code;
}

/**
 * A one-request server on this computer's loopback address, on a port the system picks, waiting for the
 * browser to come back with the code. `url` is the redirect to name; `code` settles with the code (or
 * rejects with what the platform said), at most once; `close` ends it.
 * @param {string} state
 * @param {{ done?: string, failed?: string }} [pages] the sentences the browser is shown after
 */
export function loopback(state, pages = {}) {
  return new Promise((resolve, reject) => {
    /** @type {(v: string) => void} */ let ok = () => {};
    /** @type {(e: Error) => void} */ let fail = () => {};
    const code = new Promise((res, rej) => ((ok = res), (fail = rej)));
    code.catch(() => {});
    let settled = false;
    const page = (/** @type {string} */ text) => `<!doctype html><meta charset="utf-8"><title>${text}</title><p style="font:16px system-ui;margin:3em auto;max-width:32em">${text}</p>`;
    const server = http.createServer((req, res) => {
      /** @type {URL} */
      let u;
      try {
        u = new URL(req.url ?? "/", "http://localhost");
      } catch {
        // A request this sign-in cannot read (Codex): answered, and the sign-in keeps waiting.
        res.writeHead(400).end();
        return;
      }
      if (u.pathname !== "/callback" || req.method !== "GET") {
        res.writeHead(404).end();
        return;
      }
      // Only this sign-in's answer, and only once: another page on this computer cannot end it with a
      // state it does not know.
      if (settled || u.searchParams.get("state") !== state) {
        res.writeHead(400, { "content-type": "text/html; charset=utf-8" }).end(page(pages.failed ?? "This sign-in is not waiting for this answer."));
        return;
      }
      settled = true;
      const got = u.searchParams.get("code");
      const error = u.searchParams.get("error");
      res.writeHead(got ? 200 : 400, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(page(got ? (pages.done ?? "Received. Return to the terminal: it finishes the sign-in and says whether it worked.") : (pages.failed ?? "The sign-in was not approved. You can close this tab.")));
      if (got) ok(got);
      else fail(new Error(error === "access_denied" ? "the sign-in was denied in the browser" : `the sign-in failed: ${u.searchParams.get("error_description") ?? error ?? "no code came back"}`));
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      // The address it listens on, as a literal (Codex): `localhost` may resolve to ::1 only, where nothing listens.
      resolve({ url: `http://127.0.0.1:${port}/callback`, code, close: () => server.close() });
    });
  });
}

/** The token request (Claude Code's: JSON), and its answer as `foldrun login` stores one. */
export async function exchange(/** @type {(path: string, init: RequestInit) => Promise<Response>} */ post, /** @type {{ code: string, verifier: string, redirectUri: string, state: string }} */ o) {
  const send = () => post("/v1/signin/token", {
    method: "POST",
    headers: { "content-type": "application/json", "x-foldrun-receipt": "1" },
    body: JSON.stringify({ grant_type: "authorization_code", code: o.code, redirect_uri: o.redirectUri, client_id: CLIENT_ID, code_verifier: o.verifier, state: o.state }),
  });
  const collect = async () => {
    const res = await send();
    return { res, body: /** @type {any} */ (await res.json()) };
  };
  const { res, body } = await collect().catch(() => collect());
  // A key or nothing (Codex): an empty one stored would replace a working sign-in with one that opens nothing.
  if (!res.ok || typeof body.access_token !== "string" || !body.access_token.trim()) throw new Error(body.error_description ?? body.error ?? `HTTP ${res.status}`);
  const a = body.organization ?? body.account ?? {};
  // The team it signed in to, or no sign-in (Codex): without it the saved profile could not be matched.
  const organization = a.organization ?? a.team;
  if (typeof organization !== "string" || !organization) throw new Error("the platform's answer did not name the organization");
  return { ...(res.headers?.get("x-foldrun-receipt") === "1" ? { receipt: o.code } : {}), token: body.access_token, email: a.email_address ?? body.email ?? null, organization, role: a.role };
}

/** Whether the platform has this sign-in (/v1/signin/token answers an OAuth error to an empty request);
 *  an older platform answers 404, and `foldrun login` uses its code page instead. */
export async function offered(/** @type {(path: string, init: RequestInit) => Promise<Response>} */ post) {
  try {
    const res = await post("/v1/signin/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "" });
    // Only the token endpoint's own OAuth answer to an empty request (Codex): a proxy's 401, 403 or 502, or a
    // platform refusal in another shape, is not this sign-in.
    if (res.status !== 400) return false;
    const body = /** @type {any} */ (await res.json().catch(() => ({})));
    return body.error === "invalid_request" || body.error === "unsupported_grant_type";
  } catch {
    return false;
  }
}
