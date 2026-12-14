// Where a skill to import comes from (owner, 14 Dec 2026; plan:
// foldrun-infra docs/skill-import-plan.md): a folder holding SKILL.md, a
// `.skill` or `.zip` holding one, or a skill this computer's Claude Code or
// Codex has — `claude:<name>` (~/.claude/skills, or $CLAUDE_CONFIG_DIR's),
// `codex:<name>` (~/.codex/skills, or $CODEX_HOME's, then ~/.agents/skills).
// `claude:` / `codex:` with no name is the list of the skills there.
//
// Only real folders are listed or read: a skill folder that is a link, and
// anything in one that is a link, is refused, never followed (core's
// readSkillFolder reads without following one). The platform reviews what
// is sent; nothing here decides whether a skill is safe.
//
// Core is loaded only when an import runs, never at foldrun code's start.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** The sources with a home of their own on this computer. */
export const SKILL_HOMES = /** @type {const} */ (["claude", "codex"]);

/**
 * The folders a source keeps its skills in, in the order they are read.
 * @param {"claude" | "codex"} kind
 * @param {NodeJS.ProcessEnv} [env] @param {string} [home]
 */
export function skillRoots(kind, env = process.env, home = os.homedir()) {
  if (kind === "claude") return [path.join(env.CLAUDE_CONFIG_DIR || path.join(home, ".claude"), "skills")];
  return [path.join(env.CODEX_HOME || path.join(home, ".codex"), "skills"), path.join(home, ".agents", "skills")];
}

/** lstat, or null when there is nothing there. @param {string} p */
const lstat = (p) => {
  try {
    return fs.lstatSync(p);
  } catch {
    return null;
  }
};

