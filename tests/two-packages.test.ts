// Two npm packages from one source (owner, 28 Dec 2026): foldrun installs `foldrun`, cloudagent installs
// `cloudagent`; `koder`, its old name, stays only where it was installed. foldrun-infra/docs/cloudagent-koder-plan.md §2.
//
// What these hold: the second package is this source with another name, no person of one brand reads the other's
// words, both live on one computer, and nobody's working command is ever taken away before the new one runs.

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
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
const CA_BINS = { cloudagent: "bin/cloudagent.mjs" };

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

test("npm has no `cloudagent` of ours: a copy with no record of its site updates from cloudagent.ir, and nothing names that package to npm", unix, () => {
  const home = tmp();
  try {
    const prefix = path.join(home, "npm"), log = path.join(home, "asked"), net = path.join(home, "net.mjs");
    const npm = path.join(home, "tools"), modules = path.join(prefix, "lib", "node_modules");
    fs.mkdirSync(npm);
    fs.writeFileSync(path.join(npm, "npm"), `#!/bin/sh\necho "npm $*" >> "${log}"\n[ "$1 $2" = "root -g" ] && echo "${modules}"\nexit 0\n`, { mode: 0o755 });
    fs.writeFileSync(net, `import fs from "node:fs"; globalThis.fetch = async (u) => { fs.appendFileSync(${JSON.stringify(log)}, "GET " + u + "\\n"); return Response.json(String(u).endsWith("/cloudagent.json") ? { version: "999.0.0", file: "cloudagent-999.0.0.tgz", sha256: "${"a".repeat(64)}" } : { packages: { cli: "999.0.0" } }); };`);
    // As it is installed from a file, and npm's copy under the only kind of name npm would give us.
    for (const name of ["cloudagent", "@some-scope/cli"]) {
      const at = path.join(modules, ...name.split("/"));
      packageAt(at, "cloudagent");
      if (name !== "cloudagent") toCloudagent(at, ROOT, name);
      fs.rmSync(log, { force: true });
      const r = run(path.join(at, "bin/cloudagent.mjs"), ["update", "--check"], home, { PATH: `${npm}:${process.env.PATH}`, NODE_OPTIONS: `--import=${net}`, FOLDRUN_NO_AUTO_UPDATE: "", FOLDRUN_URL: "http://127.0.0.1:1" });
      const asked = fs.readFileSync(log, "utf8");
      assert.match(asked, /GET https:\/\/cloudagent\.ir\/cli\/cloudagent\.json/, name + r.out);
      assert.doesNotMatch(asked, /npm (?!root -g)/, name);
      assert.match(r.out, /cloudagent 999\.0\.0/, name);
      assert.doesNotMatch(r.out, /npm|foldrun/i, name);
    }
    assert.throws(() => cloudagentManifest(pkg, "cloudagent-cli; rm"), /scoped name/);
    assert.equal(cloudagentManifest(pkg).foldrunPackage, undefined);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
  const told = ["README.md", ...fs.readdirSync(path.join(ROOT, "packages/cloudagent/docs")).map((f) => `docs/${f}`)].map((f) => fs.readFileSync(path.join(ROOT, "packages/cloudagent", f), "utf8")).join("\n");
  assert.doesNotMatch(told, /np[mx] [^\n`]*\bcloudagent\b/);
  const release = fs.readFileSync(path.join(ROOT, ".github/workflows/release.yml"), "utf8").split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
  assert.doesNotMatch(release, /cloudagent@|PUBLISH_CLOUDAGENT|dist-tag (?:ls|add --) "?cloudagent/);
});

test("each package shows its own command and brand; an old koder command is the same program as cloudagent", unix, () => {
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
    assert.match(run(path.join(c, "bin/cloudagent.mjs"), ["whoami"], home).out, /not signed in — run `cloudagent login`, or set CLOUDAGENT_TOKEN/);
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

test("place: put in over a foldrun from before the split, whose koder becomes its own; again over itself; koder comes back when that package goes", unix, async () => {
  const home = tmp();
  try {
    const { place, healAlias } = await import(packageAt(path.join(home, "from"), "cloudagent") + "/src/place.mjs");
    const prefix = path.join(home, "p");
    packageAt(inPrefix(prefix, "foldrun"), "foldrun", "87.0.1", { foldrun: "bin/foldrun.mjs", koder: "bin/koder.mjs" });
    link(prefix, "foldrun", { foldrun: "bin/foldrun.mjs", koder: "bin/koder.mjs" });
    // One that cannot be finished gives the old koder back.
    const bad = place({ staged: stagedIn(prefix), prefix, version: pkg.version, record: () => { throw new Error("disk full"); } });
    assert.match(bad.error, /disk full/);
    assert.match(fs.readlinkSync(path.join(prefix, "bin", "koder")), /foldrun\/bin\/koder\.mjs$/);
    assert.deepEqual(fs.readdirSync(path.join(prefix, "bin")).sort(), ["foldrun", "koder"]);
    const stage = () => {
      const staged = fs.mkdtempSync(path.join(prefix, "lib", "node_modules", ".cloudagent-"));
      packageAt(inPrefix(staged, "cloudagent"), "cloudagent");
      link(staged, "cloudagent", CA_BINS);
      return staged;
    };
    const koder = path.join(prefix, "bin", "koder");
    // A computer that never had koder gets none, at the first install or a later one.
    const fresh = path.join(home, "fresh");
    for (let i = 0; i < 2; i++) {
      const staged = path.join(fresh, "lib", "node_modules", ".cloudagent-new");
      packageAt(inPrefix(staged, "cloudagent"), "cloudagent");
      link(staged, "cloudagent", CA_BINS);
      const r = place({ staged, prefix: fresh, version: pkg.version });
      fs.rmSync(staged, { recursive: true, force: true }); // the installer's own to take away
      assert.deepEqual([r.ok, r.koder, r.error], [true, false, undefined]);
      assert.deepEqual(fs.readdirSync(path.join(fresh, "bin")), ["cloudagent"]);
    }
    for (let i = 0; i < 2; i++) {
      const r = place({ staged: stage(), prefix, version: pkg.version });
      assert.deepEqual([r.ok, r.koder, r.error], [true, true, undefined]);
      assert.equal(run(path.join(prefix, "bin", "cloudagent"), ["--version"], home).out.trim(), `cloudagent ${pkg.version}`);
      // The released launcher's own --version names what it staged, never the package it hands over to.
      assert.equal(run(koder, ["--version"], home).out.trim(), `cloudagent ${pkg.version}`);
      assert.ok(fs.existsSync(path.join(inPrefix(prefix, "foldrun"), "bin/koder.mjs")), "Claude Desktop's settings hold its path");
      assert.deepEqual(fs.readdirSync(path.join(prefix, "lib", "node_modules")).filter((n) => n.startsWith(".cloudagent-old")), []);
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
    link(prefix, "cloudagent", { ...CA_BINS, koder: "bin/koder.mjs" });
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

/** npm's folder for one install that is not in place yet, with the commands npm made for it (or, `bins: {}`, none). */
function stagedIn(prefix: string, bins: Record<string, string> = CA_BINS) {
  const staged = path.join(prefix, "lib", "node_modules", `.cloudagent-new-${Math.random().toString(36).slice(2)}`);
  packageAt(inPrefix(staged, "cloudagent"), "cloudagent");
  link(staged, "cloudagent", bins);
  return staged;
}

test("place: with no command made (npm's bin-links=false) nothing is installed", unix, async () => {
  const home = tmp();
  try {
    const { place } = await import(packageAt(path.join(home, "from"), "cloudagent") + "/src/place.mjs");
    const prefix = path.join(home, "p");
    const r = place({ staged: stagedIn(prefix, {}), prefix, version: pkg.version });
    assert.equal(r.ok, false);
    assert.match(r.error, /npm made no cloudagent command/);
    assert.ok(!fs.existsSync(inPrefix(prefix, "cloudagent")));
    // One that is there but starts something else, found once it is in place: put back as it was.
    const r2 = place({ staged: stagedIn(prefix, { cloudagent: "src/package.mjs" }), prefix, version: pkg.version });
    assert.match(r2.error, /was not made/);
    assert.ok(!fs.existsSync(inPrefix(prefix, "cloudagent")));
    assert.deepEqual(fs.readdirSync(path.join(prefix, "bin")), []);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("every npm call that installs the package asks for its commands, whatever npm's settings say", () => {
  for (const f of ["scripts/install-site.sh", "scripts/install-site.ps1", "src/self-update.mjs"]) {
    const calls = fs.readFileSync(path.join(ROOT, f), "utf8").split("\n").filter((l) => /(?:npm"? install -g|npm\(\["install", "-g")/.test(l) && !/^\s*(?:\/\/|#)/.test(l));
    assert.ok(calls.length, f);
    for (const l of calls) assert.match(l, /--bin-links=true/, f);
  }
});

test("place: another installer's folder is left alone; one an hour old goes, and only ours", unix, async () => {
  const home = tmp();
  try {
    const { place } = await import(packageAt(path.join(home, "from"), "cloudagent") + "/src/place.mjs");
    const prefix = path.join(home, "p"), modules = path.join(prefix, "lib", "node_modules");
    const make = (n: string, minutes: number) => {
      fs.mkdirSync(path.join(modules, n), { recursive: true });
      const at = new Date(Date.now() - minutes * 60_000);
      fs.utimesSync(path.join(modules, n), at, at);
    };
    make(".cloudagent-new-young", 5);
    make(".cloudagent-new-stale", 90);
    make(".cloudagent-old-stale", 90);
    make(".cloudagent-Ab12Cd34", 90); // npm's own
    assert.equal(place({ staged: stagedIn(prefix), prefix, version: pkg.version }).ok, true);
    const left = fs.readdirSync(modules).filter((n) => /young|stale|Ab12/.test(n)).sort();
    assert.deepEqual(left, [".cloudagent-Ab12Cd34", ".cloudagent-new-young"]);
    // The copy kept while a new one is put in counts from then, not from the day it was installed.
    const here = inPrefix(prefix, "cloudagent"), old = new Date(Date.now() - 90 * 60_000);
    fs.utimesSync(here, old, old);
    let age = Infinity;
    const r = place({ staged: stagedIn(prefix), prefix, version: pkg.version, record: () => {
      const kept = fs.readdirSync(modules).find((n) => n.startsWith(".cloudagent-old-"))!;
      age = Date.now() - fs.statSync(path.join(modules, kept)).mtimeMs;
    } });
    assert.equal(r.ok, true);
    assert.ok(age < 60_000, `${age}`);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
  for (const f of ["scripts/install-site.sh", "scripts/install-site.ps1"]) {
    const text = fs.readFileSync(path.join(ROOT, f), "utf8");
    assert.match(text, /\.cloudagent-new-/, `${f}: the folder's name is ours`);
    assert.doesNotMatch(text, /\.\$name/, `${f}: a scoped package's name has a slash`);
  }
});

test("install-site.ps1 takes its folder away by node: Windows PowerShell leaves one whose paths pass 260 characters", unix, () => {
  const text = fs.readFileSync(path.join(ROOT, "scripts/install-site.ps1"), "utf8");
  assert.doesNotMatch(text, /Remove-Item[^\n]*\$staged/);
  const js = /& node -e '([^']+)' "\$staged"/.exec(text)?.[1];
  assert.ok(js);
  assert.doesNotMatch(js, /["\s]/, "Windows PowerShell passes neither on as written");
  const home = tmp();
  try {
    const staged = path.join(home, ".cloudagent-new-1"), deep = path.join(staged, ...Array(6).fill("a".repeat(60)));
    fs.mkdirSync(deep, { recursive: true });
    fs.writeFileSync(path.join(deep, "f"), "");
    for (const again of [false, true]) {
      const r = spawnSync(process.execPath, ["-e", js, staged], { encoding: "utf8" });
      assert.deepEqual([r.status, r.stdout + r.stderr, fs.readdirSync(home)], [0, "", []], String(again));
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("recordInstall: the site and the install record are both written, or both as they were", unix, async () => {
  const home = tmp();
  try {
    const c = packageAt(path.join(home, "c"), "cloudagent"), fr = path.join(home, "fr");
    const site = path.join(fr, "site.cloudagent.json"), install = path.join(fr, "install.cloudagent.json");
    fs.mkdirSync(path.join(install, "in-the-way"), { recursive: true }); // a rename over it fails
    const record = () => spawnSync(process.execPath, ["--input-type=module", "-e", `const m = await import(${JSON.stringify(path.join(c, "src/site.mjs"))}); m.recordInstall({ site: "cloudagent.ir", source: "https://cloudagent.ir/cli", prefix: "/p", version: "1.0.0" })`], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, FOLDRUN_HOME: fr } });
    assert.notEqual(record().status, 0);
    assert.ok(!fs.existsSync(site), "no site from an install that did not happen");
    fs.writeFileSync(site, "as it was\n");
    assert.notEqual(record().status, 0);
    assert.equal(fs.readFileSync(site, "utf8"), "as it was\n");
    assert.deepEqual(fs.readdirSync(fr).sort(), ["install.cloudagent.json", "site.cloudagent.json"]);
    fs.rmSync(install, { recursive: true });
    assert.equal(record().status, 0);
    assert.equal(JSON.parse(fs.readFileSync(install, "utf8")).version, "1.0.0");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("koder, taken away by npm, is back at the next start of either package, with updates off", unix, () => {
  const home = tmp();
  try {
    const prefix = path.join(home, "p"), koder = path.join(prefix, "bin", "koder"), fr = path.join(home, ".foldrun");
    const start = (cmd: string) => run(path.join(prefix, "bin", cmd), ["--version"], home).out.trim();
    packageAt(inPrefix(prefix, "foldrun"), "foldrun");
    link(prefix, "foldrun", { foldrun: "bin/foldrun.mjs" });
    start("foldrun");
    assert.ok(!fs.existsSync(koder), "a foldrun computer gets no koder");
    // Nor does one whose sign-in to CloudAgent this release saved: it never had the command.
    run(path.join(inPrefix(prefix, "foldrun"), "bin/foldrun.mjs"), ["--version"], home);
    const save = (dir: string) => spawnSync(process.execPath, ["--input-type=module", "-e", `const m = await import(${JSON.stringify(path.join(dir, "src/site.mjs"))}); m.saveSite("cloudagent.ir", "sign-in"); console.log(m.hadKoder())`], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, FOLDRUN_HOME: fr } }).stdout.trim();
    assert.equal(save(inPrefix(prefix, "foldrun")), "false");
    start("foldrun");
    assert.ok(!fs.existsSync(koder), "koder is never newly made");
    // CloudAgent's computer, before the cloudagent package came: as it was before npm took it.
    fs.mkdirSync(fr, { recursive: true });
    fs.writeFileSync(path.join(fr, "site.json"), JSON.stringify({ site: "cloudagent.ir", by: "sign-in" }));
    start("foldrun");
    assert.match(fs.readlinkSync(koder), /foldrun\/bin\/koder\.mjs$/);
    assert.equal(start("koder"), `koder (CloudAgent) ${pkg.version}`);
    assert.equal(save(inPrefix(prefix, "foldrun")), "true", "saved again: still a computer that had it");
    // With the cloudagent package there, it is that one's, whichever starts.
    packageAt(inPrefix(prefix, "cloudagent"), "cloudagent");
    link(prefix, "cloudagent", { cloudagent: "bin/cloudagent.mjs" });
    for (const [cmd, args] of [["foldrun", ["--version"]], ["cloudagent", ["whoami"]]] as const) {
      fs.rmSync(koder);
      run(path.join(prefix, "bin", cmd), [...args], home);
      assert.match(fs.readlinkSync(koder), /cloudagent\/bin\/koder\.mjs$/, cmd);
      assert.equal(start("koder"), `cloudagent ${pkg.version}`);
    }
    // `npm i -g cloudagent` beside a package from before the split leaves that one's koder: the next start points it here.
    fs.rmSync(koder);
    fs.symlinkSync("../lib/node_modules/foldrun/bin/koder.mjs", koder);
    run(path.join(prefix, "bin", "cloudagent"), ["whoami"], home);
    assert.match(fs.readlinkSync(koder), /cloudagent\/bin\/koder\.mjs$/);
    fs.rmSync(koder);
    fs.writeFileSync(koder, "someone else's\n");
    start("foldrun");
    assert.equal(fs.readFileSync(koder, "utf8"), "someone else's\n");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

/** Both packages over one ~/.foldrun, driven through src/credentials.mjs. */
function twoCredentials(home: string) {
  const dirs = { f: packageAt(path.join(home, "f"), "foldrun"), c: packageAt(path.join(home, "c"), "cloudagent") };
  const js = (who: "f" | "c", code: string) => {
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", `const m = await import(${JSON.stringify(path.join(dirs[who], "src/credentials.mjs"))}); ${code}`], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, FOLDRUN_HOME: home } });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const URLS = { foldrun: "https://api.foldrun.io", cloudagent: "https://api.cloudagent.ir", own: "https://agents.example.com" };
  return {
    save: (who: "f" | "c", at: keyof typeof URLS, account: string, opts = {}) => js(who, `m.saveCredential(${JSON.stringify(URLS[at])}, { token: "fr_x", account: ${JSON.stringify(account)}, role: "admin" }, ${JSON.stringify(opts)})`),
    now: (who: "f" | "c") => js(who, "console.log(m.currentProfile()?.name ?? 'none')"),
    use: (who: "f" | "c", name: string) => js(who, `console.log(m.useProfile(${JSON.stringify(name)})?.name)`),
    out: (who: "f" | "c", name: string) => js(who, `m.removeCredential(${JSON.stringify(name)})`),
    cli: (who: "f" | "c", ...args: string[]) => run(path.join(dirs[who], "bin", who === "f" ? "foldrun.mjs" : "cloudagent.mjs"), args, home, { FOLDRUN_HOME: home }).out,
  };
}

test("signing out: the next account in use is one of the same brand, else none, never the other brand's", unix, () => {
  const home = tmp();
  try {
    const t = twoCredentials(home);
    t.save("f", "foldrun", "globex");
    t.save("c", "cloudagent", "acme");
    t.save("c", "cloudagent", "acme-2");
    t.out("c", "acme-2");
    assert.deepEqual([t.now("f"), t.now("c")], ["globex", "acme"]);
    t.out("c", "acme");
    assert.deepEqual([t.now("f"), t.now("c")], ["globex", "none"]);
    assert.match(t.cli("c", "whoami"), /no account is in use here — choose one with `cloudagent use <name>` \(globex\), or run `cloudagent login`/);
    // A renewal of another profile chooses none; signing in does.
    t.save("c", "foldrun", "globex", { makeDefault: false });
    assert.equal(t.now("c"), "none");
    t.save("c", "cloudagent", "acme");
    assert.equal(t.now("c"), "acme");
    // The other way round.
    t.out("f", "globex");
    assert.deepEqual([t.now("f"), t.now("c")], ["none", "acme"]);
    assert.match(t.cli("f", "whoami"), /choose one with `foldrun use <name>` \(acme\)/);
    t.save("c", "cloudagent", "acme-2");
    assert.deepEqual([t.now("f"), t.now("c")], ["none", "acme-2"], "cloudagent's sign-in is not foldrun's");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("foldrun use <a CloudAgent account> is what the next command acts as; one nobody chose there is not", unix, () => {
  const home = tmp();
  try {
    const t = twoCredentials(home);
    t.save("f", "foldrun", "globex");
    t.save("c", "cloudagent", "acme");
    assert.match(t.cli("f", "use", "acme"), /now acting as acme/);
    assert.equal(t.now("f"), "acme");
    // It lasts through what cloudagent does, and through a renewal of another profile.
    t.save("c", "cloudagent", "acme-2");
    t.save("f", "foldrun", "globex", { makeDefault: false });
    assert.deepEqual([t.now("f"), t.now("c")], ["acme", "acme-2"]);
    t.use("f", "globex");
    t.use("c", "globex");
    assert.deepEqual([t.now("f"), t.now("c")], ["globex", "globex"]);
    // The shared file of before the split names a CloudAgent account: not foldrun's, and no other is guessed.
    const file = path.join(home, "credentials.json"), j = JSON.parse(fs.readFileSync(file, "utf8"));
    delete j.chosen;
    fs.writeFileSync(file, JSON.stringify({ ...j, current: "acme" }));
    assert.equal(t.now("f"), "none");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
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

test("who acts as which account: every pair of login, use, logout and renewal, by either side, with the move before, between and after", unix, async () => {
  const home = tmp();
  const was = process.env.FOLDRUN_HOME;
  const ENTRY = Symbol.for("foldrun.entry");
  try {
    // Both packages' own copy of the module, over one ~/.foldrun.
    const mods = { f: packageAt(path.join(home, "f"), "foldrun"), c: packageAt(path.join(home, "c"), "cloudagent") };
    const f = await import(path.join(mods.f, "src/credentials.mjs")), c = await import(path.join(mods.c, "src/credentials.mjs"));
    const URLS = { f: "https://api.foldrun.io", c: "https://api.cloudagent.ir" };
    const brandOf = (n: string) => (n.startsWith("ca") ? "c" : "f");
    // Before the split: ca-1 in use (or foldrun's io-1), a newer account of each brand beside it.
    const SEED = ["ca-1", "io-1", "io-2", "ca-2"];
    const OPS = [
      ["login", "io-3"], ["login", "ca-3"], ["login", "ca-1"], ["login", "io-1"], ["reuse", "ca-1"], ["reuse", "io-1"], ["use", "io-2"], ["use", "ca-2"], ["use", "ca-1"], ["logout", "io-1"], ["logout", "ca-1"], ["logout", "ca-2"], ["renew", "ca-1"], ["renew", "ca-2"], ["renew", "io-2"],
    ].flatMap(([op, name]) => [["f", op, name], ["c", op, name]]) as ["f" | "c", string, string][];
    const tick = () => { for (const t = Date.now(); Date.now() === t; ); };
    const act = (moved: boolean, [who, op, name]: (typeof OPS)[number]) => {
      tick();
      // CloudAgent's side: `koder` of the one package until the move, the cloudagent package after it.
      const m = who === "c" && moved ? c : f;
      (globalThis as any)[ENTRY] = who === "c" ? "koder" : "foldrun";
      const entry = { token: "fr_x", account: name, role: "admin", brand: brandOf(name) === "c" ? "cloudagent" : "foldrun" };
      if (op === "login") m.saveCredential(URLS[brandOf(name)], entry);
      // Another organization's sign-in under the same name.
      if (op === "reuse") m.saveCredential(URLS[brandOf(name)], { ...entry, account: `not-${name}` }, { name });
      const there = m.profileByName(name);
      if (op === "renew" && there) m.saveCredential(URLS[brandOf(name)], { ...entry, account: there.account }, { name, makeDefault: false });
      if (op === "use") m.useProfile(name);
      if (op === "logout") m.removeCredential(name);
    };
    /** What it should be, said without the code's own words: one selection until the move, then one each. */
    class Want {
      moved = false;
      all = [...SEED]; // oldest sign-in first
      account = new Map(SEED.map((n) => [n, n])); // whose sign-in each name holds
      one: string | null;
      byFoldrun = false; // the shared one was named by a foldrun command
      last: string | null; // CloudAgent's, while foldrun's is the shared one
      f: string | null = null;
      c: string | null = null;
      constructor(start: string) { this.one = start; this.last = brandOf(start) === "c" ? start : null; }
      newest(b: string) { return this.all.filter((n) => brandOf(n) === b).at(-1) ?? null; }
      move() {
        this.moved = true;
        this.c = this.one && brandOf(this.one) === "c" ? this.one : this.last && this.all.includes(this.last) ? this.last : this.newest("c");
        this.f = this.one && (brandOf(this.one) === "f" || this.byFoldrun) ? this.one : null;
      }
      act([who, op, name]: (typeof OPS)[number]) {
        // A name another organization took meanwhile: this account signs in under the next free one.
        if (op === "login" && this.account.has(name) && this.account.get(name) !== name) name = `${name}@${new URL(URLS[brandOf(name) as "f" | "c"]).host}`;
        const there = this.all.includes(name);
        const another = op === "reuse" && this.account.get(name) !== `not-${name}`;
        if (op === "login") this.account.set(name, name);
        if (op === "reuse") this.account.set(name, `not-${name}`);
        if (op === "logout") this.account.delete(name);
        if (op !== "login" && op !== "reuse" && !there) return;
        this.all = this.all.filter((n) => n !== name);
        if (op !== "logout") this.all = op === "use" ? this.seen(name) : [...this.all, name];
        const names = op === "login" || op === "use" || op === "reuse";
        if (!this.moved) {
          if (names) {
            this.byFoldrun = who === "f" || (this.byFoldrun && this.one === name);
            this.one = name;
            if (who === "c" || brandOf(name) === "c") this.last = name;
          } else if (op === "logout" && this.one === name) {
            this.one = this.newest(who);
            this.byFoldrun = false;
          }
          if (this.one && brandOf(this.one) === "c") this.last = this.one;
          return;
        }
        // After the move a command changes its own side alone; an account signed out of is nobody's any more.
        const other = who === "f" ? "c" : "f";
        if (names) this[who] = name;
        if (another && this[other] === name) this[other] = null;
        if (op === "logout") {
          if (this[who] === name) this[who] = this.newest(who);
          if (this[other] === name) this[other] = null;
        }
        return;
      }
      order = [...SEED];
      seen(name: string) { return [...this.all, name].sort((a, b) => this.order.indexOf(a) - this.order.indexOf(b)); }
    }
    let cases = 0;
    const wrong: string[] = [];
    for (const start of ["ca-1", "io-1"]) for (const a of OPS) for (const b of OPS) for (const at of [0, 1, 2]) {
      const by = cases % 2 ? "placed" : "npm";
      const dir = path.join(home, `s${cases++}`);
      fs.mkdirSync(dir);
      process.env.FOLDRUN_HOME = dir;
      const profiles = Object.fromEntries(SEED.map((n, i) => [n, { token: "fr_x", account: n, role: "admin", brand: brandOf(n) === "c" ? "cloudagent" : "foldrun", url: URLS[brandOf(n) as "f" | "c"], loggedInAt: `2026-12-0${i + 1}T00:00:00.000Z` }]));
      fs.writeFileSync(path.join(dir, "credentials.json"), JSON.stringify({ current: start, default: URLS[brandOf(start) as "f" | "c"], profiles, platforms: {} }));
      fs.writeFileSync(path.join(dir, "site.json"), JSON.stringify({ site: "cloudagent.ir", by: "installer" }));
      const want = new Want(start);
      const steps = [a, b];
      const move = () => {
        want.move();
        // The installer records the site and the account; a package npm installed is seen by foldrun's own next start.
        if (by === "placed") fs.writeFileSync(path.join(dir, "site.cloudagent.json"), JSON.stringify({ site: "cloudagent.ir", by: "installer" }));
        (globalThis as any)[ENTRY] = by === "placed" ? "koder" : "foldrun";
        (by === "placed" ? c : f).keepCloudagentsAccount();
      };
      for (let i = 0; i <= 2; i++) {
        if (at === i) move();
        const now = () => {
          (globalThis as any)[ENTRY] = "koder";
          const ca = (want.moved ? c : f).currentProfile()?.name ?? null;
          (globalThis as any)[ENTRY] = "foldrun";
          return { f: f.currentProfile()?.name ?? null, c: ca };
        };
        const got = now(), exp = want.moved ? { f: want.f, c: want.c } : { f: want.one, c: want.one };
        if (got.f !== exp.f || got.c !== exp.c) {
          wrong.push(`${start} in use; ${[...steps.slice(0, i)].map((s) => s.join(" ")).join("; ")}${want.moved ? `; moved (${by}) before step ${at + 1}` : ""}: foldrun ${got.f}, cloudagent ${got.c}; wanted ${exp.f}, ${exp.c}`);
          break;
        }
        if (i < 2) {
          act(want.moved, steps[i]);
          want.act(steps[i]);
          want.order = [...want.all];
        }
      }
      fs.rmSync(dir, { recursive: true, force: true });
    }
    assert.equal(cases, 2 * 30 * 30 * 3);
    assert.deepEqual(wrong.slice(0, 12), [], `${wrong.length} of ${cases}`);
  } finally {
    if (was === undefined) delete process.env.FOLDRUN_HOME;
    else process.env.FOLDRUN_HOME = was;
    delete (globalThis as any)[ENTRY];
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("CloudAgent's account is its own from the install on: what foldrun signs in to or uses next does not move it", unix, () => {
  const home = tmp();
  try {
    const prefix = path.join(home, "p"), fr = path.join(home, ".foldrun");
    const seed = () => {
      fs.rmSync(fr, { recursive: true, force: true });
      fs.mkdirSync(fr);
      const at = (n: string, url: string, d: string) => ({ [n]: { token: "fr_x", account: n, role: "admin", url, loggedInAt: `2026-12-${d}T00:00:00.000Z` } });
      fs.writeFileSync(path.join(fr, "credentials.json"), JSON.stringify({ current: "acme", default: "https://api.cloudagent.ir", platforms: {}, profiles: { ...at("acme", "https://api.cloudagent.ir", "01"), ...at("acme-new", "https://api.cloudagent.ir", "02"), ...at("globex", "https://api.foldrun.io", "03") } }));
    };
    const own = () => JSON.parse(fs.readFileSync(path.join(fr, "profile.cloudagent.json"), "utf8")).current;
    packageAt(inPrefix(prefix, "foldrun"), "foldrun");
    link(prefix, "foldrun", { foldrun: "bin/foldrun.mjs" });
    // Put in place by an installer.
    seed();
    const staged = stagedIn(prefix);
    const r = spawnSync(process.execPath, [path.join(inPrefix(staged, "cloudagent"), "src/place.mjs"), prefix, "cloudagent.ir", "https://cloudagent.ir/cli", pkg.version], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, FOLDRUN_HOME: fr } });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(own(), "acme");
    // Installed by npm and not started yet: foldrun's own command sees it first.
    seed();
    assert.match(run(path.join(prefix, "bin/foldrun"), ["use", "globex"], home).out, /now acting as globex/);
    assert.equal(own(), "acme");
    // Or its own first start.
    seed();
    run(path.join(prefix, "bin/cloudagent"), ["use"], home);
    assert.equal(own(), "acme");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("place: one at a time in a prefix; the second waits, keeps what the first put in, and a dead one's lock does not hold it", unix, async () => {
  const home = tmp();
  try {
    const { place } = await import(packageAt(path.join(home, "from"), "cloudagent") + "/src/place.mjs");
    const prefix = path.join(home, "p"), lock = path.join(prefix, "lib", "node_modules", ".cloudagent-place.lock");
    const works = () => assert.equal(run(path.join(prefix, "bin", "cloudagent"), ["--version"], home).out.trim(), `cloudagent ${pkg.version}`);
    // The second comes while the first is at work, and would fail: it must not take the first one's commands back.
    const second = stagedIn(prefix);
    let r2: any;
    const r1 = place({ staged: stagedIn(prefix), prefix, version: pkg.version, record: () => {
      r2 = place({ staged: second, prefix, version: pkg.version, waitMs: 0, record: () => { throw new Error("disk full"); } });
    } });
    assert.equal(r1.ok, true, r1.error);
    assert.deepEqual(r2, { ok: false, error: "another install of it is running on this computer; try again when it has ended" });
    works();
    assert.ok(!fs.existsSync(lock));
    // It waits for one that ends, and leaves the same version that one put in alone.
    fs.writeFileSync(path.join(inPrefix(prefix, "cloudagent"), "the-first-one"), "");
    const holder = spawn(process.execPath, ["-e", `const fs = require("fs"); fs.writeFileSync(${JSON.stringify(lock)}, process.pid + ":x"); console.log("held"); setTimeout(() => fs.rmSync(${JSON.stringify(lock)}), 1500)`], { stdio: ["ignore", "pipe", "inherit"] });
    await once(holder.stdout!, "data");
    let recorded = "";
    const r3 = place({ staged: second, prefix, version: pkg.version, record: (at: string) => { recorded = at; } });
    assert.deepEqual([r3.ok, r3.koder], [true, false]);
    assert.equal(recorded, inPrefix(prefix, "cloudagent"), "the one that waited has its own home folder to record it in");
    assert.ok(fs.existsSync(path.join(inPrefix(prefix, "cloudagent"), "the-first-one")));
    // Left by a process that is gone; and by one whose number something else has now.
    const gone = spawnSync(process.execPath, ["-e", ""]).pid;
    for (const [pid, minutes] of [[gone, 0], [process.pid, 30]]) {
      fs.writeFileSync(lock, `${pid}:x`);
      const at = new Date(Date.now() - minutes * 60_000);
      fs.utimesSync(lock, at, at);
      const r = place({ staged: stagedIn(prefix), prefix, version: pkg.version, waitMs: 2000 });
      assert.equal(r.ok, true, r.error);
      assert.deepEqual(fs.readdirSync(path.dirname(lock)).filter((n) => !n.startsWith(".cloudagent-new-")), ["cloudagent"], "no lock or claim left");
      works();
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("place: a command is ours only when it starts our package's own program; any other is left as it is", unix, async () => {
  const home = tmp();
  try {
    const { place } = await import(packageAt(path.join(home, "from"), "cloudagent") + "/src/place.mjs");
    const { commandPackage } = await import(path.join(ROOT, "src/package.mjs"));
    const other = path.join(home, "opt", "other");
    fs.mkdirSync(path.join(other, "bin"), { recursive: true });
    fs.writeFileSync(path.join(other, "bin", "koder.mjs"), "");
    fs.writeFileSync(path.join(other, "bin", "koder"), "");
    for (const [i, target] of [path.join(other, "bin", "koder"), path.join(other, "bin", "koder.mjs"), path.join(home, "gone", "foldrun", "bin", "koder.mjs")].entries()) {
      if (i === 1) fs.writeFileSync(path.join(other, "package.json"), JSON.stringify({ name: "other" }));
      const prefix = path.join(home, `p${i}`), koder = path.join(prefix, "bin", "koder");
      fs.mkdirSync(path.dirname(koder), { recursive: true });
      fs.symlinkSync(target, koder);
      assert.equal(commandPackage(koder), "", target);
      const r = place({ staged: stagedIn(prefix), prefix, version: pkg.version });
      assert.deepEqual([r.ok, r.koder, fs.readlinkSync(koder)], [true, false, target]);
      run(path.join(prefix, "bin", "cloudagent"), ["whoami"], home);
      assert.equal(fs.readlinkSync(koder), target, "nor at a start");
    }
    // Windows' wrappers, as npm writes them (cmd, PowerShell, sh), and ones that only name our file.
    const bin = path.join(home, "win");
    packageAt(path.join(bin, "node_modules", "foldrun"), "foldrun");
    const wrapper = (text: string) => (fs.writeFileSync(path.join(bin, "koder.cmd"), text), commandPackage(path.join(bin, "koder.cmd")));
    assert.equal(wrapper('@ECHO off\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\foldrun\\bin\\koder.mjs" %*\r\n'), "foldrun");
    assert.equal(wrapper('#!/bin/sh\nexec node  "$basedir/node_modules/foldrun/bin/koder.mjs" "$@"\n'), "foldrun");
    assert.equal(wrapper('& "node$exe"  "$basedir/node_modules/foldrun/bin/koder.mjs" $args\r\n'), "foldrun");
    assert.equal(wrapper('"%dp0%\\node_modules\\cloudagent\\bin\\koder.mjs" %*'), "", "that package is not there");
    assert.equal(wrapper('node C:\\other\\node_modules\\foldrun\\bin\\koder.mjs %*'), "", "another installation's");
    fs.writeFileSync(path.join(bin, "node_modules", "foldrun", "package.json"), JSON.stringify({ name: "someone-elses" }));
    assert.equal(wrapper('"%dp0%\\node_modules\\foldrun\\bin\\koder.mjs" %*'), "");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("place: the folder a person named in CLOUDAGENT_HOME (or KODER_HOME) is where the site, the install and the account are recorded", unix, () => {
  const home = tmp();
  try {
    fs.mkdirSync(path.join(home, "h"));
    for (const name of ["CLOUDAGENT_HOME", "KODER_HOME"]) {
      const prefix = path.join(home, name), theirs = path.join(home, `${name}-files`);
      fs.mkdirSync(theirs);
      fs.writeFileSync(path.join(theirs, "credentials.json"), JSON.stringify({ current: "a", default: null, platforms: {}, profiles: { a: { token: "fr_x", account: "a", role: "admin", url: "https://api.cloudagent.ir", loggedInAt: "2026-12-01T00:00:00.000Z" } } }));
      const staged = stagedIn(prefix);
      const r = spawnSync(process.execPath, [path.join(inPrefix(staged, "cloudagent"), "src/place.mjs"), prefix, "cloudagent.ir", "https://cloudagent.ir/cli", pkg.version], { encoding: "utf8", cwd: home, env: { PATH: process.env.PATH, HOME: path.join(home, "h"), TMPDIR: os.tmpdir(), [name]: theirs } });
      assert.equal(r.status, 0, r.stdout + r.stderr);
      const made = fs.readdirSync(theirs);
      for (const f of ["site.cloudagent.json", "install.cloudagent.json", "profile.cloudagent.json"]) assert.ok(made.includes(f), `${name}: ${f} in ${made}`);
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("place: a release that says its version but whose program does not load, or asks for a newer Node, replaces nothing", unix, async () => {
  const home = tmp();
  try {
    const { place } = await import(packageAt(path.join(home, "from"), "cloudagent") + "/src/place.mjs");
    const prefix = path.join(home, "p");
    assert.equal(place({ staged: stagedIn(prefix), prefix, version: pkg.version }).ok, true);
    const mark = path.join(inPrefix(prefix, "cloudagent"), "the-old-one");
    fs.writeFileSync(mark, "");
    let staged = stagedIn(prefix);
    fs.appendFileSync(path.join(inPrefix(staged, "cloudagent"), "src/commands.mjs"), "\nimport './not-in-the-package.mjs';\n");
    assert.equal(run(path.join(inPrefix(staged, "cloudagent"), "bin/cloudagent.mjs"), ["--version"], home).out.trim(), `cloudagent ${pkg.version}`);
    assert.match(place({ staged, prefix, version: pkg.version }).error ?? "it was put in", /does not answer/);
    staged = stagedIn(prefix);
    const m = path.join(inPrefix(staged, "cloudagent"), "package.json");
    fs.writeFileSync(m, JSON.stringify({ ...JSON.parse(fs.readFileSync(m, "utf8")), engines: { node: ">=99" } }));
    assert.match(place({ staged, prefix, version: pkg.version }).error ?? "it was put in", /needs Node >=99/);
    assert.ok(fs.existsSync(mark));
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("koder --version of a foldrun package beside the cloudagent one names the package that runs", unix, () => {
  const home = tmp();
  try {
    const prefix = path.join(home, "p"), koder = path.join(prefix, "bin", "koder");
    packageAt(inPrefix(prefix, "foldrun"), "foldrun", "1.2.3", { foldrun: "bin/foldrun.mjs", koder: "bin/koder.mjs" });
    link(prefix, "foldrun", { foldrun: "bin/foldrun.mjs", koder: "bin/koder.mjs" });
    assert.equal(run(koder, ["--version"], home).out.trim(), "foldrun 1.2.3", "foldrun.io's computer");
    packageAt(inPrefix(prefix, "cloudagent"), "cloudagent");
    for (const v of ["--version", "-v"]) assert.equal(run(koder, [v], home).out.trim(), `cloudagent ${pkg.version}`);
    assert.equal(run(path.join(prefix, "lib/node_modules/foldrun/bin/foldrun.mjs"), ["--version"], home).out.trim(), "foldrun 1.2.3");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("a name a person chose is printed as it is in foldrun's words too: an account called koder", unix, () => {
  const home = tmp();
  try {
    const t = twoCredentials(home);
    t.save("f", "foldrun", "koder");
    t.save("f", "foldrun", "globex");
    t.out("f", "globex");
    t.save("c", "cloudagent", "acme");
    t.save("f", "foldrun", "globex");
    const said = [t.cli("f", "use"), t.cli("f", "use", "koder")];
    for (const s of said) {
      assert.match(s, /\bkoder\b/);
      assert.doesNotMatch(s, /foldrun code|[\u0001\u0002]/);
    }
    // Printed by a command whose own output is in the brand's words, and in an error naming the saved ones.
    const file = path.join(home, "credentials.json"), j = JSON.parse(fs.readFileSync(file, "utf8"));
    j.profiles.koder.url = "http://127.0.0.1:1";
    fs.writeFileSync(file, JSON.stringify({ ...j, current: null, default: null }));
    assert.match(t.cli("f", "whoami"), /choose one with `foldrun use <name>` \([^)]*\bkoder\b[^)]*\), or run/);
    assert.match(t.cli("c", "use", "nobody"), /no saved profile called "nobody" — try .*\bkoder\b/);
    const out = t.cli("f", "logout", "--profile", "koder");
    assert.match(out, /signed out of koder \(koder ·/);
    assert.doesNotMatch(out, /[\u0001\u0002]/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the setup's last step takes the old koder package out by npm, once nothing needs it; the word koder goes on; anything in doubt stays", unix, async () => {
  const home = tmp();
  const prefix = path.join(home, "npm"), old = inPrefix(prefix, "foldrun"), bin = path.join(prefix, "bin"), H = path.join(home, "home");
  try {
    const root = packageAt(inPrefix(prefix, "cloudagent"), "cloudagent");
    link(prefix, "cloudagent", CA_BINS);
    const put = (bundle = true) => {
      fs.rmSync(old, { recursive: true, force: true });
      packageAt(old, "foldrun", "87.0.1", { foldrun: "bin/foldrun.mjs", koder: "bin/koder.mjs" });
      if (bundle) fs.writeFileSync(path.join(old, "koder-bundle.json"), JSON.stringify({ bundle: true, version: "87.0.1" }));
      for (const c of ["foldrun", "koder"]) fs.rmSync(path.join(bin, c), { force: true });
      link(prefix, "foldrun", { foldrun: "bin/foldrun.mjs" });
      link(prefix, "cloudagent", { koder: "bin/koder.mjs" }); // as place() leaves it
    };
    fs.mkdirSync(path.join(H, ".foldrun"), { recursive: true });
    fs.mkdirSync(path.join(H, ".claude"));
    const site = path.join(H, ".foldrun", "site.cloudagent.json");
    const saved = JSON.stringify({ site: "cloudagent.ir", by: "installer" });
    fs.writeFileSync(site, saved);
    const mine = { ".claude/CLAUDE.md": "mine", ".foldrun/credentials.json": "{}", ".koder/a": "mine", ".cloudagent/a": "mine", ".npmrc": `prefix=${prefix}\n` };
    for (const [f, t] of Object.entries(mine)) { fs.mkdirSync(path.dirname(path.join(H, f)), { recursive: true }); fs.writeFileSync(path.join(H, f), t); }
    const env = { PATH: `${bin}:${process.env.PATH}`, HOME: H, FOLDRUN_HOME: path.join(H, ".foldrun"), TMPDIR: home, NO_COLOR: "1", npm_config_cache: path.join(home, "cache") };
    const step = () => { const r = spawnSync(process.execPath, [path.join(root, "src/old-package.mjs")], { encoding: "utf8", env, cwd: home }); assert.equal(r.status, 0, r.stderr); return (r.stdout + r.stderr).trim(); };
    const stays = (why: RegExp) => { const o = step(); assert.match(o, why); assert.doesNotMatch(o, /Removed/); assert.ok(fs.existsSync(path.join(old, "package.json"))); assert.ok(fs.existsSync(path.join(bin, "foldrun"))); };

    // npm's own foldrun is foldrun.io's; a computer that is not CloudAgent's is not looked at.
    put(false); assert.equal(step(), ""); assert.ok(fs.existsSync(old));
    put(); fs.rmSync(site); assert.equal(step(), ""); assert.ok(fs.existsSync(old)); fs.writeFileSync(site, saved);
    // Settings that start it: its path, or the foldrun command that goes with it (a person's own entry is not renamed).
    const servers = path.join(H, ".claude.json");
    for (const s of [{ command: "node", args: [path.join(old, "bin/foldrun.mjs"), "mcp"] }, { command: "foldrun", args: ["mcp", "--mine"] }, { command: "cmd", args: ["/c", "foldrun", "mcp", "--mine"] }]) {
      fs.writeFileSync(servers, JSON.stringify({ mcpServers: { mine: s } }));
      stays(/was left where it is \(.*\): .*\.claude\.json still starts it/);
    }
    // One that is there and cannot be read may start it too (root reads every file).
    if (process.getuid?.() !== 0) {
      fs.writeFileSync(servers, "{}"); fs.chmodSync(servers, 0);
      stays(/\.claude\.json still starts it, or could not be read/); fs.chmodSync(servers, 0o600);
    }
    // One of ours is given its new name first, and does not hold it.
    fs.writeFileSync(servers, JSON.stringify({ projects: { "/x/foldrun": {} }, mcpServers: { koder: { command: process.execPath, args: [path.join(old, "bin/koder.mjs"), "mcp"] } } }));
    // A session that runs from it is not stopped.
    const open = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)", path.join(old, "bin/koder.mjs")], { stdio: "ignore" });
    await once(open, "spawn");
    try { stays(/still open\. Close it and run this setup again/); assert.equal(open.exitCode, null); } finally { open.kill("SIGKILL"); await once(open, "exit"); }
    // cloudagent has to answer.
    const main = path.join(root, "bin/cloudagent.mjs"), was = fs.readFileSync(main);
    fs.writeFileSync(main, "process.exit(1)"); stays(/cloudagent does not answer/); fs.writeFileSync(main, was);

    assert.match(step(), /^Removed the old koder package 87\.0\.1 \(.*\/node_modules\/foldrun\)\. The word koder still starts cloudagent\.$/);
    assert.ok(!fs.existsSync(old));
    assert.throws(() => fs.lstatSync(path.join(bin, "foldrun")));
    for (const c of ["cloudagent", "koder"]) assert.equal(spawnSync(path.join(bin, c), ["--version"], { encoding: "utf8", env: { ...env, FOLDRUN_NO_AUTO_UPDATE: "1" } }).stdout.trim(), `cloudagent ${pkg.version}`, c);
    assert.match(fs.readFileSync(servers, "utf8"), /cloudagent\/bin\/cloudagent\.mjs/);
    for (const [f, t] of Object.entries(mine)) assert.equal(fs.readFileSync(path.join(H, f), "utf8"), t, f);
    assert.equal(step(), "", "again: nothing more");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
