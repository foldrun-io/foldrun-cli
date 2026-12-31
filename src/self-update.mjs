// The CLI keeps itself current (owner, 20 Nov 2026: "auto-update").
//
// Install beside, switch at start — never replace a live install:
//   - Once a day a detached child asks npm for foldrun@latest. A newer minor
//     or patch is installed into a folder of its own (`npm install
//     --prefix`, --ignore-scripts), smoke-tested (its own `--version` must
//     exit 0 and say <v>), and only then made active.
//   - Each start of the installed foldrun hands over to its active version
//     when that is newer (bin/foldrun.mjs, in the same process). Nothing a
//     running command has loaded is replaced, and a download cut off leaves
//     only a temporary folder.
//   - The next start says so in one line. A new MAJOR is taken the same way
//     (owner, 16 Dec 2026: every person gets every release on their own,
//     not only those who run `foldrun update`); until then a major was only
//     announced. It is made active only once it starts here (its --version,
//     the load probe), so one that needs a newer Node is never switched to.
//   - The active version and the one before stay. Any other replaced
//     version is kept only while something runs on it (FOL-542): each
//     process started from a staged version — a command, the background
//     child, a code worker — writes versions/<v>/.running/<pid> and takes it
//     out when it exits; a crash leaves it, and a pid that is not alive holds
//     nothing. A start registers the version it hands over to BEFORE loading
//     it, then looks again that it is still there. A replaced version goes
//     once it was replaced over an hour ago (a start may still be loading
//     it), no live process holds it and its own package.json says it
//     registers (`"foldrun": { "registersRunning": true }` — a release
//     before that leaves no pid file, so its empty .running proves nothing);
//     and after a week whatever the pid files say. An unreadable .running
//     counts as in use.
//   - On Bun, a start hands over only to a release whose package.json says
//     `"foldrun": { "runsOnBun": true }`; an older one is not run there, and
//     the installed copy runs the command itself (selectStaged).
//     Nothing is deleted at a start: it decides without the lock whether
//     anything may go, and only then renames it, under the lock, to
//     versions/.trash-<v>-<random>; a detached child deletes the trash.
//     17 kept versions were 15,000 folders, too many for koder's index of
//     foldrun's own folders to finish.
//     FOLDRUN_NO_AUTO_UPDATE=1 turns all of it off, hand-over included —
//     the way back if a release misbehaves.
// Every installation keeps its own record, versions and notices under
// ~/.foldrun/updates/<id> (two Node versions with a global foldrun each
// never roll each other back). Only for the copy `npm i -g` installed:
// never a git checkout, an npx cache or a version a project pins. The
// background check never runs in CI or without a terminal.
//
// npm is the one that ships with this Node or the first on an absolute PATH
// entry (never a project's own: it runs from the home folder, so no
// project .npmrc either), without FOLDRUN_* variables in its environment
// (Codex review, 20 Nov 2026).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { foldrunDirs } from "./dirs.mjs";
import { apiOfAlias, defaultPlatform } from "./credentials.mjs";
import { apiOf, originOf, routeFor } from "./routes.mjs";
import { envSiteUrl, homeSite, platformOf, readSavedSite } from "./site.mjs";
import { ownFile, packageAt } from "./package.mjs";

export const CHECK_EVERY_MS = 24 * 60 * 60 * 1000;
const LOCK_STALE_MS = 30 * 60 * 1000;
/** A week after a version stops being the active one, it is deleted whatever runs on it. */
const RETIRED_KEEP_MS = 7 * 24 * 60 * 60 * 1000;
/** Before an hour, it is kept even with no process on it: a start may be loading it. */
const RETIRED_GRACE_MS = 60 * 60 * 1000;
/** In a version's folder: one file for each process running from it, named by its pid. */
const RUNNING = ".running";
const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

const OWN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/** The person's choice, auto-update on or off (owner, 26 Nov 2026, FOL-335): kept with what they
 *  write (the config folder), read by every start. */
const settingFile = (env = process.env) => path.join(path.resolve(foldrunDirs(env).config), ownFile("update.json"));
/** cloudagent's package has a choice of its own; until one is made there, the one made before the packages split holds. */
const readSetting = (env = process.env) => (fs.existsSync(settingFile(env)) ? readJson(settingFile(env)) : readJson(path.join(path.resolve(foldrunDirs(env).config), "update.json")));

/**
 * Whether foldrun looks for and installs updates by itself. FOLDRUN_NO_AUTO_UPDATE=1 wins (and also
 * stops the hand-over, the way back from a bad release); the setting only stops the daily check and
 * the background install — a version `foldrun update` or `/update` took still runs.
 * @returns {{ on: boolean, by: "env" | "setting" | "default" }}
 */
export function autoUpdateSetting(env = process.env) {
  if (off(env)) return { on: false, by: "env" };
  const auto = readSetting(env).auto;
  return auto === false ? { on: false, by: "setting" } : { on: true, by: auto === true ? "setting" : "default" };
}

/** Turn auto-update on or off for this computer's foldrun (throws when it could not be saved). */
export function setAutoUpdate(/** @type {boolean} */ on, env = process.env) {
  writeJsonOrThrow(settingFile(env), { ...readSetting(env), auto: on });
}

// ------------------------------------------------------------- signed site releases
//
// A site install (cloudagent.ir): the site and the edge in front of it serve koder's package and its
// sha256 from one origin, so a checksum from there proves nothing about who made it (security review
// C-2, 22 Dec 2026). The release job signs koder.json with a key held outside the site (a CI secret, or
// a KMS key through cosign); koder and the site's installers check it against the public keys pinned
// here before they install or update. Here and not in a module of its own: an idle session loads this
// file anyway (tests/cli-code-light.test.ts). scripts/RELEASE-SIGNING.md: making, pinning, rotating.
//
// The signature is cosign's: ECDSA P-256 over SHA-256 of the file's exact bytes, DER, base64, in
// <file>.sig beside it (`cosign sign-blob --key …` makes the same; `cosign verify-blob --key pub.pem
// --signature koder.json.sig --insecure-ignore-tlog=true koder.json` checks one by hand).

/** The public keys a release may be signed with: SPKI DER, base64, one line each. Two from the first
 *  pin on (the signing key and an offline spare), so a lost or leaked key is replaced by a release
 *  the other one signs. Empty: nothing is pinned yet and nothing is checked. */
export const RELEASE_KEYS = Object.freeze(/** @type {string[]} */ ([]));

/** A pinned key, or null when it is not an ECDSA P-256 public key. @param {string} line */
function publicKey(line) {
  try {
    const key = crypto.createPublicKey({ key: Buffer.from(line, "base64"), format: "der", type: "spki" });
    return key.asymmetricKeyType === "ec" && key.asymmetricKeyDetails?.namedCurve === "prime256v1" ? key : null;
  } catch {
    return null;
  }
}

/** True when `sig` (base64 DER, as in a .sig file) signs exactly `bytes` under one of `keys`.
 *  @param {Buffer | Uint8Array} bytes @param {string} sig @param {readonly string[]} keys */
