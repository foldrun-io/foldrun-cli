// A plugin to import (foldrun-docs/plugins.md): a folder or a .zip whose top, or whose one top folder, holds
// plugin.json (the open Agent Plugins format) or .claude-plugin/plugin.json (Claude Code's).
//
// A folder is read without following a link, and its .env files stay on this computer. The platform reviews what
// is sent; nothing here decides whether a plugin is safe.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { linkAnywhere, zipEntryNames } from "./skill-source.mjs";

const MANIFESTS = ["plugin.json", ".claude-plugin/plugin.json"];
const MAX_FILES = 1000;
const MAX_BYTES = 25 * 1024 * 1024;
const MAX_ZIP = 50 * 1024 * 1024;
const DOTENV = /(?:^|\/)(?:\.env(?:\.[^/]*)?|[^/]+\.env)$/i;
/** Never part of a plugin: a repository's own folder, and what the Finder leaves. */
const SKIP = new Set([".git", ".DS_Store", "__MACOSX"]);

/** Do these archive names hold a plugin? @param {{ path: string }[]} entries */
export function namesHoldPlugin(entries) {
  const names = entries.map((e) => e.path.replace(/^\.\//, "")).filter((p) => p && !p.endsWith("/") && !p.split("/").some((x) => SKIP.has(x)));
  const has = (/** @type {string[]} */ list) => !list.includes("SKILL.md") && MANIFESTS.some((m) => list.includes(m));
  const tops = new Set(names.map((n) => n.split("/")[0]));
  return has(names) || (tops.size === 1 && has(names.map((n) => n.slice(n.indexOf("/") + 1))));
}

/**
 * The plugin a source names, or null when it is something else (a skill, a package, a name to look up).
 * @param {string} spec @param {{ cwd?: string, home?: string }} [o]
 * @returns {Promise<{ label: string, bytes: Buffer, left: string[] } | null>}
 */
export async function pluginSource(spec, o = {}) {
  const typed = /^~[\\/]/.test(spec) ? `${o.home ?? os.homedir()}${path.sep}${spec.slice(2)}` : spec;
  // Two readings of the path: the system's, which follows links, and the one
  // as written. A plugin is read only where both are the same place.
  let full, as;
  try {
    const cwd = fs.realpathSync(o.cwd ?? process.cwd());
    full = fs.realpathSync.native(path.isAbsolute(typed) ? typed : `${cwd}${path.sep}${typed}`);
    as = path.resolve(cwd, typed);
  } catch {
    return null; // not there, or not a path: the import it always was says so
  }
  const real = () => {
    if (linkAnywhere(as) || fs.realpathSync(as) !== fs.realpathSync(full)) throw new Error("a link is on the way to it — name the real path");
  };
  const st = fs.lstatSync(full);
  if (st.isFile() && /\.zip$/i.test(full) && st.size <= MAX_ZIP) {
    const bytes = fs.readFileSync(full);
    // By its list of names alone: what is in the files is the platform's to judge.
    const names = zipEntryNames(bytes);
    if (!names || !namesHoldPlugin(names)) return null;
    real();
    const own = names.map((e) => e.path).find((p) => DOTENV.test(p) || p.split("/").includes(".git"));
    if (own) throw new Error(`it holds ${own}, which stays on this computer — nothing was sent; take it out of the zip, or import the plugin's folder, which leaves it out`);
    return { label: path.basename(full), bytes, left: [] };
  }
  const has = (/** @type {string} */ rel) => fs.lstatSync(path.join(full, rel), { throwIfNoEntry: false })?.isFile();
  if (!st.isDirectory() || has("SKILL.md") || !MANIFESTS.some(has)) return null;
  real();
  const { zip } = /** @type {any} */ (await import("@foldrun/core"));
  const top = path.basename(fs.realpathSync(full)).replace(/[^\w.-]+/g, "-").replace(/^\.+/, "") || "plugin";
  /** @type {{ path: string, data: Buffer }[]} */
  const files = [];
  /** @type {string[]} */
  const left = [];
  let size = 0;
  const walk = (/** @type {string} */ dir, /** @type {string} */ rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (SKIP.has(e.name)) continue;
      const at = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        walk(path.join(dir, e.name), at);
        continue;
      }
      if (!e.isFile()) throw new Error(`${at} is ${e.isSymbolicLink() ? "a link" : "not a plain file"} — a plugin is read without following one`);
      if (e.name.includes("\\")) throw new Error(`${at}: a backslash in a file name`);
      if (DOTENV.test(at)) {
        left.push(at);
        continue;
      }
      // Opened as the file that was listed: one swapped for a link since is refused by the system.
      const fd = fs.openSync(path.join(dir, e.name), fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
      try {
        size += fs.fstatSync(fd).size;
        if (files.length >= MAX_FILES || size > MAX_BYTES) throw new Error(`the plugin holds more than ${MAX_FILES} files or ${MAX_BYTES / 1024 / 1024} MB`);
        files.push({ path: `${top}/${at}`, data: fs.readFileSync(fd) });
      } finally {
        fs.closeSync(fd);
      }
    }
  };
  walk(full, "");
  return { label: path.basename(full), bytes: Buffer.from(zip(files)), left };
}
