// The API conventions from the CLI's side: every call says which API
// version it was written for, every write carries one Idempotency-Key that
// its own retry reuses, a 429 is waited out once, and `foldrun api spec`
// saves the platform's OpenAPI document.
//
//   node --test tests/cli-api-standards.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, at, raw, failing, WORKSPACES } from "./fake-platform.ts";
import { API_VERSION } from "../src/commands.mjs";

const running = {
  id: "run-live",
  flow: "hourly",
  status: "running",
  startedAt: new Date(Date.now() - 60_000).toISOString(),
  finishedAt: null,
  steps: [{ agent: "sender", group: 1, status: "running", attempts: 1, costUsd: 0.01, events: [], result: null }],
};

const limited = () => raw(JSON.stringify({ error: "rate limit: this API key may make 60 writes a minute — retry in 0s", retry_after: 0 }), "application/json", { "retry-after": "0", "x-ratelimit-limit": "60" }, 429);

test("the API version this CLI was built for goes out on every call", async () => {
  assert.match(API_VERSION, /^\d{4}-\d{2}-\d{2}$/);
  const s = await serve({ "/v1/workspaces": () => WORKSPACES, "/v1/workspaces/blog-desk/runs/run-live": () => running, "POST /v1/workspaces/blog-desk/runs/run-live/stop": () => ({ ok: true, runId: "run-live", status: "failed" }) });
  const r = await at(s.url, "stop", "run-live", "--to", "blog-desk", "--yes");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.ok(s.seen.length > 0);
  for (const x of s.seen) assert.equal(x.headers["foldrun-version"], API_VERSION, `${x.method} ${x.url}`);
  const post = s.seen.find((x) => x.method === "POST")!;
  assert.match(String(post.headers["idempotency-key"]), /^[0-9a-f-]{36}$/, "a write carries an Idempotency-Key");
  assert.equal(s.seen.find((x) => x.method === "GET")!.headers["idempotency-key"], undefined, "a read does not");
});

test("a 429 is waited out once, and the retry reuses the same Idempotency-Key", async () => {
  let n = 0;
  const s = await serve({
    "/v1/workspaces": () => WORKSPACES,
    "/v1/workspaces/blog-desk/runs/run-live": () => running,
    "POST /v1/workspaces/blog-desk/runs/run-live/stop": () => (++n === 1 ? limited() : { ok: true, runId: "run-live", status: "failed" }),
  });
  const r = await at(s.url, "stop", "run-live", "--to", "blog-desk", "--yes");
  s.close();
  assert.equal(r.code, 0, r.out);
  const posts = s.seen.filter((x) => x.method === "POST");
  assert.equal(posts.length, 2, "asked twice");
  assert.equal(posts[0].headers["idempotency-key"], posts[1].headers["idempotency-key"], "one key per invocation");
});

test("a second 429 is a clear message, not a loop", async () => {
  const s = await serve({
    "/v1/workspaces": () => WORKSPACES,
    "/v1/workspaces/blog-desk/runs/run-live": () => running,
    "POST /v1/workspaces/blog-desk/runs/run-live/stop": limited,
  });
  const r = await at(s.url, "stop", "run-live", "--to", "blog-desk", "--yes");
  s.close();
  assert.notEqual(r.code, 0);
  assert.match(r.out, /rate limit/);
  assert.match(r.out, /already waited once/);
  assert.equal(s.seen.filter((x) => x.method === "POST").length, 2, "one retry, then stop");
});

test("api spec: stdout, or --out <file>", async () => {
  const doc = { openapi: "3.1.0", info: { title: "foldrun API", version: "2026-10-01" }, paths: { "/v1/healthz": { get: {} }, "/v1/keys": { get: {}, post: {} } } };
  const s = await serve({ "/v1/openapi.json": () => doc });
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-spec-")), "openapi.json");
  const r = await at(s.url, "api", "spec", "--out", out);
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(fs.readFileSync(out, "utf8")), doc);
  assert.match(r.out, /2 paths, 3 operations/);
  const piped = await at(s.url, "api", "spec");
  s.close();
  assert.deepEqual(JSON.parse(piped.out), doc);
  const bad = await at(s.url, "api", "nope");
  assert.equal(bad.code, 1);
});

// ---- the door's "busy" (FOL-477)

const busy = (code = "busy_account", after = 0) =>
  raw(JSON.stringify({ error: "this account already has 2 starting runs in progress, its limit — nothing was started.", code, retry_after: after }), "application/json", { "retry-after": String(after) }, code === "busy_install" ? 503 : 429);

