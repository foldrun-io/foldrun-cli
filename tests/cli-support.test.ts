// `foldrun support` (26 Dec 2026): the hosted platform's support cases, by the same doors as the dashboard's Support page.
//
//   node --test tests/cli-support.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, at, cli, raw } from "./fake-platform.ts";

const ID = "sc_0123456789abcdef01234567", FILE = "sf_0123456789abcdef01234567";
const one = (over: object = {}) => ({ id: ID, number: 1042, subject: "A run stopped", category: "agents", severity: "high", status: "open", lastFrom: "customer", answerDueAt: null, solved: null, openedBy: "ana@example.test", createdAt: "2026-12-26T08:00:00.000Z", updatedAt: "2026-12-26T08:00:00.000Z", closedAt: null, ...over });

test("support lists, opens with a file, answers, closes and reopens; each write carries its own idempotency key", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-support-"));
  fs.writeFileSync(path.join(dir, "log.txt"), "line 1");
  fs.writeFileSync(path.join(dir, "run.exe"), "x");
  const s = await serve({
    "GET /v1/support-cases": () => ({ cases: [one()], more: true }),
    "POST /v1/support-cases": () => ({ case: one() }),
    [`/v1/support-cases/${ID}/messages`]: () => ({ case: one() }),
    [`/v1/support-cases/${ID}/close`]: () => ({ case: one({ status: "closed", solved: true }) }),
    [`/v1/support-cases/${ID}/reopen`]: () => ({ case: one() }),
  });
  const list = await at(s.url, "support", "--status", "open");
  const open = await at(s.url, "support", "open", "A run stopped", "--category", "agents", "--severity", "high", "--message", "At step 2", "--file", path.join(dir, "log.txt"));
  const write = await at(s.url, "support", "write", ID, "--message", "Still stops");
  const close = await at(s.url, "support", "close", ID, "--solved", "yes");
  const reopen = await at(s.url, "support", "reopen", ID);
  const sent = s.seen.length;
  const refused = [
    await at(s.url, "support", "open", "x y z", "--message", "no category"),
    await at(s.url, "support", "open", "x y z", "--category", "other", "--message", "m", "--file", path.join(dir, "run.exe")),
    await at(s.url, "support", "close", ID, "--solved", "maybe"),
    await at(s.url, "support", "show", "42"),
    await at(s.url, "support", "delete", ID),
  ];
  s.close();
  fs.rmSync(dir, { recursive: true, force: true });
  for (const r of [list, open, write, close, reopen]) assert.equal(r.code, 0, r.out);
  assert.match(list.out, /#1042/);
  assert.match(list.out, new RegExp(`--before ${ID}`));
  assert.equal(s.seen[0].query.get("status"), "open");
  assert.deepEqual(JSON.parse(s.seen[1].body), { subject: "A run stopped", category: "agents", severity: "high", body: "At step 2", files: [{ name: "log.txt", type: "text/plain", data: Buffer.from("line 1").toString("base64") }] });
  assert.deepEqual(s.seen.slice(2).map((x) => JSON.parse(x.body)), [{ body: "Still stops", files: [] }, { solved: true }, {}]);
  assert.equal(new Set(s.seen.slice(1).map((x) => x.headers["idempotency-key"])).size, 4);
  for (const r of refused) assert.equal(r.code, 1, r.out);
  assert.equal(s.seen.length, sent, "a refused command sends nothing");
});

test("support show prints the messages without their control characters; file saves one, never over another or outside", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-support-")), out = path.join(dir, "got.txt");
  const s = await serve({
    [`/v1/support-cases/${ID}`]: () => ({ case: one(), messages: [{ id: "sm_1", from: "support", author: null, body: "Try \u202e\u001b[31magain in C:\\logs", files: [{ id: FILE, name: "../../steps.txt", type: "text/plain", size: 6 }], createdAt: "2026-12-26T09:00:00.000Z" }] }),
    [`/v1/support-cases/${ID}/files/${FILE}`]: () => raw("1. run", "text/plain"),
  });
  const show = await at(s.url, "support", "show", ID);
  const save = await at(s.url, "support", "file", ID, FILE, "--out", out);
  const again = await at(s.url, "support", "file", ID, FILE, "--out", out);
  // With no --out: in this folder and no other, whatever way out its name asks for.
  const own = path.join(dir, "in");
  fs.mkdirSync(own);
  const plain = await cli(["support", "file", ID, FILE, "--url", s.url, "--token", "k"], { cwd: own });
  s.close();
  assert.match(show.out, /support/);
  assert.ok(!show.out.includes("\u001b[31magain") && !show.out.includes("\u202e"));
  assert.ok(show.out.includes("again in C:\\logs"), "a path reads as it was written");
  assert.match(show.out, new RegExp(FILE));
  assert.equal(save.code, 0, save.out);
  assert.equal(fs.readFileSync(out, "utf8"), "1. run");
  assert.deepEqual([plain.code, fs.readdirSync(own), fs.readdirSync(dir).sort()], [0, ["__.._steps.txt"], ["got.txt", "in"]], plain.out);
  assert.equal(again.code, 1);
  assert.match(again.out, /already there/);
  fs.rmSync(dir, { recursive: true, force: true });
});
