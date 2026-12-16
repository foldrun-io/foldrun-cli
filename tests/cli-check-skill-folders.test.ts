// `foldrun check` and coding tools' skill folders: a skill only in
// .agents/skills or .claude/skills is read by koder, Claude Code and Codex,
// never by a foldrun run, so check says to move it; a link back to skills/
// (one copy for every tool) says nothing.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = path.join(import.meta.dirname, "..");
const CLI = path.join(ROOT, "bin/foldrun.mjs");
const foldrun = (...args: string[]) =>
  spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, ...args], {
    encoding: "utf8",
    cwd: ROOT,
    env: { ...process.env, FOLDRUN_DATA: undefined, FOLDRUN_URL: undefined, FOLDRUN_TOKEN: undefined, NO_COLOR: "1" },
  });
const SKILL = (n: string) => `---\nname: ${n}\ndescription: Does ${n}.\n---\nSteps.\n`;

test("check warns for a skill only in a coding tool's folder, not for a link back to skills/", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-skf-"));
  const ws = path.join(root, "desk");
  const w = (rel: string, body: string) => {
    fs.mkdirSync(path.dirname(path.join(ws, rel)), { recursive: true });
    fs.writeFileSync(path.join(ws, rel), body);
  };
  w("agents/lead/agent.md", "---\nname: lead\ndescription: leads\nskills: [hidden, shared]\n---\n\nWork.\n");
  w(".agents/skills/hidden/SKILL.md", SKILL("hidden"));
  w(".claude/skills/flat.md", SKILL("flat"));
  w("skills/shared/SKILL.md", SKILL("shared"));
  fs.mkdirSync(path.join(ws, ".claude/skills"), { recursive: true });
  fs.symlinkSync("../../skills/shared", path.join(ws, ".claude/skills/shared"));
  try {
    const r = foldrun("check", ws, "--local");
    const out = r.stdout + r.stderr;
    assert.match(out, /\.agents\/skills\/hidden.*foldrun runs do not load or deploy it — move it to skills\/hidden\//);
    assert.match(out, /\.claude\/skills\/flat\.md.*move it to skills\/flat\.md/);
    assert.doesNotMatch(out, /\.claude\/skills\/shared/, "a link to skills/ is the shared copy");
    assert.match(out, /hidden/, "a skills: name found only in .agents/skills is not in scope");
    assert.doesNotMatch(out, /skills: \[shared\]|"shared".*no such skill/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
