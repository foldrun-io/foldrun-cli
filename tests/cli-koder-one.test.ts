// `koder` is the one program for foldrun and CloudAgent (owner, 4 Dec 2026;
// foldrun-infra/docs/cloudagent-koder-plan.md §2–3): alone it is the coding
// agent, `koder <verb>` every platform verb; `foldrun` is a one-release shim
// that says so; and the site (foldrun.io / cloudagent.ir) is found without a
// question, never sending a credential anywhere routes.mjs does not list.
//
//   node --test tests/cli-koder-one.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PLATFORM_VERBS, koderArgs, asKoder } from "../src/koder-args.mjs";
import { BRAND_APIS } from "../src/routes.mjs";
import { resolveSite, guessSite, readSavedSite, saveSite, envSite, envSiteUrl, brandFromServer, brandOfUrl, shownBrand, platformOf } from "../src/site.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const tmp = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const baseEnv = (extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => {
  // A home of its own: the person's saved site (~/.foldrun/site.json, written by a sign-in) must not pick the brand here.
  const e: NodeJS.ProcessEnv = { ...process.env, FOLDRUN_HOME: tmp("koder-home-"), FOLDRUN_NO_AUTO_UPDATE: "1", NO_COLOR: "1", FOLDRUN_URL: "", FOLDRUN_TOKEN: "", KODER_SITE: "" };
  delete e.FOLDRUN_FORCE_TTY;
  return { ...e, ...extra };
};
const bin = (name: string, args: string[], o: { cwd?: string; env?: NodeJS.ProcessEnv } = {}) =>
  spawnSync((process.env.KODER_RUNTIME || process.execPath), [path.join(ROOT, "bin", name), ...args], { encoding: "utf8", cwd: o.cwd, env: o.env ?? baseEnv() });

// ------------------------------------------------------------- the verbs

test("every verb run() takes is a koder verb, and no other word is", () => {
  const src = fs.readFileSync(path.join(ROOT, "src/commands.mjs"), "utf8");
  const at = src.indexOf("export async function run(command, positional, flags, workspace, layout)");
  const body = src.slice(at, src.indexOf("\n}\n", at));
  // Top-level cases only: four spaces in, as run()'s switch is written.
  const cases = new Set([...body.matchAll(/^ {4}case "([a-z0-9-]+)":/gm)].map((m) => m[1]));
  assert.ok(cases.has("deploy") && cases.has("code") && cases.size > 80, `read ${cases.size} cases`);
  const terminology = ["account", "accounts", "organization", "profiles", "project", "projects", "team", "workspace", "workspaces"];
  assert.deepEqual(terminology.filter((verb) => cases.has(verb)), ["organization", "profiles", "project", "projects"]);
  const want = new Set([...cases, "update", "help"]);
  assert.deepEqual([...PLATFORM_VERBS].sort(), [...want].sort());
});

test("koder's words: nothing, a flag or a folder is the agent; a verb is the verb", () => {
  const none = () => false;
  assert.deepEqual(koderArgs([], none), { argv: ["code"], note: null });
  assert.deepEqual(koderArgs(["-p", "fix it"], none).argv, ["code", "-p", "fix it"]);
  assert.deepEqual(koderArgs(["--local"], none).argv, ["code", "--local"]);
  assert.deepEqual(koderArgs(["src"], none).argv, ["code", "src"]);
  assert.deepEqual(koderArgs(["./docs"], () => true).argv, ["code", "./docs"]);
  assert.deepEqual(koderArgs(["deploy", "--yes"], none), { argv: ["deploy", "--yes"], note: null });
  assert.deepEqual(koderArgs(["code", "-p", "x"], none).argv, ["code", "-p", "x"]);
  assert.deepEqual(koderArgs(["--help"], none).argv, ["--help"]);
  // A folder named like a verb: the verb, and a note saying how to reach the folder.
  const docs = koderArgs(["docs"], (w) => w === "docs");
  assert.deepEqual(docs.argv, ["docs"]);
  assert.match(String(docs.note), /koder \.\/docs/);
});

