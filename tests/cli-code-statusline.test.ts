// The status line under the prompt (FOL-269): its fields, and rows broken between them.
import test from "node:test";
import assert from "node:assert/strict";
import { statusFields, wrapFields } from "../src/code-statusline.mjs";

const now = Date.parse("2026-11-24T10:00:00Z");
const s = { label: "fix login", context: "code-tk", model: "claude-sonnet-5-5", effort: "high", mode: "local", costUsd: 0.12, measure: { local: { tokens: 5_412, at: now - 10 * 60_000 } } };

test("statusFields: name, id, model, effort, size, cache, place, spend — in that order", () => {
  assert.deepEqual(statusFields(s, { now, ttlMs: 3_600_000, model: () => "Sonnet 5.5", cost: (u) => `$${u.toFixed(2)}` }), ["fix login", "code-tk", "Sonnet 5.5", "effort high", "5.4k tokens", "cache 50m left", "this computer", "$0.12"]);
  assert.deepEqual(statusFields({ context: "code-x", mode: "cloud", effort: "default" }, { now, ttlMs: 1 }), ["new conversation", "code-x", "cloud"], "before a turn: only what is known");
  assert.ok(statusFields({ ...s, measure: { local: { tokens: 9, at: now - 7_200_000 } } }, { now, ttlMs: 3_600_000 }).includes("cache expired"));
  assert.ok(statusFields({ ...s, mode: "cloud" }, { now, ttlMs: 3_600_000 }).every((f) => !/tokens|cache/.test(f)), "the other side's measure is not this side's");
  assert.ok(statusFields({ ...s, measure: { local: { ...s.measure.local, stale: true } } }, { now, ttlMs: 3_600_000 }).includes("cache reset"), "after a tool change: not the countdown");
  assert.ok(statusFields({ context: "c", mode: "local", measure: { local: { tokens: 9, at: now, model: "m-local" } } }, { now, ttlMs: 9 }).includes("m-local"), "the model that served this side");
  const after = statusFields({ ...s, modelChanged: true }, { now, ttlMs: 3_600_000, model: () => "Sonnet 5.5" });
  assert.ok(after.includes("new model next") && !after.some((f) => /Sonnet|cache/.test(f)), "after /model: not the old model or its cache");
  assert.equal(statusFields({ label: "a\u001b[31mb" }, { now, ttlMs: 1 })[0], "a[31mb", "no control characters reach the screen");
});

test("wrapFields: one row when it fits; else broken between fields, never inside one; at most three rows", () => {
  const f = ["fix login", "code-tk", "Sonnet 5.5", "effort high", "5.4k tokens", "cache 50m left", "this computer"];
  assert.deepEqual(wrapFields(f, 200), [f.join(" · ")]);
  const rows = wrapFields(f, 30);
  assert.ok(rows.length > 1 && rows.length <= 3);
  for (const r of rows) assert.ok(r.length <= 30, r);
  const back = rows.join(" · ").split(" · ");
  assert.deepEqual(back, f.slice(0, back.length), "whole fields, in order");
  assert.equal(wrapFields(f, 12).length, 3, "three rows at most");
  assert.ok(wrapFields(["a-very-long-conversation-name"], 10)[0].length <= 10);
});

test("/permissions bypass is the first field, never the one left off (FOL-308)", async () => {
  const { BYPASS_FIELD } = await import("../src/code-statusline.mjs");
  const f = statusFields({ bypass: true, label: "x", context: "code-1", mode: "local" }, { ttlMs: 3_600_000 });
  assert.equal(f[0], BYPASS_FIELD);
  assert.ok(!statusFields({ label: "x", mode: "local" }, { ttlMs: 3_600_000 }).includes(BYPASS_FIELD));
});

