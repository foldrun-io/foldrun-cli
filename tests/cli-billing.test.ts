// `foldrun billing` — the balance, and what the money went on.
//
// "The wallet is empty" was visible only in the dashboard, which means a run
// that stops paying for models reads from the terminal as a broken platform.
// So an empty wallet is said in words, and so is a waiver: a run charged $0
// because its models are being absorbed is the state people mistake for
// everything being fine.
//
//   node --test tests/cli-billing.test.ts

import test from "node:test";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import assert from "node:assert/strict";
import { serve, at, failing } from "./fake-platform.ts";

const entries = [
  { t: "2026-09-16T03:01:45.732Z", kind: "run", usd: 0, workspace: "intake-desk", flow: "hourly", runId: "run-aaa", waived: ["models", "compute"] },
  { t: "2026-09-16T02:33:56.938Z", kind: "adjustment", usd: -0.593345, note: "browser foldrun-browser-acme 4944s since 2026-09-16T01:11:33Z" },
  { t: "2026-09-15T09:00:00.000Z", kind: "topup", usd: 50, note: "manual top-up" },
];

// Which brand's words are printed comes from this computer's saved site: a folder of its own, never the developer's.
process.env.FOLDRUN_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "cli-billing-home-"));

test("billing leads with the balance and the ledger under it", async () => {
  const s = await serve({ "/v1/billing": () => ({ enabled: true, balanceUsd: 42.5, entries: entries.slice(1) }) });
  const r = await at(s.url, "billing");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /credits \$42\.50/);
  assert.match(r.out, /billing on/);
  assert.match(r.out, /adjustment/);
  assert.match(r.out, /browser foldrun-browser-acme/);
  assert.match(r.out, /\+ .*topup.*\$50\.0000/);
  assert.doesNotMatch(r.out, /wallet is empty/);
});

test("a key limited to some projects is told the balance is not shown, never zero (28 Dec 2026)", async () => {
  const notices = ["the wallet is empty — new runs are refused until it is topped up"];
  const s = await serve({ "/v1/billing": () => ({ enabled: true, creditsPerUsd: 100, entries: [], notices }), "/v1/billing/wallet": () => ({ enabled: true, summary: { warnBelowUsd: 5, daysLeft: null, emptyOn: null } }) });
  const r = await at(s.url, "billing");
  const w = await at(s.url, "billing", "wallet");
  s.close();
  for (const x of [r, w]) {
    assert.equal(x.code, 0, x.out);
    assert.match(x.out, /credits\s+not shown to a key limited to some projects/);
  }
  assert.match(r.out, /new runs are refused/);
});

test("what the platform says the account should hear is printed, in its words", async () => {
  const notices = ["the wallet is empty — new runs are refused until it is topped up", "models, compute are waived for this account — those parts of each charge are $0"];
  const s = await serve({ "/v1/billing": () => ({ enabled: true, balanceUsd: -376.886539, entries, notices }) });
  const r = await at(s.url, "billing");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /credits −\$376\.89/);
  assert.match(r.out, /the wallet is empty — new runs are refused until it is topped up/);
  assert.match(r.out, /models, compute are waived for this account/);
});

test("the CLI draws no billing conclusion of its own: no notice, nothing said", async () => {
  // A negative balance inside an overdraft, or a fully waived account, is
  // not refused: only the platform knows, so without its notice the CLI
  // says nothing beyond the numbers.
  const s = await serve({ "/v1/billing": () => ({ enabled: true, balanceUsd: -1, entries, notices: [] }) });
  const r = await at(s.url, "billing");
  s.close();
  assert.doesNotMatch(r.out, /wallet is empty/);
  assert.doesNotMatch(r.out, /waived/);
});

test("a run entry says which flow in which workspace it paid for", async () => {
  const s = await serve({ "/v1/billing": () => ({ enabled: true, balanceUsd: 1, entries }) });
  const r = await at(s.url, "billing");
  s.close();
  assert.match(r.out, /intake-desk\/hourly/);
  assert.match(r.out, /run-aaa/);
});

test("billing off on a self-hosted install is said, not hidden", async () => {
  const s = await serve({ "/v1/billing": () => ({ enabled: false, balanceUsd: 0, entries: [] }) });
  const r = await at(s.url, "billing");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /billing off — nothing is charged on this install/);
  assert.match(r.out, /no ledger entries yet/);
  assert.doesNotMatch(r.out, /wallet is empty/);
});

test("--limit caps the ledger, and the total is still named", async () => {
  const s = await serve({ "/v1/billing": () => ({ enabled: true, balanceUsd: 1, entries }) });
  const r = await at(s.url, "billing", "--limit", "1");
  s.close();
  assert.match(r.out, /3 entries on the ledger/);
  assert.doesNotMatch(r.out, /manual top-up/);
});


