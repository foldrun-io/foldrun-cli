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
  // Absolute, as the tools themselves read a relative setting: from where they were started.
  if (kind === "claude") return [path.resolve(env.CLAUDE_CONFIG_DIR || path.join(home, ".claude"), "skills")];
  return [path.resolve(env.CODEX_HOME || path.join(home, ".codex"), "skills"), path.resolve(home, ".agents", "skills")];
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
    const lines = (text.split(/\r?\n---\s*(?:\r?\n|$)/)[0] ?? "").split(/\r?\n/);
    const at = lines.findIndex((l) => /^description:/.test(l));
    if (at < 0) return "";
    let value = (lines[at] ?? "").replace(/^description:\s*/, "");
    // A folded or literal block (`>`, `|`, with a chomping sign): its indented lines, as one line.
    if (/^[>|][+-]?\s*$/.test(value)) {
      const more = [];
      for (let i = at + 1; i < lines.length && /^\s+\S|^\s*$/.test(lines[i] ?? ""); i++) more.push((lines[i] ?? "").trim());
      value = more.filter(Boolean).join(" ");
    } else value = value.replace(/^(["'])(.*)\1\s*$/, "$2");
    return value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").trim();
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
    // The folder, or the one it is in, a link: never read through it (import its target by path).
    if (rootState(root, home) !== "ok") continue;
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
  // As core's unzip reads them: folders and macOS's own __MACOSX/ and .DS_Store left out, `\` as `/`, `.` and
  // empty parts dropped — so the kind is told from the names the skill reader will see.
  const names = entries
    .map((e) => e.path.replaceAll("\\", "/"))
    .filter((p) => !p.endsWith("/") && !/(^|\/)__MACOSX\//.test(p) && !/(^|\/)\.DS_Store$/.test(p) && !p.split("/").some((c) => c.toLowerCase() === ".git"))
    .map((p) => p.split("/").filter((x) => x !== "" && x !== ".").join("/"))
    .filter(Boolean);
  if (!names.length || names.includes("foldrun-package.json")) return false;
  if (names.includes("SKILL.md")) return true;
  const tops = new Set(names.map((p) => (p.includes("/") ? p.split("/")[0] : "")));
  const [top] = [...tops];
  // A package zipped by hand inside one folder keeps its manifest there: still a package.
  return tops.size === 1 && !!top && names.includes(`${top}/SKILL.md`) && !names.includes(`${top}/foldrun-package.json`);
}

/**
 * A skills folder that may be read: it, and the folder it is in (~/.claude,
 * $CLAUDE_CONFIG_DIR, ~/.codex, ~/.agents), are real folders — neither is a
 * link, so nothing is read through one. Null when it is not there.
 * @param {string} root @returns {null | "ok" | "link"}
 */
/** Is any folder from `base` down to `p` a link? Its real path is then not the path as written below `base`.
 *  @param {string} base @param {string} p */
function linkBelow(base, p) {
  try {
    return fs.realpathSync(p) !== path.join(fs.realpathSync(base), path.relative(base, p));
  } catch {
    return true;
  }
}

/** An absolute path's real path is the path as written, save the system's own top-level aliases (macOS's
 *  /tmp, /var and /etc are /private/…): no folder of it is a link anyone made. @param {string} p */
function linkAnywhere(p) {
  const written = process.platform === "darwin" && /^\/(?:tmp|var|etc)(?:\/|$)/.test(p) ? `/private${p}` : p;
  try {
    return fs.realpathSync(p) !== written;
  } catch {
    return true;
  }
}

function rootState(root, home = os.homedir()) {
  const st = lstat(root);
  const up = lstat(path.dirname(root));
  if (!st || !up) return null;
  if (st.isSymbolicLink() || up.isSymbolicLink()) return "link";
  if (!st.isDirectory() || !up.isDirectory()) return null;
  // Every folder between the home folder (or, for a configured folder elsewhere, the folder it is in) and the
  // skills folder is a real one: the real path is the path as written below that base.
  return (root.startsWith(home + path.sep) ? linkBelow(home, root) : linkAnywhere(root)) ? "link" : "ok";
}

/** The names in a .zip, read from its central directory alone — nothing is
 *  unpacked, so no size limit decides what kind it is. Null when the
 *  directory cannot be read (a ZIP64 archive, or no zip at all).
 *  @param {Buffer} buf @returns {Array<{ path: string }> | null} */
export function zipEntryNames(buf) {
  const from = Math.max(0, buf.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = buf.length - 22; i >= from; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = buf.readUInt16LE(eocd + 10);
  const offset = buf.readUInt32LE(eocd + 16);
  if (count === 0xffff || offset === 0xffffffff) return null;
  /** @type {Array<{ path: string }>} */
  const out = [];
  let p = offset;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) return null;
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    if (p + 46 + nameLen > buf.length) return null;
    out.push({ path: buf.toString("utf8", p + 46, p + 46 + nameLen) });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/** A file's bytes, opened without following a link and proved a plain file
 *  on the descriptor: what is classified is what is sent. @param {string} file */
function readNoFollow(file, max = Infinity, seen = /** @type {fs.Stats | null} */ (null)) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile()) throw new Error(`${file} is not a plain file`);
    // The very file that was checked: a folder on the way swapped for a link since then opens another one.
    if (seen && (st.dev !== seen.dev || st.ino !== seen.ino)) throw new Error(`${file} changed while it was read`);
    if (st.size > max) return null;
    // As large as it was when opened, never more: a file still growing is not read past that.
    const buf = Buffer.alloc(st.size);
    let got = 0;
    while (got < buf.length) {
      const n = fs.readSync(fd, buf, got, buf.length - got, got);
      if (n === 0) break;
      got += n;
    }
    return buf.subarray(0, got);
  } finally {
    fs.closeSync(fd);
  }
}

/** The most a .skill may be: well past what the platform takes (25 MB of files, unpacked). */
export const SKILL_ARCHIVE_MAX = 64 * 1024 * 1024;

/**
 * What a source names. A file is read here, once: its bytes are what is
 * classified and what is sent.
 *   { kind: "list", from }                    claude: / codex: with no name
 *   { kind: "folder", from?, dir, label }     a skill folder (read when sent, by core, no link followed)
 *   { kind: "archive", file, label, bytes }   a .skill, or a .zip whose names hold one skill
 *   { kind: "package", file, bytes }          any other .zip: a foldrun package, the import it always was
 * Throws with what to type instead when it names nothing usable.
 * @param {string} spec @param {{ cwd?: string, env?: NodeJS.ProcessEnv, home?: string }} [o]
 * @returns {Promise<{ kind: "list", from: "claude" | "codex" } | { kind: "folder", from?: "claude" | "codex", dir: string, label: string } | { kind: "archive", file: string, label: string, bytes: Buffer } | { kind: "package", file: string, bytes: Buffer }>}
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
      const state = rootState(root, home);
      if (state === "link") {
        problem ??= `${tilde(root, home)} or the folder it is in is a link — foldrun never reads skills through a link; import the folder by its own path`;
        continue;
      }
      if (!state) continue;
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
    // Folder names are anyone's to choose: what a terminal would act on is shown as "?".
    const there = listSkillHome(from, env, home).map((x) => x.name.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "?"));
    throw new Error(`no ${from === "claude" ? "Claude Code" : "Codex"} skill named ${name} in ${roots}${there.length ? ` — there: ${there.slice(0, 12).join(", ")}${there.length > 12 ? " …" : ""}` : ""}`);
  }
  const cwd = path.resolve(o.cwd ?? process.cwd());
  const abs = path.resolve(cwd, spec);
  const st = lstat(abs);
  if (!st) throw new Error(`${spec} does not exist — a skill folder, a .skill or .zip, claude:<name> or codex:<name>`);
  if (st.isSymbolicLink()) throw new Error(`${spec} is a link — name the folder or file it points at`);
  // No folder on the way to it is a link either, from where it is named from: this folder for a path under it,
  // else the home folder for one under that, else the folder it is in (a system's own /tmp → /private/tmp is above).
  const base = abs.startsWith(cwd + path.sep) ? cwd : abs.startsWith(home + path.sep) ? home : null;
  if (base ? linkBelow(base, abs) : linkAnywhere(abs)) throw new Error(`a folder on the way to ${spec} is a link — name the real path`);
  if (st.isDirectory()) {
    if (!lstat(path.join(abs, "SKILL.md"))?.isFile()) throw new Error(`${spec} has no SKILL.md — a skill is a folder with a SKILL.md (a package to import is a .zip)`);
    return { kind: "folder", dir: abs, label: spec };
  }
  if (!st.isFile()) throw new Error(`${spec} is not a file or a folder`);
  const skillFile = /\.skill$/i.test(abs);
  let bytes;
  try {
    // A .skill is read only up to what a skill can be; a .zip whole (a package may be larger), its kind by its names.
    bytes = readNoFollow(abs, skillFile ? SKILL_ARCHIVE_MAX : Infinity, st);
  } catch (err) {
    throw new Error(`${spec} could not be read as a plain file${/** @type {any} */ (err)?.code === "ELOOP" ? " — it is a link now" : ""}`);
  }
  const tooLarge = `${spec} is too large to be a skill (at most ${SKILL_ARCHIVE_MAX / 1024 / 1024} MB)`;
  if (!bytes) throw new Error(tooLarge);
  if (skillFile) return { kind: "archive", file: abs, label: spec, bytes };
  const names = zipEntryNames(bytes);
  if (names && namesHoldSkill(names)) {
    if (bytes.length > SKILL_ARCHIVE_MAX) throw new Error(tooLarge);
    return { kind: "archive", file: abs, label: spec, bytes };
  }
  return { kind: "package", file: abs, bytes };
}

/**
 * The bytes to send for a skill source: an archive's, as read when it was
 * named (the platform unpacks and reviews it); a folder read by core without
 * following a link and zipped under its own name.
 * @param {{ kind: "folder", dir: string } | { kind: "archive", bytes: Buffer }} src
 * @returns {Promise<Buffer>}
 */
export async function skillBytes(src) {
  if (src.kind === "archive") return src.bytes;
  const { readSkillFolder } = /** @type {any} */ (await import("@foldrun/core/skill-import"));
  const { zip } = /** @type {any} */ (await import("@foldrun/core"));
  const read = readSkillFolder(src.dir);
  const top = path.basename(src.dir);
  return zip(read.files.map((/** @type {{ path: string, bytes: Buffer }} */ f) => ({ path: `${top}/${f.path}`, data: f.bytes })));
}