test("sessionStats: a cloud run on two models is priced at the cheaper one; other providers' models are not called Claude Code's prices (Codex)", async () => {
  const { sessionStats } = await import("../src/code-cost.mjs");
  const rates = { rates: { margin: 1.2 }, catalogue: { models: { prices: [
    { provider: "anthropic", model: "claude-sonnet-5-5", inputPerMTok: 2.4, outputPerMTok: 12, cacheReadPerMTok: 0.12 },
    { provider: "anthropic", model: "claude-opus-5-5", inputPerMTok: 4.8, outputPerMTok: 24, cacheReadPerMTok: 0.24 },
    { provider: "deepseek", model: "deepseek-v4", inputPerMTok: 0.6, outputPerMTok: 2.4 },
  ] } } };
  const row = (model: string, extra = {}) => ({ kind: "cloud" as const, turn: 1, calls: 1, read: 1_000_000, cacheRead: 0, cacheWrite: 0, output: 0, paidBy: "plan", at: "2026-12-06T00:00:00Z", model, ...extra });
  const two = sessionStats([row("claude-opus-5-5, claude-sonnet-5-5", { costUsd: 3 })], rates);
  assert.equal(two.unpriced, 0, "no longer left out");
  assert.ok(Math.abs(two.claudeUsd - 2) < 1e-9, "the cheaper model's list price: 2.4 / 1.2");
  assert.equal(two.claudeOnly, true);
  const ds = sessionStats([row("deepseek-v4")], rates);
  assert.equal(ds.claudeOnly, false);
  assert.equal(sessionStats([row("claude-opus-5-5, mystery-model")], rates).unpriced, 1, "one model without a price: left out, as before");
  assert.equal(sessionStats([row(`${"claude-sonnet-5-5, ".repeat(7)}claude-op`.slice(0, 120))], rates).unpriced, 1, "a list cut at 120 characters: left out");
  const or = { ...rates, catalogue: { models: { prices: [...rates.catalogue.models.prices, { provider: "openrouter", model: "claude-sonnet", inputPerMTok: 3, outputPerMTok: 15 }] } } };
  assert.equal(sessionStats([row("openrouter/claude-sonnet")], or).claudeOnly, false, "OpenRouter's price for a Claude model is not Claude Code's");
  const f = (stats: any) => statusFields({ ...s, costUsd: 0 }, { now, ttlMs: 3_600_000, cost: (u) => `$${u.toFixed(2)}`, stats });
  assert.ok(f({ ...ds, koderUsd: 1 }).some((x) => x === "≈ session: foldrun code $1.00 · list price $0.50"), JSON.stringify(f({ ...ds, koderUsd: 1 })));
  assert.ok(f({ ...two, koderUsd: 3 }).some((x) => x === "≈ session: foldrun code $3.00 · Claude Code $2.00"));
});

test("sessionStats + applyCallCosts: the platform's charge and list price replace the estimate; the status line drops the ≈ (6 Dec 2026)", async () => {
  const { sessionStats, applyCallCosts } = await import("../src/code-cost.mjs");
  const mk = (model: string): import("../src/code-cost.mjs").CostRow => ({ kind: "local" as const, turn: 3, calls: 2, read: 50_000, cacheRead: 48_000, cacheWrite: 1_000, output: 400, paidBy: "plan", at: "2026-12-06T00:00:00Z", model });
  const rows = [mk("claude-opus-5-5")];
  assert.equal(applyCallCosts(rows, [{ model: "claude-opus-5-5", status: "open", listUsd: 0.01, chargedUsd: 0.012 }]), false, "a call still open: not yet");
  assert.equal(rows[0].costUsd, undefined);
  assert.equal(applyCallCosts(rows, [{ model: "claude-opus-5-5", status: "closed", listUsd: 0.01, chargedUsd: 0.012 }, { model: "claude-opus-5-5-20261101", status: "closed", listUsd: 0.005, chargedUsd: 0.006 }]), true);
  assert.equal(rows[0].listUsd, 0.015);
  assert.equal(rows[0].costUsd, 0.018);
  const two = [mk("claude-opus-5-5"), mk("claude-sonnet-5-5")];
  assert.equal(applyCallCosts(two, [{ model: "gpt-x", status: "closed", listUsd: 1, chargedUsd: 1.2 }]), false, "a call with no row of its model: the estimate stands");
  assert.equal(two[0].costUsd, undefined);
  const st = sessionStats(rows, null);
  assert.equal(st.fromPlatform, true);
  assert.ok(Math.abs(st.koderUsd - 0.018) < 1e-9 && Math.abs(st.claudeUsd - 0.015) < 1e-9, "no price list needed");
  const f = statusFields({ ...s, costUsd: 0 }, { now, ttlMs: 300_000, cost: (u) => `$${u.toFixed(3)}`, stats: { ...st, last: st } });
  assert.ok(f.includes("this request: foldrun code $0.018 · Claude Code $0.015"), JSON.stringify(f));
  assert.ok(f.includes("session: foldrun code $0.018 · Claude Code $0.015"));
});

