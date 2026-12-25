// The platform routes the CLI had no verb for (5 Oct 2026): what a workspace
// holds, its agents and flows, what could be imported, New for every kind
// (agents, flows, evals, assets, the library, a workspace), the restore
// requests, the status page's history, the team, and runs/bulk's `until`
// (the manual billing credit was retired by FOL-94). Each test asserts the
// request the dashboard sends — method, path, body — against a fake platform.
//
//   node --test tests/cli-api-coverage.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, at, cli, WORKSPACES } from "./fake-platform.ts";

const writes = (s: { seen: { method: string; url: string; body: string }[] }) =>
  s.seen.filter((x) => x.method !== "GET").map((x) => ({ method: x.method, url: x.url, body: x.body ? JSON.parse(x.body) : null }));
const json = (out: string) => JSON.parse(out.slice(out.search(/[[{]/)));

const AGENTS = [
  { name: "researcher", description: "Finds sources.", model: "fast", effort: null, tools: [] },
  { name: "writer", description: "Drafts it.", model: "max", effort: "high", tools: [] },
];
const FLOWS = [
  { name: "publish", file: "flows/publish.md", trigger: "manual", schedule: null, timezone: null },
  { name: "nightly", file: "flows/nightly.md", trigger: "schedule", schedule: "0 3 * * *", timezone: "Australia/Sydney" },
];

// ------------------------------------------------------------ reading a workspace

test("projects show <name> reads GET /v1/projects/<name>: agents, flows, files by folder", async () => {
  const doc = { name: "blog desk", agents: AGENTS, flows: FLOWS, files: ["AGENTS.md", "agents/researcher/agent.md", "agents/writer/agent.md", "flows/publish.md", "flows/nightly.md"] };
  const s = await serve({ "/v1/projects/blog%20desk": () => doc });
  const r = await at(s.url, "projects", "show", "blog desk");
  const j = await at(s.url, "projects", "show", "blog desk", "--json");
  const none = await at(s.url, "projects", "show");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.equal(s.seen[0].method, "GET");
  assert.equal(s.seen[0].url, "/v1/projects/blog%20desk", "the name is encoded");
  assert.match(r.out, /2 agents, 2 flows, 5 files/);
  assert.match(r.out, /researcher\s+fast\s+Finds sources\./);
  assert.match(r.out, /nightly\s+schedule 0 3 \* \* \* Australia\/Sydney/);
  assert.match(r.out, /agents\/ 2\s+flows\/ 2/);
  assert.deepEqual(json(j.out), { resourceSizeCeiling: null, ...doc }, "the platform answers the project with its resource ceiling (row 9)");
  assert.equal(none.code, 1);
  assert.match(none.out, /which project\?/);
});

test("agent ls / flow ls read GET …/agents and …/flows of the workspace --to names", async () => {
  const s = await serve({
    "/v1/projects/blog-desk/agents": () => ({ agents: AGENTS }),
    "/v1/projects/blog-desk/flows": () => ({ flows: FLOWS }),
  });
  const a = await at(s.url, "agent", "ls", "--to", "blog-desk");
  const f = await at(s.url, "flow", "ls", "--to", "blog-desk");
  const aj = await at(s.url, "agent", "ls", "--to", "blog-desk", "--json");
  s.close();
  assert.equal(a.code, 0, a.out);
  assert.match(a.out, /writer\s+max\s+Drafts it\./);
  assert.match(a.out, /2 agents · blog-desk/);
  assert.equal(f.code, 0, f.out);
  assert.match(f.out, /publish\s+manual/);
  assert.match(f.out, /nightly\s+schedule 0 3 \* \* \*/);
  assert.deepEqual(json(aj.out), AGENTS);
  assert.deepEqual(s.seen.map((x) => `${x.method} ${x.url}`), ["GET /v1/projects/blog-desk/agents", "GET /v1/projects/blog-desk/flows", "GET /v1/projects/blog-desk/agents"]);
});

test("agent ls shows when each agent last ran; --stale <days> keeps the idle and never-run ones", async () => {
  const day = 86_400_000;
  const agents = [
    { name: "busy", model: "fast", description: "Works daily.", lastRunAt: new Date(Date.now() - 1 * day).toISOString(), stale: false },
    { name: "idle", model: "fast", description: "Forgotten.", lastRunAt: new Date(Date.now() - 45 * day).toISOString(), stale: true },
    { name: "unborn", model: "fast", description: "Never ran.", lastRunAt: null, stale: false },
  ];
  const s = await serve({ "/v1/projects/blog-desk/agents": () => ({ agents }) });
  const all = await at(s.url, "agent", "ls", "--to", "blog-desk");
  const idle = await at(s.url, "agent", "ls", "--to", "blog-desk", "--stale", "30");
  const flagged = await at(s.url, "agent", "ls", "--to", "blog-desk", "--stale");
  const bad = await at(s.url, "agent", "ls", "--to", "blog-desk", "--stale", "soon");
  s.close();
  assert.match(all.out, /busy\s+fast\s+1d ago/);
  assert.match(all.out, /idle\s+fast\s+45d ago\s+stale/);
  assert.match(all.out, /unborn\s+fast\s+never/);
  assert.match(idle.out, /idle/);
  assert.match(idle.out, /unborn/);
  assert.doesNotMatch(idle.out, /busy/);
  assert.match(flagged.out, /idle/);
  assert.doesNotMatch(flagged.out, /unborn|busy/);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /--stale takes a whole number of days/);
});

test("agent import --list reads GET …/agents/import and imports nothing", async () => {
  const s = await serve({
    "/v1/projects/blog-desk/agents/import": () => ({ workspaces: [{ name: "rank-desk", agents: [{ name: "auditor", description: "Audits pages." }] }] }),
  });
  const r = await at(s.url, "agent", "import", "--list", "--to", "blog-desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /rank-desk\/auditor\s+Audits pages\./);
  assert.match(r.out, /foldrun agent import <project>\/<agent> --to blog-desk/);
  assert.deepEqual(writes(s), [], "a list, never a POST");
});

// ------------------------------------------------------------ New, on the platform

test("agent new --platform posts { name, description, model } to …/agents; nothing written here", async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-cov-"));
  const s = await serve({ "POST /v1/projects/blog-desk/agents": () => ({ ok: true, path: "agents/checker/agent.md" }) });
  const r = await cli(["agent", "new", "checker", "--platform", "--to", "blog-desk", "--description", "Checks facts.", "--model", "opus", "--url", s.url, "--token", "k"], { cwd });
  const bare = await cli(["agent", "new", "editor", "--platform", "--to", "blog-desk", "--url", s.url, "--token", "k"], { cwd });
  // A retired tier word is refused before the POST (FOL-753).
  const old = await cli(["agent", "new", "old", "--platform", "--to", "blog-desk", "--model", "max", "--url", s.url, "--token", "k"], { cwd });
  assert.notEqual(old.code, 0);
  assert.match(old.out, /"max" is no longer a model name — name the model: `opus`/);
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /created agent checker in blog-desk/);
  assert.match(r.out, /agents\/checker\/agent\.md/);
  assert.deepEqual(writes(s), [
    { method: "POST", url: "/v1/projects/blog-desk/agents", body: { name: "checker", description: "Checks facts.", model: "opus" } },
    { method: "POST", url: "/v1/projects/blog-desk/agents", body: { name: "editor" } },
  ]);
  assert.equal(bare.code, 0, bare.out);
  assert.deepEqual(fs.readdirSync(cwd), [], "the folder is untouched");
});

