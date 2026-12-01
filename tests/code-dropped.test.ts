// A screenshot dropped from macOS's thumbnail is kept the moment its path arrives (FOL-500).
//   node --test tests/code-dropped.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";

const { keepDropped, keptCopyOf, filesIn, watchDrops, pruneDropped } = await import("../src/code-files.mjs");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "koder-drop-"));
const keep = path.join(root, "kept");
const shotDir = path.join(root, "var/folders/ab/T/TemporaryItems/NSIRD_screencaptureui_XyZ");
fs.mkdirSync(shotDir, { recursive: true });
const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082", "hex");
const shot = path.join(shotDir, "Screenshot 2026-12-01 at 5.54.40 PM.png");

test("a path with escaped spaces is copied at once, and the message is read from the copy after the original is gone", () => {
  fs.writeFileSync(shot, png);
  const made = keepDropped(`${shot.replace(/ /g, "\\ ")} `, keep);
  assert.equal(made.length, 1);
  assert.ok(made[0].startsWith(keep));
  fs.rmSync(shot);
  const found = filesIn(shot.replace(/ /g, "\\ "), root);
  assert.equal(found.length, 1);
  assert.equal(found[0].kind, "image");
  assert.equal(found[0].real, fs.realpathSync(made[0]));
  assert.ok(keptCopyOf(shot));
});

test("a quoted path is kept too, and an ordinary file is left alone", () => {
  const other = path.join(shotDir, "b b.png");
  fs.writeFileSync(other, png);
  assert.equal(keepDropped(`'${other}'`, keep).length, 1);
  const plain = path.join(root, "plain.png");
  fs.writeFileSync(plain, png);
  assert.equal(keepDropped(plain, keep).length, 0);
});

test("watching stdin copies a drop without taking the data from the reader", async () => {
  const other = path.join(shotDir, "c.png");
  fs.writeFileSync(other, png);
  const input = new PassThrough();
  process.env.XDG_STATE_HOME = path.join(root, "state");
  watchDrops(input as never);
  const got: string[] = [];
  input.on("data", (d) => got.push(String(d)));
  input.write(`${other} `);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(got.join(""), `${other} `);
  fs.rmSync(other);
  assert.ok(keptCopyOf(other));
});

test("old copies are pruned", () => {
  const f = path.join(keep, "old.png");
  fs.writeFileSync(f, png);
  pruneDropped(keep, Date.now() + 4 * 24 * 3600_000);
  assert.ok(!fs.existsSync(f));
});
