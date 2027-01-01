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

/** A .env file (`.env`, `.env.local`, `prod.env`): core's skill review leaves these out as holding secrets. */
const DOTENV = /(?:^|\/)(?:\.env(?:\.[^/]*)?|[^/]+\.env)$/i;

/** This system's path separators: `\` is one only on Windows (elsewhere it is a character of a name). */
const SEP = process.platform === "win32" ? /[\\/]+/ : /\/+/;

/**
 * The folders a source keeps its skills in, in the order they are read.
 * @param {"claude" | "codex"} kind
 * @param {NodeJS.ProcessEnv} [env] @param {string} [home]
 */
export function skillRoots(kind, env = process.env, home = os.homedir()) {
  // Absolute, as the tools themselves read a relative setting: from where they were started. A setting with a
  // `..` in it is not normalised into another folder (after a link the system reads it otherwise): it names
  // no folder here: it is kept as written, and never read from (rootState).
  // A relative one's leading `..`s are walked from the real folder it was started in, as the system does.
  const set = (/** @type {string | undefined} */ v, /** @type {string} */ dflt) => {
    if (!v) return path.resolve(dflt);
    if (path.isAbsolute(v)) return v.split(SEP).includes("..") ? v : path.resolve(v);
    const parts = v.split(SEP).filter((x) => x && x !== ".");
    let lead = 0;
    while (parts[lead] === "..") lead++;
    let here = process.cwd();
    try {
      here = fs.realpathSync(here);
    } catch {
      /* as it is */
    }
    const base = path.resolve(here, ...parts.slice(0, lead));
    const rest = parts.slice(lead);
    return rest.includes("..") ? `${base}${path.sep}${rest.join(path.sep)}` : path.resolve(base, ...rest);
  };
  /** @param {string} base */
  const skills = (base) => (base.split(SEP).includes("..") ? `${base}${path.sep}skills` : path.join(base, "skills"));
  if (kind === "claude") return [skills(set(env.CLAUDE_CONFIG_DIR, path.join(home, ".claude")))];
  return [skills(set(env.CODEX_HOME, path.join(home, ".codex"))), path.resolve(home, ".agents", "skills")];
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
function descriptionOf(file, seen = /** @type {fs.Stats | null} */ (null)) {
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
    const st = fs.fstatSync(fd);
    if (!st.isFile()) return "";
    // The SKILL.md that was listed: one reached through a folder swapped for a link since is another file.
    if (seen && (st.dev !== seen.dev || st.ino !== seen.ino)) return "";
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
 * @returns {Array<{ name: string, dir: string, root: string, description: string, id: { dev: number, ino: number } }>}
 */
export function listSkillHome(kind, env = process.env, home = os.homedir()) {
  /** @type {Map<string, { name: string, dir: string, root: string, description: string, id: { dev: number, ino: number } }>} */
  const found = new Map();
  for (const root of skillRoots(kind, env, home)) {
    // The folder, or the one it is in, a link: never read through it (import its target by path).
    if (rootState(root, home) !== "ok") continue;
    // Its real path as checked, held for the whole listing: a root swapped since is not listed from.
    let realRoot;
    try {
      realRoot = fs.realpathSync(root);
      // The resolution held is itself the link-free path: one taken after a swap is not trusted.
      if (realRoot !== expectedReal(root, home)) continue;
    } catch {
      continue;
    }
    let entries;
    try {
      entries = fs.readdirSync(root);
    } catch {
      continue;
    }
    for (const name of entries.sort()) {
      // Only what can be picked: a name with a backslash is no skill name (refused by name, and a zip would split it).
      if (name.startsWith(".") || found.has(name) || name.includes("\\")) continue;
      const dir = path.join(root, name);
      const dirSt = lstat(dir);
      if (!dirSt?.isDirectory()) continue; // a link is never a directory to lstat
      const md = path.join(dir, "SKILL.md");
      // Inside the real skills folder, before and after its description is read: a folder swapped for a link
      // in between is left out.
      const inside = () => {
        try {
          return fs.realpathSync(root) === realRoot && fs.realpathSync(dir) === path.join(realRoot, name);
        } catch {
          return false;
        }
      };
      if (!inside()) continue;
      const mdSt = lstat(md);
      if (!mdSt?.isFile()) continue;
      const description = descriptionOf(md, mdSt);
      if (!inside()) continue;
      // Which folder it was, for a pick from this list to be held to (a folder replaced at the path since is another).
      found.set(name, { name, dir, root, description, id: { dev: dirSt.dev, ino: dirSt.ino } });
    }
  }
  return [...found.values()];
}

/** `~/x` for a path under the home folder. @param {string} p @param {string} [home] */
export const tilde = (p, home = os.homedir()) => (p === home || p.startsWith(home + path.sep) ? `~${p.slice(home.length)}` : p);

/** Where core's package reader (readPackage) finds a manifest: at the top, or in the archive's one top folder
 *  when everything is in it and that folder is not one of a project's own (agents, skills, memory …). Nowhere
 *  else is a zip a package. @param {string[]} names */
export function namesHoldManifest(names) {
  if (names.includes("foldrun-package.json")) return true;
  const tops = new Set(names.map((p) => p.split("/")[0]));
  const [top] = [...tops];
  const own = ["agents", "flows", "evals", "skills", "knowledge", "tools", "memory", "state"];
  return tops.size === 1 && !!top && names.every((p) => p.includes("/")) && !own.includes(top) && names.includes(`${top}/foldrun-package.json`);
}

/** The folders core's package reader never takes for a wrapper (readPackage): a SKILL.md alone in one is a package's. */
export const AUTHORED_TOPS = ["agents", "flows", "evals", "skills", "knowledge", "tools", "memory", "state"];

const PROJECT_CONTAINERS = ["projects", "workspaces"];

/** @param {string} file */
function isProjectContainerPath(file) {
  const slash = file.indexOf("/");
  return slash > 0 && PROJECT_CONTAINERS.includes(file.slice(0, slash));
}

/** A project's own files at the top of a zip: what a hand-zipped project holds and a skill never does.
 *  @param {string[]} names */
function namesHoldProject(names) {
  // By what only a project holds: an agent's agent.md, a flow, a project folder. A skill's own evals/ and
  // Codex's agents/openai.yaml are a skill's (Codex).
  return names.some((p) => p === "AGENTS.md" || p === "project.md" || /^agents\/[^/]+\/agent\.md$/.test(p) || /^flows\/[^/]+\.md$/.test(p) || isProjectContainerPath(p));
}

/** Folders a project or an account folder has of its own: a SKILL.md in one is that folder's file. */
export const PROJECT_FOLDERS = ["agents", "flows", "evals", "skills", "knowledge", "tools", "memory", "state", "library", ...PROJECT_CONTAINERS];


/** A `.zip` holding one skill, by its names alone: SKILL.md at the top, or in
 *  its one top folder, and no package manifest. Anything else is a package.
 *  @param {Array<{ path: string }>} entries */
export function namesHoldSkill(entries) {
  // As core's unzip reads them: folders and macOS's own __MACOSX/ and .DS_Store left out, `\` as `/`, `.` and
  // empty parts dropped — so the kind is told from the names the skill reader will see.
  const names = entries
    .filter((e) => !e.path.endsWith("/")) // a folder by its raw name, as core's unzip tells one
    .map((e) => e.path.replaceAll("\\", "/"))
    .filter((p) => !/(^|\/)__MACOSX\//.test(p) && !/(^|\/)\.DS_Store$/.test(p) && !p.split("/").some((c) => c.toLowerCase() === ".git"))
    .map((p) => p.split("/").filter((x) => x !== "" && x !== ".").join("/"))
    .filter(Boolean);
  if (!names.length || namesHoldManifest(names)) return false;
  // SKILL.md at the top beside a project's own files (AGENTS.md, agents/, flows/ …): which is meant cannot be
  // told, so it is neither (namesLookLikeSkill refuses it and asks) (Codex).
  if (names.includes("SKILL.md")) return !namesHoldProject(names);
  const tops = new Set(names.map((p) => (p.includes("/") ? p.split("/")[0] : "")));
  const [top] = [...tops];
  // A package zipped by hand inside one folder keeps its manifest there: still a package.
  // A project's own folder (knowledge/SKILL.md) is a package's document, as core's package reader keeps it (Codex).
  // Inside the one top folder, the same question: a project's files beside the SKILL.md make it neither (Codex).
  const inner = names.map((p) => p.slice(top.length + 1));
  return tops.size === 1 && !!top && !AUTHORED_TOPS.includes(top) && names.includes(`${top}/SKILL.md`) && !namesHoldProject(inner);
}

/**
 * A zip that is neither: a skill's folder (`<top>/SKILL.md`) with files beside it, and no package manifest.
 * Sent as a package it would carry the skill's files (a .env too) past the skill checks; it is refused here.
 * @param {Array<{ path: string }>} entries
 */
export function namesLookLikeSkill(entries) {
  const names = entries
    .filter((e) => !e.path.endsWith("/"))
    .map((e) => e.path.replaceAll("\\", "/").split("/").filter((x) => x !== "" && x !== ".").join("/"))
    .filter((p) => p && !/(^|\/)__MACOSX\//.test(p) && !/(^|\/)\.DS_Store$/.test(p));
  // A manifest makes it a package only where core's package reader finds one (Codex).
  if (namesHoldManifest(names)) return false;
  // A skill.md at the top in another casing, or SKILL.md beside a project's files: not to be sent as a package.
  if (names.some((p) => /^skill\.md$/i.test(p))) return true;
  // Any casing of SKILL.md (a skill written on a case-blind disk): refused here rather than sent as a package (Codex).
  // Not in a project's own folder (knowledge/SKILL.md is a document there, and a package reads it as one).
  if (names.some((p) => /^[^/]+\/skill\.md$/i.test(p) && !PROJECT_FOLDERS.includes(p.split("/")[0]))) return true;
  // A skill deeper down with a .env anywhere (Codex): sent as a package, the .env would leave this computer before
  // any review. A hand-zipped project with skills/<n>/SKILL.md and no .env is still a package.
  return names.some((p) => /(^|\/)skill\.md$/i.test(p)) && names.some((p) => DOTENV.test(p));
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
export function linkAnywhere(p) {
  const written = process.platform === "darwin" && /^\/(?:tmp|var|etc)(?:\/|$)/.test(p) ? `/private${p}` : p;
  try {
    return fs.realpathSync(p) !== written;
  } catch {
    return true;
  }
}

function rootState(root, home = os.homedir()) {
  // A `..` left in a configured folder: not read (normalised it could be another folder than the system's).
  if (root.split(SEP).includes("..")) return "link";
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
 *  unpacked, so no size limit decides what kind it is. `read(at, length)`
 *  gives bytes of the archive; only its end and its directory are read.
 *  Null when the directory cannot be read (a ZIP64 archive, or no zip at all).
 *  @param {number} size @param {(at: number, length: number) => Buffer} read
 *  @returns {Array<{ path: string }> | null} */
function namesOfZip(size, read) {
  if (size < 22) return null;
  const tailLen = Math.min(size, 22 + 0xffff);
  const tail = read(size - tailLen, tailLen);
  // The end record whose comment runs exactly to the end of the file and whose directory ends where it starts:
  // a signature inside a comment (or inside the data) is not taken for it (Codex).
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail.readUInt32LE(i) !== 0x06054b50) continue;
    if (i + 22 + tail.readUInt16LE(i + 20) !== tail.length) continue;
    if (tail.readUInt32LE(i + 16) + tail.readUInt32LE(i + 12) !== size - tailLen + i) continue;
    eocd = i;
    break;
  }
  if (eocd < 0) return null;
  const count = tail.readUInt16LE(eocd + 10);
  const cdSize = tail.readUInt32LE(eocd + 12);
  const cdOffset = tail.readUInt32LE(eocd + 16);
  if (count === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) return null;
  if (tail.readUInt16LE(eocd + 8) !== count || tail.readUInt16LE(eocd + 4) !== 0 || tail.readUInt16LE(eocd + 6) !== 0) return null;
  if (cdOffset + cdSize > size || cdSize > 64 * 1024 * 1024) return null;
  const cd = read(cdOffset, cdSize);
  /** @type {Array<{ path: string }>} */
  const out = [];
  let p = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > cd.length || cd.readUInt32LE(p) !== 0x02014b50) return null;
    const nameLen = cd.readUInt16LE(p + 28);
    const extraLen = cd.readUInt16LE(p + 30);
    const commentLen = cd.readUInt16LE(p + 32);
    if (p + 46 + nameLen > cd.length) return null;
    out.push({ path: cd.toString("utf8", p + 46, p + 46 + nameLen) });
    p += 46 + nameLen + extraLen + commentLen;
  }
  // Every byte of the directory accounted for by its entries: a list cut short is not the list.
  return p === cd.length ? out : null;
}

/** The names in a .zip held in memory. @param {Buffer} buf */
export const zipEntryNames = (buf) => namesOfZip(buf.length, (at, length) => buf.subarray(at, at + length));

/** A file opened without following a link, proved a plain file on the
 *  descriptor and — when `seen` is given — the very file that was checked
 *  (a folder on the way swapped for a link since then opens another one).
 *  @param {string} file @param {fs.Stats | null} seen */
export function openPlain(file, seen) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
  try {
    const st = fs.fstatSync(fd);
    if (!st.isFile()) throw new Error(`${file} is not a plain file`);
    if (seen && (st.dev !== seen.dev || st.ino !== seen.ino)) throw new Error(`${file} changed while it was read`);
    return { fd, size: st.size };
  } catch (err) {
    fs.closeSync(fd);
    throw err;
  }
}

/** What a folder was when it was checked: its device, inode and real path. @param {string} dir */
function identity(dir) {
  const st = fs.lstatSync(dir);
  return { dev: st.dev, ino: st.ino, real: fs.realpathSync(dir) };
}

/** The real path a folder must have for no folder on the way to it to be a link: as written below the home
 *  folder for one under it (its skills homes), else as written from the top, the system's own aliases aside.
 *  @param {string} p @param {string} [home] */
function expectedReal(p, home) {
  if (home && p.startsWith(home + path.sep)) return path.join(fs.realpathSync(home), path.relative(home, p));
  return process.platform === "darwin" && /^\/(?:tmp|var|etc)(?:\/|$)/.test(p) ? `/private${p}` : p;
}

/** A folder's identity, taken once and proved to be the link-free path: the check and what is read later are
 *  the same resolution, so nothing can change between them. Null when a folder on the way is a link.
 *  @param {string} dir @param {string} [home] */
function checkedIdentity(dir, home) {
  try {
    const id = identity(dir);
    return id.real === expectedReal(dir, home) ? id : null;
  } catch {
    return null;
  }
}

/** A name or description on one line, shown as it is: what would break the line, or reorder or hide what
 *  follows, is shown as "?". @param {string} s */
export const oneLine = (s) => String(s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g, "?");

/** `length` bytes at `at` from a descriptor, no more. @param {number} fd @param {number} at @param {number} length */
function readAt(fd, at, length) {
  const buf = Buffer.alloc(length);
  let got = 0;
  while (got < length) {
    const n = fs.readSync(fd, buf, got, length - got, at + got);
    if (n === 0) break;
    got += n;
  }
  return buf.subarray(0, got);
}

/** The names in an open .zip, its contents not read. @param {{ fd: number, size: number }} file */
export const zipNamesAt = (file) => namesOfZip(file.size, (at, length) => readAt(file.fd, at, length));

/** The most a skill may be as sent, zipped: what the platform's import takes in one request (its body
 *  limit, 10 MB). Unpacked, its files may be more (25 MB, core's SKILL_IMPORT_LIMITS). */
export const SKILL_ARCHIVE_MAX = 10 * 1024 * 1024;

/**
 * What a source names. A file is read here, once: its bytes are what is
 * classified and what is sent.
 *   { kind: "list", from }                    claude: / codex: with no name
 *   { kind: "folder", from?, dir, label }     a skill folder (read when sent, by core, no link followed)
 *   { kind: "archive", file, label, bytes }   a .skill, or a .zip whose names hold one skill
 *   { kind: "package", file, bytes }          any other .zip: a foldrun package, the import it always was
 * Throws with what to type instead when it names nothing usable.
 * @param {string} spec @param {{ cwd?: string, env?: NodeJS.ProcessEnv, home?: string, skillOnly?: boolean }} [o]
 * @returns {Promise<{ kind: "list", from: "claude" | "codex" } | { kind: "folder", from?: "claude" | "codex", dir: string, label: string, seen: { dev: number, ino: number, real: string } } | { kind: "archive", file: string, label: string, bytes: Buffer } | { kind: "package", file: string, bytes: Buffer | null }>}
 */
export async function skillSource(spec, o = {}) {
  try {
    return await sourceOf(spec, o);
  } catch (err) {
    // A path or a folder name is anyone's to choose: said on one line, what a terminal acts on as "?".
    throw new Error(oneLine(err instanceof Error ? err.message : String(err)));
  }
}

/** skillSource's work. @param {string} spec @param {{ cwd?: string, env?: NodeJS.ProcessEnv, home?: string, skillOnly?: boolean }} o
 *  @returns {ReturnType<typeof skillSource>} */
async function sourceOf(spec, o) {
  // Nothing named is no source (never this folder by accident: `.` says that).
  if (!spec.trim()) throw new Error("no source given — a skill folder (`.` for this one), a .skill or .zip, claude:<name> or codex:<name>");
  const env = o.env ?? process.env;
  const home = o.home ?? os.homedir();
  // The name is everything after the colon, whatever it holds (a newline too): it stays a name, never a path.
  const m = /^(claude|codex):([\s\S]*)$/i.exec(spec);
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
        problem ??= `${tilde(root, home)} or the folder it is in is a link — foldrun never reads skills through a link (nor a setting that goes back up with ..); import the folder by its own path`;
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
      const seen = checkedIdentity(dir, home);
      if (!seen) {
        problem ??= `a folder on the way to ${tilde(dir, home)} is a link — foldrun never reads skills through a link`;
        continue;
      }
      return { kind: "folder", from, dir, label: `${from}:${name}`, seen };
    }
    if (problem) throw new Error(problem);
    // Folder names are anyone's to choose: what a terminal would act on is shown as "?".
    const there = listSkillHome(from, env, home).map((x) => oneLine(x.name));
    throw new Error(`no ${from === "claude" ? "Claude Code" : "Codex"} skill named ${name} in ${roots}${there.length ? ` — there: ${there.slice(0, 12).join(", ")}${there.length > 12 ? " …" : ""}` : ""}`);
  }
  // `~/…` as typed where no shell expands it (koder's /setup skills import): this person's home.
  // The prefix only: what follows stays as typed (its `..` and links are checked below, not normalised away).
  if (spec === "~" || /^~[\\/]/.test(spec)) spec = home.replace(/[\\/]+$/, "") + spec.slice(1);
  // A relative path is walked from the folder this really is: `..` from a folder reached by a link is the
  // link target's parent to the system, so it is to this too.
  let cwd = path.resolve(o.cwd ?? process.cwd());
  try {
    cwd = fs.realpathSync(cwd);
  } catch {
    /* not there: what is named under it is not either, said below */
  }
  // `link/..` is the link target's parent to the system, but path.resolve would drop both: a `..` after a
  // link is refused before anything is normalised, so the folder read is the one named.
  /** Why this path reaches through a link, if it does: a skill is never read so; a package still is (below). */
  let linked = "";
  {
    // After the root (a drive or UNC share on Windows), by this system's separators.
    const root = path.isAbsolute(spec) ? path.parse(spec).root : "";
    const parts = spec.slice(root.length).split(SEP);
    let at = root ? path.resolve(root) : cwd;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i] ?? "";
      if (!part || part === ".") continue;
      if (part === ".." && parts.slice(0, i).some((x) => x && x !== "." && x !== "..")) {
        // Back up out of a real folder only: not a link, not a file, not something that is not there.
        const here = lstat(at);
        if (here?.isSymbolicLink()) {
          linked ||= `${spec} goes back up out of a link — name the real path`;
          break;
        }
        if (!here?.isDirectory()) throw new Error(`${spec} goes back up out of ${path.basename(at)}, which is not a folder here — name the real path`);
      }
      at = part === ".." ? path.dirname(at) : path.join(at, part);
    }
  }
  const abs = path.resolve(cwd, spec);
  const st = linked ? null : lstat(abs);
  if (!linked && !st) throw new Error(`${spec} does not exist — a skill folder, a .skill or .zip, claude:<name> or codex:<name>`);
  if (!linked && st?.isSymbolicLink()) linked = `${spec} is a link — name the folder or file it points at`;
  // No folder on the way to it is a link either, from the top (the system's own /tmp → /private/tmp aside).
  if (!linked && linkAnywhere(abs)) linked = `a folder on the way to ${spec} is a link — name the real path`;
  // Through a link: a package is imported as it always was (the system follows the path as written); a skill
  // or a folder is refused.
  if (linked) return linkedPackage(path.isAbsolute(spec) ? spec : `${cwd}${path.sep}${spec}`, spec, linked, o);
  if (!st) throw new Error(`${spec} does not exist`);
  if (st.isDirectory()) {
    if (!lstat(path.join(abs, "SKILL.md"))?.isFile()) throw new Error(`${spec} has no SKILL.md — a skill is a folder with a SKILL.md (a package to import is a .zip)`);
    // A project's own files beside the SKILL.md (AGENTS.md, project.md, an agent, a flow): not sent as a skill (Codex).
    const top = (() => {
      try {
        return fs.readdirSync(abs);
      } catch {
        return [];
      }
    })();
    const proj = ["AGENTS.md", "project.md"].some((n) => top.includes(n)) || PROJECT_CONTAINERS.some((n) => top.includes(n) && lstat(path.join(abs, n))?.isDirectory()) ||
      ["agents", "flows"].some((d) => {
        // Never read through a link: only a real folder is looked in, and only a real agent folder (Codex).
        if (!lstat(path.join(abs, d))?.isDirectory()) return false;
        try {
          return fs.readdirSync(path.join(abs, d)).some((n) => (d === "agents" ? lstat(path.join(abs, d, n))?.isDirectory() && lstat(path.join(abs, d, n, "agent.md"))?.isFile() : /\.md$/.test(n)));
        } catch {
          return false;
        }
      });
    if (proj) throw new Error(`${spec} holds a SKILL.md and a project's own files (AGENTS.md, agents/, flows/ …), so whether it is a skill or a project cannot be told — nothing was sent; import the skill's own folder`);
    const seen = checkedIdentity(abs);
    if (!seen) throw new Error(`a folder on the way to ${spec} is a link — name the real path`);
    return { kind: "folder", dir: abs, label: spec, seen };
  }
  if (!st.isFile()) throw new Error(`${spec} is not a file or a folder`);
  const skillFile = /\.skill$/i.test(abs);
  const tooLarge = `${spec} is too large to send as a skill (the platform takes at most ${SKILL_ARCHIVE_MAX / 1024 / 1024} MB zipped)`;
  let opened;
  try {
    opened = openPlain(abs, st);
  } catch (err) {
    throw new Error(`${spec} could not be read as a plain file${/** @type {any} */ (err)?.code === "ELOOP" ? " — it is a link now" : ""}`);
  }
  const { fd, size } = opened;
  try {
    // Its kind from its directory alone, before its payload is read: a skill is held to the skill limit
    // without reading it; a package (which may be larger) is read whole, as it always was. One descriptor
    // throughout, and never past the size it had when opened: what is classified is what is sent.
    // A .skill past the limit is refused before its list is read at all (Codex).
    if (skillFile && size > SKILL_ARCHIVE_MAX) throw new Error(tooLarge);
    const read = namesOfZip(size, (at, length) => readAt(fd, at, length));
    // A list of files this cannot read: nothing is sent unseen, a package or not (Codex) — what it holds cannot be told.
    if (!read) throw new Error(unreadable(spec));
    const listed = read ?? [];
    const isSkill = skillFile || namesHoldSkill(listed);
    if (!isSkill && namesLookLikeSkill(listed)) throw new Error(ambiguous(spec));
    if (!isSkill) refusePackageNames(spec, listed);
    if (isSkill && size > SKILL_ARCHIVE_MAX) throw new Error(tooLarge);
    // Where only a skill is wanted (koder's /setup skills import), a package is said without reading it.
    if (!isSkill && o.skillOnly) return { kind: "package", file: abs, bytes: null };
    // A package is read whole, as fs.readFileSync did, up to what it would read (2 GB): past that it is refused, not allocated.
    // The most a package may be, read as the platform reads one (50 MB unpacked, so no more zipped): past it,
    // refused before it is read whole (Codex).
    if (size > PACKAGE_MAX) throw new Error(`${spec} is ${Math.ceil(size / 1024 / 1024)} MB — a package is at most ${PACKAGE_MAX / 1024 / 1024} MB; nothing was sent`);
    const bytes = readAt(fd, 0, size);
    // Unlisted and naming a SKILL.md: perhaps a skill this cannot look inside — not sent unseen.
    // The bytes read are the ones classified: a file cut short or rewritten while it was read is refused.
    // Their own list, read once; one that cannot be read now and could before is a change (Codex).
    const now = zipEntryNames(bytes);
    if (read && !now) throw new Error(`${spec} changed while it was read — run the import again`);
    const again = skillFile || namesHoldSkill(now ?? []);
    if (!isSkill && namesLookLikeSkill(now ?? [])) throw new Error(ambiguous(spec));
    if (!isSkill) refusePackageNames(spec, now ?? []);
    if (bytes.length !== size || again !== isSkill) throw new Error(`${spec} changed while it was read — run the import again`);
    return isSkill ? { kind: "archive", file: abs, label: spec, bytes } : { kind: "package", file: abs, bytes };
  } finally {
    fs.closeSync(fd);
  }
}

