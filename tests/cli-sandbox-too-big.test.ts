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
  assert.match(String(first?.hint), /too big to search on each message.*start foldrun code inside one repository/);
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

test("the walls are given a file to keep git's answers in, and keep them there (FOL-619)", async (t) => {
  if (process.platform !== "darwin" && process.platform !== "linux") return t.skip("no local sandbox here");
  const core = await import("@foldrun/core/local-sandbox");
  if (typeof (core as { readGitCacheFile?: unknown }).readGitCacheFile !== "function") return t.skip("this core keeps git's answers in memory only");
  let account: string | null = null;
  try {
    account = os.userInfo().homedir;
  } catch {
    /* no account home */
  }
  if (os.homedir() !== account) return t.skip("HOME is not the account's home: nothing is kept on disk");
  // Only where ~/.foldrun already is: making one would switch a foldrun on this machine from the XDG folders to it.
  const fr = path.join(os.homedir(), ".foldrun");
  if (!fs.existsSync(fr)) return t.skip("no ~/.foldrun here");
  const keep = fs.mkdtempSync(path.join(fr, ".test-gitcache-"));
  const file = path.join(keep, "sandbox-git-cache.json");
  const problem = (core as unknown as { gitCacheFileProblem: (f: string, roots: string[]) => string | null }).gitCacheFileProblem(file, []);
  if (problem) {
    fs.rmSync(keep, { recursive: true, force: true });
    return t.skip(`core keeps nothing there: the file ${problem}`);
  }
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-gitcache-")));
  try {
    const { spawnSync } = await import("node:child_process");
    assert.equal(spawnSync("git", ["init", "-q", dir]).status, 0);
    await new Promise((r) => setTimeout(r, 1100)); // past git's "racy" second
    const box = sandboxFor({ dir, sites: () => [], denyRead: () => [], gitCacheFile: file });
    const walls = await box.open();
    if (!walls) return t.skip(`the sandbox cannot start here: ${box.refusal()?.refused}`);
    await box.close();
    const kept = (core as unknown as { readGitCacheFile: (f: string) => Map<string, unknown> | null }).readGitCacheFile(file);
    assert.ok(kept && kept.size >= 1, "the answers are on disk");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(keep, { recursive: true, force: true });
  }
});