export function verifyRelease(bytes, sig, keys) {
  const text = String(sig ?? "").trim();
  if (!text || text.length > 512 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return false;
  const der = Buffer.from(text, "base64");
  return keys.some((line) => {
    const key = publicKey(line);
    try {
      return key !== null && crypto.verify("sha256", bytes, key, der);
    } catch {
      return false;
    }
  });
}

/** The .sig text for `bytes` under a PEM private key (the release job's). @param {Buffer | Uint8Array} bytes @param {string} privatePem */
export function signRelease(bytes, privatePem) {
  const key = crypto.createPrivateKey(privatePem);
  if (key.asymmetricKeyType !== "ec" || key.asymmetricKeyDetails?.namedCurve !== "prime256v1") throw new Error("the signing key is not an ECDSA P-256 key");
  return crypto.sign("sha256", bytes, key).toString("base64") + "\n";
}

/** A key's line for RELEASE_KEYS: SPKI DER, base64. @param {string} pem a public or private PEM key */
export function keyLine(pem) {
  return crypto.createPublicKey(pem).export({ type: "spki", format: "der" }).toString("base64");
}

// ------------------------------------------------------------- where releases come from
//
// npm's registry (`foldrun@latest`), unless this is the cloudagent package or was installed from a site's own package
// (cloudagent.ir/install.sh, owner 6 Dec 2026: npm is unreliable from Iran, and its package name is
// foldrun's): the installer writes install.json in the config folder, { source, prefix }, and the
// daily check then follows that same source — its koder.json names the version, the file and its
// sha256 (scripts/bundle.mjs), and the file is installed offline, every dependency inside it.
// A source is used only when it is in UPDATE_SOURCES (a written file cannot send koder elsewhere);
// FOLDRUN_TEST_UPDATE_SOURCE adds a loopback one, for the tests.

/** The sites a bundle install may update from. `/koder` serves the foldrun package to installs from before the
 *  split (28 Dec 2026), whose updater asks for koder.json and a package named foldrun; `/cli` the cloudagent one. */
export const UPDATE_SOURCES = Object.freeze(["https://cloudagent.ir/koder", "https://cloudagent.ir/cli"]);
/** What a site calls a package's release files: <name>.json, <name>-<v>.tgz, <name>-bundle.json inside it. */
export const bundleName = (/** @type {string} */ pkg) => (pkg === "cloudagent" ? "cloudagent" : "koder");
const LOOPBACK_SOURCE = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\/[A-Za-z0-9/_-]*$/;
const installFile = (env = process.env, pkg = packageAt(PKG_ROOT)) => path.join(path.resolve(foldrunDirs(env).config), ownFile("install.json", pkg));

/** What the installer recorded, when it names an approved source: { source, prefix? }; else null (npm). */
export function bundleInstall(env = process.env, pkgRoot = PKG_ROOT) {
  const pkg = packageAt(pkgRoot);
  const j = readJson(installFile(env, pkg));
  const source = typeof j.source === "string" ? j.source.replace(/\/+$/, "") : "";
  const test = env.FOLDRUN_TEST_UPDATE_SOURCE;
  const ok = UPDATE_SOURCES.includes(source) || (typeof test === "string" && test.replace(/\/+$/, "") === source && LOOPBACK_SOURCE.test(source));
  if (!ok || typeof j.prefix !== "string" || !path.isAbsolute(j.prefix)) return null;
  // The record is the copy the installer put in its prefix: another copy on this computer (an npm global
  // one) sharing the config folder keeps updating from npm (Codex).
  const prefix = j.prefix;
  if (![path.join(prefix, "lib", "node_modules", pkg), path.join(prefix, "node_modules", pkg)].some((d) => copyId(d) === copyId(pkgRoot))) return null;
  // And the copy there is still the site's package (scripts/bundle.mjs marks it), not npm's put over it (Codex).
  if (!fs.existsSync(path.join(pkgRoot, `${bundleName(pkg)}-bundle.json`))) return null;
  return { source, prefix };
}

/** The site this copy's releases come from, or null for npm's registry: the one that installed it, and cloudagent.ir
 *  for every other cloudagent copy. That name is never asked of the registry: npm refused it to us (28 Dec 2026), and
 *  whoever is given it one day would be handed our people's computers. */
const releaseSite = (env = process.env, pkgRoot = PKG_ROOT) => bundleInstall(env, pkgRoot) ?? (packageAt(pkgRoot) === "cloudagent" ? { source: cliSource(env) } : null);

/** Where release notes and errors say a version comes from: the source's host, or npm. */
export const sourceName = (env = process.env) => {
  const b = releaseSite(env);
  return b ? new URL(b.source).host : "npm";
};

/** A small script node runs to fetch one URL: no redirect followed (the site answers itself), a size
 *  limit counted as the bytes arrive (Codex), bytes to a file (printing their sha256) or text to stdout. */
const FETCH_ONE = `const [url, out, max, mode] = process.argv.slice(1);
const res = await fetch(url, { redirect: "error", headers: { accept: out ? "application/octet-stream" : "application/json" } });
if (res.status !== 200) { console.error("HTTP " + res.status + " from " + new URL(url).host); process.exit(1); }
const fs = await import("node:fs"), hash = (await import("node:crypto")).createHash("sha256");
const fd = out ? fs.openSync(out, "wx", 0o600) : null;
const parts = [];
let size = 0;
for await (const chunk of res.body ?? []) {
  size += chunk.length;
  if (size > Number(max)) { console.error("too large"); if (fd !== null) { fs.closeSync(fd); fs.rmSync(out, { force: true }); } process.exit(1); }
  if (fd !== null) { fs.writeSync(fd, chunk); hash.update(chunk); } else parts.push(chunk);
}
if (fd !== null) { fs.closeSync(fd); console.log(hash.digest("hex")); }
else {
  const body = Buffer.concat(parts).toString("utf8");
  process.stdout.write(mode === "version" ? JSON.stringify({ body, cli: res.headers.get("x-foldrun-cli") }) : body);
}`;

/** GET `url` in a child (this module is synchronous), bounded; to `out` when given. */
function fetchOne(/** @type {string} */ url, /** @type {string} */ out, /** @type {number} */ max, /** @type {number} */ timeoutMs, mode = "") {
  /** @type {NodeJS.ProcessEnv} */
  const clean = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(FOLDRUN|KODER|CLOUDAGENT)_/i.test(k)) clean[k] = v;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", FETCH_ONE, url, out, String(max), mode], { encoding: "utf8", cwd: os.homedir(), timeout: timeoutMs, killSignal: "SIGKILL", stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env: clean });
  if (r.status !== 0 || r.error) return { ok: false, out: "", err: (String(r.stderr || r.error?.message || `exit ${r.status}`).trim().split("\n").pop() ?? "").slice(0, 300) };
  return { ok: true, out: String(r.stdout ?? "").trim(), err: "" };
}

/** The default platform's CLI release, from a credential-free probe. */
function platformCliVersion(env = process.env) {
  try {
    const address = apiOfAlias(env.FOLDRUN_URL, {}, env) || env.FOLDRUN_URL || (env.FOLDRUN_TOKEN && envSiteUrl(env)) || defaultPlatform(env) ||
      envSiteUrl(env) || platformOf(readSavedSite(env)?.brand ?? homeSite());
    const url = new URL(address);
    const origin = originOf(url.origin);
    if (!origin || url.username || url.password) return null;
    const route = routeFor(foldrunDirs(env).state, apiOf(origin));
    const got = fetchOne(`${route}/v1/version`, "", 64 * 1024, 3_000, "version");
    if (!got.ok) return null;
    const { body, cli } = JSON.parse(got.out);
    let version;
    try { version = JSON.parse(body)?.packages?.cli; } catch {}
    return [version, cli].find((v) => typeof v === "string" && VERSION.test(v)) ?? null;
  } catch {
    return null;
  }
}

/** The source's <name>.json (koder.json, cloudagent.json: bundleName), checked: { version, file, sha256 }, or { error }. With a release key pinned
 *  (RELEASE_KEYS above), only when koder.json.sig signs its exact bytes under one of them. `keys` is
 *  for the tests, which pin their own; nothing in the environment adds a key (a key a variable could
 *  add would sign past the pinned ones). Never throws: a full disk is an { error } too. */
