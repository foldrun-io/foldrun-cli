// `foldrun check --to <workspace>` — validate the copy that is DEPLOYED.
//
// A workspace can be edited through the API, by an agent or by `foldrun
// source put`, and until this existed the only way to find out whether what
// landed there was valid was to spend a run and read the failure. The files
// come down into a temp folder and the ORDINARY check runs over them, so
// there is one copy of the rules and not two that disagree by Friday.
//
//   node --test tests/cli-check-remote.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serve, at, cli } from "./fake-platform.ts";

const agent = (name: string) => `---
name: ${name}
description: ${name} does one thing.
---

You are ${name}. Do the one thing.
`;

/** A deployed workspace: its file list, and each file when asked for by path. */
function deployed(files: Record<string, string>) {
  return {
    "/v1/projects/rank-desk/source": (_b: string, query: URLSearchParams) => {
      const path = query.get("path");
      if (!path) return { files: Object.keys(files) };
      return { path, content: files[path] ?? "" };
    },
    "/v1/organization/tools": () => ({ entries: [] }),
    "/v1/organization/skills": () => ({ entries: [] }),
  };
}

const clean = {
  "AGENTS.md": "# rank-desk\n\nThe desk that watches rankings.\n",
  "agents/tracker/agent.md": agent("tracker"),
  "agents/writer/agent.md": agent("writer"),
  "flows/weekly.md": `---
trigger: manual
---

1. [[tracker]] — Pull this week's positions.
2. [[writer]] — Write up what moved.
`,
};

test("a clean deployed workspace checks green, and says it checked the deployed copy", async () => {
  const s = await serve({ ...deployed(clean), "/v1/projects/rank-desk/check": () => ({ coverage: { read: 3, total: 4 } }) });
  const r = await at(s.url, "check", "--to", "rank-desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /rank-desk\s+the deployed copy on http/);
  assert.match(r.out, /4 files/);
  assert.match(r.out, /Server scan read 3 of 4 project files/);
  assert.match(r.out, /✓ 2 agents · 1 flows/);
  assert.match(r.out, /checked what is deployed, not this folder — rank-desk · http/);
});

test("an unknown agent in a deployed flow is an error, with the file and the line", async () => {
  const s = await serve(
    deployed({
      ...clean,
      "flows/weekly.md": `---
trigger: manual
---

1. [[tracker]] — Pull this week's positions.
2. [[ghost]] — Write up what moved.
`,
    }),
  );
  const r = await at(s.url, "check", "--to", "rank-desk");
  s.close();
  assert.equal(r.code, 1, r.out);
  // core says "project" from 24.2.3 (c96f122), "workspace" before it.
  assert.match(r.out, /error\s+flows\/weekly\.md:\d+\s+\[\[ghost\]\] is not an agent in this (project|workspace)/);
  assert.match(r.out, /1 error/);
});

test("every source file is fetched by path, and nothing is written into this folder", async () => {
  const s = await serve(deployed(clean));
  const r = await at(s.url, "check", "--to", "rank-desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  const asked = s.seen.filter((x) => x.query.get("path")).map((x) => x.query.get("path"));
  assert.deepEqual(asked.sort(), Object.keys(clean).sort());
});

test("a workspace with nothing in it says so rather than checking an empty folder", async () => {
  const s = await serve({
    "/v1/projects/rank-desk/source": () => ({ files: [] }),
    "/v1/organization/tools": () => ({ entries: [] }),
    "/v1/organization/skills": () => ({ entries: [] }),
  });
  const r = await at(s.url, "check", "--to", "rank-desk");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /no source files in "rank-desk"/);
});

test("--to works from anywhere, including a folder that is not a workspace", async () => {
  const s = await serve(deployed(clean));
  const r = await cli(["check", "--to", "rank-desk", "--url", s.url, "--token", "k"], { cwd: "/tmp" });
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /the deployed copy/);
});

