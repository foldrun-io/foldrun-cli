// What a real test of the CLI against the dev platform found (25 Dec 2026). Each test fails on 86.4.0.
// Flags nothing reads have their own file: cli-unknown-flags.test.ts.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, at, cli, failing } from "./fake-platform.ts";
import { pageHost } from "../src/commands.mjs";

const PROJECTS = { "GET /v1/projects": () => ({ projects: [{ name: "desk" }] }) };
const writes = (s: { seen: { method: string }[] }) => s.seen.filter((x) => x.method !== "GET").length;
const temp = (t: { after(fn: () => void): void }) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-faults-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
/** An organization folder with two projects. */
function organization(t: { after(fn: () => void): void }) {
  const root = temp(t);
  for (const name of ["desk", "shop"]) {
    fs.mkdirSync(path.join(root, "projects", name, "agents", "writer"), { recursive: true });
    fs.mkdirSync(path.join(root, "projects", name, "flows"), { recursive: true });
    fs.writeFileSync(path.join(root, "projects", name, "AGENTS.md"), "# Desk\n");
    fs.writeFileSync(path.join(root, "projects", name, "agents", "writer", "agent.md"), "---\nname: writer\ndescription: Writes.\n---\n\nYou write.\n");
    fs.writeFileSync(path.join(root, "projects", name, "flows", "publish.md"), "---\ntrigger: manual\n---\n\n1. [[writer]] — Write it.\n");
  }
  fs.writeFileSync(path.join(root, "AGENTS.md"), "# This folder's own words\n");
  return root;
}

test("keys create: an unknown role is refused before the platform is asked", async () => {
  const s = await serve({ "POST /v1/keys": () => ({ token: "x", key: {} }) });
  for (const args of [["keys", "create", "x", "--role", "bogus"], ["keys", "create", "x", "--role"]]) {
    const r = await at(s.url, ...args);
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /--role must be viewer, editor or admin/);
  }
  s.close();
  assert.equal(s.seen.length, 0);
});

test("status says a deploy would delete what is only on the platform; deploy <project> on a pipe leaves the organization's AGENTS.md and is no failure", async (t) => {
  const root = organization(t);
  const md = "# The organization's\n";
  const s = await serve({
    ...PROJECTS,
    "GET /v1/organization/agents-md": () => ({ content: md, sha256: "a", exists: true }),
    "GET /v1/projects/desk/source": (_body: string, query: URLSearchParams) => (query.get("path") ? { path: query.get("path"), content: "x" } : { files: ["AGENTS.md", "flows/old.md", "memory/learned.md"] }),
    "GET /v1/projects/desk/runtimes": () => ({ runtimes: [] }),
    "POST /v1/projects/desk/deploy": () => ({ added: ["flows/publish.md"], updated: [], removed: [], issues: [], warnings: [], blockedBy: [], preserved: 0, commit: null }),
  });
  const status = await cli(["status", "desk", "--url", s.url, "--token", "k"], { cwd: root });
  assert.doesNotMatch(status.out, /flows\/old\.md.*never removes/);
  assert.match(status.out, /flows\/old\.md.*a deploy would delete it, and asks first/);

  const one = await cli(["deploy", "desk", "--url", s.url, "--token", "k"], { cwd: root });
  assert.equal(one.code, 0, one.out);
  assert.match(one.out, /AGENTS\.md .*left as it is/);
  assert.equal(s.seen.filter((x) => x.method === "PUT").length, 0, "the shared file is untouched");
  s.close();
});

test("deploy <project> on a pipe still refuses to delete", async (t) => {
  const root = organization(t);
  const s = await serve({
    ...PROJECTS,
    "GET /v1/organization/agents-md": () => ({ content: "# other\n", sha256: "a", exists: true }),
    "POST /v1/projects/desk/deploy": () => ({ added: [], updated: [], removed: ["flows/old.md"], issues: [], warnings: [], blockedBy: [], preserved: 0, commit: null }),
  });
  const r = await cli(["deploy", "desk", "--url", s.url, "--token", "k"], { cwd: root });
  s.close();
  assert.notEqual(r.code, 0, r.out);
  assert.match(r.out, /flows\/old\.md/);
  const sent = s.seen.filter((x) => x.method === "POST" && x.url.endsWith("/deploy")).map((x) => JSON.parse(x.body));
  assert.ok(sent.length && sent.every((b) => b.dryRun === true), "only previews were sent");
});