export function bundleManifest(/** @type {string} */ source, env = process.env, /** @type {readonly string[]} */ keys = RELEASE_KEYS, name = "koder") {
  const host = new URL(source).host;
  /** @type {string | null} */
  let dir = null;
  try {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "koder-manifest-"));
    // To a file, as it came: the signature is over the bytes, last newline and all.
    const at = path.join(dir, `${name}.json`);
    const got = fetchOne(`${source}/${name}.json`, at, 64 * 1024, 30_000);
    if (!got.ok) return { error: got.err || "no answer" };
    const bytes = fs.readFileSync(at);
    if (keys.length) {
      const sig = fetchOne(`${source}/${name}.json.sig`, "", 4096, 30_000);
      if (!sig.ok) return { error: `${host} has no signature for its release (${sig.err || "no answer"}) — nothing was installed` };
      if (!verifyRelease(bytes, sig.out, keys)) return { error: `${host}'s release is not signed by a key this program trusts — nothing was installed` };
    }
    const j = JSON.parse(bytes.toString("utf8"));
    if (!VERSION.test(String(j.version)) || j.file !== `${name}-${j.version}.tgz` || !/^[0-9a-f]{64}$/.test(String(j.sha256))) return { error: `${host} answered something that is not a release` };
    return { version: String(j.version), file: String(j.file), sha256: String(j.sha256) };
  } catch (err) {
    // No folder for it (a full disk, an unwritable TMPDIR): this computer's fault, not the site's.
    if (!dir) return { error: `could not make a folder for ${host}'s release here (${/** @type {NodeJS.ErrnoException} */ (err)?.code ?? "error"})` };
    return { error: `${host} answered something that is not a release` };
  } finally {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Where the cloudagent package comes from: for an install from before the split (src/move.mjs), and for a copy with no record of its site. */
export function cliSource(env = process.env) {
  const test = env.FOLDRUN_TEST_UPDATE_SOURCE?.replace(/\/+$/, "");
  return test && LOOPBACK_SOURCE.test(test) ? test : "https://cloudagent.ir/cli";
}

/** A manifest's package fetched to `to` and checked against its sha256; null, or why not. @param {{ file: string, sha256: string }} m */
export function fetchBundle(/** @type {string} */ source, m, /** @type {string} */ to) {
  const got = fetchOne(`${source}/${m.file}`, to, 200 * 1024 * 1024, 10 * 60_000);
  if (!got.ok) return got.err || "the download failed";
  return got.out === m.sha256 ? null : `the download from ${new URL(source).host} does not match its sha256`;
}

/** npm puts a site's package under `prefix` as a global one, commands and all, with no registry; null, or why not. */
export function installBundle(/** @type {string} */ prefix, /** @type {string} */ file, env = process.env) {
  const got = npm(["install", "-g", "--prefix", prefix, "--offline", "--ignore-scripts", "--bin-links=true", file], 5 * 60_000, env);
  return got.ok ? null : got.err || "npm install failed";
}

/** Set by the global copy for the staged one it hands over to. */
export const HANDED_OVER = "FOLDRUN_HANDED_OVER_FROM";

/** Where staged updates are kept: ~/.foldrun, FOLDRUN_HOME, or the XDG cache folder (dirs.mjs); always absolute. */
export function homeDir(env = process.env) {
  return path.resolve(foldrunDirs(env).cache);
}

/** What a child started from the home folder is told: a FOLDRUN_HOME made absolute when one is set — and none otherwise, so it reads the same layout from the same environment. */
const homeEnv = (/** @type {NodeJS.ProcessEnv} */ env) => (env.FOLDRUN_HOME ? { FOLDRUN_HOME: path.resolve(env.FOLDRUN_HOME) } : {});

/** A copy's identity: its real folder (a symlinked global bin resolves to it). */
const copyId = (/** @type {string} */ root) => {
  try {
    return fs.realpathSync(root);
  } catch {
    return path.resolve(root);
  }
};

const updatesRoot = (env = process.env) => path.join(homeDir(env), "updates");

// A staged copy runs on behalf of the global copy that handed over: it
// checks, stages and announces as that copy, so it updates itself later.
// Read once and taken out of the environment, so a command an agent runs (a
// project's own pinned foldrun, say) never inherits it.
const handedFrom = process.env[HANDED_OVER];
delete process.env[HANDED_OVER];
const PKG_ROOT =
  handedFrom && path.isAbsolute(handedFrom) && copyId(OWN_ROOT).startsWith(copyId(updatesRoot()) + path.sep) ? handedFrom : OWN_ROOT;

/** The version folder (updates/<id>/versions/<v>) this copy is staged in, or null: a global install, a
 *  checkout, an npx cache, a project's own copy. */
const OWN_VERSION_DIR = (() => {
  try {
    const real = copyId(OWN_ROOT);
    const vdir = path.dirname(path.dirname(real));
    const ok =
      path.basename(path.dirname(real)) === "node_modules" &&
      VERSION.test(path.basename(vdir)) &&
      path.basename(path.dirname(vdir)) === "versions" &&
      vdir.startsWith(copyId(updatesRoot()) + path.sep);
    return ok ? vdir : null;
  } catch {
    return null;
  }
})();
/** Version folders this process wrote its pid file in, and how many times each was tried. */
const held = new Set();
/** @type {Map<string, number>} */
const holdTries = new Map();

/**
 * Write versions/<v>/.running/<pid> (this process's start time) in the version folder `dir`, taken out
 * when the process exits. Never creates the version folder itself: a version gone already is not
 * brought back as a stub. A failed write is tried once more at the next call (the next start, the
 * session's next turn), then given up. Whether this process now holds `dir`. Never throws.
 */
function holdDir(/** @type {string} */ dir) {
  if (held.has(dir)) return true;
  const tries = holdTries.get(dir) ?? 0;
  if (tries >= 2) return false;
  holdTries.set(dir, tries + 1);
  try {
    const run = path.join(dir, RUNNING);
    try {
      fs.mkdirSync(run, { mode: 0o700 });
    } catch (e) {
      if (/** @type {NodeJS.ErrnoException} */ (e)?.code !== "EEXIST") throw e;
    }
    const file = path.join(run, String(process.pid));
    fs.writeFileSync(file, new Date().toISOString() + "\n", { mode: 0o600 });
    held.add(dir);
    process.once("exit", () => {
      try {
        fs.rmSync(file, { force: true });
      } catch {}
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * A process running from a staged version says so: versions/<v>/.running/<pid>, taken out when it exits
 * (best effort; a crash leaves it, and the pruner ignores a pid not alive). Nothing for a copy that is not
 * staged. Called at every start, by the detached background child and code worker, and between a
 * session's turns (the retry of a write that failed). Never throws.
 */
export function holdOwnVersion() {
  if (OWN_VERSION_DIR) holdDir(OWN_VERSION_DIR);
}

/** The version folder of a staged bin (versions/<v>/node_modules/<package>/bin/foldrun.mjs), or null. */
const versionDirOf = (/** @type {string} */ bin) => {
  const v = path.resolve(bin, "..", "..", "..", "..");
  return VERSION.test(path.basename(v)) && path.basename(path.dirname(v)) === "versions" ? v : null;
};

/** Hold the version folder of the staged bin `bin` for this process (holdDir); false when it could not be. */
export function holdVersionOf(/** @type {string} */ bin) {
  const dir = versionDirOf(bin);
  return dir ? holdDir(dir) : false;
}

/**
 * What a start hands over to: the active staged bin (activeBin), registered as running BEFORE anything is
 * imported from it, then looked at again — a version a pruner took meanwhile is not run (null: this copy
 * runs, as when no newer version is active). `afterHold` is for tests.
 * @param {string} own
 */
export function selectStaged(own, env = process.env, pkgRoot = PKG_ROOT, afterHold = () => {}, onBun = Boolean(process.versions.bun)) {
  try {
    const bin = activeBin(own, env, pkgRoot);
    if (!bin) return null;
    // On Bun only a release that says it runs there is handed over to (runsOnBun); an older one is not, and this copy
    // runs the command itself.
    if (!startsHere(bin, onBun)) return null;
    // Unregistered, a session's version could be swept while it runs (Codex): this copy runs instead.
    if (!holdVersionOf(bin)) return null;
    afterHold();
    return fs.existsSync(bin) ? bin : null;
  } catch {
    return null;
  }
}

/**
 * Whether the release of a staged bin says it runs on Bun: its package.json has `"foldrun": { "runsOnBun": true }`.
 * A release before that (817dd9b) handed over on Bun to a top-level await that never settles, which Bun never ends,
 * printed with Bun's console past the terminal guard, and cut output on a pipe at exit.
 * @param {string} bin
 */
export function runsOnBun(bin) {
  return readJson(path.join(path.dirname(bin), "..", "package.json")).foldrun?.runsOnBun === true;
}

/**
 * What an update check says when the active version does not run on Bun (checkAndUpdate's `staged`): neither the
 * staged nor npm's latest is compared with what runs here.
 * @param {{ running?: string, staged?: string, latest?: string, needsNode?: string, fix?: string }} r
 */
export const notOnBun = (r) =>
  r.needsNode === UNREADABLE || (r.needsNode && !readsNode(r.needsNode))
    ? `foldrun ${r.running} runs here; ${r.staged} is staged but ${r.needsNode === UNREADABLE ? "its package.json could not be read" : `asks for Node ${r.needsNode}, a range this foldrun does not read`} — ${r.fix ?? "npm i -g foldrun@latest installs it by hand"}`
    : r.needsNode
    ? `foldrun ${r.running} runs here; ${r.staged} is staged but ${NEEDS_NODE} ${r.needsNode} (this computer runs ${process.version}) — switch to a Node that meets it`
    : `foldrun ${r.running} runs here; ${r.staged} is staged but does not run on Bun (npm's latest: ${r.latest}) — ${bunInstall(String(r.running))}`;

/** The site offers a release the service does not support yet: held on purpose (18 Dec 2026, a CLI ahead of its service
 *  did not start). To the person that is no fault of theirs, and nothing for them to do.
 *  @param {string} running @param {string | undefined} offered */
export const bundleHeldBack = (running, offered) => `foldrun ${running} is the newest version for your account now, so there is nothing to do${!offered || !semverNewer(offered, running) ? "" : ` (${offered} comes when the service is ready for it)`}`;

/** stage()'s reason when a release does not say it runs on Bun: the messages then name one that does (bunInstall). */
export const NOT_ON_BUN = "does not run on Bun";

/** The site's setup, run again: it puts Node.js and the CLI right, and changes nothing else that is in order. */
const setupAgain = (/** @type {string} */ source, win = process.platform === "win32") => {
  const site = new URL(source).origin;
  return `run the setup again, it installs the Node.js it needs: ${win ? `irm ${site}/claude-code.ps1 | iex` : `curl -fsSL ${site}/claude-code.sh | bash`}`;
};

/** The way out after a failed update: by hand, or — when the release does not run on Bun — one that does. */
export const failedFix = (/** @type {string} */ error, /** @type {string} */ running, env = process.env, pkgRoot = PKG_ROOT) => {
  if (String(error).includes(NOT_ON_BUN)) return bunInstall(running);
  // Never "install it by hand": npm only warns about engines, and would put the release refused in place (Codex).
  // A site's setup brings the Node it needs and installs the CLI again, so one command answers both.
  if (refusedForNode(String(error))) {
    const b = releaseSite(env, pkgRoot);
    if (b) return setupAgain(b.source);
    // The range the release asks for, where it is known: the newest LTS may be older than it (Codex).
    const asks = / Node ([^;,()]+)/.exec(String(error))?.[1].trim();
    return `install ${asks ? `Node.js ${asks}` : "the newest Node.js LTS"} from https://nodejs.org, then ${String(error).includes(LAUNCHER_RANGE) ? "npm i -g foldrun@latest" : "run foldrun update"}`;
  }
  // A copy the site installed is put right by the site's installer, never npm's (that would replace it, Codex).
  const b = releaseSite(env, pkgRoot);
  return b ? `the installer at ${new URL(b.source).origin}/install.sh installs it by hand` : "npm i -g foldrun@latest installs it by hand";
};

/** How to install a release that runs on Bun: this one (which does, since it runs there) or newer — never just "@latest", which could be an older one (Codex). */
export const bunInstall = (/** @type {string} */ v) => `npm i -g foldrun@${v} (or a newer release) installs one that does`;

/** Whether the installed copy (the launcher /update restart starts) may be started on this runtime: on Bun, only a release that says it runs there. */
export const installedRunsHere = (pkgRoot = PKG_ROOT, onBun = Boolean(process.versions.bun)) => !onBun || readJson(path.join(pkgRoot, "package.json")).foldrun?.runsOnBun === true;

/** Whether this runtime hands over to the staged bin `bin`: Node when it meets the release's engines.node (another
 *  Node, or Bun, on the same install may have staged it — Codex), Bun only to a release that says it runs there. */
export const startsHere = (/** @type {string} */ bin, onBun = Boolean(process.versions.bun)) => (onBun ? runsOnBun(bin) : nodeTooOld(bin, false) === null);

/** Whether a process is alive: signal 0 reaches it, or it is someone else's (EPERM). */
const alive = (/** @type {number} */ pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return /** @type {NodeJS.ErrnoException} */ (e)?.code === "EPERM";
  }
};

/** Whether a live process runs from the version folder `dir`. No .running: none. One that cannot be read
 *  (EACCES, EIO, EMFILE, not a folder…): in use — only a positive "nothing runs here" lets it go. */
function inUse(/** @type {string} */ dir) {
  /** @type {string[]} */
  let names;
  try {
    names = fs.readdirSync(path.join(dir, RUNNING));
  } catch (e) {
    return /** @type {NodeJS.ErrnoException} */ (e)?.code !== "ENOENT";
  }
  return names.some((n) => /^[1-9]\d*$/.test(n) && alive(Number(n)));
}

/** Whether the version in `dir` registers the processes that run from it: its own package.json says
 *  `"foldrun": { "registersRunning": true }`. A release before that leaves no pid file, so an empty
 *  .running proves nothing for it. */
function registersRunning(/** @type {string} */ dir) {
  return ["foldrun", "cloudagent"].some((p) => readJson(path.join(dir, "node_modules", p, "package.json")).foldrun?.registersRunning === true);
}

/**
 * Whether the entry `d` of the versions folder `root` may go: a version not in `keep` replaced over a week
 * ago; or over an hour ago when it registers its processes and no live one holds it; or a staging folder
 * left over. Never throws (false).
 * @param {string} root @param {string} d @param {string[]} keep @param {Record<string, string>} retired @param {number} now
 */
function eligible(root, d, keep, retired, now) {
  try {
    const full = path.join(root, d);
    if (d.startsWith(".staging-")) return now - fs.statSync(full).mtimeMs > LOCK_STALE_MS;
    if (!VERSION.test(d) || keep.includes(d)) return false;
    const gone = Date.parse(retired[d] ?? "");
    const age = now - (Number.isFinite(gone) ? gone : fs.statSync(full).mtimeMs);
    return age > RETIRED_KEEP_MS || (age > RETIRED_GRACE_MS && registersRunning(full) && !inUse(full));
  } catch {
    return false;
  }
}

const TRASH = ".trash-";

/**
 * Under the lock: rename every eligible entry of `root` to `.trash-<name>-<random>` (one rename each —
 * the deleting is sweepTrash's, in a background child). The versions that went.
 * @param {string} root @param {string[]} keep @param {Record<string, string>} retired
 */
function trashVersions(root, keep, retired, now = Date.now()) {
  /** @type {string[]} */
  const gone = [];
  for (const d of fs.readdirSync(root)) {
    if (!eligible(root, d, keep, retired, now)) continue;
    try {
      fs.renameSync(path.join(root, d), path.join(root, `${TRASH}${d}-${crypto.randomBytes(4).toString("hex")}`));
      if (VERSION.test(d)) gone.push(d);
    } catch {}
  }
  return gone;
}

/** Delete every `.trash-*` of the versions folder `root` (the background child). Never throws. */
export function sweepTrash(/** @type {string} */ root) {
  try {
    for (const d of fs.readdirSync(root))
      if (d.startsWith(TRASH))
        try {
          fs.rmSync(path.join(root, d), { recursive: true, force: true });
        } catch {}
  } catch {}
}

/** Under the lock: active.json read again, and only its `retired` entries for `gone` taken out — never a
 *  version or before from an older read. */
function forgetRetired(/** @type {string[]} */ gone, env = process.env, pkgRoot = PKG_ROOT) {
  if (!gone.length) return;
  const a = readJson(activeFile(env, pkgRoot));
  if (a.for !== copyId(pkgRoot) || !a.retired || typeof a.retired !== "object") return;
  const retired = { ...a.retired };
  for (const v of gone) delete retired[v];
  writeJson(activeFile(env, pkgRoot), { ...a, retired });
}

/** What the active record keeps, or null without a record of this installation's own. */
function keeping(env = process.env, pkgRoot = PKG_ROOT) {
  const a = readJson(activeFile(env, pkgRoot));
  if (a.for !== copyId(pkgRoot) || !VERSION.test(String(a.version ?? ""))) return null;
  return {
    keep: [String(a.version), ...(VERSION.test(String(a.before ?? "")) ? [String(a.before)] : [])],
    /** @type {Record<string, string>} */
    retired: { ...(a.retired && typeof a.retired === "object" ? a.retired : {}) },
  };
}

/**
 * At a start: never deletes. Decides, without the lock, whether any replaced version may go (eligible —
 * never the active one nor the one before, FOLDRUN_NO_AUTO_UPDATE or not); only then takes the lock, reads
 * the record again, renames what is still eligible to trash and gives the lock back. Whatever trash there
 * is, a detached child deletes (`sweep`). Skipped while an update holds the lock (it prunes itself), and
 * when there is no record of this installation's own. Never throws, never waits. `beforeLock` runs
 * between the look and the lock (tests).
 */
export function pruneAtStart(env = process.env, pkgRoot = PKG_ROOT, now = Date.now(), sweep = startSweep, beforeLock = () => {}) {
  try {
    if (!npmShaped(pkgRoot)) return;
    const root = versionsDir(env, pkgRoot);
    /** @type {string[]} */
    let names;
    try {
      names = fs.readdirSync(root);
    } catch {
      return;
    }
    let trash = names.some((d) => d.startsWith(TRASH));
    const k = keeping(env, pkgRoot);
    if (k && names.some((d) => eligible(root, d, k.keep, k.retired, now))) {
      beforeLock();
      const release = takeLock(env, pkgRoot);
      if (release) {
        try {
          const again = keeping(env, pkgRoot);
          if (again) {
            forgetRetired(trashVersions(root, again.keep, again.retired, now), env, pkgRoot);
            trash ||= fs.readdirSync(root).some((d) => d.startsWith(TRASH));
          }
        } finally {
          release();
        }
      }
    }
    if (trash) sweep(root, env);
  } catch {}
}

/** The copy this one checks, stages and announces as (tests). */
export const actingFor = () => PKG_ROOT;
/** The installation this copy runs as: the global copy that handed over to it, else its own folder. */
export const ownerRoot = () => PKG_ROOT;
/** Whether this copy is a staged update run for another installation (its launcher handed over to it). */
export const handedOver = () => PKG_ROOT !== OWN_ROOT;

/** This installation's own folder: record, versions, notices, lock. */
export function installDir(env = process.env, pkgRoot = PKG_ROOT) {
  return path.join(updatesRoot(env), crypto.createHash("sha256").update(copyId(pkgRoot)).digest("hex").slice(0, 16));
}
export const versionsDir = (env = process.env, pkgRoot = PKG_ROOT) => path.join(installDir(env, pkgRoot), "versions");
export const stateFile = (env = process.env, pkgRoot = PKG_ROOT) => path.join(installDir(env, pkgRoot), "state.json");
const activeFile = (env = process.env, pkgRoot = PKG_ROOT) => path.join(versionsDir(env, pkgRoot), "active.json");

/** @returns {Record<string, any>} */
function readJson(/** @type {string} */ file) {
  try {
    const s = JSON.parse(fs.readFileSync(file, "utf8"));
    return s && typeof s === "object" ? s : {};
  } catch {
    return {};
  }
}
export const readState = (env = process.env, pkgRoot = PKG_ROOT) => readJson(stateFile(env, pkgRoot));

/** Written whole or not at all; throws when it could not be. */
function writeJsonOrThrow(/** @type {string} */ file, /** @type {Record<string, any>} */ s) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(s) + "\n", { mode: 0o600 });
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
function writeJson(/** @type {string} */ file, /** @type {Record<string, any>} */ s) {
  try {
    writeJsonOrThrow(file, s);
  } catch {}
}
const writeState = (/** @type {Record<string, any>} */ s, env = process.env, pkgRoot = PKG_ROOT) => writeJson(stateFile(env, pkgRoot), s);

/**
 * a > b as semver (major.minor.patch; a pre-release sorts before its
 * release). Anything unparseable is never "newer" — a notice that fires on
 * garbage is worse than no notice.
 * @param {string} a @param {string} b
 */
export function semverNewer(a, b) {
  const parse = (v) => {
    const m = /^v?(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?/.exec(String(v ?? "").trim());
    return m ? { n: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ?? null } : null;
  };
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x.n[i] !== y.n[i]) return x.n[i] > y.n[i];
  if (x.pre && !y.pre) return false;
  if (!x.pre && y.pre) return true;
  if (!x.pre) return false;
  // SemVer 2.0.0 §11: dot-separated identifiers compared one by one — numbers
  // as numbers (rc.10 > rc.9), a number before a word, and a shorter list
  // before a longer one it begins.
  const xs = x.pre.slice(1).split(".");
  const ys = y.pre.slice(1).split(".");
  for (let i = 0; i < Math.max(xs.length, ys.length); i++) {
    if (xs[i] == null || ys[i] == null) return ys[i] == null;
    const xn = /^\d+$/.test(xs[i]);
    const yn = /^\d+$/.test(ys[i]);
    if (xn && yn) {
      if (Number(xs[i]) !== Number(ys[i])) return Number(xs[i]) > Number(ys[i]);
    } else if (xn !== yn) return yn;
    else if (xs[i] !== ys[i]) return xs[i] > ys[i];
  }
  return false;
}

const parse = (/** @type {unknown} */ v) => {
  const m = /^(\d+)\.(\d+)\.(\d+)(-.+)?$/.exec(String(v ?? "").trim());
  return m ? { n: [Number(m[1]), Number(m[2]), Number(m[3])], pre: Boolean(m[4]) } : null;
};

/**
 * What to do about `latest` when `current` runs: "install" (a newer minor or
 * patch), "notice" (a newer major), or null. A pre-release is never taken
 * by a stable install, and nothing unparseable is ever newer.
 * @param {unknown} latest @param {unknown} current
 */
export function updateKind(latest, current) {
  if (!VERSION.test(String(latest ?? "").trim())) return null;
  const a = parse(latest);
  const b = parse(current);
  if (!a || !b || (a.pre && !b.pre)) return null;
  // Same numbers: a release is newer than its own pre-release.
  let newer = b.pre && !a.pre && a.n.every((x, i) => x === b.n[i]);
  for (let i = 0; i < 3; i++)
    if (a.n[i] !== b.n[i]) {
      newer = a.n[i] > b.n[i];
      break;
    }
  if (!newer) return null;
  return a.n[0] > b.n[0] ? "notice" : "install";
}

/** The program in a folder npm installed into with --prefix (a staged version): this installation's own package.
 *  Its file is bin/foldrun.mjs in both packages: every updater ever released starts it by that name. */
const binIn = (/** @type {string} */ dir, /** @type {string} */ pkgRoot) => path.join(dir, "node_modules", packageAt(pkgRoot), "bin", "foldrun.mjs");

/** Whether a copy sits where npm puts packages (not a git checkout). */
export const npmShaped = (/** @type {string} */ root) => root.split(path.sep).includes("node_modules");

const off = (/** @type {NodeJS.ProcessEnv} */ env) => env.FOLDRUN_NO_AUTO_UPDATE === "1" || env.FOLDRUN_NO_AUTO_UPDATE === "true";

/** Why no background check runs now, or null when one may. */
export function skipReason({ env = process.env, tty = Boolean(process.stdout.isTTY && process.stderr.isTTY), now = Date.now(), pkgRoot = PKG_ROOT, state = readState(env, pkgRoot) } = {}) {
  if (off(env)) return "turned off";
  if (!autoUpdateSetting(env).on) return "turned off (foldrun update --auto on)";
  if (env.CI && env.CI !== "0" && env.CI !== "false") return "CI";
  if (!tty) return "no terminal";
  if (!npmShaped(pkgRoot)) return "not an npm install";
  const at = Date.parse(state.checkedAt ?? "");
  // A release refused for another Node's sake: this Node looks for itself the same day (Codex r12).
  const otherNode = state.state === "failed" && typeof state.node === "string" && state.node !== process.version && !process.versions.bun;
  if (!otherNode && Number.isFinite(at) && now - at < CHECK_EVERY_MS && now >= at) return "checked today";
  return null;
}

/**
 * The staged version this copy hands over to: its bin, when this
 * installation staged it, it is newer than `own` and still on disk. Null
 * for a git checkout, with FOLDRUN_NO_AUTO_UPDATE, or when there is none.
 * @param {string} own
 */
export function activeBin(own, env = process.env, pkgRoot = PKG_ROOT) {
  if (off(env) || !npmShaped(pkgRoot)) return null;
  const a = readJson(activeFile(env, pkgRoot));
  if (a.for !== copyId(pkgRoot)) return null;
  if (!VERSION.test(String(a.version ?? "")) || !updateKind(a.version, own)) return null;
  const bin = binIn(path.join(versionsDir(env, pkgRoot), String(a.version)), pkgRoot);
  return fs.existsSync(bin) ? bin : null;
}

/**
 * What the last update did, said once at the next start: the line to print,
 * or null. Claimed with an exclusive file, so two terminals starting at
 * once do not both say it.
 * @param {string} current
 */
export function announcement(current, env = process.env, pkgRoot = PKG_ROOT) {
  const s = readState(env, pkgRoot);
  /** @type {string | null} */
  let line = null;
  if (s.state === "updated" && s.to === current) line = `foldrun updated ${s.from} → ${s.to}`;
  // A refusal for another Node's sake is not said on this one (Codex r8): its next look decides for itself.
  else if (s.state === "failed" && s.to && updateKind(s.to, current) && (!s.node || s.node === process.version))
    line = `foldrun ${s.to} is out, but updating to it failed (${String(s.error ?? "").slice(0, 120)}) — ${refusedForNode(String(s.error ?? "")) ? failedFix(String(s.error ?? ""), current, env, pkgRoot) : "foldrun update tries again"}`;
  else if (s.state === "major" && s.to && updateKind(s.to, current) === "notice") line = `foldrun ${s.to} is out — a major version, which may change what worked: foldrun update takes it`;
  // Another Node on the same install took a release this Node cannot run: say once why this one stays (Codex r4).
  // A refusal said once per reason: the same release refused again for another reason is said again (Codex r10).
  const why = s.state === "failed" && refusedForNode(String(s.error ?? "")) ? `-${crypto.createHash("sha256").update(String(s.error)).digest("hex").slice(0, 8)}` : "";
  let key = `said-${String(s.state)}-${String(s.to).replace(/[^0-9A-Za-z.-]/g, "")}${why}`;
  if (!line && !process.versions.bun && !off(env)) {
    const a = readJson(activeFile(env, pkgRoot));
    const v = String(a.version ?? "");
    if (a.for === copyId(pkgRoot) && VERSION.test(v) && updateKind(v, current)) {
      const want = nodeTooOld(binIn(path.join(versionsDir(env, pkgRoot), v), pkgRoot), false);
      if (want) {
        line =
          want === UNREADABLE || !readsNode(want)
            ? `foldrun ${v} is installed but ${want === UNREADABLE ? "its package.json could not be read" : `asks for Node ${want}, a range this foldrun does not read`}, so ${current} runs — ${failedFix(want === UNREADABLE ? "" : `asks for Node ${want} (${LAUNCHER_RANGE})`, current, env, pkgRoot)}`
            : `foldrun ${v} is installed but ${NEEDS_NODE} ${want}; this computer runs ${process.version}, so ${current} runs — switch to a Node that meets it`;
        key = `said-node-${v}-${process.version}`.replace(/[^0-9A-Za-z.-]/g, "");
      }
    }
  }
  if (!line) return null;
  try {
    const dir = installDir(env, pkgRoot);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(dir, key), "", { flag: "wx", mode: 0o600 });
  } catch {
    return null;
  }
  return line.replace(/[\u0000-\u001f\u007f-\u009f]/g, "");
}

/**
 * npm's own npm-cli.js, run with this Node: beside the binary (Unix
 * `<prefix>/lib/node_modules/npm`, Windows `<dir>/node_modules/npm`), else
 * the npm on the first absolute PATH entry that has one (Homebrew keeps it
 * apart from the Cellar's node). Never the current folder. FOLDRUN_NPM
 * names another npm program (tests, odd setups). Null: none found.
 * @returns {{ file: string, pre: string[] } | null}
 */
export function npmCommand(env = process.env) {
  if (env.FOLDRUN_NPM) return { file: env.FOLDRUN_NPM, pre: [] };
  const cli = (/** @type {string} */ p) => (fs.existsSync(p) ? { file: process.execPath, pre: [p] } : null);
  const dir = path.dirname(process.execPath);
  const beside = cli(path.join(dir, "..", "lib", "node_modules", "npm", "bin", "npm-cli.js")) ?? cli(path.join(dir, "node_modules", "npm", "bin", "npm-cli.js"));
  if (beside) return beside;
  for (const d of String(process.env.PATH ?? "").split(path.delimiter)) {
    if (!d || !path.isAbsolute(d)) continue;
    if (process.platform === "win32") {
      const w = cli(path.join(d, "node_modules", "npm", "bin", "npm-cli.js"));
      if (w) return w;
      continue;
    }
    try {
      const real = fs.realpathSync(path.join(d, "npm"));
      if (real.endsWith(`${path.sep}npm-cli.js`)) return { file: process.execPath, pre: [real] };
    } catch {}
  }
  return null;
}

/** npm, from the home folder, with a hard time limit; its output. */
function npm(/** @type {string[]} */ args, /** @type {number} */ timeoutMs, env = process.env) {
  const cmd = npmCommand(env);
  if (!cmd) return { ok: false, out: "", err: "no npm found beside node or on PATH" };
  /** @type {NodeJS.ProcessEnv} */
  const clean = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(FOLDRUN|KODER|CLOUDAGENT)_/i.test(k)) clean[k] = v;
  const r = spawnSync(cmd.file, [...cmd.pre, ...args], {
    encoding: "utf8",
    cwd: os.homedir(),
    timeout: timeoutMs,
    killSignal: "SIGKILL",
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
    env: { ...clean, npm_config_update_notifier: "false", npm_config_fund: "false", npm_config_audit: "false", npm_config_dry_run: "false" },
  });
  if (r.status !== 0 || r.error) return { ok: false, out: String(r.stdout ?? ""), err: (String(r.stderr || r.error?.message || `exit ${r.status}`).trim().split("\n").pop() ?? "").slice(0, 300) };
  return { ok: true, out: String(r.stdout ?? "").trim(), err: "" };
}

/** Whether this copy is the one `npm i -g` put there (not an npx cache, not
 *  a version a project pins in its own node_modules). */
export function isGlobalInstall(pkgRoot = PKG_ROOT, env = process.env) {
  if (!npmShaped(pkgRoot)) return false;
  // A site's installer may have used a prefix of its own (npm's global folder was not writable).
  if (bundleInstall(env, pkgRoot)) return true;
  const root = npm(["root", "-g"], 20_000, env);
  if (!root.ok || !root.out) return false;
  // Under its own name there, or npm's copy of cloudagent under a scoped one.
  const under = path.relative(copyId((root.out.split("\n").pop() ?? "").trim()), copyId(pkgRoot));
  return under === packageAt(pkgRoot) || /^@[^\\/]+[\\/][^\\/]+$/.test(under);
}

/**
 * This installation's update lock: a release function, or null when held. Exported for the tests;
 * `afterStat` runs between seeing a stale lock and taking it over (tests).
 */
export function takeLock(env = process.env, pkgRoot = PKG_ROOT, afterStat = () => {}) {
  const dir = installDir(env, pkgRoot);
  const file = path.join(dir, "lock");
  const mine = `${process.pid}.${crypto.randomBytes(6).toString("hex")}`;
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    // Only a very old lock is taken back, and by one process only (Codex): taking over is itself guarded by
    // a second file made with wx, so of all that saw the lock stale exactly one may replace it; that one
    // looks again (the same stale file, same inode and time) before removing it, and nothing waits between
    // its steps. A takeover file left by a process that died in those few steps is old and its process gone:
    // only then is it cleared, and the next start tries again.
    /** @type {fs.Stats | null} */
    let seen = null;
    try {
      seen = fs.statSync(file);
    } catch {}
    // Old is not enough: a lock whose process still lives is its (a long update), whatever its age (Codex).
    let holder = 0;
    try {
      holder = Number(fs.readFileSync(file, "utf8").trim().split(".")[0]);
    } catch {}
    if (seen && Date.now() - seen.mtimeMs > LOCK_STALE_MS && !(holder > 0 && alive(holder))) {
      afterStat();
      const guard = `${file}.takeover`;
      try {
        fs.writeFileSync(guard, String(process.pid), { flag: "wx", mode: 0o600 });
      } catch {
        try {
          const g = fs.statSync(guard);
          const pid = Number(fs.readFileSync(guard, "utf8").trim());
          if (Date.now() - g.mtimeMs > LOCK_STALE_MS && !(pid > 0 && alive(pid))) fs.rmSync(guard, { force: true });
        } catch {}
        return null;
      }
      try {
        const now = fs.statSync(file);
        if (now.ino !== seen.ino || now.dev !== seen.dev || now.mtimeMs !== seen.mtimeMs) return null;
        fs.rmSync(file, { force: true });
        fs.writeFileSync(file, mine, { flag: "wx", mode: 0o600 });
      } finally {
        fs.rmSync(guard, { force: true });
      }
      return releaseOf(file, mine);
    }
    fs.writeFileSync(file, mine, { flag: "wx", mode: 0o600 });
    return releaseOf(file, mine);
  } catch {
    return null;
  }
}

