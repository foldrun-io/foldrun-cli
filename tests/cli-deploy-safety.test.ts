// Two ways the CLI once acted when a person only asked a question, or did
// not mean it (2026-09-30):
//
//   `foldrun deploy --help` DEPLOYED — --help after a command was parsed into
//   a flag nothing read.
//   A deploy deleted the platform's storage/ outputs and trigger log with no
//   question, as whichever profile happened to be the default.
//
// Help must make no request at all; a deploy that removes files must name
// where it is going and need a yes — and --yes is the only way through
// without a terminal.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, cli, failing } from "./fake-platform.ts";
import { API_VERSION } from "../src/commands.mjs";

function flatWorkspace(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-deploy-safety-"));
  const dir = path.join(root, "blog-desk");
  fs.mkdirSync(path.join(dir, "agents", "writer"), { recursive: true });
  fs.writeFileSync(path.join(dir, "AGENTS.md"), "---\nname: blog-desk\n---\n\nThe blog.\n");
  fs.writeFileSync(path.join(dir, "agents", "writer", "agent.md"), "---\nname: writer\n---\n\nYou write.\n");
  return dir;
}

type Plan = { added: string[]; updated: string[]; removed: string[] };

async function platform(plan: Plan) {
  const deploys: { dryRun: boolean }[] = [];
  const answer = (body: string) => {
    const b = JSON.parse(body || "{}");
    deploys.push({ dryRun: b.dryRun === true });
    return { ok: true, ...plan, issues: [], warnings: [], blockedBy: [], preserved: 0, commit: "c0ffee" };
  };
  const fake = await serve({
    "/v1/projects/blog-desk/deploy": answer,
    "/v1/me": () => ({ actor: { kind: "user", email: "dev@example.com" }, account: "matt", role: "owner", workspaces: null }),
    "/v1/projects/blog-desk/runtimes": () => ({ runtimes: [] }),
  });
  return { fake, deploys };
}

const run = (dir: string, url: string, ...args: string[]) =>
  cli(["deploy", ...args, "--url", url, "--token", "k"], { cwd: dir });

test("--help, -h and `help deploy` print help and make no request at all", async () => {
  const { fake } = await platform({ added: [], updated: [], removed: [] });
  try {
    const dir = flatWorkspace();
    for (const args of [["deploy", "--help"], ["deploy", "-h"], ["help", "deploy"]]) {
      const r = await cli([...args, "--url", fake.url, "--token", "k"], { cwd: dir });
      assert.equal(r.code, 0, `${args.join(" ")} exits 0`);
      assert.match(r.out, /foldrun deploy/, `${args.join(" ")} prints deploy's help`);
    }
    assert.deepEqual(fake.seen, [], "help reached the platform");
  } finally {
    fake.close();
  }
});

test("a deploy that removes files, with no terminal and no --yes, sends no real deploy", async () => {
  const { fake, deploys } = await platform({ added: [], updated: [], removed: ["storage/report.md", "trigger-log.jsonl", "agents/old/agent.md"] });
  try {
    const r = await run(flatWorkspace(), fake.url);
    assert.notEqual(r.code, 0);
    assert.match(r.out, /deploying to/);
    assert.match(r.out, /dev@example\.com/, "names who it acts as");
    assert.match(r.out, /3 files would be DELETED/);
    assert.match(r.out, /storage\/report\.md/);
    assert.match(r.out, /--yes/, "says how to mean it");
    assert.deepEqual(deploys, [{ dryRun: true }], "only the plan was asked for");
  } finally {
    fake.close();
  }
});

test("the same deploy with --yes deploys", async () => {
  const { fake, deploys } = await platform({ added: [], updated: [], removed: ["storage/report.md"] });
  try {
    const r = await run(flatWorkspace(), fake.url, "--yes");
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(deploys, [{ dryRun: true }, { dryRun: false }]);
    assert.match(r.out, /deployed/);
  } finally {
    fake.close();
  }
});

test("a deploy that only adds and changes files goes straight through, no question", async () => {
  const { fake, deploys } = await platform({ added: ["agents/new/agent.md"], updated: ["AGENTS.md"], removed: [] });
  try {
    const r = await run(flatWorkspace(), fake.url);
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(deploys, [{ dryRun: true }, { dryRun: false }]);
  } finally {
    fake.close();
  }
});

