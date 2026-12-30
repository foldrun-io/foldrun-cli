// The CLI keeps itself current: which releases it takes, when it looks,
// that it installs beside the running copy and hands over at the next start,
// what it says after, and the way back.
import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { updateKind, skipReason, announcement, checkAndUpdate, stagedUpdate, readState, activeBin, versionsDir, installDir, stateFile, CHECK_EVERY_MS, HANDED_OVER, autoUpdateSetting, setAutoUpdate, pruneAtStart, sweepTrash, takeLock, holdVersionOf, selectStaged, runsOnBun, notOnBun, installedRunsHere, failedFix, backgroundCheck, nodeFits, nodeTooOld, UNREADABLE, startsHere, sameNode, readsNode } from "../src/self-update.mjs";

test("updateKind: a newer minor or patch installs, a newer major is only announced, nothing else", () => {
  assert.equal(updateKind("27.2.0", "27.1.0"), "install");
  assert.equal(updateKind("27.1.1", "27.1.0"), "install");
  assert.equal(updateKind("28.0.0", "27.9.9"), "notice");
  assert.equal(updateKind("27.1.0", "27.1.0"), null);
  assert.equal(updateKind("27.0.9", "27.1.0"), null);
  assert.equal(updateKind("27.2.0-rc.1", "27.1.0"), null, "a stable install never takes a pre-release");
  assert.equal(updateKind("27.2.0", "27.2.0-rc.1"), "install");
  for (const junk of ["", "latest", "27.2", "27.2.0\x1b[2J", "27.2.0 && rm -rf /", null]) assert.equal(updateKind(junk as any, "27.1.0"), null, String(junk));
});

// A launcher of the tests' own (Codex r4): the update reads its package.json, so a foldrun installed on the host
// must not decide what these tests see. No engines and no Node check, as a launcher before both.
const npmCopy = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-launcher-")), "lib", "node_modules", "foldrun");
fs.mkdirSync(npmCopy, { recursive: true });
fs.writeFileSync(path.join(npmCopy, "package.json"), JSON.stringify({ name: "foldrun", version: "27.1.0" }));

test("skipReason: off, CI, no terminal, a git checkout, already checked today; else it looks", () => {
  // A home of its own: the person's auto-update setting is read from it (FOL-335).
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-skip-"));
  const base = { env: { FOLDRUN_HOME: home } as NodeJS.ProcessEnv, tty: true, now: Date.parse("2026-11-20T10:00:00Z"), state: {}, pkgRoot: npmCopy };
  assert.equal(skipReason(base), null);
  assert.equal(skipReason({ ...base, env: { FOLDRUN_HOME: home, FOLDRUN_NO_AUTO_UPDATE: "1" } }), "turned off");
  assert.equal(skipReason({ ...base, env: { FOLDRUN_HOME: home, CI: "true" } }), "CI");
  assert.equal(skipReason({ ...base, env: { FOLDRUN_HOME: home, CI: "false" } }), null);
  // Turned off by the person (foldrun update --auto off, /update auto off): no daily check; on again, it looks.
  setAutoUpdate(false, base.env);
  assert.equal(skipReason(base), "turned off (foldrun update --auto on)");
  assert.deepEqual(autoUpdateSetting(base.env), { on: false, by: "setting" });
  assert.deepEqual(autoUpdateSetting({ ...base.env, FOLDRUN_NO_AUTO_UPDATE: "1" }), { on: false, by: "env" });
  setAutoUpdate(true, base.env);
  assert.equal(skipReason(base), null);
  assert.deepEqual(autoUpdateSetting(base.env), { on: true, by: "setting" });
  assert.equal(skipReason({ ...base, tty: false }), "no terminal");
  assert.equal(skipReason({ ...base, pkgRoot: path.join(path.sep, "src", "foldrun-cli") }), "not an npm install");
  assert.equal(skipReason({ ...base, state: { checkedAt: new Date(base.now - 60_000).toISOString() } }), "checked today");
  assert.equal(skipReason({ ...base, state: { checkedAt: new Date(base.now - CHECK_EVERY_MS - 1).toISOString() } }), null);
  assert.equal(skipReason({ ...base, state: { checkedAt: new Date(base.now + 3_600_000).toISOString() } }), null, "a clock set back does not stop it for good");
});

/** A fake npm (FOLDRUN_NPM, a Node script): `view` answers LATEST;
 *  `install --prefix DIR foldrun@V` puts a foldrun there whose --version
 *  says V (or `lie`), or fails with `installExit`. */
function fakeNpm(latest: string, opts: { installExit?: number; viewExit?: number; lie?: string; broken?: "import" | "export"; marked?: boolean; node?: string } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fake-npm-"));
  const log = path.join(dir, "calls.log");
  const npm = path.join(dir, "npm");
  fs.writeFileSync(
    npm,
    `#!${process.execPath}
const fs = require("fs"), path = require("path");
const a = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log)}, a.join(" ") + "\\t" + process.cwd() + "\\n");
if (a[0] === "view") { if (${opts.viewExit ?? 0}) { console.error("npm ERR! network"); process.exit(${opts.viewExit ?? 0}); } console.log(${JSON.stringify(latest)}); process.exit(0); }
if (a[0] === "install") {
  if (${opts.installExit ?? 0}) { console.error("npm ERR! EACCES: permission denied"); process.exit(${opts.installExit ?? 0}); }
  const prefix = a[a.indexOf("--prefix") + 1];
  const v = a.find((x) => x.startsWith("foldrun@")).slice(8);
  const bin = path.join(prefix, "node_modules", "foldrun", "bin");
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, "foldrun.mjs"), "console.log(" + JSON.stringify("foldrun " + (${JSON.stringify(opts.lie ?? "")} || v)) + ");\\n");
  const pkg = path.join(prefix, "node_modules", "foldrun");
  fs.mkdirSync(path.join(pkg, "src"), { recursive: true });
  fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "foldrun", version: v }));
  if (${opts.marked ? "true" : "false"}) fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "foldrun", version: v, foldrun: { runsOnBun: true } }));
  if (${JSON.stringify(opts.node ?? "")}) fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "foldrun", version: v, engines: { node: ${JSON.stringify(opts.node ?? "")} } }));
  fs.writeFileSync(path.join(pkg, "src", "commands.mjs"), ${JSON.stringify(opts.broken === "import" ? 'import "@foldrun/core/missing-export";\n' : opts.broken === "export" ? "export function run() {}\n" : "export function run() {}\nexport function explain() {}\n")});
  const core = path.join(prefix, "node_modules", "@foldrun", "core");
  fs.mkdirSync(core, { recursive: true });
  fs.writeFileSync(path.join(core, "package.json"), JSON.stringify({ name: "@foldrun/core", type: "module", exports: { "./layout": "./layout.js" } }));
  fs.writeFileSync(path.join(core, "layout.js"), "export function detectLayout() {}\\nexport function installationDataRoot() {}\\n");
  process.exit(0);
}
`,
    { mode: 0o755 },
  );
  const home = path.join(dir, "home");
  return {
    home,
    env: { FOLDRUN_HOME: home, FOLDRUN_NPM: npm, FOLDRUN_URL: "unavailable" } as NodeJS.ProcessEnv,
    calls: () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").map((l) => ({ args: l.split("\t")[0], cwd: l.split("\t")[1] })) : []),
  };
}

const unix = { skip: process.platform === "win32" ? "a script stands in for npm" : false };

