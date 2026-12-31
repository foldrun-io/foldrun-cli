// The second parity pass (2 Oct 2026): what the dashboard did that the
// terminal could not — the step editor, trigger picker, board drags, copy and
// paste, Draft with AI, History's restore, the library shelf, saved OAuth
// clients and the other secret kinds, plans/top-up/card, the API version pin,
// the theme, What's new, ⌘K, the scheduler tick, the demo workspace, a run's
// live frame and the editor's vocabulary. (Branch delete and the mirror went
// with the platform's own git, 17 Oct 2026.)
//
// Local flow edits are compared byte for byte with core's rewriters (the ones
// the dashboard's routes call); platform ones assert the request the
// dashboard sends. Each write that asks first is also shown to send nothing
// without --yes on a pipe.
//
//   node --test tests/cli-parity-dashboard.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { setFlowTrigger, reorderFlowSteps } from "@foldrun/core";
import { stepSource, pasteSteps, applyPatternEdit } from "@foldrun/core/flow-patterns";

/** The rules panel's edits, applied as the flow route applies { edits }. */
const applied = (raw: string, edits: unknown[]) => edits.reduce<string>((t, e) => applyPatternEdit(t, e as Parameters<typeof applyPatternEdit>[1]), raw);
import { serve, at, cli, raw, failing, stream } from "./fake-platform.ts";

const sha = (t: string) => createHash("sha256").update(t, "utf8").digest("hex");
const ROOT = path.join(import.meta.dirname, "..");
const CLI = path.join(ROOT, "bin/foldrun.mjs");
const ENV = { ...process.env, FOLDRUN_DATA: undefined, FOLDRUN_URL: undefined, FOLDRUN_TOKEN: undefined, FOLDRUN_HOME: "/nonexistent/foldrun-home", KODER_SITE: "", NO_COLOR: "1" };
const run = (cwd: string, args: string[], input?: string) => spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, ...args], { encoding: "utf8", cwd, env: ENV, input });
const writes = (s: { seen: { method: string; url: string; body: string }[] }) =>
  s.seen.filter((x) => x.method !== "GET").map((x) => ({ method: x.method, url: x.url, body: x.body ? JSON.parse(x.body) : null }));

const FLOW = `---
name: publish
trigger: manual
---

1. [[researcher]] — find one topic
2. [[writer]] — draft it
   retry: 1
3. [[editor]] — tighten it
`;
const agent = (name: string) => `---\nname: ${name}\ndescription: The ${name}.\nmodel: haiku\ntools: [write]\n---\n\nYou are the ${name}.\n`;

function desk(): { root: string; ws: string } {
  const root = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-parity2-")), "acme");
  spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, "init", root, "--project", "main"], { encoding: "utf8", env: ENV });
  const ws = path.join(root, "projects/main");
  for (const d of ["flows", "agents", "evals"]) fs.rmSync(path.join(ws, d), { recursive: true, force: true });
  fs.mkdirSync(path.join(ws, "flows"), { recursive: true });
  fs.writeFileSync(path.join(ws, "flows/publish.md"), FLOW);
  fs.writeFileSync(path.join(ws, "flows/digest.md"), "---\nname: digest\n---\n\n1. [[writer]] — sum it up\n");
  for (const a of ["researcher", "writer", "editor"]) {
    fs.mkdirSync(path.join(ws, "agents", a), { recursive: true });
    fs.writeFileSync(path.join(ws, "agents", a, "agent.md"), agent(a));
  }
  return { root, ws };
}
const flowOf = (ws: string, f = "publish") => fs.readFileSync(path.join(ws, `flows/${f}.md`), "utf8");

function platformDesk() {
  const files: Record<string, string> = {
    "AGENTS.md": "---\nname: blog-desk\n---\n",
    "flows/publish.md": FLOW,
    "agents/researcher/agent.md": agent("researcher"),
    "agents/writer/agent.md": agent("writer"),
    "agents/editor/agent.md": agent("editor"),
  };
  return {
    files,
    routes: {
      "/v1/projects/blog-desk/source": (_b: string, q: URLSearchParams) => (q.get("path") ? { path: q.get("path"), content: files[q.get("path")!] } : { files: Object.keys(files) }),
      "PATCH /v1/projects/blog-desk/flows/publish": () => ({ ok: true }),
    } as Record<string, (b: string, q: URLSearchParams) => unknown>,
  };
}

// ------------------------------------------------------------ the step editor, locally

