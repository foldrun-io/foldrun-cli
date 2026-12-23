// The CLI asks for API 2026-12-29 and reads its answers in that shape and in
// the older ones a platform may still answer in. The shapes below are what
// production answered on 16 Dec 2026 for each version (GET …/runs,
// …/usage/compute, /v1/schedule, a 404, an unknown Foldrun-Version).
//
//   node --test tests/cli-api-shapes.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { serve, at, failing } from "./fake-platform.ts";
import { API_VERSION, OLDEST_API_VERSION, fallbackVersion, run as runCommand } from "../src/commands.mjs";
import { agentsOf, agentCount, ranOf, atOf, decidedOf, perAgentLimit, hookEvent, errorText, errorField, flatError, startedCount, projectRequestFor, PROJECT_REQUEST_API } from "../src/api-shapes.mjs";

const envelope = (type: string, message: string, extra: Record<string, unknown> = {}) => ({ type: "error", error: { type, message, ...extra } });

test("the CLI pins the API version that carries organization fields", () => {
  assert.equal(API_VERSION, "2026-12-29");
  assert.equal(API_VERSION, PROJECT_REQUEST_API);
  assert.ok(OLDEST_API_VERSION < API_VERSION);
});

test("a run's records, counts and indexes read the same in both shapes", () => {
  const rec = [{ agent: "a" }, { agent: "b" }];
  assert.deepEqual(agentsOf({ agents: rec }), rec);
  assert.deepEqual(agentsOf({ steps: rec }), rec);
  assert.deepEqual(agentsOf({}), []);
  assert.deepEqual(agentsOf(null), []);
  assert.equal(agentCount({ agents: 3 }), 3);
  assert.equal(agentCount({ steps: 2 }), 2);
  assert.equal(agentCount({}), 0);
  assert.equal(ranOf({ ran: 4 }), 4);
  assert.equal(ranOf({ steps: 5 }), 5);
  assert.equal(atOf({ at: 0 }), 0, "index 0 is an index, not missing");
  assert.equal(atOf({ step: 2 }), 2);
  assert.equal(atOf({ at: "2026-12-16T00:00:00Z" }), null, "a time in `at` is not an index");
  assert.deepEqual(decidedOf({ at: [1, 2] }), [1, 2]);
  assert.deepEqual(decidedOf({ steps: [0] }), [0]);
  assert.equal(decidedOf({ ok: true }), null);
  assert.equal(startedCount({ agents: 3 }), 3);
  assert.equal(startedCount({ steps: [{}, {}] }), 2);
  assert.equal(startedCount({}), "?");
});

test("compute's per-agent limits read under either name", () => {
  const now = { agentVcpu: 4, agentMemGiB: 8, agentDiskGiB: 20, agentDefault: ["agentVcpu"] };
  const before = { stepVcpu: 4, stepMemGiB: 8, stepDiskGiB: 20, stepDefault: ["stepVcpu"] };
  for (const c of [now, before]) {
    assert.equal(perAgentLimit(c, "Vcpu"), 4);
    assert.equal(perAgentLimit(c, "MemGiB"), 8);
    assert.equal(perAgentLimit(c, "DiskGiB"), 20);
    assert.deepEqual(perAgentLimit(c, "Default"), ["agentVcpu"]);
  }
});

test("hook events are shown by today's names, whichever the platform sent", () => {
  assert.equal(hookEvent("tool.call"), "tool.before");
  assert.equal(hookEvent("tool.result"), "tool.after");
  assert.equal(hookEvent("step.start"), "agent.before");
  assert.equal(hookEvent("step.end"), "agent.after");
  assert.equal(hookEvent("delivery"), "webhook.before");
  assert.equal(hookEvent("start"), "run.before");
  assert.equal(hookEvent("tool.before"), "tool.before");
  assert.equal(hookEvent("notify.before"), "notify.before");
});

