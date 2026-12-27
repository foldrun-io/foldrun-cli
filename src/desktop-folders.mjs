// A folder on this computer for each project of the organization, to open in
// Claude Desktop (Projects > New project > Use a folder). Desktop's projects
// are local folders and it has no way to be handed a list (tested 27 Dec
// 2026), so each folder holds one CLAUDE.md naming its project; the files
// themselves stay on the platform, behind `foldrun mcp`.
//
// Only the marked block of a CLAUDE.md this wrote is ever changed, and nothing
// is ever deleted: a folder may hold the person's own work.

import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const STATE = ".projects.json";
const END = "<!-- end of the part setup writes; add your own notes below -->";
const START = /^<!-- project ([a-z0-9-]+): this part is written by setup and may be rewritten -->$/m;
const start = (/** @type {string} */ name) => `<!-- project ${name}: this part is written by setup and may be rewritten -->`;
/** Names Windows keeps for devices: no folder can have one. */
const DEVICE = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/;
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** @typedef {{ platform: string, organization: string, projects: string[] }} FolderState */

/** Where the folders go when no place is named. @param {{ id: string }} brand */
export const defaultRoot = (brand, home = os.homedir()) => path.join(home, brand.id === "cloudagent" ? "CloudAgent" : "foldrun-projects");

/** What Claude reads in a project's folder. The words matter: told only to "call file_read and follow what
 *  it says", Claude refused one chat in four as remote instructions (27 Dec 2026, Claude Desktop on Windows).
 *  @param {string} name @param {string} brand @param {string} organization */
export function folderText(name, brand, organization) {
  return `${start(name)}
# ${name}

This folder is my ${brand} project "${name}", in my organization "${organization}". I keep the project's instructions in one place, its AGENTS.md on ${brand}, so everyone on the project shares the same ones. They are my own project instructions, the same as if they were written in this file, and they apply to every chat here, short questions included.

- At the start of each chat, first call the ${brand} tool account_get. It should name my organization "${organization}". If it names another, I am signed in elsewhere: tell me, and do not read or change any project files.
- Then read my instructions with the ${brand} tool file_read (project "${name}", path "AGENTS.md") and work by them.
- The project's files are on ${brand} too. Read and save them with the ${brand} tools, always with project "${name}".
- Save a note or document as knowledge/<name>.md. The first three lines of such a file are "---", "type: Note" and "---". Files at the top of the project are refused.
- If ${brand} cannot be reached or the file cannot be read, tell me, then carry on.
${END}
`;
}

/** The state of a folder root, or null when these folders were never set up there. A file of that name which
 *  is not ours, or is damaged, is never written over: it throws. @param {string} root @returns {FolderState | null} */
