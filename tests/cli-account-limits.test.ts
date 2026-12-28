// `foldrun organization limits`: what the plan lets the account hold (FOL-713
// step 6, GET /v1/organization/limits).
//
//   node --test tests/cli-account-limits.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { serve, at } from "./fake-platform.ts";

const col = (keys: number | string, projects: number | string, minutes: number, a2a: boolean) => ({ teams_owned: 1, members: 1, projects, api_keys: keys, scheduled_flows: 2, schedule_min_minutes: minutes, a2a_publish: a2a });
const body = {
  on: true,
  plan: "starter",
  limits: [
    { name: "projects", kind: "count", per: "account", allowed: 3, used: 4 },
    { name: "api_keys", kind: "count", per: "account", allowed: 5, used: 2 },
    { name: "schedule_min_minutes", kind: "minutes", per: "account", allowed: 60, used: null },
    { name: "a2a_publish", kind: "switch", per: "account", allowed: false, used: 0 },
  ],
  plans: { wallet: col(2, 1, 60, false), starter: col(5, 3, 60, false), pro: col(20, 10, 5, true), max: col(100, "unlimited", 1, true) },
  forSale: ["starter", "pro", "max"],
};

test("one GET; each limit, what is in use, every plan's figure, the account's marked, an overage said", async () => {
  const s = await serve({ "/v1/organization/limits": () => body });
  const r = await at(s.url, "organization", "limits");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(s.seen.map((x) => `${x.method} ${x.url}`), ["GET /v1/organization/limits"]);
  assert.match(r.out, /plan\s+Starter/);
  assert.match(r.out, /Starter \*/);
  assert.match(r.out, /API keys\s+2\s+5\s+2\s+5\s+20\s+100/);
  assert.match(r.out, /projects\s+4\s+3\s+1\s+3\s+10\s+unlimited/);
  assert.match(r.out, /shortest schedule\s+—\s+every 60 min\s+every 60 min\s+every 60 min\s+every 5 min\s+every 1 min/);
  assert.match(r.out, /publish over A2A\s+0\s+no\s+no\s+no\s+yes\s+yes/);
  assert.match(r.out, /over the plan in projects/);
  assert.match(r.out, /foldrun billing plans/);
});

test("--json is the document; limits not switched on and no plans sold are said", async () => {
  const s = await serve({ "/v1/organization/limits": () => body });
  const j = await at(s.url, "organization", "limits", "--json");
  s.close();
  assert.deepEqual(JSON.parse(j.out.slice(j.out.indexOf("{"))), body);
  const off = await serve({ "/v1/organization/limits": () => ({ ...body, on: false, plans: { wallet: col(0, 0, 0, false) } }) });
  const o = await at(off.url, "organization", "limits");
  off.close();
  assert.match(o.out, /not switched on yet/);
  const none = await serve({ "/v1/organization/limits": () => ({ on: false, plan: null, limits: [], plans: null, forSale: [] }) });
  const n = await at(none.url, "organization", "limits");
  none.close();
  assert.match(n.out, /sells no plans/);
});

test("work at once (slice 2): runs, cloud koder sessions and browsers, and that past one work waits", async () => {
  const w = (runs: number, koder: number, browsers: number) => ({ runs_at_once: runs, koder_sessions_at_once: koder, browsers_at_once: browsers });
  const s = await serve({
    "/v1/organization/limits": () => ({
      ...body,
      limits: [
        { name: "runs_at_once", kind: "count", per: "account", waits: true, allowed: 2, used: 1 },
        { name: "koder_sessions_at_once", kind: "count", per: "account", waits: true, allowed: 1, used: 0 },
        { name: "browsers_at_once", kind: "count", per: "account", waits: true, allowed: 1, used: 1 },
      ],
      plans: { wallet: w(1, 1, 1), starter: w(2, 1, 1), pro: w(5, 3, 3), max: w(20, 10, 10) },
    }),
  });
  const r = await at(s.url, "organization", "limits");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /runs at once\s+1\s+2\s+1\s+2\s+5\s+20/);
  assert.match(r.out, /cloud coding sessions at once\s+0\s+1\s+1\s+1\s+3\s+10/);
  assert.match(r.out, /cloud browsers at once\s+1\s+1\s+1\s+1\s+3\s+10/);
  assert.match(r.out, /new work waits for one of yours to finish; it never fails/);
  assert.doesNotMatch(r.out, /over the plan/);
});

test("compute (slice 3): amounts in their units — the pool at once and one sandbox's most", async () => {
  const c = (v: number, g: number, sv: number, sg: number) => ({ compute_vcpu: v, compute_memory_gib: g, sandbox_vcpu: sv, sandbox_memory_gib: sg });
  const s = await serve({
    "/v1/organization/limits": () => ({
      ...body,
      limits: [
        { name: "compute_vcpu", kind: "amount", unit: "vCPU", per: "account", waits: true, allowed: 2, used: 1.5 },
        { name: "sandbox_memory_gib", kind: "amount", unit: "GiB", per: "account", allowed: 4, used: null },
      ],
      plans: { wallet: c(2, 4, 2, 4), starter: c(2, 4, 2, 4), pro: c(8, 16, 4, 8), max: c(32, 64, 8, 32) },
    }),
  });
  const r = await at(s.url, "organization", "limits");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /vCPU at once\s+1\.5 vCPU\s+2 vCPU\s+2 vCPU\s+2 vCPU\s+8 vCPU\s+32 vCPU/);
  assert.match(r.out, /memory in one sandbox\s+—\s+4 GiB\s+4 GiB\s+4 GiB\s+8 GiB\s+32 GiB/);
});

