// Two npm packages from one source (owner, 28 Dec 2026): foldrun installs `foldrun`, cloudagent installs
// `cloudagent` and its second name `koder`. foldrun-infra/docs/cloudagent-koder-plan.md §2.
//
// What these hold: the second package is this source with another name, no person of one brand reads the other's
// words, both live on one computer, and nobody's working command is ever taken away before the new one runs.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { cloudagentManifest, toCloudagent } from "../scripts/brand-package.mjs";

const ROOT = path.join(import.meta.dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const unix = { skip: process.platform === "win32" };
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "two-packages-")));

/** A package folder as npm leaves it: foldrun as published, or cloudagent made from it. */
function packageAt(dir: string, brand: "foldrun" | "cloudagent", version = pkg.version, bin?: Record<string, string>) {
  fs.mkdirSync(dir, { recursive: true });
  for (const d of ["bin", "src"]) fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ ...pkg, version, ...(bin ? { bin } : {}) }));
  fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(dir, "node_modules"));
  if (brand === "cloudagent") toCloudagent(dir, ROOT);
  return dir;
}

/** An npm global prefix with these packages and npm's links to their commands. */
function link(prefix: string, name: string, bins: Record<string, string>) {
  fs.mkdirSync(path.join(prefix, "bin"), { recursive: true });
  for (const [cmd, file] of Object.entries(bins)) fs.symlinkSync(path.join("..", "lib", "node_modules", name, file), path.join(prefix, "bin", cmd));
}
const inPrefix = (prefix: string, name: string) => path.join(prefix, "lib", "node_modules", name);
const CA_BINS = { cloudagent: "bin/cloudagent.mjs", koder: "bin/koder.mjs" };

function run(file: string, args: string[], home: string, env: Record<string, string> = {}) {
  const r = spawnSync(process.execPath, [file, ...args], { encoding: "utf8", input: "", cwd: fs.mkdtempSync(path.join(home, "work-")), env: { PATH: process.env.PATH, HOME: home, TMPDIR: os.tmpdir(), FOLDRUN_HOME: path.join(home, ".foldrun"), FOLDRUN_NO_AUTO_UPDATE: "1", FOLDRUN_NO_AGENT_FILES: "1", NO_COLOR: "1", ...env } });
  return { code: r.status, out: r.stdout + r.stderr };
}

test("the cloudagent package is this one with its own name, commands and words; same version, dependencies and repository", () => {
  const m = cloudagentManifest(pkg);
  assert.equal(m.name, "cloudagent");
  assert.deepEqual(m.bin, CA_BINS);
  for (const k of ["version", "dependencies", "engines", "repository", "license", "type"]) assert.deepEqual(m[k], pkg[k], k);
  assert.doesNotMatch([m.description, m.homepage, ...(m.keywords ?? [])].join(" "), /foldrun|koder/i);
  assert.equal(m.scripts, undefined, "nothing runs at install");
  const readme = fs.readFileSync(path.join(ROOT, "packages/cloudagent/README.md"), "utf8");
  assert.doesNotMatch(readme, /foldrun/i);
  assert.doesNotMatch([pkg.description, ...(pkg.keywords ?? []), fs.readFileSync(path.join(ROOT, "README.md"), "utf8")].join(" "), /koder|cloudagent/i);
});

