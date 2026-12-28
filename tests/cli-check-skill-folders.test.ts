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
    env: { ...process.env, FOLDRUN_DATA: undefined, FOLDRUN_URL: undefined, FOLDRUN_TOKEN: undefined, FOLDRUN_HOME: path.join(os.tmpdir(), "foldrun-no-home"), NO_COLOR: "1" },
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
    assert.match(out, /\.agents\/skills\/hidden\/SKILL\.md.*foldrun runs do not load or deploy it — move it to skills\/hidden\//);
    assert.match(out, /\.claude\/skills\/flat\.md.*move it to skills\/flat\/SKILL\.md/);
    assert.doesNotMatch(out, /\.claude\/skills\/shared/, "a link to skills/ is the shared copy");
    assert.match(out, /skills: \[hidden\] — no skill of that name/, "a skills: name found only in .agents/skills is not in scope");
    assert.equal(r.status, 1, "that missing skill is an error");
    assert.doesNotMatch(out, /skills: \[shared\]|"shared".*no such skill/);
    const rules = JSON.parse(foldrun("check", ws, "--local", "--json").stdout || "{}");
    const mine = (rules.problems ?? rules.findings ?? []).filter((p: { where?: string; file?: string }) => /^\.(agents|claude)\/skills\/(hidden|flat)/.test(p.where ?? p.file ?? ""));
    assert.ok(mine.length === 2 && mine.every((p: { rule: string }) => p.rule === "skill/config"), JSON.stringify(mine));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a whole skills folder linked to skills/, or an ignore line, says nothing (Codex review)", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-skf-"));
  const ws = path.join(root, "desk");
  const w = (rel: string, body: string) => {
    fs.mkdirSync(path.dirname(path.join(ws, rel)), { recursive: true });
    fs.writeFileSync(path.join(ws, rel), body);
  };
  w("agents/lead/agent.md", "---\nname: lead\ndescription: leads\n---\n\nWork.\n");
  w("skills/shared/SKILL.md", SKILL("shared"));
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
  fs.symlinkSync("../skills", path.join(ws, ".claude/skills"));
  w(".agents/skills/local-only/SKILL.md", "<!-- foldrun-ignore-file skill/config: Codex only -->\n" + SKILL("local-only"));
  try {
    const out = foldrun("check", ws, "--local").stdout;
    assert.doesNotMatch(out, /\.claude\/skills\/shared|local-only/, out);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a .claude/skills that is a file does not stop check (Codex review)", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-skf-"));
  const ws = path.join(root, "desk");
  fs.mkdirSync(path.join(ws, "agents/lead"), { recursive: true });
  fs.writeFileSync(path.join(ws, "agents/lead/agent.md"), "---\nname: lead\ndescription: leads\n---\n\nWork.\n");
  fs.mkdirSync(path.join(ws, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(ws, ".claude/skills"), "not a folder");
  try {
    const r = foldrun("check", ws, "--local");
    assert.doesNotMatch(r.stdout + r.stderr, /ENOTDIR|TypeError|at .*commands\.mjs/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
