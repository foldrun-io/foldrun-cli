// `foldrun usage --calls` (FOL-581): how the account's gateway calls went.
//
//   node --test tests/cli-usage-calls.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { serve, at } from "./fake-platform.ts";

const ROW = { key: "claude-desktop", calls: 40, failed: 1, limited: 2, p50: 900, p95: 4100, inputTokens: 5000, outputTokens: 800, toolCalls: 12, parallelRuns: 3, repeated: 4, toolErrors: 1 };
const CALL = { id: "a", at: "2026-11-30T10:00:00.000Z", client: "claude-desktop", model: "claude-sonnet-5-5", status: 200, ms: 1500, tools: 30, toolCalls: 3, parallelCalls: 3, repeatedCalls: 2, toolErrors: 0, stopReason: "tool_use" };

test("usage --calls: totals by client and model", async () => {
  const s = await serve({ "/v1/organization/diagnostics": () => ({ days: 7, byClient: [ROW], byModel: [{ ...ROW, key: "claude-sonnet-5-5" }] }) });
  const r = await at(s.url, "usage", "--calls", "--days", "3");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.equal(s.seen[0].query.get("days"), "3");
  assert.match(r.out, /by client/);
  assert.match(r.out, /claude-desktop +40 +1 +2 +900\/4100 +12 +3 +1/);
  assert.match(r.out, /by model/);
});

test("usage --calls --parallel 2 lists the newest calls and passes the filter", async () => {
  const s = await serve({ "/v1/organization/diagnostics/calls": () => ({ calls: [CALL] }) });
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

test("usage --calls --trace: on, show, forget", async () => {
  const s = await serve({ "/v1/organization/diagnostics/trace": () => ({ ok: true, on: true, until: "2026-11-30T12:00:00.000Z", steps: [{ id: "1", at: "2026-11-30T11:30:05.000Z", callId: "c", client: "Claude", tool: "tabs_context_mcp", input: "{\"createIfEmpty\":true}" }] }) });
  let r = await at(s.url, "usage", "--calls", "--trace", "on", "--minutes", "10");
  assert.equal(r.code, 0, r.out);
  assert.equal(s.seen[0].method, "POST");
  assert.match(r.out, /trace on until 2026-11-30T12:00/);
  r = await at(s.url, "usage", "--calls", "--trace");
  assert.match(r.out, /11:30:05 +Claude +tabs_context_mcp +\{"createIfEmpty":true\}/);
  r = await at(s.url, "usage", "--calls", "--trace", "forget");
  s.close();
  assert.equal(s.seen[2].method, "DELETE");
  assert.equal(s.seen[2].query.get("forget"), "1");
  r = await at("http://127.0.0.1:1", "usage", "--calls", "--trace", "sideways");
  assert.match(r.out, /--trace takes on, off or forget/);
});

test("turnSummaryLine: silent for a short turn, plain for a long one, a hint only when no limit is set (FOL-600)", async () => {
  const { turnSummaryLine } = await import("../src/commands.mjs");
  const plain = (/** @type {string | null} */ x) => (x ?? "").replace(/\x1b\[[0-9;]*m/g, "").trim();
  assert.equal(turnSummaryLine(2, 20_000, "end_turn", null), null);
  assert.equal(plain(turnSummaryLine(12, 250_000, "end_turn", null)), "12 model steps · 4m10s · last call ended: end_turn");
  assert.match(plain(turnSummaryLine(30, 90_000, "tool_use", null)), /\/permissions steps 25 asks after 25 tool steps in a row/);
  assert.doesNotMatch(plain(turnSummaryLine(30, 90_000, "tool_use", 25)), /permissions steps/);
  assert.match(plain(turnSummaryLine(8, 70_000, "tool_use", null, true)), /stopped by you/);
});

test("usage --calls --list flags a call cut off at the output limit (FOL-600)", async () => {
  const s = await serve({ "/v1/organization/diagnostics/calls": () => ({ calls: [{ ...CALL, stopReason: "max_tokens" }, { ...CALL, id: "b", stopReason: "end_turn" }] }) });
  const r = await at(s.url, "usage", "--calls", "--list");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /max_tokens — cut off at the output limit/);
  assert.equal(r.out.match(/cut off/g)?.length, 1, "only the max_tokens call is flagged");
});