test("every billing verb on a platform without billing says so, not a bare 404", async () => {
  const s = await serve({
    "GET /v1/billing": () => failing(404, { error: "not found" }),
    "GET /v1/billing/statement": () => failing(404, { error: "not found" }),
  });
  const plain = await at(s.url, "billing");
  const statement = await at(s.url, "billing", "statement");
  s.close();
  assert.notEqual(plain.code, 0);
  assert.match(plain.out, /has no billing/);
  assert.match(statement.out, /has no billing/);
});

test("billing shows only spendable credits whether or not an organization subscribes", async () => {
  const sub = (body: object) => ({ prices: { pro: 20, max: 100 }, available: { pro: true, max: true }, balanceUsd: 10, ...body });
  const pro = await serve({
    "/v1/billing": () => ({ enabled: true, balanceUsd: 10, entries: [] }),
    "/v1/billing/coding-plan": () => sub({ plan: { plan: "pro", status: "active", renew: true, periodEnd: "2026-12-20T00:00:00Z" }, allowance: { windows: [{ name: "month", usedPct: 12 }, { name: "week", usedPct: 40 }] }, extraUsage: { on: true }, entitlement: { kind: "active", source: "subscription", plan: "pro" } }),
  });
  const a = await at(pro.url, "billing");
  pro.close();
  assert.doesNotMatch(a.out, /foldrun Pro|allowance used/);
  const none = await serve({
    "/v1/billing": () => ({ enabled: true, balanceUsd: 50, entries: [] }),
    "/v1/billing/coding-plan": () => sub({ plan: null, allowance: null, extraUsage: null, entitlement: { kind: "none" } }),
  });
  const n = await at(none.url, "billing");
  none.close();
  assert.doesNotMatch(n.out, /subscription|billing plan pro/);
  // A platform that sells none: nothing about a subscription.
  const off = await serve({ "/v1/billing": () => ({ enabled: true, balanceUsd: 1, entries: [] }) });
  const o = await at(off.url, "billing");
  off.close();
  assert.equal(o.code, 0, o.out);
  assert.doesNotMatch(o.out, /subscription|foldrun Pro/);
});

const plan = { plan: "pro", status: "active", periodStart: "2026-11-01T00:00:00Z", periodEnd: "2026-12-01T00:00:00Z", priceUsd: 20, renew: true };

test("billing shows the wallet cap, spend and balance", async () => {
  const s = await serve({
    "/v1/billing": () => ({ enabled: true, balanceUsd: 12.5, entries: [] }),
    "/v1/billing/coding-plan": () => ({
      plan,
      entitlement: { kind: "active", plan: "pro", source: "subscription", paidThrough: "2026-12-01T00:00:00Z", renews: true },
      allowance: { windows: [{ name: "week", usedPct: 40, resetsAt: "2026-11-27T00:00:00Z" }] },
      extraUsage: { on: true, capUsd: 30, spentUsd: 4.25, heldUsd: 0 },
    }),
  });
  const r = await at(s.url, "billing");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /credits \$12\.50/);
  assert.doesNotMatch(r.out, /allowance used|foldrun Pro/);
  assert.match(r.out, /wallet cap \$30\.00 a month · \$4\.25 spent/);
});

test("billing has no wallet switch command or alias (owner, 16 Dec 2026)", async () => {
  for (const verb of ["pay-as-you-go", "extra-usage"]) {
    const r = await at("http://127.0.0.1:1", "billing", verb, "off", "--yes");
    assert.notEqual(r.code, 0);
    assert.match(r.out, /unknown billing verb/);
  }
});

test("billing limit sends only the cap", async () => {
  const s = await serve({
    "GET /v1/billing/coding-plan": () => ({ plan, entitlement: { kind: "active", plan: "pro", source: "subscription", renews: true }, extraUsage: { on: false, capUsd: null } }),
    "PATCH /v1/billing/coding-plan": () => ({ plan: { ...plan, extraUsage: true, extraUsageCapUsd: 30 }, extraUsage: { on: true, capUsd: 30, spentUsd: 0, heldUsd: 0 } }),
  });
  const r = await at(s.url, "billing", "limit", "30", "--yes");
  const seen = s.seen.find((x) => x.method === "PATCH");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(seen!.body), { extraUsageCapUsd: 30 });
  assert.match(r.out, /wallet up to \$30\.00 a period/);
});

test("each billing refusal code says what to do next (FOL-235)", async () => {
  const cases: Record<string, RegExp> = {
    subscription_required: /foldrun billing plan pro/,
    allowance_used: /foldrun billing top-up/,
    plan_window_full: /foldrun billing plans/,
    extra_usage_cap: /foldrun billing limit none/,
    extra_usage_unfunded: /foldrun billing top-up/,
    model_not_in_plan: /foldrun billing top-up/,
    billing_unreadable: /nothing was charged/,
    top_up_required: /billing top-up <usd>/,
    login_key_retired: /foldrun login/,
    plan_ended: /run it again/,
    login_key_unfunded: /top-up <usd>.*foldrun login/,
  };
  for (const [code, want] of Object.entries(cases)) {
    const s = await serve({ "/v1/billing": () => failing(code === "billing_unreadable" ? 503 : 402, { error: `refused: ${code}`, code }) });
    const r = await at(s.url, "billing");
    s.close();
    assert.notEqual(r.code, 0);
    assert.match(r.out, want, code);
  }
});