test("flow set writes what the rules panel writes: options, the instruction, key= clears", () => {
  const { root, ws } = desk();
  const r = run(root, ["flow", "set", "publish", "--at", "writer", "timeout=900", "verify=judge: cites a source", "limits={web.search: 10}", "retry=", "instruction=draft it twice"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const want = applied(FLOW, [
    { op: "options", step: 1, set: { timeout: "900", verify: "judge: cites a source", limits: "{web.search: 10}", retry: null } },
    { op: "instruction", step: 1, text: "draft it twice" },
  ]);
  assert.equal(flowOf(ws), want);
  assert.match(flowOf(ws), /2\. \[\[writer\]\] — draft it twice\n   timeout: 900/);
  assert.doesNotMatch(flowOf(ws), /retry/);
  assert.match(r.stdout, /set 2 · writer/);
});

test("flow set refuses what the editor would silently drop, and unknown keys", () => {
  const { root, ws } = desk();
  const bad = run(root, ["flow", "set", "publish", "--at", "2", "wibble=1"]);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /"wibble" is not an option of an agent line — .*reuse, approve, optional, instruction/);
  assert.doesNotMatch(bad.stderr, /max_output_tokens/);
  const removed = run(root, ["flow", "set", "publish", "--at", "2", "max_output_tokens=16000"]);
  assert.equal(removed.status, 1);
  assert.match(removed.stderr, /"max_output_tokens" is not an option of an agent line/);
  const legacy = run(root, ["flow", "set", "publish", "--at", "2", "onfail=editor"]);
  assert.equal(legacy.status, 1);
  assert.match(legacy.stderr, /spelled on-fail/);
  const marker = run(root, ["flow", "set", "publish", "--at", "2", "approve=maybe"]);
  assert.equal(marker.status, 1);
  assert.match(marker.stderr, /approve=true, approve=false/);
  const core = run(root, ["flow", "set", "publish", "--at", "2", "context=some"]);
  assert.equal(core.status, 1);
  assert.match(core.stdout + core.stderr, /context: is all or inputs/);
  const none = run(root, ["flow", "set", "publish", "retry=2"]);
  assert.equal(none.status, 1);
  assert.match(none.stdout + none.stderr, /which agent\?/);
  assert.equal(flowOf(ws), FLOW);
});

test("flow set refuses a value core's rewriter would drop or zero: effort, timeout, retry, loop, max", () => {
  const { root, ws } = desk();
  const before = FLOW.replace("   retry: 1\n", "   retry: 1\n   timeout: 900\n   loop: 2\n   max: 5\n   effort: low\n");
  fs.writeFileSync(path.join(ws, "flows/publish.md"), before);
  for (const [pair, why] of [
    ["timeout=15m", /timeout=15m.*seconds.*timeout=900/],
    ["timeout=0", /timeout=0.*whole number of seconds/],
    ["effort=high", /"effort" is not an option/],
    ["model=opus", /"model" is not an option/],
    ["effort=high", /"effort" is not an option/],
    ["retry={model: opus}", /times is required/],
    ["retry=abc", /retry=abc.*0 to 5/],
    ["retry=9", /retry=9.*0 to 5/],
    ["loop=0", /loop=0.*1 to 5/],
    ["loop=2.5", /loop=2\.5.*1 to 5/],
    ["max=50", /max=50.*1 to 20/],
  ] as const) {
    const r = run(root, ["flow", "set", "publish", "--at", "2", pair]);
    assert.equal(r.status, 1, `${pair}: ${r.stdout}${r.stderr}`);
    assert.match(r.stdout + r.stderr, why, pair);
    assert.equal(flowOf(ws), before, `${pair} left the file as it was`);
  }
  const ok = run(root, ["flow", "set", "publish", "--at", "2", "timeout=1800", "retry={times: 2, model: [sonnet, opus], effort: high}", "loop=5", "max=20"]);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.equal(flowOf(ws), applied(before, [{ op: "options", step: 1, set: { timeout: "1800", retry: "{times: 2, model: [sonnet, opus], effort: high}", loop: "5", max: "20" } }]));
});

test("flow set to what the step already says changes nothing — no reordering diff, no platform revision", async () => {
  const { root, ws } = desk();
  const before = FLOW.replace("   retry: 1\n", "   verify: judge: cites a source\n   retry: 1\n");
  fs.writeFileSync(path.join(ws, "flows/publish.md"), before);
  const r = run(root, ["flow", "set", "publish", "--at", "2", "retry=1", "instruction=draft it"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /nothing to change/);
  assert.equal(flowOf(ws), before);
  const d = platformDesk();
  d.files["flows/publish.md"] = before;
  const s = await serve(d.routes);
  const p = await at(s.url, "flow", "set", "publish", "--to", "blog-desk", "--at", "2", "retry=1");
  s.close();
  assert.equal(p.code, 0, p.out);
  assert.match(p.out, /nothing to change/);
  assert.deepEqual(writes(s), []);
});

test("flow with an unknown verb names every flow verb the dispatcher has", () => {
  const { root } = desk();
  const r = run(root, ["flow", "wibble"]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /new, ls, add, rm, dup, show, run, hook, rotate-hook, set, trigger, move, copy, paste, draft are the verbs, not "wibble"/);
});

test("flow trigger writes the trigger picker's lines; a schedule needs its cron; --dry-run writes nothing", () => {
  const { root, ws } = desk();
  const dry = run(root, ["flow", "trigger", "publish", "schedule", "--schedule", "0 9 * * 1", "--timezone", "Australia/Sydney", "--dry-run"]);
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /\+ schedule: "0 9 \* \* 1"/);
  assert.equal(flowOf(ws), FLOW);
  const r = run(root, ["flow", "trigger", "publish", "schedule", "--schedule", "0 9 * * 1", "--timezone", "Australia/Sydney"]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(flowOf(ws), setFlowTrigger(FLOW, { trigger: "schedule", schedule: "0 9 * * 1", timezone: "Australia/Sydney" }));
  const back = run(root, ["flow", "trigger", "publish", "manual"]);
  assert.equal(back.status, 0, back.stderr);
  assert.equal(flowOf(ws), setFlowTrigger(flowOf(ws) === FLOW ? FLOW : setFlowTrigger(FLOW, { trigger: "schedule", schedule: "0 9 * * 1", timezone: "Australia/Sydney" }), { trigger: "manual" }));
  const missing = run(root, ["flow", "trigger", "publish", "schedule"]);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /needs its cron line/);
});

test("flow move is the board's drag: beside a group, or its own group after one", () => {
  const { root, ws } = desk();
  const beside = run(root, ["flow", "move", "publish", "--at", "editor", "--group", "2"]);
  assert.equal(beside.status, 0, beside.stdout + beside.stderr);
  assert.equal(flowOf(ws), reorderFlowSteps(FLOW, [[0], [1, 2]]));
  const own = run(root, ["flow", "move", "publish", "--at", "editor", "--after", "0"]);
  assert.equal(own.status, 0, own.stdout + own.stderr);
  assert.equal(flowOf(ws), reorderFlowSteps(reorderFlowSteps(FLOW, [[0], [1, 2]]), [[2], [0], [1]]));
  const both = run(root, ["flow", "move", "publish", "--at", "1", "--group", "1", "--after", "1"]);
  assert.equal(both.status, 1);
});

test("flow copy prints core's step markdown, and flow paste puts it into another flow", () => {
  const { root, ws } = desk();
  const copy = run(root, ["flow", "copy", "publish", "--at", "2"]);
  assert.equal(copy.status, 0, copy.stderr);
  assert.equal(copy.stdout, stepSource(FLOW, 1) + "\n");
  const digest = flowOf(ws, "digest");
  const paste = run(root, ["flow", "paste", "digest"], copy.stdout);
  assert.equal(paste.status, 0, paste.stdout + paste.stderr);
  assert.equal(flowOf(ws, "digest"), pasteSteps(digest, copy.stdout, { rail: 1 }).text);
  assert.match(flowOf(ws, "digest"), /2\. \[\[writer\]\] — draft it\n   retry: 1/);
  const junk = run(root, ["flow", "paste", "digest"], "hello\n");
  assert.equal(junk.status, 1);
  assert.match(junk.stderr, /not step markdown/);
});

// ------------------------------------------------------------ the same edits on a platform

test("flow set --to sends the rules panel's one PATCH { edits }, with the text it expects", async () => {
  const d = platformDesk();
  const s = await serve(d.routes);
  const r = await at(s.url, "flow", "set", "publish", "--to", "blog-desk", "--at", "2", "instruction=draft it twice", "retry={times: 1, effort: high}", "optional=true", "approve=true");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(writes(s), [
    {
      method: "PATCH",
      url: "/v1/projects/blog-desk/flows/publish",
      body: {
        edits: [
          { op: "optional", step: 1, on: true },
          { op: "approve", step: 1, on: true },
          { op: "options", step: 1, set: { retry: "{times: 1, effort: high}" } },
          { op: "instruction", step: 1, text: "draft it twice" },
        ],
        expect: sha(FLOW),
      },
    },
  ]);
});

test("flow trigger, move and paste --to send the dashboard's bodies", async () => {
  const d = platformDesk();
  const s = await serve(d.routes);
  const t = await at(s.url, "flow", "trigger", "publish", "webhook", "--to", "blog-desk");
  const m = await at(s.url, "flow", "move", "publish", "--to", "blog-desk", "--at", "1", "--after", "3");
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-paste-")), "steps.md");
  fs.writeFileSync(file, "1. [[editor]] — once more\n");
  const p = await at(s.url, "flow", "paste", "publish", "--to", "blog-desk", "--group", "2", "--file", file);
  s.close();
  for (const r of [t, m, p]) assert.equal(r.code, 0, r.out);
  assert.deepEqual(writes(s).map((w) => w.body), [
    { trigger: { trigger: "webhook" }, expect: sha(FLOW) },
    { groups: [[1], [2], [0]], expect: sha(FLOW) },
    { edit: { op: "paste", text: "1. [[editor]] — once more\n", at: { column: 1 } }, expect: sha(FLOW) },
  ]);
});

// ------------------------------------------------------------ Draft with AI

function draftPlatform() {
  return serve({
    "POST /v1/projects/blog-desk/flows/draft": () => ({
      ok: true,
      files: [
        { path: "flows/weekly.md", content: "---\nname: weekly\n---\n\n1. [[writer]] — write it\n", before: null, sha256: null },
        { path: "agents/writer/agent.md", content: agent("writer") + "Be brief.\n", before: agent("writer"), sha256: sha(agent("writer")) },
      ],
      issues: [{ where: "flows/weekly.md", message: "no evals", level: "warn" }],
      repaired: false,
      notes: "A weekly flow.",
      supply: "mock",
    }),
    "PUT /v1/projects/blog-desk/source": () => ({ ok: true }),
  });
}

test("flow draft shows the files and saves them only on --yes, each with ifMatch", async () => {
  const s = await draftPlatform();
  const pipe = await at(s.url, "flow", "draft", "a weekly digest", "--to", "blog-desk");
  const yes = await at(s.url, "flow", "draft", "a weekly digest", "--to", "blog-desk", "--yes", "--flow", "weekly");
  s.close();
  assert.equal(pipe.code, 1, "a draft paid for and not saved is not a success");
  assert.match(pipe.out, /A weekly flow\./);
  assert.match(pipe.out, /\+ 1\. \[\[writer\]\] — write it/);
  assert.match(pipe.out, /warn\s+flows\/weekly\.md\s+no evals/);
  assert.match(pipe.out, /the draft call was made[\s\S]*nothing saved — run it again with --yes/);
  assert.equal(yes.code, 0, yes.out);
  const w = writes(s);
  assert.deepEqual(w.filter((x) => x.method === "POST").map((x) => x.body), [{ description: "a weekly digest" }, { description: "a weekly digest", flow: "weekly" }]);
  assert.deepEqual(w.filter((x) => x.method === "PUT").map((x) => x.body), [
    { path: "flows/weekly.md", content: "---\nname: weekly\n---\n\n1. [[writer]] — write it\n", message: "drafted with AI: a weekly digest", ifMatch: null },
    { path: "agents/writer/agent.md", content: agent("writer") + "Be brief.\n", message: "drafted with AI: a weekly digest", ifMatch: sha(agent("writer")) },
  ]);
});

// ------------------------------------------------------------ History's restore

test("history restore puts one file back as a revision left it, with ifMatch, only on --yes", async () => {
  const now = "1. [[writer]] — now\n";
  const then = "1. [[writer]] — then\n";
  const s = await serve({
    "/v1/projects/blog-desk/history": (_b, q) => ({ id: q.get("id"), at: "2026-10-01T00:00:00Z", by: "matt", commit: "abcdef1234567890", files: [{ path: q.get("path"), before: "x", after: then, diff: [] }] }),
    "/v1/projects/blog-desk/source": (_b, q) => ({ path: q.get("path"), content: now, sha256: sha(now) }),
    "PUT /v1/projects/blog-desk/source": () => ({ ok: true, issues: [{ level: "error", rule: "flow/config", where: "flows/publish.md", message: "no agent named writer" }] }),
  });
  const pipe = await at(s.url, "history", "restore", "flows/publish.md", "--id", "r1", "--to", "blog-desk");
  const yes = await at(s.url, "history", "restore", "flows/publish.md", "--id", "r1", "--to", "blog-desk", "--yes");
  s.close();
  assert.equal(pipe.code, 1);
  assert.match(pipe.out, /needs a person/);
  assert.equal(yes.code, 0, yes.out);
  assert.match(yes.out, /- 1\. \[\[writer\]\] — now[\s\S]*\+ 1\. \[\[writer\]\] — then/);
  assert.match(yes.out, /does not pass today's checks: flows\/publish\.md — no agent named writer/, "a restore that fails today's checks says so (FOL-57)");
  assert.deepEqual(writes(s), [{ method: "PUT", url: "/v1/projects/blog-desk/source", body: { path: "flows/publish.md", content: then, message: "restored abcdef1 from Versions", ifMatch: sha(now) } }]);
  assert.equal(s.seen.find((x) => x.url.endsWith("/history"))!.query.get("path"), "flows/publish.md");
});

test("history --library lists a library file's versions, and restore writes one back with ifMatch", async () => {
  const now = "---\nname: aweger\n---\nnow\n";
  const then = "---\nname: aweger\n---\nthen\n";
  const s = await serve({
    "/v1/organization/tools/history": (_b, q) =>
      q.get("id")
        ? { id: q.get("id"), at: "2026-12-01T00:00:00Z", by: "matt", commit: null, files: [{ path: q.get("path"), before: "x", after: then, diff: [] }] }
        : { revisions: [{ id: "r-lib-1", at: "2026-12-01T00:00:00Z", by: "matt", message: "saved aweger", commit: null, paths: ["aweger/tool.md"] }] },
    "/v1/organization/tools": (_b, q) => ({ path: q.get("path"), content: now, sha256: sha(now) }),
    "PUT /v1/organization/tools": () => ({ ok: true }),
  });
  const list = await at(s.url, "history", "tools/aweger/tool.md", "--library");
  const yes = await at(s.url, "history", "restore", "tools/aweger/tool.md", "--library", "--id", "r-lib-1", "--yes");
  const bad = await at(s.url, "history", "nope/x.md", "--library");
  s.close();
  assert.equal(list.code, 0, list.out);
  assert.match(list.out, /r-lib-1[\s\S]*saved aweger[\s\S]*aweger\/tool\.md/);
  assert.equal(s.seen.find((x) => x.url === "/v1/organization/tools/history" && !x.query.get("id"))!.query.get("path"), "aweger/tool.md", "the path is on the shelf, as every library route takes it");
  assert.equal(yes.code, 0, yes.out);
  assert.deepEqual(writes(s), [{ method: "PUT", url: "/v1/organization/tools", body: { path: "aweger/tool.md", content: then, message: "restored r-lib-1 from Versions", ifMatch: sha(now) } }]);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /kind is skills \| tools/);
});

test("history restore --library refuses a version the history kept only as a size note", async () => {
  const s = await serve({
    "/v1/organization/tools/history": (_b, q) => ({ id: q.get("id"), at: "2026-12-01T00:00:00Z", by: "matt", commit: null, files: [{ path: q.get("path"), before: "x", after: "[300000 bytes — too large to keep inline]", diff: [] }] }),
    "/v1/organization/tools": () => ({ content: "now", sha256: "x" }),
  });
  const r = await at(s.url, "history", "restore", "tools/big/run.mjs", "--library", "--id", "r1", "--yes");
  s.close();
  assert.equal(r.code, 1);
  assert.match(r.out, /too large to keep whole/);
  assert.deepEqual(writes(s), [], "nothing written over the file");
});

// ------------------------------------------------------------ settings and account

test("schedule tick POSTs the tick and says what fired", async () => {
  const s = await serve({ "POST /v1/schedule": () => ({ ok: true, fired: ["blog-desk/publish"] }) });
  const r = await at(s.url, "schedule", "tick");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /fired blog-desk\/publish/);
  assert.deepEqual(writes(s).map((w) => w.url), ["/v1/schedule"]);
});

test("library ls / cat / put / rm go to /v1/organization/<kind>", async () => {
  const s = await serve({
    "/v1/organization/skills": (_b, q) => (q.get("path") ? { path: q.get("path"), content: "# house style\n" } : { kind: "skills", entries: [{ name: "house-style", description: "How we write." }] }),
    "/v1/organization/tools": () => ({ entries: [] }),
    "/v1/organization/knowledge": () => ({ entries: [] }),
    "/v1/organization/memory": () => ({ entries: [] }),
    "PUT /v1/organization/skills": () => ({ ok: true }),
    "DELETE /v1/organization/skills": () => ({ ok: true }),
  });
  const ls = await at(s.url, "library");
  const cat = await at(s.url, "library", "cat", "skills/house-style/SKILL.md");
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-lib-")), "SKILL.md");
  fs.writeFileSync(file, "# new\n");
  const put = await at(s.url, "library", "put", "skills/house-style/SKILL.md", "--file", file);
  const rmPipe = await at(s.url, "library", "rm", "skills/house-style");
  const rm = await at(s.url, "library", "rm", "skills/house-style", "--yes");
  const bad = await at(s.url, "library", "cat", "agents/x.md");
  s.close();
  assert.match(ls.out, /skills 1[\s\S]*house-style\s+How we write\./);
  assert.equal(cat.out.includes("# house style"), true, cat.out);
  assert.equal(put.code, 0, put.out);
  assert.equal(rmPipe.code, 1);
  assert.equal(rm.code, 0, rm.out);
  assert.equal(bad.code, 1);
  assert.deepEqual(writes(s), [
    { method: "PUT", url: "/v1/organization/skills", body: { path: "house-style/SKILL.md", content: "# new\n" } },
    { method: "DELETE", url: "/v1/organization/skills", body: { path: "house-style" } },
  ]);
});

