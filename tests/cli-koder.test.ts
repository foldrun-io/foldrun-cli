// `koder`, the short name for `foldrun code` (FOL-266): the bin hands over to
// foldrun's own entry point with "code" in front, says it is foldrun's when
// asked its version, and the checks name another `koder` that comes first
// on PATH.
//
//   node --test tests/cli-koder.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { koderOnPath, koderLine, OWN_KODER } from "../src/koder-path.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const run = (bin: string, args: string[], site = "") =>
  spawnSync((process.env.KODER_RUNTIME || process.execPath), [path.join(ROOT, "bin", bin), ...args], {
    encoding: "utf8",
    // A home of its own: the person's saved site (~/.foldrun/site.json) must not pick the brand here.
    env: { ...process.env, FOLDRUN_HOME: fs.mkdtempSync(path.join(os.tmpdir(), "koder-home-")), KODER_SITE: site, FOLDRUN_NO_AUTO_UPDATE: "1", NO_COLOR: "1" },
  });

test("the foldrun package installs foldrun alone; bin/koder.mjs still ships, for a computer whose koder starts this package (28 Dec 2026)", () => {
  assert.deepEqual(pkg.bin, { foldrun: "bin/foldrun.mjs" });
  assert.ok(!pkg.files.includes("!bin/koder.mjs") && pkg.files.includes("!bin/cloudagent.mjs"));
  assert.ok(fs.statSync(path.join(ROOT, "bin/koder.mjs")).mode & 0o111, "koder.mjs is executable");
});

test("koder --version names foldrun and the version", () => {
  const r = run("koder.mjs", ["--version"]);
  assert.equal(r.status, 0);
  assert.equal(r.stdout.trim(), `foldrun ${pkg.version}`);
});

test("koder --version names the staged version that runs, not the installed files (26 Nov 2026)", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "koder-staged-"));
  try {
    // A global install, npm-shaped, copied (not linked: the copy's real folder is its identity).
    const pkgRoot = path.join(d, "lib", "node_modules", "foldrun");
    fs.mkdirSync(pkgRoot, { recursive: true });
    for (const dir of ["bin", "src"]) fs.cpSync(path.join(ROOT, dir), path.join(pkgRoot, dir), { recursive: true });
    fs.writeFileSync(path.join(pkgRoot, "package.json"), JSON.stringify({ ...pkg, version: "1.0.0" }));
    fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(pkgRoot, "node_modules"), "junction");
    // The copy `foldrun update` staged beside it, and the record that makes it active.
    const home = path.join(d, "home");
    const real = fs.realpathSync(pkgRoot);
    const id = crypto.createHash("sha256").update(real).digest("hex").slice(0, 16);
    const versions = path.join(home, "updates", id, "versions");
    const staged = path.join(versions, "2.0.0", "node_modules", "foldrun");
    fs.mkdirSync(path.join(staged, "bin"), { recursive: true });
    fs.writeFileSync(path.join(staged, "bin", "foldrun.mjs"), "");
    fs.writeFileSync(path.join(staged, "package.json"), JSON.stringify({ name: "foldrun", version: "2.0.0" }));
    fs.writeFileSync(path.join(versions, "active.json"), JSON.stringify({ for: real, version: "2.0.0" }));
    const env: NodeJS.ProcessEnv = { ...process.env, FOLDRUN_HOME: home, NO_COLOR: "1" };
    delete env.FOLDRUN_NO_AUTO_UPDATE;
    const r = spawnSync((process.env.KODER_RUNTIME || process.execPath), [path.join(pkgRoot, "bin", "koder.mjs"), "--version"], { encoding: "utf8", env });
    assert.equal(r.status, 0, r.stderr);
    // A staged release that does not say it runs on Bun is not handed over to there (self-update.mjs startsHere):
    // on Bun the installed copy runs, and says its own number; elsewhere the staged one's.
    const onBun = spawnSync((process.env.KODER_RUNTIME || process.execPath), ["-e", "console.log(Boolean(process.versions.bun))"], { encoding: "utf8" }).stdout.trim() === "true";
    assert.equal(r.stdout.trim(), onBun ? "foldrun 1.0.0" : "foldrun 2.0.0");
    // Once it says so, it is what runs on every runtime.
    fs.writeFileSync(path.join(staged, "package.json"), JSON.stringify({ name: "foldrun", version: "2.0.0", foldrun: { runsOnBun: true } }));
    const marked = spawnSync((process.env.KODER_RUNTIME || process.execPath), [path.join(pkgRoot, "bin", "koder.mjs"), "--version"], { encoding: "utf8", env });
    assert.equal(marked.stdout.trim(), "foldrun 2.0.0");
    // Turned off, the installed files are what runs, and what it says.
    const off = spawnSync((process.env.KODER_RUNTIME || process.execPath), [path.join(pkgRoot, "bin", "koder.mjs"), "--version"], { encoding: "utf8", env: { ...env, FOLDRUN_NO_AUTO_UPDATE: "1" } });
    assert.equal(off.stdout.trim(), "foldrun 1.0.0");
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("koder code --help is foldrun code --help, in CloudAgent's words", () => {
  const b = run("foldrun.mjs", ["code", "--help"]);
  assert.equal(run("koder.mjs", ["code", "--help"]).stdout, b.stdout, "on foldrun's computer it is foldrun's");
  const a = run("koder.mjs", ["code", "--help"], "cloudagent.ir");
  assert.equal(a.status, b.status);
  assert.equal(a.stdout, b.stdout.replace(/foldrun code ?/g, (m) => (m.endsWith(" ") ? "koder " : "koder")).replaceAll("`foldrun --help`", "`koder --help`")
    // The product and its settings by CloudAgent's names, as every word it shows.
    .replace("allows foldrun for", "allows CloudAgent for").replaceAll("FOLDRUN_CODE_RESOURCES", "CLOUDAGENT_CODE_RESOURCES"));
  assert.match(a.stdout, /koder \[dir\]/);
});

