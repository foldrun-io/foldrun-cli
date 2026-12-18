// FOL-683: `foldrun webhooks subscriptions` (the account's webhook
// subscriptions, /v1/webhooks), `--subscription <id>` on deliveries and
// redeliver, and `foldrun api spec --asyncapi`.
//
//   node --test tests/cli-webhook-subscriptions.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, at } from "./fake-platform.ts";
import { run as runCommand } from "../src/commands.mjs";

const sub = (over: Record<string, unknown> = {}) => ({
  id: "whs_1",
  url: "https://hooks.example.com/in",
  events: ["failed", "completed"],
  workspaces: null,
  description: "ops",
  secretHint: "whsec_AbCd…",
  enabled: true,
  endpoint: { failingSince: null, lastSuccessAt: null, lastFailureAt: null, disabledAt: null, disabledReason: null },
  ...over,
});
const SECRET = "whsec_" + "Q".repeat(43) + "=";

test("subscriptions lists each with its events, projects and secret hint", async () => {
  const s = await serve({
    "/v1/webhooks": () => ({
      subscriptions: [sub(), sub({ id: "whs_2", enabled: false, workspaces: ["desk"] }), sub({ id: "whs_3", endpoint: { disabledAt: "2026-12-01T00:00:00.000Z", disabledReason: "every delivery failed for 3 days running" } })],
      events: [{ name: "failed", about: "a run failed" }],
      max: 25,
    }),
  });
  const r = await at(s.url, "webhooks", "subscriptions");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /whs_1\s+on\s+https:\/\/hooks\.example\.com\/in/);
  assert.match(r.out, /events failed, completed · every project · secret whsec_AbCd…/);
  assert.match(r.out, /whs_2\s+off/);
  assert.match(r.out, /projects desk/);
  assert.match(r.out, /whs_3\s+switched off/);
  assert.match(r.out, /subscriptions test whs_3/);
});

test("add posts url, events and projects, and prints the secret once", async () => {
  const s = await serve({ "POST /v1/webhooks": () => ({ subscription: sub(), secret: SECRET }) });
  const r = await at(s.url, "webhooks", "subscriptions", "add", "https://hooks.example.com/in", "--events", "failed, completed", "--projects", "desk,seo", "--description", "ops");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.equal(s.seen[0].method, "POST");
  assert.deepEqual(JSON.parse(s.seen[0].body), { url: "https://hooks.example.com/in", events: ["failed", "completed"], workspaces: ["desk", "seo"], description: "ops" });
  assert.ok(r.out.includes(SECRET));
  assert.match(r.out, /shown once/);
});

test("add without --events says how", async () => {
  const s = await serve({});
  const r = await at(s.url, "webhooks", "subscriptions", "add", "https://x.example/");
  s.close();
  assert.notEqual(r.code, 0);
  assert.match(r.out, /--events failed,completed/);
  assert.equal(s.seen.length, 0);
});

test("set sends only what it names; --receiver is the new url, --url stays the platform's; a rotated secret is printed", async () => {
  const s = await serve({ "PATCH /v1/webhooks/whs_1": () => ({ subscription: sub({ enabled: false }), secret: SECRET }) });
  const r = await at(s.url, "webhooks", "subscriptions", "set", "whs_1", "--receiver", "https://new.example/in", "--projects", "*", "--enabled", "false", "--rotate-secret");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(s.seen[0].body), { url: "https://new.example/in", workspaces: null, enabled: false, rotateSecret: true });
  assert.ok(r.out.includes(SECRET));
  const none = await at(s.url, "webhooks", "subscriptions", "set", "whs_1");
  assert.notEqual(none.code, 0);
  assert.match(none.out, /--receiver <url>/);
});