function versionPreload(t: TestContext) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-version-probe-"));
  const preload = path.join(dir, "version.mjs");
  const original = process.env.NODE_OPTIONS;
  t.after(() => {
    if (original === undefined) delete process.env.NODE_OPTIONS;
    else process.env.NODE_OPTIONS = original;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  process.env.NODE_OPTIONS = `--import=${pathToFileURL(preload).href}`;
  return preload;
}

test("updates cap npm latest at the default platform's CLI when it reports one", unix, (t) => {
  const preload = versionPreload(t);
  const platform = "https://platform.example";
  for (const [body, header, status, expected, did] of [
    [{ packages: { cli: "27.2.0" } }, "", 200, "27.2.0", "updated"],
    [{}, "27.2.0", 200, "27.2.0", "updated"],
    [{}, "", 503, "27.3.0", "updated"],
    [{}, "", 200, "27.3.0", "updated"],
    [{ packages: { cli: "27.3.0" } }, "", 200, "27.3.0", "updated"],
    [{ packages: { cli: "27.4.0" } }, "", 200, "27.3.0", "updated"],
    [{ packages: { cli: "27.0.0" } }, "", 200, "27.0.0", "current"],
  ] as const) {
    fs.writeFileSync(preload, `globalThis.fetch = async (url, init) => {
      if (url !== "${platform}/v1/version" || new Headers(init.headers).has("authorization")) throw new Error("unexpected probe");
      return new Response(${JSON.stringify(JSON.stringify(body))}, { status: ${status}, headers: { "x-foldrun-cli": "${header}" } });
    };`);
    for (const background of [false, true]) {
      const n = fakeNpm("27.3.0");
      const env = { ...n.env, FOLDRUN_URL: "", FOLDRUN_TOKEN: "test" };
      fs.mkdirSync(n.home);
      fs.writeFileSync(path.join(n.home, "credentials.json"), JSON.stringify({
        current: "default", profiles: { default: { url: platform, token: "saved" } },
      }));
      const current = "27.1.0";
      const result = background ? backgroundCheck(current, env, npmCopy) : checkAndUpdate({ current, major: true, env, pkgRoot: npmCopy });
      assert.equal(result.did, did);
      assert.equal(result.latest, expected);
      const bin = activeBin(current, env, npmCopy);
      if (did === "updated") {
        assert.ok(n.calls().some(({ args }) => args.startsWith("install") && args.endsWith(` foldrun@${expected}`)));
        assert.equal(bin, path.join(versionsDir(env, npmCopy), expected, "node_modules", "foldrun", "bin", "foldrun.mjs"));
      } else {
        assert.equal(bin, null);
        assert.equal(n.calls().length, 1);
      }
    }
  }
});

test("the cap probe requires HTTPS off loopback and resolves the saved dashboard to its API", unix, (t) => {
  const preload = versionPreload(t);
  const log = path.join(path.dirname(preload), "requests");
  fs.writeFileSync(preload, `import fs from "node:fs";
    globalThis.fetch = async (url) => {
      fs.appendFileSync(${JSON.stringify(log)}, url + "\\n");
      return Response.json({ packages: { cli: "27.2.0" } });
    };`);
  const dashboard = "https://dashboard.example";
  for (const [explicit, saved, expected] of [
    ["http://platform.example", "https://platform.example", null],
    ["", "http://platform.example", null],
    ["http://127.0.0.1:4321", "https://platform.example", "http://127.0.0.1:4321"],
    [dashboard + "/", "https://platform.example", "https://platform.example"],
    [dashboard, "http://platform.example", null],
  ] as const) {
    const n = fakeNpm("27.3.0");
    fs.mkdirSync(n.home);
    fs.writeFileSync(path.join(n.home, "credentials.json"), JSON.stringify({
      current: "default", profiles: { default: { url: saved, app: dashboard, token: "saved" } },
    }));
    fs.writeFileSync(log, "");
    const env = { ...n.env, FOLDRUN_URL: explicit };
    assert.deepEqual(checkAndUpdate({ current: "27.1.0", env, pkgRoot: npmCopy, install: false }),
      { did: "available", latest: expected ? "27.2.0" : "27.3.0", major: false });
    assert.equal(fs.readFileSync(log, "utf8"), expected ? `${expected}/v1/version\n` : "");
  }
});

test("update --check says plainly that a held site bundle leaves nothing to do", unix, (t) => {
  const preload = versionPreload(t);
  const root = path.dirname(preload);
  const source = "https://cloudagent.ir/koder";
  const platform = "https://platform.example";
  fs.writeFileSync(preload, `globalThis.fetch = async (url) => {
    if (url === "${source}/koder.json") return Response.json({ version: "27.3.0", file: "koder-27.3.0.tgz", sha256: "${"a".repeat(64)}" });
    if (url === "${platform}/v1/version") return Response.json({ packages: { cli: "27.2.0" } });
    throw new Error("unexpected fetch " + url);
  };`);
  const n = fakeNpm("27.3.0");
  const installed = path.join(root, "lib", "node_modules", "foldrun");
  fs.mkdirSync(installed, { recursive: true });
  for (const dir of ["bin", "src"]) fs.cpSync(path.join(import.meta.dirname, "..", dir), path.join(installed, dir), { recursive: true });
  fs.writeFileSync(path.join(installed, "package.json"), JSON.stringify({ name: "foldrun", version: "27.1.0" }));
  fs.writeFileSync(path.join(installed, "koder-bundle.json"), "{}");
  fs.mkdirSync(n.home);
  fs.writeFileSync(path.join(n.home, "install.json"), JSON.stringify({ source, prefix: root }));
  const env = { ...process.env, ...n.env, FOLDRUN_URL: platform, CI: "1" };
  for (const args of [["update", "--check"], ["update"]]) {
    const r = spawnSync(process.execPath, [path.join(installed, "bin", "foldrun.mjs"), ...args], { env, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /27\.1\.0 is the newest version for your account now, so there is nothing to do \(27\.3\.0 comes when the service is ready for it\)/);
    assert.doesNotMatch(r.stdout, /latest|platform|bundle/);
  }
  assert.deepEqual(n.calls(), []);
  assert.equal(activeBin("27.1.0", env, installed), null);
});

test("checkAndUpdate: a newer minor is installed BESIDE this copy (no install scripts, from the home folder), checked, made active, said once", unix, () => {
  const n = fakeNpm("27.2.0");
  assert.deepEqual(checkAndUpdate({ current: "27.1.0", env: n.env, pkgRoot: npmCopy }), { did: "updated", latest: "27.2.0" });
  const install = n.calls().find((c) => c.args.startsWith("install"))!;
  assert.match(install.args, /^install --prefix \S+ --ignore-scripts --no-save --no-package-lock foldrun@27\.2\.0$/);
  assert.ok(n.calls().every((c) => fs.realpathSync(c.cwd) === fs.realpathSync(os.homedir())), "never a project's npm or .npmrc");
  const bin = activeBin("27.1.0", n.env, npmCopy);
  assert.equal(bin, path.join(versionsDir(n.env, npmCopy), "27.2.0", "node_modules", "foldrun", "bin", "foldrun.mjs"));
  assert.equal(activeBin("27.2.0", n.env, npmCopy), null, "the staged copy does not hand over to itself");
  assert.equal(activeBin("27.1.0", { ...n.env, FOLDRUN_NO_AUTO_UPDATE: "1" }, npmCopy), null, "the way back");
  assert.equal(activeBin("27.1.0", n.env, path.join(path.sep, "src", "foldrun-cli")), null, "a git checkout runs itself");
  assert.equal(activeBin("27.1.0", n.env, path.join(path.sep, "work", "app", "node_modules", "foldrun")), null, "a project's own pinned copy keeps its pin");
  assert.equal(announcement("27.1.0", n.env, npmCopy), null, "not said by the old copy");
  assert.equal(announcement("27.2.0", n.env, path.join(path.sep, "npx", "node_modules", "foldrun")), null, "not said to another copy");
  assert.equal(announcement("27.2.0", n.env, npmCopy), "foldrun updated 27.1.0 → 27.2.0");
  assert.equal(announcement("27.2.0", n.env, npmCopy), null, "once");
  assert.equal(fs.statSync(stateFile(n.env, npmCopy)).mode & 0o777, 0o600);
  // Another installation (a second Node's global foldrun) keeps its own record.
  const other = path.join(path.sep, "opt", "node20", "lib", "node_modules", "foldrun");
  assert.deepEqual(readState(n.env, other), {});
  assert.equal(activeBin("27.1.0", n.env, other), null, "nothing staged for it, nothing rolled back for this one");
  assert.ok(activeBin("27.1.0", n.env, npmCopy));
  assert.ok(path.isAbsolute(installDir({ FOLDRUN_HOME: "rel/home" }, npmCopy)), "a relative FOLDRUN_HOME is resolved once");
});

test("stagedUpdate: a long session hears of a staged minor (for /restart) and of a major (announced only); not the version it runs, nor with updates off (FOL-261)", unix, () => {
  const n = fakeNpm("27.2.0");
  assert.equal(stagedUpdate("27.1.0", n.env, npmCopy), null, "nothing staged yet");
  checkAndUpdate({ current: "27.1.0", env: n.env, pkgRoot: npmCopy });
  assert.deepEqual(stagedUpdate("27.1.0", n.env, npmCopy), { version: "27.2.0", ready: true });
  assert.equal(stagedUpdate("27.2.0", n.env, npmCopy), null, "the session already runs it");
  assert.equal(stagedUpdate("27.1.0", { ...n.env, FOLDRUN_NO_AUTO_UPDATE: "1" }, npmCopy), null, "off is off");
  assert.equal(stagedUpdate("27.1.0", n.env, path.join(path.sep, "src", "foldrun-cli")), null, "a git checkout");
  const m = fakeNpm("28.0.0");
  checkAndUpdate({ current: "27.1.0", env: m.env, pkgRoot: npmCopy });
  assert.deepEqual(stagedUpdate("27.1.0", m.env, npmCopy), { version: "28.0.0", ready: false }, "a major: told, never taken");
  assert.equal(activeBin("27.1.0", m.env, npmCopy), null);
  // foldrun update in another terminal takes the major: now it is ready for /restart (Codex).
  checkAndUpdate({ current: "27.1.0", major: true, env: m.env, pkgRoot: npmCopy });
  assert.deepEqual(stagedUpdate("27.1.0", m.env, npmCopy), { version: "28.0.0", ready: true });
});

test("checkAndUpdate: a new major is announced, not installed; foldrun update (major: true) takes it; --check (install: false) changes nothing", unix, () => {
  const n = fakeNpm("28.0.0");
  assert.deepEqual(checkAndUpdate({ current: "27.1.0", env: n.env, pkgRoot: npmCopy, install: false }), { did: "available", latest: "28.0.0", major: true });
  assert.deepEqual(readState(n.env, npmCopy), {}, "asking writes nothing, so the daily look still runs");
  assert.equal(checkAndUpdate({ current: "27.1.0", env: n.env, pkgRoot: npmCopy }).did, "major");
  assert.ok(!n.calls().some((c) => c.args.startsWith("install")), "nothing installed");
  assert.equal(activeBin("27.1.0", n.env, npmCopy), null);
  assert.match(announcement("27.1.0", n.env, npmCopy) ?? "", /foldrun 28\.0\.0 is out — a major version/);
  assert.equal(announcement("27.1.0", n.env, npmCopy), null);
  checkAndUpdate({ current: "27.1.0", env: n.env, pkgRoot: npmCopy });
  assert.equal(announcement("27.1.0", n.env, npmCopy), null, "the same major is not said again");
  assert.equal(checkAndUpdate({ current: "27.1.0", env: n.env, pkgRoot: npmCopy, major: true }).did, "updated");
  assert.ok(activeBin("27.1.0", n.env, npmCopy));
});

test("nodeFits: only no range or >=X[.Y[.Z]] (joined by ||) is read; anything else is not known to fit (Codex r2–r7)", () => {
  assert.equal(nodeFits(">=22", "22.11.0"), true);
  assert.equal(nodeFits(">=24", "22.11.0"), false);
  assert.equal(nodeFits(">= 22", "24.1.0"), true);
  assert.equal(nodeFits(">=22.6.0", "22.5.1"), false);
  assert.equal(nodeFits(">=22.6.0", "22.6.0"), true);
  assert.equal(nodeFits(">=26 || >=22", "22.0.0"), true);
  assert.equal(nodeFits(undefined, "22.0.0"), true);
  for (const r of ["^22", "~22.6.0", ">=22 <24", "22", "22.x.3", ">=022", "lts/*", "~>24", ">=24.0.0-0", ">=22.0.0+b"]) assert.equal(nodeFits(r, "30.0.0"), false, r);
  assert.equal(nodeFits(">=22", "24.0.0-rc.1"), false, "a pre-release Node");
});

test("backgroundCheck: a major that asks for a newer Node is never made active, and says why", unix, () => {
  const n = fakeNpm("28.0.0", { node: ">=99" });
  const r = backgroundCheck("27.1.0", n.env, npmCopy, () => {});
  assert.equal(r.did, "failed");
  assert.match(String(r.error), /28\.0\.0 needs Node >=99/);
  assert.equal(activeBin("27.1.0", n.env, npmCopy), null);
  assert.match(failedFix(String(r.error), "27.1.0", n.env, npmCopy), /install the newest Node\.js LTS from https:\/\/nodejs\.org, then npm i -g foldrun@latest/, "behind a launcher with no Node check, a reinstall too (Codex r11)");
  // Not fetched again the next day on the same Node (Codex r5).
  const installs = n.calls().filter((c) => c.args.startsWith("install")).length;
  assert.equal(backgroundCheck("27.1.0", n.env, npmCopy, () => {}).did, "failed");
  assert.equal(n.calls().filter((c) => c.args.startsWith("install")).length, installs, "no second download");
  assert.equal(nodeTooOld(path.join(os.tmpdir(), "no-such-foldrun", "bin", "foldrun.mjs"), false), UNREADABLE);
});

test("skipReason (Codex r12): a release refused for another Node's sake does not stop this Node looking the same day", () => {
  // One clock reading for both: a millisecond between them made checkedAt later than now (CI, 22 Dec 2026).
  const now = Date.now();
  const base = { env: { FOLDRUN_HOME: fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-skip-node-")) } as NodeJS.ProcessEnv, tty: true, pkgRoot: npmCopy, now };
  const at = new Date(now).toISOString();
  assert.equal(skipReason({ ...base, state: { checkedAt: at, state: "failed", node: "v1.0.0" } }), null);
  assert.equal(skipReason({ ...base, state: { checkedAt: at, state: "failed", node: process.version } }), "checked today");
});

test("Codex r10: a range this foldrun does not read is refused with the reinstall, not a Node switch", unix, () => {
  const n = fakeNpm("28.0.0", { node: ">=22 <99" });
  const r = backgroundCheck("27.1.0", n.env, npmCopy, () => {});
  assert.equal(r.did, "failed");
  assert.match(String(r.error), /a range this foldrun does not read/);
  assert.match(failedFix(String(r.error), "27.1.0", n.env, npmCopy), /npm i -g foldrun@latest/);
});

test("Codex r3: a launcher without the Node check never hands over to a release asking for another Node", unix, () => {
  // The fake release asks for a range this Node meets, but another than the launcher's (which has no Node check).
  const n = fakeNpm("28.0.0", { node: ">=1" });
  const r = backgroundCheck("27.1.0", n.env, npmCopy, () => {});
  assert.equal(r.did, "failed");
  assert.match(String(r.error), /another range than the installed foldrun's/);
  assert.equal(activeBin("27.1.0", n.env, npmCopy), null);
  assert.match(failedFix(String(r.error), "27.1.0", n.env, npmCopy), /install the newest Node\.js LTS from https:\/\/nodejs\.org, then npm i -g foldrun@latest/);
  const installs = n.calls().filter((c) => c.args.startsWith("install")).length;
  backgroundCheck("27.1.0", n.env, npmCopy, () => {});
  assert.equal(n.calls().filter((c) => c.args.startsWith("install")).length, installs, "not fetched again (Codex r7)");
  assert.match(announcement("27.1.0", n.env, npmCopy) ?? "", /install the newest Node\.js LTS from https:\/\/nodejs\.org, then npm i -g foldrun@latest/, "says the real way out, not 'tries again' (Codex r9)");
  assert.equal(sameNode(">=22"), sameNode(">=22.0.0"));
  assert.equal(readsNode(">=24.0.0"), true, "a canonical range is read (Codex r11)");
  assert.equal(readsNode(">=22 <24"), false);
  assert.notEqual(sameNode(">=22"), sameNode(">=24"));
  // The launcher reinstalled, with the Node check: asked again, and taken (Codex r8).
  const pkgFile = path.join(npmCopy, "package.json");
  const was = fs.readFileSync(pkgFile, "utf8");
  try {
    fs.writeFileSync(pkgFile, JSON.stringify({ name: "foldrun", version: "27.1.0", foldrun: { checksNodeAtHandOver: true } }));
    assert.equal(backgroundCheck("27.1.0", n.env, npmCopy, () => {}).did, "updated");
  } finally {
    fs.writeFileSync(pkgFile, was);
  }
});

test("backgroundCheck: the daily look takes a new major too, and the next start hands over to it (owner, 16 Dec 2026)", unix, () => {
  const n = fakeNpm("28.0.0");
  assert.equal(backgroundCheck("27.1.0", n.env, npmCopy, () => {}).did, "updated");
  assert.ok(activeBin("27.1.0", n.env, npmCopy), "the major is active for the next start");
  assert.equal(announcement("27.1.0", n.env, npmCopy), null, "said by the version that runs, not as an offer");
  assert.match(announcement("28.0.0", n.env, npmCopy) ?? "", /foldrun updated 27\.1\.0 → 28\.0\.0/);
  assert.deepEqual(stagedUpdate("27.1.0", n.env, npmCopy), { version: "28.0.0", ready: true }, "a long session is told it is ready");
});

test("checkAndUpdate: a failed install or a copy that is not the version asked for is never made active; said once", unix, () => {
  const f = fakeNpm("27.2.0", { installExit: 1 });
  assert.equal(checkAndUpdate({ current: "27.1.0", env: f.env, pkgRoot: npmCopy }).did, "failed");
  assert.equal(activeBin("27.1.0", f.env, npmCopy), null);
  assert.match(announcement("27.1.0", f.env, npmCopy) ?? "", /updating to it failed \(npm ERR! EACCES: permission denied\)/);
  assert.equal(announcement("27.1.0", f.env, npmCopy), null);

  const l = fakeNpm("27.2.0", { lie: "27.0.0" });
  const r = checkAndUpdate({ current: "27.1.0", env: l.env, pkgRoot: npmCopy });
  assert.equal(r.did, "failed");
  assert.match(String(r.error), /does not answer as foldrun 27\.2\.0/);
  assert.equal(activeBin("27.1.0", l.env, npmCopy), null);
  assert.deepEqual(fs.readdirSync(versionsDir(l.env, npmCopy)), [], "the temporary folder is gone");

  for (const broken of ["import", "export"] as const) {
    const b = fakeNpm("27.2.0", { broken });
    assert.equal(checkAndUpdate({ current: "27.1.0", env: b.env, pkgRoot: npmCopy }).did, "failed", `a release whose commands do not load (${broken}) is never made active`);
    assert.equal(activeBin("27.1.0", b.env, npmCopy), null);
  }

  const u = fakeNpm("27.2.0", { viewExit: 1 });
  assert.equal(checkAndUpdate({ current: "27.1.0", env: u.env, pkgRoot: npmCopy }).did, "unreachable");
  assert.equal(readState(u.env, npmCopy).state, undefined);
  assert.ok(readState(u.env, npmCopy).checkedAt, "it does not ask again until tomorrow");
});

test("stage: the active version, the one before and one replaced under an hour ago stay; one replaced over a week ago goes", unix, () => {
  const n = fakeNpm("27.2.0");
  const stageAs = (v: string) => assert.equal(checkAndUpdate({ current: "27.1.0", env: { ...fakeNpm(v).env, FOLDRUN_HOME: n.home }, pkgRoot: npmCopy }).did, "updated");
  for (const v of ["27.2.0", "27.3.0", "27.4.0"]) stageAs(v);
  const list = () => fs.readdirSync(versionsDir(n.env, npmCopy)).filter((d) => /^\d/.test(d)).sort();
  assert.deepEqual(list(), ["27.2.0", "27.3.0", "27.4.0"], "a session may still run on 27.2.0");
  const file = path.join(versionsDir(n.env, npmCopy), "active.json");
  const a = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(a.before, "27.3.0");
  a.retired["27.2.0"] = new Date(Date.now() - 8 * 24 * 3600_000).toISOString();
  fs.writeFileSync(file, JSON.stringify(a));
  stageAs("27.5.0");
  assert.deepEqual(list(), ["27.3.0", "27.4.0", "27.5.0"]);
});

test("checkAndUpdate: an npm answer that moved back, or an older caller, never rolls the active version back", unix, () => {
  const n = fakeNpm("27.3.0");
  assert.equal(checkAndUpdate({ current: "27.1.0", env: n.env, pkgRoot: npmCopy }).did, "updated");
  const back = { ...fakeNpm("27.2.0").env, FOLDRUN_HOME: n.home };
  assert.deepEqual(checkAndUpdate({ current: "27.1.0", env: back, pkgRoot: npmCopy, major: true }), { did: "current", latest: "27.2.0", running: "27.3.0" });
  assert.match(String(activeBin("27.1.0", n.env, npmCopy)), /27\.3\.0/);
});

test("checkAndUpdate on Bun: the shared active version stays the floor (Node may run an unmarked newer one); running is this copy's (Codex)", unix, () => {
  const n = fakeNpm("27.3.0");
  assert.equal(checkAndUpdate({ current: "27.1.0", env: n.env, pkgRoot: npmCopy, onBun: false }).did, "updated");
  // 27.3.0 (no runsOnBun) is active, for Node. npm moves back to 27.2.0: a Bun start stages nothing below it.
  const back = { ...fakeNpm("27.2.0").env, FOLDRUN_HOME: n.home };
  assert.deepEqual(checkAndUpdate({ current: "27.1.0", env: back, pkgRoot: npmCopy, major: true, onBun: true }), { did: "current", latest: "27.2.0", running: "27.1.0", staged: "27.3.0" });
  assert.match(String(activeBin("27.1.0", n.env, npmCopy)), /27\.3\.0/);
  // And says so, comparing nothing with what runs here.
  assert.equal(notOnBun({ running: "27.1.0", staged: "27.3.0", latest: "27.2.0" }), "foldrun 27.1.0 runs here; 27.3.0 is staged but does not run on Bun (npm's latest: 27.2.0) — npm i -g foldrun@27.1.0 (or a newer release) installs one that does");
  // Node, asked the same, runs the active one.
  assert.deepEqual(checkAndUpdate({ current: "27.1.0", env: back, pkgRoot: npmCopy, major: true, onBun: false }), { did: "current", latest: "27.2.0", running: "27.3.0" });
});

test("checkAndUpdate: one at a time", unix, () => {
  const n = fakeNpm("27.2.0");
  fs.mkdirSync(installDir(n.env, npmCopy), { recursive: true });
  fs.writeFileSync(path.join(installDir(n.env, npmCopy), "lock"), "someone");
  assert.equal(checkAndUpdate({ current: "27.1.0", env: n.env, pkgRoot: npmCopy }).did, "busy");
  assert.deepEqual(n.calls(), []);
});

test("the CLI: the global copy hands over to the version staged for it, in the same process; FOLDRUN_NO_AUTO_UPDATE=1, a git checkout and a project's pinned copy do not", () => {
  const repo = path.join(import.meta.dirname, "..");
  const own = JSON.parse(fs.readFileSync(path.join(repo, "package.json"), "utf8")).version;
  // An installed copy: the CLI's files under a node_modules folder.
  const installed = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "global-")), "node_modules", "foldrun");
  fs.mkdirSync(installed, { recursive: true });
  for (const f of ["bin", "src", "package.json"]) fs.cpSync(path.join(repo, f), path.join(installed, f), { recursive: true });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const vdir = versionsDir({ FOLDRUN_HOME: home }, installed);
  const staged = path.join(vdir, "99.0.0", "node_modules", "foldrun", "bin");
  fs.mkdirSync(staged, { recursive: true });
  // A release of today: it says it runs on Bun, so a start on Bun hands over to it too (KODER_RUNTIME).
  fs.writeFileSync(path.join(staged, "..", "package.json"), JSON.stringify({ foldrun: { runsOnBun: true } }));
  fs.writeFileSync(path.join(staged, "foldrun.mjs"), `console.log("staged 99.0.0 ran: " + process.argv.slice(2).join(" ")); process.exit(0);\n`);
  fs.writeFileSync(path.join(vdir, "active.json"), JSON.stringify({ version: "99.0.0", for: fs.realpathSync(installed) }));
  const run = (bin: string, extra: Record<string, string> = {}) => spawnSync((process.env.KODER_RUNTIME || process.execPath), [bin, "--version"], { encoding: "utf8", env: { ...process.env, FOLDRUN_HOME: home, CI: "1", ...extra } }).stdout.trim();
  assert.equal(run(path.join(installed, "bin", "foldrun.mjs")), "staged 99.0.0 ran: --version");
  // A staged copy that is the real CLI's code acts as the global copy (so it
  // updates itself later), and the identity never reaches what it runs.
  fs.cpSync(path.join(repo, "src"), path.join(staged, "..", "src"), { recursive: true });
  fs.writeFileSync(path.join(staged, "foldrun.mjs"), `const m = await import("../src/self-update.mjs"); console.log(m.actingFor() + "|" + (process.env[${JSON.stringify(HANDED_OVER)}] ?? "gone")); process.exitCode = 3;\n`);
  const r = spawnSync((process.env.KODER_RUNTIME || process.execPath), [path.join(installed, "bin", "foldrun.mjs"), "--version"], { encoding: "utf8", env: { ...process.env, FOLDRUN_HOME: home, CI: "1" } });
  assert.equal(r.stdout.trim(), `${fs.realpathSync(installed)}|gone`);
  assert.equal(r.status, 3, "the staged command's exit code is the process's");
  assert.equal(run(path.join(installed, "bin", "foldrun.mjs"), { FOLDRUN_NO_AUTO_UPDATE: "1" }), `foldrun ${own}`);
  assert.equal(run(path.join(repo, "bin", "foldrun.mjs")), `foldrun ${own}`, "a git checkout runs itself");
  const pinned = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "project-")), "node_modules", "foldrun");
  fs.mkdirSync(pinned, { recursive: true });
  for (const f of ["bin", "src", "package.json"]) fs.cpSync(path.join(repo, f), path.join(pinned, f), { recursive: true });
  assert.equal(run(path.join(pinned, "bin", "foldrun.mjs")), `foldrun ${own}`, "a project's pinned copy keeps its pin");
});