test("Starter is the third size (27 Nov 2026): listed with its price, bought, and Pro → Starter is a move down at the renewal", async () => {
  const entitlement = { kind: "active", plan: "pro", source: "subscription", renews: true };
  const base = { prices: { starter: 10, pro: 25, max: 120 }, available: { starter: true, pro: true, max: true }, balanceUsd: 40, extraUsage: { on: false, capUsd: null } };
  const s = await serve({
    "GET /v1/billing/coding-plan": () => ({ ...base, plan: null, entitlement: { kind: "none" } }),
    "POST /v1/billing/coding-plan": () => ({ plan: { ...plan, plan: "starter", priceUsd: 10 } }),
  });
  const l = await at(s.url, "billing", "plans");
  assert.equal(l.code, 0, l.out);
  assert.match(l.out, /Starter\s+\$10\/30 days\s+subscription credit not configured/);
  assert.match(l.out, /Pro\s+\$25\/30 days/);
  assert.match(l.out, /Max\s+\$120\/30 days/);
  const b = await at(s.url, "billing", "plan", "starter", "--yes");
  const post = s.seen.find((x) => x.method === "POST");
  s.close();
  assert.equal(b.code, 0, b.out);
  assert.deepEqual(JSON.parse(post!.body), { plan: "starter", maxUsd: 10, from: "none" });
  // On Pro, Starter is a move down at the renewal, bound to the period shown.
  const d = await serve({
    "GET /v1/billing/coding-plan": () => ({ ...base, plan, entitlement }),
    "POST /v1/billing/coding-plan": () => ({ plan: { ...plan, nextPlan: "starter" } }),
  });
  const r = await at(d.url, "billing", "plan", "starter", "--yes");
  const down = d.seen.find((x) => x.method === "POST");
  d.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(down!.body), { plan: "starter", maxUsd: 10, period: plan.periodEnd, from: plan.plan });
  assert.match(r.out, /Pro until 2026-12-01, then Starter/);
  // A platform from before Starter reports no price for it: not listed.
  const old = await serve({ "GET /v1/billing/coding-plan": () => ({ prices: { pro: 20, max: 100 }, available: { pro: true, max: true }, balanceUsd: 1, plan: null, entitlement: { kind: "none" } }) });
  const o = await at(old.url, "billing", "plans");
  old.close();
  assert.doesNotMatch(o.out, /Starter/);
});

test("the storage a plan includes is a line in `billing` and `billing plans` (27 Nov 2026); an older platform that does not say prints none", async () => {
  const live = { plan: "starter", status: "active", renew: true, periodEnd: "2026-12-20T00:00:00Z" };
  const body = (allowance: object) => ({ prices: { starter: 10, pro: 25, max: 120 }, available: { starter: true, pro: true, max: true }, balanceUsd: 5, plan: live, allowance, extraUsage: { on: false, capUsd: null }, entitlement: { kind: "active", source: "subscription", plan: "starter" } });
  const s = await serve({
    "/v1/billing": () => ({ enabled: true, balanceUsd: 5, entries: [] }),
    "/v1/billing/coding-plan": () => body({ windows: [{ name: "week", usedPct: 5, resetsAt: "2026-12-01T00:00:00Z" }], storageGb: 2 }),
  });
  const a = await at(s.url, "billing");
  const p = await at(s.url, "billing", "plans");
  s.close();
  assert.equal(a.code, 0, a.out);
  assert.doesNotMatch(a.out, /foldrun Starter/);
  assert.doesNotMatch(a.out, /storage 2 GB included/);
  assert.match(p.out, /storage\s+2 GB included/);
  const old = await serve({
    "/v1/billing": () => ({ enabled: true, balanceUsd: 5, entries: [] }),
    "/v1/billing/coding-plan": () => body({ windows: [] }),
  });
  const o = await at(old.url, "billing", "plans");
  old.close();
  assert.doesNotMatch(o.out, /GB included/);
});