test("check: a folder or project that is not there is exit 1; a project's name works from the organization's folder", async (t) => {
  const root = organization(t);
  const gone = await cli(["check", "/no/such/folder"], { cwd: root });
  assert.equal(gone.code, 1, gone.out);
  assert.match(gone.out, /no such folder or project/);
  const nope = await cli(["check", "nope"], { cwd: root });
  assert.equal(nope.code, 1, nope.out);
  assert.match(nope.out, /no such folder or project: nope — this organization has desk, shop/);
  const desk = await cli(["check", "desk"], { cwd: root });
  assert.doesNotMatch(desk.out, /no such folder/);
  assert.match(desk.out, /1 flow/);
});

test("rm of something that is not there says so, exit 1 — on a platform that answers ok, and on one that answers 404", async () => {
  const listing = {
    "GET /v1/secrets": () => ({ secrets: [{ name: "REAL", scope: "account" }] }),
    "GET /v1/projects/desk/source": (_body: string, query: URLSearchParams) => (query.has("path") ? failing(404, { error: "not found" }) : { files: ["AGENTS.md", "flows/a.md"] }),
    "GET /v1/skills": () => ({ data: [] }),
    "GET /v1/organization/knowledge": (_body: string, query: URLSearchParams) => (query.has("path") ? failing(404, { error: "not found" }) : { entries: [{ path: "house.md", name: "house" }] }),
  };
  const cases: [string[], string, RegExp][] = [
    [["secrets", "rm", "NOPE", "--organization", "--yes"], "DELETE /v1/secrets", /no such secret: NOPE/],
    [["source", "rm", "flows/nope.md", "--to", "desk", "--yes"], "DELETE /v1/projects/desk/source", /no such file: flows\/nope\.md/],
    [["library", "rm", "knowledge/nope.md", "--yes"], "DELETE /v1/organization/knowledge", /no such library file: knowledge\/nope\.md/],
  ];
  for (const [args, route, said] of cases) {
    const today = await serve({ ...listing, [route]: () => ({ ok: true }) });
    const r = await at(today.url, ...args);
    today.close();
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, said);
    assert.doesNotMatch(r.out, /✓/);
    assert.equal(writes(today), 0, "nothing was sent");
    // The list cannot be read, and the platform says 404 itself.
    const soon = await serve({ [route]: () => failing(404, { error: "not found" }) });
    const l = await at(soon.url, ...args);
    soon.close();
    assert.equal(l.code, 1, l.out);
    assert.match(l.out, said);
  }
  const s = await serve({ ...listing, "DELETE /v1/secrets": () => ({ ok: true }), "DELETE /v1/projects/desk/source": () => ({ ok: true }), "DELETE /v1/organization/knowledge": () => ({ ok: true }) });
  for (const args of [["secrets", "rm", "REAL", "--organization", "--yes"], ["source", "rm", "flows/a.md", "--to", "desk", "--yes"], ["library", "rm", "knowledge/house.md", "--yes"]]) {
    const r = await at(s.url, ...args);
    assert.equal(r.code, 0, r.out);
  }
  s.close();
  assert.equal(writes(s), 3);
});

test("links go to the dashboard, whichever address the CLI was given", async () => {
  assert.equal(pageHost("https://api.foldrun.dev", { token: "k" }), "https://dash.foldrun.dev");
  assert.equal(pageHost("https://api.cloudagent.ir", { token: "k" }), "https://dash.cloudagent.ir");
  assert.equal(pageHost("https://d3c69doqudkyqv.cloudfront.net", { token: "k" }), "https://dash.foldrun.io");
  assert.equal(pageHost("https://dash.foldrun.io", { token: "k" }), "https://dash.foldrun.io");
  assert.equal(pageHost("https://foldrun.example.com", { token: "k" }), "https://foldrun.example.com", "a self-hosted install has one address");
  const r = await cli(["open", "--print", "--to", "desk", "--url", "https://api.foldrun.dev", "--token", "k"]);
  assert.equal(r.stdout.trim(), "https://dash.foldrun.dev/dashboard/desk");
});

test("doctor: a wrong key is ✗ and exit 1; with a good one, local runs go through the platform", async () => {
  const env = { ANTHROPIC_API_KEY: "", CLAUDE_CODE_OAUTH_TOKEN: "", ANTHROPIC_AUTH_TOKEN: "" };
  const open = { "GET /v1/healthz": () => ({ ok: true }), "GET /v1/version": () => ({}) };
  const bad = await serve({ ...open, "GET /v1/me": () => failing(401, { error: "unknown key" }) });
  const b = await cli(["doctor", "--url", bad.url, "--token", "k"], { env });
  bad.close();
  assert.equal(b.code, 1, b.out);
  assert.match(b.out, /✗ account .*refuses this key/);
  const good = await serve({ ...open, "GET /v1/me": () => ({ organization: "acme" }) });
  const g = await cli(["doctor", "--url", good.url, "--token", "k"], { env });
  good.close();
  assert.match(g.out, /✓ account/);
  assert.match(g.out, /local runs go through the platform/);
  assert.doesNotMatch(g.out, /no credential for local runs/);
});

