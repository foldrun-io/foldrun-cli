// CloudAgent's command (`cloudagent`, alias `koder`; foldrun-infra/docs/cloudagent-koder-plan.md §2): alone it
// opens the coding agent, and every platform verb `foldrun <verb>` has is `cloudagent <verb>`. Written `koder`
// below, the name it had alone until 28 Dec 2026.
//
// The rule, one line: the first word is a platform verb → that verb; anything else (no words, a flag, a
// folder, -p "…") → the coding agent, exactly as `foldrun code` took it.
//
// Clashes, and how each is settled:
//   - A folder named like a verb (`docs`, `api`, `hooks`, `library`, `storage`, `browser`, `code`…): the verb
//     wins, always — a command must not change meaning with the folder it is typed in. `koder ./docs` opens
//     the agent there; at a terminal, koder says so in one line when the word is also a folder here.
//   - `code`: a verb too, the agent itself (`koder code [dir]` = `koder [dir]`), so old habits still work.
//   - `help`, `update`: koder's own (`koder help <verb>`, `koder update`), as they were foldrun's.
//   - A prompt is never a first word: the agent takes one with -p (a bare word was always a folder).

import { CLOUDAGENT_COMMAND as CMD } from "./package.mjs";
import fs from "node:fs";
import path from "node:path";

/**
 * Every top-level verb: the `case` labels of run() in src/commands.mjs, and `update` and `help`, which
 * bin/foldrun.mjs answers itself. tests/cli-koder-one.test.ts fails when run() gains one not listed here.
 */
export const PLATFORM_VERBS = Object.freeze(
  new Set([
    "a2a", "agent", "ai", "answer", "api", "approvals", "approve", "assistant", "audit",
    "backups", "billing", "browser", "changelog", "check", "code", "connect", "customers", "deploy", "docs",
    "doctor", "eval", "export", "extract", "find", "flags", "flow", "gallery", "gateway", "generate", "guide", "help",
    "history", "home", "hook", "hooks", "identity", "import", "inbox", "init", "insights", "invoke", "issues",
    "jobs", "keys", "library", "login", "logout", "logs", "mcp", "me", "message", "new", "notifications",
    "notify", "observe", "onboarding", "open", "preferences", "probe", "profiles", "promote", "proposal",
    "proposals", "pull", "reject", "repo", "report", "rerun", "restore", "run", "runs", "runtimes",
    "schedule", "secrets", "sessions", "signup", "snapshot", "source", "status", "stop", "storage",
    "support", "switch", "talk", "text", "tool", "triggers", "update", "usage", "use", "version", "webhooks",
    "whoami", "organization", "project", "projects",
  ]),
);

const isFolder = (/** @type {string} */ w) => {
  try {
    return fs.statSync(path.resolve(w)).isDirectory();
  } catch {
    return false;
  }
};

/**
 * What `koder <args>` runs, as the words bin/foldrun.mjs takes, and a line to show at a terminal when a
 * verb's name is also a folder here (or null).
 * @param {string[]} args @param {(w: string) => boolean} [folder]
 * @returns {{ argv: string[], note: string | null }}
 */
export function koderArgs(args, folder = isFolder) {
  const [first] = args;
  if (first === undefined) return { argv: ["code"], note: null };
  // `koder --help` is everything koder does (the agent first); `koder code --help` the agent's own lines.
  if (args.length === 1 && (first === "--help" || first === "-h")) return { argv: ["--help"], note: null };
  if (!PLATFORM_VERBS.has(first)) return { argv: ["code", ...args], note: null };
  const note = first !== "help" && folder(first) ? `${first} is a ${CMD} command; to open the coding agent in the folder ${first}, type ${CMD} ./${first}` : null;
  return { argv: args, note };
}

/** `foldrun <verb>` → `koder <verb>` (`cloudagent <verb>` in the cloudagent package), `foldrun code` → `koder`, in text a person reads (help). Only
 *  real verbs: "foldrun's models" and "foldrun.io" stay. */
export function asKoder(/** @type {string} */ text) {
  return text.replace(/\bfoldrun (code\b ?|[a-z][a-z0-9-]*)/g, (m, word) => {
    if (word.startsWith("code")) return word === "code" ? CMD : `${CMD} `;
    return PLATFORM_VERBS.has(word) ? `${CMD} ${word}` : m;
  });
}
