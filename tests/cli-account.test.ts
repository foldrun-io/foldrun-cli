// An account folder: the shape `foldrun init` makes now, and the commands
// that work on the whole of it.
//
// Half of these tests are about the OLD shape. A flat workspace — agents/ and
// flows/ at the root — is what every existing user has on disk, and a folder
// shape is a file format: it does not get to break because a better one
// arrived. So each new behaviour is pinned twice, once each way.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { spawnSync, execFile } from "node:child_process";
import { agentRulesBlock } from "../src/guide.mjs";

const ROOT = path.join(import.meta.dirname, "..");
const profileHome = fs.mkdtempSync(path.join(os.tmpdir(), "cli-profile-"));
test.after(() => fs.rmSync(profileHome, { recursive: true, force: true }));
const CLI = path.join(ROOT, "bin/foldrun.mjs");
const ENV = { ...process.env, FOLDRUN_HOME: profileHome, FOLDRUN_DATA: undefined, FOLDRUN_URL: undefined, FOLDRUN_TOKEN: undefined, NO_COLOR: "1" };

const foldrun = (...args: string[]) => spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, ...args], { encoding: "utf8", cwd: ROOT, env: ENV });
const foldrunIn = (cwd: string, ...args: string[]) => spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, ...args], { encoding: "utf8", cwd, env: ENV });

/** The fake platform answers from this process, so the CLI must not block it. */
const foldrunAsync = (cwd: string, ...args: string[]) =>
  new Promise<{ status: number; stdout: string; stderr: string }>((resolve) => {
    execFile((process.env.KODER_RUNTIME || process.execPath), [CLI, ...args], { encoding: "utf8", cwd, env: ENV }, (err, stdout, stderr) =>
      resolve({ status: err && "code" in err ? Number(err.code) : 0, stdout, stderr }),
    );
  });

function tmp(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-account-"));
}
const read = (...p: string[]) => fs.readFileSync(path.join(...p), "utf8");
const exists = (...p: string[]) => fs.existsSync(path.join(...p));

// ------------------------------------------------------------------ init

test("init makes the platform's own shape: AGENTS.md, library/, projects/<name>", () => {
  const root = path.join(tmp(), "acme");
  const r = foldrun("init", root);
  assert.equal(r.status, 0, r.stdout + r.stderr);

  assert.ok(exists(root, "AGENTS.md"), "account AGENTS.md");
  assert.ok(exists(root, ".gitignore"), "account .gitignore");
  assert.match(read(root, ".gitignore"), /^\.foldrun\/$/m, "the vault key is ignored at the account root");
  for (const kind of ["tools", "knowledge", "memory", "skills"]) {
    assert.ok(exists(root, "library", kind), `library/${kind}`);
  }
  assert.ok(exists(root, "projects", "main", "agents", "writer", "agent.md"));
  assert.ok(exists(root, "projects", "main", "flows", "publish.md"));
  assert.ok(exists(root, "projects", "main", "AGENTS.md"));
  // The account's AGENTS.md is NOT the workspace's — two scopes, two files.
  assert.notEqual(read(root, "AGENTS.md"), read(root, "projects", "main", "AGENTS.md"));
  // …and nothing was written outside the folder that was asked for.
  assert.deepEqual(fs.readdirSync(path.dirname(root)), ["acme"]);
});

test("--project names the first workspace, and --from fills it", () => {
  const root = path.join(tmp(), "acme");
  assert.equal(foldrun("init", root, "--project", "blog-desk").status, 0);
  assert.ok(exists(root, "projects", "blog-desk", "flows", "publish.md"));

  const other = path.join(tmp(), "b");
  const r = foldrun("init", other, "--project", "hello", "--from", "templates/hello");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(exists(other, "projects", "hello", "AGENTS.md"));
  assert.ok(exists(other, "library"), "a template still lands inside an account");
});

test("a workspace name that is not kebab-case is refused, with the rule", () => {
  const r = foldrun("init", path.join(tmp(), "x"), "--project", "Blog Desk");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /kebab-case/);
});

test("--flat still makes the old single-folder workspace", () => {
  const dir = path.join(tmp(), "my-desk");
  assert.equal(foldrun("init", dir, "--flat").status, 0);
  assert.ok(exists(dir, "agents", "writer", "agent.md"));
  assert.ok(!exists(dir, "workspaces") && !exists(dir, "projects"), "no wrapper");
  assert.ok(exists(path.dirname(dir), "AGENTS.md"), "the account AGENTS.md is still written one up");
});

test("init refuses to overwrite, and writes nothing when it does", () => {
  const root = path.join(tmp(), "acme");
  assert.equal(foldrun("init", root).status, 0);
  const before = read(root, "AGENTS.md");
  const r = foldrun("init", root);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /refusing to overwrite/);
  assert.equal(read(root, "AGENTS.md"), before);
});

// ------------------------------------------------------------------- new

test("new adds a second workspace beside the first", () => {
  const root = path.join(tmp(), "acme");
  foldrun("init", root);
  const r = foldrunIn(root, "new", "ads-desk");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  // Blank: the folders, no example agents or flow (`--starter` brings them).
  assert.ok(exists(root, "projects", "ads-desk", "AGENTS.md"));
  assert.ok(exists(root, "projects", "ads-desk", "flows"));
  assert.ok(!exists(root, "projects", "ads-desk", "flows", "publish.md"));
  assert.equal(foldrunIn(root, "new", "ads-desk").status, 1, "twice is a refusal");
});

test("new in a flat workspace says what a flat workspace is, and makes nothing", () => {
  const dir = path.join(tmp(), "my-desk");
  foldrun("init", dir, "--flat");
  const r = foldrunIn(dir, "new", "second");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /single project/);
  assert.ok(!exists(dir, "workspaces") && !exists(dir, "projects"));
});

// ----------------------------------------------------------------- check

test("check at an account root validates every workspace and the library", () => {
  const root = path.join(tmp(), "acme");
  foldrun("init", root);
  foldrunIn(root, "new", "ads-desk");
  fs.mkdirSync(path.join(root, "library/skills/house-style"), { recursive: true });
  fs.writeFileSync(path.join(root, "library/skills/house-style/SKILL.md"), "---\nname: house-style\ndescription: how we write\n---\nPlain.\n");

  const r = foldrun("check", root, "--local");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /\bmain\b/);
  assert.match(r.stdout, /\bads-desk\b/);
  assert.match(r.stdout, /library\s+1 skills/);
});

test("check reports a broken library skill as the account's problem", () => {
  const root = path.join(tmp(), "acme");
  foldrun("init", root);
  fs.mkdirSync(path.join(root, "library/skills/broken"), { recursive: true });
  fs.writeFileSync(path.join(root, "library/skills/broken/SKILL.md"), "---\nname: broken\n---\nNo description.\n");
  const r = foldrun("check", root, "--local");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /library\/skills\/broken\/SKILL\.md/);
});