test("secrets clients ls / add / rm, and connect --client runs the consent from a saved client", async () => {
  let connected: string | null = null;
  const s = await serve({
    "/v1/oauth/clients": () => ({ clients: [{ name: "gmail", authorize_url: "https://accounts.google.com/o/oauth2/v2/auth", client_id: "id-1", scopes: "mail" }] }),
    "POST /v1/oauth/clients": () => ({ ok: true, name: "gmail" }),
    "POST /v1/oauth/discover": () => ({ config: { authorize_url: "https://accounts.google.com/o/oauth2/v2/auth", token_url: "https://oauth2.googleapis.com/token", metadata_url: "https://accounts.google.com/.well-known/openid-configuration" } }),
    "DELETE /v1/oauth/clients": () => ({ ok: true }),
    "POST /v1/oauth/start": () => {
      connected = "2026-10-02T00:00:00Z";
      return { ok: true, url: "https://accounts.google.com/consent?x=1" };
    },
    "/v1/oauth/connections": () => ({ connections: connected ? [{ name: "GMAIL", workspace: null, connectedAt: connected }] : [] }),
  });
  const ls = await at(s.url, "secrets", "clients");
  const add = await at(s.url, "secrets", "clients", "add", "gmail", "--provider", "google", "--client-id", "id-1", "--client-secret", "shh", "--scopes", "mail");
  const rm = await at(s.url, "secrets", "clients", "rm", "gmail", "--yes");
  const c = await cli(["connect", "GMAIL", "--client", "gmail", "--url", s.url, "--token", "k"], { env: { FOLDRUN_CONNECT_POLL_MS: "10" } });
  s.close();
  assert.match(ls.out, /gmail\s+accounts\.google\.com · id-1 · mail/);
  assert.doesNotMatch(ls.out, /shh/);
  for (const r of [add, rm, c]) assert.equal(r.code, 0, r.out);
  assert.match(c.out, /https:\/\/accounts\.google\.com\/consent\?x=1[\s\S]*GMAIL connected/);
  // The preset has an issuer, so add reads its metadata first (core 82); that read writes nothing.
  const w = writes(s).filter((x) => x.url !== "/v1/oauth/discover");
  assert.equal(w[0].body.name, "gmail");
  assert.equal(w[0].body.config.client_secret, "shh");
  assert.equal(w[0].body.config.token_url, "https://oauth2.googleapis.com/token");
  assert.deepEqual(w.slice(1), [
    { method: "DELETE", url: "/v1/oauth/clients", body: { client: "gmail" } },
    { method: "POST", url: "/v1/oauth/start", body: { client: "gmail", secret: "GMAIL" } },
  ]);
});

test("secrets clients add: the provider's own URLs and --authorize-param, no preset needed; --provider still works", async () => {
  const s = await serve({
    "POST /v1/oauth/clients": () => ({ ok: true, name: "crm" }),
    "POST /v1/oauth/discover": () => ({ config: { authorize_url: "https://accounts.google.com/o/oauth2/v2/auth", token_url: "https://oauth2.googleapis.com/token", metadata_url: "https://accounts.google.com/.well-known/openid-configuration" } }),
  });
  const add = await at(s.url, "secrets", "clients", "add", "crm", "--authorize-url", "https://auth.example.com/authorize", "--token-url", "https://auth.example.com/token",
    "--client-id", "id-2", "--client-secret", "shh", "--scopes", "read", "--authorize-param", "access_type=offline", "--authorize-param", "prompt=consent");
  const bad = await at(s.url, "secrets", "clients", "add", "crm2", "--authorize-url", "https://auth.example.com/authorize", "--token-url", "https://auth.example.com/token",
    "--client-id", "id-2", "--client-secret", "shh", "--authorize-param", "novalue");
  const old = await at(s.url, "secrets", "clients", "add", "crm3", "--provider", "google", "--client-id", "id-3", "--client-secret", "shh");
  s.close();
  assert.equal(add.code, 0, add.out);
  const w = writes(s).filter((x) => x.url !== "/v1/oauth/discover");
  assert.deepEqual(w[0].body.config.authorize_extra, { access_type: "offline", prompt: "consent" });
  assert.equal(w[0].body.config.authorize_url, "https://auth.example.com/authorize");
  assert.notEqual(bad.code, 0);
  assert.match(bad.out, /--authorize-param takes name=value/);
  assert.equal(old.code, 0, old.out);
  assert.equal(w[1].body.config.token_url, "https://oauth2.googleapis.com/token");
});

test("connect --client --scopes asks for this connection's own scopes from a saved client", async () => {
  let connected: string | null = null;
  const s = await serve({
    "POST /v1/oauth/start": () => {
      connected = "2026-10-22T00:00:00Z";
      return { ok: true, url: "https://accounts.google.com/consent?x=2" };
    },
    "/v1/oauth/connections": () => ({ connections: connected ? [{ name: "GSC_OAUTH", workspace: "blog-desk", connectedAt: connected }] : [] }),
  });
  const c = await cli(["connect", "GSC_OAUTH", "--client", "google", "--scopes", "https://www.googleapis.com/auth/webmasters.readonly", "--to", "blog-desk", "--url", s.url, "--token", "k"], { env: { FOLDRUN_CONNECT_POLL_MS: "10" } });
  s.close();
  assert.equal(c.code, 0, c.out);
  assert.deepEqual(writes(s), [
    { method: "POST", url: "/v1/oauth/start", body: { client: "google", secret: "GSC_OAUTH", project: "blog-desk", scopes: "https://www.googleapis.com/auth/webmasters.readonly" } },
  ]);
});

test("connect --mcp: the platform saves the app from the server's URL, then the consent runs from it (FOL-677)", async () => {
  let connected: string | null = null;
  let starts = 0;
  const s = await serve({
    "POST /v1/oauth/clients": () => ({ ok: true, name: "mcp-linear-app", resource: "https://mcp.linear.app/mcp", issuer: "https://mcp.linear.app", scopes: "read", registration: "dynamic", resource_name: "Linear" }),
    "POST /v1/oauth/start": () => {
      connected = `2026-12-02T00:00:0${++starts}Z`; // each consent lands anew
      return { ok: true, url: "https://mcp.linear.app/authorize?x=1", handoff: true };
    },
    "/v1/oauth/connections": () => ({ connections: connected ? [{ name: "LINEAR", workspace: "desk", connectedAt: connected }, { name: "LINEAR", workspace: null, connectedAt: connected }] : [] }),
  });
  const c = await cli(["connect", "LINEAR", "--mcp", "https://mcp.linear.app/mcp", "--to", "desk", "--url", s.url, "--token", "k", "--no-browser"], { env: { FOLDRUN_CONNECT_POLL_MS: "10" } });
  const byHand = await cli(["connect", "LINEAR", "--mcp", "https://mcp.example.com/mcp", "--client-id", "cid", "--scopes", "issues:read", "--url", s.url, "--token", "k", "--no-browser"], { env: { FOLDRUN_CONNECT_POLL_MS: "10" } });
  const secret = await cli(["connect", "LINEAR", "--mcp", "https://mcp.example.com/mcp", "--client-id", "cid", "--client-secret", "shh", "--url", s.url, "--token", "k"]);
  const bad = await cli(["connect", "linear", "--mcp", "https://mcp.example.com/mcp", "--url", s.url, "--token", "k"]);
  const both = await cli(["connect", "LINEAR", "--mcp", "https://mcp.example.com/mcp", "--client", "x", "--url", s.url, "--token", "k"]);
  s.close();
  assert.equal(c.code, 0, c.out);
  assert.match(c.out, /saved mcp-linear-app for Linear/);
  assert.match(c.out, /Authorization: Bearer \$\{LINEAR\}/);
  assert.match(c.out, /LINEAR connected/);
  const w = writes(s);
  assert.deepEqual(w.slice(0, 2), [
    { method: "POST", url: "/v1/oauth/clients", body: { mcp: "https://mcp.linear.app/mcp" } },
    { method: "POST", url: "/v1/oauth/start", body: { client: "mcp-linear-app", secret: "LINEAR", project: "desk" } },
  ]);
  assert.equal(byHand.code, 0, byHand.out);
  // The scopes the consent asks for are the ones registered (Codex, FOL-677).
  assert.deepEqual(w[2], { method: "POST", url: "/v1/oauth/clients", body: { mcp: "https://mcp.example.com/mcp", client_id: "cid", scopes: "issues:read" } });
  assert.deepEqual(w[3]!.body, { client: "mcp-linear-app", secret: "LINEAR", scopes: "issues:read" });
  assert.notEqual(secret.code, 0, "a typed client secret never goes with --mcp");
  assert.match(secret.out, /--client-secret does not go with --mcp/);
  assert.equal(w.length, 4, "the refused one sent nothing");
  assert.notEqual(bad.code, 0);
  assert.match(bad.out, /UPPER_SNAKE_CASE/);
  assert.notEqual(both.code, 0);
  assert.match(both.out, /leave out --client/);
});

test("secrets set --kind stores each shape the Connections form stores", async () => {
  const s = await serve({ "PUT /v1/secrets": () => ({ ok: true }) });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-kinds-"));
  fs.writeFileSync(path.join(dir, "cert.pem"), "PEM\n");
  fs.writeFileSync(path.join(dir, "id_ed25519"), "KEY\n");
  fs.writeFileSync(path.join(dir, "sa.json"), JSON.stringify({ client_email: "bot@x.iam", private_key: "PK", token_uri: "https://oauth2.googleapis.com/token" }));
  const base = ["--to", "blog-desk"];
  const rs = [
    await at(s.url, "secrets", "set", "CERT", "--kind", "file", "--file", path.join(dir, "cert.pem"), ...base),
    await at(s.url, "secrets", "set", "BOX", "--kind", "ssh", "--host", "box.example.com", "--user", "deploy", "--port", "2222", "--key-file", path.join(dir, "id_ed25519"), ...base),
    await at(s.url, "secrets", "set", "CRM", "--kind", "api", "--base-url", "https://crm.example.com", "--header", "Authorization: Bearer x", "--header", "X-Org: 7", ...base),
    await at(s.url, "secrets", "set", "SA", "--kind", "service-account", "--file", path.join(dir, "sa.json"), "--scopes", "drive", ...base),
    await at(s.url, "secrets", "set", "APP", "--kind", "m2m", "--token-url", "https://id.example.com/token", "--client-id", "c1", "--client-secret", "s1", "--scopes", "read", ...base),
  ];
  const bad = await at(s.url, "secrets", "set", "X", "--kind", "pgp", ...base);
  s.close();
  for (const r of rs) assert.equal(r.code, 0, r.out);
  assert.equal(bad.code, 1);
  assert.deepEqual(writes(s).map((w) => w.body), [
    { name: "CERT", file: "PEM\n", project: "blog-desk" },
    { name: "BOX", ssh: { host: "box.example.com", user: "deploy", port: 2222, private_key: "KEY\n" }, project: "blog-desk" },
    { name: "CRM", api: { base_url: "https://crm.example.com", headers: { Authorization: "Bearer x", "X-Org": "7" } }, project: "blog-desk" },
    { name: "SA", service_account: { token_url: "https://oauth2.googleapis.com/token", issuer: "bot@x.iam", private_key: "PK", scope: "drive" }, project: "blog-desk" },
    { name: "APP", oauth2: { token_url: "https://id.example.com/token", client_id: "c1", client_secret: "s1", grant_type: "client_credentials", extra: { scope: "read" } }, project: "blog-desk" },
  ]);
});