test("test exits on whether the receiver took it; rm asks, --yes deletes", async () => {
  const s = await serve({
    "POST /v1/webhooks/whs_1/test": () => ({ ok: false, deliveryId: "dlv_9", statusCode: 500, detail: "HTTP 500", delivery: null }),
    "DELETE /v1/webhooks/whs_1": () => ({ deleted: true }),
  });
  const t = await at(s.url, "webhooks", "subscriptions", "test", "whs_1");
  assert.equal(t.code, 1, t.out);
  assert.match(t.out, /✗ whs_1\s+dlv_9/);
  const refused = await at(s.url, "webhooks", "subscriptions", "rm", "whs_1");
  assert.notEqual(refused.code, 0);
  assert.match(refused.out, /pass --yes/);
  assert.equal(s.seen.filter((x) => x.method === "DELETE").length, 0, "nothing deleted without a yes");
  const rm = await at(s.url, "webhooks", "subscriptions", "rm", "whs_1", "--yes");
  s.close();
  assert.equal(rm.code, 0, rm.out);
  assert.equal(s.seen.at(-1)?.method, "DELETE");
});

test("deliveries and redeliver --subscription read the subscription's log, no project needed", async () => {
  const s = await serve({
    "/v1/webhooks/whs_1/deliveries": () => ({
      deliveries: [{ id: "dlv_1", event: "failed", status: "delivered", attempts: 1, attemptLog: [], lastStatusCode: 204, lastError: null, nextAttemptAt: null, createdAt: "2026-12-01T01:00:00.000Z" }],
      total: 1, limit: 30, offset: 0, endpoint: { disabledAt: null },
    }),
    "POST /v1/webhooks/whs_1/deliveries/dlv_1/redeliver": () => ({ ok: true, attempt: { n: 2, statusCode: 204, durationMs: 9, response: null, error: null, manual: true }, delivery: {} }),
  });
  const d = await at(s.url, "webhooks", "deliveries", "--subscription", "whs_1");
  const re = await at(s.url, "webhooks", "redeliver", "dlv_1", "--subscription", "whs_1");
  s.close();
  assert.equal(d.code, 0, d.out);
  assert.match(d.out, /failed\s+delivered\s+1×\s+HTTP 204.*dlv_1/);
  assert.match(d.out, /redeliver <id> --subscription whs_1/);
  assert.equal(re.code, 0, re.out);
  assert.equal(s.seen[1].method, "POST");
});

test("api spec --asyncapi saves the AsyncAPI document", async () => {
  const doc = { asyncapi: "3.0.0", info: { title: "foldrun webhooks", version: "2026-12-02" }, channels: { notify: {}, subscription: {} }, components: { messages: { a: {}, b: {}, c: {} } } };
  const s = await serve({ "/v1/asyncapi.json": () => doc });
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-asyncapi-")), "asyncapi.json");
  const r = await at(s.url, "api", "spec", "--asyncapi", "--out", out);
  const piped = await at(s.url, "api", "spec", "--asyncapi");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(fs.readFileSync(out, "utf8")), doc);
  assert.match(r.out, /AsyncAPI 3\.0\.0, 2 channels, 3 messages/);
  assert.deepEqual(JSON.parse(piped.out), doc);
  assert.equal(s.seen[0].url, "/v1/asyncapi.json");
});

test("add with --workspaces given empty sends it empty, for the platform to refuse — never every project", async () => {
  const s = await serve({ "POST /v1/webhooks": () => ({ subscription: sub(), secret: SECRET }) });
  await at(s.url, "webhooks", "subscriptions", "add", "https://hooks.example.com/in", "--events", "failed", "--projects", "");
  s.close();
  assert.deepEqual(JSON.parse(s.seen[0].body).workspaces, []);
});

test("spellings that would quietly mean every project, the wrong log or an unchanged receiver are refused before any call", async () => {
  const s = await serve({});
  for (const args of [
    ["webhooks", "subscriptions", "add", "https://x.example/", "--events", "failed", "--workspaces=desk"],
    ["webhooks", "subscriptions", "add", "https://x.example/", "--events", "failed", "--to", "desk"],
    ["webhooks", "subscriptions", "set", "whs_1", "--receiver", "--rotate-secret"],
    ["webhooks", "deliveries", "--subscription"],
    ["webhooks", "redeliver", "dlv_1", "--subscription", "whs_1", "--project", "desk"],
    ["webhooks", "redeliver", "dlv_1", "--subscription", ""],
  ]) {
    const r = await at(s.url, ...args);
    assert.notEqual(r.code, 0, args.join(" "));
  }
  s.close();
  assert.equal(s.seen.length, 0, "nothing was sent");
});