/** Letting go of the lock `file` this process wrote as `mine`: only while it is still ours. */
const releaseOf = (/** @type {string} */ file, /** @type {string} */ mine) => () => {
  try {
    if (fs.readFileSync(file, "utf8").trim() === mine) fs.rmSync(file, { force: true });
  } catch {}
};

/** What every ordinary command needs from a release, as bin/foldrun.mjs
 *  calls it: these load and are functions, or the release is not made
 *  active (Codex). */
const LOAD_PROBE = `const c = await import("./src/commands.mjs");
const l = await import("@foldrun/core/layout");
for (const [m, k] of [[c, "run"], [c, "explain"], [l, "detectLayout"], [l, "installationDataRoot"]])
  if (typeof m[k] !== "function") throw new Error("missing " + k);
console.log("loaded");
`;

/**
 * Whether the package folder `dir` runs as `pkg` `version`, offline: the program names itself, and the code every
 * ordinary command loads (its commands, and the core it was built with) loads: `--version` alone ends before any of it.
 * @param {string} dir @param {string} pkg @param {string} version @param {NodeJS.ProcessEnv} env
 * @param {string} [bin] the program in its bin folder
 */
export function runsAs(dir, pkg, version, env, bin = `${pkg}.mjs`) {
  const run = (/** @type {string[]} */ args) => spawnSync(process.execPath, args, { encoding: "utf8", timeout: 30_000, killSignal: "SIGKILL", cwd: os.homedir(), windowsHide: true, env });
  const v = run([path.join(dir, "bin", bin), "--version"]);
  if (v.status !== 0 || v.error || String(v.stdout ?? "").trim() !== `${pkg} ${version}`) return false;
  const probe = path.join(dir, `.load-probe-${crypto.randomBytes(4).toString("hex")}.mjs`);
  try {
    fs.writeFileSync(probe, LOAD_PROBE, { mode: 0o600 });
    const l = run([probe]);
    return l.status === 0 && !l.error && String(l.stdout ?? "").trim() === "loaded";
  } catch {
    return false;
  } finally {
    fs.rmSync(probe, { force: true });
  }
}