test("the CLI: a command in a git checkout starts no background update", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const cli = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");
  spawnSync((process.env.KODER_RUNTIME || process.execPath), [cli, "accounts"], { encoding: "utf8", env: { ...process.env, FOLDRUN_HOME: home, FOLDRUN_FORCE_TTY: "1" } });
  assert.equal(fs.existsSync(path.join(home, "updates")), false, "nothing checked, nothing written");
});

// FOL-542: a replaced version is kept only while something runs on it. 17 kept a week were 15,000
// folders — too many for koder's index of foldrun's own folders to finish.
const HOUR = 3600_000;
/** A real installed copy (…/node_modules/foldrun in a temporary folder): its record names its real path,
 *  as copyId does on every platform. */
function installedCopy() {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "global-")), "node_modules", "foldrun");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
/** A home whose installation has 27.100.0 active, 27.99.0 before it, and one replaced version for each
 *  entry of `retired` (version → how long ago), each `folders` folders deep; each says in its own
 *  package.json that it registers its processes, unless `registers` is false. */
function retiredHome(retired: Record<string, number>, { folders = 3, registers = true } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-retired-"));
  const env = { FOLDRUN_HOME: home } as NodeJS.ProcessEnv;
  const pkgRoot = installedCopy();
  const root = versionsDir(env, pkgRoot);
  const now = Date.now();
  for (const v of ["27.100.0", "27.99.0", ...Object.keys(retired)]) {
    const pkg = path.join(root, v, "node_modules");
    for (let i = 0; i < folders; i++) fs.mkdirSync(path.join(pkg, `dep${i}`), { recursive: true });
    fs.writeFileSync(path.join(pkg, "dep0", "index.js"), "");
    fs.mkdirSync(path.join(pkg, "foldrun"), { recursive: true });
    fs.writeFileSync(path.join(pkg, "foldrun", "package.json"), JSON.stringify({ name: "foldrun", version: v, ...(registers ? { foldrun: { registersRunning: true } } : {}) }));
  }
  const ago = (ms: number) => new Date(now - ms).toISOString();
  const record = { version: "27.100.0", before: "27.99.0", for: fs.realpathSync(pkgRoot), at: ago(0), retired: Object.fromEntries(Object.entries(retired).map(([v, ms]) => [v, ago(ms)])) };
  const activeJson = path.join(root, "active.json");
  fs.writeFileSync(activeJson, JSON.stringify(record));
  const list = () => fs.readdirSync(root).filter((d) => /^\d/.test(d)).sort();
  const trash = () => fs.readdirSync(root).filter((d) => d.startsWith(".trash-"));
  const running = (v: string, pid: number) => {
    fs.mkdirSync(path.join(root, v, ".running"), { recursive: true });
    fs.writeFileSync(path.join(root, v, ".running", String(pid)), new Date().toISOString());
  };
  /** The sweeps a start asked for (a detached child in real life). */
  const sweeps: string[] = [];
  const prune = (o: { env?: NodeJS.ProcessEnv; now?: number; beforeLock?: () => void } = {}) => pruneAtStart(o.env ?? env, pkgRoot, o.now ?? Date.now(), (r: string) => void sweeps.push(r), o.beforeLock);
  const active = () => JSON.parse(fs.readFileSync(activeJson, "utf8"));
  return { home, env, pkgRoot, root, activeJson, list, trash, running, sweeps, prune, active, ago };
}
const deadPid = () => spawnSync((process.env.KODER_RUNTIME || process.execPath), ["-e", ""]).pid!;