test("flow new --platform posts { name, pattern } to …/flows, and refuses a shape the platform lacks", async () => {
  const s = await serve({ "POST /v1/projects/blog-desk/flows": (b) => ({ ok: true, path: `flows/${JSON.parse(b).name}.md`, pattern: JSON.parse(b).pattern ?? "pipeline" }) });
  const r = await at(s.url, "flow", "new", "review", "--platform", "--to", "blog-desk", "--pattern", "review-loop");
  const bad = await at(s.url, "flow", "new", "x", "--platform", "--to", "blog-desk", "--pattern", "spiral");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /flows\/review\.md · review-loop/);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /--pattern takes pipeline, review-loop, fan-out, debate, router/);
  assert.deepEqual(writes(s), [{ method: "POST", url: "/v1/projects/blog-desk/flows", body: { name: "review", pattern: "review-loop" } }]);
});

test("tool new --platform posts kind tools to …/assets — a script tool by default, as here", async () => {
  const s = await serve({ "POST /v1/projects/blog-desk/assets": () => ({ ok: true, path: "tools/uuid/tool.md", type: null }) });
  const r = await at(s.url, "tool", "new", "uuid", "--platform", "--to", "blog-desk", "--language", "python");
  const http = await at(s.url, "tool", "new", "crm", "--platform", "--to", "blog-desk", "--transport", "http");
  const web = await at(s.url, "tool", "new", "browse", "--platform", "--to", "blog-desk", "--template", "web");
  s.close();
  for (const x of [r, http, web]) assert.equal(x.code, 0, x.out);
  assert.deepEqual(writes(s), [
    { method: "POST", url: "/v1/projects/blog-desk/assets", body: { kind: "tools", name: "uuid", template: "script", language: "python" } },
    { method: "POST", url: "/v1/projects/blog-desk/assets", body: { kind: "tools", name: "crm", template: "http" } },
    { method: "POST", url: "/v1/projects/blog-desk/assets", body: { kind: "tools", name: "browse", template: "web" } },
  ]);
});