test("check on a flat workspace is unchanged", () => {
  const dir = path.join(tmp(), "my-desk");
  foldrun("init", dir, "--flat");
  const r = foldrun("check", dir, "--local");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /agents ·/);
});

// ---------------------------------------------- the library resolves shared

test("an agent in an account workspace resolves the shared library beside projects/", () => {
  const root = path.join(tmp(), "acme");
  foldrun("init", root);
  fs.mkdirSync(path.join(root, "library/tools"), { recursive: true });
  fs.writeFileSync(path.join(root, "library/tools/crm.md"), "---\nname: crm\ndescription: the CRM\ntransport: script\n---\n\n```sh\necho hi\n```\n");
  const agent = path.join(root, "projects/main/agents/writer/agent.md");
  fs.writeFileSync(agent, "---\nname: writer\ndescription: writes\ntools: [crm]\n---\n\nWrite.\n");

  // Before the account root was resolved properly this said `crm` was missing:
  // the account scope was `projects/`, which holds no library at all.
  const r = foldrun("check", root, "--local");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.doesNotMatch(r.stdout, /tools: \[crm\]/);
});

// ------------------------------------------------------- a fake platform

interface Fake {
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

function fakePlatform(): Promise<Fake> {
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

function account(): string {
  const root = path.join(tmp(), "acme");
  foldrun("init", root);
  foldrunIn(root, "new", "ads-desk");
  fs.mkdirSync(path.join(root, "library/skills/house-style"), { recursive: true });
  fs.writeFileSync(path.join(root, "library/skills/house-style/SKILL.md"), "---\nname: house-style\ndescription: how we write\n---\nPlain.\n");
  return root;
}

// ---------------------------------------------------------------- deploy

test("deploy at an account root pushes every workspace and the library", async () => {
  const root = account();
  const p = await fakePlatform();
  try {
    const r = await foldrunAsync(root, "deploy", "--url", p.url, "--token", "k");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.deepEqual(p.deploys.sort(), ["ads-desk", "main"]);
    assert.equal(p.library.get("skills")?.get("house-style/SKILL.md")?.includes("Plain."), true);
    // No endpoint exists for the account's own AGENTS.md — said, not dropped.
    assert.match(r.stdout, /AGENTS\.md.*not sent/s);
  } finally {
    p.close();
  }
});

test("deploy <workspace> pushes just that one", async () => {
  const root = account();
  const p = await fakePlatform();
  try {
    const r = await foldrunAsync(root, "deploy", "ads-desk", "--url", p.url, "--token", "k");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.deepEqual(p.deploys, ["ads-desk"]);
  } finally {
    p.close();
  }
});

test("a deploy never removes a workspace the platform has and this folder does not", async () => {
  const root = account();
  const p = await fakePlatform();
  p.workspaces.set("someone-elses", new Map([["AGENTS.md", "# theirs\n"]]));
  try {
    await foldrunAsync(root, "deploy", "--url", p.url, "--token", "k");
    assert.ok(p.workspaces.has("someone-elses"), "left alone");
    assert.deepEqual(p.deleted, []);
  } finally {
    p.close();
  }
});

/** `deploy` of the one project, with no terminal. */
const deployWith = (url: string, cwd: string, extra: NodeJS.ProcessEnv = {}, ...args: string[]) =>
  new Promise<{ status: number; out: string }>((resolve) => {
    execFile(process.env.KODER_RUNTIME || process.execPath, [CLI, "deploy", ...args, "--url", url, "--token", "k"], { encoding: "utf8", cwd, env: { ...ENV, CI: undefined, ...extra } }, (err, stdout, stderr) =>
      resolve({ status: err && "code" in err ? Number(err.code) : 0, out: stdout + stderr }),
    );
  });

// The prompt for a person's own coding agent runs `init` and `deploy` with no
// terminal: the same name as a project that is there must not replace it.
test("a new folder's first deploy never replaces a project that is already there", async () => {
  const p = await fakePlatform();
  try {
    const theirs = new Map([["AGENTS.md", "theirs"], ["agents/writer/agent.md", "their writer"], ["flows/publish.md", "their flow"]]);
    p.workspaces.set("main", new Map(theirs));
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    const r = await foldrunAsync(root, "deploy", "main", "--url", p.url, "--token", "k");
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /main already exists/);
    assert.match(r.stdout, /3 files there would be REPLACED/);
    assert.match(r.stderr, /--to <new-name>/);
    assert.match(r.stderr, /pull main/);
    assert.deepEqual(p.deploys, []);
    assert.deepEqual(p.workspaces.get("main"), theirs, "their files are as they were");

    // Another name is a new project, and from then on the folder is its own.
    assert.equal((await foldrunAsync(root, "deploy", "main", "--to", "mine", "--url", p.url, "--token", "k")).status, 0);
    fs.appendFileSync(path.join(root, "projects/main/flows/publish.md"), "\nEdited.\n");
    const again = await foldrunAsync(root, "deploy", "main", "--to", "mine", "--url", p.url, "--token", "k");
    assert.equal(again.status, 0, again.stderr);
    assert.match(p.workspaces.get("mine")!.get("flows/publish.md")!, /Edited\./);

    // CI set by the shell an agent works in is nobody's consent; --yes is a person's word for it.
    assert.equal((await deployWith(p.url, root, { CI: "1" })).status, 1);
    assert.equal((await deployWith(p.url, root, {}, "--commit", "abc123")).status, 1);
    assert.equal((await foldrunAsync(root, "deploy", "main", "--yes", "--url", p.url, "--token", "k")).status, 0);
    assert.deepEqual(p.deploys, ["mine", "mine", "main"]);
  } finally {
    p.close();
  }
});

test("an organization-wide deploy looks at every project first: one refused, none deployed", async () => {
  const p = await fakePlatform();
  try {
    const theirs = new Map([["AGENTS.md", "theirs"], ["flows/publish.md", "their flow"]]);
    p.workspaces.set("main", new Map(theirs));
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    foldrunIn(root, "new", "alpha");
    const r = await foldrunAsync(root, "deploy", "--url", p.url, "--token", "k");
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, /nothing was deployed: main already exists/);
    assert.deepEqual(p.deploys, [], "alpha comes first and was not deployed either");
    assert.equal(p.library.size, 0);
    assert.equal((await foldrunAsync(root, "deploy", "--yes", "--url", p.url, "--token", "k")).status, 0);
    assert.deepEqual(p.deploys, ["alpha", "main"]);
  } finally {
    p.close();
  }
});

test("a project that holds only its AGENTS.md: a written one is asked about, the untouched template is not", async () => {
  const { starterFiles, blankWorkspaceFiles } = await import("@foldrun/core/starter");
  const p = await fakePlatform();
  const made = () => {
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    fs.appendFileSync(path.join(root, "projects/main/AGENTS.md"), "\nMine.\n");
    return root;
  };
  try {
    for (const make of [starterFiles, blankWorkspaceFiles]) {
      p.workspaces.set("main", new Map([["AGENTS.md", make("main").find((f: { path: string }) => f.path === "AGENTS.md")!.content]]));
      const r = await deployWith(p.url, made());
      assert.equal(r.status, 0, r.out);
    }
    p.workspaces.set("main", new Map([["AGENTS.md", "---\nname: main\n---\n\n# main\n\nOur prices, written by hand.\n"]]));
    const r = await deployWith(p.url, made());
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /1 file there would be REPLACED/);
    assert.match(p.workspaces.get("main")!.get("AGENTS.md")!, /by hand/);
  } finally {
    p.close();
  }
});

