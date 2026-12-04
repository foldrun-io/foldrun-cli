// What `foldrun code` leaves behind is cleared at its start: kept patches after 14 days, orphan worker copies.
//
//   node --test tests/code-sweep.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
// @ts-ignore
import { sweepKeptPatches, sweepAtStart } from "../src/code-sweep.mjs";
// @ts-ignore
import { sweepLeftovers, noteOwner } from "../src/code-worker.mjs";

const tmp = (p: string) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), p)));
const DAY = 86_400_000;
const age = (p: string, days: number) => {
  const t = new Date(Date.now() - days * DAY);
  fs.utimesSync(p, t, t);
};
const patchDir = (root: string, name: string, days: number, file = "run.patch") => {
  const d = path.join(root, name);
  fs.mkdirSync(d);
  fs.writeFileSync(path.join(d, file), "diff");
  age(d, days);
  return d;
};

test("kept patches: old ones go, young ones and other folders stay", () => {
  const root = tmp("sw-patch-");
  const old = patchDir(root, "foldrun-patch-abc123", 15);
  const young = patchDir(root, "foldrun-patch-def456", 13);
  const other = patchDir(root, "foldrun-other-aaaa", 30);
  const odd = patchDir(root, "foldrun-patch-zzz999", 30, "notes.txt");
  const link = path.join(root, "foldrun-patch-link000");
  fs.symlinkSync(young, link);
  const removed = sweepKeptPatches({ tmp: root });
  assert.deepEqual(removed, [old]);
  assert.ok(!fs.existsSync(old));
  for (const k of [young, other, odd, link]) assert.ok(fs.existsSync(k), k);
});

test("a missing temp folder is no error", () => {
  assert.deepEqual(sweepKeptPatches({ tmp: path.join(os.tmpdir(), "sw-none-xyz") }), []);
});

const dead = async () => {
  const c = spawn((process.env.KODER_RUNTIME || process.execPath), ["-e", "0"]);
  await new Promise((r) => c.on("exit", r));
  return c.pid!;
};

test("worker leftovers: a crash mid-copy (note of a dead pid) is swept, a live session's is not", async () => {
  const copies = tmp("sw-copies-");
  const baselines = tmp("sw-bases-");
  const make = (id: string, pid: number) => {
    fs.mkdirSync(path.join(copies, id));
    fs.writeFileSync(path.join(copies, id, "a.txt"), "x");
    fs.mkdirSync(path.join(baselines, id));
    fs.writeFileSync(`${path.join(baselines, id)}.owner`, JSON.stringify({ pid }));
  };
  make("aaaaaaaaaaaaaaaa", await dead());
  make("bbbbbbbbbbbbbbbb", process.pid);
  // Made by this very process: noteOwner writes its pid and start.
  noteOwner(path.join(baselines, "bbbbbbbbbbbbbbbb"));
  sweepLeftovers(copies, baselines);
  assert.ok(!fs.existsSync(path.join(copies, "aaaaaaaaaaaaaaaa")));
  assert.ok(!fs.existsSync(path.join(baselines, "aaaaaaaaaaaaaaaa")));
  assert.ok(!fs.existsSync(path.join(baselines, "aaaaaaaaaaaaaaaa.owner")));
  assert.ok(fs.existsSync(path.join(copies, "bbbbbbbbbbbbbbbb")));
  assert.ok(fs.existsSync(path.join(baselines, "bbbbbbbbbbbbbbbb.owner")));
});

test("worker leftovers: a copy with no baseline (a crash between the two folders) goes after a day, not before", () => {
  const copies = tmp("sw-copies-");
  const baselines = tmp("sw-bases-");
  const fresh = path.join(copies, "cccccccccccccccc");
  const stale = path.join(copies, "dddddddddddddddd");
  for (const d of [fresh, stale]) {
    fs.mkdirSync(d);
    fs.writeFileSync(path.join(d, "a.txt"), "x");
  }
  age(stale, 2);
  sweepLeftovers(copies, baselines);
  assert.ok(fs.existsSync(fresh), "a session may be making it right now");
  assert.ok(!fs.existsSync(stale));
});

test("sweepAtStart sweeps both and never throws", async () => {
  const root = tmp("sw-start-");
  const old = patchDir(root, "foldrun-patch-old111", 20);
  const copies = tmp("sw-copies-");
  const baselines = tmp("sw-bases-");
  await sweepAtStart({ tmp: root, copies, baselines });
  assert.ok(!fs.existsSync(old));
  await sweepAtStart({ tmp: path.join(root, "none"), copies: path.join(root, "none2"), baselines: path.join(root, "none3") });
});