test("without --platform, agent new --to still names a workspace of this folder", async () => {
  const s = await serve({});
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-cov-"));
  const r = await cli(["agent", "new", "checker", "--to", "nowhere", "--url", s.url, "--token", "k"], { cwd });
  s.close();
  assert.equal(r.code, 1);
  assert.match(r.out, /no project called "nowhere" here.*--platform makes it in the deployed one/);
  assert.equal(s.seen.length, 0);
});

test("eval new <name> --to posts { name } to …/evals", async () => {
  const s = await serve({ "POST /v1/projects/blog-desk/evals": () => ({ ok: true, path: "evals/writer-quality.md" }) });
  const r = await at(s.url, "eval", "new", "writer-quality", "--to", "blog-desk");
  const bad = await at(s.url, "eval", "new", "Bad_Name", "--to", "blog-desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /created eval writer-quality in blog-desk/);
  assert.match(r.out, /foldrun eval writer-quality --to blog-desk/);
  assert.equal(bad.code, 1);
  assert.deepEqual(writes(s), [{ method: "POST", url: "/v1/projects/blog-desk/evals", body: { name: "writer-quality" } }]);
});

test("source new <kind> <name> posts to …/assets — at workspace scope, or inside one agent", async () => {
  const s = await serve({ "POST /v1/projects/blog-desk/assets": (b) => ({ ok: true, path: JSON.parse(b).agent ? `agents/${JSON.parse(b).agent}/skills/house-style/SKILL.md` : "knowledge/brand.md" }) });
  const k = await at(s.url, "source", "new", "knowledge", "brand", "--to", "blog-desk");
  const sk = await at(s.url, "source", "new", "skills", "house-style", "--agent", "writer", "--to", "blog-desk");
  const bad = await at(s.url, "source", "new", "widgets", "x", "--to", "blog-desk");
  const st = await at(s.url, "source", "new", "state", "cursor", "--template", "csv", "--to", "blog-desk");
  s.close();
  assert.equal(st.code, 0, st.out);
  assert.equal(k.code, 0, k.out);
  assert.match(k.out, /blog-desk\/knowledge\/brand\.md/);
  assert.equal(sk.code, 0, sk.out);
  assert.match(sk.out, /for writer/);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /kind is tools, knowledge, memory, skills/);
  assert.deepEqual(writes(s), [
    { method: "POST", url: "/v1/projects/blog-desk/assets", body: { kind: "knowledge", name: "brand" } },
    { method: "POST", url: "/v1/projects/blog-desk/assets", body: { kind: "skills", name: "house-style", agent: "writer" } },
    { method: "POST", url: "/v1/projects/blog-desk/assets", body: { kind: "state", name: "cursor", template: "csv" } },
  ]);
});

