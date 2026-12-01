// A cloud turn's quiet notice (cloudQuietWatch in src/code-hang.mjs, wired into codeTurn): said once after a long quiet,
// never stops the run. The clock is faked; nothing sleeps.
//
//   node --test tests/code-cloud-quiet.test.ts

import { test, mock } from "node:test";
import assert from "node:assert/strict";

const { cloudQuietWatch, limits } = await import("../src/code-hang.mjs");

const run = (ms: number) => { for (let t = 0; t < ms; t += 5_000) mock.timers.tick(5_000); };

const setup = (o: { explained?: () => boolean; quietMs?: number } = {}) => {
  mock.timers.enable({ apis: ["setInterval", "Date"] });
  let last = Date.now();
  const said: number[] = [];
  const events: any[] = [];
  const stop = cloudQuietWatch({
    idleFor: () => Date.now() - last,
    explained: o.explained ?? (() => false),
    say: (m) => void said.push(m),
    quietMs: o.quietMs,
    trace: ((ev: string, d: object = {}) => void events.push({ ev, ...d })) as never,
  });
  return { said, events, stop, news: () => { last = Date.now(); } };
};

test("the default is 10 minutes and FOLDRUN_KODER_CLOUD_QUIET_MS moves it", () => {
  delete process.env.FOLDRUN_KODER_CLOUD_QUIET_MS;
  assert.equal(limits.cloudQuietMs(), 600_000);
  process.env.FOLDRUN_KODER_CLOUD_QUIET_MS = "1234";
  assert.equal(limits.cloudQuietMs(), 1234);
  delete process.env.FOLDRUN_KODER_CLOUD_QUIET_MS;
});

test("a run quiet for 10 minutes is said once, with its minutes, and logged without text", () => {
  const w = setup();
  try {
    run(9 * 60_000);
    assert.deepEqual(w.said, []);
    run(2 * 60_000);
    assert.deepEqual(w.said, [10]);
    run(30 * 60_000);
    assert.equal(w.said.length, 1, "said once");
    assert.equal(w.events.length, 1);
    assert.equal(w.events[0].ev, "cloud_quiet");
    assert.ok(w.events[0].quietMs >= 600_000);
    assert.deepEqual(Object.keys(w.events[0]).sort(), ["ev", "limitMs", "quietMs"]);
  } finally { w.stop(); mock.timers.reset(); }
});

test("new events keep it quiet; something open that explains the silence holds it back", () => {
  let open = true;
  const w = setup({ explained: () => open });
  try {
    run(20 * 60_000);
    assert.deepEqual(w.said, [], "a question open explains it");
    open = false;
    w.news();
    run(9 * 60_000);
    w.news();
    run(9 * 60_000);
    assert.deepEqual(w.said, []);
    run(2 * 60_000);
    assert.equal(w.said.length, 1);
  } finally { w.stop(); mock.timers.reset(); }
});

test("the env var sets the time, and stopping the watch ends it", () => {
  process.env.FOLDRUN_KODER_CLOUD_QUIET_MS = "120000";
  const w = setup();
  try {
    run(130_000);
    assert.deepEqual(w.said, [2]);
  } finally { delete process.env.FOLDRUN_KODER_CLOUD_QUIET_MS; w.stop(); mock.timers.reset(); }
  const v = setup();
  v.stop();
  run(60 * 60_000);
  assert.deepEqual(v.said, []);
  mock.timers.reset();
});
