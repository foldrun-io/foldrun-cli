// koder's debug log (src/code-trace.mjs): a line per event, no content, a stall line naming what is open.
//
//   node --test tests/code-trace.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.FOLDRUN_KODER_STALL_MS = "50";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "koder-trace-"));
const file = path.join(dir, "koder.log");
process.env.FOLDRUN_KODER_LOG = file;
const { trace, traceFile, turnTrace, plainUrl } = await import("../src/code-trace.mjs");
const lines = () => fs.readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));

test("the log is where the variable says, and off when it says off", () => {
  assert.equal(traceFile({ FOLDRUN_KODER_LOG: "off" } as never), null);
  assert.equal(traceFile({ XDG_STATE_HOME: "/s" } as never, "/h"), "/s/foldrun/koder.log");
  assert.equal(traceFile({} as never, "/h"), "/h/.local/state/foldrun/koder.log");
  assert.equal(traceFile(process.env), file);
});

test("a URL is logged without its query or credentials", () => {
  assert.equal(plainUrl("https://u:p@api.foldrun.dev/v1/messages?key=secret#x"), "https://api.foldrun.dev/v1/messages");
  assert.equal(plainUrl("not a url"), "?");
});

test("a turn records its tools and requests, with times and never their content", () => {
  const t = turnTrace({ turn: 3 });
  const r = t.request("https://api.foldrun.dev/v1/messages?token=abc");
  r.headers(200);
  r.end("body done");
  t.message({ type: "assistant", message: { content: [{ type: "tool_use", id: "toolu_123456789", name: "Bash", input: { command: "echo SECRET" } }] } });
  t.message({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "toolu_123456789", content: "SECRET OUT", is_error: false }] } });
  t.end("ok");
  const l = lines();
  assert.deepEqual(l.map((x) => x.ev), ["turn_start", "request", "response", "request_end", "tool_start", "tool_end", "turn_end"]);
  assert.equal(l.find((x) => x.ev === "tool_end").name, "Bash");
  assert.equal(l.find((x) => x.ev === "request").url, "https://api.foldrun.dev/v1/messages");
  assert.ok(!fs.readFileSync(file, "utf8").includes("SECRET"));
  assert.ok(!fs.readFileSync(file, "utf8").includes("abc"));
});

test("a failed write never throws", () => {
  const prev = process.env.FOLDRUN_KODER_LOG;
  process.env.FOLDRUN_KODER_LOG = "/dev/null/nope/koder.log";
  assert.doesNotThrow(() => trace("x"));
  process.env.FOLDRUN_KODER_LOG = prev;
});

test("a quiet turn writes a stall line naming the open tool and request", async () => {
  const t = turnTrace({});
  t.request("https://api.foldrun.dev/v1/messages");
  t.message({ type: "assistant", message: { content: [{ type: "tool_use", id: "toolu_stuck0001", name: "Bash" }] } });
  await new Promise((r) => setTimeout(r, 200));
  t.end("stopped");
  const stall = lines().filter((x) => x.ev === "stall").at(-1);
  assert.ok(stall, "no stall line");
  assert.equal(stall.tools[0].name, "Bash");
  assert.equal(stall.requests[0].url, "https://api.foldrun.dev/v1/messages");
  assert.ok(stall.quietMs >= 50);
});
