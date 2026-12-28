// Hooks in a koder session on this computer: your own commands at fixed
// points of a turn, in the format Claude Code reads, from the files it reads.
//
// Where they are named (Claude Code's own files, read in place):
//   - `$CLAUDE_CONFIG_DIR/settings.json`, else `~/.claude/settings.json` (yours, every folder);
//   - `<folder>/.claude/settings.json` (the project's, usually in git);
//   - `<folder>/.claude/settings.local.json` (yours, for this folder).
// The shape: `"hooks": { "<Event>": [{ "matcher": "Bash", "hooks": [{ "type": "command", "command": "…", "timeout": 60 }] }] }`.
//
// Events run: PreToolUse, PostToolUse (before and after each tool call, the
// main agent's and its sub-agents'), UserPromptSubmit (a message you typed,
// before it is sent), Stop (the agent's reply is finished). Others are
// listed by /setup hooks as not run. Only `type: "command"` hooks run.
//
// The rules (argued from code-mcp.mjs's, which have the same problem: a
// file in a folder naming a program that runs as you):
//   - nothing runs without your yes to that hook as it is now: its file, its
//     event and matcher, its command, its timeout and the bytes of any file
//     of the folder (or of your Claude settings folder) its command names.
//     Any of those changing asks again. A yes holds in the folder it was
//     given in, for your own settings' hooks too (`npm test` runs what each
//     folder's package.json says); a file a hook runs that cannot be
//     fingerprinted (over 5 MB, not a plain file) cannot be said yes to;
//   - a hook runs as you, outside the sandbox (as in Claude Code), in the
//     folder, with your environment minus the session's own keys, and
//     CLAUDE_PROJECT_DIR / FOLDRUN_PROJECT_DIR set to the folder;
//   - a hook can refuse (exit 2, or JSON `permissionDecision: "deny"` /
//     `decision: "block"`), rewrite a call's input (`updatedInput`) and add
//     what the agent reads (`additionalContext`, or a prompt hook's plain
//     output). Its `allow` never skips koder's own question or walls: a
//     rewritten call is checked again as if the agent had sent it;
//   - a hook that fails, times out or prints what cannot be read never
//     refuses: it is said to you and the turn goes on (Claude Code's rule);
//   - what a hook prints is text from a program: cut to a bound and shown
//     through plainText, never as terminal codes;
//   - a turn started by a script (-p) runs the hooks you said yes to; one
//     still waiting is not run, and the script is told on stderr.

import { agentName } from "./package.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { credentialsDir } from "./credentials.mjs";
import { writePrivate } from "./code-session.mjs";

/** The events koder runs. */
export const HOOK_EVENTS = /** @type {const} */ (["PreToolUse", "PostToolUse", "UserPromptSubmit", "Stop"]);
/** Claude Code's other events: listed, not run (yet). */
const KNOWN_NOT_RUN = new Set(["Notification", "SubagentStop", "SubagentStart", "SessionStart", "SessionEnd", "PreCompact", "PostCompact", "PostToolUseFailure", "PermissionRequest"]);
/** A hook's default and longest time (seconds), as Claude Code's. */
export const HOOK_TIMEOUT_S = 60;
const HOOK_TIMEOUT_MAX_S = 600;
/** The most read of what a hook prints, per stream; the most of it the agent or the person is handed. */
const OUT_MAX = 1024 * 1024;
const TEXT_MAX = 10_000;
const SCRIPT_MAX = 5 * 1024 * 1024;
const SETTINGS_MAX = 1024 * 1024;
/** How many times in a row a Stop hook may send the agent on before the reply stands. */
export const STOP_ROUNDS = 3;
/** The session's own keys: never handed to a hook (the same names code-mcp.mjs keeps back). */
const OWN_KEYS = /^(ANTHROPIC_|CLAUDE_CODE_)|^(FOLDRUN|KODER|CLOUDAGENT)_.*(KEY|TOKEN|SECRET)/;

const sha = (/** @type {string | Buffer} */ x) => crypto.createHash("sha256").update(x).digest("hex");

/** Claude Code's settings folder: $CLAUDE_CONFIG_DIR, else ~/.claude. */
export const claudeHome = (/** @type {NodeJS.ProcessEnv} */ env = process.env) => env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");

/** The files hooks are read from, yours first. commands.mjs keeps a copy of this list for its cheap look (a test holds them equal). */
export function hookFiles(/** @type {string} */ dir, /** @type {NodeJS.ProcessEnv} */ env = process.env) {
  return [
    { source: /** @type {const} */ ("user"), file: path.join(claudeHome(env), "settings.json") },
    { source: /** @type {const} */ ("project"), file: path.join(dir, ".claude", "settings.json") },
    { source: /** @type {const} */ ("local"), file: path.join(dir, ".claude", "settings.local.json") },
  ];
}

/**
 * @typedef {{ source: "user" | "project" | "local", file: string, event: string, matcher: string, command: string, timeout: number, n: number,
 *   problem?: string, hash?: string, place?: string, dir?: string, scripts?: string[] }} Hook
 */