/**
 * Install `version` into this installation's versions/<version> and make it
 * active, after its own `--version` exits 0 naming it. A version folder,
 * once there, is never replaced. Keeps the active version, the one before
 * and the replaced ones `eligible` keeps. Returns null, or why it failed.
 * @param {string} version
 */
/**
 * Whether Node `running` meets a release's `engines.node` (owner, 16 Dec
 * 2026: majors install themselves now, and npm only warns about engines).
 * Read strictly, fail closed (Codex r2–r7): no range, or `>=X[.Y[.Z]]` —
 * the only form foldrun writes — joined by `||`. Anything else, and a
 * pre-release Node, is not known to fit, so the release is not switched
 * to: the copy that runs now goes on running.
 * @param {unknown} range @param {string} running
 */
export function nodeFits(range, running = process.versions.node) {
  const r = String(range ?? "").trim();
  if (!r) return true;
  const run = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(running));
  if (!run) return false;
  const have = [Number(run[1]), Number(run[2]), Number(run[3])];
  let any = false;
  for (const alt of r.split("||")) {
    const m = /^>=\s*(0|[1-9]\d*)(?:\.(0|[1-9]\d*))?(?:\.(0|[1-9]\d*))?$/.exec(alt.trim());
    if (!m) return false;
    const want = [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)];
    let c = 0;
    for (let i = 0; i < 3 && c === 0; i++) if (have[i] !== want[i]) c = have[i] > want[i] ? 1 : -1;
    if (c >= 0) any = true;
  }
  return any;
}

