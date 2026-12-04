import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sandboxFor } from "../src/code-sandbox.mjs";

test("a folder too big to search is refused once and the answer kept — not walked again on every message (4 Dec 2026)", async (t) => {
  if (process.platform !== "darwin" && process.platform !== "linux") return t.skip("no local sandbox here");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "toobig-"));
  // Deeper than core's search goes: refused for the folder's shape, as 100,000+ folders is.
  let d = dir;
  for (let i = 0; i < 70; i++) d = path.join(d, "d");
  fs.mkdirSync(d, { recursive: true });
  const box = sandboxFor({ dir, sites: () => [], denyRead: () => [] });
  assert.equal(await box.open(), null);
  const first = box.refusal();
  if (!/deeper than|more than/.test(String(first?.refused))) return t.skip(`refused for another reason here: ${first?.refused}`);
  assert.match(String(first?.hint), /too big to search on each message.*start koder inside one repository/);
  // The walk is gone: deleting the deep folders would let it open, but the kept answer stands for now.
  fs.rmSync(path.join(dir, "d"), { recursive: true, force: true });
  const at = performance.now();
  assert.equal(await box.open(), null);
  assert.ok(performance.now() - at < 50, "answered from what was kept");
  assert.equal(box.refusal(), first);
  await box.close();
});

test("a folder past the search's size is found without stopping the process; a small one is not over", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { foldersOver } = await import("../src/code-sandbox.mjs");
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "koder-over-"));
  try {
    for (let i = 0; i < 30; i++) fs.mkdirSync(path.join(d, `a${i}`, "b", "c"), { recursive: true });
    assert.equal(await foldersOver(d, 1000), false);
    assert.equal(await foldersOver(d, 50), true, "91 folders is over 50");
    for (let i = 0; i < 80; i++) fs.mkdirSync(path.join(d, ".git", "objects", `x${i}`), { recursive: true });
    fs.writeFileSync(path.join(d, ".git", "HEAD"), "ref: refs/heads/main\n");
    assert.equal(await foldersOver(d, 100), false, "a repository's .git is not counted, as core does not search it");
    fs.symlinkSync(d, path.join(d, "loop"));
    assert.equal(await foldersOver(d, 1000), false, "links are not followed");
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});