/** A file's bytes, read only if it is a plain file and not too large; null when it cannot be. */
function readBounded(/** @type {string} */ file, /** @type {number} */ max) {
  let fd;
  try {
    // O_NONBLOCK: a named pipe put where a settings file or script should be never holds koder up before its type is seen (Codex).
    fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.size > max) return null;
    return fs.readFileSync(fd);
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

/**
 * The files of the folder (or of your Claude settings folder) a command
 * runs, by their bytes: a script that changes is another hook to say yes
 * to. Only what is run counts — the program of each part of the command
 * (split at ; | & new lines, $( and backticks), and the script an interpreter is given —
 * never a file the hook merely reads or writes (a log, a counter), which
 * would take the yes away on its first run. $CLAUDE_PROJECT_DIR and ~ are
 * read as the hook will see them. A file a script itself loads is not
 * followed (the same limit as code-mcp.mjs's).
 */
const INTERPRETERS = /^(?:sh|bash|zsh|dash|fish|node|nodejs|deno|bun|tsx|ts-node|python|python3|ruby|perl|php|pwsh|npx)$/;
/** A command's parts as the shell splits plain ones: words with quotes and backslashes read, a new part at ; | & new lines, $( ( and backticks. */
export function commandParts(/** @type {string} */ command) {
  /** @type {string[][]} */
  const parts = [[]];
  let word = "";
  let has = false;
  /** The word after a redirection (`> out.txt`, `>&2`, `2>&1`) is where output goes, never a program or its words. */
  let target = false;
  const end = () => {
    if (has && !target) parts[parts.length - 1].push(word);
    if (has) target = false;
    word = "";
    has = false;
  };
  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    if (ch === "#" && !has && (i === 0 || /[\s;|&()]/.test(command[i - 1]))) {
      // A comment runs to the end of the line; the next line is a part of its own (Codex r9).
      const nl = command.indexOf("\n", i);
      i = (nl < 0 ? command.length : nl) - 1;
    } else if (ch === "'") {
      const close = command.indexOf("'", i + 1);
      const to = close < 0 ? command.length : close;
      word += command.slice(i + 1, to);
      has = true;
      i = to;
    } else if (ch === '"') {
      let j = i + 1;
      for (; j < command.length && command[j] !== '"'; j++) {
        if (command[j] === "\\" && j + 1 < command.length) j++;
        word += command[j];
      }
      has = true;
      i = j;
    } else if (ch === "\\" && i + 1 < command.length) {
      word += command[++i];
      has = true;
    } else if (ch === "$" && command.startsWith("((", i + 1)) {
      // Arithmetic, `$((n+1))`: a value, no program.
      const close = command.indexOf("))", i + 3);
      const to = close < 0 ? command.length : close + 2;
      word += command.slice(i, to);
      has = true;
      i = to - 1;
    } else if (ch === ">" || ch === "<" || (ch === "&" && command[i + 1] === ">")) {
      // A redirection: a file descriptor written just before it (`2>`) goes with it; `&` inside it is no new part (Codex).
      if (has && /^\d+$/.test(word)) {
        word = "";
        has = false;
      } else end();
      while (i + 1 < command.length && /[<>&|]/.test(command[i + 1])) i++;
      target = true;
    } else if (/[;|&\n`()]/.test(ch) || (ch === "$" && command[i + 1] === "(")) {
      end();
      if (ch === "$") i++;
      parts.push([]);
    } else if (/\s/.test(ch)) end();
    else {
      word += ch;
      has = true;
    }
  }
  end();
  return parts.filter((p) => p.length);
}

/**
 * A command run inside double quotes (`"$(./helper)"`, a backtick): the shell runs it, but commandParts reads
 * double-quoted text as one word, so its program would be missing from the fingerprint (Codex r8). Reading where
 * the quotes, comments and words really are took round after round (r9, r10, r11), so the rule is blunt and cannot
 * be misread: a command holding a double quote AND a `$(` (not `$((`) or a backtick anywhere is refused. A hook
 * that needs both runs its helper as a part of its own, or from a script.
 */
export function runsInsideQuotes(/** @type {string} */ command) {
  return command.includes('"') && (/\$\((?!\()/.test(command) || command.includes("`"));
}

/**
 * The wrappers that hand the rest of the line on, and their options: which take a word after them (`env -u NAME`,
 * `timeout -s KILL`), which take none, and whether a duration follows (timeout). Guessing at an option once let
 * `timeout -s KILL 5 ./x.sh` pass with KILL read as the program (/bin/kill on a case-blind disk) and ./x.sh unread
 * (Codex r11), so an option not listed here is refused.
 */
const WRAPPERS = /** @type {Record<string, {arg: string[], flag: string[], duration?: boolean, assigns?: boolean}>} */ ({
  // -C/--chdir is left out on purpose: the program would be looked up in a folder this lookup does not follow (Codex r12).
  env: { arg: ["-u", "--unset"], flag: ["-i", "-0", "-v", "-", "--ignore-environment", "--null", "--debug"], assigns: true },
  exec: { arg: ["-a"], flag: ["-c", "-l", "-cl", "-lc"] },
  command: { arg: [], flag: ["-p"] },
  builtin: { arg: [], flag: [] },
  nohup: { arg: [], flag: [] },
  time: { arg: [], flag: ["-p"] },
  nice: { arg: ["-n", "--adjustment"], flag: [] },
  timeout: { arg: ["-s", "-k", "--signal", "--kill-after"], flag: ["-v", "-f", "-p", "--foreground", "--preserve-status", "--verbose"], duration: true },
  stdbuf: { arg: ["-i", "-o", "-e", "--input", "--output", "--error"], flag: [] },
});

/** Take one wrapper and its options off the front of `w` (in place); a string says why it cannot be read. */
function unwrap(/** @type {string[]} */ w) {
  const name = path.basename(/** @type {string} */ (w.shift()));
  const spec = WRAPPERS[name];
  // env -i / env - / env -u PATH: the program is looked up on a PATH other than the one read here (Codex r12).
  let clears = false;
  while (w.length > 1) {
    const x = w[0];
    if (name === "env" && (/^(?:-i|-|--ignore-environment)$/.test(x) || x === "--unset=PATH" || ((x === "-u" || x === "--unset") && w[1] === "PATH") || x === "-uPATH")) clears = true;
    if (x === "--") {
      w.shift();
      break;
    }
    if (spec.assigns && /^[A-Za-z_][A-Za-z0-9_]*=/.test(x)) {
      w.shift();
      continue;
    }
    if (!x.startsWith("-")) break;
    if (name === "nice" && /^-\d+$/.test(x)) {
      w.shift(); // nice -5
      continue;
    }
    const long = x.startsWith("--") && x.includes("=") ? x.slice(0, x.indexOf("=")) : null;
    if (long && spec.arg.includes(long)) w.shift();
    else if (spec.arg.includes(x)) w.splice(0, 2);
    else if (spec.flag.includes(x)) w.shift();
    else if (!x.startsWith("--") && spec.arg.some((a) => a.length === 2 && x.startsWith(a))) w.shift(); // -oL, -n5, -sKILL
    else return `it runs ${name} ${x}, an option ${agentName()} cannot read, so it cannot tell which file runs`;
  }
  if (spec.duration) {
    if (!/^\d+(?:\.\d+)?[smhd]?$/.test(w[0] ?? "")) return `it runs ${name} without a time ${agentName()} can read, so it cannot tell which file runs`;
    w.shift();
  }
  if (!w.length) return `it runs ${name} with nothing after it`;
  // Refused whatever follows: a nested shell or a second wrapper would look its own programs up on that PATH (Codex r13).
  if (clears) return `it clears PATH with env (-i, -u PATH), so ${agentName()} cannot tell which file runs; drop that option`;
  return null;
}

/** Does this part set PATH? Past the shell's keywords, a part whose program only prints (`echo`, `printf`) sets nothing;
 *  in any other, a word `PATH=…` anywhere counts — after `env -u NAME`, `command env`, an `if` (Codex r9–r11) — so no
 *  reading of a wrapper's options can miss one. */
export function setsPath(/** @type {string[]} */ raw) {
  let i = 0;
  while (i < raw.length && /^(?:if|then|else|elif|while|until|do|!|\{|\(|time)$/.test(raw[i])) i++;
  if (/^(?:echo|printf|:)$/.test(raw[i] ?? "")) return false;
  return raw.slice(i).some((x) => /^PATH\+?=/.test(x));
}

/** Where the shell finds a bare program name: the first executable of that name on PATH (relative entries from `dir`). */
function onPath(/** @type {string} */ name, /** @type {string} */ pathVar, /** @type {string} */ dir) {
  for (const entry of pathVar.split(path.delimiter)) {
    const file = path.resolve(dir, entry || ".", name);
    try {
      const st = fs.statSync(file);
      if (st.isFile() && (process.platform === "win32" || st.mode & 0o111)) return file;
    } catch {
      // not here
    }
  }
  return null;
}

/** @returns {{ rel: string, hash: string }[] | { problem: string }} */
function scriptsOf(/** @type {string} */ command, /** @type {string} */ dir, /** @type {NodeJS.ProcessEnv} */ env, /** @type {boolean} */ movedBefore = false) {
  const tops = [fs.realpathSync.native(dir)];
  try {
    tops.push(fs.realpathSync.native(claudeHome(env)));
  } catch {
    // no settings folder: nothing of it to fingerprint
  }
  /** @type {{ rel: string, hash: string }[]} */
  const out = [];
  /** What each part runs: its program, and the script an interpreter is given (`bash check` runs ./check too). */
  /** @type {{ w: string, script: boolean, moved: boolean }[]} */
  const words = [];
  /** A part before changed folder (cd, pushd): a relative path after it is read from where no one can tell here. */
  // A nested shell after a cd starts where that cd left it, which no one can tell here (Codex r9).
  let moved = movedBefore;
  if (runsInsideQuotes(command)) return { problem: `it runs a command inside double quotes ($( … ) or a backtick), so ${agentName()} cannot tell which file runs; call the helper as a part of its own` };
  for (const raw of commandParts(command.replace(/\$\{?CLAUDE_PROJECT_DIR\}?|\$\{?FOLDRUN_PROJECT_DIR\}?/g, dir))) {
    // A PATH set in the command changes which file a bare name runs, which the lookup here cannot follow (Codex r8).
    if (setsPath(raw)) return { problem: `it sets PATH, which changes which program runs, so ${agentName()} cannot tell which file runs; name the program by its full path` };
    const w = raw.filter((x) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(x));
    if (!w.length) continue;
    // A shell keyword is not a program: the word after it is (`if ./check.sh; then …`); a loop's or case's own line runs nothing.
    while (w.length && /^(?:if|then|else|elif|while|until|do|!|\{|\(|time)$/.test(w[0])) w.shift();
    if (!w.length || /^(?:fi|done|esac|\}|\)|for|case|select|function)$/.test(w[0])) continue;
    if (/^(?:cd|pushd|popd)$/.test(w[0])) {
      moved = true;
      continue;
    }
    // What the shell runs when the first word hands it on: `env x`, `exec x`, `nohup x`, `command x` run x; `. x` and
    // `source x` read x; `eval` and the like build the command at run time, so no file can be named ahead (Codex).
    if (/^(?:eval|xargs|sudo|doas|su|watch|parallel)$/.test(path.basename(w[0]))) return { problem: `it runs its command through ${w[0]}, so ${agentName()} cannot tell which file runs` };
    while (w.length > 1 && Object.hasOwn(WRAPPERS, path.basename(w[0]))) {
      const left = unwrap(w);
      if (typeof left === "string") return { problem: left };
    }
    if ((w[0] === "." || w[0] === "source") && w[1]) {
      words.push({ w: w[1], script: true, moved });
      continue;
    }
    words.push({ w: w[0], script: false, moved });
    if (INTERPRETERS.test(path.basename(w[0]))) {
      const at = w.findIndex((x, k) => k > 0 && /^-[a-z]*c$/.test(x));
      // `sh -c "…"`: the text is a command of its own, read the same way (Codex).
      if (at > 0 && w[at + 1] !== undefined && /^(?:sh|bash|zsh|dash|fish)$/.test(path.basename(w[0]))) {
        const inner = scriptsOf(w[at + 1], dir, env, moved);
        if ("problem" in inner) return inner;
        out.push(...inner);
        continue;
      }
      // Inline code (`node -e`, `python -c`) is in the command itself, which the yes already names.
      if (w.some((x, k) => k > 0 && /^(?:-e|-c|-p|--eval|--print|-m)$/.test(x))) continue;
      const script = w.slice(1).find((x) => !x.startsWith("-"));
      if (script) words.push({ w: script, script: true, moved });
    }
  }
  for (const { w: w00, script, moved: after } of words) {
    // $HOME is known here; any other variable or a command's output in what runs is the shell's to fill in at run time,
    // so no file can be fingerprinted for it (Codex).
    const home = String(env.HOME ?? os.homedir());
    const w0 = w00.replace(/\$\{HOME\}|\$HOME(?![A-Za-z0-9_])/g, home);
    if (/[$`]/.test(w0)) return { problem: `it names what runs with ${w0.match(/\$\{?[A-Za-z_][A-Za-z0-9_]*\}?|\$\(|`/)?.[0] ?? "$"}, which the shell fills in when it runs, so ${agentName()} cannot tell which file runs` };
    const w = w0.startsWith("~/") ? path.join(os.homedir(), w0.slice(2)) : w0;
    // Which file a relative path names after a cd is the shell's to know: such a hook cannot be said yes to (Codex).
    if (after && !path.isAbsolute(w) && (script || w.includes("/"))) {
      return { problem: `it changes folder (cd) before running ${w0}, so ${agentName()} cannot tell which file runs; name it by its full path ("$CLAUDE_PROJECT_DIR/…")` };
    }
    // A bare program name is looked up on PATH as the hook's shell would: one found in the folder or the Claude settings
    // folder (a PATH entry like ./node_modules/.bin) is fingerprinted, one found elsewhere is the system's (Codex). A
    // bare name given to an interpreter is a file in the folder the hook runs in.
    if (!script && !w.includes("/")) {
      // The shell's own words run no file.
      if (/^(?::|true|false|exit|return|echo|printf|test|\[|\[\[|read|set|unset|export|shift|trap|wait|kill|type|hash|ulimit|umask|let|local|declare|typeset|readonly|getopts|break|continue|alias|unalias|jobs|fg|bg|disown|shopt|cd|pwd)$/.test(w)) continue;
      const pathVar = String(env.PATH ?? process.env.PATH ?? "");
      // After a cd, a relative PATH entry (`./node_modules/.bin`, an empty one) is read from a folder no one can tell here (Codex r8).
      if (after && pathVar.split(path.delimiter).some((e) => !path.isAbsolute(e))) {
        return { problem: `it changes folder (cd) before running ${w0}, and the PATH has a relative entry, so ${agentName()} cannot tell which file runs; name it by its full path` };
      }
      const found = onPath(w, pathVar, dir);
      // Not there now: a file put on the PATH later (./node_modules/.bin) would run under this yes (Codex).
      if (!found) return { problem: `it runs ${w0}, which is not on the PATH, so ${agentName()} cannot tell which file runs` };
      let realFound;
      try {
        realFound = fs.realpathSync.native(found);
      } catch {
        continue;
      }
      if (!tops.some((t) => realFound.startsWith(t + path.sep))) continue;
      const bytes = readBounded(realFound, SCRIPT_MAX);
      if (bytes === null) return { problem: `${realFound} cannot be fingerprinted (a plain file of at most 5 MB), so it cannot be said yes to` };
      out.push({ rel: realFound, hash: sha(bytes) });
      continue;
    }
    const abs = path.resolve(dir, w);
    let real;
    try {
      real = fs.realpathSync.native(abs);
    } catch {
      // A script given to an interpreter that is not there cannot be said yes to: what would run is unknown (Codex).
      // Nor one named by a path: a file made there later would run under this yes (Codex).
      return { problem: `it runs ${w0}, which is not there, so ${agentName()} cannot fingerprint it` };
    }
    const top = tops.find((t) => real === t || real.startsWith(t + path.sep));
    if (!top) continue;
    const bytes = readBounded(real, SCRIPT_MAX);
    if (bytes === null) {
      // A file it runs that cannot be fingerprinted (too large, not a plain file) cannot be said yes to (Codex).
      return { problem: `${real} cannot be fingerprinted (a plain file of at most 5 MB), so it cannot be said yes to` };
    }
    out.push({ rel: real, hash: sha(bytes) });
  }
  return out;
}

/**
 * Every hook named in the three files, as it would run now, with the
 * fingerprint its yes is kept under. A file that cannot be read is a
 * problem said back, never a reason to run nothing else.
 */
export function readHooks(/** @type {string} */ dir, /** @type {NodeJS.ProcessEnv} */ env = process.env) {
  /** @type {Hook[]} */
  const hooks = [];
  /** @type {string[]} */
  const problems = [];
  let n = 0;
  /** @type {string | null} */
  let disabledBy = null;
  for (const { source, file } of hookFiles(dir, env)) {
    if (!fs.existsSync(file)) continue;
    const bytes = readBounded(file, SETTINGS_MAX);
    if (bytes === null) {
      problems.push(`${file} could not be read (a plain file of at most 1 MB)`);
      continue;
    }
    /** @type {any} */
    let doc;
    try {
      doc = JSON.parse(bytes.toString("utf8"));
    } catch (err) {
      problems.push(`${file} is not JSON: ${err instanceof Error ? err.message : String(err)}`);
      continue;
    }
    // Claude Code's switch: hooks off, whichever file says it, for every file (Codex).
    if (doc && typeof doc === "object" && doc.disableAllHooks === true) disabledBy = file;
    const all = doc && typeof doc === "object" ? doc.hooks : undefined;
    if (all === undefined) continue;
    if (!all || typeof all !== "object" || Array.isArray(all)) {
      problems.push(`${file}: "hooks" must be an object of events`);
      continue;
    }
    let realFile = file;
    try {
      realFile = fs.realpathSync.native(file);
    } catch {
      // read a moment ago: keep the name
    }
    for (const [event, groups] of Object.entries(all)) {
      if (!Array.isArray(groups)) {
        problems.push(`${file}: hooks.${event} must be a list`);
        continue;
      }
      for (const g of groups) {
        const matcher = typeof g?.matcher === "string" ? g.matcher : "";
        const list = Array.isArray(g?.hooks) ? g.hooks : [];
        for (const h of list) {
          n += 1;
          const command = typeof h?.command === "string" ? h.command : "";
          const timeout = Number.isFinite(h?.timeout) && h.timeout > 0 ? Math.min(Math.floor(h.timeout), HOOK_TIMEOUT_MAX_S) : HOOK_TIMEOUT_S;
          /** @type {Hook} */
          const hook = { source, file, event, matcher, command, timeout, n, dir: fs.realpathSync.native(dir) };
          // Where it is, so `off` takes back every yes given to it, older revisions included (Codex).
          hook.place = sha(JSON.stringify([source, fs.realpathSync.native(dir), realFile, event]));
          if (!HOOK_EVENTS.includes(/** @type {any} */ (event))) hook.problem = KNOWN_NOT_RUN.has(event) ? `${agentName()} does not run ${event} hooks yet` : `${event} is not an event ${agentName()} knows`;
          else if (h?.type !== "command") hook.problem = `only "command" hooks run in ${agentName()} (this one is ${JSON.stringify(h?.type ?? null)})`;
          else if (!command.trim()) hook.problem = "it names no command";
          // A hook limited by Claude Code's `if` or `once` would run on every call here: not run until koder reads them (Codex).
          else if (h?.if !== undefined || h?.once !== undefined || h?.async === true) hook.problem = `${agentName()} does not run hooks with ${h?.if !== undefined ? "`if`" : h?.once !== undefined ? "`once`" : "`async`"} yet`;
          else if (matcher && matcher !== "*" && !matcherOf(matcher)) hook.problem = `its matcher ${JSON.stringify(matcher)} is not a pattern ${agentName()} can read`;
          if (!hook.problem) {
            const scripts = scriptsOf(command, dir, env);
            if ("problem" in scripts) hook.problem = scripts.problem;
            else {
              hook.scripts = scripts.map((x) => x.rel);
              // A yes holds in the folder it was given in, yours too: a command like `npm test` runs what each
              // folder's own files say, so a yes in one folder is never a yes to another's (Codex).
              hook.hash = sha(JSON.stringify([source, fs.realpathSync.native(dir), realFile, event, matcher, command, timeout, scripts]));
            }
          }
          hooks.push(hook);
        }
      }
    }
  }
  if (disabledBy) {
    for (const h of hooks) {
      h.problem = `"disableAllHooks": true in ${disabledBy}`;
      delete h.hash;
    }
  }
  return { hooks, problems };
}

/** A matcher as Claude Code reads it: empty or `*` is every tool; else the whole name against the pattern. Null when it is not one. */
function matcherOf(/** @type {string} */ m) {
  try {
    return new RegExp(`^(?:${m})$`);
  } catch {
    return null;
  }
}

/** Does this hook's matcher take this tool? A command run outside the walls (bash_outside) is a Bash call to a hook. */
export function hookMatches(/** @type {Hook} */ h, /** @type {string} */ tool, /** @type {string} */ outsideTool = "bash_outside") {
  if (!h.matcher || h.matcher === "*") return true;
  const re = matcherOf(h.matcher);
  if (!re) return false;
  return re.test(tool) || (tool === outsideTool && re.test("Bash"));
}

const approvalsFile = () => path.join(credentialsDir(), "code-hooks-approved.json");

/** @returns {Record<string, { event: string, command: string, file: string, n?: number, place?: string, at: string }>} */
export function readHookApprovals() {
  try {
    const doc = JSON.parse(fs.readFileSync(approvalsFile(), "utf8"));
    return doc && typeof doc === "object" && !Array.isArray(doc) ? doc : {};
  } catch {
    return {};
  }
}

/** Read, change and write the approvals under a lock, so two sessions never undo each other's yes or no (Codex). */
function changeApprovals(/** @type {(all: Record<string, any>) => void} */ change) {
  const lock = `${approvalsFile()}.lock`;
  fs.mkdirSync(path.dirname(lock), { recursive: true, mode: 0o700 });
  const until = Date.now() + 3_000;
  let held = false;
  while (!held) {
    try {
      fs.closeSync(fs.openSync(lock, "wx", 0o600));
      held = true;
    } catch (err) {
      if (/** @type {any} */ (err)?.code !== "EEXIST") throw err;
      // A lock left by a session that died is stale after 10 seconds.
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > 10_000) fs.rmSync(lock, { force: true });
      } catch {
        /* gone already */
      }
      if (Date.now() > until) throw new Error(`another ${agentName()} is changing your hook approvals (${lock}); try again`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
  try {
    const all = readHookApprovals();
    change(all);
    writePrivate(approvalsFile(), JSON.stringify(all, null, 2));
  } finally {
    fs.rmSync(lock, { force: true });
  }
}

/** Your yes to these hooks as they are now. */
export function approveHooks(/** @type {Hook[]} */ list) {
  changeApprovals((all) => {
    for (const h of list) if (h.hash) all[h.hash] = { event: h.event, command: h.command, matcher: h.matcher, file: h.file, n: h.n, ...(h.place ? { place: h.place } : {}), ...(h.dir ? { dir: h.dir } : {}), at: new Date().toISOString() };
  });
}

/** Your yes taken back: to each hook as it is, and to every earlier revision of it — the same place (file, event, folder)
 *  and either its position there or its command — so going back to an older revision does not turn it on again (Codex). */
export function forgetHooks(/** @type {Hook[]} */ list) {
  let gone = 0;
  changeApprovals((all) => {
    for (const h of list) {
      if (h.hash && all[h.hash]) {
        delete all[h.hash];
        gone += 1;
      }
      if (!h.place) continue;
      for (const [k, v] of Object.entries(all)) {
        // The same hook: same place, and its command or (for a command since rewritten) its position, whatever its
        // matcher was then — an older revision under another matcher must not come back on (Codex). Taking back too
        // much only asks again.
        if (v?.place === h.place && (v.command === h.command || v.n === h.n)) {
          delete all[k];
          gone += 1;
        }
      }
    }
  });
  return gone;
}

/** Every yes given in this folder taken back, to hooks its files no longer name too (a branch switched away), so
 *  switching back asks again (Codex). Returns how many. */
export function forgetFolder(/** @type {string} */ dir) {
  let real = dir;
  try {
    real = fs.realpathSync.native(dir);
  } catch {
    // gone: its yeses are matched by the name given
  }
  let gone = 0;
  changeApprovals((all) => {
    for (const [k, v] of Object.entries(all)) {
      if (v?.dir === real) {
        delete all[k];
        gone += 1;
      }
    }
  });
  return gone;
}

/** Each hook with its state: on (your yes to it as it is), waiting, or not run (with why). */
export function hookRows(/** @type {string} */ dir, /** @type {NodeJS.ProcessEnv} */ env = process.env) {
  const { hooks, problems } = readHooks(dir, env);
  const approved = readHookApprovals();
  return {
    problems,
    rows: hooks.map((h) => ({ ...h, state: /** @type {"on" | "waiting" | "not-run"} */ (h.problem ? "not-run" : h.hash && approved[h.hash] ? "on" : "waiting") })),
  };
}

/** The environment a hook gets: yours, minus the session's own keys, with the folder named. */
function hookEnv(/** @type {string} */ dir, /** @type {NodeJS.ProcessEnv} */ env) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const [k, v] of Object.entries(env)) if (typeof v === "string" && !OWN_KEYS.test(k)) out[k] = v;
  out.CLAUDE_PROJECT_DIR = dir;
  out.FOLDRUN_PROJECT_DIR = dir;
  return out;
}

/**
 * Run one hook: its command through the shell, the event's JSON on stdin,
 * in its own process group so a timeout or a stop ends all it started. It
 * is done when the shell exits (a program it left running may hold the
 * pipes open: what came by a moment after is kept, the rest is not waited for).
 * @returns {Promise<{ code: number | null, stdout: string, stderr: string, timedOut: boolean, error?: string }>}
 */
/** Hooks running now, by their kill: koder leaving (Ctrl-C at the prompt, an exit) takes them with it (Codex). */
/** @type {Set<() => void>} */
const running = new Set();
let exitHooked = false;

export function runHook(/** @type {Hook} */ h, /** @type {Record<string, unknown>} */ input, /** @type {{ dir: string, env?: NodeJS.ProcessEnv, signal?: AbortSignal }} */ o) {
  return new Promise((resolve) => {
    const win = process.platform === "win32";
    // Stopped already: nothing is started at all (Codex).
    if (o.signal?.aborted) {
      resolve({ code: null, stdout: "", stderr: "", timedOut: false, error: "stopped" });
      return;
    }
    let child;
    try {
      child = spawn(h.command, { cwd: o.dir, env: hookEnv(o.dir, o.env ?? process.env), shell: true, detached: !win, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    } catch (err) {
      resolve({ code: null, stdout: "", stderr: "", timedOut: false, error: err instanceof Error ? err.message : String(err) });
      return;
    }
    /** @type {Buffer[]} */
    const out = [];
    /** @type {Buffer[]} */
    const errs = [];
    let outN = 0;
    let errN = 0;
    let timedOut = false;
    let done = false;
    const kill = () => {
      try {
        if (!win && child.pid) process.kill(-child.pid, "SIGKILL");
        // Windows: the shell's whole tree, not the shell alone (Codex).
        else if (child.pid) spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }).on("error", () => child.kill("SIGKILL"));
        else child.kill("SIGKILL");
      } catch {
        // already gone
      }
    };
    running.add(kill);
    if (!exitHooked) {
      exitHooked = true;
      process.on("exit", () => {
        for (const k of running) k();
      });
    }
    // The shell ending is not the hook ending: what it left running in its group is stopped at its time limit (or
    // when koder leaves), never left to run on outside the sandbox (Codex). The timer does not hold koder open.
    const finish = (/** @type {number | null} */ code, /** @type {string | undefined} */ error = undefined) => {
      if (done) return;
      done = true;
      o.signal?.removeEventListener("abort", onAbort);
      child.stdout?.destroy();
      child.stderr?.destroy();
      resolve({ code, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(errs).toString("utf8"), timedOut, ...(error ? { error } : {}) });
    };
    const onAbort = () => {
      kill();
      retire();
      finish(null, "stopped");
    };
    /** The shell's exit code, kept the moment it exits: a refusal just before the limit is not a timeout (Codex). */
    /** @type {number | null | undefined} */
    let exited;
    /** Its group, looked at until nothing of it is left: then no later kill is aimed at a number the system may give
     *  another process (Codex). */
    let watch = /** @type {NodeJS.Timeout | undefined} */ (undefined);
    const retire = () => {
      clearTimeout(timer);
      if (watch) clearInterval(watch);
      running.delete(kill);
    };
    const groupLeft = () => {
      if (win || !child.pid) return false;
      try {
        process.kill(-child.pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    const timer = setTimeout(() => {
      if (!done && exited === undefined) timedOut = true;
      kill();
      retire();
      finish(exited ?? null);
    }, Math.ceil(h.timeout * 1000));
    timer.unref?.();
    if (o.signal?.aborted) return onAbort();
    o.signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout?.on("data", (/** @type {Buffer} */ b) => {
      if (outN < OUT_MAX) out.push(b.subarray(0, OUT_MAX - outN));
      outN += b.length;
    });
    child.stderr?.on("data", (/** @type {Buffer} */ b) => {
      if (errN < OUT_MAX) errs.push(b.subarray(0, OUT_MAX - errN));
      errN += b.length;
    });
    child.on("error", (err) => finish(null, err.message));
    // The shell's exit ends it; what the pipes still hold a moment later is kept.
    child.on("exit", (code) => {
      exited = code;
      if (!groupLeft()) retire();
      else {
        watch = setInterval(() => {
          if (!groupLeft()) retire();
        }, 250);
        watch.unref?.();
      }
      setTimeout(() => finish(code), 50);
    });
    child.stdin?.on("error", () => {
      // a hook that never reads its input: nothing to tell
    });
    child.stdin?.end(JSON.stringify(input));
  });
}

/** A command as it is shown to be said yes to: every byte that is not plain printable ASCII written as an escape (a tab,
 *  a bidirectional control), so what is shown is what runs (Codex). */
export const shownCommand = (/** @type {string} */ c) => (/[^\x20-\x7e]/.test(c) ? `$'${c.replace(/[\\']/g, (x) => `\\${x}`).replace(/[^\x20-\x7e]/gu, (x) => `\\u{${(x.codePointAt(0) ?? 0).toString(16)}}`)}'` : c);

const clipText = (/** @type {string} */ t) => (t.length > TEXT_MAX ? `${t.slice(0, TEXT_MAX)}… (cut)` : t);
const nameOf = (/** @type {Hook} */ h) => (h.command.length > 60 ? `${h.command.slice(0, 57)}…` : h.command);

/**
 * What one hook's run comes to, in Claude Code's terms:
 *   exit 0  → its JSON (if it printed JSON) decides; a prompt hook's plain output is added for the agent;
 *   exit 2  → a refusal, with what it wrote to stderr as the reason;
 *   else    → it failed: said to the person, nothing refused.
 * @returns {{ block?: string, context?: string, updatedInput?: Record<string, unknown>, show: string[], end?: string }}
 */
export function outcomeOf(/** @type {Hook} */ h, /** @type {Awaited<ReturnType<typeof runHook>>} */ r) {
  /** @type {string[]} */
  const show = [];
  if (r.error) return { show: [`hook ${nameOf(h)} did not run: ${r.error}`] };
  if (r.timedOut) return { show: [`hook ${nameOf(h)} did not finish in ${h.timeout}s — stopped, nothing refused`] };
  if (r.code === 2) return { block: clipText(r.stderr.trim()) || `a ${h.event} hook refused (${nameOf(h)})`, show };
  if (r.code !== 0) {
    const first = r.stderr.trim().split("\n")[0] ?? "";
    return { show: [`hook ${nameOf(h)} exited ${r.code ?? "?"}${first ? `: ${first}` : ""} — nothing refused`] };
  }
  const text = r.stdout.trim();
  if (!text.startsWith("{")) return h.event === "UserPromptSubmit" && text ? { context: clipText(text), show } : { show };
  /** @type {any} */
  let j;
  try {
    j = JSON.parse(text);
  } catch {
    return { show: [`hook ${nameOf(h)} printed JSON that could not be read — nothing refused`] };
  }
  if (!j || typeof j !== "object") return { show };
  if (typeof j.systemMessage === "string" && j.systemMessage) show.push(clipText(j.systemMessage));
  /** @type {{ block?: string, context?: string, updatedInput?: Record<string, unknown>, show: string[], end?: string }} */
  const res = { show };
  const o = j.hookSpecificOutput && typeof j.hookSpecificOutput === "object" ? j.hookSpecificOutput : {};
  if (j.decision === "block") res.block = clipText(typeof j.reason === "string" && j.reason ? j.reason : `a ${h.event} hook refused (${nameOf(h)})`);
  // "ask" wants the person asked; koder's hooks run where no one may be there to answer, so it counts as no, said so (Codex).
  if (o.permissionDecision === "ask") res.block = clipText(`${typeof o.permissionDecisionReason === "string" && o.permissionDecisionReason ? `${o.permissionDecisionReason} — ` : ""}a ${h.event} hook asked for the person's yes (${nameOf(h)}); ${agentName()} counts "ask" as no`);
  if (o.permissionDecision === "deny") res.block = clipText(typeof o.permissionDecisionReason === "string" && o.permissionDecisionReason ? o.permissionDecisionReason : `a ${h.event} hook refused (${nameOf(h)})`);
  if (h.event === "PreToolUse" && o.updatedInput && typeof o.updatedInput === "object" && !Array.isArray(o.updatedInput)) res.updatedInput = o.updatedInput;
  if (typeof o.additionalContext === "string" && o.additionalContext) res.context = clipText(o.additionalContext);
  if (j.continue === false) res.end = clipText(typeof j.stopReason === "string" && j.stopReason ? j.stopReason : `a ${h.event} hook ended the turn`);
  return res;
}

/**
 * Run every hook you said yes to for one event, in order (the same command
 * once), each seeing what the one before it left: a refusal ends it there.
 * @param {{ dir: string, env?: NodeJS.ProcessEnv, signal?: AbortSignal, tool?: string, outsideTool?: string }} o
 * @param {string} event
 * @param {Record<string, unknown>} input  the event's fields, as Claude Code sends them
 * @returns {Promise<{ ran: number, waiting: number, block?: string, context: string[], updatedInput?: Record<string, unknown>, show: string[], end?: string }>}
 */
export async function runEvent(o, event, input) {
  const { rows } = hookRows(o.dir, o.env);
  // A matcher is a pattern from a settings file: only the hooks you said yes to have theirs run (a waiting one's could
  // be written to hang the matcher, Codex). Waiting ones are counted by event alone.
  const waiting = rows.filter((h) => h.event === event && h.state === "waiting").length;
  const mine = rows.filter((h) => h.event === event && h.state === "on" && (o.tool === undefined || hookMatches(h, o.tool, o.outsideTool)));
  /** @type {string[]} */
  const context = [];
  /** @type {string[]} */
  const show = [];
  let current = input;
  /** @type {Record<string, unknown> | undefined} */
  let updatedInput;
  const seen = new Set();
  let ran = 0;
  for (const h of mine) {
    if (h.state !== "on" || seen.has(h.command)) continue;
    seen.add(h.command);
    // Read again just before it runs: a hook before it may have changed what this one runs (Codex).
    const now = hookRows(o.dir, o.env).rows.find((r) => r.file === h.file && r.n === h.n);
    if (!now || now.state !== "on" || now.hash !== h.hash) {
      show.push(`hook ${nameOf(h)} changed since this turn read it — not run; /setup hooks shows it as it is now`);
      continue;
    }
    ran += 1;
    const r = outcomeOf(h, await runHook(h, { ...current, hook_event_name: event, cwd: o.dir }, o));
    show.push(...r.show);
    if (r.context) context.push(r.context);
    if (r.updatedInput) {
      updatedInput = r.updatedInput;
      current = { ...current, tool_input: r.updatedInput };
    }
    if (r.block || r.end) return { ran, waiting, ...(r.block ? { block: r.block } : {}), ...(r.end ? { end: r.end } : {}), context, show, ...(updatedInput ? { updatedInput } : {}) };
    if (o.signal?.aborted) break;
  }
  return { ran, waiting, context, show, ...(updatedInput ? { updatedInput } : {}) };
}