/** The Node a staged bin's release asks for, when this Node does not meet it (null: it does, or on Bun). @param {string} bin */
export function nodeTooOld(bin, onBun = Boolean(process.versions.bun)) {
  if (onBun) return null;
  /** @type {any} */
  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(path.join(path.dirname(bin), "..", "package.json"), "utf8"));
  } catch {
    pkg = null;
  }
  // A release whose package.json cannot be read is not known to fit: the copy npm installed runs (Codex r5).
  if (!pkg || typeof pkg !== "object") return UNREADABLE;
  const range = pkg.engines?.node;
  return nodeFits(range) ? null : String(range).slice(0, 40);
}

/** nodeTooOld's answer when a release's package.json cannot be read: not a Node mismatch, never cached as one. */
export const UNREADABLE = "(its package.json could not be read)";

/** Whether nodeFits reads a range at all (none, or >=X[.Y[.Z]] joined by ||). @param {unknown} range */
export function readsNode(range) {
  const r = String(range ?? "").trim();
  return !r || r.split("||").every((a) => /^>=\s*(0|[1-9]\d*)(?:\.(0|[1-9]\d*))?(?:\.(0|[1-9]\d*))?$/.test(a.trim()));
}

/** A Node range in one spelling, so >=22 and >=22.0.0 are the same (Codex r9); one not read stays as written. @param {unknown} range */
export function sameNode(range) {
  const r = String(range ?? "").trim();
  if (!r) return "";
  const alts = r.split("||").map((a) => /^>=\s*(0|[1-9]\d*)(?:\.(0|[1-9]\d*))?(?:\.(0|[1-9]\d*))?$/.exec(a.trim()));
  if (alts.some((m) => !m)) return r;
  return alts.map((m) => `>=${Number(m?.[1])}.${Number(m?.[2] ?? 0)}.${Number(m?.[3] ?? 0)}`).sort().join(" || ");
}