test("a flat folder made again under the same name is a new folder; an older link file changes nothing", async () => {
  const p = await fakePlatform();
  try {
    const dir = path.join(tmp(), "my-desk");
    foldrun("init", dir, "--flat");
    assert.equal((await deployWith(p.url, dir, {})).status, 0);
    fs.appendFileSync(path.join(dir, "flows/publish.md"), "\nEdited.\n");
    assert.equal((await deployWith(p.url, dir, {})).status, 0, "its own project");

    fs.rmSync(dir, { recursive: true });
    foldrun("init", dir, "--flat");
    const again = await deployWith(p.url, dir, {});
    assert.equal(again.status, 1, again.out);
    assert.match(p.workspaces.get("my-desk")!.get("flows/publish.md")!, /Edited\./);

    // From before the mark: only the parent's link file, or nothing at all.
    fs.rmSync(path.join(dir, ".foldrun"), { recursive: true });
    assert.equal((await deployWith(p.url, dir, {})).status, 0);
  } finally {
    p.close();
  }
});

test("every folder init did not just make deploys as before: a clone, a copy, a pulled one, with a sign-in or a token, CI or not", async () => {
  const p = await fakePlatform();
  const theirs = () => p.workspaces.set("main", new Map([["AGENTS.md", "theirs"], ["agents/writer/agent.md", "their writer"], ["flows/publish.md", "1. [[writer]] — Write.\n"]]));
  const home = tmp();
  fs.writeFileSync(path.join(home, "credentials.json"), JSON.stringify({ version: 1, current: "p", profiles: { p: { url: p.url, app: p.url, token: "t", account: "acme" } } }));
  const signedIn = { FOLDRUN_HOME: home, FOLDRUN_NO_AUTO_UPDATE: "1" };
  try {
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    const git = (cwd: string, ...args: string[]) => {
      const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd, encoding: "utf8" });
      assert.equal(r.status, 0, `${args.join(" ")}: ${r.stderr}`);
    };
    git(root, "init", "-q");
    git(root, "add", "-A");
    git(root, "commit", "-q", "--no-verify", "-m", "x");
    const clone = () => {
      const to = path.join(tmp(), "clone");
      git(root, "clone", "-q", root, to);
      assert.ok(!exists(to, "projects/main/.foldrun"), "the mark is never committed");
      return to;
    };
    theirs();
    const saved = await new Promise<{ status: number; out: string }>((resolve) => {
      execFile(process.env.KODER_RUNTIME || process.execPath, [CLI, "deploy", "main"], { encoding: "utf8", cwd: clone(), env: { ...ENV, CI: undefined, ...signedIn } }, (err, stdout, stderr) => resolve({ status: err && "code" in err ? Number(err.code) : 0, out: stdout + stderr }));
    });
    assert.equal(saved.status, 0, `a clone with a saved sign-in: ${saved.out}`);
    theirs();
    assert.equal((await deployWith(p.url, clone(), { CI: "true" })).status, 0, "a CI checkout");
    theirs();
    const copy = path.join(tmp(), "copy");
    fs.cpSync(root, copy, { recursive: true, filter: (f) => ![".git", ".foldrun"].includes(path.basename(f)) });
    assert.equal((await deployWith(p.url, copy)).status, 0, "a copied folder with a token");

    // A folder deployed once keeps its links when all of it is copied.
    assert.equal((await deployWith(p.url, root, {}, "--yes")).status, 0);
    fs.appendFileSync(path.join(root, "projects/main/flows/publish.md"), "\nEdited.\n");
    const whole = path.join(tmp(), "whole");
    fs.cpSync(root, whole, { recursive: true });
    assert.equal((await deployWith(p.url, whole)).status, 0);

    theirs();
    const pulled = tmp();
    assert.equal((await foldrunAsync(pulled, "pull", "main", "--url", p.url, "--token", "k")).status, 0);
    fs.appendFileSync(path.join(pulled, "projects/main/flows/publish.md"), "\nEdited.\n");
    assert.equal((await deployWith(p.url, pulled)).status, 0);
  } finally {
    p.close();
  }
});

// The assistant and the editor in the browser save straight to the project: a
// deploy from the laptop must not put the old copy back over that.
test("a deploy never silently replaces what was changed in the browser: it stops, pull brings it and keeps local edits, and then it goes", async () => {
  const p = await fakePlatform();
  try {
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    const run = (...args: string[]) => foldrunAsync(root, ...args, "--url", p.url, "--token", "k");
    assert.equal((await run("deploy", "main")).status, 0);
    const [flow, agent] = ["flows/publish.md", "agents/writer/agent.md"];
    const live = () => p.workspaces.get("main")!;
    const browser = (file: string, text: string) => live().set(file, live().get(file)! + text);
    const local = (file: string, text: string) => fs.appendFileSync(path.join(root, "projects/main", file), text);

    // Another file edited here, and an organization with its own AGENTS.md: init's untouched one is no clash.
    p.accountMd.route = true;
    p.accountMd.content = "# Their context\n";
    browser(flow, "\nFrom the browser.\n");
    local(agent, "\nFrom the laptop.\n");
    const before = new Map(live());
    const stopped = await run("deploy", "main");
    assert.equal(stopped.status, 1, stopped.stdout);
    assert.match(stopped.stdout, /main was changed on the platform/);
    assert.match(stopped.stdout, /1 file there would be REPLACED:\s+~ flows\/publish\.md/);
    assert.doesNotMatch(stopped.stdout, /writer/, "the file changed only here is not a question");
    assert.match(stopped.stderr, /nothing was deployed: .*Run `foldrun pull main` here.*--yes replaces/);
    assert.deepEqual(live(), before);
    assert.equal(p.deploys.length, 1);
    assert.equal((await deployWith(p.url, root, { CI: "1" }, "main")).status, 1, "CI set by an agent's shell is nobody's yes");

    const pulled = await run("pull", "main");
    assert.equal(pulled.status, 0, pulled.stdout + pulled.stderr);
    assert.match(pulled.stdout, /kept 1 file you changed here: projects\/main\/agents\/writer\/agent\.md/);
    assert.equal((await run("deploy", "main")).status, 0);
    assert.match(live().get(flow)!, /From the browser/);
    assert.match(live().get(agent)!, /From the laptop/);

    // Both sides changed one file: pull writes nothing and says so, --force names what it replaced.
    browser(flow, "\nBrowser again.\n");
    local(flow, "\nLaptop too.\n");
    assert.match((await run("deploy", "main")).stdout, /publish\.md.*changed here too/);
    const clash = await run("pull", "main");
    assert.equal(clash.status, 1);
    assert.match(clash.stdout, /nothing was written/);
    assert.match(read(root, "projects/main", flow), /Laptop too/);
    assert.equal((await run("deploy", "main")).status, 1, "a refused pull is not a pull");
    assert.match((await run("pull", "main", "--force")).stdout, /--force replaced 1 file you had changed here/);
    assert.equal((await run("deploy", "main")).status, 0);

    // --yes, --commit, an agent's own memory and a file the same on both sides go on.
    browser(flow, "\nOnce more.\n");
    assert.equal((await run("deploy", "main", "--commit", "abc")).status, 0);
    browser(flow, "\nOnce more.\n");
    assert.equal((await run("deploy", "main", "--yes")).status, 0);
    browser(flow, "\nSame.\n");
    local(flow, "\nSame.\n");
    fs.mkdirSync(path.join(root, "projects/main/memory"), { recursive: true });
    fs.writeFileSync(path.join(root, "projects/main/memory/learned.md"), "# Learned\n\nmine\n");
    live().set("memory/learned.md", "# Learned\n\nby a run\n");
    const same = await run("deploy", "main");
    assert.equal(same.status, 0, same.stdout + same.stderr);
  } finally {
    p.close();
  }
});

