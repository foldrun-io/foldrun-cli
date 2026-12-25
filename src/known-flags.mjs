// A flag no command reads stops the command before anything runs (25 Dec 2026). It was ignored: `deploy desk --yes
// --dryrun` deployed for real and deleted files. The flags themselves are read off the code into src/flag-table.mjs
// (scripts/flag-table.mjs), never listed by hand.
//
//   - A flag no command knows: refused everywhere.
//   - A flag this command does not read, though another does: refused where the command writes, deletes, deploys or
//     makes keys. A command that only reads (READS) goes on as before.
//   - `--json` on a command that has none: refused, naming that it has none.
//   - What Claude Code and other programs start by themselves (startedByAProgram) is never stopped: their command
//     lines were written on people's computers by any earlier release. It says so on stderr and goes on.

import { FLAGS_BY_COMMAND, OTHER_FLAGS } from "./flag-table.mjs";

/** Read by bin/foldrun.mjs itself or by every call to a platform, so no command's own. */
const EVERYWHERE = ["help", "project", "data", "url", "token", "profile", "timeout", "quiet", "yes"];

/** Commands that change nothing: a flag of another command is ignored there, as it always was. */
const READS = new Set(["approvals", "audit", "changelog", "check", "code", "docs", "doctor", "find", "flags", "gallery", "identity", "insights", "jobs", "logs", "observe", "open", "runtimes", "status", "talk", "text", "triggers", "usage", "version", "whoami"]);

const words = (/** @type {string | undefined} */ s) => (s ? s.split(" ") : []);
const EVERY_FLAG = new Set([...EVERYWHERE, ...words(OTHER_FLAGS), ...Object.values(FLAGS_BY_COMMAND).flatMap(words)]);

/** Whether a word on the command line is a flag: `--name` or `--name=value`. Text that only begins with dashes
 *  ("--- a heading", "--why does it stop") is text, and so is a lone `--`. */
export const isFlag = (/** @type {unknown} */ word) => typeof word === "string" && /^--[A-Za-z0-9][^\s=]*(=[\s\S]*)?$/.test(word);

/** Started by another program (Claude Code's MCP servers, hooks and status line), not typed. */
const startedByAProgram = (/** @type {string} */ command, /** @type {string[]} */ positional, /** @type {Record<string, unknown>} */ flags) =>
  command === "mcp" ||
  (command === "browser" && positional[0] === "mcp") ||
  (command === "gateway" && (positional[0] === "status-line" || flags.hook === true)) ||
  (command === "sessions" && positional[0] === "hook");

/** How many letters apart two words are, a swapped pair counting once. */
function apart(/** @type {string} */ a, /** @type {string} */ b) {
  /** @type {number[][]} */
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** The word in `list` closest to a misspelt one, or undefined when none is close. */
export function closest(/** @type {string} */ word, /** @type {Iterable<string>} */ list) {
  const bare = (/** @type {string} */ s) => s.toLowerCase().replace(/[-_]/g, "");
  const w = bare(word);
  let best;
  let least = Math.max(1, Math.floor(w.length / 3)) + 1;
  for (const f of list) {
    const n = apart(w, bare(f));
    if (n < least) [best, least] = [f, n];
  }
  return best;
}

/** What a command takes: its own flags and the ones every command does. */
export const flagsOf = (/** @type {string} */ command) => new Set([...EVERYWHERE, ...words(FLAGS_BY_COMMAND[command])]);

/**
 * What is wrong with the flags of a command, or null. `note` when the command goes on all the same.
 * @param {string} command @param {string[]} positional @param {Record<string, unknown>} flags as bin/foldrun.mjs read them
 * @param {string[]} [bare] the words that were not flags, before any `--`
 * @param {string} [exe] the program's name as typed
 * @returns {{ problem: string } | { note: string } | null}
 */
export function flagProblem(command, positional, flags, bare = positional, exe = "foldrun") {
  if (!Object.hasOwn(FLAGS_BY_COMMAND, command)) return null; // an unknown command: run() says so
  const own = flagsOf(command);
  const shown = (/** @type {string} */ s) => s.replace(/[\u0000-\u001f\u007f-\u009f]/g, "").slice(0, 60);
  /** @type {string[]} */
  const said = [];
  for (const given of Object.keys(flags)) {
    const name = given.split("=", 1)[0];
    if (given !== name && (own.has(name) || EVERY_FLAG.has(name))) {
      said.push(`write --${shown(name)} <value>, with a space: --${shown(name)}=… is not read`);
      continue;
    }
    if (own.has(name)) continue;
    if (name !== "json" && READS.has(command) && EVERY_FLAG.has(name)) continue;
    if (name === "json") {
      said.push(`${exe} ${command} has no --json: it prints text only. These have it: ${Object.keys(FLAGS_BY_COMMAND).filter((k) => flagsOf(k).has("json")).join(", ")}`);
      continue;
    }
    const near = closest(name, own);
    said.push(`${exe} ${command} does not read --${shown(name)}${near ? ` — did you mean --${near}?` : ""}`);
  }
  // `-yes`, `-n`, `—dry-run` (a dash an editor changed): read as a word, they were ignored too.
  for (const w of bare) {
    const m = /^(?:-|[\u2010-\u2015]+-?)([A-Za-z][\w-]*)$/.exec(w);
    if (!m || !(m[1].length === 1 || EVERY_FLAG.has(m[1]))) continue;
    const near = m[1].length > 1 ? m[1] : [...own].filter((f) => f[0] === m[1].toLowerCase()).length === 1 ? [...own].find((f) => f[0] === m[1].toLowerCase()) : undefined;
    said.push(`${exe} ${command} does not read ${shown(w)}${near ? ` — did you mean --${near}?` : ""}`);
  }
  if (!said.length) return null;
  if (startedByAProgram(command, positional, flags)) return { note: `ignored: ${said.join("; ")}` };
  return { problem: `${said.join("\n  ✗ ")}\n  Nothing was run. ${exe} ${command} --help lists its flags.` };
}

// ------------------------------------------------- flags of a command that only some of its verbs read

/** What was asked for and has not been read yet, of the two flags that must never be passed over in silence. */
const asked = { "dry-run": false, json: false };
let sent = false;

/** Notes when `--dry-run` and `--json` are read, so a verb that never reads them is caught before it acts. */
export function watchFlags(/** @type {Record<string, unknown>} */ flags) {
  for (const name of /** @type {const} */ (["dry-run", "json"])) {
    if (flags[name] !== true) continue;
    asked[name] = true;
    let value = flags[name];
    Object.defineProperty(flags, name, { enumerable: true, configurable: true, get: () => ((asked[name] = false), value), set: (v) => void (value = v) });
  }
  return flags;
}

/** Before a request that may change something: a `--dry-run` nobody read would have been ignored, so nothing is sent.
 *  A request that says itself that it only asks (what would go, what it would cost) changes nothing. */
export function beforeWrite(/** @type {string | undefined} */ method, /** @type {string} */ at = "", /** @type {unknown} */ body = undefined) {
  if (!method || /^(GET|HEAD)$/i.test(method)) return;
  if (/[?&]dryRun=(1|true)\b/.test(at) || (typeof body === "string" && /"(dryRun|quote|preview)":\s*true/.test(body))) return;
  if (asked["dry-run"]) throw new Error("this command has no --dry-run, so nothing was sent — leave it out to do it for real");
  sent = true;
}

/** `--json` was asked for and nothing has read it (yet): what prints now is text, which must not pass for JSON. */
export const jsonUnread = () => asked.json;

/** Whether anything was sent that may have changed something. */
export const wrote = () => sent;
