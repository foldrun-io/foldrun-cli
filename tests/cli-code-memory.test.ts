import { test } from "node:test";
import assert from "node:assert/strict";
import { usedFromVmStat, usedFromMeminfo, cloudAtMemory, overflowToCloud, memoryUsed } from "../src/code-memory.mjs";

const VM = `Mach Virtual Memory Statistics: (page size of 16384 bytes)
Pages free:                                    14655.
Pages wired down:                             382050.
Pages purgeable:                               21130.
Anonymous pages:                              472738.
Pages occupied by compressor:                 456259.
`;

test("memory used is Activity Monitor's: app + wired + compressed, never total minus free", () => {
  const p = usedFromVmStat(VM, 25769803776)!;
  assert.ok(Math.abs(p - 82.0) < 0.5, String(p));
  assert.equal(usedFromVmStat("nonsense", 1), null);
  assert.equal(usedFromMeminfo("MemTotal:       1000 kB\nMemAvailable:    250 kB\n"), 75);
  assert.equal(usedFromMeminfo("MemTotal: x"), null);
  const now = memoryUsed();
  assert.ok(now === null || (now >= 0 && now <= 100));
});

test("hybrid mode: at 80% a sub-agent that would run here goes to the cloud, and says why (owner, 4 Dec 2026)", () => {
  assert.equal(cloudAtMemory({}), 80);
  assert.equal(cloudAtMemory({ KODER_CLOUD_AT_MEMORY: "90" }), 90);
  assert.equal(cloudAtMemory({ KODER_CLOUD_AT_MEMORY: "0" }), 0);
  assert.equal(cloudAtMemory({ KODER_CLOUD_AT_MEMORY: "abc" }), 80);
  const call = { prompt: "read the tests", agent: "explore", description: "tests" };
  const o = overflowToCloud(call, true, 84, 80)!;
  assert.deepEqual(o.input, { prompt: "read the tests", description: "tests", where: "cloud", overflow: true });
  assert.match(o.note, /memory 84% used \(over 80%\)/);
  assert.equal(overflowToCloud(call, true, 79, 80), null, "under the line: here");
  assert.equal(overflowToCloud(call, false, 95, 80), null, "no cloud in this session (this computer only): here");
  assert.equal(overflowToCloud(call, true, 95, 0), null, "0 turns it off");
  assert.equal(overflowToCloud(call, true, null, 80), null, "memory unread: here");
  assert.equal(overflowToCloud({ ...call, where: "cloud" }, true, 95, 80), null, "already the cloud");
});
