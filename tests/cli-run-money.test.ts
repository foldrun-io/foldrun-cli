// `foldrun report <run-id>` shows what a run was charged once it settles, and
// its estimate until then (FOL-157).
//
//   node --test tests/cli-run-money.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { serve, at } from "./fake-platform.ts";

const run = (over: Record<string, unknown>) => ({
  id: "run-m1", flow: "daily", status: "completed", startedAt: new Date(Date.now() - 60_000).toISOString(), finishedAt: new Date().toISOString(),
  steps: [{ agent: "writer", status: "completed", costUsd: 0.01, events: [], result: "ok" }], ...over,
});

for (const [label, over, expect] of [
  ["settled", { chargedUsd: 0.0512, estimatedUsd: 0.05, settled: true }, /charged \$0\.0512/],
  ["not settled", { chargedUsd: null, estimatedUsd: 0.05, settled: false }, /\$0\.0500 estimated, not settled yet/],
] as const) {
  test(`report shows the run's money — ${label}`, async () => {
    const s = await serve({ "/v1/workspaces/desk/runs/run-m1": () => run(over), "/v1/workspaces": () => ({ workspaces: [{ name: "desk" }] }), "/v1/workspaces/desk/runs": () => ({ runs: [run(over)] }) });
    const r = await at(s.url, "report", "run-m1", "--to", "desk");
    s.close();
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, expect);
  });
}

// FOL-658: each step's own money — charged once settled, its estimate until
// then (the fixer's retries and the try still going in it), its token price
// beside; an older platform sends neither and the token price shows alone.
for (const [label, step, expect, not] of [
  ["a settled step", { chargedUsd: 11.56, estimatedUsd: 11.56, costUsd: 11.56 }, /fixer\s+.*charged \$11\.5600, \$11\.5600 in tokens/, null],
  ["a step still going", { chargedUsd: null, estimatedUsd: 8.76, costUsd: 5.3 }, /fixer\s+.*≈\$8\.7600 estimated, \$5\.3000 in tokens/, null],
  ["an older platform", { costUsd: 5.3 }, /fixer\s+.*\$5\.3000/, /estimated ·|charged \$5/],
] as const) {
  test(`report shows each step's money — ${label}`, async () => {
    const over = { chargedUsd: null, estimatedUsd: 9, settled: false, steps: [{ agent: "fixer", status: "running", events: [], result: null, ...step }] };
    const s = await serve({ "/v1/workspaces/desk/runs/run-m1": () => run(over), "/v1/workspaces": () => ({ workspaces: [{ name: "desk" }] }), "/v1/workspaces/desk/runs": () => ({ runs: [run(over)] }) });
    const r = await at(s.url, "report", "run-m1", "--to", "desk");
    s.close();
    assert.match(r.out, expect);
    if (not) assert.doesNotMatch(r.out, not);
  });
}

// Owner, 3 Dec 2026: amounts show in credits at the platform's rate (the
// console's billing.credits_per_usd), never a rate the CLI holds; the
// providers' token price stays in dollars.
test("report shows the run's and each step's money in credits at the platform's rate", async () => {
  const over = { chargedUsd: null, estimatedUsd: 19.8, settled: false, creditsPerUsd: 100, steps: [{ agent: "fixer", status: "running", events: [], result: null, chargedUsd: null, estimatedUsd: 8.76, costUsd: 5.3 }] };
  const s = await serve({ "/v1/workspaces/desk/runs/run-m1": () => run(over), "/v1/workspaces": () => ({ workspaces: [{ name: "desk" }] }), "/v1/workspaces/desk/runs": () => ({ runs: [run(over)] }) });
  const r = await at(s.url, "report", "run-m1", "--to", "desk");
  s.close();
  assert.match(r.out, /1,980 credits estimated, not settled yet/);
  assert.match(r.out, /fixer\s+.*≈876 credits estimated, \$5\.3000 in tokens/);
});
