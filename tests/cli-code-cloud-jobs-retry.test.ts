// A cloud job start that failed while connecting sent nothing, so it is tried again (twice at most);
// any other failure may have started a run and is never repeated.

import test from "node:test";
import assert from "node:assert/strict";
import { isConnectTimeout, retryConnectTimeout, HttpError } from "../src/commands.mjs";

const connect = () => Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error("Connect Timeout Error"), { code: "UND_ERR_CONNECT_TIMEOUT" }) });
const make = (results: Array<() => unknown>) => {
  let calls = 0;
  return { start: async () => (results[calls++] ?? (() => { throw new Error("too many calls"); }))(), calls: () => calls };
};
const sleeps = () => { const got: number[] = []; return { got, sleep: async (ms: number) => { got.push(ms); } }; };

test("isConnectTimeout: the three connect-phase texts, not a read timeout or a 5xx", () => {
  assert.equal(isConnectTimeout(new Error("timeout exceeded when trying to connect")), true);
  assert.equal(isConnectTimeout(connect()), true);
  assert.equal(isConnectTimeout(new Error("ConnectTimeoutError: x")), true);
  assert.equal(isConnectTimeout(new Error("Headers Timeout Error (UND_ERR_HEADERS_TIMEOUT)")), false);
  assert.equal(isConnectTimeout(new HttpError("boom", 503, {})), false);
});

test("a connect timeout is tried again with 500ms then 1500ms, and the start then succeeds", async () => {
  const m = make([() => { throw connect(); }, () => { throw connect(); }, () => ({ runId: "r1" })]);
  const s = sleeps();
  assert.deepEqual(await retryConnectTimeout(m.start, new AbortController().signal, { sleep: s.sleep }), { runId: "r1" });
  assert.equal(m.calls(), 3);
  assert.deepEqual(s.got, [500, 1500]);
});

test("at most two more tries: the third connect timeout is thrown", async () => {
  const m = make([() => { throw connect(); }, () => { throw connect(); }, () => { throw connect(); }, () => ({})]);
  await assert.rejects(retryConnectTimeout(m.start, new AbortController().signal, { sleep: sleeps().sleep }), (e) => isConnectTimeout(e));
  assert.equal(m.calls(), 3);
});

test("a 5xx or a read timeout is not tried again", async () => {
  for (const err of [new HttpError("down", 500, {}), new Error("Headers Timeout Error (UND_ERR_HEADERS_TIMEOUT)"), new Error("The operation was aborted due to timeout")]) {
    const m = make([() => { throw err; }, () => ({ runId: "dup" })]);
    await assert.rejects(retryConnectTimeout(m.start, new AbortController().signal, { sleep: sleeps().sleep }), (e) => e === err);
    assert.equal(m.calls(), 1);
  }
});

test("no try after a stop: already aborted, or aborted during the wait", async () => {
  const done = new AbortController();
  done.abort();
  const a = make([() => { throw connect(); }, () => ({})]);
  await assert.rejects(retryConnectTimeout(a.start, done.signal, { sleep: sleeps().sleep }), (e) => isConnectTimeout(e));
  assert.equal(a.calls(), 1);

  const ac = new AbortController();
  const b = make([() => { throw connect(); }, () => ({})]);
  await assert.rejects(retryConnectTimeout(b.start, ac.signal, { sleep: async () => ac.abort() }), (e) => isConnectTimeout(e));
  assert.equal(b.calls(), 1);
});