test("a refusal reads the same flat or in the envelope", () => {
  const flat = { error: "run not found", code: "x" };
  const env = envelope("not_found_error", "run not found", { code: "x", known: ["2026-10-01"] });
  assert.equal(errorText(flat), "run not found");
  assert.equal(errorText(env), "run not found");
  assert.equal(errorField(env, "code"), "x");
  assert.deepEqual(errorField(env, "known"), ["2026-10-01"]);
  assert.equal(errorField(flat, "code"), "x");
  assert.deepEqual(flatError(env), { code: "x", known: ["2026-10-01"], error: "run not found", errorType: "not_found_error" });
  assert.equal(flatError(flat), flat, "a flat body is left as it is");
});

test("an older platform is asked in the newest version it knows that the CLI still reads", () => {
  assert.equal(fallbackVersion(["2026-10-01", "2026-11-22", "2026-12-13"]), "2026-12-13");
  assert.equal(fallbackVersion(["2026-12-18", "2026-12-19", "2026-12-20"]), "2026-12-20");
  assert.equal(fallbackVersion(["2026-12-18", "2026-12-19"], "2026-12-20"), "2026-12-19");
  assert.equal(fallbackVersion(["2026-01-15"]), null, "older than anything the CLI reads: refused, not half-read");
  assert.equal(fallbackVersion(["2026-12-14", "2026-12-16"]), "2026-12-16");
  assert.equal(fallbackVersion([]), null);
});

const row = { flow: "daily-short", schedule: "0 22 * * *", timezone: "Asia/Tehran", valid: true, upcoming: [] };

test("schedule selects the project using either response name", async (t) => {
  const seen: (string | null)[] = [];
  t.mock.method(globalThis, "fetch", async (input: URL | string, init?: RequestInit) => {
    const target = new URL(input);
    assert.equal(target.pathname, "/v1/schedule");
    const pin = new Headers(init?.headers).get("Foldrun-Version");
    seen.push(pin);
    if (target.host === "new-schedule.example.test") return Response.json({ scheduled: [{ ...row, project: "shorts", agents: 3 }] });
    if (pin === "2026-12-26") return Response.json({ scheduled: [{ ...row, workspace: "shorts", agents: 3 }] });
    return Response.json(envelope("invalid_request_error", "unknown API version", { code: "unknown_api_version", known: ["2026-12-26"] }), { status: 400 });
  });
  const output = t.mock.method(console, "log", () => {});
  for (const host of ["new-schedule", "old-schedule"]) {
    assert.equal(await runCommand("schedule", [], { url: `https://${host}.example.test`, token: "fixture", to: "shorts" }, process.cwd(), null), 0);
    assert.match(output.mock.calls.map(({ arguments: args }) => args.join(" ")).join("\n"), /shorts.*daily-short/);
    output.mock.resetCalls();
  }
  assert.deepEqual(seen, [API_VERSION, API_VERSION, "2026-12-26"]);
});

test("today's platform: the schedule's count of agents is read from `agents`", async () => {
  const s = await serve({ "/v1/schedule": () => ({ scheduled: [{ ...row, project: "shorts", agents: 3 }] }) });
  const r = await at(s.url, "schedule");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Asia\/Tehran · 3 steps/);
  assert.equal(s.seen[0].headers["foldrun-version"], API_VERSION);
});

test("a platform that does not know API_VERSION yet: asked once more in its newest, and answered", async () => {
  const older = "2026-12-13";
  const s = await serve({
    "/v1/schedule": (_b, _q, h) =>
      h["foldrun-version"] === older
        ? { scheduled: [{ ...row, workspace: "shorts", steps: 2 }] }
        : failing(400, envelope("invalid_request_error", `unknown API version ${h["foldrun-version"]} — this server knows 2026-10-01, ${older}`, { code: "unknown_api_version", known: ["2026-10-01", older] })),
  });
  const r = await at(s.url, "schedule");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Asia\/Tehran · 2 steps/);
  assert.deepEqual(
    s.seen.map((x) => x.headers["foldrun-version"]),
    [API_VERSION, older],
  );
});

