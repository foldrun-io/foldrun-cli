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
  // FOL-660: what it costs to run (the providers' price for its tokens) beside the charge, never in place of it
  ["spend beside the charge", { chargedUsd: 0.0512, estimatedUsd: 0.05, spendUsd: 22.5, settled: true }, /charged \$0\.0512 · \$22\.5000 in model tokens/],
  ["spend beside the estimate", { chargedUsd: null, estimatedUsd: 0.98, spendUsd: 22.5, settled: false }, /\$0\.9800 estimated, not settled yet · \$22\.5000 in model tokens/],
] as const) {
  test(`report shows the run's money — ${label}`, async () => {
    const s = await serve({ "/v1/workspaces/desk/runs/run-m1": () => run(over), "/v1/workspaces": () => ({ workspaces: [{ name: "desk" }] }), "/v1/workspaces/desk/runs": () => ({ runs: [run(over)] }) });
    const r = await at(s.url, "report", "run-m1", "--to", "desk");
    s.close();
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, expect);
  });
}
