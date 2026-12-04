import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("accentColour: mono by default, a name, #rgb or #rrggbb; anything else is refused (owner, 4 Dec 2026)", async () => {
  const { accentColour } = await import("../src/terminal.mjs");
  for (const w of [undefined, "", "mono", "none", "white", "black", " MONO "]) assert.equal(accentColour(w), "mono", String(w));
  assert.deepEqual(accentColour("cyan"), [34, 211, 238]);
  assert.deepEqual(accentColour("Violet"), [167, 139, 250]);
  assert.deepEqual(accentColour("#ff8800"), [255, 136, 0]);
  assert.deepEqual(accentColour("f80"), [255, 136, 0]);
  for (const w of ["#12345", "rainbow", "constructor", "toString", "38;5;1", "#ggg"]) assert.equal(accentColour(w), null, w);
});

test("the accent is kept in koder's preferences; mono is the absence of one", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-cfg-"));
  const was = process.env.FOLDRUN_HOME;
  process.env.FOLDRUN_HOME = dir;
  try {
    const { readCodePrefs, writeCodePrefs } = await import("../src/code-session.mjs");
    assert.equal(readCodePrefs().accent, undefined);
    assert.ok(writeCodePrefs({ ...readCodePrefs(), accent: "#ff8800" }));
    assert.equal(readCodePrefs().accent, "#ff8800");
    assert.ok(writeCodePrefs({ ...readCodePrefs(), accent: "mono" }));
    assert.equal(readCodePrefs().accent, undefined);
  } finally {
    if (was === undefined) delete process.env.FOLDRUN_HOME;
    else process.env.FOLDRUN_HOME = was;
  }
});

test("the band's mark takes the accent; in black and white, the band's own text colour", async () => {
  const { bandRows, allowAccent, rgbSgr } = await import("../src/terminal.mjs");
  try {
    allowAccent([255, 136, 0]);
    assert.ok(bandRows([{ mark: "❯", text: "hi" }], 80)[0]!.includes(`\x1b[${rgbSgr([255, 136, 0], false)}m❯`));
  } finally {
    allowAccent(null);
  }
  assert.ok(bandRows([{ mark: "❯", text: "hi" }], 80)[0]!.includes("\x1b[38;5;255m❯"));
});