test("with a plan credit, `billing` prints each cap below it (FOL-776 slice 2), and no line for a window that is not capped", async () => {
  const live = { plan: "pro", status: "active", renew: true, periodEnd: "2026-12-20T00:00:00Z" };
  const s = await serve({
    "/v1/billing": () => ({ enabled: true, balanceUsd: 5, entries: [] }),
    "/v1/billing/coding-plan": () => ({
      prices: { starter: 10, pro: 25, max: 125 }, available: { starter: true, pro: true, max: true }, balanceUsd: 5, plan: live,
      allowance: { windows: [{ name: "month", usedPct: 30, resetsAt: "2026-12-20T00:00:00Z" }, { name: "week", usedPct: 80, resetsAt: "2026-12-14T00:00:00Z", capped: true }], credit: { usd: 500, usedUsd: 150, leftUsd: 350, endsAt: "2026-12-20T00:00:00Z" } },
      extraUsage: { on: false, capUsd: null }, entitlement: { kind: "active", source: "subscription", plan: "pro" },
    }),
  });
  const a = await at(s.url, "billing");
  const p = await at(s.url, "billing", "plans");
  s.close();
  assert.equal(a.code, 0, a.out);
  assert.doesNotMatch(a.out, /weekly cap 80% used · resets 2026-12-14/);
  assert.match(p.out, /weekly cap\s+80% used · resets 2026-12-14 00:00 UTC/);
  assert.doesNotMatch(p.out, /monthly cap/);
  assert.doesNotMatch(a.out, /monthly cap/, "the month is the credit itself here: no second line");
});

test("a wallet-only account (FOL-385): billing and billing plans say it pays as it goes, and the limit is monthly", async () => {
  const wallet = { kind: "active", plan: "wallet", source: "wallet", paidThrough: null, renews: false };
  const base = { prices: { starter: 10, pro: 25, max: 120 }, available: { starter: true, pro: true, max: true }, balanceUsd: 20, plan: null, allowance: null, entitlement: wallet };
  const s = await serve({
    "/v1/billing": () => ({ enabled: true, balanceUsd: 20, entries: [] }),
    "GET /v1/billing/coding-plan": () => ({ ...base, extraUsage: { on: true, capUsd: 50, spentUsd: 3.5, heldUsd: 0, wallet: true } }),
    "PATCH /v1/billing/coding-plan": () => ({ plan: null, allowance: null, extraUsage: { on: false, capUsd: 50, spentUsd: 3.5, heldUsd: 0, wallet: true } }),
  });
  const b = await at(s.url, "billing");
  assert.equal(b.code, 0, b.out);
  assert.match(b.out, /credits/);
  assert.match(b.out, /wallet cap \$50\.00 a month · \$3\.50 spent/);
  const l = await at(s.url, "billing", "plans");
  assert.match(l.out, /wallet\s+· up to \$50\.00 a month/);
  const set = await at(s.url, "billing", "limit", "50", "--yes");
  s.close();
  assert.equal(set.code, 0, set.out);
  assert.match(set.out, /wallet up to \$50\.00 a month/);
});

test("plan renewal (FOL-452): billing plans says who pays it, the grace is said, and the card backup is a wallet setting", async () => {
  const sub = { kind: "active", source: "subscription", plan: "pro" };
  const live = { plan: "pro", status: "active", renew: true, periodEnd: "2026-12-20T00:00:00Z", periodStart: "2026-11-20T00:00:00Z", priceUsd: 25 };
  const base = { prices: { starter: 10, pro: 25, max: 120 }, available: { starter: true, pro: true, max: true }, balanceUsd: 5, allowance: { windows: [] }, extraUsage: { on: false, capUsd: null } };
  const renewal = (over: object) => ({ plan: "pro", priceUsd: 25, at: live.periodEnd, walletCovers: false, cardBackup: true, state: null, graceUntil: null, attempts: 0, ...over });
  let view: object = { ...base, plan: live, entitlement: sub, renewal: renewal({}) };
  const s = await serve({
    "GET /v1/billing/coding-plan": () => view,
    "GET /v1/billing/wallet": () => ({ enabled: true, summary: { balanceUsd: 5 }, cardSaved: true, autoTopUp: null, renewFromCard: true }),
    "PUT /v1/billing/wallet": () => ({ ok: true }),
    "DELETE /v1/billing/coding-plan": () => ({ plan: null }),
  });
  const card = await at(s.url, "billing", "plans");
  assert.match(card.out, /renewal\s+\$25\.00: your wallet holds \$5\.00, your saved card pays the rest/);
  view = { ...base, plan: live, entitlement: sub, renewal: renewal({ cardBackup: false }) };
  assert.match((await at(s.url, "billing", "plans")).out, /no card pays the rest — `foldrun billing top-up <usd>` before then/);
  view = { ...base, plan: { ...live, status: "ended", renew: false }, entitlement: { kind: "none" }, renewal: renewal({ state: "failed", graceUntil: "2026-12-23T00:00:00Z" }) };
  assert.match((await at(s.url, "billing", "plans")).out, /your Pro plan could not renew: your wallet is short of \$25\.00\. Top up by 2026-12-23 00:00 UTC/);
  const stop = await at(s.url, "billing", "plan", "cancel", "--yes");
  assert.equal(stop.code, 0, stop.out);
  assert.match(stop.out, /Pro will not renew — it ends within the hour/);
  assert.ok(s.seen.some((x) => x.method === "DELETE"), "the renewal is stopped in the grace");
  const w = await at(s.url, "billing", "wallet");
  assert.match(w.out, /renewals\s+the saved card pays what the wallet lacks/);
  const off = await at(s.url, "billing", "wallet", "set", "renew-from-card", "off");
  const put = s.seen.find((x) => x.method === "PUT");
  s.close();
  assert.equal(off.code, 0, off.out);
  assert.deepEqual(JSON.parse(put!.body), { renewFromCard: false });
  assert.match(off.out, /plan renewals from the wallet only/);
});

