// Putting the cloudagent package where npm keeps global packages, without ever leaving a computer with no
// working command (owner, 28 Dec 2026; foldrun-infra/docs/cloudagent-koder-plan.md §2).
//
// npm cannot do this step: `npm install -g` of cloudagent over a foldrun package from before the split stops
// with EEXIST (both have a `koder` command), and with --force it takes the old command away first. So the new
// package is installed into a folder of its own inside the global node_modules (same disk: a rename is one
// step), started once there, and only then moved into place with its commands. Whatever fails, what was there
// is put back, and the old package is never touched.
//
//   node <staged>/…/node_modules/cloudagent/src/place.mjs <prefix> <site> <source> <version>
//
// Run from the staged copy itself by the site's installers (scripts/install-site.sh, .ps1) and by
// src/move.mjs. Prints one line of JSON: { ok, bin, koder } or { ok: false, error }.

import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PACKAGE, packageAt } from "./package.mjs";

const WIN = process.platform === "win32";
/** Where npm keeps global packages and their commands under `prefix`. */
export const modulesOf = (/** @type {string} */ prefix, win = WIN) => (win ? path.join(prefix, "node_modules") : path.join(prefix, "lib", "node_modules"));
export const binOf = (/** @type {string} */ prefix, win = WIN) => (win ? prefix : path.join(prefix, "bin"));
/** The files npm makes for one command. */
const commandFiles = (/** @type {string} */ name) => (WIN ? [`${name}.cmd`, `${name}.ps1`, name] : [name]);

const lexists = (/** @type {string} */ p) => {
  try {
    return Boolean(fs.lstatSync(p));
  } catch {
    return false;
  }
};

/** The package folder a command file starts: npm's link on macOS and Linux, its small wrapper on Windows; "" when
 *  it is neither. */
function commandPackage(/** @type {string} */ file) {
  try {
    if (fs.lstatSync(file).isSymbolicLink()) {
      const to = path.resolve(path.dirname(file), fs.readlinkSync(file));
      return path.basename(path.dirname(to)) === "bin" ? path.basename(path.dirname(path.dirname(to))) : "";
    }
    if (fs.statSync(file).size > 4096) return "";
    return /node_modules[\\/]((?:foldrun|cloudagent))[\\/]bin[\\/]/.exec(fs.readFileSync(file, "utf8"))?.[1] ?? "";
  } catch {
    return "";
  }
}

/** The program at `pkg` starts and names itself. */
function answers(/** @type {string} */ pkg, /** @type {string} */ version) {
  /** @type {NodeJS.ProcessEnv} */
  const env = { ...process.env, FOLDRUN_NO_AUTO_UPDATE: "1", FOLDRUN_HOME: path.join(os.tmpdir(), `cloudagent-probe-${process.pid}`) };
  delete env.KODER_HOME;
  const r = spawnSync(process.execPath, [path.join(pkg, "bin", "cloudagent.mjs"), "--version"], { encoding: "utf8", timeout: 60_000, killSignal: "SIGKILL", cwd: os.homedir(), windowsHide: true, env });
  fs.rmSync(String(env.FOLDRUN_HOME), { recursive: true, force: true });
  return r.status === 0 && String(r.stdout).trim() === `${PACKAGE} ${version}`;
}

const ABANDONED_MS = 60 * 60_000;
/** A folder of ours beside the global packages: `new` one being put in, or the `old` one kept until it is. */
export const stagingName = (/** @type {"new" | "old"} */ what) => `.cloudagent-${what}-${process.pid}-${crypto.randomBytes(4).toString("hex")}`;

/** What an install stopped part way left there: our folders only, and only after an hour, because a younger one may
 *  be another installer's at work. */
export function sweepStaged(/** @type {string} */ modules, now = Date.now()) {
  /** @type {string[]} */
  let names = [];
  try {
    names = fs.readdirSync(modules).filter((n) => /^\.cloudagent-(?:new|old)-/.test(n));
  } catch {}
  for (const n of names) {
    try {
      const at = path.join(modules, n);
      if (now - fs.lstatSync(at).mtimeMs > ABANDONED_MS) fs.rmSync(at, { recursive: true, force: true });
    } catch {
      /* in use, or gone meanwhile */
    }
  }
}

/** Copy one command npm made for the staged package (`from`: its command folder) to `to`: a link or a wrapper that
 *  names its package from its own folder, so it means the same there. Replaced in one step. */
function putCommand(/** @type {string} */ from, /** @type {string} */ to, /** @type {string} */ name) {
  for (const f of commandFiles(name)) {
    const src = path.join(from, f);
    if (!lexists(src)) continue;
    const tmp = path.join(to, `.${f}.${crypto.randomBytes(4).toString("hex")}`);
    if (fs.lstatSync(src).isSymbolicLink()) fs.symlinkSync(fs.readlinkSync(src), tmp);
    else fs.copyFileSync(src, tmp);
    try {
      fs.renameSync(tmp, path.join(to, f));
    } catch (e) {
      fs.rmSync(tmp, { force: true });
      throw e;
    }
  }
}

/**
 * Move the package staged under `staged` (a folder npm installed it into with --prefix, inside the global
 * node_modules) into `prefix`. `record` runs once the program answers from its place, before the way back is
 * thrown away.
 * @param {{ staged: string, prefix: string, version: string, record?: (pkg: string) => void }} o
 * @returns {{ ok: true, pkg: string, bin: string, koder: boolean } | { ok: false, error: string }}
 */
