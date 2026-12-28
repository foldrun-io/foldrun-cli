// One wallet, everything in credits (owner, 24 Dec 2026; foldrun-infra docs/one-wallet-plan.md, slice 8): each
// command prints the platform's own `wallet`, on both brands, and exactly what it printed before where there is none.
//
//   node --test tests/cli-one-wallet.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { serve, at, cli, failing, raw, signIn } from "./fake-platform.ts";
import { claudePriceSaid, changeSaid, firstTime, oneWalletOf, topUpNoticeOf, topUpPays, walletField, walletRows, whoPays } from "../src/one-wallet.mjs";
import { planField } from "../src/code-statusline.mjs";
import { billingRefusalHint, usageBlock } from "../src/commands.mjs";
import { startRelay } from "../src/model-relay.mjs";

const plain = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, "");
const WALLET = {
  leftCredits: 2140,
  subscription: { leftCredits: 1640, ofCredits: 2500, endsAt: "2027-01-20T10:00:00.000Z" },
  topUp: { leftCredits: 500, nextEndsAt: "2027-12-24T09:00:00.000Z", nextEndsCredits: 300 },
  week: { leftCredits: 410, ofCredits: 600, resetsAt: "2026-12-27T10:00:00.000Z" },
  claudeDiscount: 15,
  paidFrom: "subscription",
  limitReached: null,
};
const STATE = { paidFrom: "subscription", limitReached: null, resetsAt: null, weekResetsAt: "2026-12-27T10:00:00.000Z", biggerPlan: true };
const FULL = { ...WALLET, leftCredits: 1500, week: { ...WALLET.week, leftCredits: 0 }, paidFrom: "top_up", limitReached: "week" };
const EMPTY = { ...FULL, leftCredits: 1000, topUp: { leftCredits: 0, nextEndsAt: null, nextEndsCredits: null }, paidFrom: "none" };
const TOPUPS = { ends: [{ kind: "topup", credits: 300, endsAt: "2027-12-24T09:00:00.000Z" }, { kind: "gift", credits: 50, endsAt: "2027-12-30T09:00:00.000Z" }], neverEndsCredits: 150 };
/** Pay as you go: no plan, as every foldrun organization. */
const PAYG = { leftCredits: 500, subscription: null, topUp: { leftCredits: 500, nextEndsAt: "2027-12-24T09:00:00.000Z", nextEndsCredits: 300 }, week: null, claudeDiscount: null, paidFrom: "top_up", limitReached: null };
const PLAN = { plan: "pro", status: "active", renew: true, periodEnd: "2027-01-20T10:00:00.000Z" };
const CHANGE = { at: "2027-01-20T10:00:00.000Z", name: "Pro", credits: 2500, week: 600, claudeDiscount: 15 };
const PRICING = {
  creditUsd: 0.01,
  subscriptions: [
    { id: "starter", name: "Starter", priceUsd: 10, creditsPerMonth: 1000, creditsPerWeek: 400, claudeDiscount: 10 },
    { id: "pro", name: "Pro", priceUsd: 25, creditsPerMonth: 2500, creditsPerWeek: 600, claudeDiscount: 15 },
  ],
};
const sub = (over: object = {}) => ({
  prices: { starter: 10, pro: 25 }, credits: { starter: 100, pro: 375 }, weeklyCaps: { starter: 40, pro: 90 }, includedCredits: { starter: 100, pro: 300 }, available: { starter: true, pro: true },
  balanceUsd: 5, plan: PLAN, plansSold: true, entitlement: { kind: "active", plan: "pro", source: "subscription", renews: true },
  allowance: { room: true, windows: [{ name: "week", usedPct: 31, resetsAt: "2026-12-27T10:00:00.000Z", capped: true }], credit: { usd: 25, usedUsd: 8.6, leftUsd: 16.4, endsAt: PLAN.periodEnd } },
  extraUsage: { on: true, capUsd: null, spentUsd: 0, heldUsd: 0 }, wallet: { totalUsd: 5, creditsPerUsd: 100, payg: true, lowCredits: false, ...WALLET }, ...over,
});

