// FOL-669: a run's budget from the CLI — `invoke --budget` sends the start's
// budget (a removal is sent to the platform for its ceiling error), `approvals` lists a budget gate with its figures,
// and `approve`/`reject` answer it by naming the gate: --raise continues
// with more, plain approve once, reject stops.
//
//   node --test tests/cli-run-budget.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { serve, at, failing, WORKSPACES } from "./fake-platform.ts";
import { budgetFlag, raiseToUsd, run as runCommand } from "../src/commands.mjs";

test("budgetFlag: preserves the amount for ceiling validation and forwards explicit removal", () => {
  assert.equal(budgetFlag(undefined), undefined);
  assert.equal(budgetFlag("2"), 2);
  assert.equal(budgetFlag("$1.234"), 1.234);
  assert.equal(budgetFlag("none"), null);
  assert.throws(() => budgetFlag(true), /amount in USD/);
  assert.throws(() => budgetFlag("0"), /0\.01 to 100000/);
  assert.throws(() => budgetFlag("lots"), /not an amount/);
});

// The platform's OpenAPI document, as one that holds a run's budget (or not) lists a flow start.
const openapi = (withBudget: boolean) => () => ({
  paths: { "/v1/projects/{workspace}/flows/{flow}/run": { post: { requestBody: { content: { "application/json": { schema: { type: "object", properties: { task: { type: "string" }, caps: { type: "object" }, ...(withBudget ? { budget: { type: "number" } } : {}) } } } } } } } },
});

test("invoke honours a lower budget and surfaces the ceiling on attempts to raise or remove it", async () => {
  const s = await serve({
    "/v1/openapi.json": openapi(true),
    "POST /v1/projects/rank-desk/flows/weekly/run": (body) => {
      const { budget } = JSON.parse(body);
      return budget === null || budget > 3
        ? failing(400, { error: "budget may only tighten its ceiling ($3.00)" })
        : { ok: true, runId: "run-2", steps: 1, test: false, launchCapsHeld: budget !== undefined };
    },
  });
  try {
    assert.equal((await at(s.url, "invoke", "weekly", "--to", "rank-desk", "--task", "x", "--budget", "2.5")).code, 0);
    assert.equal(JSON.parse(s.seen.at(-1)!.body).budget, 2.5);
    for (const amount of ["none", "3.01"]) {
      const refused = await at(s.url, "invoke", "weekly", "--to", "rank-desk", "--task", "x", "--budget", amount);
      assert.notEqual(refused.code, 0);
      assert.match(refused.out, /budget.*ceiling.*\$3\.00/);
    }
    assert.equal((await at(s.url, "invoke", "weekly", "--to", "rank-desk", "--task", "x")).code, 0);
    assert.equal("budget" in JSON.parse(s.seen.at(-1)!.body), false);
  } finally {
    s.close();
  }
});

test("invoke --budget on a platform that does not hold a run's budget starts nothing (Codex FOL-669 r4)", async () => {
  for (const doc of [openapi(false), () => ({})]) {
    const s = await serve({
      "/v1/openapi.json": doc,
      "POST /v1/projects/rank-desk/flows/weekly/run": () => ({ ok: true, runId: "run-3", steps: 1, test: false }),
    });
    try {
      const r = await at(s.url, "invoke", "weekly", "--to", "rank-desk", "--task", "x", "--budget", "2");
      assert.notEqual(r.code, 0);
      assert.match(r.out, /does not enforce tighten-only budgets .* nothing was started/);
      assert.ok(!s.seen.some((x) => x.method === "POST"), "no start was sent");
      // Without --budget it starts as it always did.
      assert.equal((await at(s.url, "invoke", "weekly", "--to", "rank-desk", "--task", "x")).code, 0);
    } finally {
      s.close();
    }
  }
});

const gate = { id: "bg-1", at: "2026-12-03T01:00:00.000Z", spentUsd: 2.4, ceilingUsd: 2, steps: 2 };
const held = (agent: string) => ({ agent, group: 2, status: "awaiting-approval", attempts: 0, costUsd: null, events: [], result: null, instruction: "go", budgetGate: gate });
const run = {
  id: "run-b", flow: "build", status: "awaiting-approval", startedAt: "2026-12-03T00:50:00.000Z", finishedAt: null, summary: null, budgetUsd: 2,
  steps: [{ agent: "a", group: 1, status: "completed", attempts: 1, costUsd: 2.4, events: [] }, held("b"), held("c")],
};
const platform = (decided: unknown = { ok: true, steps: [1, 2] }) => ({
  "/v1/projects": () => WORKSPACES,
  "/v1/projects/blog-desk/runs/run-b": () => run,
  "POST /v1/projects/blog-desk/runs/run-b/approve": () => decided,
});

test("approvals lists a budget gate once, with spent, budget and how to answer it", async () => {
  const s = await serve({
    "/v1/approvals": () => ({ approvals: [{ workspace: "blog-desk", runId: "run-b", flow: "build", step: 1, agent: "b", question: "go", asked: false, startedAt: run.startedAt, waitingSince: gate.at, budget: { gate: "bg-1", spentUsd: 2.4, ceilingUsd: 2, steps: 2 } }] }),
    "/v1/projects/blog-desk/runs/run-b": () => run,
  });
  const r = await at(s.url, "approvals");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /budget gate · spent \$2\.40 of \$2\.00 · holds 2 steps/);
  assert.match(r.out, /--raise <usd>/);
});

