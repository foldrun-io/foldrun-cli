// What this CLI wrote under the name `koder` into Claude Code's and Claude Desktop's own settings, given the new one
// (owner, 28 Dec 2026: "we can retire koder and use cloudagent"; foldrun-infra/docs/cloudagent-koder-plan.md §2):
// `cloudagent` by the cloudagent package, `foldrun` by foldrun's on a computer that is not CloudAgent's.
//
// The old command goes on as a forwarder on CloudAgent's computers (src/place.mjs), and on foldrun's until npm puts a
// newer foldrun over the one that had it: whatever is in doubt is left as it is. Changed are only entries exactly as our setup and
// our docs made them: Claude Code's status line and hooks (settings.json), and the tool servers of Claude Code
// (.claude.json) and Claude Desktop (claude_desktop_config.json, configLibrary). One a person changed (another word
// in the command, a variable, a name of their own), a file that is not JSON or cannot be read or written, and one
// that something else is writing now, all stay. The file as it was is kept beside it.
//
// Not reached: what only an administrator may write (Windows' policy, macOS' profile, /etc). There the forwarder, or
// the path of the old package, goes on (src/move.mjs), and the site's setup writes the new name when it is run again.
// A server's own name in the list stays too: a person's permissions name it (mcp__koder__…).

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { claudeSettingsFile, realFile, refreshSoon, takeLock, STATUS_LINE_COMMAND } from "./claude-route.mjs";
import { credentialsDir } from "./credentials.mjs";
import { foldrunDirs } from "./dirs.mjs";
import { foldrunRuns, koderOnPath } from "./koder-path.mjs";
import { IS_CLOUDAGENT, PACKAGE, commandPackage, packageAt } from "./package.mjs";

const NAMES = new Set(["koder", PACKAGE, "koder-browser", `${PACKAGE}-browser`, "cloud-browser", "web"]);
const HOOK = /^koder( gateway [a-z-]+ --hook)$/;
const DAY_MS = 24 * 60 * 60_000;
const MAX_BYTES = 64 * 1024 * 1024;
const plain = (/** @type {any} */ v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);

/** Whether `args` are what our setup gives a tool server: `mcp [--web|--cloud-browser] [--url u]`, `browser mcp [--url u]`. */
function ourArgs(/** @type {string[]} */ args) {
  const a = [...args];
  if (a.at(-2) === "--url" && !String(a.at(-1)).startsWith("-")) a.splice(-2);
  return ["mcp", "mcp --web", "mcp --cloud-browser", "browser mcp"].includes(a.join(" "));
}

/**
 * The program an entry starts under its new name, or null where that is not to be had from here. `bare`: the new
 * command alone starts this package on this computer.
 */
function newProgram(/** @type {string} */ word, /** @type {boolean} */ bare) {
  if (/^koder(?:\.cmd|\.exe)?$/i.test(word)) return bare ? word.replace(/^koder/i, PACKAGE) : null;
  const m = /^(.*[\\/])koder(\.cmd|\.ps1)?$/i.exec(word);
  if (!m) return null;
  const to = `${m[1]}${PACKAGE}${m[2] ?? ""}`;
  return path.isAbsolute(word) && commandPackage(word) !== "" && commandPackage(to) === PACKAGE ? to : null;
}

/** …and for the program's file, which Claude Desktop starts with node. */
function newFile(/** @type {string} */ word) {
  const m = /^(.*[\\/]node_modules[\\/])(?:foldrun|cloudagent)([\\/]bin[\\/])koder\.mjs$/.exec(word);
  if (!m || !path.isAbsolute(word)) return null;
  const to = `${m[1]}${PACKAGE}${m[2]}${PACKAGE}.mjs`;
  return fs.existsSync(to) && packageAt(path.dirname(path.dirname(to))) === PACKAGE ? to : null;
}

/** One tool server of ours under the new name; null: not ours as we wrote it, or nothing to change. */
export function renamedServer(/** @type {string} */ name, /** @type {any} */ s, /** @type {boolean} */ bare) {
  if (!NAMES.has(name) || !plain(s) || typeof s.command !== "string" || !Array.isArray(s.args) || !s.args.every((/** @type {any} */ a) => typeof a === "string")) return null;
  if (!Object.keys(s).every((k) => ["type", "transport", "name", "command", "args", "env", "toolPolicy"].includes(k)) || (s.env !== undefined && !(plain(s.env) && !Object.keys(s.env).length))) return null;
  const words = [s.command, ...s.args];
  const base = String(words[0]).split(/[\\/]/).pop()?.toLowerCase() ?? "";
  const at = /^cmd(?:\.exe)?$/.test(base) && /^\/c$/i.test(words[1] ?? "") ? 2 : /^node(?:\.exe)?$/.test(base) ? 1 : 0;
  if (words.length <= at || !ourArgs(words.slice(at + 1))) return null;
  const to = at === 1 ? newFile(words[1]) : newProgram(words[at], bare);
  if (!to) return null;
  words[at] = to;
  return { ...s, command: words[0], args: words.slice(1) };
}

