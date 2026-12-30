// `foldrun report <run>` says why each failed step failed, and each failed
// try, in the run's fixed kinds (FOL-657); --json carries the platform's
// steps[].failure and tries[].failure as they came.
//
//   node --test tests/cli-report-failure.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { serve, at, WORKSPACES } from "./fake-platform.ts";
import { stepFailureLines } from "../src/commands.mjs";

const failure = (kind: string, message: string) => ({ class: "timeout", kind, message, fix: null, reason: message });
const run = {
  id: "run-why", flow: "watch", status: "failed",
  startedAt: "2026-12-02T10:00:00.000Z", finishedAt: "2026-12-02T10:11:00.000Z",
  failure: { agent: "coder", ...failure("timeout", "The step ran past its timeout: of 600 s.") },
  steps: [
    { agent: "reader", group: 1, status: "completed", attempts: 1, events: [], result: "ok" },
    {
      agent: "coder", group: 2, status: "failed", attempts: 2, events: [], result: null,
      failure: failure("timeout", "The step ran past its timeout: of 600 s."),
      tries: [
        { n: 1, status: "failed", costUsd: 0, tokens: null, computeSecs: 5, startedAt: "a", finishedAt: "b", error: "network: x", failure: failure("network", "api.example.com is not a site this step may reach.") },
        { n: 2, status: "failed", costUsd: 0, tokens: null, computeSecs: 600, startedAt: "c", finishedAt: "d", error: "timed out", failure: failure("timeout", "The step ran past its timeout: of 600 s.") },
      ],
    },
  ],
};

test("report prints a failed step's kind and each failed try's", async () => {
  const s = await serve({ "/v1/projects": () => WORKSPACES, "/v1/projects/blog-desk/runs/run-why": () => run });
  const r = await at(s.url, "report", "run-why", "--to", "blog-desk");
  const j = await at(s.url, "report", "run-why", "--to", "blog-desk", "--json");
  s.close();
  assert.match(r.out, /✗ failed: timeout — The step ran past its timeout: of 600 s\./);
  assert.match(r.out, /try 1: network · try 2: timeout/);
  const parsed = JSON.parse(j.out.slice(j.out.indexOf("{")));
  assert.equal(parsed.steps[1].failure.kind, "timeout");
  assert.equal(parsed.steps[1].tries[0].failure.kind, "network");
});

test("stepFailureLines: nothing for a step that did not fail or an older platform; one try's kind alone when the step has none", () => {
  assert.deepEqual(stepFailureLines({ status: "completed" }), []);
  assert.deepEqual(stepFailureLines({ status: "failed", tries: [{ status: "failed", error: "x" }] }), [], "a platform from before FOL-657");
  assert.deepEqual(stepFailureLines({ failure: failure("memory", "Out of memory.") , tries: [{ failure: failure("memory", "x") }] }), ["failed: memory — Out of memory."], "one failed try says nothing more than the step");
  assert.deepEqual(stepFailureLines({ tries: [{ failure: failure("model", "x") }, { status: "completed" }] }), ["try 1: model"], "a step that recovered still shows the try that failed");
  assert.deepEqual(stepFailureLines({ failure: failure("budget", "Over budget."), tries: [{ failure: failure("model", "x") }] }), ["failed: budget — Over budget.", "try 1: model"], "a lone try of another kind is said (Codex)");
});

test("the failed step's red line is its own reason, not an earlier try's error (Codex)", async () => {
  const budget = {
    id: "run-budget", flow: "watch", status: "failed", startedAt: "2026-12-02T10:00:00.000Z", finishedAt: "2026-12-02T10:02:00.000Z",
    steps: [{
      agent: "coder", group: 1, status: "failed", attempts: 1, events: [], result: null,
      failure: { ...failure("budget", "Over budget."), reason: "over budget: the run spent its $1.00" },
      tries: [{ n: 1, status: "failed", costUsd: 1, tokens: null, computeSecs: 5, startedAt: "a", finishedAt: "b", error: "the model stream ended early", failure: failure("model", "The model's process failed.") }],
    }],
  };
  const s = await serve({ "/v1/projects": () => WORKSPACES, "/v1/projects/blog-desk/runs/run-budget": () => budget });
  const r = await at(s.url, "report", "run-budget", "--to", "blog-desk");
  s.close();
  assert.match(r.out, /over budget: the run spent its \$1\.00/);
  assert.doesNotMatch(r.out, /the model stream ended early/);
  assert.match(r.out, /try 1: model/);
});

test("stepFailureLines: a try that failed because of us says it was not charged, on a step that recovered too (FOL-662)", () => {
  const tries = [{ n: 1, status: "failed", ours: "pod_gone" }, { n: 2, status: "completed" }];
  assert.deepEqual(stepFailureLines({ status: "completed", tries }), ["try 1: not charged — it failed because of us"]);
});