test("secrets set --kind: Basic from a username and password, and a service account acting as a user", async () => {
  const s = await serve({ "PUT /v1/secrets": () => ({ ok: true }) });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-kinds2-"));
  fs.writeFileSync(path.join(dir, "sa.json"), JSON.stringify({ client_email: "bot@x.iam", private_key: "PK", token_uri: "https://oauth2.googleapis.com/token" }));
  fs.writeFileSync(path.join(dir, "c.pem"), "CERT\n");
  fs.writeFileSync(path.join(dir, "k.pem"), "KEY\n");
  const rs = [
    await at(s.url, "secrets", "set", "LEGACY", "--kind", "api", "--base-url", "https://old.example.com", "--basic-user", "svc", "--basic-password", "pa:ss", "--to", "desk"),
    await at(s.url, "secrets", "set", "SA_ANA", "--kind", "service-account", "--file", path.join(dir, "sa.json"), "--scopes", "drive", "--subject", "ana@acme.test", "--to", "desk"),
    await at(s.url, "secrets", "set", "BANK_CERT", "--kind", "client-cert", "--cert-file", path.join(dir, "c.pem"), "--key-file", path.join(dir, "k.pem"), "--export", "--to", "desk"),
  ];
  s.close();
  for (const r of rs) assert.equal(r.code, 0, r.out);
  assert.deepEqual(writes(s).map((w) => w.body), [
    { name: "LEGACY", api: { base_url: "https://old.example.com", headers: {}, basic: { username: "svc", password: "pa:ss" } }, project: "desk" },
    { name: "SA_ANA", service_account: { token_url: "https://oauth2.googleapis.com/token", issuer: "bot@x.iam", private_key: "PK", scope: "drive", subject: "ana@acme.test" }, project: "desk" },
    { name: "BANK_CERT", client_cert: { cert: "CERT\n", key: "KEY\n", export: true }, project: "desk" },
  ]);
});

test("billing plans / plan / cancel / resume / limit / top-up / card — the foldrun subscription (23 Nov 2026)", async () => {
  let plan: any = { plan: "pro", nextPlan: null, status: "active", periodStart: "2026-11-20T00:00:00Z", periodEnd: "2026-12-20T00:00:00Z", priceUsd: 20, renew: true, extraUsage: false, extraUsageCapUsd: null };
  const offer = () => ({
    prices: { pro: 20, max: 100 }, available: { pro: true, max: true }, plan, balanceUsd: 42,
    allowance: { windows: [{ name: "month", usedPct: 12, resetsAt: "2026-12-20T00:00:00Z" }, { name: "week", usedPct: 40, resetsAt: "2026-11-27T00:00:00Z" }], extraUsage: plan.extraUsage, room: true, freeAt: null },
    entitlement: { kind: "active", plan: plan.plan, source: "subscription", paidThrough: plan.periodEnd, renews: plan.renew },
    extraUsage: { on: plan.extraUsage, capUsd: plan.extraUsageCapUsd, spentUsd: 1.5, heldUsd: 0.25, periodStart: plan.periodStart, periodEnd: plan.periodEnd },
  });
  const s = await serve({
    "GET /v1/billing/coding-plan": offer,
    "POST /v1/billing/coding-plan": (b) => {
      const want = JSON.parse(b).plan;
      plan = want === plan.plan ? { ...plan, renew: true } : { ...plan, plan: want };
      return { plan, chargedUsd: want === "max" ? 53.33 : 0 };
    },
    "DELETE /v1/billing/coding-plan": () => ((plan = { ...plan, renew: false }), { plan }),
    "PATCH /v1/billing/coding-plan": (b) => {
      const j = JSON.parse(b);
      plan = { ...plan, ...(j.extraUsageCapUsd !== undefined ? { extraUsageCapUsd: j.extraUsageCapUsd } : {}) };
      return { plan, allowance: offer().allowance, extraUsage: offer().extraUsage };
    },
    "GET /v1/billing/wallet": () => ({ balanceUsd: 42, stripe: true }),
    "POST /v1/billing/checkout": () => ({ ok: true, url: "https://checkout.stripe.com/c/1" }),
    "POST /v1/billing/card": () => failing(403, { error: "forbidden: billing:manage" }),
  });
  const plans = await at(s.url, "billing", "plans");
  const pipe = await at(s.url, "billing", "plan", "max");
  const up = await at(s.url, "billing", "plan", "max", "--yes");
  // An old platform plan (Starter is a size of the subscription since 27 Nov 2026).
  const old = await at(s.url, "billing", "plan", "scale", "--yes");
  const cancel = await at(s.url, "billing", "plan", "cancel", "--yes");
  const resume = await at(s.url, "billing", "plan", "resume", "--yes");
  const asked = await at(s.url, "billing", "limit", "30");
  const limit = await at(s.url, "billing", "limit", "30", "--yes");
  const nolimit = await at(s.url, "billing", "limit", "none", "--yes");
  const bad = await at(s.url, "billing", "limit");
  const typo = await at(s.url, "billing", "limit", "of", "--yes");
  const cents = await at(s.url, "billing", "limit", "1e3", "--yes");
  const top = await at(s.url, "billing", "top-up", "50");
  const card = await at(s.url, "billing", "card");
  s.close();
  assert.equal(plans.code, 0, plans.out);
  assert.match(plans.out, /● Pro\s+\$20\/30 days[\s\S]*○ Max\s+\$100\/30 days/);
  assert.match(plans.out, /renews 2026-12-20/);
  assert.match(plans.out, /this month\s+12% used[\s\S]*this week\s+40% used/);
  assert.match(plans.out, /wallet\s+· no limit beyond the balance/);
  assert.equal(pipe.code, 1, "no terminal and no --yes: nothing bought");
  for (const r of [up, cancel, resume, limit, nolimit, top]) assert.equal(r.code, 0, r.out);
  assert.match(up.out, /on Max — \$53\.33 from your balance/);
  assert.equal(old.code, 1);
  assert.match(old.out, /not sold any more[\s\S]*foldrun billing plan starter[\s\S]*plan pro/);
  assert.match(cancel.out, /stops on 2026-12-20/);
  assert.match(limit.out, /wallet up to \$30\.00 a period/);
  assert.match(nolimit.out, /no limit beyond the balance/);
  assert.equal(bad.code, 1);
  assert.equal(asked.code, 1, "changing a limit asks first; no terminal and no --yes: nothing changed");
  for (const r of [typo, cents]) assert.equal(r.code, 1, r.out);
  assert.match(top.out, /https:\/\/checkout\.stripe\.com\/c\/1/);
  assert.equal(card.code, 1);
  assert.match(card.out, /is the organization owner's, signed in to the dashboard — a key cannot change billing\. Open http.*\/dashboard\/billing\/plans/);
  assert.deepEqual(writes(s).map((w) => [w.method, w.url, w.body]), [
    ["POST", "/v1/billing/coding-plan", { plan: "max", maxUsd: 100, period: "2026-12-20T00:00:00Z", from: "pro" }],
    ["DELETE", "/v1/billing/coding-plan", null],
    ["POST", "/v1/billing/coding-plan", { plan: "max", resume: true, period: "2026-12-20T00:00:00Z", from: "max" }],
    ["PATCH", "/v1/billing/coding-plan", { extraUsageCapUsd: 30 }],
    ["PATCH", "/v1/billing/coding-plan", { extraUsageCapUsd: null }],
    ["POST", "/v1/billing/checkout", { usd: 50 }],
    ["POST", "/v1/billing/card", {}],
  ]);
});

test("setting a limit needs a plan or a wallet payment (FOL-385)", async () => {
  const s = await serve({
    "GET /v1/billing/coding-plan": () => ({ prices: { pro: 20, max: 100 }, available: { pro: true, max: true }, plan: null, balanceUsd: 5, allowance: null, entitlement: { kind: "none" }, extraUsage: null }),
    "PATCH /v1/billing/coding-plan": () => failing(409, { error: "this account has no plan" }),
  });
  const payg = await at(s.url, "billing", "limit", "30", "--yes");
  s.close();
  assert.equal(payg.code, 1);
  assert.match(payg.out, /this account has no plan/);
  assert.deepEqual(writes(s).map((w) => [w.method, w.url, w.body]), [["PATCH", "/v1/billing/coding-plan", { extraUsageCapUsd: 30 }]]);
});

test("billing against a platform older than 23 Nov 2026: a limit, a resume or a change it would read differently is not sent", async () => {
  const s = await serve({
    "GET /v1/billing/coding-plan": () => ({ prices: { pro: 20, max: 100 }, available: { pro: true, max: true }, balanceUsd: 5, allowance: null, plan: { plan: "pro", status: "active", periodEnd: "2026-12-20T00:00:00Z", renew: false } }),
  });
  const payg = await at(s.url, "billing", "limit", "30", "--yes");
  const resume = await at(s.url, "billing", "plan", "resume", "--yes");
  s.close();
  for (const r of [payg, resume]) {
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /older than this CLI/);
  }
  assert.deepEqual(writes(s), []);
});

test("api version shows the pin and limits; pin and unpin PATCH /v1/organization/api", async () => {
  const facts = (pinned: string | null) => ({
    version: { current: "2026-10-01", pinned, effective: pinned ?? "2026-10-01", supported: ["2026-09-25", "2026-10-01"], supportMonths: 12 },
    limits: { plan: "free", windowSeconds: 60, perCredential: { read: 300, write: 60 }, perAccount: { read: 900, write: 180 } },
  });
  const s = await serve({ "GET /v1/organization/api": () => facts(null), "PATCH /v1/organization/api": (b) => facts(JSON.parse(b).version) });
  const show = await at(s.url, "api", "version");
  const pin = await at(s.url, "api", "version", "pin", "2026-09-25");
  const unpin = await at(s.url, "api", "version", "unpin");
  const bad = await at(s.url, "api", "version", "pin", "soon");
  s.close();
  assert.match(show.out, /API version\s+2026-10-01\s+current — not pinned/);
  assert.match(show.out, /per key 300 reads \/ 60 writes/);
  assert.match(pin.out, /now get 2026-09-25[\s\S]*pinned \(current is 2026-10-01\)/);
  assert.equal(bad.code, 1);
  assert.deepEqual(writes(s).map((w) => w.body), [{ version: "2026-09-25" }, { version: null }]);
  assert.equal(unpin.code, 0, unpin.out);
});

