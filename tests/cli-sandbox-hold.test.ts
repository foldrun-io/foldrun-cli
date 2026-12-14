// A command the person lets out of the sandbox runs while what the turn started inside is held still
// (stopped, never ended), so a job inside cannot change the script under it (Codex P1, 5 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { holdGroups } from "../src/code-sandbox.mjs";

type Row = { pid: number; ppid: number; pgid: number; stat: string };
/** A fake machine: signals change the state of every process in a group. */
function machine(rows: Row[], opts: { refuse?: Record<number, string>; ignoreStop?: Set<number> } = {}) {
  const calls: [number, string][] = [];
  const signal = (pid: number, sig: string) => {
    const g = -pid;
    if (opts.refuse?.[g]) throw Object.assign(new Error(opts.refuse[g]), { code: opts.refuse[g] });
    if (!rows.some((r) => r.pgid === g)) throw Object.assign(new Error("ESRCH"), { code: "ESRCH" });
    calls.push([pid, sig]);
    for (const r of rows) if (r.pgid === g && !opts.ignoreStop?.has(r.pid)) r.stat = sig === "SIGSTOP" ? "T" : "S";
  };
  return { calls, io: { signal: signal as never, table: () => rows.map((r) => ({ ...r })), wait: () => {}, tries: 3 } };
}
const me = (): Row => ({ pid: process.pid, ppid: 1, pgid: process.pid, stat: "S" });

test("holds the turn's groups inside, skips outside jobs and gone ones, and resumes each once", () => {
  const rows = [me(), { pid: 10, ppid: process.pid, pgid: 10, stat: "S" }, { pid: 20, ppid: process.pid, pgid: 20, stat: "S" }];
  const m = machine(rows);
  const held = holdGroups(new Set([10, 20, 30, 0, 1]), new Set([20]), m.io);
  assert.equal(held.ok, true);
  assert.equal(held.count, 1, "10 held; 20 is an outside job, 30 is gone, 0 and 1 are never signalled");
  assert.deepEqual(m.calls, [[-10, "SIGSTOP"]]);
  held.resume();
  held.resume();
  assert.deepEqual(m.calls, [[-10, "SIGSTOP"], [-10, "SIGCONT"]], "resumed once, however often asked");
});

test("a child that moved to a group of its own is found by its parent and held too (Codex)", () => {
  const rows = [me(), { pid: 10, ppid: process.pid, pgid: 10, stat: "S" }, { pid: 11, ppid: 10, pgid: 11, stat: "S" }, { pid: 12, ppid: 11, pgid: 11, stat: "S" }];
  const m = machine(rows);
  const held = holdGroups(new Set([10]), new Set(), m.io);
  assert.equal(held.ok, true);
  assert.equal(held.count, 2);
  assert.ok(rows.every((r) => r.pid === process.pid || r.stat === "T"), "every process below the job is stopped");
  held.resume();
  assert.ok(rows.every((r) => r.stat !== "T"));
});

test("a stop refused for any reason but 'gone' runs nothing and resumes what was held (Codex)", () => {
  const rows = [me(), { pid: 10, ppid: process.pid, pgid: 10, stat: "S" }, { pid: 40, ppid: process.pid, pgid: 40, stat: "S" }];
  const m = machine(rows, { refuse: { 40: "EPERM" } });
  const held = holdGroups(new Set([10, 40]), new Set(), m.io);
  assert.equal(held.ok, false);
  assert.match(held.why, /EPERM/);
  assert.equal(rows[1].stat, "S", "10 was resumed");
});

test("a process that does not stop in time refuses the run and resumes the rest (Codex)", () => {
  const rows = [me(), { pid: 10, ppid: process.pid, pgid: 10, stat: "S" }];
  const m = machine(rows, { ignoreStop: new Set([10]) });
  const held = holdGroups(new Set([10]), new Set(), m.io);
  assert.equal(held.ok, false);
  assert.match(held.why, /did not stop/);
  assert.deepEqual(m.calls.at(-1), [-10, "SIGCONT"]);
});

test("a ps table without this process in it is no reading of this machine (Codex)", async () => {
  const { parsePs } = await import("../src/code-sandbox.mjs");
  const out = "  10     1    10 S\n  11    10    10 T\n";
  assert.equal(parsePs(out, 99), null, "valid rows, but not this process: refused");
  assert.equal(parsePs("", 99), null, "nothing read: refused");
  assert.deepEqual(parsePs(out + "  99     1    99 Ss\n", 99)?.map((r) => r.pid), [10, 11, 99]);
});

test("ps that cannot be read refuses the run (Codex)", () => {
  const rows = [me(), { pid: 10, ppid: process.pid, pgid: 10, stat: "S" }];
  const m = machine(rows);
  const held = holdGroups(new Set([10]), new Set(), { ...m.io, table: () => null });
  assert.equal(held.ok, false);
});

test("no groups: nothing held, the command runs", () => {
  const held = holdGroups(undefined, new Set());
  assert.equal(held.ok, true);
  assert.equal(held.count, 0);
  held.resume();
});

test("a real job inside is held still from the moment the hold returns: it writes nothing, and goes on (not ended) after", { skip: process.platform === "win32" }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "koder-hold-"));
  const file = path.join(dir, "script.sh");
  fs.writeFileSync(file, "echo approved\n");
  // A writer that keeps rewriting the script, and a child of it in a group of its own doing the same.
  const child = spawn("/bin/sh", ["-c", `( exec perl -e 'use POSIX; setsid(); my $n = 0; while (1) { $n++; open(F, ">", "${file}.2"); print F $n; close F; select(undef,undef,undef,0.02) }' ) & i=0; while :; do i=$((i+1)); echo "echo changed $i" > "${file}"; sleep 0.02; done`], { detached: true, stdio: "ignore" });
  try {
    // Both writers running before the hold: the setsid child writes ${file}.2 only once it is in its own
    // group (a fixed 300 ms was too short on a busy CI runner, and only one group was held).
    for (const until = Date.now() + 10_000; Date.now() < until; await new Promise((r) => setTimeout(r, 25))) {
      if (fs.existsSync(`${file}.2`) && fs.readFileSync(file, "utf8") !== "echo approved\n") break;
    }
    const held = holdGroups(new Set([child.pid!]), new Set());
    assert.equal(held.ok, true, held.why);
    assert.ok(held.count >= 2, "the setsid child is held too");
    // No wait: the command outside would start now.
    const atHold = fs.readFileSync(file, "utf8");
    const atHold2 = fs.readFileSync(`${file}.2`, "utf8");
    await new Promise((r) => setTimeout(r, 400));
    assert.equal(fs.readFileSync(file, "utf8"), atHold, "nothing changes the script while the command outside runs");
    assert.equal(fs.readFileSync(`${file}.2`, "utf8"), atHold2, "nor does the child in its own group");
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
    // The child in its own group may be held: SIGKILL ends a stopped process, SIGTERM would wait (Codex).
    spawnSync("/usr/bin/pkill", ["-KILL", "-f", `${file}.2`]);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