test("pruneAtStart: 20 versions replaced 2 h ago with nothing on them go; the active one and the one before stay", () => {
  const h = retiredHome(Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`27.${i}.0`, 2 * HOUR])));
  assert.equal(h.list().length, 22);
  h.prune();
  assert.deepEqual(h.list(), ["27.100.0", "27.99.0"]);
  const a = h.active();
  assert.deepEqual([a.version, a.before, a.retired], ["27.100.0", "27.99.0", {}], "the record keeps active and before, and forgets what went");
  assert.ok(!fs.existsSync(path.join(installDir(h.env, h.pkgRoot), "lock")), "the lock is given back");
});

test("pruneAtStart: kept while a live process runs on it, or replaced under an hour ago; a dead pid holds nothing; a week is the limit", () => {
  const h = retiredHome({ "27.1.0": 2 * HOUR, "27.2.0": 10 * 60_000, "27.3.0": 2 * HOUR, "27.4.0": 8 * 24 * HOUR, "27.5.0": 2 * HOUR });
  h.running("27.1.0", process.pid);
  h.running("27.3.0", deadPid());
  h.running("27.4.0", process.pid);
  h.running("27.5.0", 0);
  h.prune();
  assert.deepEqual(h.list(), ["27.1.0", "27.100.0", "27.2.0", "27.99.0"]);
  // The process ends: at the next start it goes.
  fs.rmSync(path.join(h.root, "27.1.0", ".running", String(process.pid)));
  h.prune();
  assert.deepEqual(h.list(), ["27.100.0", "27.2.0", "27.99.0"]);
});