test("a version refusal in the envelope is still read as one (it was missed: code and known sit inside error)", async () => {
  const s = await serve(
    { "/v1/schedule": () => failing(400, envelope("invalid_request_error", "unknown API version x — this server knows 2026-01-15", { code: "unknown_api_version", known: ["2026-01-15"] })) },
    { headers: { "x-foldrun-cli": "1.9.0" } },
  );
  const r = await at(s.url, "schedule");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /answers API versions up to 2026-01-15.*older than the CLI.*npm i -g foldrun@1\.9\.0/s);
  assert.equal(s.seen.length, 1, "nothing this CLI reads: not asked again");
});

test("a refusal in the envelope prints its sentence, not [object Object]", async () => {
  const s = await serve({ "/v1/schedule": () => failing(403, envelope("permission_error", "this key may not read the schedule")) });
  const r = await at(s.url, "schedule");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /this key may not read the schedule/);
  assert.doesNotMatch(r.out, /object Object/);
});

test("two reads at once to an older platform: each steps back, neither fails because the other got there first", async () => {
  const older = "2026-12-13";
  let n = 0;
  const refuse = () => failing(400, envelope("invalid_request_error", "unknown API version", { code: "unknown_api_version", known: ["2026-10-01", older] }));
  const s = await serve({
    "/v1/organization/usage": refuse,
    "/v1/organization/usage/history": async () => {
      // the second refusal arrives after the first has already been settled
      n++;
      await new Promise((r) => setTimeout(r, 150));
      return refuse();
    },
    "/v1/team/usage": (_b, _q, h) => h["foldrun-version"] === older ? { totals: { costUsd: 0, steps: 0 }, bySize: [] } : refuse(),
    "/v1/team/usage/history": (_b, _q, h) => h["foldrun-version"] === older ? { days: [] } : refuse(),
  });
  const r = await at(s.url, "usage");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /answers API versions up to|older than the CLI|no longer answers/, r.out);
  assert.equal(n, 1, "the history read was refused once");
  for (const route of ["/v1/team/usage", "/v1/team/usage/history"]) {
    assert.deepEqual(s.seen.filter((x) => x.url === route).map((x) => x.headers["foldrun-version"]), [older]);
  }
});

const refuseUnless = (ok: string, known: string[]) => (h: Record<string, unknown>) =>
  h["foldrun-version"] === ok ? null : failing(400, envelope("invalid_request_error", "unknown API version", { code: "unknown_api_version", known }));

test("a retry that lands on an older platform steps back too (a 502 first, then the refusal)", async () => {
  const older = "2026-12-13";
  let n = 0;
  const s = await serve({
    "/v1/schedule": (_b, _q, h) => {
      if (n++ === 0) return failing(502, { error: "bad gateway" });
      return refuseUnless(older, ["2026-10-01", older])(h) ?? { scheduled: [{ ...row, agents: 2 }] };
    },
  });
  const r = await at(s.url, "schedule");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /2 steps/);
  assert.equal(s.seen.at(-1)!.headers["foldrun-version"], older);
});

test("a refusal about another date (an account pin in the body) is not asked again in an older version", async () => {
  const s = await serve({
    "PATCH /v1/organization/api": () => failing(400, envelope("invalid_request_error", "unknown API version 2026-09-25", { code: "unknown_api_version", known: ["2026-10-01", API_VERSION] })),
  });
  const r = await at(s.url, "api", "version", "pin", "2026-09-25");
  s.close();
  assert.notEqual(r.code, 0);
  assert.equal(s.seen.length, 1, "one PATCH, in the CLI's own version");
  assert.equal(s.seen[0].headers["foldrun-version"], API_VERSION);
  assert.match(r.out, /unknown API version 2026-09-25/, "the platform's own words");
  assert.doesNotMatch(r.out, /npm i -g|older than the CLI/, "not a CLI mismatch");
});