test("applyCallCosts keeps the estimate unless every call of every row is priced exactly; the same name wins over a dated one (Codex, 6 Dec 2026)", async () => {
  const { applyCallCosts } = await import("../src/code-cost.mjs");
  const mk = (model: string, calls = 2): import("../src/code-cost.mjs").CostRow => ({ kind: "local", turn: 1, calls, read: 10, cacheRead: 0, cacheWrite: 0, output: 1, paidBy: "plan", at: "2026-12-06T00:00:00Z", model });
  const one = [mk("claude-opus-5-5")];
  assert.equal(applyCallCosts(one, [{ model: "claude-opus-5-5", status: "closed", listUsd: 0.01, chargedUsd: 0.012 }]), false, "two calls, one id: no undercount shown as exact");
  assert.equal(one[0].costUsd, undefined);
  assert.equal(applyCallCosts(one, [{ model: "claude-opus-5-5", status: "closed", listUsd: 0.01, chargedUsd: 0.012 }, { model: "claude-opus-5-5", status: "estimated", listUsd: 0.01, chargedUsd: 0.012 }]), false, "an estimated call is not exact");
  const both = [mk("claude-opus-5-5", 1), mk("claude-opus-5-5-20261101", 1)];
  assert.equal(applyCallCosts(both, [{ model: "claude-opus-5-5-20261101", status: "closed", listUsd: 0.02, chargedUsd: 0.024 }, { model: "claude-opus-5-5", status: "closed", listUsd: 0.01, chargedUsd: 0.012 }]), true);
  assert.equal(both[0].listUsd, 0.01);
  assert.equal(both[1].listUsd, 0.02);
});

test("a row priced by the platform names its provider: a Claude model through another provider is not Claude Code's price (Codex, 6 Dec 2026)", async () => {
  const { applyCallCosts, sessionStats } = await import("../src/code-cost.mjs");
  const row: import("../src/code-cost.mjs").CostRow = { kind: "local", turn: 1, calls: 1, read: 10, cacheRead: 0, cacheWrite: 0, output: 1, paidBy: "plan", at: "2026-12-06T00:00:00Z", model: "openrouter/claude-sonnet" };
  assert.equal(applyCallCosts([row], [{ model: "openrouter/claude-sonnet", provider: "openrouter", status: "closed", listUsd: 0.01, chargedUsd: 0.012 }]), true);
  assert.equal(row.provider, "openrouter");
  assert.equal(sessionStats([row], null).claudeOnly, false);
});

test("recorded payers replace the local estimate across the subscription boundary", async () => {
  const { applyCallCosts } = await import("../src/code-cost.mjs");
  const row = { kind: "local" as const, turn: 1, calls: 2, read: 10, cacheRead: 0, cacheWrite: 0, output: 1, paidBy: "estimate", at: "today" };
  assert.ok(applyCallCosts([row], ["subscription", "wallet"].map(payer => ({ payer, model: "claude-x", status: "closed", listUsd: 1, chargedUsd: 1.2 }))));
  assert.equal(row.paidBy, "subscription + wallet");
});