test("library new <kind>/<name> posts { name, template, language } to /v1/organization/<kind>; memory is a kind", async () => {
  const s = await serve({
    "POST /v1/organization/tools": () => ({ ok: true, path: "uuid/tool.md" }),
    "POST /v1/organization/memory": () => ({ ok: true, path: "lessons.md" }),
    "/v1/organization/memory": () => ({ kind: "memory", entries: [{ name: "lessons", description: "What runs learned." }] }),
  });
  const t = await at(s.url, "library", "new", "tools/uuid", "--template", "script", "--language", "bash");
  const m = await at(s.url, "library", "new", "memory/lessons");
  const ls = await at(s.url, "library", "ls", "memory");
  const bad = await at(s.url, "library", "new", "skills/a/b");
  s.close();
  assert.equal(t.code, 0, t.out);
  assert.match(t.out, /library\/tools\/uuid\/tool\.md/);
  assert.equal(m.code, 0, m.out);
  assert.match(ls.out, /memory 1[\s\S]*lessons\s+What runs learned\./);
  assert.equal(bad.code, 1);
  assert.deepEqual(writes(s), [
    { method: "POST", url: "/v1/organization/tools", body: { name: "uuid", template: "script", language: "bash" } },
    { method: "POST", url: "/v1/organization/memory", body: { name: "lessons" } },
  ]);
});

test("projects new <name> --platform posts { name, template: true } — or { name, starter: true }", async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-cov-"));
  const s = await serve({ "POST /v1/projects": (b) => ({ ok: true, name: JSON.parse(b).name, tenant: "default", agents: JSON.parse(b).starter ? 2 : 0, flows: JSON.parse(b).starter ? 1 : 0 }) });
  const blank = await cli(["projects", "new", "ads-desk", "--platform", "--url", s.url, "--token", "k"], { cwd });
  const starter = await cli(["projects", "new", "seo-desk", "--platform", "--starter", "--url", s.url, "--token", "k"], { cwd });
  s.close();
  assert.equal(blank.code, 0, blank.out);
  assert.match(blank.out, /ads-desk.*0 agents, 0 flows/);
  assert.equal(starter.code, 0, starter.out);
  assert.match(starter.out, /seo-desk.*2 agents, 1 flow\b/);
  assert.deepEqual(writes(s), [
    { method: "POST", url: "/v1/projects", body: { name: "ads-desk", template: true } },
    { method: "POST", url: "/v1/projects", body: { name: "seo-desk", starter: true } },
  ]);
  assert.deepEqual(fs.readdirSync(cwd), [], "nothing made here");
});

// ------------------------------------------------------------ the account

test("backups requests reads GET /v1/organization/backups/requests", async () => {
  const requests = [{ id: "rr-1", tenant: "t", workspace: "blog-desk", target: "yesterday 9am", backupId: null, what: "runs", note: "lost a run", by: "me@x.com", at: "2026-10-04T09:00:00Z", status: "open", notified: true }];
  const s = await serve({ "/v1/organization/backups/requests": () => ({ requests }) });
  const r = await at(s.url, "backups", "requests");
  const j = await at(s.url, "backups", "requests", "--json");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /open\s+runs · blog-desk · to yesterday 9am\s+rr-1 · me@x\.com/);
  assert.match(r.out, /lost a run/);
  assert.deepEqual(json(j.out), requests);
});

test("status --platform --history reads the open GET /v1/status/history?days=n, no key sent", async () => {
  const day = (date: string, k: Partial<Record<string, number>>, uptime: number | null) => ({ date, samples: 288, operational: 0, degraded: 0, outage: 0, maintenance: 0, ...k, uptime });
  const doc = {
    days: 3,
    sampleMinutes: 5,
    components: [{ id: "api", name: "Dashboard and API", uptime: 0.99, days: [day("2026-10-03", { operational: 288 }, 1), day("2026-10-04", { outage: 3, operational: 285 }, 0.99), day("2026-10-05", {}, null)] }],
    incidents: [{ id: "i1", kind: "incident", title: "Runs stalled", impact: "major", status: "resolved", components: ["api"], startsAt: "2026-10-04T03:34:00Z", endsAt: null, resolvedAt: "2026-10-04T06:25:00Z", updates: [] }],
  };
  const s = await serve({ "/v1/status/history": () => doc });
  const r = await cli(["status", "--platform", "--history", "--days", "3", "--url", s.url]);
  const bad = await cli(["status", "--platform", "--history", "--days", "91", "--url", s.url]);
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.equal(s.seen[0].url, "/v1/status/history");
  assert.equal(s.seen[0].query.get("days"), "3");
  assert.equal(s.seen[0].headers.authorization, undefined, "an open route");
  assert.match(r.out, /last 3 days/);
  assert.match(r.out, /Dashboard and API\s+99\.00%/);
  assert.match(r.out, /Runs stalled\s+major incident · 2026-10-04 03:34Z → 2026-10-04 06:25Z/);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /--days is a whole number from 1 to 90/);
  assert.equal(s.seen.length, 1, "a bad --days asks nothing");
});

