// Which word of `foldrun code` is the folder and which the prompt (FOL-691).
import test from "node:test";
import assert from "node:assert/strict";
import { promptLike, promptFromWords, promptNotFolder, shortText } from "../src/code-args.mjs";

test("a word with a line break, or a part longer than a file name, reads as a prompt; a path does not", () => {
  assert.equal(promptLike("fix it\nthen test"), true);
  assert.equal(promptLike("x".repeat(256)), true);
  assert.equal(promptLike(`${"a".repeat(200)}/${"b".repeat(200)}`), false, "a long path of short names is a path");
  assert.equal(promptLike("My Project"), false);
  assert.equal(promptLike("../app"), false);
  assert.equal(promptLike(undefined), false);
});

test("-p with no prompt right after it: the last word that is not a folder is the prompt; a folder stays the folder", () => {
  const folders = new Set(["app", "."]);
  const folder = (w: string) => folders.has(w);
  assert.deepEqual(promptFromWords(["app", "fix the login"], folder), { task: "fix the login", positional: ["app"] });
  assert.deepEqual(promptFromWords(["fix the login"], folder), { task: "fix the login", positional: [] });
  // A brief that reads as a prompt is the prompt even if a folder of that name were there.
  const long = `line one\nline two`;
  assert.deepEqual(promptFromWords([long], () => true), { task: long, positional: [] });
  assert.match((promptFromWords(["app"], folder) as any).problem, /-p has no prompt: "app" is a folder/);
  assert.match((promptFromWords([], folder) as any).problem, /-p has no prompt/);
  // Where -p stood decides first (Codex): `code missing-dir -p --yes src` — src is the prompt, missing-dir stays the folder.
  const has = (w: string) => w === "src" || w === "app";
  assert.deepEqual(promptFromWords(["missing-dir", "src"], has, 1), { task: "src", positional: ["missing-dir"] });
  assert.deepEqual(promptFromWords(["app", "fix it"], has, 1), { task: "fix it", positional: ["app"] });
  assert.deepEqual(promptFromWords(["app", "fix it"], has, 0), { task: "fix it", positional: ["app"] });
  // Nothing after -p: the words before it are looked at, as ever.
  assert.deepEqual(promptFromWords(["app", "fix it"], has, 2), { task: "fix it", positional: ["app"] });
  assert.match((promptFromWords(["app"], has, 1) as any).problem, /-p has no prompt: "app" is a folder/);
});

test("the message for a brief where the folder goes is short and points at -p", () => {
  const m = promptNotFolder(`Do this.\n${"and more ".repeat(50)}`);
  assert.match(m, /^"Do this\. and more .*…" reads as a prompt, not a folder — give it with -p/);
  assert.ok(m.length < 200);
  assert.equal(shortText("a  b\n c"), "a b c");
});