test("a busy door is waited out until it opens, the same request and the same key, and it says so", async () => {
  let n = 0;
  const s = await serve({
    "/v1/workspaces": () => WORKSPACES,
    "/v1/workspaces/blog-desk/runs/run-live": () => running,
    "POST /v1/workspaces/blog-desk/runs/run-live/stop": () => (++n <= 3 ? busy(n === 2 ? "busy_install" : "busy_account", 0) : { ok: true, runId: "run-live", status: "failed" }),
  });
  const r = await at(s.url, "stop", "run-live", "--to", "blog-desk", "--yes");
  s.close();
  assert.equal(r.code, 0, r.out);
  const posts = s.seen.filter((x) => x.method === "POST");
  assert.equal(posts.length, 4, "three busy answers, then the one that went through");
  const keys = posts.map((p) => p.headers["idempotency-key"]);
  assert.match(String(keys[0]), /^[0-9a-f-]{36}$/, "the first send carries a key");
  assert.deepEqual(keys, Array(posts.length).fill(keys[0]), "one key throughout");
  assert.match(r.out, /foldrun is busy/);
});

test("a busy door's retry sends the very same body, not an empty or changed one", async () => {
  const sent = JSON.stringify({ step: 2, instruction: "only the fix" });
  const failed = { id: "run-old", flow: "publish", status: "failed", startedAt: "2026-09-25T00:00:00.000Z", finishedAt: "2026-09-25T00:05:00.000Z", steps: [{ agent: "writer", status: "completed" }, { agent: "publisher", status: "failed" }] };
  let n = 0;
  const s = await serve({
    "/v1/workspaces": () => WORKSPACES,
    "/v1/workspaces/blog-desk/runs/run-old": () => failed,
    // Goes through only for the body first sent; any other body never does.
    "POST /v1/workspaces/blog-desk/runs/run-old/rerun": (body) => (body !== sent ? failing(400, { error: "not the body that was sent" }) : ++n <= 2 ? busy("busy_account", 0) : { ok: true, runId: "run-new", from: "run-old", steps: 2 }),
  });
  const r = await at(s.url, "rerun", "run-old", "--from", "2", "--instruction", "only the fix", "--to", "blog-desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  const posts = s.seen.filter((x) => x.method === "POST");
  assert.equal(posts.length, 3, "two busy answers, then the one that went through");
  for (const p of posts) assert.equal(p.body, sent, "each send carries the first body");
  const keys = posts.map((p) => p.headers["idempotency-key"]);
  assert.match(String(keys[0]), /^[0-9a-f-]{36}$/);
  assert.deepEqual(keys, [keys[0], keys[0], keys[0]], "one key throughout");
});

test("a door that asks for longer than the budget is not waited, and the message says when to send it, not that it waited", async () => {
  const s = await serve({
    "/v1/workspaces": () => WORKSPACES,
    "/v1/workspaces/blog-desk/runs/run-live": () => running,
    "POST /v1/workspaces/blog-desk/runs/run-live/stop": () => busy("busy_install", 600),
  });
  const r = await at(s.url, "stop", "run-live", "--to", "blog-desk", "--yes");
  s.close();
  assert.notEqual(r.code, 0);
  assert.equal(s.seen.filter((x) => x.method === "POST").length, 1, "600 s is past the 90 s budget: asked once");
  assert.doesNotMatch(r.out, /waited and asked again/);
  assert.doesNotMatch(r.out, /in a minute/);
  assert.match(r.out, /Nothing was started: send it again in 600 s/);
});

test("a Retry-After past a minute is waited as sent, inside the budget (FOL-477 review)", async () => {
  const { doorBusy } = await import("../src/commands.mjs");
  const answer = (after: number) => new Response(JSON.stringify({ error: "busy", code: "busy_install", retry_after: after }), { status: 503, headers: { "retry-after": String(after) } });
  assert.deepEqual(await doorBusy(answer(75)), { seconds: 75 }, "the server's 75 s, not 60");
  assert.deepEqual(await doorBusy(answer(600)), { seconds: 600 }, "the setting's most; the budget decides whether to wait it");
});

test("a door that stays busy ends with a message that says nothing was started, not a rate-limit loop", async () => {
  const s = await serve({
    "/v1/workspaces": () => WORKSPACES,
    "/v1/workspaces/blog-desk/runs/run-live": () => running,
    "POST /v1/workspaces/blog-desk/runs/run-live/stop": () => busy("busy_account", 0),
  });
  const r = await at(s.url, "stop", "run-live", "--to", "blog-desk", "--yes");
  s.close();
  assert.notEqual(r.code, 0);
  assert.match(r.out, /still full.*Nothing was started/);
  assert.doesNotMatch(r.out, /already waited once/);
  assert.ok(s.seen.filter((x) => x.method === "POST").length <= 12);
});

test("FOLDRUN_BUSY_WAIT=0 asks only once", async () => {
  process.env.FOLDRUN_BUSY_WAIT = "0";
  try {
    const s = await serve({
      "/v1/workspaces": () => WORKSPACES,
      "/v1/workspaces/blog-desk/runs/run-live": () => running,
      "POST /v1/workspaces/blog-desk/runs/run-live/stop": () => busy("busy_account", 1),
    });
    const r = await at(s.url, "stop", "run-live", "--to", "blog-desk", "--yes");
    s.close();
    assert.notEqual(r.code, 0);
    assert.equal(s.seen.filter((x) => x.method === "POST").length, 1);
  } finally {
    delete process.env.FOLDRUN_BUSY_WAIT;
  }
});
