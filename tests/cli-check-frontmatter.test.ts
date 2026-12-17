// An agent.md whose frontmatter lost its opening `---` is read as prose: no
// tools, the default model, and a model told to call a tool it was never
// given writes the call out as text. seo-digest's editor did that every
// Sunday from 20 Sep to 5 Oct 2026, and check said nothing.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = path.join(import.meta.dirname, "..");
const CLI = path.join(ROOT, "bin/foldrun.mjs");
const inDir = (cwd: string, ...args: string[]) =>
  spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, ...args], {
    encoding: "utf8",
    cwd,
    env: { ...process.env, FOLDRUN_DATA: undefined, FOLDRUN_URL: undefined, FOLDRUN_TOKEN: undefined, NO_COLOR: "1" },
  });

const foldrun = (...args: string[]) => inDir(ROOT, ...args);

function workspace(agentMd: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-fm-"));
  const ws = path.join(root, "desk");
  fs.mkdirSync(path.join(ws, "agents/editor"), { recursive: true });
  fs.writeFileSync(path.join(ws, "agents/editor/agent.md"), agentMd);
  return ws;
}

test("check refuses frontmatter with no opening ---", () => {
  const ws = workspace("name: editor\ndescription: writes the digest\ntools: [write]\n---\n\nWrite the digest.\n");
  try {
    const r = foldrun("check", ws, "--local");
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /agents\/editor\/agent\.md:1/);
    assert.match(r.stdout, /no opening `---`/);
  } finally {
    fs.rmSync(path.dirname(ws), { recursive: true, force: true });
  }
});

test("opened frontmatter passes", () => {
  const ws = workspace("---\nname: editor\ndescription: writes the digest\ntools: [write]\n---\n\nWrite the digest.\n");
  try {
    const r = foldrun("check", ws, "--local");
    assert.doesNotMatch(r.stdout, /no opening/);
  } finally {
    fs.rmSync(path.dirname(ws), { recursive: true, force: true });
  }
});

test("shared headers reach check and flow show", () => {
  const ws = workspace("---\ndescription: Writes digests.\n---\nWrite a digest.\n");
  try {
    fs.mkdirSync(path.join(ws, "tools", "lookup"), { recursive: true });
    fs.mkdirSync(path.join(ws, "flows"));
    fs.writeFileSync(path.join(ws, "AGENTS.md"), "---\nname: wrong-project\nowner: Project owner\n---\n");
    fs.writeFileSync(path.join(ws, "tools", "lookup", "tool.md"), "---\nname: lookup\nbase: https://example.com\n---\n");
    fs.writeFileSync(path.join(ws, "flows", "digest.md"), "---\nmetadata: {reviewed: true, labels: [weekly]}\n---\n\n1. [[editor]] — Write.\n");
    const checked = foldrun("check", ws, "--local", "--json", "--rule", "config");
    assert.equal(checked.status, 1, checked.stdout + checked.stderr);
    const { findings } = JSON.parse(checked.stdout);
    assert.ok(findings.some((f) => f.file === "AGENTS.md" && f.level === "warn" && /does not match "desk"/.test(f.message)));
    assert.ok(findings.some((f) => f.file === "tools/lookup/tool.md" && f.level === "error" && f.rule === "config/missing-field"));
    const show = inDir(ws, "flow", "show", "digest");
    assert.match(show.stdout, /metadata +\{"reviewed":true,"labels":\["weekly"\]\}/, show.stdout + show.stderr);
  } finally {
    fs.rmSync(path.dirname(ws), { recursive: true, force: true });
  }
});