test("billing keeps subscription usage off the balance even on an older platform", async () => {
  const s = await serve({
    "/v1/billing": () => ({ enabled: true, balanceUsd: 20, entries: [] }),
    "/v1/billing/coding-plan": () => ({ plan: { plan: "pro", status: "active", renew: true, periodEnd: "2027-01-01T00:00:00Z" }, allowance: { windows: [{ name: "month", usedPct: 15 }, { name: "week", usedPct: null }], storageGb: 5, credit: { usd: 400, usedUsd: 28.7, leftUsd: 371.3, endsAt: "2027-01-01T00:00:00Z" } }, extraUsage: { on: false }, entitlement: { kind: "active", source: "subscription", plan: "pro" } }),
  });
  const r = await at(s.url, "billing");
  s.close();
  assert.match(r.out, /credits \$20\.00/);
  assert.doesNotMatch(r.out, /subscription credit \$371\.30 left of \$400\.00/);
  assert.doesNotMatch(r.out, /\$28\.70 spent · resets 2027-01-01/);
  assert.doesNotMatch(r.out, /topped up/);
  assert.doesNotMatch(r.out, /of the allowance used/);
});

test("billing shows included and welcome credits as spendable, with the gift expiry and top-up action", async (t) => {
  const { run, API_VERSION } = await import("../src/commands.mjs");
  const welcomeCredits = [{ leftUsd: 2, expiresAt: "2027-01-16T12:00:00Z" }];
  const planCredit = { plan: "pro", usd: 500, usedUsd: 10, leftUsd: 490, endsAt: "2027-01-01T00:00:00Z" };
  const lines: string[] = [];
  t.mock.method(console, "log", (...args: unknown[]) => { lines.push(args.join(" ")); });
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const pathname = new URL(input instanceof Request ? input.url : input).pathname;
    if (pathname === "/v1/billing") {
      assert.equal(new Headers(init?.headers).get("foldrun-version"), API_VERSION);
      return Response.json({
        enabled: true, balanceUsd: 57, entries: [], paysFrom: { plan: ["claude"], creditsUsd: 3, minTopUpUsd: 5 },
        welcomeCredits, planCredit, totalUsd: 493,
      });
    }
    if (pathname === "/v1/billing/wallet") {
      return Response.json({ enabled: true, summary: { balanceUsd: 3, welcomeCredits, planCredit, totalUsd: 493 } });
    }
    assert.equal(pathname, "/v1/billing/coding-plan");
    return Response.json(null);
  });
  assert.equal(await run("billing", [], { url: "https://billing.example.test", token: "test-token", timeout: 1 }, "."), 0);
  const out = lines.join("\n");
  assert.match(out, /credits \$3\.00/);
  assert.match(out, /welcome gift · \$2\.00 left · expires 2027-01-16 UTC/);
  assert.doesNotMatch(out, /subscription credit \$490\.00 left/);
  assert.doesNotMatch(out, /topped up|\$493\.00/);
  assert.match(out, /top up: foldrun billing top-up <usd> \(from \$5\.00\) · or .*\/dashboard\/billing/);

  lines.length = 0;
  assert.equal(await run("billing", ["wallet"], { url: "https://billing.example.test", token: "test-token", timeout: 1 }, "."), 0);
  const wallet = lines.join("\n");
  assert.match(wallet, /credits\s+\$3\.00/);
  assert.match(wallet, /welcome gift · \$2\.00 left · expires 2027-01-16 UTC/);
  assert.doesNotMatch(wallet, /subscription credit\s+\$490\.00 left/);
  assert.doesNotMatch(wallet, /topped up|\$493\.00/);
});

test("billing shows credits where the platform sends its rate; a scoped caller sees the rule without a top-up amount (owner, 3 Dec 2026; Codex r3)", async () => {
  const s = await serve({
    "/v1/billing": () => ({ enabled: true, balanceUsd: 57, entries: [], creditsPerUsd: 100, paysFrom: { plan: ["claude"], topUps: ["tools"], paygMeans: "claude-past-plan", minTopUpUsd: 5 } }),
    "/v1/billing/coding-plan": () => null,
  });
  const r = await at(s.url, "billing");
  s.close();
  assert.match(r.out, /credits 5,700 credits/);
  assert.doesNotMatch(r.out, /topped up/);
  assert.match(r.out, /\(from \$5\.00 = 500 credits\)/);
});