test("runs outputs on a live run says its files are listed when it ends", async () => {
  const run = { id: "run-1", status: "running" };
  const s = await serve({ ...PROJECTS, "GET /v1/projects/desk/runs/run-1": () => run, "GET /v1/projects/desk/runs/run-1/files": () => ({ files: [] }) });
  const live = await at(s.url, "runs", "outputs", "run-1", "--to", "desk");
  assert.match(live.out, /has not ended \(running\) — its files are listed when it does/);
  run.status = "completed";
  const ended = await at(s.url, "runs", "outputs", "run-1", "--to", "desk");
  s.close();
  assert.match(ended.out, /left nothing in outputs/);
});

test("--to a project that is not there: project not found, exit 1", async () => {
  const s = await serve({
    ...PROJECTS,
    "GET /v1/schedule": () => ({ scheduled: [] }),
    "GET /v1/approvals": () => ({ approvals: [], questions: [] }),
    "GET /v1/issues": () => ({ issues: [] }),
    "GET /v1/insights": () => ({ insights: [] }),
    "GET /v1/projects/desk/runs": () => ({ runs: [], next: null }),
    "GET /v1/projects/desk/runtimes": () => ({ runtimes: [] }),
  });
  for (const command of ["project", "runtimes", "schedule", "approvals", "issues", "insights", "runs"]) {
    const r = await at(s.url, command, "--to", "dsk");
    assert.equal(r.code, 1, `${command}: ${r.out}`);
    assert.match(r.out, /project not found: dsk — did you mean desk\?/, command);
    if (command === "project") continue;
    const there = await at(s.url, command, "--to", "desk");
    assert.equal(there.code, 0, `${command}: ${there.out}`);
  }
  s.close();
});

test("tool test of the project's own code advises what works there, never the same command", async () => {
  const refusal = {
    ok: false, transport: "script", ms: 1, missingSecrets: [],
    summary: "this tool runs your own code, which this install runs only inside an agent's sandbox — not from here",
    detail: "Test it locally with\n  foldrun tool test <name>\nor with a test run of a flow whose agent has it under tools:, e.g.\n  foldrun invoke <flow> --to <project> --test --wait",
  };
  const s = await serve({ "POST /v1/projects/desk/tools/rank/test": () => refusal });
  const r = await at(s.url, "tool", "test", "rank", "--to", "desk");
  s.close();
  assert.notEqual(r.code, 0);
  assert.doesNotMatch(r.out, /foldrun tool test/);
  assert.match(r.out, /foldrun invoke <flow> --to desk --test --wait/);
});

test("a verb a command does not have is refused with the ones it has", async () => {
  const s = await serve({ ...PROJECTS, "GET /v1/projects/desk/runs": () => ({ runs: [] }) });
  for (const [args, said] of [
    [["runs", "bogus"], /unknown runs verb "bogus".*outputs/],
    [["runs", "output"], /did you mean outputs\?/],
    [["usage", "bogus"], /unknown usage verb "bogus".*compute/],
    [["profiles", "bogus"], /unknown verb "bogus"/],
    [["sessions", "hook", "bogus"], /unknown sessions hook verb "bogus".*install, claude/],
    [["runs", "--limit", "abc"], /--limit is a whole number/],
    [["billing", "statement", "2026-99"], /not "2026-99"/],
  ] as [string[], RegExp][]) {
    const r = await at(s.url, ...args);
    assert.equal(r.code, 1, `${args.join(" ")}: ${r.out}`);
    assert.match(r.out, said);
  }
  assert.equal(s.seen.length, 0);
  const ls = await at(s.url, "runs", "ls");
  assert.equal(ls.code, 0, ls.out);
  s.close();
  // What Claude Code runs before each prompt.
  const hook = await cli(["sessions", "hook", "claude"], { input: "{}" });
  assert.equal(hook.code, 0, hook.out);
});

test("flow inputs of a flow that is not there is exit 1", async (t) => {
  const cwd = path.join(organization(t), "projects", "desk");
  const gone = await cli(["flow", "inputs", "nope"], { cwd });
  assert.equal(gone.code, 1, gone.out);
  assert.match(gone.out, /no such flow: nope/);
  const there = await cli(["flow", "inputs", "publish"], { cwd });
  assert.equal(there.code, 0, there.out);
});