test("organization members lists members, roles and scopes from GET /v1/organization — and refuses a verb it does not have", async () => {
  const members = [
    { id: "u1", email: "owner@x.com", createdAt: "2026-01-02T00:00:00Z", owner: true, role: "owner", workspaces: null },
    { id: "u2", email: "ed@x.com", createdAt: "2026-03-04T00:00:00Z", owner: false, role: "editor", workspaces: ["blog-desk"] },
  ];
  const s = await serve({ "/v1/organization": () => ({ members }) });
  const r = await at(s.url, "organization", "members");
  const j = await at(s.url, "organization", "members", "--json");
  const invite = await at(s.url, "organization", "promote", "a@b.com");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /owner@x\.com\s+owner\s+every project\s+joined 2026-01-02/);
  assert.match(r.out, /ed@x\.com\s+editor\s+blog-desk/);
  assert.match(r.out, /foldrun organization invite \| role \| access \| remove/);
  assert.equal(j.code, 0, j.out);
  assert.deepEqual(json(j.out), members);
  assert.equal(invite.code, 1);
  assert.match(invite.out, /unknown organization verb "promote"/);
  assert.equal(s.seen.length, 2, "the refused verb sent nothing");
});

test("team invites lists GET /v1/organization/invites (--all asks for every one) and revoke sends DELETE …/invites/<id>", async () => {
  const invites = [
    { id: "a".repeat(32), email: "new@x.com", role: "editor", workspaces: ["blog-desk"], invitedBy: "owner@x.com", createdAt: "2026-10-29T00:00:00Z", expiresAt: "2026-11-05T00:00:00Z", status: "pending" },
    { id: "b".repeat(32), email: null, role: "viewer", workspaces: null, invitedBy: "owner@x.com", createdAt: "2026-10-28T00:00:00Z", expiresAt: "2026-11-04T00:00:00Z", status: "pending" },
  ];
  const s = await serve({
    "/v1/organization/invites": (_b, q) => ({ invites: q.get("all") === "1" ? [...invites, { ...invites[0], id: "c".repeat(32), status: "accepted" }] : invites }),
    [`DELETE /v1/organization/invites/${"a".repeat(32)}`]: () => ({ ok: true, revoked: true, invite: { ...invites[0], status: "revoked" } }),
    [`DELETE /v1/organization/invites/${"b".repeat(32)}`]: () => ({ ok: true, revoked: false, invite: { ...invites[1], status: "expired" } }),
    [`DELETE /v1/organization/invites/${"d".repeat(32)}`]: () => ({ __status: 409, body: { error: "that invite was already accepted — remove the member instead" } }),
  });
  const r = await at(s.url, "organization", "invites");
  const all = await at(s.url, "organization", "invites", "--all", "--json");
  const revoke = await at(s.url, "organization", "invites", "revoke", "a".repeat(32));
  const again = await at(s.url, "organization", "invites", "revoke", "b".repeat(32));
  const used = await at(s.url, "organization", "invites", "revoke", "d".repeat(32));
  const none = await at(s.url, "organization", "invites", "revoke");
  const odd = await at(s.url, "organization", "invites", "promote");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /new@x\.com\s+editor\s+blog-desk\s+by owner@x\.com · expires/);
  assert.match(r.out, /anyone with the link\s+viewer\s+every project/);
  assert.match(r.out, /2 invites · each works once/);
  assert.doesNotMatch(r.out, /signup\?invite=/, "never a link");
  assert.equal(s.seen[0].query.get("all"), null);
  assert.equal(s.seen[1].query.get("all"), "1");
  assert.equal(json(all.out).length, 3);
  assert.equal(revoke.code, 0, revoke.out);
  assert.match(revoke.out, /revoked the invite for new@x\.com/);
  assert.equal(again.code, 0, again.out);
  assert.match(again.out, /already expired — nothing changed/);
  assert.equal(used.code, 1);
  assert.match(used.out, /already accepted/);
  assert.deepEqual(writes(s).map((w) => `${w.method} ${w.url}`), ["a", "b", "d"].map((c) => `DELETE /v1/organization/invites/${c.repeat(32)}`));
  assert.equal(none.code, 1);
  assert.match(none.out, /which invite\?/);
  assert.equal(odd.code, 1);
  assert.match(odd.out, /not "promote"/);
});