test("koder on a missing folder fails as foldrun code does", () => {
  const a = run("koder.mjs", ["/no/such/folder/for/koder"]);
  const b = run("foldrun.mjs", ["code", "/no/such/folder/for/koder"]);
  assert.notEqual(a.status, 0);
  assert.equal(a.status, b.status);
  assert.equal(a.stderr.replace(/\s+/g, " "), b.stderr.replace(/\s+/g, " "));
});

test("the check: none, ours, or another program first on PATH", (t) => {
  if (process.platform === "win32") return t.skip("POSIX links");
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "koder-path-"));
  const ours = path.join(d, "ours");
  const other = path.join(d, "other");
  fs.mkdirSync(ours);
  fs.mkdirSync(other);
  fs.symlinkSync(OWN_KODER, path.join(ours, "koder"));
  fs.writeFileSync(path.join(other, "koder"), "#!/bin/sh\necho python koder\n", { mode: 0o755 });

  assert.deepEqual(koderOnPath({ PATH: path.join(d, "empty") }), { found: null });
  assert.equal(koderLine({ PATH: path.join(d, "empty") }).ok, true);

  const mine = koderOnPath({ PATH: [ours, other].join(path.delimiter) });
  assert.equal(mine.found, path.join(ours, "koder"));
  assert.equal((mine as { ours: boolean }).ours, true);
  assert.equal(koderLine({ PATH: [ours, other].join(path.delimiter) }).ok, true);

  const theirs = koderLine({ PATH: [other, ours].join(path.delimiter) });
  assert.equal(theirs.ok, false);
  assert.match(theirs.text, /another program called koder/);
  assert.ok(theirs.text.includes(path.join(other, "koder")));

  // foldrun's koder from another install (a global one beside a checkout) is still foldrun's.
  const pkg = path.join(d, "lib", "node_modules", "foldrun");
  fs.mkdirSync(path.join(pkg, "bin"), { recursive: true });
  fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "foldrun" }));
  fs.writeFileSync(path.join(pkg, "bin", "koder.mjs"), "#!/usr/bin/env node\n", { mode: 0o755 });
  const glob = path.join(d, "global");
  fs.mkdirSync(glob);
  fs.symlinkSync(path.join(pkg, "bin", "koder.mjs"), path.join(glob, "koder"));
  assert.equal(koderLine({ PATH: glob }).ok, true);
  // A launcher that starts it under another runtime (a Bun install, 4 Dec 2026) is foldrun's too.
  const launch = path.join(d, "launch");
  fs.mkdirSync(launch);
  fs.writeFileSync(path.join(launch, "koder"), `#!/bin/sh\nexec /opt/homebrew/bin/bun "${path.join(pkg, "bin", "koder.mjs")}" "$@"\n`, { mode: 0o755 });
  assert.equal(koderLine({ PATH: launch }).ok, true);
  // A target with a space in its path, quoted (Codex).
  const spaced = path.join(d, "Dev Tools", "lib", "node_modules", "foldrun");
  fs.mkdirSync(path.join(spaced, "bin"), { recursive: true });
  fs.writeFileSync(path.join(spaced, "package.json"), JSON.stringify({ name: "foldrun" }));
  fs.writeFileSync(path.join(spaced, "bin", "koder.mjs"), "#!/usr/bin/env node\n", { mode: 0o755 });
  const launch2 = path.join(d, "launch2");
  fs.mkdirSync(launch2);
  fs.writeFileSync(path.join(launch2, "koder"), `#!/bin/sh\nexec /opt/homebrew/bin/bun "${path.join(spaced, "bin", "koder.mjs")}" "$@"\n`, { mode: 0o755 });
  assert.equal(koderLine({ PATH: launch2 }).ok, true);
  // The same layout under another package's name is not.
  fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "koder" }));
  assert.equal(koderLine({ PATH: glob }).ok, false);
  assert.equal(koderLine({ PATH: launch }).ok, false, "a launcher of another package's koder.mjs is not");
  fs.rmSync(d, { recursive: true, force: true });
});

