// A platform that refuses this CLI's Foldrun-Version: every command says
// which side is older and what to install, and exits 1 — never reads the
// refusal as an answer. `foldrun projects` once printed "no workspaces"
// for it, exit 0 (FOL-41, 18 Oct 2026).
//
//   node --test tests/cli-api-version-mismatch.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { serve, cli, at, failing } from "./fake-platform.ts";
import { API_VERSION, run as runCommand } from "../src/commands.mjs";

const OLDER = "2026-01-15"; // before this CLI's API version
const NEWER = "2099-01-01"; // after it

const refusal = (known: string[], withCode = true) =>
  failing(400, {
    error: `unknown API version ${API_VERSION} — this server knows ${known.join(", ")}`,
    ...(withCode ? { code: "unknown_api_version", known } : {}),
  });

test("a pre-rename platform with the same API date names its matching CLI on a project 404", async () => {
  const s = await serve({
    "/v1/workspaces": () => ({ workspaces: [] }),
    "/v1/version": () => ({ api: API_VERSION, version: "v2026.12.15.3" }),
  }, { headers: { "x-foldrun-cli": "1.9.0" } });
  const r = await at(s.url, "projects");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /predates project routes.*npm i -g foldrun@1\.9\.0/);
  assert.deepEqual(s.seen.map(req => req.url), ["/v1/projects", "/v1/version"]);
  assert.equal(s.seen[1].headers["foldrun-version"], undefined);
  assert.doesNotMatch(r.out, /no workspaces/);
});

test("a project-route 404 from a current platform keeps its original error", async () => {
  const s = await serve({
    "/v1/projects": () => failing(404, { error: "specific project error" }),
    "/v1/version": () => ({ api: API_VERSION, capabilities: { projectRoutes: true } }),
  });
  const r = await at(s.url, "projects");
  s.close();
  assert.match(r.out, /specific project error/);
  assert.doesNotMatch(r.out, /npm i -g/);
});

test("an older platform that refuses the version on an existing route names its matching CLI", async () => {
  const s = await serve({ "/v1/schedule": () => refusal([OLDER]) }, { headers: { "x-foldrun-cli": "1.9.0" } });
  const r = await at(s.url, "schedule");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /older than the CLI.*npm i -g foldrun@1\.9\.0/s);
});

test("a platform that retired the CLI's version: update the CLI, exit 1", async () => {
  const s = await serve({ "/v1/schedule": () => refusal([NEWER]) });
  const r = await at(s.url, "schedule");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, new RegExp(`no longer answers API ${API_VERSION}.*it answers ${NEWER}.*npm i -g foldrun@latest`, "s"));
});

test("a platform from before the refusal had a code: its sentence is read instead", async () => {
  const s = await serve({ "/v1/schedule": () => refusal([OLDER], false) });
  const r = await at(s.url, "schedule");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /older than the CLI/);
});

test("any other 400 is left to the command", async () => {
  const s = await serve({ "/v1/schedule": () => failing(400, { error: "something else entirely" }) });
  const r = await at(s.url, "schedule");
  s.close();
  assert.match(r.out, /something else entirely/);
  assert.doesNotMatch(r.out, /npm i -g/);
});

test("version: still shows the platform it would refuse, and warns that commands will be refused", async () => {
  const s = await serve({
    "/v1/version": () => ({ version: "v2026.01.15.1", api: OLDER, packages: { cli: "1.9.0" }, components: {} }),
  });
  const r = await cli(["version", "--url", s.url]);
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /platform\s+v2026\.01\.15\.1/);
  assert.match(r.out, new RegExp(`speaks API ${API_VERSION}, newer than the platform's.*npm i -g foldrun@1\\.9\\.0`));
  assert.equal(s.seen[0].headers["foldrun-version"] ?? "", "", "asked with no opinion on the version, so it is never refused");
});

