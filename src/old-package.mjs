// The old package of CloudAgent's computers, taken away (owner, 28 Dec 2026: "our script should remove whatever they
// had installed before if it needs to, as an example … koder"; foldrun-infra/docs/cloudagent-koder-plan.md §2).
//
// Until 28 Dec 2026 cloudagent.ir installed npm's global package `foldrun` with the commands `koder` and `foldrun`. It
// stays beside the cloudagent package because settings may hold its path (src/move.mjs). The site's setup script runs
// this file last, when every entry has its new name:
//
//   node <npm's global folder>/cloudagent/src/old-package.mjs
//
// It goes by `npm uninstall -g`, and only when all of this is so: cloudagent answers; it is the package cloudagent.ir
// installed (its file says so; npm's own `foldrun` is foldrun.io's and is never touched); no settings file of Claude
// Code or Claude Desktop starts it or its `foldrun` command; nothing runs from it. The word `koder` stays, started by
// the cloudagent package. Nothing in ~/.foldrun, ~/.koder or ~/.cloudagent is touched. One line for what went or why
// it stays; it never fails the setup.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { claudeSettingsFile } from "./claude-route.mjs";
import { desktopFiles, renameOldEntries } from "./old-name.mjs";
import { IS_CLOUDAGENT, commandPackage, oursAt } from "./package.mjs";
import { prefixOf } from "./move.mjs";
import { binOf, healAlias, modulesOf, sweepStaged } from "./place.mjs";
import { runsAs } from "./self-update.mjs";
import { readSavedSite } from "./site.mjs";

const WIN = process.platform === "win32";
/** Whether this settings file starts the old package. One that is there and cannot be read may. */
const holds = (/** @type {string} */ f) => {
  try {
    return startsOld(fs.readFileSync(f, "utf8"));
  } catch (e) {
    return !["ENOENT", "ENOTDIR"].includes(String(/** @type {NodeJS.ErrnoException} */ (e).code));
  }
};
const listed = (/** @type {string} */ d) => {
  try {
    return fs.readdirSync(d);
  } catch {
    return [];
  }
};

/** The version of CloudAgent's own old package at `pkg`; "" for anything else, npm's foldrun among them. */
export function oldVersion(/** @type {string} */ pkg) {
  try {
    if (!fs.lstatSync(pkg).isDirectory() || oursAt(pkg) !== "foldrun") return "";
    const j = JSON.parse(fs.readFileSync(path.join(pkg, "package.json"), "utf8"));
    const bundle = JSON.parse(fs.readFileSync(path.join(pkg, "koder-bundle.json"), "utf8"));
    return j.bin?.koder && bundle?.bundle === true ? String(j.version) : "";
  } catch {
    return "";
  }
}