test("pruneAtStart (P1): a version whose own package.json does not say it registers its processes keeps the week, empty .running or not", () => {
  const h = retiredHome({ "27.1.0": 2 * HOUR, "27.2.0": 6 * 24 * HOUR }, { registers: false });
  fs.mkdirSync(path.join(h.root, "27.2.0", ".running"));
  h.prune();
  assert.deepEqual(h.list(), ["27.1.0", "27.100.0", "27.2.0", "27.99.0"], "a session on a release before registration leaves no pid file: no proof nothing runs");
  // No package.json at all (an odd folder): the same.
  fs.rmSync(path.join(h.root, "27.1.0", "node_modules", "foldrun", "package.json"));
  h.prune({ now: Date.now() + 2 * 24 * HOUR });
  assert.deepEqual(h.list(), ["27.1.0", "27.100.0", "27.99.0"], "27.2.0 is past its week; 27.1.0 is not");
  h.prune({ now: Date.now() + 8 * 24 * HOUR });
  assert.deepEqual(h.list(), ["27.100.0", "27.99.0"]);
});

test("pruneAtStart (P1): a start deletes nothing and holds no lock it keeps — it renames to versions/.trash-*, gives the lock back, and leaves the deleting to a detached sweep", () => {
  const h = retiredHome({ "27.1.0": 2 * HOUR, "27.2.0": 2 * HOUR });
  h.prune();
  assert.deepEqual(h.list(), ["27.100.0", "27.99.0"]);
  const trash = h.trash();
  assert.equal(trash.length, 2);
  for (const t of trash) assert.match(t, /^\.trash-27\.[12]\.0-[0-9a-f]{8}$/);
  assert.ok(fs.existsSync(path.join(h.root, trash[0], "node_modules", "dep0", "index.js")), "still on disk: renamed, not deleted");
  assert.deepEqual(h.sweeps, [h.root], "the sweep is started once, for this versions folder");
  const release = takeLock(h.env, h.pkgRoot);
  assert.ok(release, "a foldrun update right after is not told busy");
  release!();
  sweepTrash(h.root);
  assert.deepEqual(h.trash(), [], "the sweep deletes the trash");
  // Nothing eligible and no trash: no lock, no sweep. Leftover trash alone: swept.
  h.prune();
  assert.deepEqual(h.sweeps, [h.root]);
  fs.mkdirSync(path.join(h.root, ".trash-27.7.0-deadbeef", "x"), { recursive: true });
  h.prune();
  assert.deepEqual(h.sweeps, [h.root, h.root], "leftover trash is swept");
  // A staging folder left over goes the same way.
  const staging = path.join(h.root, ".staging-1-abcd");
  fs.mkdirSync(staging);
  fs.utimesSync(staging, new Date(Date.now() - 2 * HOUR), new Date(Date.now() - 2 * HOUR));
  sweepTrash(h.root);
  h.prune();
  assert.ok(!fs.existsSync(staging));
  assert.equal(h.trash().length, 1);
});

test("pruneAtStart (P2): an unreadable .running counts as in use", () => {
  const h = retiredHome({ "27.1.0": 2 * HOUR, "27.2.0": 2 * HOUR });
  // Not a folder: readdir fails (ENOTDIR) — as EACCES, EIO or EMFILE would.
  fs.writeFileSync(path.join(h.root, "27.1.0", ".running"), "");
  h.prune();
  assert.deepEqual(h.list(), ["27.1.0", "27.100.0", "27.99.0"]);
});

test("pruneAtStart (P2): the record is read again under the lock and only its retired entries change — never a version or before from a stale read", () => {
  const h = retiredHome({ "27.1.0": 2 * HOUR });
  fs.mkdirSync(path.join(h.root, "27.101.0"));
  h.prune({
    // Between the start's look and its lock, an update makes 27.101.0 active (as stage writes it):
    // 27.99.0 was replaced just now.
    beforeLock: () => {
      const a = h.active();
      fs.writeFileSync(h.activeJson, JSON.stringify({ ...a, version: "27.101.0", before: "27.100.0", retired: { ...a.retired, "27.99.0": h.ago(0) } }));
    },
  });
  const after = h.active();
  assert.deepEqual([after.version, after.before], ["27.101.0", "27.100.0"], "the update's record stands");
  assert.deepEqual(Object.keys(after.retired), ["27.99.0"], "27.1.0 forgotten, 27.99.0 (just replaced) kept");
  assert.deepEqual(h.list(), ["27.100.0", "27.101.0", "27.99.0"]);
});

test("pruneAtStart: the active version and the one before are never removed — old, idle, with updates off; nothing while an update holds the lock or without a record", () => {
  const h = retiredHome({ "27.1.0": 2 * HOUR });
  const a = h.active();
  a.retired["27.99.0"] = h.ago(30 * 24 * HOUR);
  fs.writeFileSync(h.activeJson, JSON.stringify(a));
  fs.writeFileSync(path.join(installDir(h.env, h.pkgRoot), "lock"), "an update");
  h.prune();
  assert.equal(h.list().length, 3, "an update is running: it prunes itself");
  fs.rmSync(path.join(installDir(h.env, h.pkgRoot), "lock"));
  h.prune({ env: { ...h.env, FOLDRUN_NO_AUTO_UPDATE: "1" }, now: Date.now() + 365 * 24 * HOUR });
  assert.deepEqual(h.list(), ["27.100.0", "27.99.0"]);
  // No record of this installation: nothing is known to be active, so nothing goes.
  const b = retiredHome({ "27.1.0": 2 * HOUR });
  fs.rmSync(b.activeJson);
  b.prune();
  assert.equal(b.list().length, 3);
  pruneAtStart(b.env, path.join(path.sep, "src", "foldrun-cli"), Date.now(), () => assert.fail("a git checkout sweeps nothing"));
  assert.equal(b.list().length, 3, "a git checkout prunes nothing");
});

test("pruneAtStart: over that home, the index of foldrun's own folders is complete again once the trash is swept (koder reads hard-linked files)", async () => {
  const { walkOwnFolders } = await import("../src/commands.mjs");
  const h = retiredHome(Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`27.${i}.0`, 2 * HOUR])), { folders: 550 });
  assert.equal(walkOwnFolders([h.home]).complete, false, "22 versions of 550 folders are past the walk's bound");
  h.prune();
  sweepTrash(h.root);
  assert.equal(walkOwnFolders([h.home]).complete, true);
});