test("a launcher script that runs foldrun's bin/koder.mjs (install-local.sh's Bun one) is ours; a big file or another script is not", { skip: process.platform === "win32" }, () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "koder-shim-"));
  const shim = path.join(d, "koder");
  // The target must really be foldrun's bin/koder.mjs (a package named foldrun): this checkout's, wherever the test
  // runs (the Linux build machine has no /opt/homebrew).
  const real = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "bin", "koder.mjs");
  fs.writeFileSync(shim, `#!/bin/sh\nexec /usr/local/bin/bun "${real}" "$@"\n`, { mode: 0o755 });
  assert.equal(koderLine({ PATH: d }).ok, true);
  fs.writeFileSync(shim, "#!/bin/sh\nexec python3 -m koder \"$@\"\n", { mode: 0o755 });
  assert.equal(koderLine({ PATH: d }).ok, false);
  // A large program that merely contains the path is not read as a launcher.
  fs.writeFileSync(shim, "#!/bin/sh\n# /x/foldrun/bin/koder.mjs\n" + "#".repeat(8192) + "\n", { mode: 0o755 });
  assert.equal(koderLine({ PATH: d }).ok, false);
  fs.rmSync(d, { recursive: true, force: true });
});

test("a koder on PATH that cannot be run is skipped, as the shell skips it (Codex)", { skip: process.platform === "win32" }, () => {
  const a = fs.mkdtempSync(path.join(os.tmpdir(), "koder-a-"));
  const b = fs.mkdtempSync(path.join(os.tmpdir(), "koder-b-"));
  try {
    fs.writeFileSync(path.join(a, "koder"), "not a program\n", { mode: 0o644 });
    fs.writeFileSync(path.join(b, "koder"), "#!/bin/sh\n", { mode: 0o755 });
    const got = koderOnPath({ PATH: [a, b].join(path.delimiter) }, process.platform, path.join(b, "koder"));
    assert.deepEqual(got, { found: path.join(b, "koder"), ours: true });
  } finally {
    fs.rmSync(a, { recursive: true, force: true });
    fs.rmSync(b, { recursive: true, force: true });
  }
});
