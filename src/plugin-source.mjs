// A plugin to import (foldrun-docs/plugins.md): a folder or a .zip whose top, or whose one top folder, holds
// plugin.json (the open Agent Plugins format) or .claude-plugin/plugin.json (Claude Code's).
//
// A folder is read without following a link, and its .env files stay on this computer. The platform reviews what
// is sent; nothing here decides whether a plugin is safe.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { linkAnywhere, namesHoldManifest, openPlain, PROJECT_FOLDERS, refusePackageNames, zipNamesAt } from "./skill-source.mjs";

const MANIFESTS = ["plugin.json", ".claude-plugin/plugin.json"];
const MAX_FILES = 1000;
const MAX_BYTES = 25 * 1024 * 1024;
const MAX_ZIP = 50 * 1024 * 1024;
const DOTENV = /(?:^|\/)(?:\.env(?:\.[^/]*)?|[^/]+\.env)$/i;
/** Never part of a plugin: a repository's own folder, and what the Finder leaves. */
const SKIP = new Set([".git", ".ds_store", "__macosx"]);

/** The names as core's unzip reads them: folders left out, `\\` as `/`. @param {{ path: string }[]} entries */
const namesOf = (entries) => entries
  .filter((e) => !e.path.endsWith("/"))
  .map((e) => e.path.replaceAll("\\", "/").split("/").filter((x) => x !== "" && x !== ".").join("/"))
  .filter((p) => p && !p.split("/").some((x) => SKIP.has(x.toLowerCase())));

/** Do these archive names hold a plugin? A package says so itself (foldrun-package.json) and stays one.
 *  @param {{ path: string }[]} entries */
export function namesHoldPlugin(entries) {
  const names = namesOf(entries);
  if (namesHoldManifest(names)) return false;
  // A project that keeps a plugin.json is a project still: what only a project holds says so. An AGENTS.md does
  // not, a plugin's repository may have one.
  const project = (/** @type {string} */ p) => p === "project.md" || /^(?:agents\/[^/]+\/agent\.md|flows\/[^/]+\.md|(?:projects|workspaces)\/.+)$/.test(p);
  const has = (/** @type {string[]} */ list) => !list.includes("SKILL.md") && !list.some(project) && MANIFESTS.some((m) => list.includes(m));
  const tops = new Set(names.map((n) => n.split("/")[0]));
  return has(names) || (tops.size === 1 && !PROJECT_FOLDERS.includes([...tops][0] ?? "") && has(names.map((n) => n.slice(n.indexOf("/") + 1))));
}

/** A file's bytes, opened as the file it was: one swapped for a link since is refused by the system.
 *  @param {string} file @param {number} max */
function readOwn(file, max) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.size > max) throw new Error(`${path.basename(file)} is ${st.isFile() ? "too large" : "not a plain file"}`);
    return fs.readFileSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * The plugin a source names, or null when it is something else (a skill, a package, a name to look up).
 * @param {string} spec @param {{ cwd?: string, home?: string }} [o]
 * @returns {Promise<{ label: string, bytes: Buffer, left: string[] } | null>}
 */
export async function pluginSource(spec, o = {}) {
  if (/^(?:claude|codex):/i.test(spec)) return null; // a skill of this computer's, by name
  const typed = /^~[\\/]/.test(spec) ? `${o.home ?? os.homedir()}${path.sep}${spec.slice(2)}` : spec;
  let full;
  try {
    const cwd = fs.realpathSync(o.cwd ?? process.cwd());
    full = path.resolve(cwd, typed);
    // The system's reading of the path follows links (`link/..` too), this one does not. Where they differ
    // nothing is read here: the import that was always there says what is wrong with such a path.
    if (linkAnywhere(full) || fs.realpathSync.native(path.isAbsolute(typed) ? typed : `${cwd}${path.sep}${typed}`) !== fs.realpathSync.native(full)) return null;
  } catch {
    return null; // not there, or not a path
  }
  const st = fs.lstatSync(full);
  const { zip, unzip } = /** @type {any} */ (await import("@foldrun/core"));
  if (st.isFile() && /\.zip$/i.test(full) && st.size <= MAX_ZIP) {
    // By its list of names alone; the rest is read once it is known to be a plugin.
    const file = openPlain(full, st);
    let bytes;
    try {
      const names = zipNamesAt(file);
      if (!names || !namesHoldPlugin(names)) return null;
      refusePackageNames("it", names);
      bytes = fs.readFileSync(file.fd);
    } finally {
      fs.closeSync(file.fd);
    }
    // Made again from the files its list names: bytes it kept beside them never leave.
    const entries = unzip(bytes, { maxEntries: MAX_FILES, maxFileBytes: MAX_BYTES, maxTotalBytes: MAX_BYTES }, { modes: true });
    const link = entries.find((/** @type {{ mode?: number }} */ e) => ((e.mode ?? 0) & 0o170000) === 0o120000);
    if (link) throw new Error(`${link.path} is a link — a plugin is read without following one`);
    refusePackageNames("it", entries);
    return { label: path.basename(full), bytes: Buffer.from(zip(entries.map((/** @type {{ path: string, data: Buffer }} */ e) => ({ path: e.path, data: e.data })))), left: [] };
  }
  const has = (/** @type {string} */ rel) => fs.lstatSync(path.join(full, rel), { throwIfNoEntry: false })?.isFile();
  if (!st.isDirectory() || has("SKILL.md") || !MANIFESTS.some(has)) return null;
  const top = path.basename(fs.realpathSync(full)).replace(/[^\w.-]+/g, "-").replace(/^\.+/, "") || "plugin";
  /** @type {{ path: string, data: Buffer }[]} */
  const files = [];
  /** @type {string[]} */
  const left = [];
  let size = 0;
  const walk = (/** @type {string} */ dir, /** @type {string} */ rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (SKIP.has(e.name.toLowerCase())) continue;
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
      const data = readOwn(path.join(dir, e.name), MAX_BYTES - size);
      size += data.length;
      if (files.length >= MAX_FILES) throw new Error(`the plugin holds more than ${MAX_FILES} files`);
      files.push({ path: `${top}/${at}`, data });
    }
  };
  walk(full, "");
  return { label: path.basename(full), bytes: Buffer.from(zip(files)), left };
}
