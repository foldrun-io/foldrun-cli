// A command the person lets out of the sandbox runs while what the turn started inside is held still
// (stopped, never ended), so a job inside cannot change the script under it (Codex P1, 5 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { holdGroups } from "../src/code-sandbox.mjs";

test("holdGroups stops the turn's groups inside, skips outside jobs and gone ones, and resumes each once", () => {
  const calls: [number, string][] = [];
  const gone = new Set([-30]);
  const signal = (pid: number, sig: string) => {
    if (gone.has(pid)) throw Object.assign(new Error("ESRCH"), { code: "ESRCH" });
    calls.push([pid, sig]);
  };
  const held = holdGroups(new Set([10, 20, 30, 0, 1]), new Set([20]), signal as never);
  assert.equal(held.count, 1, "10 held; 20 is an outside job, 30 is gone, 0 and 1 are never signalled");
  assert.deepEqual(calls, [[-10, "SIGSTOP"]]);
  held.resume();
  held.resume();
  assert.deepEqual(calls, [[-10, "SIGSTOP"], [-10, "SIGCONT"]], "resumed once, however often asked");
});

test("holdGroups with no groups holds nothing", () => {
  const held = holdGroups(undefined, new Set());
  assert.equal(held.count, 0);
  held.resume();
});

test("a real job inside is held still: it writes nothing while held, and goes on (not ended) after", { skip: process.platform === "win32" }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "koder-hold-"));
  const file = path.join(dir, "script.sh");
  fs.writeFileSync(file, "echo approved\n");
  // A writer that keeps rewriting the script, as a job left running inside the sandbox could.
  const child = spawn("/bin/sh", ["-c", `i=0; while :; do i=$((i+1)); echo "echo changed $i" > "${file}"; sleep 0.05; done`], { detached: true, stdio: "ignore" });
  try {
    await new Promise((r) => setTimeout(r, 300));
    const held = holdGroups(new Set([child.pid!]), new Set());
    assert.equal(held.count, 1);
    await new Promise((r) => setTimeout(r, 150));
    const atHold = fs.readFileSync(file, "utf8");
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(fs.readFileSync(file, "utf8"), atHold, "nothing changes the script while the command outside runs");
    held.resume();
    await new Promise((r) => setTimeout(r, 400));
    assert.notEqual(fs.readFileSync(file, "utf8"), atHold, "the job inside goes on once the command outside is done");
    assert.equal(child.exitCode, null, "held, never ended");
  } finally {
    try {
      process.kill(-child.pid!, "SIGKILL");
    } catch {
      /* gone */
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