test("billing: one total, its parts, the week, what ends when, who pays", async () => {
  const s = await serve({ "/v1/billing": () => ({ enabled: true, balanceUsd: 5, entries: [], notices: [], wallet: WALLET, topUps: TOPUPS, walletState: STATE }), "/v1/billing/coding-plan": () => sub() });
  const r = await at(s.url, "billing");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /✓ 2,140 credits left/);
  assert.match(r.out, /Pro plan +1,640 of 2,500 left · ends 2027-01-20 10:00 UTC/);
  assert.match(r.out, /this week +410 of 600 left to use · resets 2026-12-27 10:00 UTC/);
  assert.match(r.out, /top-ups +500 left/);
  assert.match(r.out, /300 credits end 2027-12-24/);
  assert.match(r.out, /50 credits from your welcome gift end 2027-12-30/);
  assert.match(r.out, /150 credits never end/);
  assert.match(r.out, /list price divided by 15/);
  assert.doesNotMatch(r.out, /subscription credit|credits \$/);
});

test("billing: a full week is said once, by the platform's notice, and nothing left is red", async () => {
  const notice = "this week's subscription credits are used and there are no top-ups — new runs are refused until 2026-12-27 10:00 UTC";
  const s = await serve({ "/v1/billing": () => ({ enabled: true, balanceUsd: 0, entries: [], notices: [notice], wallet: EMPTY, topUps: { ends: [], neverEndsCredits: 0 }, walletState: { ...STATE, paidFrom: "none", limitReached: "week", resetsAt: WALLET.week.resetsAt } }), "/v1/billing/coding-plan": () => sub() });
  const r = await at(s.url, "billing");
  s.close();
  assert.match(r.out, /✗ 1,000 credits left/);
  assert.match(r.out, /✗ this week's subscription credits are used/);
  assert.doesNotMatch(r.out, /This week's plan credits are used/);
});

test("a member limited to some projects reads who pays and no figure", async () => {
  const s = await serve({
    "/v1/billing": () => ({ enabled: true, balanceUsd: 0, entries: [], notices: [], walletState: STATE }),
    "/v1/billing/wallet": () => ({ enabled: true, summary: { balanceUsd: 0, burnPerDayUsd: 0, spendHidden: true }, walletState: STATE }),
    "/v1/billing/coding-plan": () => failing(403, { error: "no" }),
  });
  const a = await at(s.url, "billing");
  s.close();
  assert.equal(a.code, 0, a.out);
  assert.match(a.out, /credits available/);
  assert.match(a.out, /The plan's credits are used first, then top-ups\./);
  assert.doesNotMatch(a.out, /\d credits|of 2,500|\$/);
});

test("pay as you go: one number, what ends when, and no word of a plan", async () => {
  const s = await serve({ "/v1/billing": () => ({ enabled: true, balanceUsd: 5, entries: [], notices: [], wallet: PAYG, topUps: { ends: [TOPUPS.ends[0]], neverEndsCredits: 200 }, walletState: { ...STATE, paidFrom: "top_up", weekResetsAt: null, biggerPlan: false } }), "/v1/billing/coding-plan": () => sub({ plan: null, plansSold: false, allowance: null, entitlement: { kind: "active", source: "wallet" } }) });
  for (const site of ["https://foldrun.io", "https://cloudagent.ir"]) {
    const r = await cli(["billing", "--url", s.url, "--token", "k"], { env: { KODER_SITE: site } });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /✓ 500 credits left/);
    assert.match(r.out, /300 credits end 2027-12-24/);
    assert.match(r.out, /Credits pay for everything/);
    assert.doesNotMatch(r.out, /subscription|plan\b|this week/i);
  }
  s.close();
});

test("old terms: the same lines as before, and one that says what the renewal changes", async () => {
  const body = { enabled: true, balanceUsd: 42.5, entries: [], notices: [] };
  const s = await serve({ "/v1/billing": () => body });
  const before = await at(s.url, "billing");
  s.close();
  const t = await serve({ "/v1/billing": () => ({ ...body, walletChange: CHANGE }) });
  const after = await at(t.url, "billing");
  t.close();
  const line = "    From 2027-01-20, your Pro plan gives 2,500 credits a month that pay for everything, up to 600 a week. Claude will cost Anthropic's list price divided by 15. Until then nothing changes.\n";
  assert.ok(after.out.includes(line), after.out);
  assert.equal(after.out.replace(line, "").replaceAll(t.url, s.url), before.out);
});

test("old terms with a top-up that ends: when it ends, in both places", async () => {
  const body = { enabled: true, balanceUsd: 5, entries: [], notices: [], creditsPerUsd: 100, summary: { balanceUsd: 5 }, topUps: TOPUPS, walletChange: CHANGE };
  const s = await serve({ "/v1/billing": () => body, "/v1/billing/wallet": () => body });
  for (const args of [["billing"], ["billing", "wallet"]]) {
    const r = await at(s.url, ...args);
    assert.match(r.out, /300 credits end 2027-12-24[\s\S]*50 credits from your welcome gift end 2027-12-30[\s\S]*150 credits never end/);
    assert.match(r.out, /From 2027-01-20, your Pro plan gives/);
  }
  s.close();
});

test("billing wallet: the wallet's own rate, with no price list to ask", async () => {
  const s = await serve({ "/v1/billing/wallet": () => ({ enabled: true, creditsPerUsd: 100, summary: { balanceUsd: 5, burnPerDayUsd: 1.5, daily: [] }, wallet: WALLET, topUps: TOPUPS, walletState: STATE }), "/v1/billing/coding-plan": () => sub(), "/v1/pricing": () => failing(503, { error: "no" }) });
  const r = await at(s.url, "billing", "wallet");
  s.close();
  assert.match(r.out, /burn 150 credits/);
});

test("billing wallet: the wallet, then what it spends in the same credits", async () => {
  const summary = { balanceUsd: 5, spendableUsd: 21.4, burnPerDayUsd: 1.5, spend7dUsd: 10, spend30dUsd: 40, monthToDateUsd: 30, daysLeft: 14, daily: [] };
  const s = await serve({ "/v1/billing/wallet": () => ({ enabled: true, summary, wallet: WALLET, topUps: TOPUPS, walletState: STATE }), "/v1/billing/coding-plan": () => sub(), "/v1/pricing": () => PRICING });
  const r = await at(s.url, "billing", "wallet");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /2,140 credits left/);
  assert.match(r.out, /burn 150 credits/);
});

test("billing plans: each plan in credits, then this organization's; the old terms' credit is gone", async () => {
  const s = await serve({ "/v1/billing/coding-plan": () => sub(), "/v1/pricing": () => PRICING, "/v1/billing/wallet": () => ({ enabled: true, summary: {}, wallet: WALLET, topUps: TOPUPS, walletState: STATE }) });
  const r = await at(s.url, "billing", "plans");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /○ Starter +\$10\/30 days +1,000 credits, up to 400 a week · Claude at list price ÷ 10/);
  assert.match(r.out, /● Pro +\$25\/30 days +2,500 credits, up to 600 a week · Claude at list price ÷ 15/);
  assert.match(r.out, /2,140 credits left/);
  assert.match(r.out, /renews 2027-01-20/);
  assert.doesNotMatch(r.out, /subscription credit|weekly cap|300 credits each period/);
});