/** Every server of ours in a `mcpServers` map. */
function renamedMap(/** @type {any} */ map, /** @type {boolean} */ bare) {
  if (!plain(map)) return null;
  let did = false;
  const next = Object.fromEntries(Object.entries(map).map(([n, s]) => {
    const to = renamedServer(n, s, bare);
    did ||= to !== null;
    return [n, to ?? s];
  }));
  return did ? next : null;
}

/** Claude Code's settings.json: the status line and the hooks of our commands. */
export function renamedSettings(/** @type {any} */ j, /** @type {boolean} */ bare) {
  if (!bare || !plain(j)) return null;
  let next = j;
  if (plain(j.statusLine) && j.statusLine.command === STATUS_LINE_COMMAND) next = { ...next, statusLine: { ...j.statusLine, command: STATUS_LINE_COMMAND.replace("koder", PACKAGE) } };
  if (plain(j.hooks)) {
    let did = false;
    const hooks = Object.fromEntries(Object.entries(j.hooks).map(([event, groups]) => [event, !Array.isArray(groups) ? groups : groups.map((g) => !Array.isArray(g?.hooks) ? g : { ...g, hooks: g.hooks.map((/** @type {any} */ h) => {
      if (typeof h?.command !== "string" || !HOOK.test(h.command)) return h;
      did = true;
      return { ...h, command: h.command.replace(HOOK, `${PACKAGE}$1`) };
    }) })]));
    if (did) next = { ...next, hooks };
  }
  return next === j ? null : next;
}

/** Claude Code's .claude.json: the servers of every folder, and each folder's own. */
export function renamedClaudeJson(/** @type {any} */ j, /** @type {boolean} */ bare) {
  if (!plain(j)) return null;
  let next = j;
  const top = renamedMap(j.mcpServers, bare);
  if (top) next = { ...next, mcpServers: top };
  if (plain(j.projects)) {
    let did = false;
    const projects = Object.fromEntries(Object.entries(j.projects).map(([dir, p]) => {
      const own = plain(p) ? renamedMap(/** @type {any} */ (p).mcpServers, bare) : null;
      did ||= own !== null;
      return [dir, own ? { .../** @type {any} */ (p), mcpServers: own } : p];
    }));
    if (did) next = { ...next, projects };
  }
  return next === j ? null : next;
}

/** Claude Desktop's: the servers a person added (a map), and the ones of an imported configuration (a list, or that
 *  list as text). */
export function renamedDesktop(/** @type {any} */ j, /** @type {boolean} */ bare) {
  if (!plain(j)) return null;
  let next = j;
  const map = renamedMap(j.mcpServers, bare);
  if (map) next = { ...next, mcpServers: map };
  const text = typeof j.managedMcpServers === "string";
  let list = j.managedMcpServers;
  try {
    if (text) list = JSON.parse(list);
  } catch {
    list = null;
  }
  if (Array.isArray(list)) {
    let did = false;
    const to = list.map((s) => {
      const r = renamedServer(String(s?.name ?? ""), s, bare);
      did ||= r !== null;
      return r ?? s;
    });
    if (did) next = { ...next, managedMcpServers: text ? JSON.stringify(to) : to };
  }
  return next === j ? null : next;
}

/** Claude Code's own lock on .claude.json (a folder beside it), so neither write is lost; null: it has it now. */
function claudesLock(/** @type {string} */ file) {
  const lock = `${file}.lock`;
  try {
    fs.mkdirSync(lock);
  } catch {
    return null;
  }
  return () => {
    try {
      fs.rmdirSync(lock);
    } catch {
      /* gone already */
    }
  };
}

/**
 * One JSON file changed by `edit` (null: nothing to change): as it was kept beside it, the new one written whole and
 * put in its place in one step, and only if nobody changed it meanwhile. True when it was written.
 */