test("billing ignores an older combined total", async () => {
  const s = await serve({
    // The platform's total (it may know what the CLI does not, e.g. a credit
    // read in the same snapshot) wins over balance + the plan view's left.
    "/v1/billing": () => ({ enabled: true, balanceUsd: 20, totalUsd: 120, planCredit: { plan: "pro", usd: 400, usedUsd: 300, leftUsd: 100, endsAt: "2027-01-01T00:00:00Z", nextUsd: 400 }, entries: [] }),
    "/v1/billing/coding-plan": () => ({ plan: { plan: "pro", status: "active", renew: true, periodEnd: "2027-01-01T00:00:00Z" }, allowance: { windows: [], storageGb: 5, credit: { usd: 400, usedUsd: 28.7, leftUsd: 371.3, endsAt: "2027-01-01T00:00:00Z" } }, extraUsage: { on: false }, entitlement: { kind: "active", source: "subscription", plan: "pro" } }),
  });
  const r = await at(s.url, "billing");
  s.close();
  assert.match(r.out, /credits \$20\.00/);
  assert.doesNotMatch(r.out, /subscription credit \$100\.00 left of \$400\.00/);
});

test("billing wallet shows runway and billing plans shows subscription credit", async () => {
  const s = await serve({
    "GET /v1/billing/wallet": () => ({ enabled: true, summary: { balanceUsd: 20, totalUsd: 391.3, daysLeft: 4, emptyOn: "2027-01-01", planCredit: { plan: "pro", usd: 400, usedUsd: 28.7, leftUsd: 371.3, endsAt: "2027-01-01T00:00:00Z", nextUsd: 400 } }, cardSaved: true, autoTopUp: null }),
    "/v1/billing/coding-plan": () => ({ prices: { starter: 10, pro: 25, max: 120 }, credits: { starter: 80, pro: 400, max: 2000 }, available: { pro: true }, balanceUsd: 20, plan: { plan: "pro", status: "active", renew: true, periodEnd: "2027-01-01T00:00:00Z" }, allowance: { windows: [{ name: "month", usedPct: 15, resetsAt: "2027-01-01T00:00:00Z" }], credit: { usd: 400, usedUsd: 28.7, leftUsd: 371.3, endsAt: "2027-01-01T00:00:00Z" } }, extraUsage: { on: false }, entitlement: { kind: "active", source: "subscription", plan: "pro" } }),
  });
  const w = await at(s.url, "billing", "wallet");
  const p = await at(s.url, "billing", "plans");
  s.close();
  assert.match(w.out, /credits\s+\$20\.00/);
  assert.doesNotMatch(w.out, /subscription credit\s+\$371\.30 left of \$400\.00 · \$28\.70 spent/);
  assert.match(w.out, /4 days left at this burn/);
  assert.match(p.out, /\$2,000 of subscription credit each period/);
  assert.match(p.out, /subscription credit\s+\$371\.30 left of \$400\.00/);
  assert.doesNotMatch(p.out, /% used/);
});

test("both credit error types give a top-up command even in a clipped model error", async () => {
  const { billingRefusalHint, engineModelError } = await import("../src/commands.mjs");
  for (const type of ["credits_empty", "subscription_credit_used"]) {
    const body = { type: "error", error: { type, message: "You have 0 credits left.", balances: { credits: 0 } } };
    assert.match(billingRefusalHint(body), /billing top-up/);
    assert.match(billingRefusalHint({ errorType: type }), /billing top-up/);
    for (const raw of [JSON.stringify(body), JSON.stringify(body).slice(0, -5)]) {
      const said = engineModelError(new Error(`the model endpoint answered 402: ${raw}`), { url: "https://api.example.com" });
      assert.match(String(said), /0 credits left.*billing top-up/);
    }
  }
});

test("wallet_only_unfunded (10 Dec 2026): a model paid from top-ups only points at a top-up, in either refusal shape", async () => {
  const { billingRefusalHint } = await import("../src/commands.mjs");
  assert.match(billingRefusalHint({ code: "wallet_only_unfunded" }), /paid from credits.*foldrun billing top-up/);
  assert.match(billingRefusalHint({ error: { code: "wallet_only_unfunded" } }), /foldrun billing top-up/);
});

test("a koder session refused for a wallet-only model says the top-up command (Codex review)", async () => {
  const { engineModelError } = await import("../src/commands.mjs");
  const body = JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "foldrun's models: bedrock/us.amazon.ergo-1.0 paid from wallet top-ups only, never from a plan", code: "wallet_only_unfunded" } });
  const s: Record<string, unknown> = { url: "https://api.example.com" };
  const said = engineModelError(new Error(`the model endpoint answered 402: ${body}`), s);
  assert.match(String(said), /top-ups only/);
  assert.match(String(said), /foldrun billing top-up/);
  assert.doesNotMatch(String(said), /this key's limit/);
});

