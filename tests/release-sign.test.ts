// A site install takes only a release signed by a pinned key (security review C-2, 22 Dec 2026): koder's
// daily update and the site's installers check koder.json.sig before anything is downloaded or installed.
import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { RELEASE_KEYS, verifyRelease, signRelease, keyLine } from "../src/self-update.mjs";
import { bundleManifest } from "../src/self-update.mjs";

const pair = () => {
  const { privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  return { pem, line: keyLine(pem) };
};
const ours = pair();
const theirs = pair();
const manifest = Buffer.from(JSON.stringify({ version: "27.3.0", file: "koder-27.3.0.tgz", sha256: "a".repeat(64), size: 9, node: ">=22" }, null, 2) + "\n");

test("a signature checks only the exact bytes, under a pinned P-256 key", () => {
  const sig = signRelease(manifest, ours.pem);
  assert.equal(verifyRelease(manifest, sig, [ours.line]), true);
  assert.equal(verifyRelease(manifest, sig, [theirs.line, ours.line]), true, "any pinned key (rotation)");
  assert.equal(verifyRelease(manifest, sig, [theirs.line]), false);
  assert.equal(verifyRelease(manifest, sig, []), false);
  assert.equal(verifyRelease(Buffer.concat([manifest, Buffer.from(" ")]), sig, [ours.line]), false);
  assert.equal(verifyRelease(manifest.subarray(0, -1), sig, [ours.line]), false, "not even the last newline");
  for (const junk of ["", "not base64!", "A".repeat(600), signRelease(Buffer.from("other"), ours.pem)]) assert.equal(verifyRelease(manifest, junk, [ours.line]), false, junk.slice(0, 20));
  // Another kind of key is never a pinned key: no algorithm is taken from the signature or the key.
  const ed = crypto.generateKeyPairSync("ed25519");
  const edSig = crypto.sign(null, manifest, ed.privateKey).toString("base64");
  assert.equal(verifyRelease(manifest, edSig, [ed.publicKey.export({ type: "spki", format: "der" }).toString("base64")]), false);
  assert.throws(() => signRelease(manifest, ed.privateKey.export({ type: "pkcs8", format: "pem" }).toString()), /not an ECDSA P-256 key/);
  assert.equal(verifyRelease(manifest, sig, ["junk"]), false);
});

const cosign = spawnSync("cosign", ["version"], { encoding: "utf8" }).status === 0;
test("cosign checks what the release job signs, and koder checks what cosign signs", { skip: cosign ? false : "no cosign here" }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "release-cosign-"));
  try {
    fs.writeFileSync(path.join(dir, "koder.json"), manifest);
    fs.writeFileSync(path.join(dir, "koder.json.sig"), signRelease(manifest, ours.pem));
    fs.writeFileSync(path.join(dir, "pub.pem"), crypto.createPublicKey(ours.pem).export({ type: "spki", format: "pem" }));
    const v = spawnSync("cosign", ["verify-blob", "--key", "pub.pem", "--signature", "koder.json.sig", "--insecure-ignore-tlog=true", "koder.json"], { cwd: dir, encoding: "utf8" });
    assert.equal(v.status, 0, v.stderr);
    // cosign's own key and bundle: the bundle's signature is the .sig.
    const env = { ...process.env, COSIGN_PASSWORD: "" };
    assert.equal(spawnSync("cosign", ["generate-key-pair"], { cwd: dir, env }).status, 0);
    const s = spawnSync("cosign", ["sign-blob", "--yes", "--key", "cosign.key", "--bundle", "b.json", "--use-signing-config=false", "--tlog-upload=false", "koder.json"], { cwd: dir, env, encoding: "utf8" });
    assert.equal(s.status, 0, s.stderr);
    const sig = JSON.parse(fs.readFileSync(path.join(dir, "b.json"), "utf8")).messageSignature.signature;
    assert.equal(verifyRelease(manifest, sig, [keyLine(fs.readFileSync(path.join(dir, "cosign.pub"), "utf8"))]), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const NODE_OPTIONS = process.env.NODE_OPTIONS;
/** fetch in the children fetchOne starts: `files` by URL, a 404 for the rest; every URL asked is logged. */
function serve(t: TestContext, files: Record<string, Buffer | string>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "release-serve-"));
  const preload = path.join(dir, "fetch.mjs");
  const log = path.join(dir, "asked.log");
  fs.writeFileSync(log, "");
  const body = Object.fromEntries(Object.entries(files).map(([k, v]) => [k, Buffer.from(v).toString("base64")]));
  fs.writeFileSync(preload, `import fs from "node:fs";
const files = ${JSON.stringify(body)};
globalThis.fetch = async (url) => {
  fs.appendFileSync(${JSON.stringify(log)}, url + "\\n");
  return url in files ? new Response(Buffer.from(files[url], "base64")) : new Response("no", { status: 404 });
};`);
  process.env.NODE_OPTIONS = `--import=${pathToFileURL(preload).href}`;
  t.after(() => {
    if (NODE_OPTIONS === undefined) delete process.env.NODE_OPTIONS;
    else process.env.NODE_OPTIONS = NODE_OPTIONS;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return () => fs.readFileSync(log, "utf8").split("\n").filter(Boolean);
}

const source = "https://cloudagent.ir/koder";
const unix = { skip: process.platform === "win32" ? "fetch is stood in for through NODE_OPTIONS" : false };
const pinned = [ours.line];
const release = { version: "27.3.0", file: "koder-27.3.0.tgz", sha256: "a".repeat(64) };

test("koder's update takes a site release signed by a pinned key", unix, (t) => {
  const asked = serve(t, { [`${source}/koder.json`]: manifest, [`${source}/koder.json.sig`]: signRelease(manifest, ours.pem) });
  assert.deepEqual(bundleManifest(source, {}, pinned), release);
  assert.deepEqual(asked(), [`${source}/koder.json`, `${source}/koder.json.sig`]);
});

test("koder's update refuses a site release whose signature is missing, wrong or another key's", unix, (t) => {
  const changed = Buffer.from(manifest.toString().replace("a".repeat(64), "b".repeat(64)));
  for (const [files, why] of [
    [{ [`${source}/koder.json`]: manifest }, /no signature/],
    [{ [`${source}/koder.json`]: changed, [`${source}/koder.json.sig`]: signRelease(manifest, ours.pem) }, /not signed by a key this koder trusts/],
    [{ [`${source}/koder.json`]: manifest, [`${source}/koder.json.sig`]: signRelease(manifest, theirs.pem) }, /not signed by a key this koder trusts/],
    [{ [`${source}/koder.json`]: manifest, [`${source}/koder.json.sig`]: "<html>" }, /not signed by a key this koder trusts/],
  ] as const) {
    serve(t, files);
    const got = bundleManifest(source, {}, pinned);
    assert.ok("error" in got, JSON.stringify(got));
    assert.match(String(got.error), why);
  }
});

test("no variable adds a key: a release signed only by a key the environment names is refused while a real one is pinned", unix, (t) => {
  serve(t, { [`${source}/koder.json`]: manifest, [`${source}/koder.json.sig`]: signRelease(manifest, theirs.pem) });
  const env = { FOLDRUN_TEST_RELEASE_KEY: theirs.line, KODER_TEST_RELEASE_KEY: theirs.line } as NodeJS.ProcessEnv;
  const got = bundleManifest(source, env, pinned);
  assert.ok("error" in got, JSON.stringify(got));
  assert.match(String(got.error), /not signed by a key this koder trusts/);
});

test("no folder for koder.json (a full disk) is an answer, not a throw out of the update check", (t) => {
  const tmp = process.env.TMPDIR;
  t.after(() => {
    if (tmp === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = tmp;
  });
  process.env.TMPDIR = path.join(os.tmpdir(), `no-such-${crypto.randomUUID()}`, "deeper");
  const got = bundleManifest(source, {}, pinned);
  assert.ok("error" in got, JSON.stringify(got));
  assert.match(String(got.error), /could not make a folder for cloudagent\.ir's release here \(ENOENT\)/);
});

test("with no key pinned, a site release is read as before and no signature is asked for", unix, (t) => {
  const asked = serve(t, { [`${source}/koder.json`]: manifest });
  assert.deepEqual(bundleManifest(source, {}), release);
  assert.deepEqual(asked(), [`${source}/koder.json`]);
});

// The site's installer (scripts/install-site.sh), with curl and npm stood in for: it stops before the
// package is downloaded when the signature does not check, and goes on to npm when it does.
function installer(files: Record<string, Buffer | string>, env: Record<string, string>, keys: readonly string[] = [], npm = "exit 1", prepare?: (dir: string) => void, inspect?: (dir: string) => void) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "install-site-"));
  try {
    const bin = path.join(dir, "bin"), site = path.join(dir, "site"), home = path.join(dir, "home");
    for (const d of [bin, site, home]) fs.mkdirSync(d);
    for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(site, name), data);
    fs.writeFileSync(path.join(dir, "asked.log"), "");
    fs.writeFileSync(path.join(bin, "curl"), `#!/bin/sh
while [ $# -gt 0 ]; do case "$1" in -o) out="$2"; shift ;; http*) url="$1" ;; esac; shift; done
echo "$url" >>"${dir}/asked.log"
f="${site}/\${url##*/}"
[ -f "$f" ] || exit 22
cp "$f" "$out"
`, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, "npm"), `#!/bin/sh\necho "npm $*" >>"${dir}/asked.log"\n${npm}\n`, { mode: 0o755 });
    prepare?.(dir);
    // Filled as the site fills it.
    const script = path.join(dir, "install.sh");
    fs.writeFileSync(script, fs.readFileSync(path.join(import.meta.dirname, "..", "scripts", "install-site.sh"), "utf8")
      .replaceAll("__SITE_URL__", "https://cloudagent.ir").replaceAll("__SITE_HOST__", "cloudagent.ir").replaceAll("__SITE__", "cloudagent.ir")
      // The keys this test pins, where a release pins its own.
      .replace(/^RELEASE_KEYS=""$/m, `RELEASE_KEYS="${keys.join(" ")}"`));
    const r = spawnSync("sh", [script], {
      encoding: "utf8",
      env: { PATH: `${bin}:${path.dirname(process.execPath)}:/usr/bin:/bin`, HOME: home, TMPDIR: os.tmpdir(), ...env },
    });
    inspect?.(dir);
    return { status: r.status, out: r.stdout + r.stderr, asked: fs.readFileSync(path.join(dir, "asked.log"), "utf8") };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// A package file as a release carries it: a real .tgz with package/package.json (the installer reads the name first).
function packageTgz(name = "foldrun"): Buffer {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "install-site-pkg-"));
  try {
    fs.mkdirSync(path.join(dir, "package"));
    fs.writeFileSync(path.join(dir, "package", "package.json"), JSON.stringify({ name, version: "27.3.0" }));
    const r = spawnSync("tar", ["-czf", "p.tgz", "package"], { cwd: dir });
    assert.equal(r.status, 0, String(r.stderr));
    return fs.readFileSync(path.join(dir, "p.tgz"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("the site's installer checks koder.json's signature before downloading the package", unix, () => {
  const tgz = packageTgz();
  const json = Buffer.from(JSON.stringify({ version: "27.3.0", file: "koder-27.3.0.tgz", sha256: crypto.createHash("sha256").update(tgz).digest("hex") }) + "\n");
  const good = installer({ "koder.json": json, "koder.json.sig": signRelease(json, ours.pem), "koder-27.3.0.tgz": tgz }, {}, pinned);
  assert.match(good.asked, /koder\.json\.sig\n.*koder-27\.3\.0\.tgz\n.*npm install/s, good.out);
  for (const [files, why] of [
    [{ "koder.json": json, "koder-27.3.0.tgz": tgz }, /has no signature/],
    [{ "koder.json": json, "koder.json.sig": signRelease(json, theirs.pem), "koder-27.3.0.tgz": tgz }, /not signed by a key this installer trusts/],
  ] as const) {
    const bad = installer(files, {}, pinned);
    assert.equal(bad.status, 1, bad.out);
    assert.match(bad.out, why);
    assert.doesNotMatch(bad.asked, /\.tgz|npm/, "nothing downloaded, nothing installed");
  }
  // A key only the environment names signs nothing past the pinned one.
  const named = installer({ "koder.json": json, "koder.json.sig": signRelease(json, theirs.pem), "koder-27.3.0.tgz": tgz }, { KODER_TEST_RELEASE_KEY: theirs.line }, pinned);
  assert.equal(named.status, 1, named.out);
  assert.match(named.out, /not signed by a key this installer trusts/);
  assert.doesNotMatch(named.asked, /\.tgz|npm/);
  // No key pinned: as before, no signature asked for.
  const before = installer({ "koder.json": json, "koder-27.3.0.tgz": tgz }, {});
  assert.doesNotMatch(before.asked, /\.sig/);
  assert.match(before.asked, /npm install/);
});

// An install stopped part way leaves npm's temporary folder (.foldrun-XXXXXXXX) beside the old copy,
// and the next npm install stops with ENOTEMPTY (a tester's Mac, 23 Dec 2026): the installer clears
// npm's leftovers before it runs npm, and when npm still stops, removes the old copy and runs it once more.
test("the site's installer clears an interrupted install's leftovers and tries npm once more", unix, () => {
  const tgz = packageTgz("foldrun");
  const json = Buffer.from(JSON.stringify({ version: "27.3.0", file: "koder-27.3.0.tgz", sha256: crypto.createHash("sha256").update(tgz).digest("hex") }) + "\n");
  let leftover = true, old = true;
  // The first npm run fails, the second succeeds (then no program is in place: the run stops after npm).
  const npm = `[ "$1" = install ] || exit 1; if [ -f "$HOME/npm-ran" ]; then exit 0; fi; : >"$HOME/npm-ran"; exit 1`;
  const r = installer({ "koder.json": json, "koder-27.3.0.tgz": tgz }, {}, [], npm,
    (dir) => {
      const modules = path.join(dir, "home", ".koder", "lib", "node_modules");
      fs.mkdirSync(path.join(modules, ".foldrun-N5OjgxYg", "lib"), { recursive: true });
      fs.mkdirSync(path.join(modules, "foldrun", "bin"), { recursive: true });
      fs.writeFileSync(path.join(modules, ".foldrun-N5OjgxYg", "lib", "x.js"), "");
    },
    (dir) => {
      const modules = path.join(dir, "home", ".koder", "lib", "node_modules");
      leftover = fs.existsSync(path.join(modules, ".foldrun-N5OjgxYg"));
      old = fs.existsSync(path.join(modules, "foldrun"));
    });
  assert.equal((r.asked.match(/npm install/g) ?? []).length, 2, r.out);
  assert.match(r.out, /trying once more/);
  assert.doesNotMatch(r.out, /npm could not install the package/);
  assert.equal(leftover, false, "npm's temporary folder is gone");
  assert.equal(old, false, "the old copy went before the second try");
});

test("the site's installers pin the same keys as koder", () => {
  for (const f of ["install-site.sh", "install-site.ps1"]) {
    const text = fs.readFileSync(path.join(import.meta.dirname, "..", "scripts", f), "utf8");
    const line = /^\s*\$?(?:RELEASE_KEYS|releaseKeys)\s*=\s*"([^"]*)"/m.exec(text);
    assert.ok(line, `${f} has a pinned key line`);
    assert.deepEqual(line[1].split(/\s+/).filter(Boolean), [...RELEASE_KEYS], f);
  }
});

test("the Windows installer's check (run by node from a file) takes the same signatures", () => {
  const ps1 = fs.readFileSync(path.join(import.meta.dirname, "..", "scripts", "install-site.ps1"), "utf8");
  const code = /\$verify = @'\r?\n([\s\S]*?)\r?\n'@/.exec(ps1)?.[1];
  assert.ok(code, "the check is a here-string");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "install-ps1-"));
  try {
    const at = (n: string) => path.join(dir, n);
    fs.writeFileSync(at("verify.mjs"), code);
    fs.writeFileSync(at("koder.json"), manifest);
    const check = (sig: string, ...keys: string[]) => {
      fs.writeFileSync(at("koder.json.sig"), sig);
      return spawnSync(process.execPath, [at("verify.mjs"), at("koder.json"), at("koder.json.sig"), ...keys]).status;
    };
    assert.equal(check(signRelease(manifest, ours.pem), theirs.line, ours.line), 0);
    assert.equal(check(signRelease(manifest, theirs.pem), ours.line), 1);
    assert.equal(check(signRelease(Buffer.from("other"), ours.pem), ours.line), 1);
    assert.equal(check("<html>", ours.line), 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the release job signs koder.json, and refuses to ship one its own koder would refuse", async () => {
  const { signFile, pinnedAt } = await import("../scripts/release-key.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "release-job-"));
  try {
    const file = path.join(dir, "koder.json");
    fs.writeFileSync(file, manifest);
    assert.equal(signFile(file, { key: undefined, pinned: [] }), null, "no key, none pinned: unsigned, as before");
    assert.equal(fs.existsSync(`${file}.sig`), false);
    assert.throws(() => signFile(file, { key: undefined, pinned: [ours.line] }), /KODER_SIGNING_KEY is not set/);
    assert.throws(() => signFile(file, { key: theirs.pem, pinned: [ours.line] }), /not one of the keys this release pins/);
    assert.equal(fs.existsSync(`${file}.sig`), false, "nothing written for a key the release does not pin");
    assert.equal(signFile(file, { key: ours.pem, pinned: [ours.line] }), `${file}.sig`);
    assert.equal(verifyRelease(manifest, fs.readFileSync(`${file}.sig`, "utf8"), [ours.line]), true);
    // The tree being packed decides: one from before signing pins nothing.
    assert.deepEqual(pinnedAt(dir), []);
    assert.deepEqual(pinnedAt(path.join(import.meta.dirname, "..")), [...RELEASE_KEYS]);
    // Read from the source as written, a key and all.
    fs.mkdirSync(path.join(dir, "src"));
    fs.writeFileSync(path.join(dir, "src", "self-update.mjs"), `export const RELEASE_KEYS = Object.freeze(/** @type {string[]} */ ([\n  "${ours.line}",\n  "${theirs.line}",\n]));\n`);
    assert.deepEqual(pinnedAt(dir), [ours.line, theirs.line]);
    fs.writeFileSync(path.join(dir, "src", "self-update.mjs"), `export const RELEASE_KEYS = [\n  "${ours.line}",\n];\n`);
    assert.throws(() => pinnedAt(dir), /not in the form this reads/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