/** What a zip sent as a package must not hold: a .env (it may hold secrets) or a repository's own folder (its
 *  history and settings). A `foldrun export` holds neither; one that does is refused before anything leaves (Codex).
 *  @param {string} spec @param {Array<{ path: string }>} entries */
export function refusePackageNames(spec, entries) {
  const names = entries.filter((e) => !e.path.endsWith("/")).map((e) => e.path.replaceAll("\\", "/").split("/").filter((x) => x !== "" && x !== ".").join("/"));
  const env = names.find((p) => DOTENV.test(p));
  if (env) throw new Error(`${spec} holds ${oneLine(env)} — an .env file may hold secrets, and nothing that holds one is sent; take it out (values go in the vault: foldrun secrets set NAME)`);
  const git = names.find((p) => p.split("/").some((c) => c.toLowerCase() === ".git"));
  if (git) throw new Error(`${spec} holds a .git folder (a repository's history and settings) — nothing was sent; zip it without it`);
}

/**
 * A package's bytes as sent: rebuilt from the files its list names, read as the platform's package reader reads
 * them (the same limits), so bytes an archive kept that its list no longer names never leave (Codex).
 * @param {string} spec @param {Buffer} bytes @returns {Promise<Buffer>}
 */
export async function packageBytes(spec, bytes) {
  const { zip, unzip } = /** @type {any} */ (await import("@foldrun/core"));
  let entries;
  try {
    entries = unzip(bytes, { maxEntries: 5000, maxFileBytes: 10 * 1024 * 1024, maxTotalBytes: 50 * 1024 * 1024 });
  } catch (err) {
    throw new Error(`${spec} cannot be read as a package: ${oneLine(err instanceof Error ? err.message : String(err))} — nothing was sent`);
  }
  refusePackageNames(spec, entries);
  // What is sent is what was classified: entries read differently here that hold a skill are refused (Codex).
  if (namesHoldSkill(entries) || namesLookLikeSkill(entries)) throw new Error(`${spec} changed while it was read — run the import again`);
  // Nothing a project imports (after the one wrapper folder core's package reader looks through): refused here,
  // not sent whole to learn that — a skill zipped too deep in a repository is the usual case (Codex).
  {
    const names = entries.map((/** @type {{ path: string }} */ e) => e.path);
    const tops = new Set(names.map((p) => p.split("/")[0]));
    const [one] = [...tops];
    const inner = tops.size === 1 && names.every((p) => p.includes("/")) && !AUTHORED_TOPS.includes(String(one)) ? names.map((p) => p.slice(String(one).length + 1)) : names;
    if (!inner.some((p) => p === "AGENTS.md" || p === "project.md" || p === "foldrun-package.json" || ["agents", "flows", "evals", "skills", "knowledge", "tools"].includes(p.split("/")[0]) && p.includes("/"))) {
      throw new Error(`${spec} holds nothing a project imports (no AGENTS.md, agents/, flows/, skills/ … at its top) — nothing was sent; to import a skill, name its own folder (the one with SKILL.md), or zip that folder alone`);
    }
  }
  const out = zip(entries.map((/** @type {{ path: string, data: Buffer }} */ e) => ({ path: e.path, data: e.data })));
  // The platform takes a package of at most 20 MB in one request: said here, before it is sent (Codex).
  if (out.length > 20 * 1024 * 1024) throw new Error(`${spec} comes to ${Math.ceil(out.length / 1024 / 1024)} MB zipped — the platform takes a package of at most 20 MB; nothing was sent`);
  return out;
}