test("a team whose brand sells no plan (15 Dec 2026): `billing plans` shows the wallet and pay as you go, `billing plan` refuses with a top-up, cancel still works", async () => {
  const base = { prices: { starter: 10, pro: 25, max: 125 }, available: { starter: false, pro: false, max: false }, plansSold: false, balanceUsd: 40 };
  const s = await serve({
    "GET /v1/billing/coding-plan": () => ({ ...base, plan: null, entitlement: { kind: "none", plansSold: false }, extraUsage: null }),
  });
  const l = await at(s.url, "billing", "plans");
  assert.equal(l.code, 0, l.out);
  assert.match(l.out, /pay as you go/);
  assert.match(l.out, /no top-up paid into the wallet yet/);
  assert.match(l.out, /billing top-up <usd>/);
  assert.doesNotMatch(l.out, /Starter|\$25\/30 days|Max/);
  const b = await at(s.url, "billing", "plan", "pro", "--yes");
  assert.notEqual(b.code, 0);
  assert.match(b.out, /subscriptions are not sold for this organization/);
  assert.match(b.out, /billing top-up <usd>/);
  assert.equal(s.seen.filter((x) => x.method === "POST").length, 0, "nothing asked of the platform");
  s.close();
  // Unreadable: try again, never "top up".
  const u = await serve({ "GET /v1/billing/coding-plan": () => ({ ...base, plan: null, entitlement: { kind: "unreadable" }, extraUsage: null }) });
  const ul = await at(u.url, "billing", "plans");
  u.close();
  assert.match(ul.out, /could not be read just now/);
  assert.doesNotMatch(ul.out, /no top-up paid/);
  // A plan bought before keeps its credit and use, ends and is not renewed, no size to buy; cancel still reaches the platform.
  const held = { ...plan, renew: true };
  const h = await serve({
    "GET /v1/billing/coding-plan": () => ({ ...base, plan: held, entitlement: { kind: "active", plan: "pro", source: "subscription", renews: true }, allowance: { credit: { usd: 500, usedUsd: 100, leftUsd: 400, endsAt: "2026-12-01T00:00:00Z" }, windows: [] }, renewal: { plan: "pro", priceUsd: 25, walletCovers: true }, extraUsage: { on: true, capUsd: 50, spentUsd: 2, heldUsd: 0 } }),
    "DELETE /v1/billing/coding-plan": () => ({ plan: { ...held, renew: false } }),
    "/v1/billing": () => ({ enabled: true, balanceUsd: 40, entries: [] }),
  });
  const hp = await at(h.url, "billing", "plans");
  assert.equal(hp.code, 0, hp.out);
  assert.match(hp.out, /credits .*40/);
  assert.doesNotMatch(hp.out, /Pro plan|subscription|400.00|440.00/);
  const summary = await at(h.url, "billing");
  assert.doesNotMatch(summary.out, /subscription|Pro plan/);
  const c = await at(h.url, "billing", "plan", "cancel", "--yes");
  const del = h.seen.filter((x) => x.method === "DELETE").length;
  h.close();
  assert.equal(c.code, 0, c.out);
  assert.equal(del, 1, "the cancel reached the platform");
  assert.doesNotMatch(c.out, /not sold for this organization|plan resume/);
  // The platform's own refusal (an older CLI's view of plansSold) reads the same.
  const r = await serve({
    "GET /v1/billing/coding-plan": () => ({ ...base, plansSold: undefined, available: { starter: true, pro: true, max: true }, plan: null, entitlement: { kind: "none" }, extraUsage: null }),
    "POST /v1/billing/coding-plan": () => failing(409, { error: "refused", notSold: true, topUp: true }),
  });
  const rb = await at(r.url, "billing", "plan", "pro", "--yes");
  r.close();
  assert.notEqual(rb.code, 0);
  assert.match(rb.out, /subscriptions are not sold for this organization — it pays as it goes/);
});

test("`billing` with nothing in the wallet on a brand that sells no plan says top up, not choose a plan", async () => {
  const s = await serve({
    "/v1/billing": () => ({ enabled: true, balanceUsd: 0, entries: [] }),
    "/v1/billing/coding-plan": () => ({ prices: {}, available: {}, plansSold: false, balanceUsd: 0, plan: null, allowance: null, extraUsage: null, entitlement: { kind: "none", plansSold: false } }),
  });
  const r = await at(s.url, "billing");
  s.close();
  assert.match(r.out, /top up: foldrun billing top-up <usd>/);
  assert.doesNotMatch(r.out, /billing plan pro/);
});

