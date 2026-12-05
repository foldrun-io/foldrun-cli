import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { trimKeepDir, keepRoot, keepRootPath, scavengeKeepRoot } from "../src/commands.mjs";
import { spawnSync } from "node:child_process";

test("a conversation's kept output past its budget loses its oldest turns first; other entries are left alone", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "keep-trim-"));
  try {
    const turn = (name: string, bytes: number, ageS: number) => {
      const p = path.join(dir, name);
      fs.mkdirSync(p);
      fs.writeFileSync(path.join(p, "out-1.log"), "x".repeat(bytes));
      const t = Date.now() / 1000 - ageS;
      fs.utimesSync(p, t, t);
    };
    turn("step-old", 600, 300);
    turn("step-mid", 600, 200);
    turn("step-new", 600, 100);
    fs.mkdirSync(path.join(dir, "other"));
    fs.writeFileSync(path.join(dir, "other", "big"), "y".repeat(5000));
    trimKeepDir(dir, 1300);
    assert.deepEqual(fs.readdirSync(dir).sort(), ["other", "step-mid", "step-new"]);
    trimKeepDir(dir, 1300);
    assert.deepEqual(fs.readdirSync(dir).sort(), ["other", "step-mid", "step-new"], "within the budget nothing goes");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("empty turn folders go even when they are newer than a kept one within the budget", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "keep-trim-"));
  try {
    const turn = (name: string, bytes: number, ageS: number) => {
      const p = path.join(dir, name);
      fs.mkdirSync(p);
      if (bytes) fs.writeFileSync(path.join(p, "out-1.log"), "x".repeat(bytes));
      const t = Date.now() / 1000 - ageS;
      fs.utimesSync(p, t, t);
    };
    turn("step-a", 100, 300);
    turn("step-b", 0, 200);
    turn("step-c", 0, 100);
    trimKeepDir(dir, 1000);
    assert.deepEqual(fs.readdirSync(dir), ["step-a"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the keep root is made the person's own, 0700, and refused when it is not", () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "keep-root-"));
  try {
    const root = path.join(base, "koder-output-x");
    assert.equal(keepRoot(root), root);
    const st = fs.lstatSync(root);
    assert.ok(st.isDirectory() && !st.isSymbolicLink());
    assert.equal(st.mode & 0o077, 0);
    assert.equal(keepRoot(root), root, "the same one again");
    fs.chmodSync(root, 0o755);
    assert.equal(keepRoot(root), null, "open to others: not used");
    const link = path.join(base, "koder-output-link");
    fs.symlinkSync(base, link);
    assert.equal(keepRoot(link), null, "a link: not used");
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("the keep root's place does not follow TMPDIR", () => {
  if (process.platform === "win32") return;
  assert.equal(path.dirname(keepRootPath()), fs.realpathSync("/tmp"));
});

test("a session that ended without its clean-up loses its folder; a live one keeps it", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "keep-root-"));
  try {
    const dead = spawnSync(process.execPath, ["-e", "process.stdout.write(String(process.pid))"]).stdout.toString();
    let space = "h";
    try {
      space = /\[(\d+)\]/.exec(fs.readlinkSync("/proc/self/ns/pid"))?.[1] ?? "h";
    } catch {
      /* not Linux */
    }
    fs.mkdirSync(path.join(root, `out-${space}-${dead}-abc`));
    fs.mkdirSync(path.join(root, `out-${space}-${process.ppid}-def`));
    fs.mkdirSync(path.join(root, `out-${space}-${process.pid}-ghi`));
    fs.mkdirSync(path.join(root, `out-999999-${dead}-jkl`)); // another pid namespace's: never judged from here
    fs.mkdirSync(path.join(root, "other"));
    scavengeKeepRoot(root, true);
    assert.deepEqual(fs.readdirSync(root).sort(), [`out-${space}-${process.pid}-ghi`, `out-${space}-${process.ppid}-def`, `out-999999-${dead}-jkl`, "other"].sort());
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