test("--dry-run asks for the plan once and deletes nothing", async () => {
  const { fake, deploys } = await platform({ added: [], updated: [], removed: ["storage/report.md"] });
  try {
    const r = await run(flatWorkspace(), fake.url, "--dry-run");
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(deploys, [{ dryRun: true }]);
  } finally {
    fake.close();
  }
});

// The removal list a person said yes to goes back with the real deploy as
// expectRemoved. A run can write storage/ outputs between the question and
// the deploy; the platform then refuses 409 with the longer list, and the CLI
// must not take the first yes as a yes to that.
test("the real deploy carries the confirmed removals as expectRemoved", async () => {
  const bodies: any[] = [];
  const fake = await serve({
    "/v1/projects/blog-desk/deploy": (body: string) => {
      const b = JSON.parse(body || "{}");
      bodies.push(b);
      return { ok: true, added: [], updated: [], removed: ["storage/report.md"], issues: [], warnings: [], blockedBy: [], preserved: 0, commit: null };
    },
    "/v1/me": () => ({ actor: { kind: "user", email: "dev@example.com" }, account: "matt" }),
    "/v1/projects/blog-desk/runtimes": () => ({ runtimes: [] }),
  });
  try {
    const r = await run(flatWorkspace(), fake.url, "--yes");
    assert.equal(r.code, 0, r.out);
    assert.equal(bodies.length, 2);
    assert.equal(bodies[0].expectRemoved, undefined, "the dry run carries no expectation");
    assert.deepEqual(bodies[1].expectRemoved, ["storage/report.md"]);
  } finally {
    fake.close();
  }
});

test("a 409 (removals changed since the yes) is shown and refused without a terminal, even with --yes", async () => {
  const bodies: any[] = [];
  const fake = await serve({
    "/v1/projects/blog-desk/deploy": (body: string) => {
      const b = JSON.parse(body || "{}");
      bodies.push(b);
      if (b.dryRun) return { ok: true, added: [], updated: [], removed: ["storage/report.md"], issues: [], warnings: [], blockedBy: [], preserved: 0 };
      return failing(409, {
        ok: false,
        reason: "removals changed",
        error: "this deploy would now also remove 1 file(s) that were not confirmed",
        removed: ["storage/report.md", "storage/new-output.md"],
        unexpectedRemovals: ["storage/new-output.md"],
      });
    },
    "/v1/me": () => ({ actor: { kind: "user", email: "dev@example.com" }, account: "matt" }),
    "/v1/projects/blog-desk/runtimes": () => ({ runtimes: [] }),
  });
  try {
    const r = await run(flatWorkspace(), fake.url, "--yes");
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out, /storage\/new-output\.md/, "names the file nobody confirmed");
    assert.match(r.out, /not deployed/);
    assert.equal(bodies.length, 2, "no second real deploy without a person");
  } finally {
    fake.close();
  }
});

test("a text-only deploy preview can step back from the current contract on an older platform", async () => {
  const older = "2026-12-13";
  const versions: string[] = [];
  const fake = await serve({
    "/v1/projects/blog-desk/deploy": (body: string, _q: URLSearchParams, h: Record<string, unknown>) => {
      versions.push(String(h["foldrun-version"]));
      if (h["foldrun-version"] !== older) {
        return failing(400, { type: "error", error: { type: "invalid_request_error", message: "unknown API version", code: "unknown_api_version", known: ["2026-10-01", older] } });
      }
      return { ok: true, added: ["agents/writer/agent.md"], updated: [], removed: [], issues: [], warnings: [], blockedBy: [], preserved: 0, commit: "c0ffee", dryRun: JSON.parse(body || "{}").dryRun === true };
    },
    "/v1/me": () => ({ actor: { kind: "user", email: "dev@example.com" }, account: "matt", role: "owner", workspaces: null }),
    "/v1/projects/blog-desk/runtimes": () => ({ runtimes: [] }),
  });
  try {
    const r = await run(flatWorkspace(), fake.url);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /deployed/);
    assert.equal(versions[0], API_VERSION, "text-only preview starts on the CLI's current contract");
    assert.deepEqual(versions.slice(1), [older, older], "preview and apply use the negotiated date");
    assert.doesNotMatch(r.out, /older than the CLI|unknown API version/);
  } finally {
    fake.close();
  }
});