test("check validates linked local skill manifests without adding them to the deploy tree", async () => {
  const ws = workspace("---\ndescription: Writes digests.\n---\nWrite a digest.\n");
  const root = path.dirname(ws);
  try {
    const target = path.join(root, "linked");
    fs.mkdirSync(target);
    fs.writeFileSync(path.join(target, "SKILL.md"), "---\nmetadata: {reviewed: true}\n---\nInstructions.\n");
    fs.mkdirSync(path.join(ws, "skills"));
    fs.symlinkSync(target, path.join(ws, "skills/linked-folder"), "dir");
    fs.mkdirSync(path.join(ws, "agents/editor/skills/linked-file"), { recursive: true });
    fs.symlinkSync(path.join(target, "SKILL.md"), path.join(ws, "agents/editor/skills/linked-file/SKILL.md"));
    fs.symlinkSync(path.join(target, "SKILL.md"), path.join(ws, "skills/linked-flat.md"));
    const r = foldrun("check", ws, "--local", "--json", "--rule", "config/missing-field");
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const { findings } = JSON.parse(r.stdout);
    assert.deepEqual(findings.filter((f) => f.level === "error").map((f) => f.file).sort(), [
      "agents/editor/skills/linked-file/SKILL.md", "skills/linked-folder/SKILL.md",
    ]);
    assert.deepEqual(findings.filter((f) => f.level === "warn").map((f) => f.file), ["skills/linked-flat.md"]);
    const { readTree } = await import("@foldrun/core");
    assert.ok(readTree(ws).every((file) => !file.path.includes("linked")));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("default check fails when skill YAML is unreadable or the skill is named build", () => {
  for (const [name, header] of [["broken", "name: [broken"], ["build", "name: build"]]) {
    const ws = workspace("---\ndescription: Writes digests.\n---\nWrite a digest.\n");
    try {
      const directory = path.join(ws, "skills", name);
      fs.mkdirSync(directory, { recursive: true });
      fs.writeFileSync(path.join(directory, "SKILL.md"), `---\n${header}\n---\nInstructions.\n`);
      const r = foldrun("check", ws, "--local", "--json");
      assert.equal(r.status, 1, r.stdout + r.stderr);
      const { findings } = JSON.parse(r.stdout);
      assert.deepEqual(findings.filter((f) => f.level === "error").map((f) => [f.file, f.rule]), [
        [`skills/${name}/SKILL.md`, "config/missing-field"],
      ]);
    } finally {
      fs.rmSync(path.dirname(ws), { recursive: true, force: true });
    }
  }
});

test("check warns about skill names and description length in build folders", (t) => {
  const ws = workspace("---\ndescription: Writes digests.\n---\nWrite a digest.\n");
  t.after(() => fs.rmSync(path.dirname(ws), { recursive: true, force: true }));
  for (const name of ["build", "dist"]) {
    const directory = path.join(ws, "skills", name);
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, "SKILL.md"), `---\nname: wrong\ndescription: ${"a".repeat(1025)}\n---\nInstructions.\n`);
  }
  const r = foldrun("check", ws, "--local", "--json");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const { findings } = JSON.parse(r.stdout);
  for (const name of ["build", "dist"]) {
    const warnings = findings.filter((f) => f.file === `skills/${name}/SKILL.md` && f.level === "warn");
    assert.ok(warnings.some((f) => f.message.includes(`does not match "${name}"`)));
    assert.ok(warnings.some((f) => f.message.includes("limit of 1024 characters")));
  }
});

test("extract keeps a flat script intact until its description is deployable", (t) => {
  const ws = workspace("---\ndescription: Writes digests.\n---\nWrite a digest.\n");
  t.after(() => fs.rmSync(path.dirname(ws), { recursive: true, force: true }));
  const tools = path.join(ws, "tools");
  fs.mkdirSync(tools);
  const flat = path.join(tools, "lookup.md");
  const folder = path.join(tools, "lookup");
  const script = "---\nname: lookup\ntransport: script\n---\n\n```js\nconsole.log(42);\n```\n";
  for (const description of ["", 'description: "   "\n']) {
    const original = script.replace("transport:", `${description}transport:`);
    fs.writeFileSync(flat, original);
    for (const flags of [[], ["--dry-run"]]) {
      const r = inDir(ws, "extract", ...flags);
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stdout, /needs a `description:`.*add it to tools\/lookup\.md/);
      assert.equal(fs.readFileSync(flat, "utf8"), original);
      assert.equal(fs.existsSync(folder), false);
    }
  }
  fs.writeFileSync(flat, script.replace("transport:", "description: Look up a record.\ntransport:"));
  const r = inDir(ws, "extract");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(fs.existsSync(flat), false);
  assert.match(fs.readFileSync(path.join(folder, "tool.md"), "utf8"), /description: Look up a record\./);
});

test("an unreadable team AGENTS.md preserves JSON and SARIF findings", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-fm-team-"));
  const previousAgent = process.env.AI_AGENT;
  process.env.AI_AGENT = "foldrun-test";
  try {
    fs.mkdirSync(path.join(root, "workspaces/desk/agents/editor"), { recursive: true });
    fs.writeFileSync(path.join(root, "workspaces/desk/agents/editor/agent.md"), "---\ndescription: Writes digests.\n---\nWrite a digest.\n");
    fs.mkdirSync(path.join(root, "AGENTS.md")); // A read fails even when the test runs as root.
    fs.mkdirSync(path.join(root, "library/skills/report"), { recursive: true });
    fs.writeFileSync(path.join(root, "library/skills/report/SKILL.md"), "# A report without a description\n");
    fs.symlinkSync("report", path.join(root, "library/skills/linked-report"), "dir");

    const json = inDir(root, "check", "--local", "--json");
    assert.equal(json.status, 1, json.stdout + json.stderr);
    assert.ok(json.stdout, json.stderr);
    const { findings } = JSON.parse(json.stdout);
    assert.ok(findings.some((f) => f.file === "AGENTS.md" && f.level === "error" && /could not read AGENTS.md/.test(f.message)));
    assert.deepEqual(findings.filter((f) => f.rule === "config/missing-field").map((f) => f.file).sort(), [
      "library/skills/linked-report/SKILL.md", "library/skills/report/SKILL.md",
    ]);

    const sarif = inDir(root, "check", "--local", "--format", "sarif");
    assert.equal(sarif.status, 1, sarif.stdout + sarif.stderr);
    const files = JSON.parse(sarif.stdout).runs[0].results.map((f) => f.locations[0].physicalLocation.artifactLocation.uri);
    assert.ok(files.includes("AGENTS.md"));
    assert.ok(files.includes("library/skills/report/SKILL.md"));
    assert.ok(files.includes("library/skills/linked-report/SKILL.md"));
  } finally {
    if (previousAgent === undefined) delete process.env.AI_AGENT;
    else process.env.AI_AGENT = previousAgent;
    fs.rmSync(root, { recursive: true, force: true });
  }
});