/** A skill folder's one-line description, from SKILL.md's header, read short. @param {string} file */
function descriptionOf(file) {
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
    const st = fs.fstatSync(fd);
    if (!st.isFile()) return "";
    const buf = Buffer.alloc(4096);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    const text = buf.subarray(0, n).toString("utf8");
    if (!/^---\r?\n/.test(text)) return "";
    const m = /^description:\s*["']?(.*?)["']?\s*$/m.exec(text.split(/\r?\n---\s*(?:\r?\n|$)/)[0] ?? "");
    return (m?.[1] ?? "").replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim();
  } catch {
    return "";
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/**
 * The real skill folders a source has: a folder (not a link to one) holding
 * a SKILL.md that is a plain file. Dot-folders (Codex's own `.system`) are
 * not the person's. The first folder of a name wins, in skillRoots' order.
 * @param {"claude" | "codex"} kind
 * @param {NodeJS.ProcessEnv} [env] @param {string} [home]
 * @returns {Array<{ name: string, dir: string, root: string, description: string }>}
 */
export function listSkillHome(kind, env = process.env, home = os.homedir()) {
  /** @type {Map<string, { name: string, dir: string, root: string, description: string }>} */
  const found = new Map();
  for (const root of skillRoots(kind, env, home)) {
    // The folder itself a link: never read through it (import its target by path).
    if (!lstat(root)?.isDirectory()) continue;
    let entries;
    try {
      entries = fs.readdirSync(root);
    } catch {
      continue;
    }
    for (const name of entries.sort()) {
      if (name.startsWith(".") || found.has(name)) continue;
      const dir = path.join(root, name);
      if (!lstat(dir)?.isDirectory()) continue; // a link is never a directory to lstat
      const md = path.join(dir, "SKILL.md");
      if (!lstat(md)?.isFile()) continue;
      found.set(name, { name, dir, root, description: descriptionOf(md) });
    }
  }
  return [...found.values()];
}

/** `~/x` for a path under the home folder. @param {string} p @param {string} [home] */
export const tilde = (p, home = os.homedir()) => (p === home || p.startsWith(home + path.sep) ? `~${p.slice(home.length)}` : p);

/** A `.zip` holding one skill, by its names alone: SKILL.md at the top, or in
 *  its one top folder, and no package manifest. Anything else is a package.
 *  @param {Array<{ path: string }>} entries */
export function namesHoldSkill(entries) {
  const names = entries.map((e) => e.path).filter((p) => !p.endsWith("/"));
  if (!names.length || names.includes("foldrun-package.json")) return false;
  if (names.includes("SKILL.md")) return true;
  const tops = new Set(names.map((p) => (p.includes("/") ? p.split("/")[0] : "")));
  const [top] = [...tops];
  return tops.size === 1 && !!top && names.includes(`${top}/SKILL.md`);
}

/**
 * What a source names, before anything is read.
 *   { kind: "list", from }              claude: / codex: with no name
 *   { kind: "folder", from?, dir, label } a skill folder here
 *   { kind: "archive", file, label }    a .skill, or a .zip that holds a skill
 *   { kind: "package", file }           a .zip that is a foldrun package (the old import)
 * Throws with what to type instead when it names nothing usable.
 * @param {string} spec @param {{ cwd?: string, env?: NodeJS.ProcessEnv, home?: string, zipNames?: (file: string) => Promise<Array<{ path: string }> | null> }} [o]
 * @returns {Promise<{ kind: "list", from: "claude" | "codex" } | { kind: "folder", from?: "claude" | "codex", dir: string, label: string } | { kind: "archive", file: string, label: string } | { kind: "package", file: string }>}
 */
export async function skillSource(spec, o = {}) {
  const env = o.env ?? process.env;
  const home = o.home ?? os.homedir();
  const m = /^(claude|codex):(.*)$/i.exec(spec);
  if (m) {
    const from = /** @type {"claude" | "codex"} */ (m[1].toLowerCase());
    const name = m[2] ?? "";
    if (!name) return { kind: "list", from };
    const roots = skillRoots(from, env, home).map((r) => tilde(r, home)).join(" or ");
    if (name === "." || name === ".." || /[/\\\u0000]/.test(name) || name.startsWith(".")) {
      throw new Error(`${from}:${name} — a skill is named by its folder in ${roots}; \`${from}:\` lists them`);
    }
    // The same rule as the list: the first real folder of that name holding a SKILL.md, in skillRoots' order;
    // what stood in the way is said only when none is.
    /** @type {string | null} */
    let problem = null;
    for (const root of skillRoots(from, env, home)) {
      const rootSt = lstat(root);
      if (!rootSt) continue;
      if (rootSt.isSymbolicLink()) {
        problem ??= `${tilde(root, home)} is a link — foldrun never reads skills through a link; import the folder by its own path`;
        continue;
      }
      const dir = path.join(root, name);
      const st = lstat(dir);
      if (!st) continue;
      if (st.isSymbolicLink()) {
        problem ??= `${tilde(dir, home)} is a link — foldrun never follows a link out of ${tilde(root, home)}; import the folder it points at by its path`;
        continue;
      }
      if (!st.isDirectory()) continue;
      if (!lstat(path.join(dir, "SKILL.md"))?.isFile()) {
        problem ??= `${tilde(dir, home)} has no SKILL.md — a skill is a folder with a SKILL.md`;
        continue;
      }
      return { kind: "folder", from, dir, label: `${from}:${name}` };
    }
    if (problem) throw new Error(problem);
    const there = listSkillHome(from, env, home).map((x) => x.name);
    throw new Error(`no ${from === "claude" ? "Claude Code" : "Codex"} skill named ${name} in ${roots}${there.length ? ` — there: ${there.slice(0, 12).join(", ")}${there.length > 12 ? " …" : ""}` : ""}`);
  }
  const abs = path.resolve(o.cwd ?? process.cwd(), spec);
  const st = lstat(abs);
  if (!st) throw new Error(`${spec} does not exist — a skill folder, a .skill or .zip, claude:<name> or codex:<name>`);
  if (st.isSymbolicLink()) throw new Error(`${spec} is a link — name the folder or file it points at`);
  if (st.isDirectory()) {
    if (!lstat(path.join(abs, "SKILL.md"))?.isFile()) throw new Error(`${spec} has no SKILL.md — a skill is a folder with a SKILL.md (a package to import is a .zip)`);
    return { kind: "folder", dir: abs, label: spec };
  }
  if (!st.isFile()) throw new Error(`${spec} is not a file or a folder`);
  if (/\.skill$/i.test(abs)) return { kind: "archive", file: abs, label: spec };
  const names = o.zipNames ? await o.zipNames(abs) : null;
  if (names && namesHoldSkill(names)) return { kind: "archive", file: abs, label: spec };
  return { kind: "package", file: abs };
}

/**
 * The bytes to send for a skill source: an archive as it is (the platform
 * unpacks and reviews it), a folder read by core without following a link
 * and zipped under its own name.
 * @param {{ kind: "folder", dir: string } | { kind: "archive", file: string }} src
 * @returns {Promise<Buffer>}
 */
export async function skillBytes(src) {
  if (src.kind === "archive") return fs.readFileSync(src.file);
  const { readSkillFolder } = /** @type {any} */ (await import("@foldrun/core/skill-import"));
  const { zip } = /** @type {any} */ (await import("@foldrun/core"));
  const read = readSkillFolder(src.dir);
  const top = path.basename(src.dir);
  return zip(read.files.map((/** @type {{ path: string, bytes: Buffer }} */ f) => ({ path: `${top}/${f.path}`, data: f.bytes })));
}

/** The names in a .zip, or null when it cannot be read (left to the platform to say why). @param {string} file */
export async function zipNames(file) {
  try {
    const { unzip } = /** @type {any} */ (await import("@foldrun/core"));
    // core's skill-import limits (1000 files, 5 MB one, 25 MB all): a larger archive is not a skill.
    return unzip(fs.readFileSync(file), { maxEntries: 1000, maxFileBytes: 5 * 1024 * 1024, maxTotalBytes: 25 * 1024 * 1024 });
  } catch {
    return null;
  }
}