test("a koder session refused top_up_required by the gateway says the top-up command, 402 or 403 (Codex)", async () => {
  const { engineModelError } = await import("../src/commands.mjs");
  for (const status of [402, 403]) {
    const body = JSON.stringify({ type: "error", error: { type: "permission_error", message: "this team has no money in its wallet yet", code: "top_up_required" } });
    const s: Record<string, unknown> = { url: "https://api.example.com", creditsOk: true };
    const said = engineModelError(new Error(`the model endpoint answered ${status}: ${body}`), s);
    assert.match(String(said), /billing top-up <usd>/);
    assert.doesNotMatch(String(said), /this key's limit/);
    assert.equal(s.creditsOk, false);
  }
});

test("a koder session refused plan_ended, login_key_retired or login_key_unfunded gets that code's fix, not the key-limit advice (Codex)", async () => {
  const { engineModelError } = await import("../src/commands.mjs");
  for (const [code, fix] of [["plan_ended", /run it again/], ["login_key_retired", /foldrun login/], ["login_key_unfunded", /top-up <usd>.*foldrun login/]] as const) {
    const body = JSON.stringify({ type: "error", error: { type: "permission_error", message: "refused", code } });
    const s: Record<string, unknown> = { url: "https://api.example.com", creditsOk: true };
    const said = String(engineModelError(new Error(`the model endpoint answered 402: ${body}`), s));
    assert.match(said, fix);
    assert.doesNotMatch(said, /this key's limit/);
  }
});

test("billing plans: Ultra is listed once it has a price, with the monthly allowance and the weekly cap of each plan (owner, 23 Dec 2026)", async () => {
  const doc = (ultra: number | null) => ({
    prices: { starter: 10, pro: 25, max: 50, ultra }, credits: { starter: 100, pro: 375, max: 850, ultra: ultra === null ? null : 1800 },
    weeklyCaps: { starter: 40, pro: 90, max: 200, ultra: ultra === null ? null : 420 },
    available: { starter: true, pro: true, max: true, ultra: ultra !== null }, balanceUsd: 5, plan: null, allowance: null,
    extraUsage: { on: false, capUsd: null }, entitlement: { kind: "none" },
  });
  let price: number | null = null;
  const s = await serve({ "GET /v1/billing/coding-plan": () => doc(price) });
  const before = await at(s.url, "billing", "plans");
  assert.match(before.out, /\$375 of subscription credit each period, up to \$90 a week/);
  assert.doesNotMatch(before.out, /Ultra/);
  const refused = await at(s.url, "billing", "plan", "ultra", "--yes");
  assert.match(refused.out, /Ultra is not for sale here right now/);
  price = 100;
  const after = await at(s.url, "billing", "plans");
  s.close();
  assert.match(after.out, /Ultra\s+\$100\/30 days\s+\$1,800 of subscription credit each period, up to \$420 a week/);
});

test("billing top-up pays in Toman where no card payment is offered, at the wallet's own rate", async () => {
  const s = await serve({
    "POST /v1/billing/checkout": () => failing(403, { error: "billing:manage" }),
    "GET /v1/billing/wallet": () => ({ stripe: false, tomanTopUp: { url: "https://cloudagent.example/charge", pay: { tomanPerUsd: 130001, minUsd: 5, maxUsd: 769 } } }),
    "POST /v1/billing/toman": () => ({ order: { id: "ptu_1" }, url: "https://cloudagent.example/charge/go?order=ptu_1" }),
  });
  const r = await at(s.url, "billing", "top-up", "10.01", "--no-browser");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(s.seen.filter((x) => x.method === "POST").at(-1)!.body), { usd: 10.01, toman: 1301311 });
  assert.match(r.out, /1,301,311 Toman/);
  assert.match(r.out, /charge\/go\?order=ptu_1/);
  assert.doesNotMatch(r.out, /Stripe/);
});

test("billing details set writes an Iranian buyer, and an ABN takes its place", async () => {
  let details: Record<string, unknown> = { legalName: "Acme", abn: "51824753556", address: { line1: "Tehran", country: "IR" } };
  const s = await serve({
    "GET /v1/billing/details": () => ({ details, stripe: false, customer: false, tax: false }),
    "PUT /v1/billing/details": (b) => ({ ok: true, details: (details = JSON.parse(b)), synced: false }),
  });
  const r = await at(s.url, "billing", "details", "set", "--buyer", "company", "--national-id", "10101234567", "--economic-code", "411111111111", "--postcode", "1234567890");
  assert.equal(r.code, 0, r.out);
  assert.deepEqual({ ...details }, { legalName: "Acme", buyerType: "company", nationalId: "10101234567", economicCode: "411111111111", address: { line1: "Tehran", country: "IR", postcode: "1234567890" } });
  assert.match(r.out, /national ID 10101234567/);
  await at(s.url, "billing", "details", "set", "--email", "a@b.test");
  assert.equal(details.nationalId, "10101234567", "the rest is kept");
  await at(s.url, "billing", "details", "set", "--abn", "51824753556");
  assert.equal(details.nationalId, undefined);
  assert.equal(details.abn, "51824753556");
  const both = await at(s.url, "billing", "details", "set", "--abn", "51824753556", "--national-id", "10101234567");
  assert.equal(both.code, 1);
  assert.match(both.out, /--abn or --national-id, not both/);
  await at(s.url, "billing", "details", "set", "--buyer", "company", "--national-id", "10101234567", "--economic-code", "411111111111");
  assert.equal((await at(s.url, "billing", "details", "set", "--clear-economic-code")).code, 1, "never a success that kept it");
  assert.equal((await at(s.url, "billing", "details", "set", "--clear-national-id")).code, 0);
  assert.deepEqual([details.buyerType, details.nationalId, details.economicCode], [undefined, undefined, undefined]);
  s.close();
});
