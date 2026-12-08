// `foldrun signup status`: the open /v1/signup — free, paid and the plans —
// with no key sent, and an exit 1 for a platform that does not answer or
// answers another shape. Through the real binary against a fake platform.
//
//   node --test tests/cli-signup-status.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { serve, cli, failing } from "./fake-platform.ts";

test("signup status: both doors, no key sent", async () => {
  const s = await serve({ "/v1/signup": () => ({ free: true, paid: false, plans: [] }) });
  const r = await cli(["signup", "status", "--url", s.url]);
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /free\s+open/);
  assert.match(r.out, /paid\s+closed/);
  assert.deepEqual(s.seen.map((x) => x.url), ["/v1/signup"]);
  assert.equal(s.seen[0].headers.authorization, undefined, "an open route: no key sent");
});

test("signup status: closed says so; plain `signup` is status", async () => {
  const s = await serve({ "/v1/signup": () => ({ free: false, paid: false, plans: [] }) });
  const r = await cli(["signup", "--url", s.url]);
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /registration is closed/);
});

test("signup status: the plans, while paid is open", async () => {
  const plans = [{ id: "pro", name: "Pro", price: { amount: 9900, currency: "usd", interval: "month" }, credits: 9900, storageGb: null, vcpu: 8, memoryGiB: 16, priority: true }];
  const s = await serve({ "/v1/signup": () => ({ free: false, paid: true, plans }) });
  const r = await cli(["signup", "status", "--url", s.url]);
  const j = await cli(["signup", "status", "--json", "--url", s.url]);
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Pro\s+99 USD\/month/);
  assert.match(r.out, /high-priority lane/);
  assert.deepEqual(JSON.parse(j.out), { free: false, paid: true, plans });
});

test("signup status: another shape, or no answer, is exit 1", async () => {
  const s = await serve({ "/v1/signup": () => ({ open: true }) });
  const bad = await cli(["signup", "status", "--url", s.url]);
  s.close();
  assert.equal(bad.code, 1, bad.out);
  assert.match(bad.out, /not \{ free, paid, plans \}/);
  const gone = await cli(["signup", "status", "--url", "http://127.0.0.1:9", "--timeout", "2"]);
  assert.equal(gone.code, 1, gone.out);
});

test("signup --help names status", async () => {
  const r = await cli(["signup", "--help"]);
  assert.match(r.out, /signup status/);
});

test("signup status: places left under a limit, and the waiting list when full", async () => {
  const s = await serve({ "/v1/signup": () => ({ free: true, paid: false, plans: [], seatsLeft: 4, waitlist: false }) });
  const r = await cli(["signup", "status", "--url", s.url]);
  s.close();
  assert.match(r.out, /places left\s+4/);
  const f = await serve({ "/v1/signup": () => ({ free: false, paid: false, plans: [], seatsLeft: null, waitlist: true }) });
  const full = await cli(["signup", "--url", f.url]);
  f.close();
  assert.match(full.out, /closed or full — join the waiting list: foldrun signup waitlist/);
});

test("signup waitlist: posts the address, no key; open sign-up and bad input exit 1", async () => {
  const s = await serve({ "POST /v1/signup/waitlist": () => ({ ok: true }) });
  const r = await cli(["signup", "waitlist", "ana@example.com", "--url", s.url]);
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /on the waiting list/);
  assert.equal(s.seen[0].method, "POST");
  assert.deepEqual(JSON.parse(s.seen[0].body), { email: "ana@example.com" });
  assert.equal(s.seen[0].headers["content-type"], "application/json");
  assert.equal(s.seen[0].headers.authorization, undefined, "an open route: no key sent");
  const o = await serve({ "POST /v1/signup/waitlist": () => failing(409, { error: "sign-up is open: sign up instead" }) });
  const open = await cli(["signup", "waitlist", "ana@example.com", "--url", o.url]);
  o.close();
  assert.equal(open.code, 1, open.out);
  assert.match(open.out, /sign-up is open/);
  const n = await serve({ "POST /v1/signup/waitlist": () => failing(404, { error: "this install keeps no waiting list" }) });
  const none = await cli(["signup", "waitlist", "ana@example.com", "--url", n.url]);
  n.close();
  assert.equal(none.code, 1, none.out);
  assert.match(none.out, /keeps no waiting list — ask whoever runs it/);
  const bad = await cli(["signup", "waitlist", "not-an-address"]);
  assert.notEqual(bad.code, 0);
  assert.match(bad.out + (bad as { err?: string }).err, /an email address/);
});