export function editJson(/** @type {string} */ file, /** @type {(j: any) => any} */ edit, /** @type {(file: string) => (() => void) | null} */ lock = takeLock) {
  /** @type {(() => void) | null} */
  let release = null;
  let tmp = "";
  try {
    const real = realFile(file);
    const look = () => {
      const st = fs.statSync(real);
      return st.isFile() && st.size <= MAX_BYTES ? { st, text: fs.readFileSync(real, "utf8") } : null;
    };
    // First without a lock: nearly always there is nothing to do.
    if (!look()?.text.includes("koder")) return false;
    release = lock(real);
    if (!release) return false;
    const got = look();
    if (!got) return false;
    const next = edit(JSON.parse(got.text));
    if (!next) return false;
    const mode = got.st.mode & 0o777;
    const indent = /^[{[]\r?\n([ \t]+)/.exec(got.text)?.[1] ?? (got.text.includes("\n") ? 2 : 0);
    tmp = `${real}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, indent) + (got.text.endsWith("\n") ? "\n" : ""), { mode, flag: "wx" });
    for (let n = 1; ; n++) {
      try {
        fs.writeFileSync(`${real}.before-${PACKAGE}${n > 1 ? `-${n}` : ""}`, got.text, { mode: mode & 0o600, flag: "wx" });
        break;
      } catch (e) {
        if (/** @type {any} */ (e)?.code !== "EEXIST" || n > 50) throw e;
      }
    }
    if (fs.readFileSync(real, "utf8") !== got.text) return false;
    fs.renameSync(tmp, real);
    tmp = "";
    return true;
  } catch {
    return false; // not JSON, not readable, not writable, open on Windows
  } finally {
    if (tmp) fs.rmSync(tmp, { force: true });
    release?.();
  }
}

/** Claude Desktop's own files in the person's folders, with and without the third-party setting. */
export function desktopFiles(env = process.env, home = os.homedir(), platform = process.platform) {
  /** @type {string[]} */
  let bases = [];
  if (platform === "darwin") bases = [path.join(home, "Library", "Application Support")];
  else if (platform === "win32") {
    const local = env.LOCALAPPDATA || path.join(home, "AppData", "Local");
    bases = [env.APPDATA || path.join(home, "AppData", "Roaming"), local];
    // Installed as an app package, Windows keeps what it writes there in the package's own folder.
    for (const p of listed(path.join(local, "Packages"))) if (/^Claude_/i.test(p)) bases.push(path.join(local, "Packages", p, "LocalCache", "Roaming"), path.join(local, "Packages", p, "LocalCache", "Local"));
  } else bases = [env.XDG_CONFIG_HOME || path.join(home, ".config")];
  return bases.flatMap((b) => ["Claude", "Claude-3p"].flatMap((d) => {
    const dir = path.join(b, d);
    return [path.join(dir, "claude_desktop_config.json"), ...listed(path.join(dir, "configLibrary")).filter((f) => f.endsWith(".json")).map((f) => path.join(dir, "configLibrary", f))];
  }));
}
const listed = (/** @type {string} */ dir) => {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
};

/** Claude Code's file of servers: beside its folder, or in the one CLAUDE_CONFIG_DIR names. */
const claudeJson = (env = process.env, home = os.homedir()) => path.join(env.CLAUDE_CONFIG_DIR || home, ".claude.json");

/**
 * Every entry of ours under the new name. Returns the files written. Never throws.
 * @param {{ root: string, env?: NodeJS.ProcessEnv, home?: string, platform?: NodeJS.Platform }} o `root`: this package
 */
export function renameOldEntries({ root, env = process.env, home = os.homedir(), platform = process.platform }) {
  /** @type {string[]} */
  const wrote = [];
  try {
    if (env.FOLDRUN_NO_AGENT_FILES) return wrote;
    const found = IS_CLOUDAGENT ? koderOnPath(env, platform, path.join(root, "bin", "cloudagent.mjs")) : null;
    const bare = found ? Boolean(found.found && found.ours) : foldrunRuns();
    const settings = claudeSettingsFile(env);
    if (editJson(settings, (j) => renamedSettings(j, bare))) {
      wrote.push(settings);
      // The commands' own text (skills, Desktop's plugin) names the command too: the next status line writes them.
      refreshSoon(credentialsDir(), settings);
    }
    const servers = claudeJson(env, home);
    if (editJson(servers, (j) => renamedClaudeJson(j, bare), claudesLock)) wrote.push(servers);
    for (const f of desktopFiles(env, home, platform)) if (editJson(f, (j) => renamedDesktop(j, bare))) wrote.push(f);
  } catch {
    /* tried again tomorrow */
  }
  return wrote;
}

/** At a start of the package installed at `root`: once a day, and at the first start of each version. */
export function renameAtStart(/** @type {string} */ root, env = process.env, now = Date.now()) {
  if (env.CI) return [];
  const file = path.join(path.resolve(foldrunDirs(env).state), IS_CLOUDAGENT ? "old-name.cloudagent.json" : "old-name.json");
  let version = "";
  try {
    version = String(JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version);
    const was = JSON.parse(fs.readFileSync(file, "utf8"));
    if (was?.version === version && now >= was.at && now - was.at < DAY_MS) return [];
  } catch {
    /* the first time */
  }
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, JSON.stringify({ version, at: now }) + "\n", { mode: 0o600 });
  } catch {
    return []; // it would look at every start
  }
  return renameOldEntries({ root, env });
}
