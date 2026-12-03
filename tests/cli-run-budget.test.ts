// FOL-669: a run's budget from the CLI — `invoke --budget` sends the start's
// budget (none is null), `approvals` lists a budget gate with its figures,
// and `approve`/`reject` answer it by naming the gate: --raise continues
// with more, plain approve once, reject stops.
//
//   node --test tests/cli-run-budget.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { serve, at, WORKSPACES } from "./fake-platform.ts";
import { budgetFlag, raiseToUsd } from "../src/commands.mjs";

test("budgetFlag: USD to whole cents; none is null; out of range or bare is refused", () => {
  assert.equal(budgetFlag(undefined), undefined);
  assert.equal(budgetFlag("2"), 2);
  assert.equal(budgetFlag("$1.234"), 1.23);
  assert.equal(budgetFlag("none"), null);
  assert.throws(() => budgetFlag(true), /amount in USD/);
  assert.throws(() => budgetFlag("0"), /0\.01 to 100000/);
  assert.throws(() => budgetFlag("lots"), /not an amount/);
});

// The platform's OpenAPI document, as one that holds a run's budget (or not) lists a flow start.
const openapi = (withBudget: boolean) => () => ({
  paths: { "/v1/workspaces/{workspace}/flows/{flow}/run": { post: { requestBody: { content: { "application/json": { schema: { type: "object", properties: { task: { type: "string" }, ...(withBudget ? { budget: { type: ["number", "null"] } } : {}) } } } } } } } },
});

test("invoke --budget sends budget; --budget none sends null; without it nothing", async () => {
  const s = await serve({
    "/v1/openapi.json": openapi(true),
    "POST /v1/workspaces/rank-desk/flows/weekly/run": () => ({ ok: true, runId: "run-2", steps: 1, test: false }),
  });
  try {
    assert.equal((await at(s.url, "invoke", "weekly", "--to", "rank-desk", "--task", "x", "--budget", "2.5")).code, 0);
    assert.equal(JSON.parse(s.seen.at(-1)!.body).budget, 2.5);
    assert.equal((await at(s.url, "invoke", "weekly", "--to", "rank-desk", "--task", "x", "--budget", "none")).code, 0);
    assert.equal(JSON.parse(s.seen.at(-1)!.body).budget, null);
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
      "POST /v1/workspaces/rank-desk/flows/weekly/run": () => ({ ok: true, runId: "run-3", steps: 1, test: false }),
    });
    try {
      const r = await at(s.url, "invoke", "weekly", "--to", "rank-desk", "--task", "x", "--budget", "2");
      assert.notEqual(r.code, 0);
      assert.match(r.out, /does not hold a run's own budget yet .* nothing was started/);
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
  "/v1/workspaces": () => WORKSPACES,
  "/v1/workspaces/blog-desk/runs/run-b": () => run,
  "POST /v1/workspaces/blog-desk/runs/run-b/approve": () => decided,
});

test("approvals lists a budget gate once, with spent, budget and how to answer it", async () => {
  const s = await serve({
    "/v1/approvals": () => ({ approvals: [{ workspace: "blog-desk", runId: "run-b", flow: "build", step: 1, agent: "b", question: "go", asked: false, startedAt: run.startedAt, waitingSince: gate.at, budget: { gate: "bg-1", spentUsd: 2.4, ceilingUsd: 2, steps: 2 } }] }),
    "/v1/workspaces/blog-desk/runs/run-b": () => run,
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
  const s = await serve({ ...platform(), "/v1/workspaces/blog-desk/runs/run-b": () => credited });
  const r = await at(s.url, "approve", "run-b", "--to", "blog-desk", "--yes", "--raise", "300");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /spent 240 credits of its 200 credits budget/);
  assert.match(r.out, /continuing with 300 credits more: the budget becomes 540 credits/);
  assert.deepEqual(JSON.parse(s.seen.find((x) => x.method === "POST")!.body), { decision: "approve", gate: "bg-1", raise: 3 });
});
