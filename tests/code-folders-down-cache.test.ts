// A turn on this computer asks for the folders from the repository's top down several times (instructions, skills,
// commands), and each ask started a git process the turn waited for (measured: 20 to 60 ms each). The answer is kept
// while the nearest .git above the folder is the same — and is asked again when that changes.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { foldersDown } from "../src/code-context.mjs";

test("foldersDown starts git once for a folder however often it is asked, and again after the folder becomes a repository", () => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-down-")));
  const bin = path.join(root, "bin");
  const log = path.join(root, "git.log");
  fs.mkdirSync(bin);
  const real = execFileSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();
  fs.writeFileSync(path.join(bin, "git"), `#!/bin/sh\necho x >> "${log}"\nexec "${real}" "$@"\n`, { mode: 0o755 });
  const work = path.join(root, "work", "sub");
  fs.mkdirSync(work, { recursive: true });
  const was = process.env.PATH;
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").split("\n").filter(Boolean).length : 0);
  process.env.PATH = `${bin}${path.delimiter}${was}`;
  try {
    assert.deepEqual(foldersDown(work), [work]);
    for (let i = 0; i < 4; i++) assert.deepEqual(foldersDown(work), [work]);
    assert.equal(calls(), 1, "git was started more than once for the same folder");
    // A caller changing what it got must not change what the next one gets.
    foldersDown(work).push("x");
    assert.deepEqual(foldersDown(work), [work]);
    execFileSync(real, ["-C", path.join(root, "work"), "init", "-q"]);
    const after = calls();
    assert.deepEqual(foldersDown(work), [path.join(root, "work"), work]);
    assert.ok(calls() > after, "a new repository was not looked up");
  } finally {
    process.env.PATH = was;
    fs.rmSync(root, { recursive: true, force: true });
  }
});