test("a stopped run is stopped, not failed, in runs and in rerun --status failed", async () => {
  const runs = [
    { id: "run-a", flow: "f", status: "failed", outcome: "failed", startedAt: "2026-12-24T10:00:00Z", steps: [] },
    { id: "run-b", flow: "f", status: "failed", outcome: "stopped", startedAt: "2026-12-24T09:00:00Z", steps: [] },
  ];
  const s = await serve({
    ...PROJECTS,
    "GET /v1/projects/desk/runs": () => ({ runs, next: null }),
    "POST /v1/projects/desk/runs/bulk": (body: string) => {
      return { ok: true, matched: JSON.parse(body).status.includes("failed") ? ["run-a", "run-b"] : ["run-b"] };
    },
  });
  const all = await at(s.url, "runs", "--to", "desk");
  assert.match(all.out, /stopped .*run-b/);
  assert.match(all.out, /failed .*run-a/);
  const failed = await at(s.url, "runs", "--to", "desk", "--status", "failed");
  assert.doesNotMatch(failed.out, /run-b/);
  const again = await at(s.url, "rerun", "--status", "failed", "--to", "desk", "--dry-run");
  assert.match(again.out, /run-a/);
  assert.doesNotMatch(again.out, /run-b/);
  s.close();
});

test("eval compare wants two to four models, and says so itself", async () => {
  const s = await serve({});
  const r = await at(s.url, "eval", "compare", "quality", "--to", "desk", "--models", "haiku");
  s.close();
  assert.equal(r.code, 1);
  assert.match(r.out, /two to four settings to compare, and this names 1/);
  assert.equal(writes(s), 0);
});

test("schedule says how long until the next one", async () => {
  const next = new Date(Date.now() + 3 * 3600_000 + 30_000).toISOString();
  const s = await serve({ "GET /v1/schedule": () => ({ scheduled: [{ project: "desk", flow: "f", schedule: "0 9 * * *", timezone: "UTC", valid: true, agents: 1, upcoming: [next] }] }) });
  const r = await at(s.url, "schedule");
  s.close();
  assert.match(r.out, /\(in 3h\)/);
});

test("billing and browser name the command as every other line does", async () => {
  const s = await serve({});
  const r = await at(s.url, "billing", "bogus");
  s.close();
  assert.match(r.out, /foldrun billing/);
  assert.doesNotMatch(r.out, /koder/);
  const b = await cli(["browser", "window", "sideways"]);
  assert.match(b.out, /foldrun browser window/);
  assert.doesNotMatch(b.out, /koder/);
});

test("words: --no-write, --to, project and organization", async () => {
  const s = await serve({
    "POST /v1/projects/desk/storage/extract": () => failing(400, { error: "notes.txt is already text — nothing to write beside it (send write: false to read it)" }),
    "GET /v1/skills": () => failing(400, { error: "anthropic-workspace-id header is required for a key that reaches several projects" }),
    "GET /v1/secrets": () => ({ secrets: [{ name: "A", scope: "account" }, { name: "B", scope: "workspace" }] }),
    "GET /v1/projects/desk/hooks": () => ({ hooks: [{ name: "h", scope: "workspace", on: "tool.call", onFor: [] }], recent: [] }),
  });
  assert.match((await at(s.url, "storage", "text", "notes.txt", "--to", "desk")).out, /add --no-write to read it/);
  const skills = await at(s.url, "library", "skills", "ls");
  assert.match(skills.out, /--to <project>/);
  assert.doesNotMatch(skills.out, /anthropic-workspace-id/);
  const secrets = await at(s.url, "secrets", "ls", "--to", "desk");
  assert.match(secrets.out, /A\s+organization/);
  assert.match(secrets.out, /B\s+project/);
  const hooks = await at(s.url, "hook", "ls", "--to", "desk");
  assert.match(hooks.out, /h\s+project/);
  s.close();
});

test("check --online prints an info finding as info", async () => {
  const s = await serve({
    "GET /v1/projects/desk/source": (_body: string, query: URLSearchParams) => (query.get("path") ? { path: query.get("path"), content: "# Desk\n" } : { files: ["AGENTS.md"] }),
    "GET /v1/projects/desk/check": (_body: string, query: URLSearchParams) => ({ findings: query.has("online") ? [{ rule: "supply-chain/known-vulnerability", level: "info", file: "AGENTS.md", message: "a note" }] : [] }),
  });
  const r = await at(s.url, "check", "--to", "desk", "--online");
  s.close();
  assert.match(r.out, /info\s+AGENTS\.md\s+a note/);
  assert.doesNotMatch(r.out, /warn\s+AGENTS\.md\s+a note/);
});
