// `project/storage/…` is the documented spelling; `../../storage/…` still
// works. `foldrun check` mentions the old one as info — never an error, and
// not a warning either: the path resolves, so nothing is wrong.

import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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

function workspace(csv: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-wspaths-"));
  const ws = path.join(root, "desk");
  for (const name of ["scan", "writer"]) {
    fs.mkdirSync(path.join(ws, "agents", name), { recursive: true });
    fs.writeFileSync(path.join(ws, `agents/${name}/agent.md`), `---\nname: ${name}\ndescription: ${name}s\n---\n\nDo it.\n`);
  }
  fs.mkdirSync(path.join(ws, "flows"), { recursive: true });
  fs.writeFileSync(
    path.join(ws, "flows/weekly.md"),
    `---\ntrigger: manual\n---\n\n1. [[scan]] — write the queue\n   verify: file: ${csv}\n2. [[writer]] — answer one\n   each: rows of ${csv}\n`,
  );
  return ws;
}

const corePin = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).dependencies["@foldrun/core"];

test("check accepts the runtime paths supported by core 77.0.0", { skip: corePin !== "77.0.0" }, () => {
  for (const spelling of ["../../storage", "workspace/storage"]) {
    const dir = workspace(`${spelling}/queue.csv`);
    try {
      if (!spelling.startsWith("../")) {
        const flow = path.join(dir, "flows/weekly.md");
        fs.appendFileSync(flow, `   inputs: ${spelling}/queue.csv\n`);
      }
      const result = foldrun("check", dir, "--local", "--json");
      assert.equal(result.status, 0, result.stdout + result.stderr);
      if (spelling === "../../storage") assert.match(result.stdout, /paths\/(?:workspace|project)-spelling/);
    } finally {
      fs.rmSync(path.dirname(dir), { recursive: true, force: true });
    }
  }
});

test("check suggests project/ for both older spellings and accepts all three", { skip: corePin === "77.0.0" && "requires the core release with project/ runtime paths" }, () => {
  for (const spelling of ["../../storage", "workspace/storage", "project/storage"]) {
    const dir = workspace(`${spelling}/queue.csv`);
    try {
      if (!spelling.startsWith("../")) {
        const flow = path.join(dir, "flows/weekly.md");
        fs.appendFileSync(flow, `   inputs: ${spelling}/queue.csv\n`);
      }
      const result = foldrun("check", dir, "--local", "--json");
      assert.equal(result.status, 0, result.stdout + result.stderr);
      if (spelling === "project/storage") assert.doesNotMatch(result.stdout, /paths\/project-spelling/);
      else assert.match(result.stdout, /paths\/project-spelling/);
    } finally {
      fs.rmSync(path.dirname(dir), { recursive: true, force: true });
    }
  }
});

test("a saved baseline still hides unchanged ../../storage findings", () => {
  const dir = workspace("../../storage/queue.csv");
  try {
    const rule = "paths/workspace-spelling";
    const file = "flows/weekly.md";
    const findings = [
      '"scan" writes ../../storage or ../../state in verify:',
      '"writer" writes ../../storage or ../../state in each: rows of',
    ].map((message) => ({
      rule, file,
      fingerprint: createHash("sha256").update([rule, file, message].join("\0")).digest("hex").slice(0, 16),
    }));
    const baseline = path.join(dir, ".foldrun", "check-baseline.json");
    fs.mkdirSync(path.dirname(baseline));
    fs.writeFileSync(baseline, JSON.stringify({ version: 1, findings }));
    const result = foldrun("check", dir, "--local", "--json");
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const found = JSON.parse(result.stdout);
    assert.equal(found.baselined, 2);
    assert.ok(!found.findings.some((finding: { rule: string }) => /paths\/(?:project|workspace)-spelling/.test(finding.rule)));
  } finally {
    fs.rmSync(path.dirname(dir), { recursive: true, force: true });
  }
});

test("check warns on the option line and suppresses only the annotated option", async (t) => {
  const core = await import("@foldrun/core");
  const { scanRule } = await import("@foldrun/core/scan");
  // The npm pin predates this rule. Cross-repo CI exercises it with the
  // core checkout that provides the inventory and scanner.
  if (!("projectPaths" in core) || !scanRule("paths/missing")) {
    const { dependencies } = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
    assert.equal(dependencies["@foldrun/core"], "80.0.0", "the new core pin must provide the path checker");
    return t.skip("core 80.0.0 predates paths/missing and the project inventory");
  }
  const dir = workspace("project/storage/queu.csv");
  try {
    fs.mkdirSync(path.join(dir, "storage"));
    fs.writeFileSync(path.join(dir, "storage/queue.csv"), "name\nAna\n");
    const result = foldrun("check", dir, "--local", "--rule", "paths/missing", "--json");
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const { findings } = JSON.parse(result.stdout);
    assert.deepEqual(findings.map((finding: { line: number }) => finding.line), [6, 8]);
    assert.ok(findings.every((finding: { rule: string; level: string; message: string }) =>
      finding.rule === "paths/missing" && finding.level === "warn" && finding.message.includes("project/storage/queue.csv")));
    const file = path.join(dir, "flows/weekly.md");
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("   verify:", "   <!-- foldrun-ignore paths/missing: created during the run -->\n   verify:"));
    const ignored = foldrun("check", dir, "--local", "--rule", "paths/missing", "--json");
    assert.equal(ignored.status, 0, ignored.stdout + ignored.stderr);
    assert.deepEqual(JSON.parse(ignored.stdout).findings.map((finding: { line: number }) => finding.line), [9]);
  } finally {
    fs.rmSync(path.dirname(dir), { recursive: true, force: true });
  }
});