test("api version shows the last 30 days by version, and a deprecated route with who calls it and when it stops", async () => {
  const base = {
    version: { current: "2026-10-01", pinned: null, effective: "2026-10-01", supported: ["2026-10-01"], supportMonths: 12 },
    limits: { plan: "free", windowSeconds: 60, perCredential: { read: 300, write: 60 }, perAccount: { read: 900, write: 180 } },
  };
  const usage = {
    days: 30,
    versions: [{ version: "2026-10-01", requests: 412, lastSeen: "2026-10-13T09:00:00Z" }],
    deprecated: [{ route: "DELETE /api/old", requests: 7, lastSeen: "2026-10-12T22:00:00Z", deprecatedAt: "2026-09-01", sunsetAt: "2027-03-01T00:00:00Z", link: "https://docs.foldrun.io/api-usage", callers: [{ credential: 'key "ci" (fr_ab12cd34ef…)', requests: 7, lastSeen: "2026-10-12T22:00:00Z" }] }],
  };
  const s = await serve({ "GET /v1/organization/api": () => ({ ...base, usage }) });
  const r = await at(s.url, "api", "version");
  s.close();
  assert.match(r.out, /your use\s+last 30 days: 2026-10-01 412 \(last 2026-10-13\)/);
  assert.match(r.out, /deprecated\s+DELETE \/api\/old — 7 requests, last 2026-10-12; stops answering 2027-03-01 · https:\/\/docs\.foldrun\.io\/api-usage/);
  assert.match(r.out, /key "ci" \(fr_ab12cd34ef…\): 7, last 2026-10-12/);
  const quiet = await serve({ "GET /v1/organization/api": () => ({ ...base, usage: { days: 30, versions: [], deprecated: [] } }) });
  const q = await at(quiet.url, "api", "version");
  quiet.close();
  assert.match(q.out, /no API requests in the last 30 days/);
  const old = await serve({ "GET /v1/organization/api": () => base });
  const o = await at(old.url, "api", "version");
  old.close();
  assert.doesNotMatch(o.out, /your use/, "an older platform sends no usage; nothing is said about it");
});

test("preferences shows and sets the theme", async () => {
  const s = await serve({ "GET /v1/me/preferences": () => ({ theme: "system" }), "PATCH /v1/me/preferences": (b) => ({ theme: JSON.parse(b).theme }) });
  const show = await at(s.url, "preferences");
  const set = await at(s.url, "preferences", "set", "theme", "dark");
  const bad = await at(s.url, "preferences", "set", "theme", "blue");
  s.close();
  assert.match(show.out, /theme\s+system — follows the device/);
  assert.match(set.out, /theme dark/);
  assert.equal(bad.code, 1);
  assert.deepEqual(writes(s).map((w) => w.body), [{ theme: "dark" }]);
});

test("changelog prints the notes written for customers, never a commit subject; find prints ranked hits", async () => {
  const s = await serve({
    "/v1/changelog": (_b, q) => ({ version: "v2026.10.02.1", limit: q.get("limit"), notes: [{ id: "2026-10-02-paste", date: "2026-10-02", kind: "new", title: "Copy and paste steps", text: "Copy a step in one flow and paste it in another.", link: "flows" }], releases: [{ version: "v2026.10.02.1", released_at: "2026-10-02T00:00:00Z", previous: null, components: {}, notes: { features: [{ subject: "canvas paste" }], fixes: ["a fix"], docs: [], other: [] } }] }),
    "/v1/organization/search": (_b, q) => ({ hits: q.get("q") === "digest" ? [{ kind: "flow", title: "digest", subtitle: "schedule · 0 9 * * 1", workspace: "blog-desk", href: "/x" }, { kind: "run", title: "run-9", subtitle: "digest — good", workspace: "blog-desk", status: "completed", href: "/y" }] : [] }),
  });
  const cl = await at(s.url, "changelog", "--limit", "3");
  const f = await at(s.url, "find", "digest");
  const none = await at(s.url, "find", "zzz");
  s.close();
  assert.match(cl.out, /Copy and paste steps\s+new · 2026-10-02\n\s+Copy a step in one flow and paste it in another\.[\s\S]*runs v2026\.10\.02\.1/);
  assert.doesNotMatch(cl.out, /canvas paste|a fix/, "a release's lines were commit subjects on older platforms");
  assert.equal(s.seen.find((x) => x.url === "/v1/changelog")!.query.get("limit"), "3");
  assert.match(f.out, /flow\s+digest\s+blog-desk · schedule/);
  assert.match(f.out, /run\s+run-9 completed/);
  assert.match(none.out, /nothing matches "zzz"/);
});

test("find on a platform from before FOL-518: /v1/organization/search answers 404, the old /v1/search is asked", async () => {
  const s = await serve({ "/v1/search": () => ({ hits: [{ kind: "flow", title: "digest", subtitle: "manual", workspace: "blog-desk", href: "/x" }] }) });
  const f = await at(s.url, "find", "digest");
  s.close();
  assert.equal(f.code, 0, f.out);
  assert.match(f.out, /flow\s+digest/);
  assert.deepEqual(s.seen.map((x) => x.url), ["/v1/organization/search", "/v1/version", "/v1/search"]);
});

test("changelog says the API's version, breaking changes by version, deprecations; quiet when none", async () => {
  const api = {
    current: "2027-01-15",
    supportMonths: 12,
    versions: [{ version: "2027-01-15", changes: ["runs: finishedAt is endedAt"] }, { version: "2026-10-01", changes: [] }],
    deprecations: [{ route: "DELETE /api/old", deprecatedAt: "2026-11-01", sunsetAt: "2027-05-01", link: "https://docs.foldrun.io/api-usage" }],
  };
  const s = await serve({ "/v1/changelog": () => ({ version: "v2026.10.02.1", api, releases: [] }) });
  const cl = await at(s.url, "changelog");
  s.close();
  assert.match(cl.out, /API 2027-01-15[\s\S]*12 months[\s\S]*breaking changes[\s\S]*2027-01-15\s+runs: finishedAt is endedAt/);
  assert.match(cl.out, /deprecated[\s\S]*DELETE \/api\/old — since 2026-11-01, stops answering 2027-05-01/);
  const quiet = await serve({ "/v1/changelog": () => ({ version: "v1", api: { current: "2026-10-01", supportMonths: 12, versions: [{ version: "2026-10-01", changes: [] }], deprecations: [] }, releases: [] }) });
  const q = await at(quiet.url, "changelog");
  quiet.close();
  assert.match(q.out, /nothing new to show yet[\s\S]*API 2026-10-01[\s\S]*nothing existing code would break on, and nothing deprecated/);
});

test("projects demo POSTs { demo: true }", async () => {
  const s = await serve({ "POST /v1/projects": () => ({ ok: true, name: "demo-pipeline", agents: 4, flows: 1 }) });
  const r = await at(s.url, "projects", "demo");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /demo-pipeline[\s\S]*4 agents, 1 flow/);
  assert.deepEqual(writes(s).map((w) => w.body), [{ demo: true }]);
});

