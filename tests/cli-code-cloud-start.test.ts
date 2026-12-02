// The start of a cloud turn (owner, 1 Dec 2026: 60 s with nothing on screen): the setup notes that say what is
// happening show once, dim; after 15 s of silence one line says it is alive; the phases go to the debug log as
// one `cloud_phases` line. A fake clock throughout — no sleeps.
//
//   node --test tests/cli-code-cloud-start.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { cloudStart, QUIET_NOTICE_MS } from "../src/code-cloud-start.mjs";

function setup() {
  let now = 1_000_000;
  const said: string[] = [];
  const logged: Array<[string, any]> = [];
  const start = cloudStart({ clock: () => now, say: (l) => said.push(l), log: (ev, data) => logged.push([ev, data]) });
  return { start, said, logged, advance: (ms: number) => (now += ms) };
}

test("setup notes show once each, as dim lines; configuration notes do not", () => {
  const { start } = setup();
  assert.equal(start.event({ type: "info", text: "clock: UTC (default)" }), null);
  assert.equal(start.event({ type: "info", text: "isolation: k8s" }), null);
  assert.equal(start.event({ type: "info", text: "preparing the sandbox" }), "  · preparing the sandbox");
  assert.equal(start.event({ type: "info", text: "preparing the sandbox" }), null, "once");
  assert.equal(start.event({ type: "info", text: "step started (model: sonnet)" }), "  · step started (model: sonnet)");
  // Once the agent speaks, later notes are the run page's again.
  assert.equal(start.event({ type: "text", text: "hi there" }), null);
  assert.equal(start.event({ type: "info", text: "copying the folder back" }), null);
});

test("15 s without an event: one line, once; none when something came", () => {
  const { start, said, advance } = setup();
  advance(QUIET_NOTICE_MS - 1);
  start.tick();
  assert.deepEqual(said, []);
  advance(1);
  start.tick();
  assert.deepEqual(said, ["  · still working: waiting for the model (Ctrl-C stops)"]);
  advance(60_000);
  start.tick();
  assert.equal(said.length, 1, "once");

  const b = setup();
  b.advance(10_000);
  b.start.event({ type: "info", text: "preparing the sandbox" });
  b.advance(10_000); // 20 s in, 10 s since the last event
  b.start.tick();
  assert.deepEqual(b.said, []);
  b.advance(5_000);
  b.start.tick();
  assert.equal(b.said.length, 1);

  const c = setup();
  c.start.event({ type: "text", text: "hi" });
  c.advance(120_000);
  c.start.tick();
  assert.deepEqual(c.said, [], "after the agent spoke, a long tool call is not 'waiting for the model'");
});

test("cloud_phases: elapsed ms of each phase, first of each only, no message text", () => {
  const { start, logged, advance } = setup();
  advance(4_400);
  start.created();
  advance(1_100);
  start.frame({ status: "queued" });
  start.frame({ status: "running" });
  advance(100);
  start.event({ type: "info", text: "secret-looking text" });
  advance(60_000);
  start.event({ type: "text", text: "hello" });
  advance(500);
  start.frame({ status: "running" });
  start.event({ type: "info", text: "later" });
  advance(1_500);
  start.end("completed");
  assert.equal(logged.length, 1);
  assert.equal(logged[0][0], "cloud_phases");
  assert.deepEqual(logged[0][1], { how: "completed", createdMs: 4_400, runningMs: 5_500, firstInfoMs: 5_600, firstTextMs: 65_600, totalMs: 67_600 });
  assert.ok(!JSON.stringify(logged).includes("secret-looking"));
});

test("cloud_phases: a turn that never got to speak logs null for what did not happen", () => {
  const { start, logged } = setup();
  start.end("stopped");
  assert.deepEqual(logged[0][1], { how: "stopped", createdMs: null, runningMs: null, firstInfoMs: null, firstTextMs: null, totalMs: 0 });
});

test("printNew in the quiet view prints the start notes through the turn's start, and refusals still show", async () => {
  const { printNew, setCloudStart } = await import("../src/commands.mjs");
  const { start } = setup();
  const out: string[] = [];
  const log = console.log;
  console.log = (...a: unknown[]) => void out.push(a.join(" "));
  try {
    setCloudStart(start);
    const step: any = { agent: "coder", events: [{ type: "info", text: "clock: UTC (default)" }, { type: "info", text: "preparing the sandbox" }], result: undefined };
    const seen = new Map();
    const run = { steps: [step] };
    printNew(run, seen, new Map(), { skipResult: true, quiet: true });
    step.events.push({ type: "info", text: "preparing the sandbox" }, { type: "info", text: "web.search: 1 of 1 used (WebSearch refused)" });
    printNew(run, seen, new Map(), { skipResult: true, quiet: true });
  } finally {
    setCloudStart(null);
    console.log = log;
  }
  assert.equal(out.filter((l) => l.includes("preparing the sandbox")).length, 1, out.join("\n"));
  assert.ok(!out.some((l) => l.includes("clock")));
  assert.ok(out.some((l) => l.includes("WebSearch refused")));
});

test("the platform's 'still starting' ticks become one note that says why (FOL-647)", async () => {
  const { cloudStart } = await import("../src/code-cloud-start.mjs");
  const cs = cloudStart({ log: () => {} });
  const a = cs.event({ type: "info", text: "sandbox: still starting — scheduling, image and boot, 10s so far" });
  const b = cs.event({ type: "info", text: "sandbox: still starting — scheduling, image and boot, 20s so far" });
  assert.match(String(a), /starting a cloud sandbox — up to about a minute/);
  assert.equal(b, null);
});