test("help text a person reads says koder for real verbs only", () => {
  assert.equal(asKoder("foldrun deploy [dir]"), "koder deploy [dir]");
  assert.equal(asKoder("foldrun code [dir] -p"), "koder [dir] -p");
  assert.equal(asKoder("a foldrun code conversation"), "a koder conversation");
  assert.equal(asKoder("foldrun's models and foldrun.io"), "foldrun's models and foldrun.io");
  assert.equal(asKoder("use foldrun --provider x"), "use foldrun --provider x");
  assert.equal(asKoder("the foldrun platform"), "the foldrun platform");
});

test("koder <verb> runs the verb, as foldrun <verb> did", () => {
  const d = tmp("koder-one-");
  try {
    fs.writeFileSync(path.join(d, "AGENTS.md"), "# account\n");
    const a = bin("koder.mjs", ["check"], { cwd: d });
    const b = bin("foldrun.mjs", ["check"], { cwd: d });
    assert.equal(a.status, b.status, a.stderr);
    assert.equal(a.stdout, b.stdout);
    // On foldrun's computer the old command says foldrun; on CloudAgent's, until the cloudagent package comes, koder.
    assert.equal(bin("koder.mjs", ["deploy", "--help"]).stdout, bin("foldrun.mjs", ["deploy", "--help"]).stdout);
    const h = bin("koder.mjs", ["deploy", "--help"], { env: baseEnv({ KODER_SITE: "cloudagent.ir" }) });
    assert.equal(h.status, 0);
    assert.match(h.stdout, /^\s*koder deploy \[dir\]/m);
    assert.doesNotMatch(h.stdout, /foldrun deploy/);
    assert.match(h.stdout, /`koder --help` for everything/);
    // foldrun's own help is as it was.
    assert.match(bin("foldrun.mjs", ["deploy", "--help"]).stdout, /^\s*foldrun deploy \[dir\]/m);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("koder --help leads with the agent, then every verb as koder", () => {
  assert.equal(bin("koder.mjs", ["--help"]).stdout, bin("foldrun.mjs", ["--help"]).stdout, "foldrun's computer");
  const r = bin("koder.mjs", ["--help"], { env: baseEnv({ KODER_SITE: "cloudagent.ir" }) });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^koder — the coding agent/);
  assert.match(r.stdout, /^\s*koder login\b/m);
  assert.match(r.stdout, /^\s*koder \[dir\] -p "<task>"/m);
  assert.doesNotMatch(r.stdout, /the short name for foldrun code/);
  assert.equal(r.stdout.match(/^\s*foldrun [a-z]/gm), null, "no line starts with foldrun <verb>");
});

test("koder with no verb is the coding agent: a missing folder fails as foldrun code does", () => {
  const a = bin("koder.mjs", ["/no/such/folder/for/koder"]);
  const b = bin("foldrun.mjs", ["code", "/no/such/folder/for/koder"]);
  assert.notEqual(a.status, 0);
  assert.equal(a.status, b.status);
  assert.equal(a.stderr.replace(/\s+/g, " "), b.stderr.replace(/\s+/g, " "));
});

// ------------------------------------------------------------- foldrun stays foldrun

test("foldrun never tells a foldrun person it is now koder (owner, 15 Dec 2026) — and runs the same thing", () => {
  const tty = baseEnv({ FOLDRUN_FORCE_TTY: "1" });
  const f = bin("foldrun.mjs", ["help", "deploy"], { env: tty });
  assert.equal(f.status, 0);
  assert.doesNotMatch(f.stderr, /now called koder|goes in a coming release/);
  assert.match(f.stdout, /foldrun deploy \[dir\]/);
  assert.doesNotMatch(bin("koder.mjs", ["help", "deploy"], { env: tty }).stderr, /now called koder/);
  const v = bin("foldrun.mjs", ["--version"], { env: tty });
  assert.equal(v.stdout.trim(), `foldrun ${pkg.version}`);
  assert.equal(v.stderr, "");
});

test("koder --version is foldrun's, and the staged version's when one runs", () => {
  assert.equal(bin("koder.mjs", ["--version"]).stdout.trim(), `foldrun ${pkg.version}`);
  assert.equal(bin("koder.mjs", ["--version"], { env: baseEnv({ KODER_SITE: "cloudagent.ir" }) }).stdout.trim(), `koder (CloudAgent) ${pkg.version}`);
});

/** A global install (npm-shaped, version 1.0.0) whose own koder is `koder` before this release (it put
 *  "code" in front of every word), and THIS tree staged beside it as 2.0.0 — what a tester who had
 *  foldrun installed gets from the auto-update. */
function legacyInstallWithThisStaged(o: { oldKoder?: boolean; dropVerb?: string } = { oldKoder: true }) {
  const d = tmp("koder-legacy-");
  const real = (p: string) => fs.realpathSync(p);
  const installed = path.join(d, "lib", "node_modules", "foldrun");
  fs.mkdirSync(installed, { recursive: true });
  for (const dir of ["bin", "src"]) fs.cpSync(path.join(ROOT, dir), path.join(installed, dir), { recursive: true });
  fs.writeFileSync(path.join(installed, "package.json"), JSON.stringify({ ...pkg, version: "1.0.0" }));
  fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(installed, "node_modules"), "junction");
  // A launcher of this release whose verb list lacks one a later release added.
  if (o.dropVerb) {
    const f = path.join(installed, "src", "koder-args.mjs");
    fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace(` "${o.dropVerb}",`, ""));
  }
  // The launchers every release before this one shipped: foldrun.mjs said nothing about who it is…
  if (o.oldKoder) {
    const f = path.join(installed, "bin", "foldrun.mjs");
    const text = fs.readFileSync(f, "utf8");
    const mark = 'if (!handedOverFrom) /** @type {any} */ (globalThis)[ENTRY] ??= "foldrun";';
    assert.ok(text.includes(mark));
    fs.writeFileSync(f, text.replace(mark, ""));
  }
  // …and koder put "code" in front of every word.
  if (o.oldKoder) fs.writeFileSync(
    path.join(installed, "bin", "koder.mjs"),
    `#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
process.argv = [process.argv[0], path.join(HERE, "foldrun.mjs"), "code", ...args];
await import(pathToFileURL(path.join(HERE, "foldrun.mjs")).href);
`,
  );
  const home = path.join(d, "home");
  const id = crypto.createHash("sha256").update(real(installed)).digest("hex").slice(0, 16);
  const versions = path.join(home, "updates", id, "versions");
  const staged = path.join(versions, "2.0.0", "node_modules", "foldrun");
  fs.mkdirSync(staged, { recursive: true });
  for (const dir of ["bin", "src"]) fs.cpSync(path.join(ROOT, dir), path.join(staged, dir), { recursive: true });
  fs.writeFileSync(path.join(staged, "package.json"), JSON.stringify({ ...pkg, version: "2.0.0" }));
  fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(staged, "node_modules"), "junction");
  fs.writeFileSync(path.join(versions, "active.json"), JSON.stringify({ for: real(installed), version: "2.0.0" }));
  const env = baseEnv({ FOLDRUN_HOME: home });
  delete env.FOLDRUN_NO_AUTO_UPDATE;
  return { d, installed, env };
}