test("a version downgrade selects earlier organization routes and filter values", async (t) => {
  const previous = "2026-12-23";
  const seen: { url: URL; version: string | null; init?: RequestInit }[] = [];
  t.mock.method(globalThis, "fetch", async (input: URL | string, init?: RequestInit) => {
    const url = new URL(input);
    const version = new Headers(init?.headers).get("foldrun-version");
    seen.push({ url, version, init });
    if (version === API_VERSION) return Response.json({ code: "unknown_api_version", known: [previous] }, { status: 400 });
    assert.equal(version, previous);
    switch (url.pathname) {
      case "/v1/team/usage": return Response.json({ totals: { runs: 5 } });
      case "/v1/team/usage/history": return Response.json({ days: [] });
      case "/v1/me/inbox":
        if (init?.method === "POST") return Response.json({ ok: true });
        assert.equal(url.searchParams.get("bucket"), "team");
        return Response.json({ items: [{ id: "issue:1", read: false }], counts: { unread: 0 } });
      case "/v1/skills":
        assert.equal(url.searchParams.get("scope"), "team");
        return Response.json({ data: [] });
      default: assert.fail(`unexpected request to ${url.pathname}`);
    }
  });
  for (const [host, cmd, args, flags] of [
    ["usage", "usage", [], { json: true }],
    ["inbox", "inbox", [], { organization: true, json: true }],
    ["mark", "inbox", ["read"], { organization: true, all: true }],
    ["skills", "library", ["skills", "ls"], { organization: true, json: true }],
  ] as const) {
    const result = await runCommand(cmd, [...args], { url: `https://${host}.example.test`, token: "fixture", ...flags }, process.cwd(), null);
    assert.equal(result, 0);
  }
  for (const path of ["/v1/team/usage", "/v1/team/usage/history"]) assert.ok(seen.some((req) => req.url.pathname === path && req.version === previous));
  for (const [path, query] of [["/v1/me/inbox", "bucket"], ["/v1/skills", "scope"]]) {
    const filters = seen.filter((req) => req.url.pathname === path && req.init?.method !== "POST");
    assert.ok(filters.some((req) => req.version === API_VERSION && req.url.searchParams.get(query) === "organization"));
    assert.ok(filters.some((req) => req.version === previous && req.url.searchParams.get(query) === "team"));
  }
  assert.deepEqual(JSON.parse(String(seen.find((req) => req.init?.method === "POST")?.init?.body)), { ids: ["issue:1"], action: "read" });
});

test("a version-pinned gallery read follows the earlier path after a missing route", async (t) => {
  const requests: [string, string | null][] = [];
  t.mock.method(globalThis, "fetch", async (input: URL | string, init?: RequestInit) => {
    const { pathname } = new URL(input);
    requests.push([pathname, new Headers(init?.headers).get("foldrun-version")]);
    switch (pathname) {
      case "/v1/organization/gallery": return Response.json({ error: "no route" }, { status: 404 });
      case "/v1/version": return Response.json({ api: "2026-12-23" });
      case "/v1/team/gallery": return Response.json({ tools: [] });
      default: assert.fail(`unexpected request to ${pathname}`);
    }
  });
  const result = await runCommand("gallery", [], { url: "https://old-gallery.example.test", token: "fixture", json: true }, process.cwd(), null);
  assert.equal(result, 0);
  assert.deepEqual(requests, [["/v1/organization/gallery", "2026-12-18"], ["/v1/version", null], ["/v1/team/gallery", "2026-12-18"]]);
});

test("a cached legacy organization route is rediscovered after the platform upgrades", async (t) => {
  const previous = "2026-12-23";
  let upgraded = false;
  const seen: [string, string | null][] = [];
  t.mock.method(globalThis, "fetch", async (input: URL | string, init?: RequestInit) => {
    const { pathname } = new URL(input);
    const version = new Headers(init?.headers).get("foldrun-version");
    seen.push([pathname, version]);
    if (pathname === "/v1/version") return Response.json({ api: upgraded ? API_VERSION : previous });
    if (!upgraded && version === API_VERSION) return Response.json({ code: "unknown_api_version", known: [previous] }, { status: 400 });
    const route = upgraded ? "/v1/organization/usage/members" : "/v1/team/usage/members";
    return pathname === route ? Response.json({ members: [] }) : Response.json({ error: "no route" }, { status: 404 });
  });
  const flags = { url: "https://upgrading.example.test", token: "fixture", json: true };
  const members = () => runCommand("usage", ["members"], flags, process.cwd(), null);
  assert.equal(await members(), 0);
  upgraded = true;
  assert.equal(await members(), 0);
  assert.equal(await members(), 0);
  assert.deepEqual(seen, [
    ["/v1/organization/usage/members", API_VERSION],
    ["/v1/team/usage/members", previous],
    ["/v1/team/usage/members", previous],
    ["/v1/version", null],
    ["/v1/organization/usage/members", API_VERSION],
    ["/v1/organization/usage/members", API_VERSION],
  ]);
});