test("--online (FOL-58) asks the platform for the network checks, prints them and what was not checked", async () => {
  const queries = new Set<string>();
  const s = await serve({
    ...deployed(clean),
    "/v1/projects/rank-desk/check": (_b: string, q: URLSearchParams) => {
      if (q.get("rule")?.split(",").includes("tool/scripts-field")) {
        queries.add("library");
        return { findings: [] };
      }
      queries.add("online");
      assert.equal(q.get("online"), "1");
      return {
        findings: [{ rule: "supply-chain/known-vulnerability", level: "warn", file: "agents/tracker/agent.md", line: 5, message: "runtime package requests==2.19.0 has 2 known advisories: GHSA-x, PYSEC-y — upgrade it", fingerprint: "f" }],
        coverage: { read: 6, total: 8 },
        online: { problems: ["mcpServers.crm: needs a credential — its tools were not checked"], sources: [] },
        rescan: { checkedAt: "2026-10-18T00:00:00.000Z", findings: 1, pending: 0, problems: [] },
      };
    },
  });
  const r = await at(s.url, "check", "--to", "rank-desk", "--online");
  const sec = await at(s.url, "check", "--to", "rank-desk", "--online", "--security");
  const narrowed = await at(s.url, "check", "--to", "rank-desk", "--online", "--rule", "content/mcp-tool-text", "--fail-on", "warn");
  const local = await at(s.url, "check", "--online");
  s.close();
  assert.equal(r.code, 0, `a warning is not an error by default:\n${r.out}`);
  assert.deepEqual(queries, new Set(["library", "online"]));
  assert.match(r.out, /online checks/);
  assert.match(r.out, /Server scan read 6 of 8 project files/);
  assert.match(r.out, /agents\/tracker\/agent\.md:5\s+runtime package requests==2\.19\.0 has 2 known advisories/);
  assert.match(r.out, /not checked: mcpServers\.crm: needs a credential/);
  assert.match(r.out, /the daily rescan last ran 2026-10-18/);
  assert.equal(sec.code, 1, "--security fails on a warning, online ones included");
  assert.equal(local.code, 1);
  assert.match(local.out, /foldrun check --to <project> --online/);
  assert.doesNotMatch(narrowed.out, /requests==2\.19\.0/, "--rule narrows the online findings too");
});

test("remote check coverage counts unread project files", async () => {
  const { checkCoverageLine } = await import("../src/commands.mjs");
  assert.equal(checkCoverageLine({ read: 6, total: 8 }), "Server scan read 6 of 8 project files.");
});

test("an empty online result is qualified when the server skipped files", async t => {
  const { run } = await import("../src/commands.mjs");
  const root = mkdtempSync(join(tmpdir(), "foldrun-online-check-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const workspace = join(root, "rank-desk");
  mkdirSync(workspace);
  const routes = deployed(clean);
  t.mock.method(globalThis, "fetch", async (input: string | URL) => {
    const { pathname, searchParams } = new URL(input);
    if (pathname.endsWith("/check")) return Response.json({ findings: [], online: { problems: [] }, coverage: { read: 3, total: 4 } });
    const route = routes[pathname as keyof typeof routes];
    return route ? Response.json(route("", searchParams)) : new Response(null, { status: 404 });
  });
  const log = t.mock.method(console, "log", () => {});
  const code = await run("check", [], { to: "rank-desk", url: "https://platform.test", token: "k", online: true }, workspace, undefined);
  assert.equal(code, 0);
  assert.ok(log.mock.calls.some(call => call.arguments.join(" ").includes("nothing found in what could be checked")));
});

test("deployed path checks use platform findings and allow uploaded storage", async t => {
  const files = { ...clean, "flows/weekly.md": clean["flows/weekly.md"].replace(
    "2. [[writer]]", "   verify: file: project/storage/queue.csv\n2. [[writer]]",
  ) };
  const { run } = await import("../src/commands.mjs");
  const root = mkdtempSync(join(tmpdir(), "foldrun-remote-path-check-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const routes = deployed(files);
  let findings: unknown[] = [];
  const askedRules: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL) => {
    const { pathname, searchParams } = new URL(input);
    if (pathname.endsWith("/check")) {
      askedRules.push(...(searchParams.get("rule")?.split(",") ?? []));
      return Response.json({ findings });
    }
    const route = routes[pathname as keyof typeof routes];
    return route ? Response.json(route("", searchParams)) : new Response(null, { status: 404 });
  });
  const log = t.mock.method(console, "log", () => {});
  const check = () => run("check", [], {
    to: "rank-desk", url: "https://platform.test", token: "k", rule: "paths/missing", "fail-on": "warn",
  }, root, undefined);
  assert.equal(await check(), 0);
  assert.ok(askedRules.includes("paths/missing"));
  findings = [{ rule: "paths/missing", level: "warn", file: "flows/weekly.md", line: 6, message: "Missing on platform: queue.csv", fingerprint: "queue" }];
  assert.equal(await check(), 1);
  assert.ok(log.mock.calls.some(call => call.arguments.join(" ").includes("Missing on platform: queue.csv")));
});