// Exercise both real entry points with an in-memory transport. The fixture only
// returns sequence metadata, never the input or the holder's credentials.
test("report live --control chooses a session, takes explicitly, drives once and releases on every exit", async () => {
  const shim = `
    let stream, client, inputs = 0, releasing = false, claiming = false, retryAt = 0;
    const page = {sessionId:"s1",generation:1,pageEpoch:3,frameId:"f",jpeg:"AQ=="};
    const state = {sessionId:"s1",generation:1,epoch:4,state:"idle",warning:"Shared page",creditsPerSec:0.1,remainingSec:60,maxAdditionalCredits:6};
    globalThis.fetch = async (url, init) => {
      const {pathname:p, searchParams:q} = new URL(url);
      const data = JSON.parse(init.body || "{}");
      const h = new Headers(init.headers);
      if (process.env.MODE === "replace" && p.endsWith("/live")) {
        init.signal.addEventListener("abort", () => console.error("download cancelled"));
        stream.enqueue(new TextEncoder().encode("event: frame\\ndata: "+JSON.stringify(page)+"\\n\\n"));
        return new Promise(() => {});
      }
      if (["large","mismatch"].includes(process.env.MODE)) {
        Object.assign(page, {jpeg:null, engine:"chromium", browser:{engine:"chromium",version:"153",fallbackReason:"missing"}, digest:"launch-and-pixels", jpegDigest:process.env.MODE === "mismatch" ? "bad" : "4bf5122f344554c5"});
        if (p.endsWith("/live") && q.get("sessionId") === "s1") return new Response(Uint8Array.of(1),
          {headers:{"X-Foldrun-Live-Session":"s1","X-Foldrun-Live-Generation":"1"}});
      }
      if (p.endsWith("/live/stream")) return new Response(new ReadableStream({start(c) {
        stream = c;
        if (process.env.MODE === "replace") c.enqueue(new TextEncoder().encode("event: frame\\ndata: "+JSON.stringify({...page,jpeg:null,digest:"old"})+"\\n\\n"));
        if (process.env.MODE === "epoch") c.enqueue(new TextEncoder().encode("event: control\\ndata: "+JSON.stringify({...state,epoch:8})+"\\n\\n"));
        if (process.env.MODE !== "replace") c.enqueue(new TextEncoder().encode("event: frame\\ndata: "+JSON.stringify(page)+"\\n\\n"));
        if (process.env.MODE === "large") c.enqueue(new TextEncoder().encode("event: refresh\\ndata: "+JSON.stringify({
          sessionId:page.sessionId, generation:page.generation, digest:page.digest, pageEpoch:3, frameId:"f"
        })+"\\n\\n"));
      }}), {headers:{"content-type":"text/event-stream"}});
      if (p.endsWith("/live/control") && !init.body) {
        client = q.get("clientId");
        if (claiming) {
          claiming = false;
          return Response.json({control:{...state,epoch:5,state:"held",mine:true,controlId:"private-id"}});
        }
        if (releasing && !retryAt) {
          if (process.env.MODE === "forbidden") {
            retryAt = 1;
            return Response.json({error:"Status access denied"}, {status:403});
          }
          if (process.env.MODE === "confirm") {
            retryAt = performance.now() + 980;
            return Response.json({}, {status:429,headers:{"Retry-After":"1"}});
          }
        }
        if (performance.now() < retryAt) console.error("polled too early");
        if (releasing) return Response.json({control:{sessionId:"s1",generation:1,epoch:process.env.MODE === "wrongRelease" ? 7 : 6,state:"idle",inputs}});
        return Response.json(!q.has("sessionId") ? {sessions:[state,{...state,sessionId:"s2"}]} : {control:inputs ? {...state,epoch:5,state:"held",mine:true,outcome:process.env.MODE === "unknown" ? "outcome_unknown" : "applied",lastAck:1,nextSeq:2} : state});
      }
      if (p.endsWith("/runs/r") && process.env.MODE === "lookup") return new Response(null, {status:503});
      if (p.endsWith("/runs/r")) return Response.json({agents:["ask","releaseLost","wrongRelease"].includes(process.env.MODE) ? [{questions:[{id:"q1",browser:{sessionId:"s1",generation:1}}]}] : []});
      if (p.endsWith("/answer") && data.handback && data.question === "q1" && !data.clientId && !data.controlId && !data.epoch && !data.answer) return Response.json({ok:true});
      if (!client || client !== data.clientId || data.sessionId !== "s1" || data.generation !== 1 || h.has("idempotency-key") !== ["take","release"].includes(data.action)) throw Error();
      if (data.action === "take" && data.acknowledged && data.epoch === (process.env.MODE === "epoch" ? 8 : 4)) {
        if (process.env.MODE === "overtaken") {
          stream.enqueue(new TextEncoder().encode("event: control\\ndata: "+JSON.stringify({...state,epoch:6})+"\\n\\n"));
          await new Promise(resolve => setTimeout(resolve, 30));
        }
        if (process.env.MODE === "lost") setTimeout(()=>stream.close(), 30);
        claiming = ["claim","cancel","takeLost"].includes(process.env.MODE);
        if (process.env.MODE === "takeLost") throw Error("response lost");
        if (process.env.MODE === "cancel") setTimeout(()=>stream.close(), 30);
        return Response.json({control:{...state,state:claiming ? "claiming" : "held",epoch:process.env.MODE === "epoch" ? 9 : 5,controlId:"private-id",mine:true}});
      }
      if (data.epoch !== (process.env.MODE === "epoch" ? 9 : 5) || data.controlId !== "private-id") throw Error();
      if (p.endsWith("/live/input") && data.firstSeq === 1 && data.frameId === "f" && data.pageEpoch === 3 && data.events[0].text === "خصوصی") {
        inputs++;
        if (process.env.MODE === "unknown") stream.enqueue(new TextEncoder().encode("event: frame\\ndata: "+JSON.stringify({...page,frameId:"newer"})+"\\n\\n"));
        return Response.json({input:{batchId:"batch",accepted:1,status:"queued"}});
      }
      if (data.action === "release" && ["releaseLost","wrongRelease"].includes(process.env.MODE)) {
        releasing = true;
        throw Error("reply lost");
      }
      if (data.action === "release" && ["confirm","forbidden"].includes(process.env.MODE)) {
        releasing = true;
        return Response.json({control:{...state,epoch:6,state:"releasing"}});
      }
      if (data.action === "release") return Response.json({control:{sessionId:"s1",generation:1,epoch:data.epoch+1,state:data.mode === "discard" ? "closed" : "idle",inputs}});
      throw Error();
    };`;
  const input = '{"action":"input","pageEpoch":3,"frameId":"f","events":[{"type":"text","text":"خصوصی"}]}\n';
  for (const mode of ["forbidden", "overtaken", "replace", "wrongRelease", "releaseLost", "ambiguous", "claim", "large", "mismatch", "lookup", "takeLost", "cancel", "ask", "epoch", "confirm", "handback", "discard", "eof", "invalid", "lost", "signal", "unknown"]) {
    const bin = mode === "handback" ? path.join(ROOT, "bin/koder.mjs") : CLI;
    const p = spawn(process.execPath, ["--import", "data:text/javascript," + encodeURIComponent(shim), bin, "report", "r", "live", "--control", "--url", "https://example.org", "--token", "k", "--to", "desk", ...(mode === "ambiguous" ? [] : ["--session", "s1"])], { env: { ...ENV, MODE: mode }, timeout: 8000 });
    let out = "", err = "", sent = false;
    p.stderr.on("data", b => err += b);
    p.stdout.on("data", b => {
      out += b;
      if (mode === "signal" && !sent && out.includes('"state":"held"')) { sent = true; p.kill("SIGINT"); }
    });
    if (mode === "large" || mode === "mismatch" || mode === "replace") {
      p.stdout.on("data", () => {
        if (!sent && out.includes('"jpeg":"AQ=="')) { sent = true; p.stdin.end('{"action":"take"}\n' + input + '{"action":"release","mode":"handback"}\n'); }
      });
    } else if (mode === "epoch") {
      p.stdout.on("data", () => {
        if (!sent && out.includes('"epoch":8')) { sent = true; p.stdin.end('{"action":"take"}\n{"action":"release","mode":"handback"}\n'); }
      });
    } else {
      p.stdin.write('{"action":"take"}\n');
      if (mode === "unknown") p.stdin.end(input + input.replace('"f"', '"newer"'));
      else if (!["lost","signal","cancel"].includes(mode)) p.stdin.end(mode === "invalid" ? "خصوصی{\n" : mode === "eof" ? "" : input + JSON.stringify({action:"release",mode:mode === "discard" ? "discard" : "handback"}) + "\n");
    }
    const code = await new Promise(resolve => p.on("close", resolve));
    assert.doesNotMatch(out + err, /خصوصی|private-id/);
    if (mode === "ambiguous") { assert.match(err, /--session.*s1.*s2/); continue; }
    assert.match(err, /Shared page[\s\S]*0.1 credits\/s.*60s.*6 additional credits/);
    assert.equal(code === 0, ["ask", "releaseLost", "replace", "claim", "large", "handback", "discard", "eof", "epoch", "confirm"].includes(mode), mode + out + err);
    const replies = out.trim().split("\n").map(line => JSON.parse(line));
    if (mode === "overtaken") { assert.ok(!replies.some(r => r.state === "held")); assert.equal(replies.at(-1)?.epoch, 6); continue; }
    if (mode === "wrongRelease") { assert.match(err, /release unconfirmed/); continue; }
    if (mode === "forbidden") { assert.match(err, /Status access denied/); continue; }
    if (mode === "confirm") assert.doesNotMatch(err, /polled too early/);
    if (mode === "replace") assert.match(err, /download cancelled/);
    if (mode === "mismatch") {
      assert.match(err, /JPEG unavailable or changed/);
      assert.ok(!replies.some(r => r.type === "frame"));
      continue;
    }
    assert.ok(replies.some(r => r.type === "frame"));
    if (mode === "large") assert.equal(replies.filter(r => r.type === "frame").at(-1)?.browser?.fallbackReason, "missing");
    const drove = ["ask", "releaseLost", "replace", "claim", "large", "lookup", "handback", "discard", "unknown", "confirm"].includes(mode);
    if (mode === "unknown") assert.match(err, /Use the current live frame/);
    if (drove) assert.equal(replies.find(r => r.type === "ack")?.outcome, mode === "unknown" ? "outcome_unknown" : "applied");
    if (mode === "ask" || mode === "releaseLost") assert.deepEqual(replies.at(-1), { type: "status", state: "idle", sessionId: "s1", generation: 1, epoch: 6, inputs: 1, question: "q1" });
    else assert.deepEqual(replies.at(-1), { type: "status", sessionId: "s1", generation: 1, epoch: mode === "epoch" ? 10 : 6, state: ["handback", "replace", "claim", "large", "epoch", "confirm"].includes(mode) ? "idle" : "closed", inputs: Number(drove) }, mode + out + err);
  }
});

test("report live shows current-attempt browser evidence once, even without pictures", () => {
  const shim = `
    const events = ["browser.oom","browse.phase","browser.memory","browser.crash","browse.timeout","browser.oom","browser.copy_out_lost"]
      .map(kind => ({browser:{kind,phase:"navigate",edge:"end",percent:90,limitBytes:1073741824,ms:123}}));
    const run = {id:"r",status:"running",agents:[{agent:"scout",tryEventsFrom:1,events}]};
    const sse = text => new Response(text,{headers:{"content-type":"text/event-stream"}});
    globalThis.fetch = async url => {
      const p = new URL(url).pathname;
      if (p.endsWith("/live")) return Response.json({agents:{}});
      if (p.endsWith("/live/stream")) return sse('event: done\\ndata: {"status":"completed"}\\n\\n');
      if (p.endsWith("/stream")) return sse("event: run\\ndata: "+JSON.stringify(run)+"\\n\\n");
      return Response.json(process.argv.includes("--follow") ? {agents:[]} : run);
    };`;
  for (const flags of [[], ["--follow"]]) {
    const r = spawnSync(process.execPath, ["--import", "data:text/javascript," + encodeURIComponent(shim), CLI, "report", "r", "live", "--to", "desk", "--url", "https://example.org", "--token", "k", ...flags], { encoding:"utf8", env:ENV });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /navigate end · 123 ms[\s\S]*90%[\s\S]*browser.crash[\s\S]*browse.timeout[\s\S]*out of memory \(1 GiB\)[\s\S]*copy-out failed/);
    assert.equal(r.stdout.match(/out of memory/g)?.length, 1);
  }
});

test("report live lists the agents with frames and saves the newest one", async () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const s = await serve({
    "/v1/projects/blog-desk/runs/run-1": () => ({ id: "run-1", status: "running", steps: [] }),
    "/v1/projects/blog-desk/runs/run-1/live": (_b, q) =>
      q.get("agent") ? raw(jpeg, "image/jpeg", { "x-live-url": encodeURIComponent("https://example.com/a b"), "x-live-at": "2026-10-02T00:00:00Z", "x-live-ended": "1", "x-live-engine": "chromium", "x-live-version": "153", "x-live-fallback-reason": "missing" }) : { browsers: { scout: { engine: "chromium", version: "153", fallbackReason: "missing" } }, agents: { scout: "2026-10-02T00:00:00Z", reader: "2026-10-02T00:00:01Z" } },
  });
  const list = await at(s.url, "report", "run-1", "live", "--to", "blog-desk");
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-live-")), "f.jpg");
  const got = await at(s.url, "report", "run-1", "live", "--to", "blog-desk", "--agent", "scout", "--file", file);
  s.close();
  assert.match(list.out, /scout.*chromium 153 .*Chrome fallback: missing[\s\S]*reader/);
  assert.equal(got.code, 0, got.out);
  assert.deepEqual(fs.readFileSync(file), jpeg);
  assert.match(got.out, /https:\/\/example\.com\/a b · chromium 153 .*Chrome fallback: missing.* · browser closed/);
});