test("memory edited here is never lost: a deploy says the platform kept its own, and pull keeps it and says it is only here", async () => {
  const p = await fakePlatform();
  try {
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    const run = (...args: string[]) => foldrunAsync(root, ...args, "--url", p.url, "--token", "k");
    const note = path.join(root, "projects/main/memory/note.md");
    fs.mkdirSync(path.dirname(note), { recursive: true });
    fs.writeFileSync(note, "---\ntype: note\n---\nfirst\n");
    assert.equal((await run("deploy", "main")).status, 0);
    fs.appendFileSync(note, "mine\n");
    const sent = await run("deploy", "main");
    assert.equal(sent.status, 0, sent.stdout + sent.stderr);
    assert.match(sent.stdout, /not replaced there: memory\/note\.md/);
    for (let i = 0; i < 2; i++) {
      const pulled = await run("pull", "main");
      assert.equal(pulled.status, 0, pulled.stdout);
      assert.match(pulled.stdout, /not on the platform: projects\/main\/memory\/note\.md/);
      assert.match(fs.readFileSync(note, "utf8"), /mine/);
    }

    // An agent writes it too: both changed, and nothing is written.
    p.workspaces.get("main")!.set("memory/note.md", "by a run\n");
    assert.equal((await run("pull", "main")).status, 1);
    assert.match(fs.readFileSync(note, "utf8"), /mine/);

    // A stamp from before this was right took our copy for the platform's: it tells nothing.
    const file = path.join(root, ".foldrun/deployed.json");
    const all = JSON.parse(fs.readFileSync(file, "utf8"));
    const old = all[p.url].main;
    delete old.exact;
    delete old.pulled;
    old.files["memory/note.md"] = crypto.createHash("sha256").update(fs.readFileSync(note)).digest("hex").slice(0, 16);
    fs.writeFileSync(file, JSON.stringify(all));
    assert.equal((await run("pull", "main")).status, 1);
    assert.match(fs.readFileSync(note, "utf8"), /mine/);
  } finally {
    p.close();
  }
});

test("what agents write to memory and state comes down with no question, also after a deploy in between", async () => {
  const p = await fakePlatform();
  try {
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    const run = (...args: string[]) => foldrunAsync(root, ...args, "--url", p.url, "--token", "k");
    const files = ["memory/note.md", "state/cursor.json", "agents/writer/memory/own.md"];
    for (const f of files) {
      fs.mkdirSync(path.dirname(path.join(root, "projects/main", f)), { recursive: true });
      fs.writeFileSync(path.join(root, "projects/main", f), f.endsWith(".json") ? "{}\n" : "---\ntype: note\n---\nfirst\n");
    }
    assert.equal((await run("deploy", "main")).status, 0);
    // state/ is not sent by every core: what the agents hold there is the platform's either way.
    const write = (text: string) => { for (const f of files) p.workspaces.get("main")!.set(f, text); };
    write("one\n");
    fs.rmSync(path.join(root, "projects/main/state/cursor.json"));
    for (const text of ["one\n", "two\n"]) {
      write(text);
      if (text === "two\n") {
        fs.appendFileSync(path.join(root, "projects/main/flows/publish.md"), "\nEdited.\n");
        assert.equal((await run("deploy", "main")).status, 0);
      }
      const pulled = await run("pull", "main");
      assert.equal(pulled.status, 0, pulled.stdout);
      for (const f of files) assert.equal(read(root, "projects/main", f), text, f);
    }
    fs.writeFileSync(path.join(root, "projects/main/state/cursor.json"), "mine\n");
    assert.match((await run("pull", "main")).stdout, /not on the platform: projects\/main\/state\/cursor\.json/);
    assert.equal(read(root, "projects/main/state/cursor.json"), "mine\n");
  } finally {
    p.close();
  }
});

test("a flat folder's pull is refused, and one run beside it never passes for its own", async () => {
  const p = await fakePlatform();
  try {
    const parent = tmp();
    const flat = path.join(parent, "site");
    foldrun("init", flat, "--flat");
    const at = (cwd: string, ...args: string[]) => foldrunAsync(cwd, ...args, "--url", p.url, "--token", "k");
    assert.equal((await at(flat, "deploy")).status, 0);
    const live = p.workspaces.get("site")!;
    live.set("AGENTS.md", "# From the browser\n");
    const refused = await at(flat, "pull", "site");
    assert.equal(refused.status, 1, refused.stdout);
    assert.match(refused.stderr, /one project.*nothing was written.*`foldrun pull site` in an empty folder/);
    assert.ok(!exists(parent, "projects"));
    assert.equal((await at(parent, "pull", "site")).status, 0);
    const stopped = await at(flat, "deploy");
    assert.equal(stopped.status, 1, stopped.stdout);
    assert.match(stopped.stderr, /site was changed on the platform.*in an empty folder, put your own changes there, and deploy from there/);
    assert.match(stopped.stderr, /--yes .*also accepts every deletion/);
    assert.equal(p.workspaces.get("site")!.get("AGENTS.md"), "# From the browser\n");
  } finally {
    p.close();
  }
});

/** An organization folder in git, its flow deployed as `text`. */
async function inGit(p: Fake, rel: string, text: string) {
  const root = path.join(tmp(), "acme");
  foldrun("init", root);
  const git = (...args: string[]) => assert.equal(spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: root }).status, 0, args.join(" "));
  const file = path.join(root, "projects/main", rel);
  const commit = (body: string) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
    git("add", "-A");
    git("commit", "-q", "--no-verify", "-m", "x");
  };
  git("init", "-q");
  commit(text);
  const run = (...args: string[]) => foldrunAsync(root, ...args, "--url", p.url, "--token", "k");
  assert.equal((await run("deploy", "main")).status, 0);
  return { root, git, file, commit, run, there: (body: string) => p.workspaces.get("main")!.set(rel, body) };
}
const STEP = "1. [[writer]] — ";

