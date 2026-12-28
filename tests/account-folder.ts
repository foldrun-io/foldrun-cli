// What the account folder tests share: the CLI as a child, a temp folder, and a platform that answers from memory.
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { spawnSync, execFile } from "node:child_process";

export const ROOT = path.join(import.meta.dirname, "..");
export const profileHome = fs.mkdtempSync(path.join(os.tmpdir(), "cli-profile-"));
test.after(() => fs.rmSync(profileHome, { recursive: true, force: true }));
export const CLI = path.join(ROOT, "bin/foldrun.mjs");
export const ENV = { ...process.env, FOLDRUN_HOME: profileHome, FOLDRUN_DATA: undefined, FOLDRUN_URL: undefined, FOLDRUN_TOKEN: undefined, NO_COLOR: "1" };

export const foldrun = (...args: string[]) => spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, ...args], { encoding: "utf8", cwd: ROOT, env: ENV });
export const foldrunIn = (cwd: string, ...args: string[]) => spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, ...args], { encoding: "utf8", cwd, env: ENV });

/** The fake platform answers from this process, so the CLI must not block it. */
export const foldrunAsync = (cwd: string, ...args: string[]) =>
  new Promise<{ status: number; stdout: string; stderr: string }>((resolve) => {
    execFile((process.env.KODER_RUNTIME || process.execPath), [CLI, ...args], { encoding: "utf8", cwd, env: ENV }, (err, stdout, stderr) =>
      resolve({ status: err && "code" in err ? Number(err.code) : 0, stdout, stderr }),
    );
  });

export function tmp(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-account-"));
}
export const read = (...p: string[]) => fs.readFileSync(path.join(...p), "utf8");
export const exists = (...p: string[]) => fs.existsSync(path.join(...p));

export interface Fake {
  url: string;
  close: () => void;
  workspaces: Map<string, Map<string, string>>;
  library: Map<string, Map<string, string>>;
  deploys: string[];
  deleted: string[];
  /** removals: deploys remove what the folder lacks; onDeploy: runs as one lands. */
  opts: { removals: boolean; onDeploy: () => void };
  /** The account's AGENTS.md (/v1/organization/agents-md) — served only when `route` is on, as a platform of 11 Nov 2026 does. */
  accountMd: { route: boolean; content: string | null; puts: { content: string; ifMatch: unknown }[] };
}

export function fakePlatform(): Promise<Fake> {
  const workspaces = new Map<string, Map<string, string>>();
  const library = new Map<string, Map<string, string>>();
  const deploys: string[] = [];
  const deleted: string[] = [];
  const opts = { removals: false, onDeploy: () => {} };
  const accountMd: Fake["accountMd"] = { route: false, content: null, puts: [] };
  const shaOf = (t: string) => crypto.createHash("sha256").update(t).digest("hex");
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url!, "http://x");
      const body: Buffer[] = [];
      req.on("data", (d) => body.push(d));
      req.on("end", () => {
        const json = body.length ? JSON.parse(Buffer.concat(body).toString()) : {};
        res.setHeader("content-type", "application/json");
        const send = (o: unknown) => res.end(JSON.stringify(o));

        if (url.pathname === "/v1/organization/agents-md" && accountMd.route) {
          if (req.method === "PUT") {
            accountMd.puts.push({ content: json.content, ifMatch: json.ifMatch });
            const now = accountMd.content === null ? null : shaOf(accountMd.content);
            if (json.ifMatch !== undefined && json.ifMatch !== now) {
              res.statusCode = 409;
              return send({ error: "the file changed since you read it" });
            }
            accountMd.content = json.content;
            return send({ ok: true, sha256: shaOf(json.content), issues: [] });
          }
          return send({ content: accountMd.content ?? "", sha256: accountMd.content === null ? null : shaOf(accountMd.content), exists: accountMd.content !== null });
        }
        let m = /^\/v1\/projects\/([^/]+)\/source$/.exec(url.pathname);
        if (m) {
          const files = workspaces.get(m[1]) ?? new Map();
          const rel = url.searchParams.get("path");
          return send(rel ? { path: rel, content: files.get(rel) ?? "" } : { files: [...files.keys()] });
        }
        m = /^\/v1\/projects\/([^/]+)\/deploy$/.exec(url.pathname);
        if (m) {
          const files = new Map<string, string>(json.files.map((f: { path: string; content: string }) => [f.path, f.content]));
          // A dry run plans and changes nothing, as the platform's does —
          // and `deploy` asks for one first, to say what it would delete.
          const there = workspaces.get(m[1]) ?? new Map<string, string>();
          const removed = opts.removals ? [...there.keys()].filter((f) => !files.has(f)) : [];
          if (!json.dryRun) {
            opts.onDeploy();
            deploys.push(m[1]);
            // Memory and state there win over what is shipped, as core's keptOnDeploy has it.
            const kept = [...there].filter(([f]) => /^(?:agents\/[^/]+\/)?(?:state|memory)\//.test(f));
            workspaces.set(m[1], new Map([...files, ...kept]));
          }
          return send({ added: [...files.keys()].filter((f) => !there.has(f)), updated: [...files.keys()].filter((f) => there.has(f) && there.get(f) !== files.get(f)), removed, issues: [], blockedBy: [], preserved: 0, commit: null });
        }
        m = /^\/v1\/projects\/([^/]+)$/.exec(url.pathname);
        if (m && req.method === "DELETE") {
          deleted.push(m[1]);
          workspaces.delete(m[1]);
          return send({ ok: true });
        }
        if (url.pathname === "/v1/projects") {
          return send({ workspaces: [...workspaces.keys()].map((name) => ({ name })) });
        }
        m = /^\/v1\/organization\/(skills|tools|hooks|memory|knowledge)$/.exec(url.pathname);
        if (m) {
          const shelf = m[1];
          const kind = library.get(shelf) ?? new Map<string, string>();
          if (req.method === "PUT") {
            kind.set(json.path, json.content);
            library.set(shelf, kind);
            return send({ ok: true });
          }
          const rel = url.searchParams.get("path");
          if (rel) return send({ path: rel, content: kind.get(rel) ?? "" });
          return send({ kind: shelf, entries: [...kind.keys()].map((p) => ({ name: p.replace(/\.md$/, ""), path: p })) });
        }
        res.statusCode = 404;
        send({ error: "nope" });
      });
    });
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      resolve({ url: `http://127.0.0.1:${port}`, close: () => server.close(), workspaces, library, deploys, deleted, accountMd, opts });
    });
  });
}

export function account(): string {
  const root = path.join(tmp(), "acme");
  foldrun("init", root);
  foldrunIn(root, "new", "ads-desk");
  fs.mkdirSync(path.join(root, "library/skills/house-style"), { recursive: true });
  fs.writeFileSync(path.join(root, "library/skills/house-style/SKILL.md"), "---\nname: house-style\ndescription: how we write\n---\nPlain.\n");
  return root;
}


/** `deploy` of the one project, with no terminal. */
export const deployWith = (url: string, cwd: string, extra: NodeJS.ProcessEnv = {}, ...args: string[]) =>
  new Promise<{ status: number; out: string }>((resolve) => {
    execFile(process.env.KODER_RUNTIME || process.execPath, [CLI, "deploy", ...args, "--url", url, "--token", "k"], { encoding: "utf8", cwd, env: { ...ENV, CI: undefined, ...extra } }, (err, stdout, stderr) =>
      resolve({ status: err && "code" in err ? Number(err.code) : 0, out: stdout + stderr }),
    );
  });
