// A platform that is not there: the routes these commands call, the calls it
// saw, and the real binary spawned against it.
//
// Every remote command's test needs the same three things, and three copies
// of them is how the next route shape change gets fixed in two places and
// missed in the third. One definition, read by all of them.

import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";

const ROOT = path.join(import.meta.dirname, "..");
const CLI = path.join(ROOT, "bin/foldrun.mjs");

export type Seen = { method: string; url: string; query: URLSearchParams; body: string; headers: http.IncomingHttpHeaders };

/** An answer with a status other than 200. `__status` and not `status`,
 *  because a run record HAS a status and reading it as the HTTP one turned
 *  every fixture into a 500. */
export const failing = (status: number, body: unknown) => ({ __status: status, body });

/** An answer that is a file, not JSON — a download, a CSV, an export. */
export const raw = (body: string | Buffer, type: string, headers: Record<string, string> = {}, status = 200) => ({ __raw: body, type, headers, status });

export interface Fake {
  url: string;
  seen: Seen[];
  close: () => void;
}

/**
 * Routes are keyed by path, or by `"<METHOD> <path>"` when one path answers
 * two verbs. Anything unrouted is a 404 with the platform's own wording, so
 * a command that probes for a run gets the answer it would really get.
 * `"<METHOD> *"` answers that verb on any path no other route takes (an id
 * made at random by the command); it is given the path.
 */
export function serve(
  routes: Record<string, (body: string, query: URLSearchParams, url: string) => unknown>,
  opts: { headers?: Record<string, string> } = {},
): Promise<Fake> {
  const seen: Seen[] = [];
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (d) => (body += d));
      req.on("end", () => {
        const [url, search] = (req.url ?? "").split("?");
        const query = new URLSearchParams(search ?? "");
        seen.push({ method: req.method ?? "", url, query, body, headers: req.headers });
        // Headers every answer carries — the platform's X-Foldrun-Version, say.
        for (const [k, v] of Object.entries(opts.headers ?? {})) res.setHeader(k, v);
        const route = routes[`${req.method} ${url}`] ?? routes[url] ?? routes[`${req.method} *`];
        if (!route) {
          res.writeHead(404, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "run not found" }));
          return;
        }
        // A route may answer later (a promise): a slow platform, for tests of what happens meanwhile.
        void Promise.resolve(route(body, query, url)).then((answer: any) => {
        // A registered session's lookup (one with an owner) says so and names its registration, as the platform's always
        // does (FOL-461): one made from its id when the test gave none, so tests that do not care need not say it.
        const sessionAt = /^\/v1\/workspaces\/[^/]+\/sessions\/([^/]+)$/.exec(url);
        // The platform's PUT answers flat, {context, reg, owner, place, enforces, created} (FOL-461): a fixture in the
        // older nested shape gave the client no registration, and tests passed on what production never sends (Codex).
        if (sessionAt && req.method === "PUT" && answer && typeof answer === "object" && !("__raw" in answer) && !("__status" in answer) && "session" in answer) {
          res.writeHead(500, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "fake platform: a session PUT answers flat {context, reg, owner, …}, not {session: …}" }));
          throw new Error(`fake platform: PUT ${url} answered the old {session: …} shape — answer {context, reg, owner, place, enforces, created}`);
        }
        if (sessionAt && (req.method === "GET" || req.method === "PUT") && answer && typeof answer === "object" && !Array.isArray(answer) && !("__raw" in answer) && !("__status" in answer) && answer.registered !== false && typeof answer.owner === "string" && !("reg" in answer)) {
          answer = { ...answer, registered: true, reg: `reg-fake-${decodeURIComponent(sessionAt[1]!).replace(/[^A-Za-z0-9_-]/g, "_")}` };
        }
        if (answer && typeof answer === "object" && "__raw" in answer) {
          res.writeHead(answer.status ?? 200, { "content-type": answer.type, ...(answer.headers ?? {}) });
          res.end(answer.__raw);
          return;
        }
        const bad = answer && typeof answer === "object" && "__status" in answer;
        res.writeHead(bad ? answer.__status : 200, { "content-type": "application/json" });
        res.end(JSON.stringify(bad ? answer.body : answer));
        });
      });
    });
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      resolve({
        url: `http://127.0.0.1:${port}`,
        seen,
        close: () => {
          server.closeAllConnections();
          server.close();
        },
      });
    });
  });
}

/** The real binary, awaited — never spawnSync, since the fake platform
 *  answers from this very process and a blocked loop never replies. */
export function cli(args: string[], opts: { cwd?: string; env?: Record<string, string>; input?: string } = {}): Promise<{ out: string; code: number }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      cwd: opts.cwd ?? ROOT,
      env: { ...process.env, FOLDRUN_HOME: "/nonexistent/foldrun-home", FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", ...(opts.env ?? {}) },
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.stdin.end(opts.input ?? "");
    child.on("close", (code) => resolve({ out, code: code ?? 1 }));
  });
}

/** The same, against a fake platform, with a key it will not check. */
export const at = (url: string, ...args: string[]) => cli([...args, "--url", url, "--token", "k"]);

export const WORKSPACES = { workspaces: [{ name: "blog-desk" }, { name: "rank-desk" }] };

/** What `GET /v1/me` answers for a `foldrun login` sign-in with model access:
 *  the only credential koder calls models with (owner, 29 Nov 2026). `actor`
 *  overrides a field, e.g. `{ modelAccess: null }` or `{ origin: "api" }`. */
export const signIn = (modelsUrl: string, actor: Record<string, unknown> = {}) => ({
  account: "acme",
  actor: { kind: "key", id: "key-1", origin: "cli-login", modelAccess: { capUsd: null, dailyUsd: null, walletUsd: null }, ...actor },
  modelsUrl,
});
