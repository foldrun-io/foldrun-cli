import assert from "node:assert/strict";
import test from "node:test";
import { bodyChunks, readUnder } from "../src/body-chunks.mjs";

/** A body that gives `parts`, then says nothing more unless `ends`. */
const body = (parts: string[], ends: boolean, seen: { cancelled?: unknown } = {}) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      for (const p of parts) c.enqueue(new TextEncoder().encode(p));
      if (ends) c.close();
    },
    cancel(reason) {
      seen.cancelled = reason ?? true;
    },
  });

test("bodyChunks: every chunk in order, and the end", async () => {
  const got: string[] = [];
  for await (const c of bodyChunks(body(["a", "b"], true), new AbortController().signal)) got.push(new TextDecoder().decode(c));
  assert.deepEqual(got, ["a", "b"]);
});

test("bodyChunks: a body that stopped ends with the signal's own reason, and is let go", async () => {
  const ctl = new AbortController(), why = new Error("nothing for 300 ms"), seen: { cancelled?: unknown } = {};
  setTimeout(() => ctl.abort(why), 50);
  await assert.rejects(async () => {
    for await (const _ of bodyChunks(body(["a"], false, seen), ctl.signal)) void _;
  }, (e) => e === why);
  assert.equal(seen.cancelled, why);
});

test("bodyChunks: a reader that leaves early lets the body go; an aborted signal reads nothing", async () => {
  const seen: { cancelled?: unknown } = {};
  for await (const _ of bodyChunks(body(["a", "b"], false, seen), new AbortController().signal)) break;
  assert.ok(seen.cancelled);
  await assert.rejects(readUnder(body(["a"], false).getReader(), AbortSignal.abort(new Error("over"))), /over/);
});