/** Whether a settings file's text starts the old package: its path, or the `foldrun` command that goes with it. */
export function startsOld(/** @type {string} */ text) {
  const t = text.replaceAll('\\"', '"');
  return /node_modules[\\/]+foldrun[\\/]/.test(t) || /"command"\s*:\s*"(?:[^"]*[\\/])?foldrun(?:\.cmd|\.exe|\.ps1)?[ "\\]/i.test(t) || /"\/c"\s*,\s*"(?:[^"]*[\\/])?foldrun(?:\.cmd)?[ "]/i.test(t);
}

/** The settings that start it, a person's and an administrator's. */
function holders(/** @type {NodeJS.ProcessEnv} */ env) {
  const files = [claudeSettingsFile(env), path.join(env.CLAUDE_CONFIG_DIR || os.homedir(), ".claude.json"), ...desktopFiles(env), "/etc/claude-desktop/managed-settings.json"];
  if (process.platform === "darwin") {
    const at = "/Library/Managed Preferences";
    for (const d of [at, path.join(at, os.userInfo().username)]) files.push(...listed(d).filter((f) => f.startsWith("com.anthropic.")).map((f) => path.join(d, f)));
  }
  const held = files.filter(holds);
  if (WIN) for (const key of ["HKLM\\SOFTWARE\\Policies\\Claude", "HKCU\\SOFTWARE\\Policies\\Claude"]) {
    if (startsOld(String(spawnSync("reg.exe", ["query", key, "/s"], { encoding: "utf8", windowsHide: true, timeout: 30_000 }).stdout ?? ""))) held.push(key);
  }
  return held;
}

/** Whether a program runs from one of `places` (a folder with a separator at its end, or a command); null: not known. */
function running(/** @type {string[]} */ places) {
  // Windows' own command lines mix both slashes and double them (npm's wrappers).
  const plain = (/** @type {string} */ s) => (WIN ? s.toLowerCase().replace(/[\\/]+/g, "\\") : s);
  const r = WIN
    ? spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Get-CimInstance Win32_Process | ForEach-Object { [string]$_.ProcessId + ' ' + [string]$_.CommandLine }"], { encoding: "utf8", timeout: 60_000, windowsHide: true, maxBuffer: 1 << 26 })
    : spawnSync("ps", ["-A", "-ww", "-o", "pid=,args="], { encoding: "utf8", timeout: 20_000, maxBuffer: 1 << 26 });
  if (r.status !== 0 || !r.stdout) return null;
  return r.stdout.split("\n").some((l) => {
    const t = plain(l);
    return places.some((p) => {
      const at = t.indexOf(plain(p));
      return at >= 0 && (/[\\/]$/.test(p) || /^(?:$|[\s"'])/.test(t.slice(at + p.length)));
    });
  });
}

/**
 * The old package out of npm's global folder this package (`root`) is in, and out of npm's own if that is another.
 * @returns {string[]} what to tell the person
 */
export function removeOldPackage(/** @type {string} */ root, env = process.env) {
  /** @type {string[]} */
  const said = [];
  const own = prefixOf(root);
  if (!IS_CLOUDAGENT || !own) return said;
  sweepStaged(modulesOf(own));
  if (readSavedSite(env)?.brand !== "cloudagent") return said;
  const npm = (/** @type {string[]} */ args, /** @type {NodeJS.ProcessEnv} */ e) => {
    /** @type {import("node:child_process").SpawnSyncOptionsWithStringEncoding} */
    const o = { encoding: "utf8", env: e, windowsHide: true, timeout: 180_000, cwd: os.homedir() };
    // One line for Windows' shell: Node warns of a list of words with one.
    return WIN ? spawnSync(`npm.cmd ${args.join(" ")}`, { ...o, shell: true }) : spawnSync("npm", args, o);
  };
  const global = String(npm(["prefix", "-g"], env).stdout ?? "").trim();
  const home = os.homedir();
  const version = String(JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version);
  /** @type {NodeJS.ProcessEnv & { FOLDRUN_HOME: string }} */
  const probe = { ...env, FOLDRUN_NO_AUTO_UPDATE: "1", FOLDRUN_HOME: path.join(os.tmpdir(), `cloudagent-probe-${process.pid}`) };
  delete probe.KODER_HOME;
  delete probe.CLOUDAGENT_HOME;
  const answers = () => runsAs(root, "cloudagent", version, probe);
  try {
    for (const prefix of new Set([own, ...(path.isAbsolute(global) ? [global] : [])])) {
      const pkg = path.join(modulesOf(prefix), "foldrun");
      const was = oldVersion(pkg);
      if (!was) continue;
      const stays = (/** @type {string} */ why) => said.push(`The old koder package ${was} was left where it is (${pkg}): ${why}.`);
      if ([".koder", ".cloudagent", ".foldrun"].some((d) => pkg.startsWith(path.join(home, d) + path.sep))) {
        stays("it is in the folder your own files are in");
        continue;
      }
      renameOldEntries({ root, env });
      const held = holders(env);
      if (held.length) {
        stays(`${held[0]} still starts it, or could not be read`);
        continue;
      }
      const bin = binOf(prefix);
      const commands = ["foldrun", "koder"].flatMap((c) => (WIN ? [path.join(bin, `${c}.cmd`), path.join(bin, `${c}.ps1`)] : [path.join(bin, c)]));
      const busy = running([pkg + path.sep, fs.realpathSync(pkg) + path.sep, ...commands]);
      if (busy !== false) {
        stays(busy ? "a koder that was started before is still open. Close it and run this setup again" : "whether it is still open could not be read");
        continue;
      }
      if (!answers()) {
        stays("cloudagent does not answer");
        continue;
      }
      const koder = path.join(bin, WIN ? "koder.cmd" : "koder");
      const had = commandPackage(koder) !== "";
      try {
        fs.accessSync(path.dirname(pkg), fs.constants.W_OK);
        const e = Object.fromEntries(Object.entries(env).filter(([k]) => !/^npm_config_(?:prefix|global|location)$/i.test(k)));
        npm(["uninstall", "-g", "--offline", "--no-audit", "--no-fund", "--no-update-notifier", "foldrun"], { ...e, npm_config_prefix: prefix });
      } catch {
        /* said below */
      }
      // npm takes every command of a package with it: the old word starts cloudagent, and stays.
      if (had) healAlias(root);
      if (fs.existsSync(pkg)) stays("npm could not remove it");
      else said.push(`Removed the old koder package ${was} (${pkg}). The word koder still starts cloudagent.`);
      if (!answers()) said.push("cloudagent does not answer now. Run this setup again.");
    }
  } finally {
    fs.rmSync(probe.FOLDRUN_HOME, { recursive: true, force: true });
  }
  return said;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  try {
    for (const line of removeOldPackage(path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."))) console.log(`  ${line}`);
  } catch (e) {
    console.log(`  The old koder package was not looked at (${String(/** @type {Error} */ (e).message ?? e).slice(0, 200)}).`);
  }
}
