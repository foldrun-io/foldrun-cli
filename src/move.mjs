// A CloudAgent computer that has the foldrun package from before the split (28 Dec 2026) gets the cloudagent
// package beside it, by the self-update it already has (foldrun-infra/docs/cloudagent-koder-plan.md §2).
//
// The old launcher only knows how to stage a newer `foldrun`, so that is what brings this file here. Then, once a
// day in the background (and on `koder update`), this fetches cloudagent from cloudagent.ir — never by name from
// npm —, checks it as every site update is checked, and puts it in place (src/place.mjs). The old package
// stays, and hands over to the new one (forwardTo, bin/foldrun.mjs), so what holds its path (Claude Desktop's
// settings) goes on working; the `koder` command, which status lines and MCP entries name, is the new one's. Until the new
// one is there, everything runs as before.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { foldrunDirs } from "./dirs.mjs";
import { IS_CLOUDAGENT, packageAt, typedAsKoder } from "./package.mjs";
import { modulesOf, stagingName } from "./place.mjs";
import { readSavedSite } from "./site.mjs";
import { keepCloudagentsAccount, legacySite } from "./credentials.mjs";

/** What `koder` of the foldrun package at `root` hands over to: the cloudagent package's program beside it, or null. */
export const forwardTo = (/** @type {string} */ root) => (IS_CLOUDAGENT || !typedAsKoder() ? null : cloudagentBeside(root));

/** The cloudagent package's program beside the foldrun package at `root`, or null. */
export function cloudagentBeside(/** @type {string} */ root) {
  try {
    const real = fs.realpathSync(root);
    if (path.basename(path.dirname(real)) !== "node_modules") return null;
    const beside = path.join(path.dirname(real), "cloudagent");
    const bin = path.join(beside, "bin", "koder.mjs");
    return packageAt(beside) === "cloudagent" && fs.existsSync(bin) ? bin : null;
  } catch {
    return null;
  }
}

/** Whether the cloudagent package at `root` is beside a CloudAgent computer's foldrun package from before the split. */
export const cameFromKoder = (/** @type {string} */ root, env = process.env) => {
  try {
    return IS_CLOUDAGENT && legacySite(env) === "cloudagent" && fs.existsSync(path.join(path.dirname(fs.realpathSync(root)), "foldrun", "bin", "koder.mjs"));
  } catch {
    return false;
  }
};

/** Said once, at the first start of the new package in the old one's place: the program has a name of its own now. */
export function movedNote(/** @type {string} */ root, env = process.env) {
  try {
    const dir = path.join(path.resolve(foldrunDirs(env).cache), "updates");
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(dir, "said-cloudagent"), `${root}\n`, { flag: "wx", mode: 0o600 });
    return "koder is now the cloudagent command; koder goes on working as a second name for it";
  } catch {
    return null;
  }
}

/**
 * At every start of either package (`root`: the installed copy). CloudAgent's account is its own from the first start
 * with its package here, before this command can change the shared one (src/credentials.mjs); the new name is said
 * once. Returns what this command hands over to, or null.
 */
export function moveAtStart(/** @type {string} */ root, { say = false } = {}) {
  if (IS_CLOUDAGENT || cloudagentBeside(root)) keepCloudagentsAccount();
  const to = forwardTo(root);
  const note = say && (to || cameFromKoder(root)) ? movedNote(root) : null;
  if (note) process.stderr.write(`  ${note}\n`);
  return to;
}

/** npm's global prefix of an installation, when it has npm's own shape; null: Bun's, pnpm's, a checkout. */
export function prefixOf(/** @type {string} */ root) {
  try {
    const real = fs.realpathSync(root);
    const modules = path.dirname(real);
    if (path.basename(modules) !== "node_modules") return null;
    const prefix = process.platform === "win32" ? path.dirname(modules) : path.dirname(path.dirname(modules));
    return modulesOf(prefix) === modules ? prefix : null;
  } catch {
    return null;
  }
}

/** Whether the installation at `root` is CloudAgent's from before the split, with no cloudagent package yet. */
export function movable(/** @type {string} */ root, env = process.env) {
  if (IS_CLOUDAGENT || packageAt(root) !== "foldrun") return false;
  // Whether or not its package still lists the koder command: `npm i -g foldrun@latest` takes that away, and
  // aliasAtStart (src/place.mjs) gives it back.
  if (readSavedSite(env)?.brand !== "cloudagent") return false;
  const prefix = prefixOf(root);
  return prefix !== null && !fs.existsSync(path.join(modulesOf(prefix), "cloudagent"));
}

/**
 * Put the cloudagent package beside the foldrun one at `root`. The site's release has to be this version or an
 * older one: a newer one waits until this copy, held to the platform's version, has reached it.
 * @param {{ root: string, current: string, env?: NodeJS.ProcessEnv }} o
 * @returns {Promise<{ did: "moved", version: string, bin: string } | { did: "none" } | { did: "failed", error: string }>}
 */
export async function moveToCloudagent({ root, current, env = process.env }) {
  if (!movable(root, env)) return { did: "none" };
  const { bundleManifest, cliSource, fetchBundle, installBundle, semverNewer, isGlobalInstall, takeLock } = await import("./self-update.mjs");
  if (!isGlobalInstall(root, env)) return { did: "none" };
  const prefix = /** @type {string} */ (prefixOf(root));
  const modules = modulesOf(prefix);
  const source = cliSource(env);
  const m = bundleManifest(source, env, undefined, "cloudagent");
  if ("error" in m) return { did: "failed", error: String(m.error) };
  if (semverNewer(m.version, current)) return { did: "none" };
  const release = takeLock(env, root);
  if (!release) return { did: "none" };
  const staged = path.join(modules, stagingName("new"));
  try {
    fs.mkdirSync(staged, { mode: 0o755 });
    const file = path.join(staged, m.file);
    const got = fetchBundle(source, m, file) ?? installBundle(staged, file, env);
    if (got) return { did: "failed", error: got };
    fs.rmSync(file, { force: true });
    const r = spawnSync(process.execPath, [path.join(modulesOf(staged), "cloudagent", "src", "place.mjs"), prefix, "cloudagent.ir", source, m.version], { encoding: "utf8", cwd: os.homedir(), timeout: 7 * 60_000, killSignal: "SIGKILL", windowsHide: true, env: { ...env, FOLDRUN_NO_AUTO_UPDATE: "1" } });
    /** @type {any} */
    let said = null;
    try {
      said = JSON.parse(String(r.stdout).trim().split("\n").pop() ?? "");
    } catch {}
    if (r.status !== 0 || !said?.ok) return { did: "failed", error: String(said?.error ?? r.stderr ?? "it could not be put in place").trim().slice(0, 300) };
    return { did: "moved", version: m.version, bin: String(said.bin) };
  } catch (e) {
    return { did: "failed", error: String(/** @type {Error} */ (e).message ?? e).slice(0, 300) };
  } finally {
    fs.rmSync(staged, { recursive: true, force: true });
    release();
  }
}