test("each package shows its own command and brand; koder is the same program as cloudagent", unix, () => {
  const home = tmp();
  try {
    const f = packageAt(path.join(home, "f"), "foldrun"), c = packageAt(path.join(home, "c"), "cloudagent");
    assert.equal(run(path.join(f, "bin/foldrun.mjs"), ["--version"], home).out.trim(), `foldrun ${pkg.version}`);
    for (const b of ["cloudagent.mjs", "koder.mjs"]) assert.equal(run(path.join(c, "bin", b), ["--version"], home).out.trim(), `cloudagent ${pkg.version}`);
    const help = run(path.join(f, "bin/foldrun.mjs"), ["--help"], home).out;
    assert.doesNotMatch(help, /koder|cloudagent/i);
    const ca = run(path.join(c, "bin/cloudagent.mjs"), ["--help"], home).out;
    assert.equal(run(path.join(c, "bin/koder.mjs"), ["--help"], home).out, ca);
    assert.doesNotMatch(ca, /koder/);
    // Protocol names and files on disk only: the reply header, the webhook header, ~/.foldrun and .foldrun/.
    assert.doesNotMatch(ca.replace(/foldrun-call-id|X-Foldrun-Delivery|\.foldrun\b/g, ""), /foldrun/i);
    // Nothing typed after the name: the coding agent. A platform verb: the platform.
    for (const args of [[], ["code"]]) assert.match(run(path.join(c, "bin/cloudagent.mjs"), args, home).out, /`cloudagent` reads a running platform — `cloudagent login`/);
    assert.match(run(path.join(c, "bin/cloudagent.mjs"), ["whoami"], home).out, /not signed in — run `cloudagent login`, or set KODER_TOKEN/);
    assert.match(run(path.join(f, "bin/foldrun.mjs"), ["whoami"], home).out, /not signed in — run `foldrun login`, or set FOLDRUN_TOKEN/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("each package belongs to its own site; KODER_SITE and the saved choice still win", unix, () => {
  const home = tmp();
  try {
    const site = (dir: string, env = {}) => {
      const r = spawnSync(process.execPath, ["--input-type=module", "-e", `const m = await import(${JSON.stringify(path.join(dir, "src/site.mjs"))}); const r = await m.resolveSite(); console.log(r.brand, r.by)`], { encoding: "utf8", env: { PATH: process.env.PATH, FOLDRUN_HOME: home, ...env } });
      return r.stdout.trim() || r.stderr;
    };
    const f = packageAt(path.join(home, "f"), "foldrun"), c = packageAt(path.join(home, "c"), "cloudagent");
    assert.equal(site(f), "foldrun package");
    assert.equal(site(c), "cloudagent package");
    assert.equal(site(f, { KODER_SITE: "cloudagent.ir" }), "cloudagent KODER_SITE");
    // One saved file a brand: cloudagent's own choice does not move foldrun.
    fs.writeFileSync(path.join(home, "site.cloudagent.json"), JSON.stringify({ site: "cloudagent.ir", by: "installer" }));
    assert.equal(site(f), "foldrun package");
    assert.equal(site(c), "cloudagent saved");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("place: put in over a foldrun from before the split, which keeps its koder; again over itself; koder comes back when that package goes", unix, async () => {
  const home = tmp();
  try {
    const { place, healAlias } = await import(packageAt(path.join(home, "from"), "cloudagent") + "/src/place.mjs");
    const prefix = path.join(home, "p");
    packageAt(inPrefix(prefix, "foldrun"), "foldrun", "87.0.1", { foldrun: "bin/foldrun.mjs", koder: "bin/koder.mjs" });
    link(prefix, "foldrun", { foldrun: "bin/foldrun.mjs", koder: "bin/koder.mjs" });
    const stage = () => {
      const staged = fs.mkdtempSync(path.join(prefix, "lib", "node_modules", ".cloudagent-"));
      packageAt(inPrefix(staged, "cloudagent"), "cloudagent");
      link(staged, "cloudagent", CA_BINS);
      return staged;
    };
    const koder = path.join(prefix, "bin", "koder");
    for (let i = 0; i < 2; i++) {
      const r = place({ staged: stage(), prefix, version: pkg.version });
      assert.deepEqual([r.ok, r.koder, r.error], [true, false, undefined]);
      assert.equal(run(path.join(prefix, "bin", "cloudagent"), ["--version"], home).out.trim(), `cloudagent ${pkg.version}`);
      assert.match(fs.readlinkSync(koder), /foldrun\/bin\/koder\.mjs$/, "the old one goes on");
    }
    // npm takes a package's commands with it.
    fs.rmSync(koder);
    assert.equal(healAlias(inPrefix(prefix, "cloudagent")), true);
    assert.equal(run(koder, ["--version"], home).out.trim(), `cloudagent ${pkg.version}`);
    assert.equal(healAlias(inPrefix(prefix, "cloudagent")), false, "there already");
    fs.rmSync(koder);
    fs.writeFileSync(koder, "someone else's\n");
    assert.equal(healAlias(inPrefix(prefix, "cloudagent")), false);
    assert.equal(fs.readFileSync(koder, "utf8"), "someone else's\n");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("place: a copy that does not start, a name someone else holds, or a record that cannot be written changes nothing", unix, async () => {
  const home = tmp();
  try {
    const { place } = await import(packageAt(path.join(home, "from"), "cloudagent") + "/src/place.mjs");
    const prefix = path.join(home, "p"), here = inPrefix(prefix, "cloudagent");
    packageAt(here, "cloudagent");
    link(prefix, "cloudagent", CA_BINS);
    fs.writeFileSync(path.join(here, "this-is-the-old-one"), "");
    const works = (why: string) => {
      assert.ok(fs.existsSync(path.join(here, "this-is-the-old-one")), why);
      for (const c of ["cloudagent", "koder"]) assert.equal(run(path.join(prefix, "bin", c), ["--version"], home).out.trim(), `cloudagent ${pkg.version}`, why);
    };
    const staged = path.join(prefix, "lib", "node_modules", ".cloudagent-x");
    const fresh = () => {
      fs.rmSync(staged, { recursive: true, force: true });
      packageAt(inPrefix(staged, "cloudagent"), "cloudagent");
      link(staged, "cloudagent", CA_BINS);
    };
    fresh();
    fs.writeFileSync(path.join(inPrefix(staged, "cloudagent"), "bin/koder.mjs"), "process.exit(3)\n");
    assert.match(place({ staged, prefix, version: pkg.version }).error, /does not answer/);
    works("does not start");
    fresh();
    assert.match(place({ staged, prefix, version: pkg.version, record: () => { throw new Error("disk full"); } }).error, /disk full/);
    works("rolled back");
    fresh();
    const cmd = path.join(prefix, "bin", "cloudagent");
    fs.rmSync(cmd);
    fs.writeFileSync(cmd, "#!/bin/sh\n");
    assert.match(place({ staged, prefix, version: pkg.version }).error, /another program called cloudagent/);
    assert.equal(fs.readFileSync(cmd, "utf8"), "#!/bin/sh\n");
    assert.ok(fs.existsSync(path.join(here, "this-is-the-old-one")));
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the move is for CloudAgent's computers only, once, and the old koder then starts the cloudagent package", unix, async () => {
  const home = tmp();
  try {
    const { movable } = await import("../src/move.mjs");
    const prefix = path.join(home, "p"), old = inPrefix(prefix, "foldrun"), fr = path.join(home, ".foldrun");
    packageAt(old, "foldrun", "87.0.1", { foldrun: "bin/foldrun.mjs", koder: "bin/koder.mjs" });
    link(prefix, "foldrun", { foldrun: "bin/foldrun.mjs", koder: "bin/koder.mjs" });
    fs.mkdirSync(fr);
    const env = { FOLDRUN_HOME: fr } as NodeJS.ProcessEnv;
    const saved = (o: object) => fs.writeFileSync(path.join(fr, "site.json"), JSON.stringify(o));
    assert.equal(movable(old, env), false, "no site saved");
    saved({ site: "foldrun.io", by: "installer" });
    assert.equal(movable(old, env), false, "foldrun's own customer keeps one package");
    saved({ site: "cloudagent.ir", by: "installer" });
    assert.equal(movable(old, env), true);
    assert.equal(movable(ROOT, env), false, "a checkout");
    assert.match(run(path.join(prefix, "bin", "koder"), ["--version"], home).out, /87\.0\.1/, "until then koder is the old one");
    packageAt(inPrefix(prefix, "cloudagent"), "cloudagent");
    assert.equal(movable(old, env), false, "once");
    // Handing over is the update's: with updates off, the installed copy runs, as before.
    const on = { FOLDRUN_NO_AUTO_UPDATE: "" };
    assert.match(run(path.join(prefix, "bin", "koder"), ["whoami"], home, on).out, /run `cloudagent login`/);
    assert.match(run(path.join(prefix, "bin", "foldrun"), ["--version"], home, on).out, /^foldrun /, "foldrun is foldrun");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("init writes the package's own words; check passes on them, and either spelling is still an untouched starter", unix, async () => {
  const dir = tmp();
  try {
    for (const brand of ["foldrun", "cloudagent"] as const) {
      const root = packageAt(path.join(dir, "pkg", brand), brand);
      const bin = path.join(root, "bin", `${brand}.mjs`);
      const org = path.join(dir, brand === "foldrun" ? "org-a" : "org-b");
      const env = { FOLDRUN_NO_AUTO_UPDATE: "1", GIT_CONFIG_GLOBAL: "/dev/null", FOLDRUN_NO_AGENT_FILES: "" };
      const made = run(bin, ["init", org], dir, env);
      assert.equal(made.code, 0, made.out);
      const text = ["AGENTS.md", "projects/main/AGENTS.md", "projects/main/CLAUDE.md"].map((f) => fs.readFileSync(path.join(org, f), "utf8")).join("\n");
      assert.match(text, new RegExp(`\\b${brand} check`));
      if (brand === "foldrun") assert.doesNotMatch(text, /cloudagent/i);
      else {
        // The format's own names stay: the version field, the rules block's marks, the scanner's ignore comment,
        // ~/.foldrun, the version header, the runner's variables.
        const left = text.replace(/foldrun_version|(?:BEGIN|END):foldrun-agent-rules|foldrun-ignore|\.foldrun\b|Foldrun-Version|\$FOLDRUN_[A-Z_]+/g, "");
        assert.doesNotMatch(left, /foldrun/i);
        assert.doesNotMatch(left, /\bkoder\b(?! session)/);
      }
      const checked = spawnSync(process.execPath, [bin, "check"], { cwd: org, encoding: "utf8", env: { PATH: process.env.PATH, HOME: dir, ...env } });
      assert.equal(checked.status, 0, checked.stdout + checked.stderr);
      assert.match(checked.stdout, new RegExp(`\\b${brand} login`)); // the web tool's warning
      assert.doesNotMatch(checked.stdout, brand === "foldrun" ? /cloudagent|koder/i : /foldrun|koder/i);
      const { onlyInitTemplate } = await import("../src/guide.mjs");
      const { accountFiles } = await import("@foldrun/core");
      assert.equal(onlyInitTemplate(fs.readFileSync(path.join(org, "AGENTS.md"), "utf8"), (name: string) => accountFiles(name).find((f) => f.path === "AGENTS.md")!.content), true, brand);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("two on one computer: neither takes the other's current sign-in", unix, () => {
  const home = tmp();
  try {
    const f = packageAt(path.join(home, "f"), "foldrun"), c = packageAt(path.join(home, "c"), "cloudagent");
    const js = (dir: string, code: string) => {
      const r = spawnSync(process.execPath, ["--input-type=module", "-e", `const m = await import(${JSON.stringify(path.join(dir, "src/credentials.mjs"))}); ${code}`], { encoding: "utf8", env: { PATH: process.env.PATH, FOLDRUN_HOME: home } });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout.trim();
    };
    const save = (dir: string, url: string, account: string, brand: string) => js(dir, `m.saveCredential(${JSON.stringify(url)}, { token: "fr_x", account: ${JSON.stringify(account)}, role: "admin", brand: ${JSON.stringify(brand)} })`);
    const now = (dir: string) => js(dir, "console.log(m.currentProfile()?.name)");
    save(f, "https://api.foldrun.io", "globex", "foldrun");
    save(c, "https://api.cloudagent.ir", "acme", "cloudagent");
    assert.deepEqual([now(f), now(c)], ["globex", "acme"]);
    save(f, "https://api.foldrun.io", "initech", "foldrun");
    assert.deepEqual([now(f), now(c)], ["initech", "acme"]);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