test("takeLock (P2): a stale lock is taken over by one process only — the second that saw it stale puts the first one's fresh lock back and stands aside", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-lock-"));
  const env = { FOLDRUN_HOME: home } as NodeJS.ProcessEnv;
  const pkgRoot = installedCopy();
  const file = path.join(installDir(env, pkgRoot), "lock");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const stale = () => {
    fs.writeFileSync(file, "crashed");
    fs.utimesSync(file, new Date(Date.now() - 2 * HOUR), new Date(Date.now() - 2 * HOUR));
  };
  stale();
  let second: (() => void) | null = null;
  // Both see it stale; the second takes it over first, between the first one's look and its rename.
  const first = takeLock(env, pkgRoot, () => {
    second = takeLock(env, pkgRoot);
  });
  assert.ok(second, "one takes it over");
  assert.equal(first, null, "the other does not");
  const owner = fs.readFileSync(file, "utf8");
  assert.match(owner, new RegExp(`^${process.pid}\\.`), "the lock on disk is the winner's fresh one");
  assert.deepEqual(fs.readdirSync(path.dirname(file)).filter((f) => f.startsWith("lock.")), [], "nothing set aside is left");
  assert.equal(takeLock(env, pkgRoot), null, "held");
  (second as (() => void) | null)!();
  assert.ok(!fs.existsSync(file));
  stale();
  const alone = takeLock(env, pkgRoot);
  assert.ok(alone, "a stale lock alone is taken over");
  alone!();
});

test("holdVersionOf (P2): a pid file that could not be written is tried once more at the next call, then given up; never a stub version folder", () => {
  const vroot = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-hold-")), "versions");
  const bin = (v: string) => path.join(vroot, v, "node_modules", "foldrun", "bin", "foldrun.mjs");
  for (const v of ["27.1.0", "27.2.0"]) fs.mkdirSync(path.join(vroot, v), { recursive: true });
  // .running cannot be made (a file is in the way): the first try fails.
  fs.writeFileSync(path.join(vroot, "27.1.0", ".running"), "");
  assert.equal(holdVersionOf(bin("27.1.0")), false);
  fs.rmSync(path.join(vroot, "27.1.0", ".running"));
  assert.equal(holdVersionOf(bin("27.1.0")), true, "retried at the next opportunity");
  assert.ok(fs.existsSync(path.join(vroot, "27.1.0", ".running", String(process.pid))));
  assert.equal(holdVersionOf(bin("27.1.0")), true, "held: not written again");
  fs.writeFileSync(path.join(vroot, "27.2.0", ".running"), "");
  assert.equal(holdVersionOf(bin("27.2.0")), false);
  assert.equal(holdVersionOf(bin("27.2.0")), false);
  fs.rmSync(path.join(vroot, "27.2.0", ".running"));
  assert.equal(holdVersionOf(bin("27.2.0")), false, "twice is the limit");
  assert.equal(holdVersionOf(bin("27.3.0")), false, "a version gone");
  assert.ok(!fs.existsSync(path.join(vroot, "27.3.0")), "is not brought back as a stub");
  assert.equal(holdVersionOf(path.join(os.tmpdir(), "x", "bin", "foldrun.mjs")), false, "not a version folder");
});

test("selectStaged (P2): the version handed over to is registered before anything is loaded from it; gone by then, this copy runs", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-select-"));
  const env = { FOLDRUN_HOME: home } as NodeJS.ProcessEnv;
  const pkgRoot = installedCopy();
  const vdir = versionsDir(env, pkgRoot);
  const make = (v: string) => {
    fs.mkdirSync(path.join(vdir, v, "node_modules", "foldrun", "bin"), { recursive: true });
    fs.writeFileSync(path.join(vdir, v, "node_modules", "foldrun", "bin", "foldrun.mjs"), "");
    fs.writeFileSync(path.join(vdir, v, "node_modules", "foldrun", "package.json"), JSON.stringify({ name: "foldrun", version: v }));
    fs.writeFileSync(path.join(vdir, "active.json"), JSON.stringify({ version: v, for: fs.realpathSync(pkgRoot) }));
  };
  make("99.0.0");
  let seen = false;
  const bin = selectStaged("27.1.0", env, pkgRoot, () => {
    seen = fs.existsSync(path.join(vdir, "99.0.0", ".running", String(process.pid)));
  });
  assert.equal(seen, true, "registered before the check and the import");
  assert.equal(bin, path.join(vdir, "99.0.0", "node_modules", "foldrun", "bin", "foldrun.mjs"));
  make("99.1.0");
  assert.equal(selectStaged("27.1.0", env, pkgRoot, () => fs.renameSync(path.join(vdir, "99.1.0"), path.join(vdir, ".trash-99.1.0-0000"))), null, "pruned meanwhile: run this copy");
  assert.ok(!fs.existsSync(path.join(vdir, "99.1.0")), "and no stub left where it was");
});

test("the CLI: the version handed over to is registered by the start, before it is loaded; a start renames what nothing runs on, updates off or not, and a detached child deletes it", async () => {
  const repo = path.join(import.meta.dirname, "..");
  const installed = installedCopy();
  for (const f of ["bin", "src", "package.json"]) fs.cpSync(path.join(repo, f), path.join(installed, f), { recursive: true });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const vdir = versionsDir({ FOLDRUN_HOME: home }, installed);
  const pkg = path.join(vdir, "99.0.0", "node_modules", "foldrun");
  fs.mkdirSync(path.join(pkg, "bin"), { recursive: true });
  const running = path.join(vdir, "99.0.0", ".running");
  // The staged bin registers nothing itself (a release before FOL-542): the start did it. It says it runs on Bun, so a
  // start on Bun hands over to it too (KODER_RUNTIME).
  fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ foldrun: { runsOnBun: true } }));
  fs.writeFileSync(path.join(pkg, "bin", "foldrun.mjs"), `import fs from "node:fs"; console.log(fs.readdirSync(${JSON.stringify(running)}).join(",") + "|" + process.pid);\n`);
  for (const v of ["98.0.0", "97.0.0"]) {
    fs.mkdirSync(path.join(vdir, v, "node_modules", "foldrun"), { recursive: true });
    fs.writeFileSync(path.join(vdir, v, "node_modules", "foldrun", "package.json"), JSON.stringify({ foldrun: { registersRunning: true } }));
  }
  const ago = new Date(Date.now() - 2 * HOUR).toISOString();
  fs.writeFileSync(path.join(vdir, "active.json"), JSON.stringify({ version: "99.0.0", before: "98.0.0", for: fs.realpathSync(installed), retired: { "98.0.0": ago, "97.0.0": ago } }));
  const run = (extra: Record<string, string> = {}) => spawnSync((process.env.KODER_RUNTIME || process.execPath), [path.join(installed, "bin", "foldrun.mjs"), "--version"], { encoding: "utf8", env: { ...process.env, FOLDRUN_HOME: home, CI: "1", ...extra } });
  const [held, pid] = run().stdout.trim().split("|");
  assert.equal(held, pid, "the start wrote the staged version's pid file before loading it");
  assert.deepEqual(fs.readdirSync(running), [], "and took it out when it exited");
  assert.ok(!fs.existsSync(path.join(installed, ".running")), "the global copy marks nothing of its own");
  assert.equal(fs.existsSync(path.join(vdir, "97.0.0")), true, "a copy that hands over leaves that to the version it runs");
  const r = run({ FOLDRUN_NO_AUTO_UPDATE: "1" });
  assert.equal(r.status, 0);
  assert.deepEqual(fs.readdirSync(vdir).filter((d) => /^\d/.test(d)).sort(), ["98.0.0", "99.0.0"], "a start sheds what nothing runs on, updates off or not");
  for (let i = 0; i < 100 && fs.readdirSync(vdir).some((d) => d.startsWith(".trash-")); i++) await new Promise((res) => setTimeout(res, 100));
  assert.deepEqual(fs.readdirSync(vdir).filter((d) => d.startsWith(".trash-")), [], "the detached child deleted the trash");
});

test("the code worker: a detached worker loaded from a staged version registers it while it runs", { skip: process.platform === "win32" ? "symlinked node_modules" : false }, async () => {
  const repo = path.join(import.meta.dirname, "..");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const vdir = versionsDir({ FOLDRUN_HOME: home }, installedCopy());
  const pkg = path.join(vdir, "99.0.0", "node_modules", "foldrun");
  fs.mkdirSync(pkg, { recursive: true });
  for (const f of ["src", "package.json"]) fs.cpSync(path.join(repo, f), path.join(pkg, f), { recursive: true });
  fs.symlinkSync(path.join(repo, "node_modules"), path.join(pkg, "node_modules"));
  const child = spawn((process.env.KODER_RUNTIME || process.execPath), [path.join(pkg, "src", "code-worker.mjs"), "--worker"], { stdio: ["pipe", "ignore", "ignore"], env: { ...process.env, FOLDRUN_HOME: home } });
  const file = path.join(vdir, "99.0.0", ".running", String(child.pid));
  try {
    for (let i = 0; i < 100 && !fs.existsSync(file); i++) await new Promise((res) => setTimeout(res, 100));
    assert.ok(fs.existsSync(file), "its pid file is there while it runs");
  } finally {
    const done = new Promise((res) => child.once("exit", res));
    child.stdin!.end();
    child.kill();
    await done;
  }
});

