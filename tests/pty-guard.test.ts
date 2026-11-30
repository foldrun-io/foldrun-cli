// A pty test that decides for itself whether a terminal is there hangs the push
// hook for an hour wherever there is none (a git hook, an agent's shell).
// tests/pty-support.ts is the one place that decides; this fails any test file
// that opens a pty without it.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { hasTerminal } from "./pty-support.ts";

const DIR = import.meta.dirname;
const OPENS_PTY = /\bimport pty\b|\bpty\.(spawn|fork|openpty)\b|\bopenpty\(/;
const OWN_PROBE = /\[\s*"-c"\s*,\s*"import pty"\s*\]/;
const SKIP = new Set(["pty-support.ts", "pty-guard.test.ts"]);

const files = fs.readdirSync(DIR).filter((f) => f.endsWith(".ts") && !SKIP.has(f));
const ptyFiles = files.filter((f) => OPENS_PTY.test(fs.readFileSync(path.join(DIR, f), "utf8")));

test("the guard sees the pty tests (it is not checking nothing)", () => {
  assert.ok(ptyFiles.length >= 10, `only ${ptyFiles.length} test files open a pty: ${ptyFiles.join(", ")}`);
});

for (const f of ptyFiles) {
  test(`${f} gates its pty tests on hasPty from ./pty-support.ts`, () => {
    const src = fs.readFileSync(path.join(DIR, f), "utf8");
    assert.match(src, /import \{[^}]*\bhasPty\b[^}]*\} from "\.\/pty-support\.ts"/, `${f} opens a pty: import { hasPty } from "./pty-support.ts" and skip on it`);
    assert.ok(!OWN_PROBE.test(src), `${f} probes for pty itself; use hasPty from ./pty-support.ts`);
    assert.ok(!/\bfunction hasTerminal\b|\bconst hasTerminal\b/.test(src), `${f} defines its own hasTerminal; use ./pty-support.ts`);
    const uses = src.match(/\bhasPty\b/g)?.length ?? 0;
    assert.ok(uses >= 2, `${f} imports hasPty but never gates on it`);
  });
}

/** The helpers in a file that start python3's pty, and whether each asks hasPty itself (and so is safe to call anywhere). */
function spawners(src: string): Map<string, boolean> {
  const found = new Map<string, boolean>();
  for (const m of src.matchAll(/spawn\("python3"/g)) {
    const before = src.slice(0, m.index);
    const decls = [...before.matchAll(/^(?:async )?function (\w+)|^const (\w+) = (?:async )?\(/gm)];
    const d = decls.at(-1);
    if (!d || /^test\(/m.test(src.slice(d.index, m.index))) continue; // inline in a test: that test's own skip covers it
    const end = src.indexOf("\n}", d.index);
    found.set((d[1] ?? d[2]) as string, src.slice(d.index, end).includes("hasPty"));
  }
  return found;
}

for (const f of ptyFiles) {
  test(`${f}: every async test that drives a pty skips without one`, () => {
    const src = fs.readFileSync(path.join(DIR, f), "utf8");
    const open = [...spawners(src)].filter(([, safe]) => !safe).map(([name]) => name);
    const bad: string[] = [];
    for (const block of src.split(/^(?=\s*test\()/m)) {
      if (!/^\s*test\(/.test(block)) continue;
      const arrow = block.indexOf("=>");
      const head = arrow < 0 ? block.slice(0, 400) : block.slice(0, arrow);
      if (!/\basync\b/.test(head) || /\bskip\b/.test(head) || /\bhasPty\b/.test(block)) continue;
      if (open.some((name) => new RegExp(`\\b${name}\\(`).test(block))) bad.push(block.slice(0, 90).replace(/\s+/g, " "));
    }
    assert.deepEqual(bad, [], `${f}: these tests start a pty and have no skip (add { skip: hasPty ? false : ptySkipReason }):`);
  });
}

test("a terminal is where CI is, or stdin and stdout are both a TTY", () => {
  assert.equal(hasTerminal({ CI: "true" }, false, false), true);
  assert.equal(hasTerminal({}, true, true), true);
});

test("one TTY alone is not a terminal: with no /dev/tty to open it is false", (t) => {
  try {
    fs.closeSync(fs.openSync("/dev/tty", "r"));
    t.skip("this run has a controlling terminal");
    return;
  } catch {
    // none here: the answer must be false
  }
  assert.equal(hasTerminal({}, true, false), false);
  assert.equal(hasTerminal({}, false, true), false);
  assert.equal(hasTerminal({}, false, false), false);
});
