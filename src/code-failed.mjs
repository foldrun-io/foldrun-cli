// What a failed command says on koder's screen (FOL-426; owner, 27 Nov 2026): the exit code on a line of its own, and
// which part of a chain failed when the shell's rules can tell, never a red ✗ beside the last line the command happened
// to print. The screenshot that asked for it: `git diff --stat && git add … && tsc` failed at tsc, which printed
// nothing, and the ✗ sat beside `docs/api-usage.md | 70 +++` from git, as if that file had failed.
//
// The result's last status line is core's own (engine-tools.ts, Bash): `[exit code N]`, `[exit code none, signal S]`,
// `[stopped after N ms — the command did not finish]`, `[stopped with the step]`; a command run outside the sandbox
// ends `[exit N — ran outside the sandbox]`, `[stopped after Ns]` or `[stopped by the person]` (code-sandbox.mjs). Only
// the sandbox's `[sandbox] …` lines may follow it. Anything else is not a command's end: shown as before.
//
// A claim about which part failed must be true or not made: where the shell's rules cannot settle it from the text
// (a command that may end the shell early, mixed && and ||, pipefail, a quoting shape not read here), nothing is said
// beyond the exit code.

/** The status line at the end of a command's result: core's Bash, or bash_outside's. */
const STATUS = /^\[(?:exit code (\d+)|exit (\d+) — ran outside the sandbox|exit code none, signal (\w+)|stopped after (\d+) ms — the command did not finish|stopped after (\d+)s|stopped with the step|stopped by the person)\]$/;

/** Words that may end the shell before the text's last part runs: then the last part is not known to have run. */
const ENDS_EARLY = new Set(["exit", "exec", "return", "logout", "kill", "source", ".", "eval"]);

/** Words that open a compound command: its parts are not a plain chain, so which one failed is not told. */
const COMPOUND = new Set(["if", "then", "else", "elif", "fi", "for", "while", "until", "do", "done", "case", "esac", "select", "function", "{", "}", "[[", "]]", "!"]);

/**
 * A command split the way the shell reads its top level: lists (`;`, `&`, a new line) of and-or chains (`&&`, `||`) of
 * pipelines (`|`). Quotes, `$(…)`, backquotes and parentheses are kept whole. Null when it cannot be read that simply
 * (a here-document, a compound command, an open quote): then nothing is told about its parts.
 * @param {string} command
 * @returns {Array<{ chain: Array<{ op: "&&" | "||" | null, pipeline: string[] }> }> | null}
 */
export function shellChains(command) {
  const text = String(command ?? "");
  if (!text.trim() || text.length > 20_000) return null;
  /** @type {Array<{ chain: Array<{ op: "&&" | "||" | null, pipeline: string[] }> }>} */
  const lists = [{ chain: [{ op: null, pipeline: [] }] }];
  let cur = "";
  /** @type {"'" | '"' | "`" | null} */
  let quote = null;
  let depth = 0;
  /** A `|` waits for the command after it. */
  let pipeOpen = false;
  const lastChain = () => lists[lists.length - 1].chain;
  const lastPipe = () => lastChain()[lastChain().length - 1].pipeline;
  const endCommand = () => {
    const t = cur.trim();
    cur = "";
    if (t) {
      lastPipe().push(t);
      pipeOpen = false;
    }
    return t;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1] ?? "";
    const prev = i > 0 ? text[i - 1] : "";
    if (quote) {
      // A substitution inside double quotes has its own quoting: not read here (Codex).
      if (quote === '"' && ((ch === "$" && next === "(") || ch === "`")) return null;
      cur += ch;
      if (ch === "\\" && quote !== "'" && next) {
        cur += next;
        i++;
      } else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "\\") {
      cur += ch + next;
      i++;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      cur += ch;
      continue;
    }
    if (ch === "#" && (i === 0 || /[\s;&|(]/.test(prev)) && depth === 0) {
      // A comment to the end of the line.
      while (i + 1 < text.length && text[i + 1] !== "\n") i++;
      continue;
    }
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (depth > 0 || ch === ")") {
      cur += ch;
      continue;
    }
    if (ch === "<" && next === "<" && text[i + 2] !== "<") return null;
    if (ch === "&" && next === "&") {
      if (!endCommand() && !lastPipe().length) return null;
      lastChain().push({ op: "&&", pipeline: [] });
      i++;
      continue;
    }
    if (ch === "|" && next === "|") {
      if (!endCommand() && !lastPipe().length) return null;
      lastChain().push({ op: "||", pipeline: [] });
      i++;
      continue;
    }
    // `>|`, `>&2`, `2>&1`, `&>file`: redirects, not separators.
    if ((ch === "|" && prev === ">") || (ch === "&" && (prev === ">" || prev === "<" || next === ">"))) {
      cur += ch;
      continue;
    }
    if (ch === "|") {
      if (!endCommand()) return null;
      pipeOpen = true;
      if (next === "&") i++;
      continue;
    }
    if (ch === ";" || ch === "&" || ch === "\n") {
      if (ch === ";" && next === ";") return null;
      endCommand();
      if (pipeOpen) return null;
      lists.push({ chain: [{ op: null, pipeline: [] }] });
      continue;
    }
    cur += ch;
  }
  if (quote || depth > 0) return null;
  endCommand();
  if (pipeOpen) return null;
  // Empty lists (a trailing ";" or a blank line) are dropped; an empty pipeline inside a chain is a misread.
  const out = lists.filter((l) => l.chain.some((c) => c.pipeline.length));
  if (!out.length || out.some((l) => l.chain.some((c) => !c.pipeline.length))) return null;
  for (const l of out) for (const c of l.chain) for (const cmd of c.pipeline) if (COMPOUND.has(cmd.split(/\s+/)[0])) return null;
  return out;
}