test("team invites resend and link act on one invite; mine, join and decline are the invited side (FOL-464)", async () => {
  const id = "a".repeat(32);
  const mine = [{ id, account: "acme", role: "editor", workspaces: null, invitedBy: "owner@x.com", createdAt: "2026-11-28T00:00:00Z", expiresAt: "2026-12-05T00:00:00Z", path: "/signup?invite=x" }];
  const s = await serve({
    [`POST /v1/organization/invites/${id}/resend`]: () => ({ ok: true, id, sent: true, sendError: null }),
    [`POST /v1/organization/invites/${id}/link`]: () => ({ ok: true, id, path: "/signup?invite=inv4.x", url: "https://dash.example/signup?invite=inv4.x", expires: "2026-12-05T00:00:00Z" }),
    "/v1/me/invites": () => ({ invites: mine }),
    [`POST /v1/me/invites/${id}`]: (b) => (JSON.parse(b).action === "join" ? { ok: true, joined: true, account: "acme", role: "editor", workspaces: null } : { ok: true, declined: true, account: "acme" }),
  });
  const resend = await at(s.url, "organization", "invites", "resend", id);
  const link = await at(s.url, "organization", "invites", "link", id);
  const list = await at(s.url, "organization", "invites", "mine");
  const join = await at(s.url, "organization", "invites", "join", id);
  const decline = await at(s.url, "organization", "invites", "decline", id);
  const none = await at(s.url, "organization", "invites", "join");
  s.close();
  assert.equal(resend.code, 0, resend.out);
  assert.match(resend.out, /sent again/);
  assert.equal(link.code, 0, link.out);
  assert.match(link.out, /https:\/\/dash\.example\/signup\?invite=inv4\.x/);
  assert.match(list.out, /acme\s+editor\s+by owner@x\.com · expires/);
  assert.match(join.out, /joined acme as editor/);
  assert.match(decline.out, /declined the invite to acme/);
  assert.deepEqual(writes(s).map((w) => [w.method, w.url, w.body?.action ?? null]), [
    ["POST", `/v1/organization/invites/${id}/resend`, null],
    ["POST", `/v1/organization/invites/${id}/link`, null],
    ["POST", `/v1/me/invites/${id}`, "join"],
    ["POST", `/v1/me/invites/${id}`, "decline"],
  ]);
  assert.equal(none.code, 1);
  assert.match(none.out, /which invite\?/);
});

// ------------------------------------------------------------ runs, billing, windows

test("stop/rerun --until sends until with the filter to runs/bulk — a span or a date", async () => {
  const s = await serve({ "/v1/projects": () => WORKSPACES, "POST /v1/projects/blog-desk/runs/bulk": () => ({ ok: true, dryRun: true, matched: [] }) });
  const before = Date.now();
  const span = await at(s.url, "stop", "--status", "running", "--until", "2h", "--to", "blog-desk");
  const date = await at(s.url, "rerun", "--until", "2026-10-05T09:00:00Z", "--to", "blog-desk");
  const bad = await at(s.url, "rerun", "--until", "yesterday", "--to", "blog-desk");
  s.close();
  assert.equal(span.code, 0, span.out);
  assert.equal(date.code, 0, date.out);
  const [a, b] = writes(s);
  assert.equal(a.body.action, "stop");
  assert.deepEqual(a.body.status, ["running"]);
  const until = Date.parse(a.body.until);
  assert.ok(Math.abs(before - 2 * 36e5 - until) < 60_000, `until is two hours ago: ${a.body.until}`);
  assert.deepEqual(b.body, { action: "rerun", until: "2026-10-05T09:00:00.000Z", from: 1, dryRun: true });
  assert.equal(bad.code, 1);
  assert.match(bad.out, /--until wants a span like 2h/);
  assert.equal(writes(s).length, 2, "a bad --until sends nothing");
});

