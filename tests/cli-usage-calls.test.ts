// `foldrun usage --calls` (FOL-581): how the account's gateway calls went.
//
//   node --test tests/cli-usage-calls.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { serve, at } from "./fake-platform.ts";

const ROW = { key: "claude-desktop", calls: 40, failed: 1, limited: 2, p50: 900, p95: 4100, inputTokens: 5000, outputTokens: 800, toolCalls: 12, parallelRuns: 3, repeated: 4, toolErrors: 1 };
const CALL = { id: "a", at: "2026-11-30T10:00:00.000Z", client: "claude-desktop", model: "claude-sonnet-5-5", status: 200, ms: 1500, tools: 30, toolCalls: 3, parallelCalls: 3, repeatedCalls: 2, toolErrors: 0, stopReason: "tool_use" };

test("usage --calls: totals by client and model", async () => {
  const s = await serve({ "/v1/account/diagnostics": () => ({ days: 7, byClient: [ROW], byModel: [{ ...ROW, key: "claude-sonnet-5-5" }] }) });
  const r = await at(s.url, "usage", "--calls", "--days", "3");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.equal(s.seen[0].query.get("days"), "3");
  assert.match(r.out, /by client/);
  assert.match(r.out, /claude-desktop +40 +1 +2 +900\/4100 +12 +3 +1/);
  assert.match(r.out, /by model/);
});

test("usage --calls --parallel 2 lists the newest calls and passes the filter", async () => {
  const s = await serve({ "/v1/account/diagnostics/calls": () => ({ calls: [CALL] }) });
  const r = await at(s.url, "usage", "--calls", "--parallel", "2", "--errors");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.equal(s.seen[0].query.get("parallel"), "2");
  assert.equal(s.seen[0].query.get("errors"), "1");
  assert.match(r.out, /claude-desktop +claude-sonnet-5-5 +200 +1500ms +tools 30\/3\/3\/0/);
  assert.match(r.out, /repeated 2/);
});

test("usage --calls refuses a window over 14 days", async () => {
  const s = await serve({});
  const r = await at(s.url, "usage", "--calls", "--days", "30");
  s.close();
  assert.notEqual(r.code, 0);
  assert.match(r.out, /1 to 14/);
});