/** Whether an update was refused for its Node range (this Node, or a launcher that cannot check it). @param {string} e */
const refusedForNode = (e) => e.includes(NEEDS_NODE) || e.includes(LAUNCHER_RANGE);

/** stage()'s mark when the installed launcher cannot check a release's Node range at each start. */
export const LAUNCHER_RANGE = "an older launcher";

/** stage()'s reason when a release asks for a newer Node: failedFix then says to update Node, never to install it by hand. */
export const NEEDS_NODE = "needs Node";

export function stage(version, env = process.env, pkgRoot = PKG_ROOT) {
  if (!VERSION.test(version)) return "not a version";
  const root = versionsDir(env, pkgRoot);
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  const final = path.join(root, version);
  const pkg = packageAt(pkgRoot);
  const binOf = (/** @type {string} */ d) => binIn(d, pkgRoot);
  const says = (/** @type {string} */ d) => runsAs(path.join(d, "node_modules", pkg), pkg, version, { ...process.env, FOLDRUN_NO_AUTO_UPDATE: "1", ...homeEnv(env) }, "foldrun.mjs");
  // A release that asks for a newer Node is never made active: npm only warns, and the probes above do not reach
  // every API a command uses (Codex, 16 Dec 2026). Bun is judged by startsHere instead.
  const needsNode = (/** @type {string} */ d) => {
    const want = nodeTooOld(binOf(d));
    if (want === UNREADABLE) return `${version}'s package.json could not be read`;
    // A range this reader does not take: no Node of ours fits it, a newer foldrun may read it (Codex r10).
    if (want && !readsNode(want)) return `${version} asks for Node ${want}, a range this foldrun does not read (${LAUNCHER_RANGE})`;
    // Behind a launcher with no Node check, another Node alone is not enough: it must be reinstalled too (Codex r11).
    const old = readJson(path.join(pkgRoot, "package.json")).foldrun?.checksNodeAtHandOver !== true;
    return want ? `${version} ${NEEDS_NODE} ${want}; this computer runs ${process.version}${old ? ` (${LAUNCHER_RANGE})` : ""}` : null;
  };
  // On Bun a release that does not say it runs there is neither run nor made active (Codex): its code stays unloaded.
  if (fs.existsSync(final)) {
    const old = needsNode(final);
    if (old) return old;
    if (!startsHere(binOf(final))) return `${version} ${NOT_ON_BUN}`;
    if (!says(final)) return `${version} is on disk but does not answer as ${pkg} ${version}`;
  } else {
    const tmp = path.join(root, `.staging-${process.pid}-${crypto.randomBytes(4).toString("hex")}`);
    /** @type {string | null} */
    let downloaded = null;
    try {
      fs.mkdirSync(tmp, { mode: 0o700 });
      const b = releaseSite(env, pkgRoot);
      let spec = `${pkg}@${version}`;
      if (b) {
        // The site's own package: koder.json again (the version asked for, its file and sha256), the file
        // fetched and checked, then installed with no registry at all.
        const m = bundleManifest(b.source, env, RELEASE_KEYS, bundleName(pkg));
        if ("error" in m) return m.error;
        if (m.version !== version) return `${new URL(b.source).host} now offers ${m.version}, not ${version}`;
        // Beside the staging folder, not in it: the folder becomes the version, and the archive must not stay (Codex).
        const file = path.join(root, `.download-${process.pid}-${m.file}`);
        downloaded = file;
        const bad = fetchBundle(b.source, m, file);
        if (bad) return bad;
        spec = file;
      }
      const got = npm(["install", "--prefix", tmp, "--ignore-scripts", "--no-save", "--no-package-lock", ...(b ? ["--offline"] : []), spec], 5 * 60_000, env);
      if (!got.ok) return got.err || "npm install failed";
      const old = needsNode(tmp);
      if (old) return old;
      if (!startsHere(binOf(tmp))) return `${version} ${NOT_ON_BUN}`;
      if (!says(tmp)) return `the installed copy does not answer as ${pkg} ${version}`;
      fs.renameSync(tmp, final);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
      if (downloaded) fs.rmSync(downloaded, { force: true });
    }
  }
  // The launcher npm installed hands over at every start; one from before the
  // Node check does so on any Node. A release asking for another Node than it
  // does is then not made active: a start on an older Node would run it
  // (Codex). foldrun has asked for the same Node all along, so this only
  // holds back a release that changes it, until the launcher is reinstalled.
  {
    const launcher = readJson(path.join(pkgRoot, "package.json"));
    const want = readJson(path.join(final, "node_modules", pkg, "package.json")).engines?.node;
    if (launcher.foldrun?.checksNodeAtHandOver !== true && sameNode(want) !== sameNode(launcher.engines?.node)) {
      return `${version} asks for Node ${String(want ?? "any").slice(0, 40)}, another range than the installed foldrun's, which cannot check it at each start (${LAUNCHER_RANGE})`;
    }
  }
  const was = readJson(activeFile(env, pkgRoot));
  const before = VERSION.test(String(was.version ?? "")) && was.version !== version ? String(was.version) : null;
  /** @type {Record<string, string>} when each version stopped being the active one */
  const retired = { ...(was.retired && typeof was.retired === "object" ? was.retired : {}) };
  if (before) retired[before] = new Date().toISOString();
  delete retired[version];
  const record = { version, for: copyId(pkgRoot), before, at: new Date().toISOString(), retired };
  try {
    writeJsonOrThrow(activeFile(env, pkgRoot), record);
  } catch (e) {
    return `could not make it active: ${/** @type {Error} */ (e).message}`.slice(0, 300);
  }
  // Still under the caller's lock: what may go is renamed to trash (checkAndUpdate has it deleted).
  try {
    forgetRetired(trashVersions(root, before ? [version, before] : [version], retired), env, pkgRoot);
  } catch {}
  return null;
}

/**
 * Ask npm for the latest foldrun and act on it. A newer minor or patch is
 * staged and made active (`major: true`, a person typing `foldrun update`,
 * takes a new major too); a new major is otherwise noted for the next
 * start. `install: false` only asks and changes nothing.
 * Only the global copy may stage (the caller checks: isGlobalInstall).
 * The versions it replaced are deleted after the lock is given back, by `sweep` (a detached child by
 * default; the background child deletes them itself).
 * @param {{ current: string, install?: boolean, major?: boolean, background?: boolean, env?: NodeJS.ProcessEnv, pkgRoot?: string, sweep?: (root: string, env: NodeJS.ProcessEnv) => void, onBun?: boolean }} o
 */
export function checkAndUpdate({ current, install = true, major = false, background = false, env = process.env, pkgRoot = PKG_ROOT, sweep = startSweep, onBun = Boolean(process.versions.bun) }) {
  const release = takeLock(env, pkgRoot);
  if (!release) return { did: "busy" };
  try {
    return checkAndUpdateLocked({ current, install, major, background, env, pkgRoot, onBun });
  } finally {
    release();
    try {
      const root = versionsDir(env, pkgRoot);
      if (fs.readdirSync(root).some((d) => d.startsWith(TRASH))) sweep(root, env);
    } catch {}
  }
}

/** The daily background look: every newer release, a new major included
 *  (owner, 16 Dec 2026). @param {string} current */
export function backgroundCheck(current, env = process.env, pkgRoot = PKG_ROOT, sweep = sweepTrash) {
  return checkAndUpdate({ current, major: true, background: true, env, pkgRoot, sweep });
}