test("near misses are refused, not dropped: --project, add --enabled, a word after --rotate-secret", async () => {
  const s = await serve({});
  for (const args of [
    ["webhooks", "subscriptions", "add", "https://x.example/", "--events", "failed", "--project", "desk"],
    ["webhooks", "subscriptions", "add", "https://x.example/", "--events", "failed", "--enabled", "false"],
    ["webhooks", "subscriptions", "set", "whs_1", "--rotate-secret", "false"],
    ["webhooks", "deliveries", "--subscription=whs_1"],
  ]) {
    const r = await at(s.url, ...args);
    assert.notEqual(r.code, 0, args.join(" "));
  }
  s.close();
  assert.equal(s.seen.length, 0, "nothing was sent");
});

test("add and set refuse a flag they do not read, so a misspelt scope never means every project", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", () => assert.fail("an invalid scope must never be sent"));
  const flags = { url: "https://platform.example.test", token: "fixture", project: "desk" };
  await assert.rejects(
    runCommand("webhooks", ["subscriptions", "add", "https://x.example/"], { ...flags, events: "failed" }, process.cwd(), null),
    /does not read --project .*--projects a,b/,
  );
  await assert.rejects(
    runCommand("webhooks", ["subscriptions", "set", "whs_1"], flags, process.cwd(), null),
    /does not read --project .*--projects a,b/,
  );
  assert.equal(fetch.mock.callCount(), 0);
});

test("set --workspaces all names a project called all; only '*' widens to every project", async () => {
  const s = await serve({ "PATCH /v1/webhooks/whs_1": () => ({ subscription: sub() }) });
  await at(s.url, "webhooks", "subscriptions", "set", "whs_1", "--projects", "all");
  s.close();
  assert.deepEqual(JSON.parse(s.seen[0].body), { workspaces: ["all"] });
});

test("a bare --profile is refused, and a receiver's answer prints without terminal controls", async () => {
  const s = await serve({ "POST /v1/webhooks/whs_1/test": () => ({ ok: true, statusCode: 200, detail: "fine\u001b]52;c;aGk=\u0007 done", deliveryId: "whd_1" }) });
  const bare = await at(s.url, "webhooks", "subscriptions", "add", "https://x.example/", "--events", "failed", "--profile");
  assert.notEqual(bare.code, 0);
  assert.match(bare.out, /--profile needs a value/);
  const t = await at(s.url, "webhooks", "subscriptions", "test", "whs_1");
  s.close();
  assert.doesNotMatch(t.out, /\u001b\]52/);
  assert.match(t.out, /fine\]52;c;aGk= done/);
});

test("rm reads no --dry-run, --subscription and --to together are refused, a replay's null secret is not printed as one", async () => {
  const s = await serve({ "POST /v1/webhooks": () => ({ subscription: sub(), secret: null }) });
  const rm = await at(s.url, "webhooks", "subscriptions", "rm", "whs_1", "--yes", "--dry-run");
  assert.notEqual(rm.code, 0);
  assert.match(rm.out, /does not read --dry-run/);
  const both = await at(s.url, "webhooks", "deliveries", "--subscription", "whs_1", "--to", "desk");
  assert.notEqual(both.code, 0);
  const add = await at(s.url, "webhooks", "subscriptions", "add", "https://x.example/", "--events", "failed");
  s.close();
  assert.equal(s.seen.filter((x) => x.method === "DELETE").length, 0);
  assert.doesNotMatch(add.out, /store it now/);
  assert.match(add.out, /--rotate-secret/);
});

test("redeliver is a write: --dry-run is refused, never ignored", async () => {
  const s = await serve({});
  const r = await at(s.url, "webhooks", "redeliver", "whd_1", "--subscription", "whs_1", "--dry-run");
  s.close();
  assert.notEqual(r.code, 0);
  assert.match(r.out, /does not read --dry-run/);
  assert.equal(s.seen.length, 0);
});