test("approve --raise names the gate and sends the raise, saying what the budget becomes", async () => {
  const s = await serve(platform());
  const r = await at(s.url, "approve", "run-b", "--to", "blog-desk", "--yes", "--raise", "3");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /the budget becomes \$5\.40/);
  assert.match(r.out, /continued with more — budget \$5\.40 \(2 steps\)/);
  assert.deepEqual(JSON.parse(s.seen.find((x) => x.method === "POST")!.body), { decision: "approve", gate: "bg-1", raise: 3 });
});

test("approve without --raise continues once; on a pipe without --yes it sends nothing", async () => {
  const s = await serve(platform());
  const refused = await at(s.url, "approve", "run-b", "--to", "blog-desk");
  assert.notEqual(refused.code, 0);
  assert.equal(s.seen.filter((x) => x.method === "POST").length, 0);
  const r = await at(s.url, "approve", "run-b", "--to", "blog-desk", "--yes");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /continued once/);
  assert.deepEqual(JSON.parse(s.seen.find((x) => x.method === "POST")!.body), { decision: "approve", gate: "bg-1" });
});

test("reject stops at the gate with the note as the reason; --raise with reject is refused", async () => {
  const s = await serve(platform());
  const bad = await at(s.url, "reject", "run-b", "--to", "blog-desk", "--raise", "3");
  assert.notEqual(bad.code, 0);
  assert.match(bad.out, /--raise goes with approve/);
  const r = await at(s.url, "reject", "run-b", "--to", "blog-desk", "--note", "too dear");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /stopped at the budget gate/);
  assert.deepEqual(JSON.parse(s.seen.find((x) => x.method === "POST")!.body), { decision: "reject", gate: "bg-1", reason: "too dear" });
});

test("at a gate that shows credits, --raise is credits ($ for dollars), and the figures read in credits", async () => {
  assert.equal(raiseToUsd("300", { creditsPerUsd: 100 }), 3);
  assert.equal(raiseToUsd("$3", { creditsPerUsd: 100 }), 3);
  assert.equal(raiseToUsd("3", {}), 3);
  assert.equal(raiseToUsd("0.5", { creditsPerUsd: 100 }), null, "half a credit is under a cent");
  const credited = { ...run, steps: run.steps.map((s) => (s.status === "awaiting-approval" ? { ...s, budgetGate: { ...gate, creditsPerUsd: 100 } } : s)) };
  const s = await serve({ ...platform(), "/v1/projects/blog-desk/runs/run-b": () => credited });
  const r = await at(s.url, "approve", "run-b", "--to", "blog-desk", "--yes", "--raise", "300");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /spent 240 credits of its 200 credits budget/);
  assert.match(r.out, /continuing with 300 credits more: the budget becomes 540 credits/);
  assert.deepEqual(JSON.parse(s.seen.find((x) => x.method === "POST")!.body), { decision: "approve", gate: "bg-1", raise: 3 });
});

test("an upgraded OpenAPI response cannot vouch for an older replica's start", async t => {
  const requests: { method: string; url: URL }[] = [];
  t.mock.method(globalThis, "fetch", async (input: URL, init: RequestInit) => {
    const url = new URL(input);
    requests.push({ method: init.method ?? "GET", url });
    switch (url.pathname) {
      case "/v1/openapi.json": return Response.json(openapi(true)());
      case "/v1/projects/rank-desk/flows/weekly/run": return Response.json({ ok: true, runId: "run-unconfirmed", budget: null });
      case "/v1/projects/rank-desk/runs/run-unconfirmed/stop": return Response.json({ ok: true });
      default: throw new Error(`unexpected request: ${url}`);
    }
  });
  for (const options of [{ caps: '{"max_turns":5}' }, { budget: "none" }]) {
    await assert.rejects(runCommand("invoke", ["weekly"], {
      url: "https://api.example.test", to: "rank-desk", token: "fake", task: "x", wait: true, ...options,
    }, ".", undefined), /without holding it to the launch caps.*it was stopped/);
  }
  const starts = requests.filter(x => x.method === "POST" && x.url.pathname.endsWith("/run"));
  assert.equal(starts.length, 2);
  assert.ok(starts.every(x => !x.url.searchParams.has("wait")), "verify the receipt before waiting");
  assert.equal(requests.filter(x => x.method === "POST" && x.url.pathname.endsWith("/stop")).length, 2);
});


test("a capped eval refuses an older start replica without retrying on an older version", async (t) => {
  const versions: (string | null)[] = [];
  const route = "/v1/projects/{workspace}/evals/{evalName}/run";
  const doc = { paths: { [route]: { post: { requestBody: { content: { "application/json": {
    schema: { properties: { budget: { type: "number" }, caps: { type: "object" } } },
  } } } } } } };
  t.mock.method(globalThis, "fetch", async (input: URL | string, init?: RequestInit) => {
    const { pathname } = new URL(input);
    if (pathname === "/v1/openapi.json") return Response.json(doc);
    if (pathname === "/v1/projects/rank-desk/evals") return Response.json({ evals: [{ name: "quality" }] });
    if (pathname === "/v1/projects/rank-desk/evals/quality/run" && init?.method === "POST") {
      const version = new Headers(init.headers).get("foldrun-version");
      versions.push(version);
      if (version === "2026-12-23") {
        return Response.json({ error: "unknown API version 2026-12-23", code: "unknown_api_version", known: ["2026-12-21"] }, { status: 400 });
      }
      return Response.json({ started: true, runId: "uncapped" }, { status: 202 });
    }
    throw new Error(`unexpected request to ${pathname}`);
  });
  await assert.rejects(runCommand("eval", ["quality"], { to: "rank-desk", url: "https://rollout.example.test", token: "fixture", budget: "1" }, process.cwd(), null),
    /required API version 2026-12-23.*nothing was started/);
  assert.deepEqual(versions, ["2026-12-23"]);
});