test("a teammate's deploy that git brought here is not a browser edit; an old version put back there is", async () => {
  const p = await fakePlatform();
  try {
    const g = await inGit(p, "flows/publish.md", `${STEP}one.\n`);
    g.commit(`${STEP}two.\n`);
    g.there(`${STEP}two.\n`);
    g.commit(`${STEP}two.\n\nMine on top.\n`);
    const kept = await g.run("pull", "main");
    assert.equal(kept.status, 0, kept.stdout);
    assert.match(fs.readFileSync(g.file, "utf8"), /Mine on top/);
    assert.equal((await g.run("deploy", "main")).status, 0);

    g.there(`${STEP}one.\n`);
    g.commit(`${STEP}three.\n`);
    const stopped = await g.run("deploy", "main");
    assert.equal(stopped.status, 1, stopped.stdout);
    assert.match(stopped.stderr, /pull main/);
    assert.doesNotMatch(stopped.stderr, /--commit/, "it would replace a real browser edit unasked");
    const clash = await g.run("pull", "main");
    assert.equal(clash.status, 1);
    assert.doesNotMatch(clash.stdout, /--commit/);
  } finally {
    p.close();
  }
});

test("HEAD holding the platform's version proves nothing for a file that is not as committed", async () => {
  const p = await fakePlatform();
  try {
    const g = await inGit(p, "flows/publish.md", `${STEP}three.\n`);
    g.commit(`${STEP}three.\n\nTheirs.\n`);
    g.there(`${STEP}three.\n\nTheirs.\n`);
    // As after `git reset --mixed`: HEAD is theirs, the file is still based on the one before.
    fs.writeFileSync(g.file, `${STEP}three.\n\nMine.\n`);
    assert.equal((await g.run("pull", "main")).status, 1);
    assert.equal((await g.run("deploy", "main")).status, 1);
    assert.match(p.workspaces.get("main")!.get("flows/publish.md")!, /Theirs/);
  } finally {
    p.close();
  }
});

test("a file name with a star is proved by its own history, not by the files it matches", async () => {
  const p = await fakePlatform();
  const doc = (x: string) => `---\ntype: note\n---\n${x}\n`;
  try {
    const g = await inGit(p, "knowledge/a*.md", doc("one"));
    const other = path.join(path.dirname(g.file), "ab.md");
    for (const x of ["one", "browser"]) {
      fs.writeFileSync(other, doc(x));
      g.git("add", "-A");
      g.git("commit", "-q", "--no-verify", "-m", "x");
    }
    g.commit(doc("mine"));
    g.there(doc("browser"));
    const r = await g.run("deploy", "main");
    assert.equal(r.status, 1, r.stdout);
    assert.equal(p.workspaces.get("main")!.get("knowledge/a*.md"), doc("browser"));
  } finally {
    p.close();
  }
});

test("two flat folders beside each other, deployed to one project, do not pass for each other; an old record asks", async () => {
  const p = await fakePlatform();
  try {
    const parent = tmp();
    const at = (dir: string, ...args: string[]) => foldrunAsync(path.join(parent, dir), "deploy", "--to", "pq", ...args, "--url", p.url, "--token", "k");
    const add = (dir: string, text: string) => fs.appendFileSync(path.join(parent, dir, "AGENTS.md"), text);
    for (const dir of ["one", "two"]) foldrun("init", path.join(parent, dir), "--flat");
    assert.equal((await at("one", "--yes")).status, 0);
    assert.equal((await at("two", "--yes")).status, 0);
    add("one", "\nFrom one.\n");
    assert.equal((await at("one", "--yes")).status, 0);
    add("two", "\nFrom two.\n");
    const r = await at("two");
    assert.equal(r.status, 1, r.stdout);
    assert.match(p.workspaces.get("pq")!.get("AGENTS.md")!, /From one/);

    const file = path.join(parent, ".foldrun/deployed.json");
    const all = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(file, JSON.stringify({ [p.url]: { pq: all[p.url]["./one pq"] } }));
    const old = await at("two");
    assert.equal(old.status, 1, old.stdout);
    assert.match(old.stdout, /pq may have been changed on the platform/);
  } finally {
    p.close();
  }
});

test("pull names what was deleted on one side only, and what the next deploy does with it", async () => {
  const p = await fakePlatform();
  try {
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    const run = (...args: string[]) => foldrunAsync(root, ...args, "--url", p.url, "--token", "k");
    assert.equal((await run("deploy", "main")).status, 0);
    fs.rmSync(path.join(root, "projects/main/agents/writer/agent.md"));
    p.workspaces.get("main")!.delete("flows/publish.md");
    const r = await run("pull", "main");
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /deleted here, brought back: projects\/main\/agents\/writer\/agent\.md\. .*next deploy asks to delete them there/);
    assert.match(r.stdout, /deleted on the platform, still here: projects\/main\/flows\/publish\.md\. .*next deploy puts them back there/);
  } finally {
    p.close();
  }
});

test("every project is looked at before any is deployed, and one changed while others deploy is left alone", async () => {
  const p = await fakePlatform();
  try {
    const root = account();
    const run = (...args: string[]) => foldrunAsync(root, "deploy", "--url", p.url, "--token", "k", ...args);
    assert.equal((await run()).status, 0);
    const edit = () => {
      for (const name of ["ads-desk", "main"]) fs.appendFileSync(path.join(root, "projects", name, "AGENTS.md"), "\nHere.\n");
    };
    const browser = () => p.workspaces.get("main")!.set("AGENTS.md", "browser\n");
    edit();
    browser();
    p.deploys.length = 0;
    const stopped = await run();
    assert.equal(stopped.status, 1);
    assert.deepEqual(p.deploys, [], "ads-desk is deployed first, and was not");

    assert.equal((await run("--yes")).status, 0);
    edit();
    p.deploys.length = 0;
    p.opts.onDeploy = browser;
    const late = await run();
    assert.equal(late.status, 1);
    assert.match(late.stdout, /main was changed on the platform meanwhile \(AGENTS\.md\)/);
    assert.deepEqual(p.deploys, ["ads-desk"]);
    assert.equal(p.workspaces.get("main")!.get("AGENTS.md"), "browser\n");
  } finally {
    p.close();
  }
});

test("a flow made in the browser is not deleted by a deploy: it is named, and pull brings it", async () => {
  const p = await fakePlatform();
  p.opts.removals = true;
  try {
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    const run = (...args: string[]) => foldrunAsync(root, ...args, "--url", p.url, "--token", "k");
    assert.equal((await run("deploy", "main")).status, 0);
    p.workspaces.get("main")!.set("flows/made.md", "1. [[writer]] — Made in the browser.\n");
    const stopped = await run("deploy", "main");
    assert.equal(stopped.status, 1);
    assert.match(stopped.stdout, /1 of them was added on the platform.*`foldrun pull main` brings it here/);
    assert.equal((await run("pull", "main")).status, 0);
    assert.equal((await run("deploy", "main")).status, 0);
    assert.ok(p.workspaces.get("main")!.has("flows/made.md"));
  } finally {
    p.close();
  }
});