test("busy in the envelope, with no Retry-After header: its retry_after is read inside error", async () => {
  const { doorBusy } = await import("../src/commands.mjs");
  const res = new Response(JSON.stringify(envelope("overloaded_error", "busy", { code: "busy_install", retry_after: 120 })), { status: 503 });
  assert.deepEqual(await doorBusy(res), { seconds: 120 });
});

test("fallbackVersion: the refused one is never asked again, and the CLI's own may be (a platform upgraded under a running process)", () => {
  assert.equal(fallbackVersion(["2026-10-01", API_VERSION], "2026-12-13"), API_VERSION);
  assert.equal(fallbackVersion(["2026-10-01", "2026-12-13"]), "2026-12-13");
  assert.equal(fallbackVersion(["2026-12-13"], "2026-12-13"), null);
});

test("a rolling deploy: the retry reaches a server older still, and the CLI steps back once more", async () => {
  let n = 0;
  const s = await serve({
    "/v1/schedule": (_b, _q, h) => {
      n++;
      if (h["foldrun-version"] === "2026-10-01") return { scheduled: [{ ...row, steps: 4 }] };
      // the first server knows 12-13, the next only 10-01
      return failing(400, envelope("invalid_request_error", "unknown API version", { code: "unknown_api_version", known: n === 1 ? ["2026-10-01", "2026-12-13"] : ["2026-10-01"] }));
    },
  });
  const r = await at(s.url, "schedule");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /4 steps/);
  assert.deepEqual(s.seen.map((x) => x.headers["foldrun-version"]), [API_VERSION, "2026-12-13", "2026-10-01"]);
});

test("requests go with project names; a platform asked in an earlier version gets the names it reads", () => {
  const url = new URL("https://api.example/v1/secrets?project=sales&limit=5");
  const body = JSON.stringify({ name: "X", project: "sales", projects: ["a"], ifProjects: null, allProjects: true, value: "v" });
  const now = projectRequestFor(API_VERSION, "PATCH", url, body);
  assert.equal(now.url, url);
  assert.equal(now.body, body);
  const before = projectRequestFor("2026-12-28", "PATCH", url, body);
  assert.equal(before.url.search, "?limit=5&workspace=sales");
  assert.deepEqual(JSON.parse(String(before.body)), { name: "X", workspace: "sales", workspaces: ["a"], ifWorkspaces: null, allWorkspaces: true, value: "v" });
  assert.equal(String(url), "https://api.example/v1/secrets?project=sales&limit=5", "the caller's URL is left as it was");
});

test("the nested places follow the top level, and nothing else nested is touched", () => {
  const onboarding = projectRequestFor("2026-10-01", "PATCH", new URL("https://api.example/v1/me/onboarding"), JSON.stringify({ checklist: { project: "sales", dismissed: true } }));
  assert.deepEqual(JSON.parse(String(onboarding.body)), { checklist: { workspace: "sales", dismissed: true } });
  const mail = projectRequestFor("2026-12-14", "PATCH", new URL("https://api.example/v1/me/notifications"), JSON.stringify({ preferences: [{ category: "runs", enabled: true, project: "sales" }] }));
  assert.deepEqual(JSON.parse(String(mail.body)), { preferences: [{ category: "runs", enabled: true, workspace: "sales" }] });
  const run = projectRequestFor("2026-12-14", "POST", new URL("https://api.example/v1/projects/sales/flows/f/run"), JSON.stringify({ inputs: { project: "theirs" } }));
  assert.deepEqual(JSON.parse(String(run.body)), { inputs: { project: "theirs" } });
});

test("other protocols' doors and non-JSON bodies go as they are", () => {
  const body = JSON.stringify({ project: "theirs" });
  assert.equal(projectRequestFor("2026-10-01", "POST", new URL("https://api.example/v1/messages"), body).body, body);
  assert.equal(projectRequestFor("2026-10-01", "POST", new URL("https://api.example/v1/inbound/x"), body).body, body);
  assert.equal(projectRequestFor("2026-10-01", "POST", new URL("https://api.example/v1/keys"), "not json").body, "not json");
});