export function place({ staged, prefix, version, record = () => {} }) {
  const modules = modulesOf(prefix);
  const bin = binOf(prefix);
  const from = path.join(modulesOf(staged), PACKAGE);
  const to = path.join(modules, PACKAGE);
  sweepStaged(modules);
  // What starts it: npm makes none with bin-links=false, and a package nobody can type is not installed.
  const primary = commandFiles(PACKAGE)[0];
  if (!lexists(path.join(binOf(staged), primary))) return { ok: false, error: `npm made no ${PACKAGE} command (its bin-links setting is off)` };
  if (!answers(from, version)) return { ok: false, error: `the new copy does not answer as ${PACKAGE} ${version}` };
  for (const f of commandFiles(PACKAGE)) {
    const at = path.join(bin, f);
    if (lexists(at) && commandPackage(at) !== PACKAGE) return { ok: false, error: `${at} is another program called ${PACKAGE}` };
  }
  // koder: the alias, only where no koder is yet, or where it is this package's. One that starts a foldrun
  // package from before the split stays: it hands over to this one (bin/foldrun.mjs).
  const koders = commandFiles("koder").map((f) => path.join(bin, f)).filter(lexists);
  const koder = koders.every((f) => commandPackage(f) === PACKAGE);
  const old = path.join(modules, stagingName("old"));
  const had = lexists(to);
  const hadCommand = commandFiles(PACKAGE).some((f) => lexists(path.join(bin, f)));
  const hadKoder = koders.length > 0;
  let moved = false;
  try {
    fs.mkdirSync(bin, { recursive: true });
    if (had) {
      fs.utimesSync(to, new Date(), new Date()); // young, for sweepStaged of another install
      fs.renameSync(to, old);
    }
    fs.renameSync(from, to);
    moved = true;
    putCommand(binOf(staged), bin, PACKAGE);
    if (koder) putCommand(binOf(staged), bin, "koder");
    if (commandPackage(path.join(bin, primary)) !== PACKAGE) throw new Error(`${path.join(bin, primary)} was not made`);
    if (!answers(to, version)) throw new Error(`${PACKAGE} ${version} does not answer from ${to}`);
    record(to);
  } catch (e) {
    try {
      if (moved) fs.rmSync(to, { recursive: true, force: true });
      if (had && lexists(old)) fs.renameSync(old, to);
      if (!hadCommand) for (const f of commandFiles(PACKAGE)) fs.rmSync(path.join(bin, f), { force: true });
      if (koder && !hadKoder) for (const f of commandFiles("koder")) fs.rmSync(path.join(bin, f), { force: true });
    } catch {}
    return { ok: false, error: String(/** @type {Error} */ (e).message ?? e).slice(0, 300) };
  }
  try {
    fs.rmSync(old, { recursive: true, force: true });
  } catch {
    /* a program still open on Windows: the next install clears npm's and our leftovers (.cloudagent-…) */
  }
  return { ok: true, pkg: to, bin, koder };
}

/**
 * The `koder` alias back, when npm took it away: it removes a package's commands with it, and `npm i -g foldrun@latest`
 * over one from before the split takes koder. `pkgRoot`: the package that is to answer to it. Never over another
 * program. A few file lookups and no network: every start asks (aliasAtStart).
 */
export function healAlias(/** @type {string} */ pkgRoot) {
  try {
    const name = path.basename(pkgRoot);
    const modules = path.dirname(pkgRoot);
    if (path.basename(modules) !== "node_modules" || (name !== "foldrun" && name !== "cloudagent")) return false;
    if (!WIN && path.basename(path.dirname(modules)) !== "lib") return false;
    const prefix = WIN ? path.dirname(modules) : path.dirname(path.dirname(modules));
    const bin = binOf(prefix);
    if (commandFiles("koder").some((f) => lexists(path.join(bin, f)))) return false;
    if (packageAt(pkgRoot) !== name || !fs.existsSync(path.join(pkgRoot, "bin", "koder.mjs"))) return false;
    // Made from this package's own command beside it, which npm or place() put there.
    let made = false;
    for (const f of commandFiles(name)) {
      const own = path.join(bin, f);
      if (commandPackage(own) !== name) continue;
      const to = path.join(bin, f.replace(name, "koder"));
      if (fs.lstatSync(own).isSymbolicLink()) fs.symlinkSync(path.join(path.dirname(fs.readlinkSync(own)), "koder.mjs"), to);
      else fs.writeFileSync(to, fs.readFileSync(own, "utf8").replaceAll(`${name}.mjs`, "koder.mjs"), { flag: "wx", mode: 0o755 });
      made = true;
    }
    return made;
  } catch {
    return false;
  }
}

/**
 * At every start of either package (`root`: the installed copy), updates on or off: the alias is the cloudagent
 * package's when that is here; until it is, a CloudAgent computer's foldrun package answers to it as it did before
 * the split. `cloudagentComputer` is asked only when there is something to decide.
 */
export function aliasAtStart(/** @type {string} */ root, /** @type {() => boolean} */ cloudagentComputer) {
  try {
    const real = fs.realpathSync(root);
    const beside = path.join(path.dirname(real), "cloudagent");
    if (fs.existsSync(path.join(beside, "package.json"))) return healAlias(beside);
    return path.basename(path.dirname(real)) === "node_modules" && cloudagentComputer() ? healAlias(real) : false;
  } catch {
    return false;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  const [prefix, site, source, version] = process.argv.slice(2);
  const own = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  // <staged>[/lib]/node_modules/cloudagent
  const staged = path.resolve(own, "..", "..", ...(WIN ? [] : [".."]));
  const { recordInstall } = await import("./site.mjs");
  // Loaded before the folder moves: nothing is read from the staged place after it.
  const r = place({ staged, prefix: path.resolve(prefix), version, record: () => void recordInstall({ site, source, prefix, version }) });
  console.log(JSON.stringify(r));
  process.exit(r.ok ? 0 : 1);
}