test("an older install's koder, updated to this release: a verb is never run from its words, it says how to renew (self-update across the rename)", () => {
  const { d, installed, env } = legacyInstallWithThisStaged();
  try {
    const work = path.join(d, "work");
    fs.mkdirSync(work);
    fs.writeFileSync(path.join(work, "AGENTS.md"), "# account\n");
    // Its words are "code check" either way (old koder check, or foldrun code check): nothing runs, both ways out are named.
    for (const _ of ["/usr/local/bin/koder", "/usr/local/bin/foldrun", undefined]) {
      const e: NodeJS.ProcessEnv = { ...env, _ };
      if (_ === undefined) delete e._;
      const old = spawnSync((process.env.KODER_RUNTIME || process.execPath), [path.join(installed, "bin", "koder.mjs"), "check", "--json"], { encoding: "utf8", cwd: work, env: e });
      assert.equal(old.status, 2, old.stderr);
      assert.equal(old.stdout, "");
      assert.match(old.stderr, /npm i -g foldrun@latest — then foldrun check …/);
      assert.doesNotMatch(old.stderr, /--json/, "what followed the verb is never echoed");
    }
    // Its foldrun reaches the same release, and that release names itself.
    const v = spawnSync((process.env.KODER_RUNTIME || process.execPath), [path.join(installed, "bin", "foldrun.mjs"), "--version"], { encoding: "utf8", env });
    assert.equal(v.stdout.trim(), "foldrun 2.0.0");
    // Its foldrun's verbs run as ever.
    const f = spawnSync((process.env.KODER_RUNTIME || process.execPath), [path.join(installed, "bin", "foldrun.mjs"), "check"], { encoding: "utf8", cwd: work, env });
    const now = bin("foldrun.mjs", ["check"], { cwd: work });
    assert.equal(f.status, now.status, f.stderr);
    assert.equal(f.stdout, now.stdout);
    // A folder of that name here is still the folder (the old koder's meaning).
    fs.mkdirSync(path.join(work, "check"));
    const folder = spawnSync((process.env.KODER_RUNTIME || process.execPath), [path.join(installed, "bin", "koder.mjs"), "check", "--help"], { encoding: "utf8", cwd: work, env: { ...env, _: "/usr/local/bin/koder" } });
    assert.match(folder.stdout, /^\s*foldrun code \[dir\]/m);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("an older install's koder: `koder --help` is still everything, `koder code <dir>` still the agent (Codex)", () => {
  const { d, installed, env } = legacyInstallWithThisStaged();
  try {
    const h = spawnSync((process.env.KODER_RUNTIME || process.execPath), [path.join(installed, "bin", "koder.mjs"), "--help"], { encoding: "utf8", cwd: d, env: { ...env, _: "/usr/local/bin/koder" } });
    assert.match(h.stdout, /^foldrun — agents are just folders/);
    assert.match(h.stdout, /^\s*foldrun init \[dir\]/m);
    // `foldrun code logout` and `koder logout` arrive as the same words: never a sign-out, whatever `$_` says
    // (a child inherits it — Codex), and with no `$_` at all.
    for (const _ of ["/usr/local/bin/foldrun", "/usr/local/bin/koder", undefined]) {
      const e: NodeJS.ProcessEnv = { ...env, _ };
      if (_ === undefined) delete e._;
      const g = spawnSync((process.env.KODER_RUNTIME || process.execPath), [path.join(installed, "bin", "foldrun.mjs"), "code", "logout", "--help"], { encoding: "utf8", cwd: d, env: e });
      assert.equal(g.status, 2, g.stderr);
      assert.doesNotMatch(g.stdout, /logout/);
      assert.match(g.stderr, /logout is not a folder here/);
    }
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("this release's foldrun, handing over to a newer one, keeps `foldrun code <word>` a folder (Codex)", () => {
  const { d, installed, env } = legacyInstallWithThisStaged({ oldKoder: false });
  try {
    const r = spawnSync((process.env.KODER_RUNTIME || process.execPath), [path.join(installed, "bin", "foldrun.mjs"), "code", "logout", "--help"], { encoding: "utf8", cwd: d, env });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /foldrun code \[dir\]/);
    assert.doesNotMatch(r.stdout, /foldrun logout/);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

test("an installed koder whose verb list is older still runs a verb the newer staged release knows (Codex)", () => {
  const { d, installed, env } = legacyInstallWithThisStaged({ oldKoder: false, dropVerb: "check" });
  try {
    const work = path.join(d, "work");
    fs.mkdirSync(work);
    fs.writeFileSync(path.join(work, "AGENTS.md"), "# account\n");
    const k = spawnSync((process.env.KODER_RUNTIME || process.execPath), [path.join(installed, "bin", "koder.mjs"), "check"], { encoding: "utf8", cwd: work, env });
    const now = bin("foldrun.mjs", ["check"], { cwd: work });
    assert.equal(k.status, now.status, k.stderr);
    assert.equal(k.stdout, now.stdout);
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------- the site

const open = { foldrun: ["https://api.foldrun.io"], cloudagent: ["https://api.cloudagent.test"] };

test("cloudagent.ir's API is named (plan §4); the guess asks the network only once, and only who answers", async () => {
  assert.deepEqual([...BRAND_APIS.cloudagent], ["https://api.cloudagent.ir"]);
  assert.equal(platformOf("cloudagent"), "https://api.cloudagent.ir");
  const asked: string[] = [];
  const g = await guessSite({ probe: async (o: string) => (asked.push(o), true), hints: { tz: "Asia/Tehran", langs: ["fa_IR.UTF-8"] } });
  // foldrun.io answered, so CloudAgent's address is not asked; the Tehran clock decides.
  assert.equal(g.brand, "cloudagent");
  assert.deepEqual(asked, ["https://api.foldrun.io"]);
});

test("the guess: foldrun.io down and CloudAgent up, a Tehran clock or a Persian system → CloudAgent; else foldrun", async () => {
  const none = { tz: "Australia/Sydney", langs: ["en_AU.UTF-8"] };
  const up = (list: string[]) => async (o: string) => list.includes(o);
  assert.equal((await guessSite({ apis: open, probe: up(["https://api.cloudagent.test"]), hints: none })).brand, "cloudagent");
  assert.equal((await guessSite({ apis: open, probe: up([]), hints: none })).brand, "foldrun");
  assert.equal((await guessSite({ apis: open, probe: up(["https://api.foldrun.io", "https://api.cloudagent.test"]), hints: none })).brand, "foldrun");
  assert.equal((await guessSite({ apis: open, probe: up(["https://api.foldrun.io"]), hints: { tz: "Asia/Tehran", langs: [] } })).brand, "cloudagent");
  assert.equal((await guessSite({ apis: open, probe: up(["https://api.foldrun.io"]), hints: { tz: "UTC", langs: ["fa_IR.UTF-8"] } })).brand, "cloudagent");
  assert.equal((await guessSite({ apis: open, probe: up(["https://api.foldrun.io"]), hints: { tz: "UTC", langs: ["fr_FR", "en"] } })).brand, "foldrun");
});

test("the order: KODER_SITE, then the saved site, then the package; koder from before the split still guesses; a closed brand lands on foldrun", async () => {
  const home = tmp("koder-site-");
  try {
    const env = { FOLDRUN_HOME: home } as NodeJS.ProcessEnv;
    const guesser = async () => ({ brand: "cloudagent" as const, why: "test" });
    assert.deepEqual(await resolveSite({ env, apis: open, guesser }), { brand: "foldrun", by: "package" });
    const entry = Symbol.for("foldrun.entry"), g = globalThis as any, was = g[entry];
    g[entry] = "koder";
    try {
      assert.deepEqual(await resolveSite({ env, apis: open, guesser }), { brand: "cloudagent", by: "guess", why: "test" });
    } finally {
      g[entry] = was;
    }
    assert.equal(readSavedSite(env), null);
    assert.ok(saveSite("foldrun", "installer", env));
    assert.equal(fs.statSync(path.join(home, "site.json")).mode & 0o777, 0o600);
    assert.deepEqual(await resolveSite({ env, apis: open, guesser }), { brand: "foldrun", by: "saved", why: "saved by the installer" });
    assert.equal((await resolveSite({ env: { ...env, KODER_SITE: "cloudagent.ir" }, apis: open, guesser })).brand, "cloudagent");
    // A brand that is not open (no API address): asked for, not used.
    assert.deepEqual(await resolveSite({ env: { ...env, KODER_SITE: "cloudagent.ir" }, apis: { foldrun: ["https://api.foldrun.io"], cloudagent: [] } }), { brand: "foldrun", by: "KODER_SITE", wanted: "cloudagent" });
    // Open since 6 Dec 2026 (api.cloudagent.ir): used; whether it is live is the sign-in's question (brandLive).
    assert.deepEqual(await resolveSite({ env: { ...env, KODER_SITE: "cloudagent.ir" } }), { brand: "cloudagent", by: "KODER_SITE" });
    assert.throws(() => envSite({ KODER_SITE: "example.com" }), /FOLDRUN_SITE="example.com" is not a site foldrun code knows — foldrun.io or cloudagent.ir/);
    assert.equal(envSiteUrl({ KODER_SITE: "foldrun.io" }), "https://dash.foldrun.io");
    assert.equal(envSiteUrl({}), undefined);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the installer writes the saved site koder reads", { skip: process.platform === "win32" }, async () => {
  const home = tmp("koder-install-");
  try {
    const r = spawnSync("sh", [path.join(ROOT, "scripts/install.sh"), "--site", "cloudagent.ir", "--no-install"], { encoding: "utf8", env: { ...process.env, FOLDRUN_HOME: home } });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readSavedSite({ FOLDRUN_HOME: home })?.brand, "cloudagent");
    assert.equal(readSavedSite({ FOLDRUN_HOME: home })?.by, "installer");
    const bad = spawnSync("sh", [path.join(ROOT, "scripts/install.sh"), "--site", "example.com", "--no-install"], { encoding: "utf8", env: { ...process.env, FOLDRUN_HOME: home } });
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /foldrun\.io and cloudagent\.ir/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("a key signed in at a brand's own address never moves to an address the CLI does not list (Codex)", async () => {
  const { keyMayMove } = await import("../src/site.mjs");
  assert.equal(keyMayMove("https://dash.foldrun.io", "https://api.foldrun.io"), true);
  assert.equal(keyMayMove("https://dash.foldrun.io", "https://api.evil.example"), false);
  assert.equal(keyMayMove("https://api.foldrun.io", "https://dash.foldrun.io"), true);
  // Dev and self-hosted: the existing two-way check decides, as before.
  assert.equal(keyMayMove("https://dash.foldrun.dev", "https://api.foldrun.dev"), true);
  assert.equal(keyMayMove("http://127.0.0.1:9", "http://127.0.0.1:10"), true);
});

test("the installer leaves the mode of a folder that is already there (Codex)", { skip: process.platform === "win32" }, () => {
  const home = tmp("koder-install-mode-");
  try {
    fs.chmodSync(home, 0o755);
    const r = spawnSync("sh", [path.join(ROOT, "scripts/install.sh"), "--no-install"], { encoding: "utf8", env: { ...process.env, FOLDRUN_HOME: home, KODER_SITE: "" } });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.statSync(home).mode & 0o777, 0o755);
    assert.equal(fs.statSync(path.join(home, "site.json")).mode & 0o777, 0o600);
    // One it makes is private.
    const made = path.join(home, "new");
    spawnSync("sh", [path.join(ROOT, "scripts/install.sh"), "--no-install"], { encoding: "utf8", env: { ...process.env, FOLDRUN_HOME: made, KODER_SITE: "" } });
    assert.equal(fs.statSync(made).mode & 0o777, 0o700);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the server's word about the home brand, read when it is there", () => {
  assert.equal(brandFromServer({ brand: "cloudagent" }), "cloudagent");
  assert.equal(brandFromServer({ team: { brand: "cloudagent.ir" } }), "cloudagent");
  assert.equal(brandFromServer({ homeBrand: "foldrun" }), "foldrun");
  assert.equal(brandFromServer({ brand: "evil.example" }), null);
  assert.equal(brandFromServer(null), null);
  assert.equal(brandOfUrl("https://dash.foldrun.io"), "foldrun");
  assert.equal(brandOfUrl("https://d3c69doqudkyqv.cloudfront.net"), "foldrun");
  assert.equal(brandOfUrl("https://api.foldrun.dev"), null);
  assert.equal(shownBrand("https://api.foldrun.dev", "cloudagent").name, "CloudAgent");
  assert.equal(shownBrand("https://api.foldrun.io", undefined).site, "foldrun.io");
});

test("a bad KODER_SITE is refused by name, not guessed around", () => {
  const r = bin("koder.mjs", ["whoami"], { env: baseEnv({ KODER_SITE: "example.com", FOLDRUN_HOME: tmp("koder-bad-") }) });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /FOLDRUN_SITE="example.com" is not a site foldrun code knows/);
});

/** A platform that answers /v1/me, naming a home brand. */
function fakePlatform(brand: string | undefined) {
  const seen: string[] = [];
  return new Promise<{ url: string; close: () => void; seen: string[] }>((resolve) => {
    const server = http.createServer((req, res) => {
      seen.push(String(req.headers.authorization ?? ""));
      res.setHeader("content-type", "application/json");
      if (!req.url?.startsWith("/v1/cli/login") && req.headers.authorization !== "Bearer key_ca") {
        res.writeHead(401);
        res.end("{}");
        return;
      }
      if (req.url === "/v1/cli/login" && req.method === "POST") {
        res.end(JSON.stringify({ id: "L1", code: "ABCD", verifyUrl: "http://127.0.0.1/verify", interval: 1, expiresAt: new Date(Date.now() + 60_000).toISOString() }));
        return;
      }
      if (req.url === "/v1/cli/login/L1") {
        res.end(JSON.stringify({ status: "approved", token: "key_ca", email: "a@acme.test", account: "acme", role: "admin" }));
        return;
      }
      if (req.url?.startsWith("/v1/me")) {
        res.end(JSON.stringify({ account: "acme", role: "admin", workspaces: null, actor: { kind: "user", id: "u", email: "a@acme.test" }, ...(brand ? { brand } : {}) }));
        return;
      }
      res.writeHead(404);
      res.end("{}");
    });
    server.listen(0, "127.0.0.1", () => resolve({ url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, close: () => server.close(), seen }));
  });
}

const spawnCli = (args: string[], env: NodeJS.ProcessEnv, runtimeArgs: string[] = []) =>
  new Promise<{ code: number; out: string }>((resolve) => {
    const child = spawn((process.env.KODER_RUNTIME || process.execPath), [...runtimeArgs, path.join(ROOT, "bin", "koder.mjs"), ...args], { env });
    let out = "";
    child.stdout.on("data", (b) => (out += b));
    child.stderr.on("data", (b) => (out += b));
    child.on("exit", (code) => resolve({ code: code ?? 1, out }));
  });

test("koder login keeps the team's home brand the platform names, and saves the site", async () => {
  const p = await fakePlatform("cloudagent");
  const home = tmp("koder-login-");
  try {
    const r = await spawnCli(["login", "--url", p.url, "--token", "key_ca"], baseEnv({ FOLDRUN_HOME: home }));
    assert.equal(r.code, 0, r.out);
    const creds = JSON.parse(fs.readFileSync(path.join(home, "credentials.json"), "utf8"));
    assert.equal(Object.values<any>(creds.profiles)[0].brand, "cloudagent");
    assert.equal(readSavedSite({ FOLDRUN_HOME: home })?.brand, "cloudagent");
    assert.equal(readSavedSite({ FOLDRUN_HOME: home })?.by, "sign-in");
  } finally {
    p.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
  // A platform that says nothing (dev, self-hosted, today's): no brand kept, no site written.
  const q = await fakePlatform(undefined);
  const home2 = tmp("koder-login-");
  try {
    const r = await spawnCli(["login", "--url", q.url, "--token", "key_ca"], baseEnv({ FOLDRUN_HOME: home2 }));
    assert.equal(r.code, 0, r.out);
    const creds = JSON.parse(fs.readFileSync(path.join(home2, "credentials.json"), "utf8"));
    assert.equal(Object.values<any>(creds.profiles)[0].brand, undefined);
    assert.equal(readSavedSite({ FOLDRUN_HOME: home2 }), null);
  } finally {
    q.close();
    fs.rmSync(home2, { recursive: true, force: true });
  }
});

test("a browser sign-in keeps a home brand named only by /v1/me on the profile (Codex)", async () => {
  const p = await fakePlatform("cloudagent");
  const home = tmp("koder-login-");
  try {
    const r = await spawnCli(["login", "--url", p.url, "--no-browser"], baseEnv({ FOLDRUN_HOME: home }));
    assert.equal(r.code, 0, r.out);
    const creds = JSON.parse(fs.readFileSync(path.join(home, "credentials.json"), "utf8"));
    assert.equal(Object.values<any>(creds.profiles)[0].brand, "cloudagent");
  } finally {
    p.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("KODER_SITE never changes which signed-in account a command acts as (Codex)", async () => {
  const p = await fakePlatform(undefined);
  const home = tmp("koder-site-acct-");
  try {
    assert.equal((await spawnCli(["login", "--url", p.url, "--token", "key_ca"], baseEnv({ FOLDRUN_HOME: home }))).code, 0);
    const r = await spawnCli(["whoami"], baseEnv({ FOLDRUN_HOME: home, KODER_SITE: "foldrun.io", FOLDRUN_TIMEOUT: "3" }));
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, new RegExp(`platform\\s+${p.url.replace(/[.]/g, "\\.")}`));
  } finally {
    p.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("a key from outside with KODER_SITE goes to that site, never the saved profile's platform (Codex)", async () => {
  const p = await fakePlatform(undefined);
  const home = tmp("koder-site-key-");
  try {
    assert.equal((await spawnCli(["login", "--url", p.url, "--token", "key_ca"], baseEnv({ FOLDRUN_HOME: home }))).code, 0);
    // The child's fetch is replaced: every request is written down and answered here, nothing leaves. Node preloads it
    // from NODE_OPTIONS; another runtime (KODER_RUNTIME: Bun reads no --import from NODE_OPTIONS) is given it as
    // `--import <path>` on its command line, which a path with a space survives.
    const log = path.join(home, "fetches.jsonl");
    const pre = path.join(home, "no-network.mjs");
    fs.writeFileSync(pre, `import fs from "node:fs";
globalThis.fetch = async (input, init = {}) => {
  const url = String(input instanceof Request ? input.url : input);
  const h = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined));
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ url, auth: h.get("authorization") }) + "\\n");
  return new Response(JSON.stringify({ error: "no" }), { status: 401, headers: { "content-type": "application/json" } });
};
`);
    const r = await spawnCli(["whoami"], baseEnv({ FOLDRUN_HOME: home, KODER_SITE: "foldrun.io", FOLDRUN_TOKEN: "key_other", FOLDRUN_TIMEOUT: "2", NODE_OPTIONS: `--import=${pathToFileURL(pre).href}` }), process.env.KODER_RUNTIME ? ["--import", pre] : []);
    assert.notEqual(r.code, 0);
    const calls = fs.readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const sent = calls.filter((c) => c.auth === "Bearer key_other");
    assert.ok(sent.length > 0, JSON.stringify(calls));
    for (const c of sent) assert.equal(new URL(c.url).origin, "https://dash.foldrun.io", "the outside key went to the site");
    assert.equal(p.seen.includes("Bearer key_other"), false, "the saved profile's platform got the outside key");
  } finally {
    p.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});