/** The most a package zip may be (core's package reader unpacks at most 50 MB). */
const PACKAGE_MAX = 50 * 1024 * 1024;

/** @param {string} spec */
const unreadable = (spec) => `${spec} is not a zip whose list of files can be read here — nothing was sent (a package comes from \`foldrun export\`; a skill is a folder, a .skill or a .zip of one)`;

/** @param {string} spec */
const ambiguous = (spec) => `${spec} holds a skill (a SKILL.md) beside other files, and no package manifest, so whether it is a skill or a project cannot be told — nothing was sent; zip the skill's folder alone (or import the folder), or zip the project without the SKILL.md`;

/**
 * A path that reaches through a link: read as the system follows it, for a package only (as `foldrun import`
 * always read one); a skill, a .skill or a folder so reached is refused with `why`.
 * @param {string} raw the path as written, for the system to resolve @param {string} spec @param {string} why
 * @param {{ skillOnly?: boolean }} o
 * @returns {{ kind: "package", file: string, bytes: Buffer | null }}
 */
function linkedPackage(raw, spec, why, o) {
  // A .skill cannot be a package: the link is not opened at all (Codex).
  if (/\.skill$/i.test(raw)) throw new Error(why);
  let fd;
  try {
    fd = fs.openSync(raw, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK ?? 0));
  } catch {
    // Not a file it can open (a folder, nothing there): why the path was not taken as it stands.
    throw new Error(why);
  }
  try {
    const st = fs.fstatSync(fd);
    if (st.isDirectory()) throw new Error(why);
    if (!st.isFile()) throw new Error(`${spec} is not a file or a folder`);
    const size = st.size;
    const read = namesOfZip(size, (at, length) => readAt(fd, at, length));
    if (!read && /\.skill$/i.test(raw)) throw new Error(why);
    if (!read) throw new Error(unreadable(spec));
    const listed = read ?? [];
    if (/\.skill$/i.test(raw) || namesHoldSkill(listed)) throw new Error(why);
    if (namesLookLikeSkill(listed)) throw new Error(ambiguous(spec));
    refusePackageNames(spec, listed);
    if (o.skillOnly) return { kind: "package", file: raw, bytes: null };
    // The most a package may be, read as the platform reads one (50 MB unpacked, so no more zipped): past it,
    // refused before it is read whole (Codex).
    if (size > PACKAGE_MAX) throw new Error(`${spec} is ${Math.ceil(size / 1024 / 1024)} MB — a package is at most ${PACKAGE_MAX / 1024 / 1024} MB; nothing was sent`);
    const bytes = readAt(fd, 0, size);
    const now = zipEntryNames(bytes);
    if (read && !now) throw new Error(`${spec} changed while it was read — run the import again`);
    if (namesLookLikeSkill(now ?? [])) throw new Error(ambiguous(spec));
    refusePackageNames(spec, now ?? []);
    if (bytes.length !== size || namesHoldSkill(now ?? [])) throw new Error(`${spec} changed while it was read — run the import again`);
    return { kind: "package", file: raw, bytes };
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * The bytes to send for a skill source: an archive's, as read when it was
 * named (the platform unpacks and reviews it); a folder read by core without
 * following a link and zipped under its own name.
 * A folder's .env files (a skill's scripts may keep keys there) never leave this computer: left out before
 * anything is sent, each named in `left` for the person to be told.
 * @param {{ kind: "folder", dir: string, seen?: { dev: number, ino: number, real: string } } | { kind: "archive", bytes: Buffer }} src
 * @param {string[]} [left]
 */
