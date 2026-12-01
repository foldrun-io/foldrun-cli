import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveSessionRef } from "../src/code-search.mjs";

const local = [
  { file: "a", context: "code-2ee4968a71a0c447", ws: "p", dir: "/x", url: "", account: "", agent: "coder", localOnly: true, at: "2026-12-01", name: "fix the retry" },
  { file: "b", context: "code-2ee9999999999999", ws: "p", dir: "/y", url: "", account: "", agent: "coder", localOnly: true, at: "2026-12-01", name: "web64 lesson" },
];

test("an id the lists know is itself", () => {
  assert.deepEqual(resolveSessionRef("code-2ee4968a71a0c447", [], local as any), { id: "code-2ee4968a71a0c447" });
});
test("a laptop-only session is found by its name", () => {
  assert.deepEqual(resolveSessionRef("Fix the retry", [], local as any), { id: "code-2ee4968a71a0c447" });
  assert.deepEqual(resolveSessionRef("lesson", [], local as any), { id: "code-2ee9999999999999" });
});
test("a start of an id works once unique, and says so when two match", () => {
  assert.deepEqual(resolveSessionRef("code-2ee49", ["code-10942514ee646692"], local as any), { id: "code-2ee4968a71a0c447" });
  const r: any = resolveSessionRef("code-2ee", [], local as any);
  assert.match(r.error, /matches 2 sessions/);
});
test("an unknown word is an error, an unknown well-formed id passes through", () => {
  assert.match((resolveSessionRef("nothing", [], local as any) as any).error, /no session called/);
  assert.deepEqual(resolveSessionRef("code-0123456789abcdef", [], local as any), { id: "code-0123456789abcdef" });
});