test("pull and library listing report a platform without team shelf routes", async () => {
  const fake = await serve({ "/v1/projects": () => ({ workspaces: [] }) });
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-old-shelves-"));
  try {
    for (const command of ["pull", "library"]) {
      const result = await cli([command, "--url", fake.url, "--token", "k"], { cwd: dest });
      assert.equal(result.code, 1, result.out);
      assert.match(result.out, /does not serve the organization shelf API/);
    }
    assert.equal(fs.existsSync(path.join(dest, "library")), false);
  } finally {
    fake.close();
    fs.rmSync(dest, { recursive: true, force: true });
  }
});

test("an unavailable shelf stops an account deploy before project writes", async () => {
  const dir = flatWorkspace();
  const shelf = path.join(dir, "../library/knowledge");
  fs.mkdirSync(shelf, { recursive: true });
  fs.writeFileSync(path.join(shelf, "shared.md"), "# Shared");
  const fake = await serve({});
  try {
    const result = await run(dir, fake.url, "--yes");
    assert.equal(result.code, 1, result.out);
    assert.ok(fake.seen.some(req => req.url === "/v1/organization/knowledge"));
    assert.ok(fake.seen.every(req => req.method === "GET"));
  } finally {
    fake.close();
  }
});

test("deploy and pull carry project and library skill attachments as bytes", async () => {
  const dir = flatWorkspace();
  const bytes = Buffer.from(Array.from({ length: 256 }, (_, i) => i));
  const rel = "skills/diagrams/logo.png";
  for (const root of [dir, path.join(dir, "../library")]) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), bytes);
  }
  let project: any;
  let shared: any;
  const readShared = (_: string, q: URLSearchParams) => q.has("path") ? shared : { entries: shared ? [{ path: shared.path }] : [] };
  const fake = await serve({
    "/v1/version": () => ({ api: "2026-12-16", capabilities: { skillAttachments: true, projectRoutes: true } }),
    "/v1/projects/blog-desk/deploy": (body) => {
      project = JSON.parse(body).files.find((f: { path: string }) => f.path === rel);
      return { added: [rel], updated: [], removed: [], issues: [], warnings: [], blockedBy: [] };
    },
    "PUT /v1/organization/skills": (body) => { shared = JSON.parse(body); return { ok: true }; },
    "/v1/projects": (_body, _q, headers) => headers["foldrun-version"] === "2026-12-16"
      ? { workspaces: [{ name: "blog-desk" }] }
      : failing(400, { error: `unknown API version ${API_VERSION}`, code: "unknown_api_version", known: ["2026-12-16"] }),
    "/v1/projects/blog-desk/source": (_, q) => q.has("path") ? project : { files: [rel] },
    "GET /v1/organization/skills": readShared,
    "GET /v1/team/skills": readShared,
  });
  try {
    const push = await run(dir, fake.url, "--yes");
    assert.equal(push.code, 0, push.out);
    for (const file of [project, shared]) {
      assert.equal(file.encoding, "base64");
      assert.deepEqual(Buffer.from(file.content, file.encoding), bytes);
    }
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-skill-pull-"));
    const pull = await cli(["pull", "--url", fake.url, "--token", "k"], { cwd: dest });
    assert.equal(pull.code, 0, pull.out);
    assert.ok(fake.seen.some((x) => x.url === "/v1/projects" && x.headers["foldrun-version"] === "2026-12-16"));
    assert.ok(fake.seen.some((x) => x.url === "/v1/team/skills" && x.query.get("path") === "diagrams/logo.png"));
    for (const x of fake.seen.filter((x) => /\/(source|deploy|(organization|team)\/skills)$/.test(x.url))) {
      assert.equal(x.headers["foldrun-version"], "2026-12-18", x.url);
    }
    for (const root of ["projects/blog-desk", "library"]) assert.deepEqual(fs.readFileSync(path.join(dest, root, rel)), bytes);
  } finally {
    fake.close();
  }
});