test("billing plans, still on the old terms while the new plans are on sale: its own use as before, and the change", async () => {
  const s = await serve({ "/v1/billing/coding-plan": () => sub({ wallet: { totalUsd: 5, creditsPerUsd: 100 } }), "/v1/pricing": () => PRICING, "/v1/billing/wallet": () => ({ enabled: true, summary: {}, walletChange: CHANGE }) });
  const r = await at(s.url, "billing", "plans");
  s.close();
  assert.match(r.out, /2,500 credits, up to 600 a week/);
  assert.match(r.out, /From 2027-01-20, your Pro plan gives 2,500 credits/);
  assert.match(r.out, /subscription credit +\$16\.40 left of \$25\.00/);
  assert.match(r.out, /weekly cap +31% used/);
});

test("billing plan and billing limit say which money: top-ups, not the plan's own credits", async () => {
  const s = await serve({
    "GET /v1/billing/coding-plan": () => sub(),
    "POST /v1/billing/coding-plan": () => ({ plan: { ...PLAN, plan: "max" }, chargedUsd: 12 }),
    "PATCH /v1/billing/coding-plan": () => ({ extraUsage: { capUsd: 20 } }),
  });
  const limit = await at(s.url, "billing", "limit", "20", "--yes");
  s.close();
  assert.equal(limit.code, 0, limit.out);
  assert.match(limit.out, /top-ups pay up to \$20\.00 a period/);
});

test("usage and usage rates: the whole wallet, and plans in credits", async () => {
  const usage = { period: { from: "2026-12-01", to: "2026-12-24" }, credits: { usdPerCredit: 0.01, wallet: WALLET, pots: { boughtUsd: 5 }, plan: { id: "pro", name: "Pro", status: "active" } }, tokens: { totals: { calls: 0 }, byModel: [] }, compute: { meters: [], bySize: [] }, billed: { totalCredits: 0, waived: [] } };
  const s = await serve({ "/v1/organization/usage": () => usage, "/v1/organization/usage/rates": () => ({ rates: null, plan: { id: "pro", name: "Pro", storageGb: 5, computeAtOnce: { vcpu: 4, memGiB: 8 } }, catalogue: { ...PRICING, tools: [], models: { prices: [] }, meters: { vcpu: { usdPerHour: 0.085 }, ram: { usdPerGibHour: 0.011 }, disk: {}, storage: {}, network: {} } } }) });
  const m = await at(s.url, "usage", "meters");
  const r = await at(s.url, "usage", "rates");
  s.close();
  assert.equal(m.code, 0, m.out);
  assert.match(m.out, /credits 2,140 credits left +1,640 from Pro, 500 from top-ups/);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /● Pro +\$25 +2,500 credits, up to 600 a week · Claude at list price ÷ 15/);
});