/** checkAndUpdate, its lock held. @param {{ current: string, install: boolean, major: boolean, background: boolean, env: NodeJS.ProcessEnv, pkgRoot: string, onBun: boolean }} o */
function checkAndUpdateLocked({ current, install, major, background, env, pkgRoot, onBun }) {
  {
    const now = new Date().toISOString();
    const prev = readState(env, pkgRoot);
    const save = (/** @type {Record<string, any>} */ s) => writeState(s, env, pkgRoot);
    const b = releaseSite(env, pkgRoot);
    const pkg = packageAt(pkgRoot);
    const m = b ? bundleManifest(b.source, env, RELEASE_KEYS, bundleName(pkg)) : null;
    const view = m ? ("error" in m ? { ok: false, out: "", err: m.error } : { ok: true, out: m.version, err: "" }) : npm(["view", `${pkg}@latest`, "version"], 30_000, env);
    if (!view.ok) {
      if (install) save({ ...prev, checkedAt: now });
      return { did: "unreachable", error: view.err };
    }
    const offered = (view.out.split("\n").pop() ?? "").trim();
    if (!VERSION.test(offered)) return { did: "unreachable", error: "no version in the answer" };
    const platform = platformCliVersion(env);
    const latest = platform && semverNewer(offered, platform) ? platform : offered;
    // A site install can only take the release in its current manifest.
    if (m && latest !== offered) {
      if (install) save({ ...prev, checkedAt: now, latest: offered });
      return { did: "blocked", latest: offered, platform };
    }
    // Measured against what runs here: the newer of the caller and the
    // active version, read under the lock — an npm answer that moved back,
    // or a caller on an older copy, never rolls the active one back (Codex).
    const active = readJson(activeFile(env, pkgRoot));
    const base = active.for === copyId(pkgRoot) && VERSION.test(String(active.version ?? "")) && updateKind(active.version, current) ? String(active.version) : current;
    // The active version stays the floor for every write — Node and Bun share one active record, so a Bun start must
    // not stage below what Node runs (Codex) — but on Bun an active release that does not say it runs there is not what
    // runs here: the version reported as running is this copy's.
    const running = base === current || startsHere(binIn(path.join(versionsDir(env, pkgRoot), base), pkgRoot), onBun) ? base : current;
    const kind = updateKind(latest, base);
    // `staged`: the active version, when it is not what runs here (Bun) — the messages say so (notOnBun).
    const stagedBin = binIn(path.join(versionsDir(env, pkgRoot), base), pkgRoot);
    const tooOld = running !== base && !onBun ? nodeTooOld(stagedBin, false) : null;
    const staged = running !== base ? { staged: base, ...(tooOld ? { needsNode: tooOld, fix: failedFix(tooOld === UNREADABLE ? "" : `asks for Node ${tooOld} (${LAUNCHER_RANGE})`, running, env, pkgRoot) } : {}) } : {};
    if (!install) return kind ? { did: "available", latest, major: kind === "notice" } : { did: "current", latest, running, ...staged };
    if (!kind) {
      save({ ...prev, checkedAt: now, latest });
      return { did: "current", latest, running, ...staged };
    }
    if (kind === "notice" && !major) {
      save({ checkedAt: now, latest, state: "major", from: base, to: latest });
      return { did: "major", latest };
    }
    // A release refused for its Node is not fetched again every day on the same Node (Codex r5): a new release,
    // or another Node, tries again. It was said once already.
    // Keyed by the launcher too: one reinstalled (with the Node check) is asked again (Codex r8).
    const lp = readJson(path.join(pkgRoot, "package.json"));
    const launcher = `${String(lp.version ?? "")}/${lp.foldrun?.checksNodeAtHandOver === true}`;
    // Only the daily look skips it; `foldrun update` always tries again (Codex r9).
    if (background && !onBun && prev.state === "failed" && prev.to === latest && prev.node === process.version && prev.launcher === launcher && refusedForNode(String(prev.error ?? ""))) {
      save({ ...prev, checkedAt: now, latest });
      return { did: "failed", latest, error: String(prev.error) };
    }
    const failed = stage(latest, env, pkgRoot);
    if (failed) {
      save({ checkedAt: now, latest, state: "failed", from: base, to: latest, error: failed, ...(!onBun && refusedForNode(failed) ? { node: process.version, launcher } : {}) });
      return { did: "failed", latest, error: failed };
    }
    save({ checkedAt: now, latest, state: "updated", from: base, to: latest, at: now });
    return { did: "updated", latest };
  }
}

/**
 * At the start of a command: say what the last update did, then — at most
 * once a day — start the check in a detached child. Never throws.
 * @param {string} current
 */
export function autoUpdate(current, { env = process.env, write = (/** @type {string} */ s) => void process.stderr.write(s), announce = true } = {}) {
  try {
    if (!npmShaped(PKG_ROOT)) return;
    // `announce: false` (a sign-in whose brand is not known yet): the check still starts; the once-only
    // announcement waits for the next command (FOL-777, Codex).
    if (announce && (process.stderr.isTTY || env.FOLDRUN_FORCE_TTY === "1")) {
      const line = announcement(current, env);
      if (line) write(`  ${line}\n`);
    }
    if (skipReason({ env })) return;
    startCheck(current, env);
  } catch {}
}

/**
 * A long `foldrun code` session (FOL-261): the same daily check, run by the
 * session between turns — never during one. A pid file that could not be
 * written at the start is tried again here (holdOwnVersion). Never throws.
 * `tty`: true where a person is there without a terminal, an app's own session.
 * @param {string} current @param {{ env?: NodeJS.ProcessEnv, tty?: boolean }} [o]
 */
export function sessionCheck(current, { env = process.env, tty } = {}) {
  try {
    holdOwnVersion();
    if (!npmShaped(PKG_ROOT) || skipReason({ env, tty })) return;
    startCheck(current, env);
  } catch {}
}

/**
 * A version newer than `current` that a session should hear about: the one
 * made active for this installation (`ready`: /update restart takes it — a major
 * too, once `foldrun update` took it), or a major only announced. Null:
 * none, or updates are off.
 * @param {string} current
 * @returns {{ version: string, ready: boolean } | null}
 */
export function stagedUpdate(current, env = process.env, pkgRoot = PKG_ROOT) {
  try {
    if (off(env) || !npmShaped(pkgRoot)) return null;
    // What a start would hand over to: read from the active record, not from the last check's (Codex).
    // Only one a start here would hand over to: on Bun, not a release that does not say it runs there (Codex).
    // The version is the one of the bin that passed, not a second read of the record (Codex: a race).
    const bin = activeBin(current, env, pkgRoot);
    const version = bin ? path.basename(path.resolve(bin, "..", "..", "..", "..")) : ""; // versions/<v>/node_modules/foldrun/bin
    // Ready only when /update restart may start the installed launcher here too (installedRunsHere, Codex).
    if (bin && startsHere(bin) && installedRunsHere(pkgRoot) && VERSION.test(version)) return { version, ready: true };
    const s = readState(env, pkgRoot);
    const to = String(s.to ?? "");
    if (s.state === "major" && VERSION.test(to) && updateKind(to, current) === "notice") return { version: to, ready: false };
    return null;
  } catch {
    return null;
  }
}

/** The installed foldrun's own bin: what /update restart starts, and it hands over to the staged version itself. */
export const installedBin = (pkgRoot = PKG_ROOT) => path.join(pkgRoot, "bin", "foldrun.mjs");

/** Start the background check in a detached child, marked now so two starts start one. */
function startCheck(/** @type {string} */ current, /** @type {NodeJS.ProcessEnv} */ env) {
  try {
    // Mark the check now, so two commands started together start one child.
    writeState({ ...readState(env), checkedAt: new Date().toISOString() }, env);
    // The child gets the home resolved here and, for a staged copy, the
    // installation it acts for.
    /** @type {NodeJS.ProcessEnv} */
    const childEnv = { ...env, ...homeEnv(env) };
    if (PKG_ROOT !== OWN_ROOT) childEnv[HANDED_OVER] = PKG_ROOT;
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "--background-check", current], { detached: true, stdio: "ignore", env: childEnv, cwd: os.homedir(), windowsHide: true });
    // As in startSweep: heard here, so it never ends an app's MCP server or a session (Codex).
    child.on("error", () => {});
    child.unref();
  } catch {}
}

/**
 * Delete the trash of the versions folder `root` in a detached child (`--background-sweep`, no npm
 * asked): a start never waits for a recursive delete. Never throws.
 * @param {string} root @param {NodeJS.ProcessEnv} env
 */
export function startSweep(root, env = process.env) {
  try {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "--background-sweep", root], { detached: true, stdio: "ignore", env: { ...env, ...homeEnv(env) }, cwd: os.homedir(), windowsHide: true });
    // A launch that fails later (EAGAIN) is reported as an event: heard here, so it never ends the person's
    // command; the trash waits for the next sweep (Codex).
    child.on("error", () => {});
    child.unref();
  } catch {}
}

/** A versions folder of this home's updates (updates/<id>/versions): the only kind a sweep child deletes in. */
const isVersionsRoot = (/** @type {string} */ root) => path.isAbsolute(root) && path.basename(root) === "versions" && path.dirname(path.dirname(copyId(root))) === copyId(updatesRoot());

// The detached children. Each registers first when it runs from a staged version. --background-check:
// the global copy only (an npx run or a project's own pinned copy asks nothing and stages nothing); it
// deletes the trash it finds and what its update replaced. --background-sweep <versions folder>: only
// the trash.
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]) && process.argv[2] === "--background-check") {
  try {
    holdOwnVersion();
    if (npmShaped(PKG_ROOT)) sweepTrash(versionsDir());
    if (isGlobalInstall()) {
      const current = String(process.argv[3] ?? "");
      backgroundCheck(current);
      // Not awaited here: move.mjs imports this module, which is still being read; awaiting it would never end.
      const next = packageAt(PKG_ROOT) === "cloudagent" ? Promise.resolve() : import("./move.mjs").then((m) => m.moveToCloudagent({ root: PKG_ROOT, current }));
      next.then(undefined, () => {});
    }
  } catch {}
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]) && process.argv[2] === "--background-sweep") {
  try {
    holdOwnVersion();
    const root = String(process.argv[3] ?? "");
    if (isVersionsRoot(root)) sweepTrash(root);
  } catch {}
}