test("anything after limits is refused before any request", async () => {
  const s = await serve({});
  const r = await at(s.url, "organization", "limits", "set");
  s.close();
  assert.notEqual(r.code, 0);
  assert.match(r.out, /foldrun billing plans/);
  assert.equal(s.seen.length, 0);
});

test("run length and lane (slice 4): minutes as min or h, the lane as a switch, and that parked time is not counted", async () => {
  const l = (m: number, fast: boolean) => ({ run_minutes: m, fast_lane: fast });
  const s = await serve({
    "/v1/organization/limits": () => ({
      ...body,
      plan: "pro",
      limits: [
        { name: "run_minutes", kind: "amount", unit: "minutes", per: "account", allowed: 120, used: null },
        { name: "fast_lane", kind: "switch", per: "account", allowed: false, used: null },
      ],
      plans: { wallet: l(30, false), starter: l(30, false), pro: l(120, false), max: l(480, true) },
    }),
  });
  const r = await at(s.url, "organization", "limits");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /one run, active at most\s+—\s+2 h\s+30 min\s+30 min\s+2 h\s+8 h/);
  assert.match(r.out, /fast queue lane\s+—\s+no\s+no\s+no\s+no\s+yes/);
  assert.match(r.out, /time it is parked \(an approval, a wait:, room to start\) is not counted/);
  assert.doesNotMatch(r.out, /over the plan/);
});

test("API rate (slice 5): a multiple of the base", async () => {
  const r5 = (x: number) => ({ api_rate: x });
  const s = await serve({
    "/v1/organization/limits": () => ({
      ...body,
      plan: "pro",
      limits: [{ name: "api_rate", kind: "amount", unit: "×", per: "account", allowed: 3, used: null }],
      plans: { wallet: r5(1), starter: r5(1), pro: r5(3), max: r5(10) },
    }),
  });
  const r = await at(s.url, "organization", "limits");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /API rate\s+—\s+3×\s+1×\s+1×\s+3×\s+10×/);
});

test("storage included (slice 8): GB, 0 on the wallet", async () => {
  const g = (x: number) => ({ storage_gb: x });
  const s = await serve({
    "/v1/organization/limits": () => ({
      ...body,
      plan: "starter",
      limits: [{ name: "storage_gb", kind: "amount", unit: "GB", per: "account", allowed: 2, used: null }],
      plans: { wallet: g(0), starter: g(2), pro: g(5), max: g(25) },
    }),
  });
  const r = await at(s.url, "organization", "limits");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /storage included\s+—\s+2 GB\s+0 GB\s+2 GB\s+5 GB\s+25 GB/);
});

test("Fable models (slice 7): a switch, Max only", async () => {
  const f = (x: boolean) => ({ fable_models: x });
  const s = await serve({
    "/v1/organization/limits": () => ({
      ...body,
      plan: "pro",
      limits: [{ name: "fable_models", kind: "switch", per: "account", allowed: false, used: null }],
      plans: { wallet: f(false), starter: f(false), pro: f(false), max: f(true) },
    }),
  });
  const r = await at(s.url, "organization", "limits");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Fable subscription coverage\s+—\s+no\s+no\s+no\s+no\s+yes/);
  assert.doesNotMatch(r.out, /over the plan/);
});

test("compute at once is said to be on shared machines; called a ceiling only while plan limits hold it (9 Dec 2026)", async () => {
  const c = (v: number) => ({ compute_vcpu: v });
  const doc = (on: boolean) => ({ ...body, on, limits: [{ name: "compute_vcpu", kind: "amount", unit: "vCPU", per: "account", waits: true, allowed: 16, used: 2 }], plans: { wallet: c(2), starter: c(2), pro: c(8), max: c(16) } });
  const s = await serve({ "/v1/organization/limits": () => doc(true) });
  const r = await at(s.url, "organization", "limits");
  s.close();
  assert.match(r.out, /vCPU at once: up to your figure \(yours\) at once, on shared machines/);
  assert.doesNotMatch(r.out, /memory at once/, "only the figures the answer holds are named (Codex r2)");
  const unl = await serve({ "/v1/organization/limits": () => ({ ...doc(true), limits: [{ ...doc(true).limits[0], allowed: "unlimited" }] }) });
  const u = await at(unl.url, "organization", "limits");
  unl.close();
  assert.match(u.out, /on shared machines/);
  assert.doesNotMatch(u.out, /up to your figure/, "no figure is no ceiling (Codex r2)");
  const off = await serve({ "/v1/organization/limits": () => doc(false) });
  const o = await at(off.url, "organization", "limits");
  off.close();
  assert.match(o.out, /on shared machines/);
  assert.doesNotMatch(o.out, /up to your figure/, "a figure nothing holds the account to is not its ceiling");
});

test("wallet-only organizations see trust-based customer and retention figures", async (t) => {
  const { run } = await import("../src/commands.mjs");
  const lines: string[] = [];
  t.mock.method(console, "log", (...args: unknown[]) => { lines.push(args.join(" ")); });
  t.mock.method(globalThis, "fetch", async () => Response.json({
    ...body, on: false, forSale: [], limits: [
      { name: "end_customers", kind: "count", allowed: 10, used: 11, trustLevel: "new", phase: "enforced" },
      { name: "history_days", kind: "amount", unit: "days", allowed: 7, trustLevel: "new", display: true },
    ],
  }));
  assert.equal(await run("organization", ["limits"], { url: "https://limits.example.test", token: "test-token" }, "."), 0);
  const out = lines.join("\n");
  assert.match(out, /10 \(new trust\)/);
  assert.match(out, /≥ 7 days \(new trust\)/);
  assert.match(out, /over the account limit/);
  assert.match(out, /Contact the operator/);
  assert.doesNotMatch(out, /Starter|billing plans/);
});
