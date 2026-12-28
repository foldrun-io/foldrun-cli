// A CloudAgent computer that has the foldrun package from before the split (28 Dec 2026) gets the cloudagent
// package beside it, by the self-update it already has (foldrun-infra/docs/cloudagent-koder-plan.md §2).
//
// The old launcher only knows how to stage a newer `foldrun`, so that is what brings this file here. Then, once a
// day in the background (and on its `update`), this fetches cloudagent from cloudagent.ir — never by name from
// npm —, checks it as every site update is checked, and puts it in place (src/place.mjs). The old package
// stays, and hands over to the new one (forwardTo, bin/foldrun.mjs), so what holds its path (Claude Desktop's
// settings) goes on working; an old `koder` command, which scripts name, starts the new one. Until the new one is
// there, everything runs as before.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { foldrunDirs } from "./dirs.mjs";
import { IS_CLOUDAGENT, PACKAGE, commandPackage, packageAt, typedAsKoder } from "./package.mjs";
import { binOf, modulesOf, stagingName } from "./place.mjs";
import { readSavedSite, wordsBrand } from "./site.mjs";
import { keepCloudagentsAccount } from "./credentials.mjs";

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

const SAID_MS = 24 * 60 * 60_000;
/** What starts by itself, and what a program reads: nothing is said there. */
const quietCommand = (/** @type {string[]} */ args) =>
  args[0] === "mcp" || (args[0] === "browser" && args.includes("mcp")) || args.includes("status-line") || args.some((a) => a === "--json" || a === "--hook" || a.startsWith("--output-format"));

/**
 * `koder` typed by a person: the command is `cloudagent` now. Once a day, on stderr, and only at a terminal with a
 * person at it: an MCP server, a hook, a status line, a pipe and CI see nothing (their output is read by programs).
 */
export function sayRenamed(/** @type {string[]} */ args, env = process.env, tty = Boolean(process.stdin.isTTY && process.stdout.isTTY && process.stderr.isTTY), now = Date.now()) {
  if (!IS_CLOUDAGENT || /** @type {any} */ (globalThis)[Symbol.for("cloudagent.typed")] || !typedAsKoder()) return false;
  if (!tty || env.CI || quietCommand(args)) return false;
  try {
    const dir = path.join(path.resolve(foldrunDirs(env).cache), "updates");
    const file = path.join(dir, "said-cloudagent");
    try {
      const age = now - fs.statSync(file).mtimeMs;
      if (age >= 0 && age < SAID_MS) return false;
    } catch {
      /* never said */
    }
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, "", { mode: 0o600 });
    fs.utimesSync(file, new Date(now), new Date(now));
  } catch {
    // Not kept, so it would be said every time: not at all.
    return false;
  }
  process.stderr.write("  the command is now cloudagent — koder still starts it on this computer\n");
  return true;
}

/**
 * At every start of either package (`root`: the installed copy). CloudAgent's account is its own from the first start
 * with its package here, before this command can change the shared one (src/credentials.mjs); what this CLI wrote into
 * Claude Code's and Claude Desktop's settings under the old name gets the new one (src/old-name.mjs). Returns what
 * this command hands over to, or null.
 */
export async function moveAtStart(/** @type {string} */ root, /** @type {string[]} */ args = []) {
  if (IS_CLOUDAGENT || cloudagentBeside(root)) keepCloudagentsAccount();
  const to = forwardTo(root);
  if (IS_CLOUDAGENT) sayRenamed(args);
  // The foldrun package's part is foldrun.io's computers: CloudAgent's keep koder until the cloudagent package is there.
  if (installed(root) && (IS_CLOUDAGENT || (!cloudagentBeside(root) && wordsBrand().id === "foldrun"))) await import("./old-name.mjs").then((m) => m.renameAtStart(root)).catch(() => {});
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

/** Whether `root` is an npm global installation whose command is there: never a checkout, npx or a project's own copy,
 *  which may not write into a person's settings by being started. */
function installed(/** @type {string} */ root) {
  const prefix = prefixOf(root);
  return prefix !== null && commandPackage(path.join(binOf(prefix), process.platform === "win32" ? `${PACKAGE}.cmd` : PACKAGE)) === PACKAGE;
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
    try {
      fs.rmSync(staged, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
    } catch {
      /* a file still held on Windows: sweepStaged takes it later */
    }
    release();
  }
}