test("selectStaged (Codex, round 3): a version this start could not register is not handed over to — this copy runs", { skip: process.platform === "win32" || process.getuid?.() === 0 }, () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-select-"));
  const env = { FOLDRUN_HOME: home } as NodeJS.ProcessEnv;
  const pkgRoot = installedCopy();
  const vdir = versionsDir(env, pkgRoot);
  fs.mkdirSync(path.join(vdir, "98.0.0", "node_modules", "foldrun", "bin"), { recursive: true });
  fs.writeFileSync(path.join(vdir, "98.0.0", "node_modules", "foldrun", "bin", "foldrun.mjs"), "");
  // A release this Node may run (Codex r6): what refuses it here must be the registration, not its Node.
  fs.writeFileSync(path.join(vdir, "98.0.0", "node_modules", "foldrun", "package.json"), JSON.stringify({ name: "foldrun", version: "98.0.0", foldrun: { runsOnBun: true } }));
  fs.writeFileSync(path.join(vdir, "active.json"), JSON.stringify({ version: "98.0.0", for: fs.realpathSync(pkgRoot) }));
  assert.ok(startsHere(path.join(vdir, "98.0.0", "node_modules", "foldrun", "bin", "foldrun.mjs")), "it would start here");
  const running = path.join(vdir, "98.0.0", ".running");
  fs.mkdirSync(running);
  fs.chmodSync(running, 0o500);
  try {
    assert.equal(selectStaged("27.1.0", env, pkgRoot), null);
  } finally {
    fs.chmodSync(running, 0o700);
  }
});

test("takeLock (Codex, round 3): taking over a stale lock is guarded — a live guard means stand aside; a guard left by a dead process long ago is cleared and the next start takes over", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-lock-"));
  const env = { FOLDRUN_HOME: home } as NodeJS.ProcessEnv;
  const pkgRoot = installedCopy();
  const file = path.join(installDir(env, pkgRoot), "lock");
  const guard = `${file}.takeover`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const old = new Date(Date.now() - 2 * HOUR);
  fs.writeFileSync(file, "crashed");
  fs.utimesSync(file, old, old);
  // Another process is taking it over right now (a fresh guard, a live pid): this one stands aside, the stale
  // lock untouched, the guard kept.
  fs.writeFileSync(guard, String(process.pid));
  assert.equal(takeLock(env, pkgRoot), null);
  assert.equal(fs.readFileSync(file, "utf8"), "crashed");
  assert.ok(fs.existsSync(guard));
  // An old guard of a live process is kept too.
  fs.utimesSync(guard, old, old);
  assert.equal(takeLock(env, pkgRoot), null);
  assert.ok(fs.existsSync(guard), "its process lives: kept");
  // An old guard of a process that is gone: cleared (this start still stands aside), the next takes over.
  fs.writeFileSync(guard, "2147483646");
  fs.utimesSync(guard, old, old);
  assert.equal(takeLock(env, pkgRoot), null);
  assert.ok(!fs.existsSync(guard), "cleared");
  const release = takeLock(env, pkgRoot);
  assert.ok(release, "taken over");
  assert.ok(!fs.existsSync(guard), "no guard left");
  release!();
});

test("takeLock (Codex, round 4): an old lock whose process still lives is not taken over", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-lock-"));
  const env = { FOLDRUN_HOME: home } as NodeJS.ProcessEnv;
  const pkgRoot = installedCopy();
  const file = path.join(installDir(env, pkgRoot), "lock");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const old = new Date(Date.now() - 2 * HOUR);
  fs.writeFileSync(file, `${process.pid}.abcdef`);
  fs.utimesSync(file, old, old);
  assert.equal(takeLock(env, pkgRoot), null, "its process lives");
  fs.writeFileSync(file, "2147483646.abcdef");
  fs.utimesSync(file, old, old);
  const release = takeLock(env, pkgRoot);
  assert.ok(release, "its process is gone: taken over");
  release!();
});


// Bun (owner, 4 Dec 2026): a release before 817dd9b, handed over to on Bun, ran its command behind the launcher's
// top-level await that never settles — which Bun never ends — and printed past the terminal guard. A start on Bun
// hands over only to a release that says it runs there (`"foldrun": { "runsOnBun": true }`).
test("selectStaged on Bun: a staged release that does not say it runs on Bun is not handed over to — this copy runs; on Node it is", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-bun-"));
  const env = { FOLDRUN_HOME: home } as NodeJS.ProcessEnv;
  const pkgRoot = installedCopy();
  const vdir = versionsDir(env, pkgRoot);
  const pkg = path.join(vdir, "99.2.0", "node_modules", "foldrun");
  fs.mkdirSync(path.join(pkg, "bin"), { recursive: true });
  fs.writeFileSync(path.join(pkg, "bin", "foldrun.mjs"), "");
  fs.writeFileSync(path.join(vdir, "active.json"), JSON.stringify({ version: "99.2.0", for: fs.realpathSync(pkgRoot) }));
  const bin = path.join(pkg, "bin", "foldrun.mjs");
  assert.equal(runsOnBun(bin), false, "no package.json: an old release");
  assert.equal(selectStaged("27.1.0", env, pkgRoot, () => {}, true), null, "on Bun: this copy runs");
  fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ foldrun: { registersRunning: true } }));
  assert.equal(selectStaged("27.1.0", env, pkgRoot, () => {}, true), null, "a release with other marks but not this one");
  assert.equal(selectStaged("27.1.0", env, pkgRoot, () => {}, false), bin, "on Node the same release is handed over to");
  fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ foldrun: { registersRunning: true, runsOnBun: true } }));
  assert.equal(selectStaged("27.1.0", env, pkgRoot, () => {}, true), bin, "a release that says it runs on Bun is handed over to");
  const own = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "..", "package.json"), "utf8"));
  assert.equal(own.foldrun?.runsOnBun, true, "this release says it runs on Bun");
});

test("the CLI on any runtime: an old release staged in the hang's shape (its command ends without process.exit, no runsOnBun) never hangs the start", { skip: process.platform === "win32" ? "symlinked node_modules" : false }, () => {
  const repo = path.join(import.meta.dirname, "..");
  const own = JSON.parse(fs.readFileSync(path.join(repo, "package.json"), "utf8")).version;
  const installed = installedCopy();
  for (const f of ["bin", "src", "package.json"]) fs.cpSync(path.join(repo, f), path.join(installed, f), { recursive: true });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const vdir = versionsDir({ FOLDRUN_HOME: home }, installed);
  const pkg = path.join(vdir, "99.3.0", "node_modules", "foldrun");
  fs.mkdirSync(path.join(pkg, "bin"), { recursive: true });
  // As a release before 817dd9b: no runsOnBun, and a command that ends by setting its exit code, not by exiting.
  fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ foldrun: { registersRunning: true } }));
  fs.writeFileSync(path.join(pkg, "bin", "foldrun.mjs"), `console.log("old 99.3.0 ran"); process.exitCode = 3;\n`);
  fs.writeFileSync(path.join(vdir, "active.json"), JSON.stringify({ version: "99.3.0", for: fs.realpathSync(installed) }));
  const runtime = process.env.KODER_RUNTIME || process.execPath;
  const onBun = spawnSync(runtime, ["-e", "console.log(Boolean(process.versions.bun))"], { encoding: "utf8" }).stdout.trim() === "true";
  const r = spawnSync(runtime, [path.join(installed, "bin", "foldrun.mjs"), "--version"], { encoding: "utf8", timeout: 60_000, killSignal: "SIGKILL", env: { ...process.env, FOLDRUN_HOME: home, CI: "1" } });
  assert.equal(r.signal, null, "it ended by itself, not by the time limit");
  if (onBun) {
    assert.equal(r.stdout.trim(), `foldrun ${own}`, "on Bun the old release is not handed over to: this copy ran");
    assert.equal(r.status, 0);
  } else {
    assert.equal(r.stdout.trim(), "old 99.3.0 ran", "on Node it is handed over to, as before");
    assert.equal(r.status, 3, "and its exit code is the process's");
  }
});