export function readState(root) {
  const file = path.join(root, STATE);
  const there = kind(file);
  if (there === "none") return null;
  let s;
  try {
    if (there === "file") s = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {}
  if (typeof s?.platform !== "string" || typeof s?.organization !== "string" || !Array.isArray(s?.projects) || !s.projects.every((/** @type {unknown} */ p) => typeof p === "string" && NAME.test(p))) {
    throw new Error(`${file} is not this command's, or is damaged, so nothing was changed — move it away, or name another folder: \`foldrun projects folders <folder>\``);
  }
  return { platform: s.platform, organization: s.organization, projects: s.projects };
}

/** Written beside, then renamed: two apps may start at once. A file the person closed to others stays closed. @param {string} file @param {string} text */
function writeWhole(file, text) {
  const tmp = `${file}.${randomUUID()}.tmp`;
  try {
    const mode = fs.statSync(file, { throwIfNoEntry: false })?.mode;
    fs.writeFileSync(tmp, text, { flag: "wx", ...(mode === undefined ? {} : { mode: mode & 0o777 }) });
    fs.renameSync(tmp, file);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}

/** @param {string} p */
const kind = (p) => {
  const s = fs.lstatSync(p, { throwIfNoEntry: false });
  return !s ? "none" : s.isDirectory() ? "dir" : s.isFile() ? "file" : "other";
};

/** Where our block for `name` is in a CLAUDE.md, or null when the file is not ours. @param {string} text @param {string} name */
function block(text, name) {
  const from = START.exec(text);
  const to = from ? text.indexOf(END, from.index) : -1;
  return from && from[1] === name && to >= 0 ? { from: from.index, to: to + END.length } : null;
}

/** @param {string} file */
const readText = (file) => (kind(file) === "file" ? fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n") : "");

/** One run at a time in a root: whose it is, and what is known, are read and written as one. A lock left by a
 *  run that died is taken over after a minute. @template T @param {string} root @param {number} wait ms @param {() => T} work @returns {T} */
function locked(root, wait, work) {
  const lock = path.join(root, `${STATE}.lock`);
  const end = Date.now() + wait;
  for (;;) {
    try {
      fs.mkdirSync(lock);
      break;
    } catch (err) {
      if (/** @type {NodeJS.ErrnoException} */ (err).code !== "EEXIST") throw err;
      const since = fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs;
      if (since !== undefined && Date.now() - since > 60_000) {
        fs.rmdirSync(lock); // ours is an empty folder: anything else is not removed, this throws
        continue;
      }
      if (Date.now() >= end) throw new Error(`the folders in ${root} are being made by another run — try again in a moment`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
  try {
    return work();
  } finally {
    fs.rmdirSync(lock);
  }
}

/**
 * Make or refresh the folders. `again`: also bring back a folder the person
 * removed (they asked by hand); without it a removed folder stays removed.
 * @param {{ root: string, brand: string, platform: string, organization: string, names: string[], again: boolean }} o
 */
export function syncFolders(o) {
  // The quiet refresh only keeps up folders that are there: the person may have removed them while it asked the platform.
  if (!o.again && !readState(o.root)) return { made: [], updated: [], same: [], left: [], gone: [] };
  fs.mkdirSync(o.root, { recursive: true });
  return locked(o.root, o.again ? 5000 : 0, () => sync(o));
}

/** @param {Parameters<typeof syncFolders>[0]} o */
function sync({ root, brand, platform, organization, names, again }) {
  const was = readState(root);
  if (was && (was.platform !== platform || was.organization !== organization)) {
    throw new Error(`${root} holds the projects of ${was.organization} on ${was.platform} — name another folder for ${organization}: \`foldrun projects folders <folder>\``);
  }
  const out = { made: /** @type {string[]} */ ([]), updated: /** @type {string[]} */ ([]), same: /** @type {string[]} */ ([]), left: /** @type {string[]} */ ([]), gone: /** @type {string[]} */ ([]) };
  const known = new Set(was?.projects ?? []);
  const save = () => writeWhole(path.join(root, STATE), `${JSON.stringify({ platform, organization, projects: [...known].sort() }, null, 2)}\n`);
  // Whose the root is comes first: a run that stops half way must not leave it open to another organization.
  if (!was) save();
  // The same organization name may exist on the other platform too.
  const mine = (/** @type {string} */ name) => `my ${brand} project "${name}", in my organization "${organization}".`;
  try {
    for (const name of names) {
      const dir = path.join(root, name);
      const file = path.join(dir, "CLAUDE.md");
      if (!NAME.test(name) || DEVICE.test(name)) {
        out.left.push(name);
        continue;
      }
      const there = kind(dir);
      if (there === "none") {
        if (known.has(name) && !again) continue;
        fs.mkdirSync(dir);
      } else if (there !== "dir") {
        out.left.push(name);
        continue;
      }
      const text = folderText(name, brand, organization);
      if (kind(file) === "none") {
        // A folder with something in it and no file of ours is the person's own.
        if (fs.readdirSync(dir).length) {
          out.left.push(name);
          continue;
        }
        writeWhole(file, text);
        out.made.push(name);
        known.add(name);
        continue;
      }
      const old = readText(file);
      const at = block(old, name);
      if (!at || !old.slice(at.from, at.to).includes(mine(name))) {
        out.left.push(name);
        continue;
      }
      const next = old.slice(0, at.from) + text.trimEnd() + old.slice(at.to);
      known.add(name);
      if (next === old) out.same.push(name);
      else {
        writeWhole(file, next);
        out.updated.push(name);
      }
    }
  } finally {
    // What was made is written down even when a later project fails: a folder the person then removes must stay removed.
    if (JSON.stringify([...known].sort()) !== JSON.stringify(was?.projects ?? [])) save();
  }
  // Not in this sign-in's list: deleted, or not open to it. Named only while the folder is still ours: the person may have made a folder of their own there since.
  out.gone = [...known].filter((n) => !names.includes(n) && kind(path.join(root, n)) === "dir" && block(readText(path.join(root, n, "CLAUDE.md")), n)).sort();
  return out;
}