export async function skillUpload(src, left = []) {
  const { isSkillAsset } = await import("@foldrun/core");
  const hasAttachments = (/** @type {{ path: string }[]} */ files) =>
    files.some((f) => isSkillAsset(`skills/import/${f.path}`));
  if (src.kind === "archive") {
    // An archive is sent as it is: one holding a .env file is refused here, before anything leaves.
    const names = zipEntryNames(src.bytes);
    // Its list of files unread (an archive this reader does not take): nothing is sent unseen.
    if (!names) throw new Error("its list of files cannot be read here (not a plain zip) — nothing was sent; unzip it and import the folder");
    // As core's reader names them: `\` as `/`, empty and `.` parts dropped (`a/.env/.` is `a/.env`).
    const envs = names
      // A folder is told by its raw name (core's unzip: a trailing "/" only), then the name tidied.
      .filter((e) => !e.path.endsWith("/"))
      .map((e) => e.path.replaceAll("\\", "/").split("/").filter((x) => x !== "" && x !== ".").join("/"))
      .filter((p) => DOTENV.test(p));
    // A repository's own folder (its history, its config) is not the skill: refused, as the folder import leaves it.
    if (names.some((e) => !e.path.endsWith("/") && e.path.replaceAll("\\", "/").split("/").some((c) => c.toLowerCase() === ".git"))) throw new Error("it holds a .git folder (a repository's history and settings) and an archive is sent as it is — zip the skill without it, or import the folder (its .git stays here)");
    if (envs.length) throw new Error(`it holds ${envs.map((p) => oneLine(p)).join(", ")} — an .env file may hold secrets and an archive is sent as it is: take them out (values go in the vault: foldrun secrets set NAME), or import the folder (its .env files stay here)`);
    // What is sent is rebuilt from the files the skill reader takes out of it, as the platform's reads it (Codex):
    // bytes an archive kept that its list no longer names (one changed in place) never leave this computer.
    const { readSkillArchive: readArchive } = /** @type {any} */ (await import("@foldrun/core/skill-import"));
    const { zip: zipUp } = /** @type {any} */ (await import("@foldrun/core"));
    let got;
    try {
      got = readArchive(src.bytes);
    } catch (err) {
      throw new Error(`${oneLine(err instanceof Error ? err.message : String(err))} — nothing was sent`);
    }
    const files = /** @type {Array<{ path: string, bytes: Buffer }>} */ (got.files);
    if (files.some((f) => isProjectContainerPath(f.path))) throw new Error(ambiguous("the archive"));
    const env = files.find((f) => DOTENV.test(f.path));
    if (env) throw new Error(`it holds ${oneLine(env.path)} — an .env file may hold secrets: take it out (values go in the vault: foldrun secrets set NAME), or import the folder (its .env files stay here)`);
    return { attachments: hasAttachments(files), bytes: zipUp(files.map((f) => ({ path: got.folder ? `${got.folder}/${f.path}` : f.path, data: f.bytes }))) };
  }
  const { zip } = /** @type {any} */ (await import("@foldrun/core"));
  const top = path.basename(src.dir);
  const sent = await skillFolderFiles(src);
  // The same .env rule the platform's review leaves such files out by — applied here, so they are never sent.
  const kept = sent.filter((/** @type {{ path: string }} */ f) => {
    if (!DOTENV.test(f.path)) return true;
    left.push(f.path);
    return false;
  });
  return { attachments: hasAttachments(kept), bytes: zip(kept.map((/** @type {{ path: string, bytes: Buffer }} */ f) => ({ path: `${top}/${f.path}`, data: f.bytes }))) };
}