test("the CLI behind an old launcher (the hand-over before 817dd9b, which waits for ever after the staged command): every way this release ends exits by itself", { skip: process.platform === "win32" ? "symlinked node_modules" : false }, () => {
  const repo = path.join(import.meta.dirname, "..");
  const own = JSON.parse(fs.readFileSync(path.join(repo, "package.json"), "utf8")).version;
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const installed = installedCopy();
  const vdir = versionsDir({ FOLDRUN_HOME: home }, installed);
  // This release, staged.
  const pkg = path.join(vdir, "99.4.0", "node_modules", "foldrun");
  fs.mkdirSync(pkg, { recursive: true });
  for (const f of ["bin", "src", "package.json"]) fs.cpSync(path.join(repo, f), path.join(pkg, f), { recursive: true });
  fs.symlinkSync(path.join(repo, "node_modules"), path.join(pkg, "node_modules"), "dir");
  // A third release made active meanwhile (another update), marked: Node goes on to it as before; on Bun the copy
  // that was handed over to runs the command itself (it never hands over twice).
  const third = path.join(vdir, "99.9.0", "node_modules", "foldrun");
  fs.mkdirSync(path.join(third, "bin"), { recursive: true });
  fs.writeFileSync(path.join(third, "package.json"), JSON.stringify({ name: "foldrun", version: "99.9.0", foldrun: { runsOnBun: true } }));
  fs.writeFileSync(path.join(third, "bin", "foldrun.mjs"), `console.log("third ran"); process.exit(0);\n`);
  fs.writeFileSync(path.join(vdir, "active.json"), JSON.stringify({ version: "99.9.0", for: fs.realpathSync(installed) }));
  // The launcher's hand-over exactly as releases before 817dd9b wrote it: on Bun it never ends unless the staged
  // command exits by itself.
  fs.mkdirSync(path.join(installed, "bin"), { recursive: true });
  fs.writeFileSync(path.join(installed, "package.json"), JSON.stringify({ name: "foldrun", version: "1.0.0" }));
  fs.writeFileSync(path.join(installed, "bin", "foldrun.mjs"), `import { pathToFileURL } from "node:url";
process.env.FOLDRUN_HANDED_OVER_FROM = ${JSON.stringify(installed)};
process.once("beforeExit", (code) => process.exit(code));
await import(pathToFileURL(${JSON.stringify(path.join(pkg, "bin", "foldrun.mjs"))}).href);
await new Promise(() => {});
`);
  const runtime = process.env.KODER_RUNTIME || process.execPath;
  const onBun = spawnSync(runtime, ["-e", "console.log(Boolean(process.versions.bun))"], { encoding: "utf8" }).stdout.trim() === "true";
  for (const [args, status, out] of [
    [["--version"], 0, new RegExp(`^foldrun ${own.replace(/\./g, "\\.")}`)],
    [["no-such-verb"], 1, null],
    [["help"], 0, /foldrun/],
  ] as const) {
    const r = spawnSync(runtime, [path.join(installed, "bin", "foldrun.mjs"), ...args], { encoding: "utf8", timeout: 60_000, killSignal: "SIGKILL", env: { ...process.env, FOLDRUN_HOME: home, CI: "1", FOLDRUN_NO_AUTO_UPDATE: "", NO_COLOR: "1" } });
    assert.equal(r.signal, null, `${args.join(" ")}: it ended by itself (${r.stderr.slice(0, 300)})`);
    if (!onBun) {
      assert.equal(r.stdout.trim(), "third ran", `${args.join(" ")}: on Node the newest active release runs, as before`);
      continue;
    }
    assert.equal(r.status, status, `${args.join(" ")}: ${r.stderr.slice(0, 300)}`);
    if (out) assert.match(r.stdout, out);
  }
});

test("on the CLI's runtime: an unmarked release is offered (stagedUpdate) and staged (stage) on Node, but on Bun neither — and its code is never run there (Codex)", { skip: process.platform === "win32" ? "symlinked node_modules" : false }, () => {
  const runtime = process.env.KODER_RUNTIME || process.execPath;
  const onBun = spawnSync(runtime, ["-e", "console.log(Boolean(process.versions.bun))"], { encoding: "utf8" }).stdout.trim() === "true";
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-bun-stage-"));
  const env = { FOLDRUN_HOME: home } as NodeJS.ProcessEnv;
  const pkgRoot = installedCopy();
  const vdir = versionsDir(env, pkgRoot);
  const ran = path.join(home, "ran");
  for (const v of ["99.5.0", "99.6.0"]) {
    const pkg = path.join(vdir, v, "node_modules", "foldrun");
    fs.mkdirSync(path.join(pkg, "bin"), { recursive: true });
    fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "foldrun", version: v }));
    // Run at all, it leaves a mark.
    fs.writeFileSync(path.join(pkg, "bin", "foldrun.mjs"), `import fs from "node:fs"; fs.appendFileSync(${JSON.stringify(ran)}, "${v}\\n"); console.log("foldrun ${v}");\n`);
  }
  fs.writeFileSync(path.join(vdir, "active.json"), JSON.stringify({ version: "99.5.0", for: fs.realpathSync(pkgRoot) }));
  const SU = pathToFileURL(path.join(import.meta.dirname, "..", "src", "self-update.mjs")).href;
  const js = `const m = await import(${JSON.stringify(SU)}); const env = { FOLDRUN_HOME: ${JSON.stringify(home)} }; const root = ${JSON.stringify(pkgRoot)};
console.log(JSON.stringify({ offered: m.stagedUpdate("27.1.0", env, root), staged: m.stage("99.6.0", env, root) }));`;
  const r = spawnSync(runtime, ["--input-type=module", "-e", js], { encoding: "utf8", env: { ...process.env, FOLDRUN_HOME: home } });
  assert.equal(r.status, 0, r.stderr);
  const got = JSON.parse(r.stdout.trim().split("\n").pop()!);
  // The staged release marked, the installed launcher not: on Bun still nothing to restart into, since /update restart
  // starts that launcher (Codex); marked too, it is offered.
  const offer = () => JSON.parse(spawnSync(runtime, ["--input-type=module", "-e", `const m = await import(${JSON.stringify(SU)}); console.log(JSON.stringify(m.stagedUpdate("27.1.0", { FOLDRUN_HOME: ${JSON.stringify(home)} }, ${JSON.stringify(pkgRoot)}) ?? null));`], { encoding: "utf8" }).stdout.trim());
  const active = JSON.parse(fs.readFileSync(path.join(vdir, "active.json"), "utf8")).version;
  fs.writeFileSync(path.join(vdir, active, "node_modules", "foldrun", "package.json"), JSON.stringify({ name: "foldrun", version: active, foldrun: { runsOnBun: true } }));
  assert.deepEqual(offer(), onBun ? null : { version: active, ready: true });
  fs.writeFileSync(path.join(pkgRoot, "package.json"), JSON.stringify({ name: "foldrun", version: "27.1.0", foldrun: { runsOnBun: true } }));
  assert.deepEqual(offer(), { version: active, ready: true });
  if (onBun) {
    assert.equal(got.offered, null, "nothing to restart into on Bun");
    assert.equal(got.staged, "99.6.0 does not run on Bun", "not made active");
    assert.equal(fs.existsSync(ran), false, "and its code never ran");
    assert.equal(JSON.parse(fs.readFileSync(path.join(vdir, "active.json"), "utf8")).version, "99.5.0");
  } else {
    assert.deepEqual(got.offered, { version: "99.5.0", ready: true });
    // On Node it is tried: its --version runs (it then fails the load probe — this fixture has no commands to load).
    assert.equal(fs.readFileSync(ran, "utf8"), "99.6.0\n");
  }
});

test("on the CLI's runtime: a fresh install is staged on Bun only when it says it runs there; on Node either way (Codex)", unix, () => {
  const runtime = process.env.KODER_RUNTIME || process.execPath;
  const onBun = spawnSync(runtime, ["-e", "console.log(Boolean(process.versions.bun))"], { encoding: "utf8" }).stdout.trim() === "true";
  const SU = pathToFileURL(path.join(import.meta.dirname, "..", "src", "self-update.mjs")).href;
  for (const marked of [true, false]) {
    const n = fakeNpm("27.2.0", { marked });
    const js = `const m = await import(${JSON.stringify(SU)}); console.log(JSON.stringify(m.checkAndUpdate({ current: "27.1.0", env: ${JSON.stringify(n.env)}, pkgRoot: ${JSON.stringify(npmCopy)} })));`;
    const r = spawnSync(runtime, ["--input-type=module", "-e", js], { encoding: "utf8", env: { ...process.env, ...n.env } });
    assert.equal(r.status, 0, r.stderr);
    const got = JSON.parse(r.stdout.trim().split("\n").pop()!);
    if (marked || !onBun) {
      assert.deepEqual(got, { did: "updated", latest: "27.2.0" }, `marked ${marked}`);
      assert.match(String(activeBin("27.1.0", n.env, npmCopy)), /27\.2\.0/);
    } else {
      assert.equal(got.did, "failed");
      assert.equal(got.error, "27.2.0 does not run on Bun");
      assert.equal(failedFix(got.error, "27.1.0"), "npm i -g foldrun@27.1.0 (or a newer release) installs one that does");
      assert.equal(activeBin("27.1.0", n.env, npmCopy), null, "nothing made active");
    }
  }
});

test("failedFix: any other failure is fixed by hand with @latest", () => {
  assert.equal(failedFix("npm install failed", "27.1.0"), "npm i -g foldrun@latest installs it by hand");
});

test("installedRunsHere: /update restart starts the installed copy again on Bun only when it says it runs there; always on Node", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-installed-"));
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "foldrun", version: "1.0.0" }));
  assert.equal(installedRunsHere(root, false), true);
  assert.equal(installedRunsHere(root, true), false);
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name: "foldrun", version: "1.0.0", foldrun: { runsOnBun: true } }));
  assert.equal(installedRunsHere(root, true), true);
});

test("a site's copy refused for its Node is sent to the site's setup, which brings the Node it needs", () => {
  const env = { FOLDRUN_HOME: fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-node-way-")) } as NodeJS.ProcessEnv;
  const site = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-node-pkg-"));
  fs.writeFileSync(path.join(site, "package.json"), JSON.stringify({ name: "cloudagent", version: "90.0.0" }));
  const said = failedFix("91.0.0 needs Node >=26; this computer runs v24.1.0", "90.0.0", env, site);
  assert.equal(said, `run the setup again, it installs the Node.js it needs: ${process.platform === "win32" ? "irm https://cloudagent.ir/claude-code.ps1 | iex" : "curl -fsSL https://cloudagent.ir/claude-code.sh | bash"}`);
});