test("pull keeps its link file out of git, and adds one line to a person's own .gitignore", async () => {
  const p = await fakePlatform();
  try {
    p.workspaces.set("main", new Map([["AGENTS.md", "x"]]));
    const pull = async (cwd: string) => assert.equal((await foldrunAsync(cwd, "pull", "--url", p.url, "--token", "k")).status, 0);
    const empty = tmp();
    await pull(empty);
    assert.equal(spawnSync("git", ["init", "-q"], { cwd: empty }).status, 0);
    assert.ok(exists(empty, ".foldrun/deployed.json"));
    assert.doesNotMatch(spawnSync("git", ["status", "--porcelain", "-uall"], { cwd: empty, encoding: "utf8" }).stdout, /\.foldrun/);
    await pull(empty);
    assert.equal(read(empty, ".gitignore"), ".foldrun/\n", "once");
    for (const [own, after] of [["dist\n*.log", "dist\n*.log\n.foldrun/\n"], ["dist\r\n", "dist\r\n.foldrun/\r\n"], ["/.foldrun\n", "/.foldrun\n"], ["a\r\n.foldrun/\r\n", "a\r\n.foldrun/\r\n"]]) {
      const dir = tmp();
      fs.writeFileSync(path.join(dir, ".gitignore"), own);
      await pull(dir);
      assert.equal(read(dir, ".gitignore"), after);
    }
  } finally {
    p.close();
  }
});

test("a flat workspace deploys exactly as it did, under its folder name", async () => {
  const dir = path.join(tmp(), "my-desk");
  foldrun("init", dir, "--flat");
  const p = await fakePlatform();
  try {
    const r = await foldrunAsync(dir, "deploy", "--url", p.url, "--token", "k");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.deepEqual(p.deploys, ["my-desk"]);
    assert.ok(p.workspaces.get("my-desk")?.has("flows/publish.md"));
  } finally {
    p.close();
  }
});

// ---------------------------------------------------------------- status

test("status says what is added, changed and only-there, and writes nothing", async () => {
  const root = account();
  const p = await fakePlatform();
  try {
    await foldrunAsync(root, "deploy", "--url", p.url, "--token", "k");
    fs.writeFileSync(path.join(root, "projects/main/flows/second.md"), "1. [[writer]] — go.\n");
    fs.writeFileSync(path.join(root, "projects/main/AGENTS.md"), "# changed\n");
    p.workspaces.get("main")!.set("flows/only-there.md", "1. [[writer]] — go.\n");

    const r = await foldrunAsync(root, "status", "--url", p.url, "--token", "k");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /\+ flows\/second\.md/);
    assert.match(r.stdout, /~ AGENTS\.md/);
    assert.match(r.stdout, /- flows\/only-there\.md/);
    assert.match(r.stdout, /a deploy would delete it, and asks first/);
    // Read-only: the local file is still what we wrote.
    assert.equal(read(root, "projects/main/AGENTS.md"), "# changed\n");
  } finally {
    p.close();
  }
});

test("status flags a file the platform changed since the last deploy from here", async () => {
  const root = account();
  const p = await fakePlatform();
  try {
    await foldrunAsync(root, "deploy", "--url", p.url, "--token", "k");
    p.workspaces.get("main")!.set("flows/publish.md", "1. [[writer]] — edited in the dashboard.\n");
    const r = await foldrunAsync(root, "status", "--url", p.url, "--token", "k");
    assert.match(r.stdout, /changed on the platform since your last deploy: flows\/publish\.md/);
  } finally {
    p.close();
  }
});

// ------------------------------------------------------------------ pull

test("pull brings workspaces and the library down into the folder", async () => {
  const root = path.join(tmp(), "acme");
  foldrun("init", root);
  const p = await fakePlatform();
  p.workspaces.set("ads-desk", new Map([["AGENTS.md", "# ads\n"], ["flows/daily.md", "1. [[writer]] — go.\n"]]));
  p.library.set("tools", new Map([["crm.md", "---\nname: crm\n---\n"]]));
  try {
    const r = await foldrunAsync(root, "pull", "--url", p.url, "--token", "k");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(read(root, "projects/ads-desk/flows/daily.md"), "1. [[writer]] — go.\n");
    assert.equal(read(root, "library/tools/crm.md"), "---\nname: crm\n---\n");
  } finally {
    p.close();
  }
});

test("pull from an empty folder writes into that folder, never its parent, and says where (FOL-104)", async () => {
  const parent = tmp();
  const here = path.join(parent, "empty");
  fs.mkdirSync(here);
  const p = await fakePlatform();
  p.workspaces.set("ads-desk", new Map([["AGENTS.md", "# ads\n"], ["flows/daily.md", "1. [[writer]] — go.\n"]]));
  try {
    const r = await foldrunAsync(here, "pull", "--url", p.url, "--token", "k");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(read(here, "projects/ads-desk/flows/daily.md"), "1. [[writer]] — go.\n");
    assert.ok(exists(here, "AGENTS.md"));
    assert.deepEqual(fs.readdirSync(parent), ["empty"], "nothing written beside the folder");
    assert.ok(r.stdout.includes(`into ${fs.realpathSync(here)}`) || r.stdout.includes(`into ${here}`), r.stdout);
  } finally {
    p.close();
  }
});

test("pull refuses to clobber a local edit, names it, and changes nothing until --force", async () => {
  const root = path.join(tmp(), "acme");
  foldrun("init", root);
  const p = await fakePlatform();
  p.workspaces.set("main", new Map([["flows/publish.md", "1. [[writer]] — the platform's version.\n"]]));
  fs.writeFileSync(path.join(root, "projects/main/flows/publish.md"), "1. [[writer]] — mine.\n");
  try {
    const refused = await foldrunAsync(root, "pull", "--url", p.url, "--token", "k");
    assert.equal(refused.status, 1);
    assert.match(refused.stdout, /would be overwritten/);
    assert.match(refused.stdout, /projects\/main\/flows\/publish\.md/);
    assert.equal(read(root, "projects/main/flows/publish.md"), "1. [[writer]] — mine.\n");

    const forced = await foldrunAsync(root, "pull", "--url", p.url, "--token", "k", "--force");
    assert.equal(forced.status, 0, forced.stdout + forced.stderr);
    assert.equal(read(root, "projects/main/flows/publish.md"), "1. [[writer]] — the platform's version.\n");
  } finally {
    p.close();
  }
});

// ------------------------------------------------------------ workspaces

test("workspaces marks what is in both, here only, and there only", async () => {
  const root = account();
  const p = await fakePlatform();
  p.workspaces.set("main", new Map());
  p.workspaces.set("theirs", new Map());
  try {
    const r = await foldrunAsync(root, "projects", "--url", p.url, "--token", "k");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /● main\s+here ·/);
    assert.match(r.stdout, /○ ads-desk\s+here only/);
    assert.match(r.stdout, /○ theirs\s+.*only/);
  } finally {
    p.close();
  }
});

