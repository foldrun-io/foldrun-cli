// Which of the two npm packages this copy is (owner, 28 Dec 2026: "two CLIs"; foldrun-infra
// docs/cloudagent-koder-plan.md §2). One source, two packages at one version:
//
//   foldrun     package.json as committed: the `foldrun` command, foldrun.io.
//   cloudagent  the same files under another package.json (scripts/brand-package.mjs): the `cloudagent`
//               command, cloudagent.ir. ("we can retire koder and use cloudagent", owner, the same day: the
//               `koder` command of installs from before goes on as a forwarder, src/place.mjs, src/move.mjs.)
//
// The package's own name is the only thing that tells them apart at run time. This file imports nothing of
// ours: everything else may import it.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The two package names, which are also their folders under node_modules. npm refuses the plain name `cloudagent`
 *  ("too similar to cloud-agent", 28 Dec 2026), so ours comes from cloudagent.ir as a file; a copy on npm would have
 *  another name and say `"foldrunPackage": "cloudagent"` (scripts/brand-package.mjs --npm-name). */
export const PACKAGES = Object.freeze(/** @type {const} */ (["foldrun", "cloudagent"]));
/** @typedef {typeof PACKAGES[number]} PackageName */

const manifest = (/** @type {string} */ root) => {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    return j && typeof j === "object" ? j : {};
  } catch {
    return {};
  }
};

/** Whose package a package.json is: "" for neither. @param {any} j @returns {PackageName | ""} */
const nameOf = (j) => (j?.name === "cloudagent" || j?.foldrunPackage === "cloudagent" ? "cloudagent" : j?.name === "foldrun" ? "foldrun" : "");

/** Which of ours is installed at `root`, "" for any other package or none. */
export const oursAt = (/** @type {string} */ root) => nameOf(manifest(root));

/** The package installed at `root`; anything that is not cloudagent's reads as foldrun's (as before there were two). @returns {PackageName} */
export const packageAt = (/** @type {string} */ root) => oursAt(root) || "foldrun";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
/** This copy's package. */
export const PACKAGE = packageAt(ROOT);
export const IS_CLOUDAGENT = PACKAGE === "cloudagent";

/** The command CloudAgent's people type here: `cloudagent` from its own package; `koder` from a foldrun package
 *  that installed that command (every install before the split), where `cloudagent` does not exist. */
export const CLOUDAGENT_COMMAND = IS_CLOUDAGENT ? "cloudagent" : "koder";

/** Whether this process was typed as CloudAgent's command (bin/koder.mjs says so on globalThis). */
export const typedAsKoder = () => /** @type {any} */ (globalThis)[Symbol.for("foldrun.entry")] === "koder";

/** The coding agent's name where text is not passed through brandWords (a script's stderr, a window's badge):
 *  this package's word for it. */
export const agentName = () => (IS_CLOUDAGENT ? "cloudagent" : typedAsKoder() && /** @type {any} */ (globalThis)[WORDS_OF] === "cloudagent" ? "koder" : "foldrun code");

/** Whose words this process prints, as bin/foldrun.mjs found it: `koder` typed on a foldrun.io computer (the
 *  foldrun package had that command too before the split) is answered in foldrun's. */
export const WORDS_OF = Symbol.for("foldrun.words");

/** A file of this package's own in a folder both packages use (~/.foldrun): foldrun's keeps the name it always
 *  had, cloudagent's says whose it is ("site.json" → "site.cloudagent.json"). */
export const ownFile = (/** @type {string} */ name, /** @type {PackageName} */ pkg = PACKAGE) => (pkg === "cloudagent" ? name.replace(/\.json$/, ".cloudagent.json") : name);

/**
 * Which of our two packages a command file belongs to: npm's link on macOS and Linux, its small wrapper on Windows.
 * "" for everything else, so it is never replaced: what it starts has to be a program of ours (bin/foldrun.mjs,
 * bin/cloudagent.mjs, bin/koder.mjs) in a folder whose package.json names one of the two (Codex).
 * @returns {PackageName | ""}
 */
export function commandPackage(/** @type {string} */ file) {
  try {
    const dir = path.dirname(file);
    let to;
    if (fs.lstatSync(file).isSymbolicLink()) to = path.resolve(dir, fs.readlinkSync(file));
    else {
      if (fs.statSync(file).size > 4096) return "";
      const m = /(?:%~?dp0%?|\$\{?basedir\}?)[\\/]+(node_modules[\\/](?:@[\w.-]+[\\/])?[\w.-]+[\\/]bin[\\/][a-z]+\.mjs)/.exec(fs.readFileSync(file, "utf8"));
      if (!m) return "";
      to = path.join(dir, ...m[1].split(/[\\/]/));
    }
    if (!/^(?:foldrun|cloudagent|koder)\.mjs$/.test(path.basename(to)) || path.basename(path.dirname(to)) !== "bin" || !fs.statSync(to).isFile()) return "";
    return oursAt(path.dirname(path.dirname(to)));
  } catch {
    return "";
  }
}