/** One command for a line on the screen: its first line, clipped. */
const clip = (/** @type {string} */ t, n = 60) => {
  const one = String(t).split("\n")[0].replace(/\s+/g, " ").trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
};

/**
 * Which part of a failed command failed, in words, when the shell's rules say: the exit status is the last pipeline's
 * that ran, so a list's last chain, and in a chain that ends in `||` its last pipeline; a pipeline's is its last
 * command's (unless pipefail). A chain that ends in `&&` stops at whichever part failed first, and the output cannot
 * say which: then that is what is said. Null for a single command (its line above already names it) or a shape not
 * read simply.
 * @param {string} command @param {string} body what it printed @param {number} code
 * @returns {string | null}
 */
export function failedPart(command, body, code) {
  const lists = shellChains(command);
  if (!lists) return null;
  const all = lists.flatMap((l) => l.chain.flatMap((c) => c.pipeline));
  if (all.length < 2) return null;
  const word = (/** @type {string} */ c) => c.split(/\s+/)[0];
  // pipefail makes a pipeline's status any part's; set -e ends the list at the first failure: told only for set -e
  // with no pipefail, where any part may be the one (Codex).
  // Shapes whose status the text cannot settle: shell options (set -e, -u, pipefail…), a trap that sets the exit, a
  // parameter expansion (one may end the shell, and `${…}` may hold a separator) — only the exit code then (Codex).
  if (/(^|[\s;&|(])(set|trap|shopt)\s/.test(command) || command.includes("${")) return null;
  // A part before the last that may end the shell itself: the last is not known to have run.
  if (all.slice(0, -1).some((c) => ENDS_EARLY.has(word(c)))) return null;
  const chain = lists[lists.length - 1].chain;
  const end = chain[chain.length - 1];
  const ops = chain.slice(1).map((c) => c.op);
  // The commands whose status the whole command's can be: the last pipeline's last command, or in a chain joined by
  // && alone, each pipeline's last command.
  const andOnly = chain.length > 1 && ops.every((o) => o === "&&");
  const candidates = andOnly ? chain.map((c) => c.pipeline[c.pipeline.length - 1]) : [end.pipeline[end.pipeline.length - 1]];
  // A program that was not there names itself, when it is one that could have set the status and its name is
  // nowhere else in the command (an `sh -c '… ls'` could have said it as well — Codex).
  const last = String(body).trimEnd().split("\n").pop() ?? "";
  const missing = code === 127 ? /(?:^|: )([^\s:]+): (?:command )?not found\s*$/.exec(last)?.[1] : undefined;
  const once = (/** @type {string} */ w) => (command.match(new RegExp(`(?<![\\w./-])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w./-])`, "g")) ?? []).length === 1;
  if (missing && candidates.some((c) => word(c) === missing) && once(missing)) return `${missing} was not found`;
  if (andOnly) return `one of the ${chain.length} parts joined by && failed; the ones after it did not run`;
  // Mixed && and || ending in &&: which part stopped it is not told by the text.
  if (end.op === "&&") return null;
  return `the last part failed: ${clip(end.pipeline[end.pipeline.length - 1])}`;
}

/**
 * The lines for a command that failed, from its result (FOL-426): `head` for the ✗ line (the exit code and, when it
 * can be told, which part failed), `tail` for its last lines of output, shown plain under it. Null when the result
 * does not end the way a command's does (another tool, a refusal): shown as before.
 * @param {string} command the command as the agent sent it
 * @param {string} text the tool's result
 * @returns {{ head: string, tail: string[] } | null}
 */
export function failedCommandLines(command, text) {
  const lines = String(text ?? "").split("\n");
  // The status is the last line, after only the sandbox's own notes: a line the command printed that looks like one
  // is never taken for it (Codex).
  let at = lines.length - 1;
  while (at >= 0 && (!lines[at].trim() || lines[at].startsWith("[sandbox] "))) at--;
  const m = at >= 0 ? STATUS.exec(lines[at].trim()) : null;
  if (!m) return null;
  const body = lines.slice(0, at).join("\n");
  let head;
  if (m[1] !== undefined || m[2] !== undefined) {
    const code = Number(m[1] ?? m[2]);
    const part = failedPart(command, body, code);
    head = `exit ${code}${part ? ` · ${part}` : ""}`;
  } else if (m[3] !== undefined) head = `ended by ${m[3]}`;
  else if (m[4] !== undefined) {
    const secs = Math.round(Number(m[4]) / 1000);
    head = `stopped after ${secs >= 60 ? `${Math.floor(secs / 60)}m${String(secs % 60).padStart(2, "0")}s` : `${secs}s`}: it did not finish`;
  } else if (m[5] !== undefined) head = `stopped after ${m[5]}s: it did not finish`;
  else head = "stopped with the turn";
  // Its own words (core's notes in brackets are its own, not the command's), the last two lines that say something.
  const said = body.split("\n").filter((l) => l.trim() && !/^\[(?:\d+ characters of output dropped|it left something running)/.test(l.trim()));
  // A runtime's sign-off ("Node.js v26.14.0"), a lone brace and stack frames say nothing: the error line above them
  // does (seen 5 Dec 2026: a failed node script showed only "}" and "Node.js v26.14.0").
  const noise = (/** @type {string} */ l) => /^\s*Node\.js v[\d.]+\s*$/.test(l) || /^\s*[{}()[\],;^~]+\s*$/.test(l) || /^\s+at\s/.test(l) || /^\s*\^+\s*$/.test(l);
  const useful = said.filter((l) => !noise(l));
  // An error object's own fields (`name: 'Error'`, `stack: …`) are not the message; `code`, `errno`, `syscall`, `path`, `stderr`, `reason`, `[cause]` say what failed and stay (Codex); npm's "ERR!" ends in "!" (Codex).
  // Fields are indented and lower-case (`  name: 'Error'`); a diagnostic like Python's `KeyError: 'missing'` is not (Codex).
  // Only a runtime error object's own trailer fields; a test's `expected:` / `actual:` explain the failure and stay (Codex).
  const field = (/** @type {string} */ l) => /^\s+(?:name|timeout|signal|spawnargs|stack|killed|cmd|status|stdout|pid|info|library|generatedMessage|operator):\s*(?:'[^']*'|"[^"]*"|\d+|true|false|null|undefined|\[|\{)/.test(l);
  const told = useful.some((l) => !field(l)) ? useful.filter((l) => !field(l)) : useful;
  const errorAt = told.findLastIndex((l) => /\b(?:[A-Z]\w*Error|Error|Exception|Traceback|fatal|denied|not permitted|No such file|not found|[Cc]annot|failed)\b/.test(l) || /\bERR!(?=\s|$)/.test(l));
  // A comparison ends in its two values (expected / actual): both stay together, the failure line above them says less (Codex).
  const pair = (/** @type {string} */ l) => /^\s*(?:expected|actual|received|got|want)\b\s*:/i.test(l);
  const paired = told.length >= 2 && pair(told[told.length - 2]) && pair(told[told.length - 1]);
  const picked = !paired && errorAt >= 0 && errorAt < told.length - 2 ? [told[errorAt], told[told.length - 1]] : told.slice(-2);
  const tail = picked.length ? picked.map((l) => clip(l, 140)) : said.length ? said.slice(-2).map((l) => clip(l, 140)) : ["(it printed nothing)"];
  return { head, tail };
}