test("workspaces rm removes the local folder and leaves the platform alone", async () => {
  const root = account();
  const p = await fakePlatform();
  p.workspaces.set("ads-desk", new Map());
  try {
    const kept = await foldrunAsync(root, "projects", "rm", "ads-desk", "--url", p.url, "--token", "k");
    assert.notEqual(kept.status, 0, "deleting the folder asks first; no terminal means --yes");
    assert.ok(exists(root, "projects", "ads-desk"), "refused means the folder is still there");
    const r = await foldrunAsync(root, "projects", "rm", "ads-desk", "--yes", "--url", p.url, "--token", "k");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(!exists(root, "projects", "ads-desk"));
    assert.deepEqual(p.deleted, []);
  } finally {
    p.close();
  }
});

// `rm ..` resolved to the account root's parent and, with --yes, deleted
// it. Only a workspace this account actually has may be named.
test("workspaces rm refuses anything that is not one of this account's workspaces", async () => {
  const root = account();
  const p = await fakePlatform();
  try {
    for (const name of ["..", ".", "ads-desk/..", "../ads-desk", "a/b", "nope"]) {
      const r = await foldrunAsync(root, "projects", "rm", name, "--yes", "--url", p.url, "--token", "k");
      assert.notEqual(r.status, 0, `rm ${name} refused`);
      assert.match(r.stderr, /no project|not a project name/, r.stderr);
    }
    assert.ok(exists(root, "projects", "ads-desk"));
    assert.ok(fs.existsSync(root), "the account folder is still there");
    const plat = await foldrunAsync(root, "projects", "rm", "..", "--platform", "--yes", "--url", p.url, "--token", "k");
    assert.notEqual(plat.status, 0);
    assert.deepEqual(p.deleted, []);
  } finally {
    p.close();
  }
});

test("deleting on the platform needs saying so twice", async () => {
  const root = account();
  const p = await fakePlatform();
  p.workspaces.set("ads-desk", new Map());
  try {
    const refused = await foldrunAsync(root, "projects", "rm", "ads-desk", "--platform", "--url", p.url, "--token", "k");
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /--yes/);
    assert.deepEqual(p.deleted, []);
    assert.ok(exists(root, "projects", "ads-desk"), "the local copy is untouched by a refusal");

    const done = await foldrunAsync(root, "projects", "rm", "ads-desk", "--platform", "--yes", "--url", p.url, "--token", "k");
    assert.equal(done.status, 0, done.stdout + done.stderr);
    assert.deepEqual(p.deleted, ["ads-desk"]);
  } finally {
    p.close();
  }
});

// -------------------------------------------- workspace-scoped secrets/runs

test("secrets takes the workspace as a positional inside an account", () => {
  const root = account();
  assert.equal(foldrunIn(root, "secrets", "ads-desk", "set", "TOKEN", "--value", "v", "--local").status, 0);
  const ls = foldrunIn(root, "secrets", "ads-desk", "ls", "--local");
  assert.match(ls.stdout, /TOKEN/);
  // It landed in that workspace's store, not the other one's.
  assert.doesNotMatch(foldrunIn(root, "secrets", "main", "ls", "--local").stdout, /TOKEN/);
});

test("with several workspaces and none named, it asks which — it does not pick", () => {
  const root = account();
  const r = foldrunIn(root, "secrets", "ls", "--local");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /which project\?.*ads-desk, main/s);
});

test("with exactly one workspace there is nothing to say", () => {
  const root = path.join(tmp(), "acme");
  foldrun("init", root);
  assert.equal(foldrunIn(root, "secrets", "set", "TOKEN", "--value", "v", "--local").status, 0);
  assert.match(foldrunIn(root, "secrets", "ls", "--local").stdout, /TOKEN/);
});

test("runs is logs, and takes the workspace the same way", () => {
  const root = account();
  const r = foldrunIn(root, "runs", "ads-desk", "--local");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /no runs yet/);
});

test("a flat workspace still needs no workspace named anywhere", () => {
  const dir = path.join(tmp(), "my-desk");
  foldrun("init", dir, "--flat");
  assert.equal(foldrunIn(dir, "secrets", "set", "TOKEN", "--value", "v", "--local").status, 0);
  assert.match(foldrunIn(dir, "secrets", "ls", "--local").stdout, /TOKEN/);
  assert.match(foldrunIn(dir, "logs", "--local").stdout, /no runs yet/);
});

// ------------------------------------------- the account's own AGENTS.md

test("deploy sends the account AGENTS.md when it differs, with ifMatch, and not when it is the same (cloudhost, 11 Nov 2026)", async () => {
  const root = account();
  const prose = "---\ntimezone: Asia/Tehran\n---\n\n# Shared\n\nAnswer in Persian.\n";
  fs.writeFileSync(path.join(root, "AGENTS.md"), prose);
  const p = await fakePlatform();
  p.accountMd.route = true;
  try {
    const r = await foldrunAsync(root, "deploy", "--url", p.url, "--token", "k");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /AGENTS\.md \(organization\) sent/);
    assert.equal(p.accountMd.puts.length, 1);
    assert.equal(p.accountMd.puts[0]!.ifMatch, null, "there was no file: ifMatch null");
    assert.equal(p.accountMd.content, prose);
    const again = await foldrunAsync(root, "deploy", "--url", p.url, "--token", "k");
    assert.match(again.stdout, /AGENTS\.md \(organization\) unchanged/);
    assert.equal(p.accountMd.puts.length, 1, "nothing sent when nothing changed");
    fs.writeFileSync(path.join(root, "AGENTS.md"), prose + "More.\n");
    const dry = await foldrunAsync(root, "deploy", "--dry-run", "--url", p.url, "--token", "k");
    assert.match(dry.stdout, /AGENTS\.md \(organization\) would be updated/);
    assert.equal(p.accountMd.puts.length, 1, "a dry run sends nothing");
  } finally {
    p.close();
  }
});

test("pull brings the account AGENTS.md down (the managed block is put back), and will not clobber a local edit without --force", async () => {
  const root = path.join(tmp(), "acme");
  foldrun("init", root);
  const p = await fakePlatform();
  p.accountMd.route = true;
  p.accountMd.content = "---\ntimezone: Asia/Tehran\n---\n\nFrom the platform.\n";
  p.workspaces.set("ads-desk", new Map([["AGENTS.md", "# ads\n"]]));
  try {
    fs.writeFileSync(path.join(root, "AGENTS.md"), "a local edit\n");
    const refused = await foldrunAsync(root, "pull", "--url", p.url, "--token", "k");
    assert.notEqual(refused.status, 0);
    assert.match(refused.stdout, /would be overwritten[\s\S]*AGENTS\.md/);
    const r = await foldrunAsync(root, "pull", "--force", "--url", p.url, "--token", "k");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const got = read(root, "AGENTS.md");
    assert.match(got, /From the platform\./);
    assert.match(got, /BEGIN:foldrun-agent-rules/, "the coding-agent block is put back");
    const quiet = await foldrunAsync(root, "pull", "--url", p.url, "--token", "k");
    assert.equal(quiet.status, 0, "the block alone is not a clash: " + quiet.stdout);
  } finally {
    p.close();
  }
});

