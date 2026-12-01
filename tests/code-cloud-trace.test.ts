// A cloud turn of foldrun code in the debug log (turnTrace, where: "cloud"), and the end lines it shares with a local one.
//
//   node --test tests/code-cloud-trace.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

process.env.FOLDRUN_KODER_STALL_MS = "50";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "koder-cloud-trace-"));
const file = path.join(dir, "koder.log");
process.env.FOLDRUN_KODER_LOG = file;
process.env.FOLDRUN_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
process.env.FOLDRUN_FOLLOW_BACKOFF_MS = "0";
process.env.NO_COLOR = "1";
const { turnTrace } = await import("../src/code-trace.mjs");
const { followRemote, cloudTurnWhy } = await import("../src/commands.mjs");
const lines = () => fs.readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));

test("a cloud turn logs the run, its event types, a stall and its end — and no text", async () => {
  const t = turnTrace({ turn: 1, where: "cloud" });
  t.event("cloud_run", { runId: "run-1" });
  t.event("cloud_event", { step: 0, type: "tool", tool: "Bash" });
  await new Promise((r) => setTimeout(r, 200));
  t.end("completed");
  const l = lines();
  assert.equal(l.find((x) => x.ev === "turn_start").where, "cloud");
  assert.deepEqual(l.filter((x) => x.ev === "cloud_run").map((x) => x.runId), ["run-1"]);
  const stall = l.filter((x) => x.ev === "stall").at(-1);
  assert.ok(stall, "a quiet cloud turn writes a stall line");
  assert.equal(stall.lastMessage, "cloud_event");
  assert.equal(l.at(-1).ev, "turn_end");
});

test("followRemote reports a reconnect and each stream it opens to onTrace", async () => {
  let streams = 0;
  const rec = (status: string) => ({ id: "r1", status, steps: [{ agent: "coder", events: [{ type: "text", text: "SECRET WORDS" }] }] });
  const server = http.createServer((req, res) => {
    if (req.url?.endsWith("/stream")) {
      streams++;
      res.writeHead(200, { "content-type": "text/event-stream" });
      if (streams === 1) {
        res.end(`event: run\ndata: ${JSON.stringify(rec("running"))}\n\n`);
      } else {
        res.write(`event: run\ndata: ${JSON.stringify(rec("completed"))}\n\n`);
        res.end("event: done\ndata: {}\n\n");
      }
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(rec("running")));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const saw: string[] = [];
  const log = console.log;
  const err = console.error;
  console.log = () => {};
  console.error = () => {};
  try {
    const end = await followRemote(url, { token: "k" }, "ws", "r1", new Map(), new Map(), { quiet: true, onTrace: (ev: string) => saw.push(ev) });
    assert.equal(end?.status, "completed");
  } finally {
    console.log = log;
    console.error = err;
    server.close();
  }
  assert.deepEqual(saw, ["cloud_stream_open", "cloud_reconnect", "cloud_stream_open"]);
});

test("cloudTurnWhy gives the failed step's error as one line, else the run's status", () => {
  const run = { id: "r", status: "failed", steps: [{ agent: "coder", status: "failed", error: "model\ncredential  refused", events: [] }, { agent: "sub", subagentOf: "coder", status: "completed", events: [] }] };
  assert.equal(cloudTurnWhy(run), "model credential refused");
  assert.equal(cloudTurnWhy({ id: "r", status: "failed", steps: [{ agent: "coder", status: "failed", events: [{ type: "error", text: "out of budget" }] }] }), "out of budget");
  assert.equal(cloudTurnWhy({ id: "r", status: "cancelled", steps: [{ agent: "coder", status: "cancelled", events: [] }] }), "the run ended cancelled");
  assert.equal(cloudTurnWhy({ id: "r", status: "failed", steps: [] }), null);
});