test("an encoded deploy never steps back, even if another server advertised attachments", async () => {
  const dir = flatWorkspace();
  const file = "skills/print/logo.png";
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), Buffer.from([255, 0]));
  const fake = await serve({
    "/v1/version": () => ({ api: "2026-12-18", capabilities: { skillAttachments: true } }),
    "/v1/projects/blog-desk/deploy": () => failing(400, { error: "unknown API version 2026-12-18", code: "unknown_api_version", known: ["2026-12-16"] }),
  });
  try {
    const r = await run(dir, fake.url, "--yes");
    assert.notEqual(r.code, 0);
    assert.match(r.out, /unknown API version/);
    assert.deepEqual(fake.seen.filter((x) => x.url.endsWith("/deploy")).map((x) => x.headers["foldrun-version"]), ["2026-12-18"]);
  } finally {
    fake.close();
  }
});

test("a downgrade during identity lookup cannot change the apply or the next project's preview", async () => {
  const dir = flatWorkspace();
  const account = path.dirname(dir);
  fs.mkdirSync(path.join(account, "projects"));
  for (const name of ["one", "two"]) fs.cpSync(dir, path.join(account, "projects", name), { recursive: true });
  const plan = () => ({ added: [], updated: [], removed: ["skills/print/logo.png"], issues: [] });
  const fake = await serve({
    "/v1/projects/one/deploy": plan,
    "/v1/projects/two/deploy": plan,
    "/v1/me": (_, _q, h) => h["foldrun-version"] === "2026-12-16"
      ? { actor: { kind: "user", email: "test@example.com" } }
      : failing(400, { code: "unknown_api_version", known: ["2026-12-16"] }),
  });
  try {
    const r = await run(account, fake.url, "--yes");
    assert.equal(r.code, 0, r.out);
    const identity = fake.seen.filter((x) => x.url === "/v1/me");
    assert.deepEqual(identity.slice(0, 2).map((x) => x.headers["foldrun-version"]), [API_VERSION, "2026-12-16"]);
    const calls = fake.seen.filter((x) => x.url.endsWith("/deploy"));
    assert.deepEqual(calls.map((x) => JSON.parse(x.body).dryRun), [true, false, true, false]);
    for (const call of calls) assert.equal(call.headers["foldrun-version"], API_VERSION);
  } finally {
    fake.close();
  }
});

test("an apply refused at the preview date never retries under an older contract", async () => {
  const fake = await serve({
    "/v1/projects/blog-desk/deploy": (body) => JSON.parse(body).dryRun
      ? { added: [], updated: [], removed: ["skills/print/logo.png"], issues: [] }
      : failing(400, { error: "unknown API version", code: "unknown_api_version", known: ["2026-12-16"] }),
  });
  try {
    const r = await run(flatWorkspace(), fake.url, "--yes");
    assert.notEqual(r.code, 0);
    assert.deepEqual(fake.seen.filter((x) => x.url.endsWith("/deploy")).map((x) => x.headers["foldrun-version"]), [API_VERSION, API_VERSION]);
  } finally {
    fake.close();
  }
});

test("deploy prints the platform code and message with or without an envelope type", async (t) => {
  const dir = flatWorkspace();
  t.after(() => fs.rmSync(path.dirname(dir), { recursive: true, force: true }));
  const transport = path.join(dir, "..", "transport.mjs");
  fs.writeFileSync(transport, `
    globalThis.fetch = async url => {
      if (new URL(url).pathname !== "/v1/projects/blog-desk/deploy") return Response.json({});
      return Response.json(JSON.parse(process.env.REPLY), { status: Number(process.env.STATUS) });
    };
  `);
  const error = { code: "dev_asleep", message: "dev is asleep" };
  for (const [status, reply, expected] of [
    [503, { error }, /dev_asleep: dev is asleep/],
    [503, { type: "error", error }, /dev_asleep: dev is asleep/],
    [401, { error: { code: "bad_key", message: "key expired" } }, /bad_key: key expired.*foldrun login/],
    [403, { error: "deploy refused" }, /deploy refused/],
    [422, { issues: [{ where: "agent.md", message: "missing name" }] }, /agent.md.*missing name/],
  ] as const) {
    const env = { NODE_OPTIONS: "--import=" + transport, STATUS: String(status), REPLY: JSON.stringify(reply) };
    const r = await cli(["deploy", "--url", "https://platform.test", "--token", "k"], { cwd: dir, env });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, expected);
    assert.doesNotMatch(r.out, /\[object Object\]/);
  }
});