test("an account AGENTS.md with CRLF line endings: a second pull is not a clash (Codex)", async () => {
  const root = path.join(tmp(), "acme");
  foldrun("init", root);
  const p = await fakePlatform();
  p.accountMd.route = true;
  p.accountMd.content = "---\r\ntimezone: Asia/Tehran\r\n---\r\n\r\nWindows line endings.\r\n";
  try {
    const first = await foldrunAsync(root, "pull", "--force", "--url", p.url, "--token", "k");
    assert.equal(first.status, 0, first.stdout + first.stderr);
    const second = await foldrunAsync(root, "pull", "--url", p.url, "--token", "k");
    assert.equal(second.status, 0, "only the managed block differs: " + second.stdout);
  } finally {
    p.close();
  }
});

test("a change of blank lines alone is a change: deploy sends it (Codex)", async () => {
  const root = account();
  const p = await fakePlatform();
  p.accountMd.route = true;
  p.accountMd.content = "---\ntimezone: UTC\n---\n\nexample:\n\n    a\n    b\n";
  fs.writeFileSync(path.join(root, "AGENTS.md"), "---\ntimezone: UTC\n---\n\nexample:\n\n    a\n\n\n    b\n");
  try {
    const r = await foldrunAsync(root, "deploy", "--yes", "--url", p.url, "--token", "k");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /AGENTS\.md \(organization\) sent/);
    assert.equal(p.accountMd.content, fs.readFileSync(path.join(root, "AGENTS.md"), "utf8"));
  } finally {
    p.close();
  }
});

// FOL-328: `foldrun check` writes the CLI's block alone into a new folder; a deploy
// of it once replaced the account's own AGENTS.md (cloudhost's Persian persona).
test("deploy never replaces the account's own AGENTS.md unasked: a folder holding only the CLI's block sends nothing; a different one needs --yes or a terminal (FOL-328)", async () => {
  const mine = "---\ntimezone: Asia/Tehran\n---\n\n# The account's own context\n\nAnswer in Persian.\n";
  const p = await fakePlatform();
  p.accountMd.route = true;
  p.accountMd.content = mine;
  try {
    const blockOnly = path.join(tmp(), "blockonly");
    foldrun("init", blockOnly);
    fs.writeFileSync(path.join(blockOnly, "AGENTS.md"), agentRulesBlock() + "\n");
    const a = await foldrunAsync(blockOnly, "deploy", "--yes", "--url", p.url, "--token", "k");
    assert.equal(a.status, 0, a.stdout + a.stderr);
    assert.match(a.stdout, /AGENTS\.md \(organization\) not sent — this folder's AGENTS\.md holds only the CLI's block/);
    assert.equal(p.accountMd.puts.length, 0);
    assert.equal(p.accountMd.content, mine);

    const other = account();
    fs.writeFileSync(path.join(other, "AGENTS.md"), "# a different file\n");
    const dry = await foldrunAsync(other, "deploy", "--dry-run", "--url", p.url, "--token", "k");
    assert.match(dry.stdout, /would be updated — it differs from the organization's own, and a deploy asks first/);
    const refused = await foldrunAsync(other, "deploy", "--url", p.url, "--token", "k");
    assert.notEqual(refused.status, 0, "no terminal, no --yes: refused");
    assert.match(refused.stdout, /AGENTS\.md \(organization\) not sent — it differs from the organization's own and this is not a terminal: pass --yes/);
    assert.equal(p.accountMd.puts.length, 0);
    assert.equal(p.accountMd.content, mine, "the account's file is as it was");

    const yes = await foldrunAsync(other, "deploy", "--yes", "--url", p.url, "--token", "k");
    assert.equal(yes.status, 0, yes.stdout + yes.stderr);
    assert.match(yes.stdout, /AGENTS\.md \(organization\) sent/);
    assert.equal(p.accountMd.puts.length, 1);
  } finally {
    p.close();
  }
});

// A coding agent's first deploy of a new folder has no terminal: it failed, and
// said --yes, which would have put `init`'s own words over the real context.
test("a new folder's untouched AGENTS.md never asks to replace the organization's own; one a person wrote in is left by a one-project deploy and asked about by a whole one", async () => {
  const mine = "# Ours\n\nAnswer in Persian.\n";
  const p = await fakePlatform();
  p.accountMd.route = true;
  p.accountMd.content = mine;
  try {
    const root = path.join(tmp(), "news-desk");
    foldrun("init", root, "--project", "news");
    const a = await foldrunAsync(root, "deploy", "news", "--url", p.url, "--token", "k");
    assert.equal(a.status, 0, a.stdout + a.stderr);
    assert.match(a.stdout, /AGENTS\.md \(organization\) not sent — this folder's AGENTS\.md is still the one/);
    assert.doesNotMatch(a.stdout, /--yes/);
    assert.equal(p.accountMd.content, mine);
    // Moved to another folder name, still untouched.
    fs.renameSync(root, `${root}-2`);
    assert.equal((await foldrunAsync(`${root}-2`, "deploy", "news", "--url", p.url, "--token", "k")).status, 0);
    fs.appendFileSync(path.join(`${root}-2`, "AGENTS.md"), "\nWrite in English.\n");
    // One project asked for: it is deployed, and the organization's file is left and said.
    const one = await foldrunAsync(`${root}-2`, "deploy", "news", "--url", p.url, "--token", "k");
    assert.equal(one.status, 0, one.stdout + one.stderr);
    assert.match(one.stdout, /AGENTS\.md \(organization\) left as it is/);
    // The whole folder: the file is part of the ask, so it is refused without a yes.
    const b = await foldrunAsync(`${root}-2`, "deploy", "--url", p.url, "--token", "k");
    assert.notEqual(b.status, 0);
    assert.match(b.stdout, /pass --yes to replace it/);
    assert.equal(p.accountMd.puts.length, 0);
    assert.equal(p.accountMd.content, mine);
  } finally {
    p.close();
  }
});

test("frontmatter with no blank line, or several, before the prose: a second pull is not a clash (Codex)", async () => {
  for (const remote of ["---\ntimezone: UTC\n---\nNo gap.\n", "---\ntimezone: UTC\n---\n\n\n\nThree gaps.\n"]) {
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    const p = await fakePlatform();
    p.accountMd.route = true;
    p.accountMd.content = remote;
    try {
      const first = await foldrunAsync(root, "pull", "--force", "--url", p.url, "--token", "k");
      assert.equal(first.status, 0, first.stdout + first.stderr);
      const second = await foldrunAsync(root, "pull", "--url", p.url, "--token", "k");
      assert.equal(second.status, 0, `${JSON.stringify(remote)}: ${second.stdout}`);
    } finally {
      p.close();
    }
  }
});