/** Read the checked folder once and verify that the files belong to a skill.
 * @param {{ dir: string, seen?: { dev: number, ino: number, real: string } }} src
 * @returns {Promise<Array<{ path: string, bytes: Buffer }>>} */
export async function skillFolderFiles(src) {
  const { readSkillFolder } = /** @type {any} */ (await import("@foldrun/core/skill-import"));
  // The folder read is the folder that was checked, before and after: one swapped for a link, or moved, is refused.
  const same = () => {
    try {
      const now = identity(src.dir);
      return !src.seen || (now.dev === src.seen.dev && now.ino === src.seen.ino && now.real === src.seen.real);
    } catch {
      return false;
    }
  };
  if (!same()) throw new Error(`${oneLine(src.dir)} changed since it was checked — run the import again`);
  let read;
  try {
    read = readSkillFolder(src.dir);
  } catch (err) {
    throw new Error(oneLine(err instanceof Error ? err.message : String(err)));
  }
  if (!same()) throw new Error(`${oneLine(src.dir)} changed while it was read — run the import again`);
  // Every way of naming a folder (a path, claude:, codex:, the list) gets the same check, on the files read (Codex).
  // AGENTS.md may be the skill's own instructions. An agent, a flow, or a projects/ or
  // legacy workspaces/ folder marks a project or organization export.
  if (read.files.some((/** @type {{ path: string }} */ f) => /^agents\/[^/]+\/agent\.md$/.test(f.path) || /^flows\/[^/]+\.md$/.test(f.path) || isProjectContainerPath(f.path))) throw new Error(`${oneLine(src.dir)} holds a SKILL.md and a project's own files (AGENTS.md, agents/, flows/ …), so whether it is a skill or a project cannot be told — nothing was sent; import the skill's own folder`);
  // A name a zip cannot carry as it is (a backslash, a file's own character on this system, is a folder break
  // in a zip): refused, not sent under another layout.
  const top = path.basename(src.dir);
  if (top.includes("\\")) throw new Error(`${oneLine(top)}: a backslash in the folder's name cannot go in a skill — rename it`);
  const odd = read.files.find((/** @type {{ path: string }} */ f) => f.path.includes("\\"));
  if (odd) throw new Error(`${oneLine(odd.path)}: a backslash in a file name cannot go in a skill — rename it`);
  // What the skill reader drops is not sent at all: a worktree's `.git` file names where its repository is
  // on this computer; __MACOSX/ and .DS_Store are the Finder's.
  return read.files.filter((/** @type {{ path: string }} */ f) => !/(^|\/)__MACOSX\//.test(f.path) && !/(^|\/)\.DS_Store$/.test(f.path) && !f.path.split("/").some((c) => c.toLowerCase() === ".git"));
}

/** @param {Parameters<typeof skillUpload>[0]} src @param {string[]} [left] @returns {Promise<Buffer>} */
export async function skillBytes(src, left = []) {
  return (await skillUpload(src, left)).bytes;
}
