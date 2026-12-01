// koder's command limits (/permissions commands): a time as a person writes it, kept for them, and handed to
// foldrun's loop as commandLimits (foldrun-core command-limits.ts). Defaults hand nothing over.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("commandTimeMs reads 90s, 30m, 2h and plain seconds, from 10 s to 4 h", async () => {
  const { commandTimeMs, commandTimeSaid } = await import("../src/code-session.mjs");
  assert.equal(commandTimeMs("90s"), 90_000);
  assert.equal(commandTimeMs("30m"), 1_800_000);
  assert.equal(commandTimeMs("2h"), 7_200_000);
  assert.equal(commandTimeMs("1.5h"), 5_400_000);
  assert.equal(commandTimeMs("600"), 600_000);
  for (const bad of ["5s", "5h", "soon", "", "-30m"]) assert.equal(commandTimeMs(bad), null, bad);
  assert.equal(commandTimeSaid(1_800_000), "30 min");
  assert.equal(commandTimeSaid(7_200_000), "2 h");
  assert.equal(commandTimeSaid(90_000), "90 s");
});

test("commandLimitsFor: the session's word, else the kept one; nothing for the defaults", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-cmdlim-"));
  const was = process.env.FOLDRUN_HOME;
  process.env.FOLDRUN_HOME = home;
  try {
    const { commandLimitsFor, readCodePrefs, writeCodePrefs } = await import("../src/code-session.mjs");
    assert.equal(commandLimitsFor({}), undefined);
    assert.ok(writeCodePrefs({ ...readCodePrefs(), commandMaxMs: 1_800_000, background: false }));
    assert.deepEqual(readCodePrefs(), { commandMaxMs: 1_800_000, background: false });
    assert.deepEqual(commandLimitsFor({}), { maxMs: 1_800_000, background: false });
    // This session said otherwise: its word wins, null being "the default".
    assert.deepEqual(commandLimitsFor({ commandMaxMs: null, background: true }), undefined);
    // A hand-edited file with a time out of range, or background true, is not read.
    fs.writeFileSync(path.join(home, "code-prefs.json"), JSON.stringify({ commandMaxMs: 5, background: true }));
    assert.deepEqual(readCodePrefs(), {});
  } finally {
    if (was === undefined) delete process.env.FOLDRUN_HOME;
    else process.env.FOLDRUN_HOME = was;
    fs.rmSync(home, { recursive: true, force: true });
  }
});