test("koder's /usage and the session box", () => {
  const u = plain(usageBlock({ credits: { wallet: WALLET, pots: { boughtUsd: 5 }, plan: { name: "Pro", status: "active", resetsAt: PLAN.periodEnd } } }));
  assert.match(u, /credits +2,140 credits left/);
  assert.match(u, /this week +410 of 600/);
  assert.doesNotMatch(u, /\$/);
  const box = (one: any) => planField({ credits: { plan: { name: "Pro" }, allowance: { windows: [], credit: { usd: 25, usedUsd: 1 } } } }, { totalUsd: 5, creditsPerUsd: 100, one: oneWalletOf(one) });
  assert.equal(box(WALLET), "Pro · 2,140 credits left · weekly limit 31%");
  assert.equal(box(FULL), "Pro · weekly limit reached · top-ups pay · 1,500 credits left");
  assert.equal(box(EMPTY), "Pro · weekly limit reached · 1,000 credits left");
  assert.equal(walletField(oneWalletOf(PAYG)!), "500 credits left");
});

test("the sentences: who pays, a debt, the change; nothing for what is missing", () => {
  const at1 = { paidFrom: "none", limitReached: "week", resetsAt: WALLET.week.resetsAt, biggerPlan: true } as const;
  assert.equal(whoPays(at1, { subscriber: true }), "This week's plan credits are used. There are no top-ups. New work starts again 2026-12-27 10:00 UTC. To go on now, top up or choose a bigger plan.");
  assert.equal(whoPays({ ...at1, limitReached: "period", resetsAt: null }, { subscriber: true }), "This period's plan credits are used. There are no top-ups. New work starts again when you top up.");
  assert.equal(whoPays({ ...at1, paidFrom: "top_up" }, { subscriber: true }), "This week's plan credits are used. Top-ups pay at the standard price until 2026-12-27 10:00 UTC.");
  assert.match(walletRows(oneWalletOf({ ...PAYG, leftCredits: 0, topUp: { leftCredits: -12, nextEndsAt: null, nextEndsCredits: null } })!)[0][1], /you owe 12 credits/);
  assert.equal(changeSaid(undefined), "");
  assert.equal(whoPays({ ...at1, debtStops: true }, { subscriber: true }), "The wallet is in debt, so new work cannot start. Top up to start again.");
  assert.doesNotMatch(claudePriceSaid(oneWalletOf(WALLET)), /Everything else/);
  assert.match(claudePriceSaid(oneWalletOf({ ...WALLET, claudeDiscount: 10, otherRate: 1.8 })), /divided by 10 .*Everything else costs 1\.8 times the standard price from the plan's credits\.$/);
  assert.equal(claudePriceSaid(oneWalletOf({ ...WALLET, claudeDiscount: null, otherRate: 1.8 })), "Everything else costs 1.8 times the standard price from the plan's credits.");
  for (const bad of [undefined, null, {}, { leftCredits: "5" }, { leftCredits: 5 }]) assert.equal(oneWalletOf(bad), null);
});

test("a refusal on one wallet never says to wait for a monthly subscription credit; the old one still does", () => {
  const old = billingRefusalHint({ error: { type: "subscription_credit_used" } });
  assert.match(old, /subscription credit/);
  assert.doesNotMatch(billingRefusalHint({ error: { type: "subscription_credit_used", wallet: EMPTY } }), /subscription credit/);
  assert.doesNotMatch(billingRefusalHint({ error: { type: "subscription_credit_used", walletState: { ...STATE, paidFrom: "none" } } }), /subscription credit/, "a key of some projects is sent no wallet");
});

test("the top-up notice: read from the header, said once per id on a computer; the operator's own is not it", () => {
  const h = (o: Record<string, string>) => new Headers(o);
  const text = "You've hit your Pro weekly limit. Work goes on from your top-up credits until it resets at 2026-12-27 10:00 UTC. Claude costs its full price there.";
  const id = `top-up-pays-week-${Date.parse(WALLET.week.resetsAt)}`;
  assert.deepEqual(topUpNoticeOf(h({ "x-foldrun-notice": encodeURIComponent(text), "x-foldrun-notice-id": id })), { id, text });
  assert.equal(topUpNoticeOf(h({ "x-foldrun-notice": "hello", "x-foldrun-notice-id": "iran-1" })), null);
  assert.equal(topUpNoticeOf(h({ "x-foldrun-notice": "%E0%A4%A", "x-foldrun-notice-id": id })), null);
  assert.deepEqual(topUpPays(oneWalletOf(FULL), { plan: "Pro", renews: true }), { id, text }, "the platform's own words, from a read of the wallet");
  assert.equal(topUpPays(oneWalletOf(WALLET), { plan: "Pro" }), null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-notice-"));
  assert.equal(firstTime(dir, "a", id), true);
  assert.equal(firstTime(dir, "a", id), false);
  assert.equal(firstTime(dir, "b", id), true, "another sign-in is told too");
  fs.rmSync(dir, { recursive: true });
});

test("the relay keeps the notice for the turn's end, once", async () => {
  const id = "top-up-pays-week-1798365600000";
  const up = http.createServer((_q, r) => { r.writeHead(200, { "content-type": "application/json", "x-foldrun-notice": encodeURIComponent("It's top-ups now"), "x-foldrun-notice-id": id }); r.end("{}"); });
  await new Promise<void>((ok) => up.listen(0, "127.0.0.1", ok));
  up.unref();
  const origin = `http://127.0.0.1:${(up.address() as any).port}`;
  const relay: any = await startRelay({ dir: os.tmpdir() });
  relay.set({ main: origin, origin, key: "k" });
  await fetch(`${relay.baseUrl}/v1/messages`, { method: "POST", headers: { authorization: `Bearer ${relay.secret}`, "x-api-key": relay.secret }, body: "{}" }).then((r) => r.text());
  assert.deepEqual(relay.takeTopUpNotice(), { id, text: "It's top-ups now" });
  assert.equal(relay.takeTopUpNotice(), null);
  up.closeAllConnections();
  up.close();
});

for (const [name, wallet, sent] of [["top-ups pay", FULL, true], ["nothing pays", EMPTY, false]] as const)
  test(`a koder turn with the week full, ${name}`, { timeout: 90_000 }, async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-ow-"));
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-owh-"));
    execFileSync("git", ["-C", d, "init", "-q"]);
    const WS = "/v1/projects/desk";
    let calls = 0;
    const ev = (e: Record<string, unknown>) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
    const answer = [{ type: "message_start", message: { id: "m", model: "claude-sonnet-test", usage: { input_tokens: 1, output_tokens: 1 } } }, { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }, { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Done." } }, { type: "content_block_stop", index: 0 }, { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 2 } }, { type: "message_stop" }].map(ev).join("");
    const s = await serve({
      "GET /v1/projects": () => ({ workspaces: [{ name: "desk" }] }), [`GET ${WS}`]: () => ({ name: "desk" }), [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
      [`GET ${WS}/source`]: () => ({ path: "agents/coder/agent.md", content: "---\nname: coder\nmodel: sonnet\n---\nYou code.\n", sha256: "x" }),
      "GET /v1/me": () => signIn(s.url),
      "GET /v1/organization/usage": () => ({ credits: { wallet, pots: { boughtUsd: 0 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
      "GET /v1/billing/coding-plan": () => sub({ allowance: { room: false, freeAt: WALLET.week.resetsAt, windows: [] }, wallet: { totalUsd: wallet.topUp.leftCredits / 100, creditsPerUsd: 100, ...wallet } }),
      "POST /v1/messages": () => { calls++; return raw(answer, "text/event-stream"); },
    });
    const turn = () => cli(["code", d, "--local", "--no-sandbox", "--yes", "--to", "desk", "-p", "hello", "--url", s.url, "--token", "k"], { env: { FOLDRUN_HOME: home, FOLDRUN_NO_AUTO_UPDATE: "1", XDG_STATE_HOME: home } });
    try {
      const one = await turn();
      assert.equal(calls > 0, sent, one.out);
      if (sent) {
        assert.match(one.stderr, /You've hit your Pro weekly limit\. Work goes on from your top-up credits/);
        assert.doesNotMatch((await turn()).out, /You've hit your Pro weekly limit/, "said once, not every turn");
      } else assert.match(one.out, /This week's plan credits are used\. There are no top-ups\. New work starts again 2026-12-27 10:00 UTC/);
    } finally {
      s.close();
      fs.rmSync(d, { recursive: true, force: true });
      fs.rmSync(home, { recursive: true, force: true });
    }
  });