test("report live --follow saves each new frame over the file, resumes after a cut with Last-Event-ID, and ends with the run (FOL-659)", async () => {
  const jpeg = (n: number) => Buffer.from([0xff, 0xd8, n, 0xff, 0xd9]);
  const ev = (event: string, data: unknown, id?: string) => `${id ? `id: ${id}\n` : ""}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  const frame = (n: number) => ev("frame", { agent: "scout", at: `2026-12-04T00:00:0${n}Z`, url: `https://example.com/p${n}`, engine: "chromium", browser: { engine: "chromium", version: "153", fallbackReason: "architecture" }, ended: false, digest: `${n}`.repeat(16), size: 5, jpeg: jpeg(n).toString("base64") }, `f~scout~${`${n}`.repeat(16)}~2026-12-04T00:00:0${n}Z`);
  const resumes: (string | undefined)[] = [];
  const s = await serve({
    "/v1/projects/blog-desk/runs/run-1": () => ({ id: "run-1", status: "running", steps: [] }),
    "/v1/projects/blog-desk/runs/run-1/live/stream": () =>
      stream((write, end, headers, cut) => {
        const last = headers["last-event-id"] as string | undefined;
        resumes.push(last);
        if (!last) {
          write(frame(1));
          write(frame(2));
          setTimeout(cut, 50);
          return;
        }
        write(frame(3));
        write(ev("end", { agent: "scout", at: "2026-12-04T00:00:04Z", url: "https://example.com/p3" }, "e~scout~3333333333333333~2026-12-04T00:00:04Z"));
        write(ev("done", { status: "completed" }));
        end();
      }),
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-live-follow-"));
  const file = path.join(dir, "f.jpg");
  const got = await at(s.url, "report", "run-1", "live", "--to", "blog-desk", "--agent", "scout", "--file", file, "--follow");
  const asked = s.seen.filter((x) => x.url.endsWith("/live/stream"));
  s.close();
  assert.equal(got.code, 0, got.out);
  assert.deepEqual(resumes, [undefined, "f~scout~2222222222222222~2026-12-04T00:00:02Z"], "the reconnect names the last frame it had");
  assert.equal(asked[0]!.query.get("agent"), "scout");
  assert.deepEqual(fs.readFileSync(file), jpeg(3), "the newest frame is the file");
  assert.match(got.out, /p1.*chromium 153 .*Chrome fallback: architecture[\s\S]*p2[\s\S]*following again[\s\S]*p3[\s\S]*browser closed[\s\S]*completed/);
  const dash = await at(s.url, "report", "run-1", "live", "--to", "blog-desk", "--follow", "--file", "-");
  assert.notEqual(dash.code, 0);
  assert.match(dash.out, /--file - is for one frame/);
});

test("report live --follow reads CRLF events split at the CR, keeps a private file private, and skips a name that is not one (Codex r2)", async () => {
  const jpeg = Buffer.from([0xff, 0xd8, 7, 0xff, 0xd9]);
  const data = JSON.stringify({ agent: "scout", at: "2026-12-04T00:00:07Z", url: "https://example.com/p7", engine: "chromium", ended: false, digest: "7".repeat(16), size: 5, jpeg: jpeg.toString("base64") });
  const evil = JSON.stringify({ agent: "../evil", at: "2026-12-04T00:00:08Z", url: "x", engine: "chromium", ended: false, digest: "8".repeat(16), size: 5, jpeg: jpeg.toString("base64") });
  const s = await serve({
    "/v1/projects/blog-desk/runs/run-1": () => ({ id: "run-1", status: "running", steps: [] }),
    "/v1/projects/blog-desk/runs/run-1/live/stream": () =>
      stream((write, end) => {
        write(`id: f~scout~${"7".repeat(16)}~2026-12-04T00:00:07Z\r\nevent: frame\r`);
        setTimeout(() => {
          write(`\ndata: ${data}\r\n\r\nevent: frame\r\ndata: ${evil}\r\n\r\nevent: done\r\ndata: {"status":"completed"}\r\n\r\n`);
          end();
        }, 30);
      }),
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-live-crlf-"));
  const file = path.join(dir, "f.jpg");
  fs.writeFileSync(file, "old", { mode: 0o600 });
  fs.chmodSync(file, 0o600);
  const got = await at(s.url, "report", "run-1", "live", "--to", "blog-desk", "--file", file, "--agent", "scout", "--force", "--follow");
  s.close();
  assert.equal(got.code, 0, got.out);
  assert.deepEqual(fs.readFileSync(file), jpeg);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600, "the file's own mode is kept");
  assert.deepEqual(fs.readdirSync(dir), ["f.jpg"], "no part file left");
  assert.doesNotMatch(got.out, /evil/);
  assert.match(got.out, /p7[\s\S]*completed/);
});

test("workspace vocabulary prints each list the editor completes", async () => {
  const s = await serve({ "/v1/projects/blog-desk/vocabulary": () => ({ agents: ["writer"], flows: ["publish"], skills: [], tools: ["web"], secrets: ["CRM"], types: [], docs: [] }) });
  const r = await at(s.url, "project", "vocabulary", "--to", "blog-desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /agents \(1\)\s+writer[\s\S]*secrets \(1\)\s+CRM/);
});

test("help names every new verb, and never runs one", async () => {
  for (const [cmd, want] of [["flow", /flow set[\s\S]*flow trigger[\s\S]*flow move[\s\S]*flow copy[\s\S]*flow paste[\s\S]*flow draft/], ["library", /foldrun library/], ["find", /foldrun find/], ["changelog", /foldrun changelog/], ["preferences", /foldrun preferences/], ["api", /api version/], ["billing", /billing plans[\s\S]*top-up[\s\S]*billing card/], ["history", /history restore/], ["secrets", /--kind file\|ssh\|api\|service-account\|m2m[\s\S]*secrets clients/], ["schedule", /schedule tick/], ["projects", /projects demo/], ["report", /report <run-id> live[\s\S]*--follow[\s\S]*--control/]] as const) {
    const r = await cli([cmd, "--help"]);
    assert.equal(r.code, 0);
    assert.match(r.out, want, cmd);
  }
});

test("each verb's --help lists exactly its own options: restore gets --dry-run/--yes, api not secrets' --kind", async () => {
  const restore = (await cli(["restore", "--help"])).out;
  assert.match(restore, /^\s*--dry-run\s/m);
  assert.match(restore, /^\s*--yes\s/m);
  const api = (await cli(["api", "--help"])).out;
  assert.doesNotMatch(api, /--kind/);
  assert.match(api, /--out <file>\s+api spec/);
  const secrets = (await cli(["secrets", "--help"])).out;
  assert.match(secrets, /--kind <k>/);
});

test("source ls / cat / put / mv / rm — the editor's file door, which had no test of its own", async () => {
  const s = await serve({
    "GET /v1/projects/blog-desk/source": (_b, q) => (q.get("path") ? { path: q.get("path"), content: "# hi" } : { files: ["AGENTS.md", "flows/publish.md"] }),
    "PUT /v1/projects/blog-desk/source": () => ({ ok: true }),
    "PATCH /v1/projects/blog-desk/source": () => ({ ok: true }),
    "DELETE /v1/projects/blog-desk/source": () => ({ ok: true }),
  });
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-src-")), "x.md");
  fs.writeFileSync(file, "# new\n");
  const ls = await at(s.url, "source", "ls", "flows", "--to", "blog-desk");
  const cat = await at(s.url, "source", "cat", "AGENTS.md", "--to", "blog-desk");
  const put = await at(s.url, "source", "put", "knowledge/x.md", "--file", file, "--message", "why", "--to", "blog-desk");
  const mv = await at(s.url, "source", "mv", "knowledge/x.md", "knowledge/y.md", "--to", "blog-desk");
  const rmPipe = await at(s.url, "source", "rm", "knowledge/y.md", "--to", "blog-desk");
  const rm = await at(s.url, "source", "rm", "knowledge/y.md", "--to", "blog-desk", "--yes");
  s.close();
  assert.match(ls.out, /flows\/publish\.md/);
  assert.doesNotMatch(ls.out, /AGENTS\.md/);
  assert.match(cat.out, /# hi/);
  for (const r of [put, mv, rm]) assert.equal(r.code, 0, r.out);
  assert.equal(rmPipe.code, 1);
  assert.deepEqual(writes(s), [
    { method: "PUT", url: "/v1/projects/blog-desk/source", body: { path: "knowledge/x.md", content: "# new\n", message: "why" } },
    { method: "PATCH", url: "/v1/projects/blog-desk/source", body: { from: "knowledge/x.md", to: "knowledge/y.md" } },
    { method: "DELETE", url: "/v1/projects/blog-desk/source", body: { path: "knowledge/y.md" } },
  ]);
});

test("identity: the issuer and subject to trust; secrets set --kind identity stores only the audience", async () => {
  const s = await serve({
    "/v1/identity": () => ({ enabled: true, issuer: "https://dev.example.test", subject: "account:acme:workspace:desk:agent:<agent>", tokenSeconds: 600 }),
    "PUT /v1/secrets": () => ({ ok: true }),
  });
  const show = await at(s.url, "identity", "--to", "desk");
  const set = await at(s.url, "secrets", "set", "AWS_ID", "--kind", "identity", "--audience", "sts.amazonaws.com", "--to", "desk");
  const bad = await at(s.url, "secrets", "set", "AWS_ID", "--kind", "identity", "--to", "desk");
  s.close();
  assert.equal(show.code, 0, show.out);
  assert.match(show.out, /issuer\s+https:\/\/dev\.example\.test/);
  assert.match(show.out, /subject\s+account:acme:workspace:desk:agent:<agent>/);
  assert.equal(set.code, 0, set.out);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /needs --audience/);
  assert.deepEqual(writes(s).filter((w) => w.url === "/v1/secrets").map((w) => w.body), [{ name: "AWS_ID", identity: { audience: "sts.amazonaws.com" }, project: "desk" }]);
});

test("secrets set --kind client-cert --site binds it as it is stored, as the Connections form does", async () => {
  const s = await serve({ "PUT /v1/secrets": () => ({ ok: true }) });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-kind-sites-"));
  fs.writeFileSync(path.join(dir, "c.pem"), "CERT\n");
  fs.writeFileSync(path.join(dir, "k.pem"), "KEY\n");
  const r = await at(s.url, "secrets", "set", "BANK_CERT", "--kind", "client-cert", "--cert-file", path.join(dir, "c.pem"), "--key-file", path.join(dir, "k.pem"), "--site", "api.bank.example", "--site", "*.bank.example", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(writes(s).map((w) => w.body), [
    { name: "BANK_CERT", client_cert: { cert: "CERT\n", key: "KEY\n" }, project: "desk", sites: ["api.bank.example", "*.bank.example"] },
  ]);
  assert.match(r.out, /sent only to api\.bank\.example, \*\.bank\.example/);
});

// ------------------------------------------------------------ every rule the flow page writes (14 Dec 2026)

const RULES_FLOW = `---
name: publish
trigger: manual
---

1. [[checker]] — read the brief
2. [[writer]] — draft it
   retry: 1
2. [[editor]] — tighten it
3. [[writer]] — draft it again
`;

function rulesDesk() {
  const d = desk();
  fs.writeFileSync(path.join(d.ws, "flows/publish.md"), RULES_FLOW);
  fs.mkdirSync(path.join(d.ws, "agents/checker"), { recursive: true });
  fs.writeFileSync(path.join(d.ws, "agents/checker/agent.md"), agent("checker").replace("tools: [write]", "tools: [read]\ndisallowedTools: [install]"));
  return d;
}

test("flow set writes every rule the flow page writes, as its edits do, and clearing them gives the file back byte for byte", () => {
  const { root, ws } = rulesDesk();
  const passes: [string, Record<string, string>, { optional?: boolean; approve?: boolean }][] = [
    [
      "writer#2",
      {
        verify: "judge: cites a source", retry: "2", "on-fail": "checker", when: "READY", loop: "2", until: "APPROVED", delegate: "editor",
        preview: "draft/*.md", timeout: "900", max_turns: "20",
        limits: "{web.search: 10}", output: "json", schema: '{"type":"object"}', inputs: "project/storage/a.md", context: "inputs",
      },
      { optional: true, approve: true },
    ],
    ["writer#2", { ask: "Which angle?", wait: "30m" }, {}],
    ["2 · editor", { case: "GO" }, {}],
    ["2 · writer", { else: "true" }, {}],
    ["3 · writer", { each: "items", max: "5", parallel: "2" }, {}],
    ["1", { inputs: "project/storage/a.md", reuse: "true" }, {}],
    ["3 · writer", { run: "npm test" }, {}],
  ];
  const index = { "writer#2": 3, "2 · editor": 2, "2 · writer": 1, "3 · writer": 3, "1": 0 } as Record<string, number>;
  for (const [sel, set, markers] of passes) {
    const before = flowOf(ws);
    const pairs = [
      ...(markers.optional ? ["optional=true"] : []),
      ...(markers.approve ? ["approve=true"] : []),
      ...Object.entries(set).map(([k, v]) => `${k}=${v}`),
    ];
    const r = run(root, ["flow", "set", "publish", "--at", sel, ...pairs]);
    assert.equal(r.status, 0, `${sel}: ${r.stdout}${r.stderr}`);
    const step = index[sel];
    const want = applied(before, [
      ...(markers.optional ? [{ op: "optional", step, on: true }] : []),
      ...(markers.approve ? [{ op: "approve", step, on: true }] : []),
      { op: "options", step, set },
    ]);
    assert.equal(flowOf(ws), want, sel);
    for (const [k, v] of Object.entries(set)) if (k !== "on-fail" && k !== "delegate") assert.ok(flowOf(ws).includes(`${k}: ${v}`), `${sel} wrote ${k}`);
    // Every key cleared: the file as it was before this pass, byte for byte.
    const clear = [
      ...(markers.optional ? ["optional="] : []),
      ...(markers.approve ? ["approve="] : []),
      ...Object.keys(set).map((k) => `${k}=`),
    ];
    const c = run(root, ["flow", "set", "publish", "--at", sel, ...clear]);
    assert.equal(c.status, 0, `${sel} clear: ${c.stdout}${c.stderr}`);
    assert.equal(flowOf(ws), before, `${sel}: cleared back to the file it was`);
  }
  assert.equal(flowOf(ws), RULES_FLOW);
  assert.match(flowOf(ws), /3\. \[\[writer\]\] — draft it again\n$/);
});

test("flow set names an agent line as the flow page does: place, \"n · agent\", agent#n — and says which when one name is not enough", () => {
  const { root, ws } = rulesDesk();
  const side = run(root, ["flow", "set", "publish", "--at", "2", "retry=3"]);
  assert.equal(side.status, 1);
  assert.match(side.stdout + side.stderr, /2 in publish runs 2 agents side by side — say which: "2 · writer", "2 · editor"/);
  const twice = run(root, ["flow", "set", "publish", "--at", "writer", "retry=3"]);
  assert.equal(twice.status, 1);
  assert.match(twice.stdout + twice.stderr, /writer runs on 2 lines of publish — say which: writer#1 \("2 · writer"\), writer#2 \("3 · writer"\)/);
  const far = run(root, ["flow", "set", "publish", "--at", "writer#3", "retry=3"]);
  assert.equal(far.status, 1);
  assert.match(far.stdout + far.stderr, /writer#1, writer#2/);
  assert.equal(flowOf(ws), RULES_FLOW);
  const ok = run(root, ["flow", "set", "publish", "--at", "2·editor", "retry=3"]);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /set 2 · editor/);
  assert.equal(flowOf(ws), applied(RULES_FLOW, [{ op: "options", step: 2, set: { retry: "3" } }]));
  const instr = run(root, ["flow", "set", "publish", "--at", "writer#2", "instruction=one more pass"]);
  assert.equal(instr.status, 0, instr.stdout + instr.stderr);
  assert.match(flowOf(ws), /3\. \[\[writer\]\] — one more pass\n/);
});

test("flow add chain takes the new line's rules as key=value, as the page's + does; on an existing line it points at flow set", async () => {
  const { root, ws } = rulesDesk();
  const r = run(root, ["flow", "add", "publish", "chain", "--agent", "checker", "--instruction", "check it", "retry={times: 2, model: haiku}"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(flowOf(ws), applyPatternEdit(RULES_FLOW, { op: "insert", target: "checker", instruction: "check it", at: { rail: 3 }, options: { retry: "{times: 2, model: haiku}" } }));
  const wrong = run(root, ["flow", "add", "publish", "ask", "--at", "1", "--question", "Which?", "retry=2"]);
  assert.equal(wrong.status, 1);
  assert.match(wrong.stderr, /set its other rules with `foldrun flow set publish/);
});

test("flow add chain sends the new line's key=value rules in the platform edit", async () => {
  const d = platformDesk();
  const s = await serve(d.routes);
  const p = await at(s.url, "flow", "add", "publish", "--to", "blog-desk", "chain", "--agent", "editor", "timeout=600");
  s.close();
  assert.equal(p.code, 0, p.out);
  assert.deepEqual(writes(s).map((w) => w.body), [{ edit: { op: "insert", target: "editor", at: { rail: 3 }, options: { timeout: "600" } }, expect: sha(FLOW) }]);
});

test("flow set: agent#n counts lines in the file's order, and a clear of a line that parses as the default still lands", () => {
  const { root, ws } = desk();
  const text = "---\nname: publish\ntrigger: manual\n---\n\n1. [[researcher]] — find one topic\n3. [[writer]] — late draft\n2. [[writer]] — first draft\n   reuse: false\n";
  fs.writeFileSync(path.join(ws, "flows/publish.md"), text);
  const r = run(root, ["flow", "set", "publish", "--at", "writer#2", "reuse="]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(flowOf(ws), text.replace("   reuse: false\n", ""));
  const first = run(root, ["flow", "set", "publish", "--at", "writer#1", "retry=1"]);
  assert.equal(first.status, 0, first.stdout + first.stderr);
  assert.match(flowOf(ws), /3\. \[\[writer\]\] — late draft\n   retry: 1\n/);
});

test("flow set: a bare number that was another line before 14 Dec is refused with both names; an unchanged wrapped instruction is no edit", () => {
  const { root, ws } = rulesDesk();
  const r = run(root, ["flow", "set", "publish", "--at", "3", "retry=2"]);
  assert.equal(r.status, 1);
  assert.match(r.stdout + r.stderr, /--at 3 is place 3 \("3 · writer"\) on the flow page, and was line 3 \("2 · editor"\) before 14 Dec 2026 — say which: "3 · writer", "2 · editor"/);
  assert.equal(flowOf(ws), RULES_FLOW);
  const wrapped = RULES_FLOW.replace("3. [[writer]] — draft it again\n", "3. [[writer]] — draft it\n   again\n");
  fs.writeFileSync(path.join(ws, "flows/publish.md"), wrapped);
  const same = run(root, ["flow", "set", "publish", "--at", "writer#2", "instruction=draft it again"]);
  assert.equal(same.status, 0, same.stdout + same.stderr);
  assert.match(same.stdout, /nothing to change/);
  assert.equal(flowOf(ws), wrapped);
});

test("check --schema reads the public route anonymously and prints the platform's JSON Schema", async (t) => {
  const { run: command } = await import("../src/commands.mjs");
  const schema = { type: "object", properties: { context: { enum: ["all", "inputs"] } } };
  const url = "https://platform.example";
  const fetch = t.mock.method(globalThis, "fetch", async (target: URL, init: RequestInit) => {
    assert.equal(target.href, url + "/v1/schemas/step");
    assert.equal(init.method ?? "GET", "GET");
    assert.equal(new Headers(init.headers).has("authorization"), false);
    return Response.json(schema);
  });
  const output = t.mock.method(console, "log", () => {});
  assert.equal(await command("check", [], { schema: "step", url, token: "unused" }, ROOT), 0);
  assert.equal(fetch.mock.callCount(), 1);
  assert.deepEqual(JSON.parse(output.mock.calls[0].arguments[0]), schema);
});

test("local vocabulary and schema work offline or identify the core upgrade needed", async (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-local-vocab-"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const root = path.join(temp, "My_Project");
  fs.mkdirSync(path.join(root, "agents", "writer"), { recursive: true });
  fs.writeFileSync(path.join(root, "agents", "writer", "agent.md"), agent("writer"));
  const api = await import("@foldrun/core");
  for (const flags of [[], ["--local"]]) {
    const result = run(root, ["project", "vocabulary", "--json", ...flags]);
    if ("projectVocabulary" in api) {
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout).agents, ["writer"]);
    } else {
      assert.notEqual(result.status, 0);
      if (flags.includes("--local")) assert.match(result.stderr, /Local vocabulary needs a newer @foldrun\/core/);
      else assert.match(result.stderr, /reads a running platform/);
    }
  }
  const result = run(root, ["check", "--schema", "agent"]);
  if ("frontmatterJsonSchema" in api) {
    assert.equal(result.status, 0, result.stderr);
    assert.ok(JSON.parse(result.stdout).properties.tools);
  } else {
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Local schemas need a newer @foldrun\/core/);
  }
});

test("offline vocabulary reads the legacy workspaces/ layout for the installation organization and never probes the platform", async (t) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-install-vocab-"));
  t.after(() => fs.rmSync(data, { recursive: true, force: true }));
  fs.writeFileSync(path.join(data, ".foldrun-install"), "");
  for (const tenant of ["acme", "default"]) {
    const ws = path.join(data, tenant, "workspaces", "blog");
    fs.mkdirSync(path.join(ws, "flows"), { recursive: true });
    fs.writeFileSync(path.join(ws, "secrets.json"), JSON.stringify({ [tenant.toUpperCase()]: { updatedAt: "2026-01-01" } }));
  }
  const guard = path.join(data, "offline.mjs");
  fs.writeFileSync(guard, 'globalThis.fetch = () => { process.stderr.write("UNEXPECTED FETCH\\n"); throw new Error("offline"); };');
  const cwd = path.join(data, "acme", "workspaces", "blog");
  const account = path.join(data, "override");
  for (const [base, skill] of [[account, "right"], [path.join(data, "acme"), "wrong"]]) {
    fs.mkdirSync(path.join(base, "library/skills", skill), { recursive: true });
    fs.writeFileSync(path.join(base, "library/skills", skill, "SKILL.md"), `---\nname: ${skill}\ndescription: A skill.\n---\n`);
  }
  const api = await import("@foldrun/core");
  const local = "projectVocabulary" in api;
  for (const flags of local ? [[], ["--local"]] : [["--local"]]) {
    const result = spawnSync(process.env.KODER_RUNTIME || process.execPath, ["--import", guard, CLI, "project", "vocabulary", ...flags, "--json"], {
      cwd, encoding: "utf8", env: { ...ENV, FOLDRUN_HOME: path.join(data, "home"), KODER_SITE: "cloudagent.ir", FOLDRUN_ACCOUNT: account },
    });
    assert.doesNotMatch(result.stderr, /UNEXPECTED FETCH/);
    if (local) {
      assert.equal(result.status, 0, result.stderr);
      const vocab = JSON.parse(result.stdout);
      assert.deepEqual(vocab.secrets, ["ACME"]);
      assert.deepEqual(vocab.skills, ["right"]);
      assert.ok(!("scripts" in vocab));
    } else {
      assert.match(result.stderr, /Local vocabulary needs a newer @foldrun\/core/);
    }
  }
});

test("local vocabulary uses the selected project even when gallery configuration is unusable", async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-selected-vocab-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const name of ["alpha", "beta"]) {
    const dir = path.join(root, "projects", name, "agents", name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "agent.md"), agent(name));
  }
  const cwd = path.join(root, "projects", "alpha");
  const api = await import("@foldrun/core");
  for (const env of [{}, { FOLDRUN_URL: "invalid url" }, { KODER_SITE: "unknown.invalid" }]) {
    await t.test(JSON.stringify(env), () => {
      const result = spawnSync(process.env.KODER_RUNTIME || process.execPath, [CLI, "project", "vocabulary", "--local", "--project", "beta", "--json"], {
        cwd, encoding: "utf8", env: { ...ENV, ...env },
      });
      if (!("projectVocabulary" in api)) return assert.match(result.stderr, /Local vocabulary needs a newer @foldrun\/core/);
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout).agents, ["beta"]);
    });
  }
});

test("flow show prints only the retry count for a command step", () => {
  const { root, ws } = desk();
  fs.writeFileSync(path.join(ws, "flows/publish.md"), FLOW.replace(
    "   retry: 1",
    "   run: make test\n   retry: {times: 2, model: opus, effort: high}",
  ));
  const shown = run(root, ["flow", "show", "publish"]);
  assert.match(shown.stdout, /writer +\[run: make test\] \[retry 2\]/);
  assert.doesNotMatch(shown.stdout, /\[retry 2 ·/);
});