test("billing credit is retired (FOL-94): it sends nothing and points at top-up", async () => {
  const s = await serve({});
  const r = await at(s.url, "billing", "credit", "20", "--note", "dev credit");
  s.close();
  assert.equal(r.code, 1);
  assert.match(r.out, /not added by hand.*foldrun billing top-up <usd>/);
  assert.deepEqual(writes(s), [], "no request");
});

test("observe and triggers send their window as days", async () => {
  const s = await serve({
    "/v1/projects/blog-desk/observe": () => ({ workspace: "blog-desk", sinceDays: 7, runs: 0, failedRuns: 0, steps: 0, costUsd: 0, flows: [], agents: [], tools: [], failures: [] }),
    "/v1/projects/blog-desk/triggers": () => ({ days: 3, flows: [], events: [] }),
  });
  const o = await at(s.url, "observe", "--to", "blog-desk", "--since", "7");
  const t = await at(s.url, "triggers", "--to", "blog-desk", "--since", "3");
  s.close();
  assert.equal(o.code, 0, o.out);
  assert.equal(t.code, 0, t.out);
  assert.equal(s.seen[0].query.get("days"), "7");
  assert.equal(s.seen[1].query.get("days"), "3");
  assert.equal(s.seen[0].query.get("since"), null);
});

// ------------------------------------------------------------ files to text

test("text posts the file's bytes to /v1/extract; storage text posts { path, write } to …/storage/extract", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-cov-text-"));
  const file = path.join(dir, "memo.docx");
  fs.writeFileSync(file, "PK bytes");
  const result = { sha256: "0".repeat(64), kind: "document", format: "docx", text: "the memo", engine: { parser: "docling" }, truncated: false, warnings: [], cached: true, ms: 3 };
  const s = await serve({
    "POST /v1/extract": () => result,
    "POST /v1/projects/blog-desk/storage/extract": () => ({ ...result, wrote: "memo.docx.txt" }),
  });
  const t = await at(s.url, "text", file);
  const st = await at(s.url, "storage", "text", "memo.docx", "--to", "blog-desk");
  s.close();
  assert.equal(t.code, 0, t.out);
  assert.equal(st.code, 0, st.out);
  assert.deepEqual(s.seen.map((x) => `${x.method} ${x.url}`), ["POST /v1/extract", "POST /v1/projects/blog-desk/storage/extract"]);
  assert.equal(s.seen[0].query.get("name"), "memo.docx");
  assert.equal(s.seen[0].body, "PK bytes");
  assert.deepEqual(JSON.parse(s.seen[1].body), { path: "memo.docx", write: true });
});

test("--help for each new verb names it and calls nothing", async () => {
  const s = await serve({});
  for (const [args, want] of [
    [["organization"], /foldrun organization members\s+who is in the organization[\s\S]*organization invites revoke <id>/],
    [["projects"], /projects show <name>[\s\S]*projects new <name> --platform/],
    [["agent"], /agent new <name> --platform[\s\S]*agent ls[\s\S]*agent import --list/],
    [["flow"], /flow new <name> --platform/],
    [["eval"], /eval new <name>/],
    [["source"], /source new <kind> <name>/],
    [["library"], /library new <kind>\/<name>/],
    [["backups"], /backups requests/],
    [["status"], /status --platform --history/],
    [["billing"], /billing top-up <usd>.*checkout/],
    [["stop"], /--until/],
    [["text"], /foldrun text <file>[\s\S]*--ocr <auto\|always\|never>/],
    [["storage"], /storage text <path>[\s\S]*--no-write/],
  ] as const) {
    const r = await at(s.url, ...args, "--help");
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, want, args.join(" "));
  }
  s.close();
  assert.equal(s.seen.length, 0);
});
