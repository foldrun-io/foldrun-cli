// The parts of `foldrun code` that make a session easy to work in (19 Nov
// 2026): a prompt that remembers what you typed (↑, kept between
// sessions), Tab completion of /commands and @paths, a paste of many lines
// kept as one message, a trailing \ to go on to the next line, `!command`
// run in the folder with its output sent along with the next message, a
// colored diff before applying, and the last conversation of a folder kept
// so `--continue` picks it up. Pure helpers here; commands.mjs wires them.

import { agentName } from "./package.mjs";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { configDir } from "./credentials.mjs";
import { usd as fmtUsd } from "./money.mjs";
import { bandLead, clusters, graphemeCells, cellsOf, displayWidth, clipCells, clipCellsEnd, PROMPT_MARK } from "./cells.mjs";
import { ACCENT_NAMES, accentColour } from "./terminal.mjs";
export { bandLead, cellsOf, displayWidth, clipCells, clipCellsEnd };
import { toolTitle, toolPlace as corePlace, toolTag } from "@foldrun/core/tool-titles";
// Every title and place comes from core's one table (FOL-608); koder has no tool of its own outside it since
// foldrun_docs left (FOL-628: foldrun's docs are docs_read, run by the gateway).
export { toolTitle, toolTag };

/** Every slash command, with what it does — /help prints this list. */
/** The commands, in the groups /help shows (FOL-263; owner, 24 Nov 2026: "i think we need to orgnize them"). */
export const CODE_GROUPS = [
  { group: "Where & how", commands: [
    ["/where [local|local+cloud|cloud|send <task>|web here|cloud]", "where this session works (and web here|cloud: where the agent's web search, fetch and browse run — the cloud by default): this computer only (the agent sends nothing to the cloud), this computer with agents in the cloud, or the cloud (on a copy; you apply what comes back) — send <task> sends one task to the cloud and you stay where you are"],
    ["/model [<model>|effort <level>|thinking on|off|second <provider/model>]", "the model and its settings: Sonnet, Opus, Fable, Haiku (each the latest; opus-5.5 pins one) or any model behind foldrun's proxy (/model deepseek/deepseek-chat sets it straight away); effort: how hard it thinks — low, medium, high, xhigh, max, or default (the model's own), the effort: line of the agent's file, here and in the cloud; thinking on|off: a summary of its thinking above each reply, in teal italics (off by default, remembered for you on this computer; /export --thinking writes it too); second: another provider's model for a second opinion"],
  ] },
  { group: "Give it a job", commands: [
    ["/plan <task>", "the agent reads and says how it would do it — nothing is changed or run (this computer)"],
    ["/goal <what must be true>", "set a goal: the agent keeps going turn after turn until it is met — /goal --check \"<command>\" <goal> takes it as met only when your command exits 0; /goal clear drops it"],
    ["/review", "have the agent review what is changed in the folder and not committed — it reports, it changes nothing"],
    ["/init", "have the agent write (or bring up to date) this folder's AGENTS.md: what it is, how to build, test and run it"],
  ] },
  { group: "What it can use", commands: [
    ["/permissions [strict|relaxed|web ask|bypass|sandbox …|resources …|rm <n>|reset]", "what the agent may do without asking (web ask|bypass: whether its search, fetch and cloud browse are asked first — not by default) (and resources: the CPU and memory this computer allows foldrun): strict asks for every command, relaxed lets the ones that only look run; sandbox [on|off|allow <site>|deny <site>]: the walls its commands run in on this computer; the rules kept for this folder (rm <n>; reset asks everything again)"],
    ["/setup [instructions|skills [import <source>]|agents|mcp …|hooks …|dirs [path]|check]", "what the agent reads and reaches here — instructions: the files it reads (AGENTS.md, CLAUDE.md); skills: the ones this folder holds (/<skill> [what to do] uses one); skills import <folder|file.skill|claude:<name>|codex:<name>> [library] [as <name>] [overwrite]: a skill from elsewhere into your project (or library), reviewed for security first, installed on your yes; agents: the sub-agents it can hand a job to, and your project's agents a cloud job can run as; mcp [on|off|tools|add|rm …]: MCP servers, each started only with your yes, every tool call asked; hooks [on|off [n]]: your hooks in Claude Code's format (its settings files), PreToolUse, PostToolUse, UserPromptSubmit and Stop, each run only with your yes; dirs [path]: another folder it may read without asking; check: what a session needs (node, git, the folder, your sign-in, the project and its agent)"],
  ] },
  { group: "Changes", commands: [
    ["/diff", "what is changed in the folder now (git diff)"],
    ["/undo [patch|<turn>]", "take back changes, newest first: patch takes back the last patch applied from the cloud; <turn> takes back what the agent changed on this computer from that turn on (the conversation stays). Alone: everything that can be taken back"],
  ] },
  { group: "Conversations", commands: [
    ["/resume [number|all|new|find <words>]", "go back to an earlier conversation of this folder, by its name and date (this one is kept in its place); new starts a fresh one — the agent forgets the earlier turns; find <words> searches what was said in them; typed alone, its list takes words to search too"],
    ["/rename <name>", "name this conversation, here and in the cloud: /resume shows the name in place of its first message; /rename alone also renames the project"],
    ["/compact [what to keep]", "shorten the conversation to the agent's own summary, so a long session stays fast (this computer)"],
    ["/export [copy|--thinking] [file]", "copy puts the agent's last reply on the clipboard; otherwise this session's messages and replies go to a file (--thinking: with the thinking summaries /model thinking showed)"],
    ["/todos [add|done|rm|clear]", "the todo list of this session — the agent keeps it, here and in the cloud"],
    ["/queue [rm <n>|clear]", "messages waiting for the turn to end — while a turn runs, type one and press Tab; they are sent in order, each after the turn before it finished"],
  ] },
  { group: "Status", commands: [
    ["/status [cost|explain|usage|context|reports on|off|tips on|off|compact on|off|attribution on|off|recap on|off]", "this session: turns, model, where it works, the organization — reports: whether a crash is sent to the foldrun organization at the next start (on by default; the error and foldrun code's own record, never your messages or files); cost: what it spent; explain: where it went, row by row; usage: your foldrun plan and the credit left; context: what fills the agent's context; tips on|off: a line before a turn that re-reads the whole conversation; compact on|off: while you are away, summarise a long conversation just before its cache expires (on by default); recap on|off: where a conversation stood, when you come back to it; attribution on|off: foldrun code's mark on what it writes — the trailer Co-Authored-By: foldrun code <noreply@foldrun.io> on commits, a line Generated with foldrun code from foldrun.io on pull requests and issues, a line on an exported conversation; on by default"],
    ["/sessions [list|jobs [stop <n>]|send <id> <text>|read|trust <id>|untrust <id>]", "jobs: what runs now, numbered — each sub-agent (here or in the cloud), cloud job and background command, where it runs and for how long; jobs stop <n> stops one agent or cloud job while the turn goes on; then this session's cloud jobs, each with its run id, state, age and last event, and where a patch that did not apply was kept; this session's id and the other sessions of this project on this computer — send messages one (the agent can too, when you ask it); read shows what they sent this one; trust lets one's messages in without asking (into a running turn, or a turn of their own), its answer sent back"],
  ] },
  { group: "App", commands: [
    // /theme: the owner's word, 9 Dec 2026 ("move customization under /theme remove it from under /model the /model is
    // for model selection and its setting"): koder's colours left /model for a command of their own. Later that day
    // (the owner's yes to the /theme design): everything about how koder looks and sounds — the status line, the
    // session box, the job rows and the bell came over from /status.
    ["/theme [auto|dark|light|band <colour>|off|accent <colour>|mono|line on|off|box on|off|jobs on|off|bell on|off]", "how foldrun code looks and sounds: auto|dark|light — the band behind your messages (auto follows the terminal, COLORFGBG); band <colour>: that colour behind your messages instead (#rrggbb or a name; band off is the theme's grey again); accent <colour>: foldrun code's one colour — mono, the default, is black and white; or violet, cyan, blue, teal, green, amber, orange, yellow, pink, red, or any #rrggbb; line on|off: the status line under the prompt; box on|off: the session box under the prompt, about 90% of the width — project, model, plan used, tokens, cost and your last message (on by default; on a terminal under 60 columns, or off, the status line instead); jobs on|off: a row with a spinner for each background command under the working line (on by default; off hides command rows, never agent rows); bell on|off: the terminal's bell when foldrun code needs you (on by default). Typed alone: a list that shows each change on a sample message and reply as you move; Enter keeps it, Esc keeps nothing"],
    ["/help [feedback <text>|bug <text>]", "these commands — feedback: your words to the foldrun organization; bug: your words with foldrun code's own record of this session's last turns (times, steps, errors — never your messages, files or commands)"],
    ["/update [now|check|auto on|off|restart]", "foldrun itself: now takes the latest release (a new major too) and starts again on this conversation; check only asks; auto on|off is whether it updates itself once a day; restart starts again on this folder, place, organization, agent and conversation (typed during a turn, now and restart wait for it to end)"],
    ["/quit", "leave — exit or quit typed alone too (Ctrl-D too)"],
  ] },
];

/** Every command, in /help's order: [name with its words, what it does]. */
export const CODE_COMMANDS = CODE_GROUPS.flatMap((g) => g.commands);

// While the window is the shared session, only these top-level commands run; every other one is refused.
// A command added to CODE_COMMANDS is in neither list until someone decides (a test checks that each is in one).
// /theme is allowed for what it took from /status that the window allowed then (line, box, jobs): the person's own
// screen. Its colours and the bell stay out there, as they were (sharedWindowAllows).
export const SHARED_WINDOW_ALLOWED = ["/sessions", "/resume", "/help", "/status", "/quit", "/theme"];
export const SHARED_WINDOW_REFUSED = ["/where", "/model", "/plan", "/goal", "/review", "/init", "/permissions", "/setup", "/diff", "/undo", "/rename", "/compact", "/export", "/todos", "/queue", "/update"];

/** Whether the final command name (after the alias block) may run in the shared session's window. */
export function sharedWindowAllows(/** @type {string} */ name, /** @type {string} */ rest = "") {
  const r = String(rest ?? "").trim();
  if (name === "/sessions") return r === "";
  if (name === "/status") return r === "" || /^(?:tips|compact|attribution)(?:\s+(?:on|off))?$/i.test(r);
  // The status line, the session box and the job rows: /theme's since 9 Dec 2026, allowed as they were under /status.
  if (name === "#theme") return /^(?:line|box|jobs)(?:\s+(?:on|off))?$/i.test(r);
  // `/status tips on|off` reaches the code as #cost: a setting of the person, not of the conversation.
  if (name === "#cost") return /^tips(?:\s+(?:on|off))?$/i.test(r);
  return ["#shared", "/resume", "#new", "#search", "/help", "/quit", "#usage"].includes(name);
}

/** Names that work and are not listed on their own line. */
export const CODE_ALIASES = /** @type {string[]} */ ([]);

/** The prompt /init sends. */
export const INIT_PROMPT = [
  "Look through this folder — its files, README, package or build files, tests, and any AGENTS.md or CLAUDE.md already here — and write AGENTS.md at its top (bring it up to date if there is one; keep what is still true).",
  "It is read by coding agents at the start of every session, so keep it short and exact, under about 60 lines: what the project is in two sentences; the commands to install, build, test, lint and run it, exactly as they are run here; how the code is laid out; the conventions the code already follows that an agent would otherwise get wrong; anything that must not be touched.",
  "Only what you found in the folder — nothing guessed, no general advice. If a CLAUDE.md exists, do not copy it: say in AGENTS.md what it does not. End by saying what you wrote.",
].join("\n");

/** The prompt /review sends. */
export const REVIEW_PROMPT = [
  "Review what is changed in this folder and not committed: `git status --short`, `git diff HEAD`, and the new files git does not track yet.",
  "Read enough of the code around each change to judge it. Report what you find, most serious first: bugs and wrong behaviour, then what breaks the folder's own rules (AGENTS.md, CLAUDE.md), then missing tests, then what could be simpler. For each: the file and line, what is wrong, and how you would fix it.",
  "Change nothing — this is a review. If nothing is changed, say so.",
].join("\n");

/** Whether a message is a way out of the session: /quit, or the bare
 *  word exit or quit on its own, as Claude Code takes them (owner, 20 Nov
 *  2026). Only the whole message: "exit the loop early" is a message. */
export function isLeave(/** @type {string | null} */ line) {
  if (line === null) return true;
  // /quit, or exit or quit typed alone (FOL-263: /exit went; the word stays).
  return /^(\/quit|exit|quit)$/i.test(line.trim());
}

/** A line that is a /command: "/name" then, after a space, its words — as the prompt's dispatcher reads one.
 *  "/Users/x/a.ts fix this" is a message (a path, no space after the name), and so is "\/…". */
export const COMMAND_LINE = /^(\/[\w:?-]*)(?:\s+([\s\S]*))?$/;

/**
 * What a /command typed while a turn runs does (FOL-380) — this is the one list. It is never sent to the agent:
 * - "beside": it runs now, beside the turn. Only what reads and shows (/help, /status, /sessions but send, /queue,
 *   /todos and /goal alone), a setting of your own screen (/status tips, /theme line|jobs), or a setting typed in full
 *   (/model <model>, /model effort|thinking <value>, /theme <value>, /permissions bypass|strict|relaxed|cloud ask|bypass). Nothing here asks a question, opens a list, changes what the running turn reads (the
 *   approval for a web call reads /where web: it waits), or runs git over the folder — a blocked event loop
 *   starves the sandbox's proxy, so /diff, /where and /status context wait (Codex).
 * - "after": held in the session's queue and run as typed once the turn has finished, like a queued message
 *   (Tab on an empty line takes it back, /queue rm|clear drops it; a turn that stops or fails puts it on the line).
 *   That is every command that changes the conversation, the session or the agent's file (/model, /compact,
 *   /undo, /resume, /where, /todos add, /goal <goal>, /quit, …), opens a list, or starts a turn
 *   (/plan, /review, the folder's own commands and skills).
 * A name that is no command is "beside": it gets the same "not a command" answer as when no turn runs.
 * null: not a command at all — a message.
 * @param {string} line
 * @param {(name: string) => boolean} known whether "/name" is a command of this session (foldrun code's or the folder's)
 * @returns {"beside" | "after" | null}
 */
export function commandDuringTurn(line, known) {
  const m = COMMAND_LINE.exec(String(line).trim());
  if (!m) return null;
  const name = /** @type {string} */ (m[1]).toLowerCase();
  const rest = (m[2] ?? "").trim();
  if (!known(name)) return "beside";
  if (name === "/status") return /^context\b/i.test(rest) ? "after" : "beside";
  // /sessions send writes to another session: it waits, as a message would (Codex).
  // /sessions trust <id> asks the person to confirm a sign-in: never beside a turn's own questions (FOL-345, Codex).
  if (name === "/sessions") return /^(?:send(?:\s|$)|trust\s+\S)/i.test(rest) ? "after" : "beside";
  if (["/help", "/queue"].includes(name)) return "beside";
  if ((name === "/todos" || name === "/goal") && !rest) return "beside";
  // Settings typed in full run now, as Claude Code's do (owner, 6 Dec 2026: "the commands should work not waiting
  // for prompt like claude code"): none asks a question or opens a list. /model <model> writes the agent's file,
  // which the next turn reads; effort and thinking are the session's own, and /theme <word> too; /permissions bypass|strict|relaxed
  // and cloud ask|bypass are read at each tool call, so they hold from the next one. Typed alone they open a list,
  // and /model second and the rest of /permissions (sandbox off asks first) wait for the turn's end.
  if (name === "/model") {
    const [w0 = "", w1 = ""] = rest.toLowerCase().split(/\s+/);
    if (["effort", "thinking"].includes(w0)) return w1 ? "beside" : "after";
    return w0 && w0 !== "second" ? "beside" : "after";
  }
  // /theme band and /theme accent alone open a list of colours: they wait, as /theme alone does (Codex).
  if (name === "/theme") return rest.trim() && !/^(?:band|accent)$/i.test(rest.trim()) ? "beside" : "after";
  if (name === "/permissions") return /^(?:bypass|strict|relaxed|cloud\s+(?:ask|bypass))$/i.test(rest) ? "beside" : "after";
  return "after";
}

/** The tips under the commands. */
export const CODE_TIPS = [
  "/           type it and the commands show under the line: ↑ ↓ choose, Tab completes, Enter runs",
  "!<command>  run it in the folder; its output goes with your next message",
  "@<path>     Tab completes a file of the folder, to point the agent at it",
  "\\ at the end of a line goes on to the next; a paste of many lines is one message",
  "↑ ↓         what you typed before, in this folder and others",
  "Ctrl-R      search what you typed before (Ctrl-R again: older; Enter: put it on the line)",
  "Ctrl-V      at the prompt, paste an image from the clipboard (Alt-V on Windows and WSL, where the terminal keeps Ctrl-V); a file dropped on the terminal, or its path pasted, works too",
  "typing while a turn runs: the line under \"working\" shows it; Enter or Tab queues it to be sent when the turn has finished (/queue); a /command is never sent: it runs beside the turn (/status, /help …), or after it when it changes the session; / and @ open the same lists as the prompt",
];

/**
 * The list a command opens when it is typed alone (FOL-259, owner: "all on
 * and off and / command options to be like the model changing"). Each
 * choice is the line it stands for: choosing it runs that line, so the
 * typed form and the list are one command. A choice with `ask` asks for
 * the rest of the line first (its name ends in "…"). `start` is where the
 * cursor begins — what the command typed alone did before, so Enter at
 * once changes nothing; `tick` marks the value it has now.
 * `st` is what the session has now; a list it needs and lacks is empty.
 * @param {string} name
 * @param {{ thinking?: boolean, localOnly?: boolean, mode?: string, sandboxOff?: boolean, strict?: boolean,
 *   past?: Array<{ said: string, at?: string, onlyThere?: boolean, lastStatus?: string }>, turns?: Array<{ turn: number, label: string }>,
 *   todos?: Array<{ content: string, status?: string }>, queue?: string[], mcp?: Array<{ name: string, state: string, source?: string }>,
 *   explained?: boolean, tips?: boolean, compact?: boolean, repo?: boolean, line?: boolean, box?: boolean, patch?: string, effort?: string, auto?: boolean, update?: string }} st
 * @returns {{ title: string, subtitle: string, choices: Array<{ v: string, name: string, note: string, ask?: string, optional?: boolean, path?: boolean }>, tick: string | null, start: string, numbered?: boolean, search?: { prefix: string, name: string, note: string, hint: string } } | null}
 */

/** @typedef {"local-only" | "local" | "cloud"} WhereChoice */

/**
 * The three ways to work (FOL-263): the start question's answers and /where's list. Outside a git
 * repository the two that use the cloud say they need it (FOL-274). Plain words (FOL-271).
 * @param {boolean} repo
 * @returns {Array<{ v: WhereChoice, name: string, note: string }>}
 */
export function whereChoices(repo) {
  const git = "needs git — offered when you pick it";
  return [
    { v: "local-only", name: "This computer only", note: "the agent sends nothing to the cloud (/where send does, when you ask)" },
    { v: "local", name: "This computer, agents in the cloud", note: repo ? "your files stay here; heavy jobs go to the cloud as cloud jobs" : git },
    { v: "cloud", name: "The cloud", note: repo ? "works on a copy there; you apply what comes back" : git },
  ];
}

/** /where's typed word for each way to work. */
export const WHERE_WORD = /** @type {const} */ ({ "local-only": "local", local: "local+cloud", cloud: "cloud" });

/** The named colours /theme's lists offer, as ACCENT_NAMES has them (purple is violet's other name, listed once). */
export const THEME_COLOURS = Object.keys(ACCENT_NAMES).filter((n) => n !== "purple");

/**
 * Whether /theme's sample fits under a list on this screen (Codex): the list's own rows (title, subtitle, search line,
 * blank lines and the hint: `fixed`) and at least three of its choices (all, when fewer) must stay, or the frame
 * scrolls and the redraw cannot go back up over it. Too short: the list without the sample.
 * @param {number} screenRows @param {number} fixed @param {number} sample @param {number} choices @param {number} [columns]
 */
export function sampleFits(screenRows, fixed, sample, choices, columns = 80) {
  // Narrower than 40 columns the reply's rows would wrap past what is counted (formatAnswer keeps 20 cells): none (Codex).
  return columns >= 40 && screenRows - fixed - sample >= Math.min(3, choices);
}

/** A band kept as #rrggbb, by its name when it is one of THEME_COLOURS' (so the list ticks it), else as kept. */
export function themeColourName(/** @type {string} */ hex) {
  const h = String(hex).toLowerCase();
  return THEME_COLOURS.find((n) => `#${ACCENT_NAMES[/** @type {keyof typeof ACCENT_NAMES} */ (n)].map((v) => v.toString(16).padStart(2, "0")).join("")}` === h) ?? h;
}

/**
 * @typedef {{ theme: "auto" | "dark" | "light", band: [number, number, number] | null, accent: [number, number, number] | "mono", line: boolean, box: boolean, jobs: boolean, bell: boolean }} ThemeLook
 */

/**
 * How koder would look and sound with one of /theme's lines (owner, 9 Dec 2026: browsing the list shows each change
 * on a sample before anything is kept): `now` with that one change, and a note on what it does. Pure: it reads and
 * writes nothing, so moving through the list can never keep a choice — only Enter runs the line. A line that is no
 * change (Band colour…, Other…) shows how things stand.
 * @param {string} line a choice of /theme's lists, e.g. "/theme dark", "/theme accent teal", "/theme bell off"
 * @param {ThemeLook} now
 * @returns {{ look: ThemeLook, note: string }}
 */
export function themeLook(line, now) {
  const [, word = "", arg = ""] = String(line).trim().toLowerCase().split(/\s+/);
  const look = { ...now };
  if (word === "auto" || word === "dark" || word === "light") {
    // A band of the person's own stays over the theme (displayChoice says so too): the sample shows it, and says so (Codex).
    const own = now.band ? ` — your band #${now.band.map((v) => v.toString(16).padStart(2, "0")).join("")} stays over it until /theme band off` : "";
    return { look: { ...look, theme: word }, note: `${word === "auto" ? "the band follows the terminal (COLORFGBG)" : `a ${word} band behind your messages`}${own}` };
  }
  if (word === "band") {
    if (!arg) return { look, note: "the band as it is now" };
    if (arg === "off") return { look: { ...look, band: null }, note: "the theme's own grey behind your messages" };
    const rgb = accentColour(arg);
    return Array.isArray(rgb) ? { look: { ...look, band: rgb }, note: `${arg} behind your messages` } : { look, note: "the band as it is now" };
  }
  if (word === "accent") {
    const a = arg ? accentColour(arg) : null;
    return a ? { look: { ...look, accent: a }, note: a === "mono" ? "black and white: the terminal's own text" : `${arg}: the mark on your messages and foldrun code's words` } : { look, note: "the accent as it is now" };
  }
  const on = arg === "on";
  if (word === "line" && arg) return { look: { ...look, line: on }, note: on ? "the status line under the prompt: the conversation, model, its size, the cache and the cost" : "no status line under the prompt" };
  // The box falls back to the status line only while that is on (statusRows): said as it will be (Codex).
  if (word === "box" && arg) return { look: { ...look, box: on }, note: on ? `the session box under the prompt; under 60 columns ${now.line ? "the status line shows instead (none under 23)" : "nothing (the status line is off)"}` : now.line ? "the status line under the prompt instead of the box" : "nothing under the prompt: the status line is off too (/theme line on)" };
  if (word === "jobs" && arg) return { look: { ...look, jobs: on }, note: on ? "a row for each background command under the working line" : "command rows hidden; agent rows still show" };
  // The bell is only said: it never rings while the list is open.
  if (word === "bell" && arg) return { look: { ...look, bell: on }, note: on ? "the terminal's bell when foldrun code needs you (it does not ring while you choose)" : "no bell when foldrun code needs you" };
  return { look, note: "" };
}

export function commandMenu(name, st) {
  const clip = (/** @type {string} */ x) => String(x).replace(/\s+/g, " ").trim().slice(0, 60);
  switch (name) {
    case "/model":
      // The model, how hard it thinks, and whether its thinking shows: one command (FOL-263, owner).
      return {
        title: "The model",
        subtitle: "/model <model> · effort <level> · second <provider/model> · thinking on|off types it straight away",
        choices: [
          { v: "/model", name: "Model…", note: "Claude families and the catalogue models available here" },
          { v: "/model effort", name: "How hard it thinks…", note: st.effort ? `now ${st.effort === "default" ? "the model's own" : st.effort}` : "low to max, or the model's own" },
          { v: st.thinking === true ? "/model thinking off" : "/model thinking on", name: st.thinking === true ? "Hide thinking summary" : "Show thinking summary", note: st.thinking === true ? "replies only" : "a summary, in teal italics, above each reply" },
          { v: "/model second", name: "A second opinion…", note: "another provider's model debates and reviews code when the agent asks" },
        ],
        tick: null,
        start: "/model",
      };
    case "/theme": {
      // How koder looks and sounds, a command of its own (owner, 9 Dec 2026): /model is the model and its settings.
      // Each row is the line it stands for; moving over one shows it on a sample message and reply (themeLook), and
      // only Enter keeps it. The theme in use is ticked, and the cursor starts on it.
      const theme = ["dark", "light"].includes(st.theme) ? st.theme : "auto";
      return {
        title: "How foldrun code looks and sounds",
        subtitle: "/theme auto|dark|light · band <colour>|off · accent <colour>|mono · line|box|jobs|bell on|off types it straight away",
        choices: [
          { v: "/theme auto", name: "Auto", note: "the band behind your messages follows the terminal" },
          { v: "/theme dark", name: "Dark", note: "a dark band behind your messages" },
          { v: "/theme light", name: "Light", note: "a light band behind your messages" },
          { v: "/theme band", name: "Band colour…", note: st.band ? `now ${st.band}` : "any colour behind your messages, or the theme's grey" },
          { v: "/theme accent", name: "Accent…", note: st.accent && st.accent !== "mono" ? `now ${st.accent}` : "foldrun code's one colour; now mono (black and white)" },
          { v: st.line === false ? "/theme line on" : "/theme line off", name: st.line === false ? "Status line on" : "Status line off", note: "the line under the prompt" },
          { v: st.box === false ? "/theme box on" : "/theme box off", name: st.box === false ? "Session box on" : "Session box off", note: st.line === false ? "under the prompt; on a terminal under 60 columns nothing (the status line is off)" : "under the prompt; under 60 columns the status line instead (none under 23)" },
          { v: st.jobs === false ? "/theme jobs on" : "/theme jobs off", name: st.jobs === false ? "Job rows on" : "Job rows off", note: "a row per background command; off hides command rows, not agent rows" },
          { v: st.bell === false ? "/theme bell on" : "/theme bell off", name: st.bell === false ? "Sound on" : "Sound off", note: "the terminal's bell when foldrun code needs you" },
        ],
        tick: `/theme ${theme}`,
        start: `/theme ${theme}`,
        // No numbers: a digit would keep a row without showing it first, and nothing is kept before Enter (Codex).
        numbered: false,
      };
    }
    case "/theme band":
    case "/theme accent": {
      // A colour from a list, each shown on the sample as the cursor moves; Other… asks for #rrggbb.
      const band = name === "/theme band";
      const now = band ? (st.band ? themeColourName(st.band) : "off") : (st.accent ?? "mono");
      const word = band ? "band" : "accent";
      // A colour of the person's own (#rrggbb) is a row too, first, so Enter on it keeps it (Codex).
      const own = now !== "off" && now !== "mono" && !THEME_COLOURS.includes(now) ? [{ v: `/theme ${word} ${now}`, name: now, note: "yours, in use" }] : [];
      return {
        title: band ? "The band behind your messages" : "foldrun code's accent",
        subtitle: band ? "/theme band <colour>|off types it straight away" : "/theme accent <colour>|mono types it straight away",
        choices: [
          band ? { v: "/theme band off", name: "The theme's grey", note: "dark or light, as /theme says" } : { v: "/theme accent mono", name: "Mono", note: "black and white, the default" },
          ...own,
          ...THEME_COLOURS.map((n) => ({ v: `/theme ${band ? "band" : "accent"} ${n}`, name: n[0].toUpperCase() + n.slice(1), note: "" })),
          { v: `/theme ${band ? "band" : "accent"} `, name: "Other…", note: "any colour, as #rrggbb", ask: "#rrggbb" },
        ],
        tick: `/theme ${band ? "band" : "accent"} ${now}`,
        start: `/theme ${band ? "band" : "accent"} ${now}`,
        // More than nine rows: no numbers, so a 1 typed towards 10 never picks the first row (Codex).
        numbered: false,
      };
    }
    case "/setup":
      // What the agent reads and reaches here: one command (FOL-263; owner's yes to /setup, 24 Nov 2026).
      return {
        title: "What the agent reads and reaches",
        subtitle: "/setup instructions · skills · agents · mcp · hooks · dirs <path> · check types it straight away",
        choices: [
          { v: "/setup instructions", name: "Instructions", note: "the files it reads here (AGENTS.md, CLAUDE.md)" },
          { v: "/setup skills", name: "Skills", note: "the ones this folder holds — /<skill> uses one" },
          { v: "/setup skills import ", name: "Import a skill…", note: "from a folder, a .skill, Claude Code or Codex — reviewed, then installed on your yes", ask: "a folder, a .skill, claude: or codex: (alone lists them)", quote: true },
          { v: "/setup agents", name: "Sub-agents", note: "the agents it can hand a job to" },
          { v: "/setup mcp", name: "MCP servers", note: "start, stop, add or remove one" },
          { v: "/setup hooks", name: "Hooks", note: "your commands before and after tool calls, on a message, at the end of a reply" },
          { v: "/setup dirs", name: "Extra folders", note: "folders it may read without asking" },
          { v: "/setup dirs ", name: "Add a folder…", note: "for this session; changes there are still asked", ask: "the folder" },
          { v: "/setup check", name: "Check setup", note: "node, git, the folder, your sign-in, the project" },
        ],
        tick: null,
        start: "/setup instructions",
      };
    case "/help":
      // /help is a list too (owner, 24 Nov 2026): every command, by group; the one picked runs (or opens its own list).
      return {
        title: "Commands",
        subtitle: "pick one to run it — one that needs words asks for them",
        choices: CODE_GROUPS.flatMap((g) => g.commands.map(([c, d]) => {
          const [cmd = "", ...words] = String(c).split(" ");
          const needs = /^</.test(words[0] ?? "");
          return { v: needs ? `${cmd} ` : cmd, name: `${cmd}${needs ? "…" : ""}`, note: `${g.group} · ${clip(String(d).split(/ — |: /)[0] ?? "")}`, ...(needs ? { ask: String(words.join(" ")).replace(/[<>]/g, "") } : {}) };
        })),
        tick: null,
        start: "/where",
      };
    case "/update":
      // foldrun itself: update, check, auto-update, start again — one command (owner, 26 Nov 2026, FOL-335; /restart merged in).
      return {
        title: "Update foldrun",
        subtitle: "/update now · check · auto on|off · restart types it straight away",
        choices: [
          { v: "/update now", name: st.update ? `Update to ${st.update}` : "Update to the latest", note: "a new major too — then this conversation starts again on it" },
          { v: "/update check", name: "Check for a new release", note: "only asks npm; nothing is installed" },
          st.auto === false
            ? { v: "/update auto on", name: "Turn auto-update on", note: "now off · once a day, every new release installs itself, a new major too" }
            : { v: "/update auto off", name: "Turn auto-update off", note: "now on · nothing installs by itself; /update now when you want it" },
          { v: "/update restart", name: "Start again", note: "the same conversation, on the foldrun installed now" },
        ],
        tick: null,
        start: "/update now",
      };
    case "/where": {
      // The three ways to work and one task sent to the cloud (FOL-263): one command, one list.
      const now = /** @type {WhereChoice} */ (st.mode === "cloud" ? "cloud" : st.localOnly === true ? "local-only" : "local");
      const tick = `/where ${WHERE_WORD[now]}`;
      return {
        title: "Where should this session work?",
        subtitle: "/where local · local+cloud · cloud · send <task> · web here|cloud types it straight away",
        choices: [
          ...whereChoices(st.repo !== false).map((x) => ({ v: `/where ${WHERE_WORD[x.v]}`, name: x.name, note: x.note })),
          st.web === "here"
            ? { v: "/where web cloud", name: "The web in the cloud", note: "search, fetch and extract on foldrun's servers, browse in a fresh cloud browser (the default)" }
            : { v: "/where web here", name: "The web on this computer", note: "search and fetch from your connection, browse in your Chrome window (now: in the cloud)" },
          { v: "/where send ", name: "Send one task to the cloud…", note: st.repo !== false ? "it runs on a copy there; you stay where you are" : "needs git — offered when you pick it", ask: "the task" },
        ],
        tick,
        start: tick,
      };
    }
    case "/permissions":
      return {
        title: "What the agent may do without asking",
        subtitle: "/permissions strict · relaxed · bypass · web ask|bypass · cloud ask|bypass · sandbox on|off · resources · rm <n> · reset types it straight away",
        choices: [
          { v: "/permissions ", name: "Show them", note: "what is allowed ahead, and the rules kept for this folder" },
          { v: "/permissions relaxed", name: "Relaxed", note: "commands that only look are not asked" },
          { v: "/permissions strict", name: "Strict", note: "every command is asked, even one that only looks" },
          // Owner, 25 Nov 2026 (FOL-308): nothing asked, for this session only.
          { v: "/permissions bypass", name: "Bypass", note: "nothing is asked, outside the sandbox too — kept for next sessions" },
          { v: "/permissions rm ", name: "Remove a rule…", note: "by its number in the list", ask: "the rule's number" },
          { v: "/permissions reset", name: "Forget this session's yeses", note: "every change, command and send is asked again" },
          // The sandbox is one of the things the agent may or may not do (FOL-263: /sandbox went into /permissions).
          { v: "/permissions sandbox", name: "The sandbox", note: "what it holds and the sites its commands may reach" },
          { v: st.sandboxOff === true ? "/permissions sandbox on" : "/permissions sandbox off", name: st.sandboxOff === true ? "Sandbox on" : "Sandbox off", note: st.sandboxOff === true ? "commands run inside it again" : "commands run as you; each asked first" },
          // CPU and memory on this computer (FOL-240; owner, 25 Nov 2026: here, not a new command).
          { v: "/permissions resources", name: "CPU and memory", note: "what this computer allows foldrun, and what is in force" },
          { v: "/permissions sandbox allow ", name: "Allow a site…", note: "for this session", ask: "the site (example.com)" },
          { v: "/permissions sandbox deny ", name: "Take a site away…", note: "for this session", ask: "the site" },
          // Web calls (FOL-383; owner, 26 Nov 2026): unasked by default, asked on request.
          st.webAsk === true
            ? { v: "/permissions web bypass", name: "Web calls without asking", note: "search, fetch and cloud browse run unasked (the default)" }
            : { v: "/permissions web ask", name: "Ask before web calls", note: st.web === "here" ? "each search, fetch and browse is asked first" : "a cloud browse is asked first; search, fetch and extract in the cloud cannot be (/where web here)" },
          // Starting cloud jobs (FOL-382; owner, 26 Nov 2026): unasked by default, asked on request. Last, so the rows before keep their numbers.
          st.cloudAsk === true
            ? { v: "/permissions cloud bypass", name: "Cloud jobs without asking", note: "they start unasked (the default); a job's changes are still asked" }
            : { v: "/permissions cloud ask", name: "Ask before cloud jobs", note: "each call is asked first; a job's changes are asked either way" },
          // Model steps per turn (owner, 27 Nov 2026): no limit by default, set here. Last, as cloud's was.
          { v: "/permissions steps ", name: "Steps per turn…", note: st.turnSteps ? `asks after ${st.turnSteps} tool steps in a row (a script stops there); off takes it away` : "no limit; a number asks after that many tool steps in a row", ask: "a number of steps, or off" },
          // Each command's limits (1 Dec 2026): how long one may run, whether one may go to the background. Last, as steps' was.
          { v: "/permissions commands ", name: "Command limits…", note: `${st.commands?.maxMs ? `up to ${commandTimeSaid(st.commands.maxMs)}` : "up to 10 min (the default)"} a command; background ${st.commands?.background === false ? "off" : "allowed"}`, ask: "time 30m · time default · background off · background on" },
        ],
        tick: st.bypass === true ? "/permissions bypass" : st.strict === true ? "/permissions strict" : "/permissions relaxed",
        start: "/permissions ",
      };
    case "/status":
      // One command for what the session is, has spent and holds (FOL-263: /cost, /usage, /context went in).
      return {
        title: "This session",
        subtitle: "/status cost · explain · usage · context · tips on|off · compact on|off · attribution on|off · recap on|off types it straight away (how foldrun code looks and sounds is /theme)",
        choices: [
          { v: "/status", name: "The session", note: "turns, model, where it works, the organization" },
          { v: "/status cost", name: "What it spent", note: "turns here and in the cloud" },
          { v: "/status explain", name: "Where it went", note: "row by row: model calls, tokens, the cache, the hints given" },
          { v: "/status usage", name: "Plan and credit", note: "your foldrun plan and what is left" },
          { v: "/status context", name: "What fills the context", note: "instructions, skills, the conversation" },
          { v: st.tips === false ? "/status tips on" : "/status tips off", name: st.tips === false ? "Token hints on" : "Token hints off", note: "a line before a turn that re-reads the conversation" },
          { v: st.compact === false ? "/status compact on" : "/status compact off", name: st.compact === false ? "Idle compact on" : "Idle compact off", note: "summarise a long conversation before its cache expires, while you are away" },
          { v: st.attribution === false ? "/status attribution on" : "/status attribution off", name: st.attribution === false ? "foldrun code's mark on" : "foldrun code's mark off", note: "Co-Authored-By: foldrun on commits, a foldrun line on pull requests and issues" },
          { v: st.recap === false ? "/status recap on" : "/status recap off", name: st.recap === false ? "Recap on" : "Recap off", note: "where it stood, when you come back to a conversation" },
        ],
        tick: null,
        start: "/status",
      };
    case "/sessions":
      return {
        title: "Other sessions of this project",
        subtitle: "/sessions send <id> <text> · read types it straight away",
        choices: [
          { v: "/sessions list", name: "List them", note: "this session's id and the others on this computer" },
          { v: "/sessions jobs", name: "Cloud jobs", note: "this session's cloud jobs: run id, state, age, last event, kept patches" },
          { v: "/sessions send ", name: "Send a message…", note: "it waits until that session's person sends their next message", ask: "<id> <text>" },
          { v: "/sessions read", name: "Read what they sent", note: "messages other sessions sent this one" },
          { v: "/sessions trust ", name: "Trust a session…", note: "its messages come in without asking, and get the answer back", ask: "<id>" },
          { v: "/sessions trust", name: "Trusted sessions", note: "the ones trusted in this conversation (/sessions untrust <id> ends one)" },
          { v: "/sessions share ", name: "Share this project's session…", note: "invites them as an editor if needed, and prints the line they paste to join", ask: "<email>" },
          { v: "/sessions join ", name: "Join a shared session…", note: "paste the line someone shared with you", ask: "<organization>/<project>" },
          { v: "/sessions shared", name: "Open the shared session", note: "everyone in the project sees every turn; what you type there is a turn" },
        ],
        tick: null,
        start: "/sessions list",
      };
    case "/export":
      return {
        title: "Take the conversation out",
        subtitle: "/export copy · /export <file> · /export --thinking <file> types it straight away",
        choices: [
          { v: "/export copy", name: "Copy the last reply", note: "to the clipboard" },
          { v: "/export ", name: "Save to a file…", note: "every message and reply", ask: "the file (Enter alone: a name is chosen)", optional: true, path: true },
          { v: "/export --thinking ", name: "Save with the thinking…", note: "and the thinking summaries /model thinking showed", ask: "the file", path: true },
        ],
        tick: null,
        start: "/export copy",
      };
    case "/setup mcp": {
      // Only what an action can reach: a server hidden by one of yours, or one that cannot start, is in the list alone (Codex).
      const servers = (st.mcp ?? []).filter((x) => x.state !== "hidden" && x.state !== "problem");
      return {
        title: "MCP servers",
        subtitle: "/setup mcp on|off|restart|tools|forget|login|logout <name> · add · rm types it straight away",
        choices: [
          { v: "/setup mcp ", name: "List them", note: "every server, whether it runs, its tools" },
          ...servers.flatMap((x) => [
            { v: `/setup mcp ${x.state === "on" ? "off" : "on"} ${x.name}`, name: `${x.state === "on" ? "Stop" : "Start"} ${clip(x.name)}`, note: x.state === "on" ? "running now" : x.state === "waiting" ? "waits for your yes" : "not running" },
            ...(x.state === "on" ? [{ v: `/setup mcp tools ${x.name}`, name: `Tools of ${clip(x.name)}`, note: "what it offers the agent" }, { v: `/setup mcp restart ${x.name}`, name: `Restart ${clip(x.name)}`, note: "stop it and start it again" }] : []),
            // A server at a web address with your yes may sign in with OAuth (FOL-696).
            ...(x.remote && x.state !== "waiting" ? [x.signedIn ? { v: `/setup mcp logout ${x.name}`, name: `Sign out of ${clip(x.name)}`, note: "its token is deleted on this computer" } : { v: `/setup mcp login ${x.name}`, name: `Sign in to ${clip(x.name)}`, note: "in your browser, with OAuth" }] : []),
          ]),
          { v: "/setup mcp add ", name: "Add a server…", note: "<name> -- <program> [args…], or <name> <https address>", ask: "<name> -- <program> [args…], or <name> <https address>" },
          // Removed from the file it is written in: the folder's .mcp.json takes --project (Codex).
          ...servers.map((x) => ({ v: `/setup mcp rm ${x.name}${x.source === "project" ? " --project" : ""}`, name: `Remove ${clip(x.name)}`, note: x.source === "project" ? "from this folder's .mcp.json" : "from your own mcp.json" })),
          ...(servers.length ? [{ v: "/setup mcp forget ", name: "Take back a yes…", note: "it is asked about again before it starts", ask: "the server's name" }] : []),
        ],
        tick: null,
        start: "/setup mcp ",
      };
    }
    case "/resume": {
      const past = (st.past ?? []).slice(0, 20);
      // Typed in the list: the conversations whose name or date holds the words, under a search of what was said in them (owner, 28 Nov 2026).
      const search = { prefix: "/resume find ", name: "Search what was said:", note: "messages, answers and tool output kept here", hint: "type to search the conversations" };
      // None kept here: New and Find stay (Find reads its own index), the cursor on Find so Enter clears nothing (Codex).
      if (!past.length) {
        return {
          title: "Conversations of this folder",
          subtitle: "none kept yet · /resume new · find <words> types it straight away",
          choices: [
            { v: "/resume find ", name: "Find one…", note: "by what was said in it", ask: "the words" },
            { v: "/resume new", name: "New conversation", note: "the agent forgets the earlier turns" },
          ],
          tick: null,
          start: "/resume find ",
          search,
        };
      }
      return {
        title: "Conversations of this folder",
        subtitle: "this one is kept in its place · /resume <number> · new · find <words> types it straight away",
        choices: [
          { v: "/resume new", name: "New conversation", note: "the agent forgets the earlier turns" },
          { v: "/resume find ", name: "Find one…", note: "by what was said in it", ask: "the words" },
          { v: "/resume ", name: "List them", note: "the twenty newest, numbered" },
          ...past.map((e, i) => ({ v: `/resume ${i + 1}`, name: `${i + 1}. ${clip(e.said)}`, note: `${String(e.at ?? "").slice(0, 16).replace("T", " ")}${e.onlyThere ? " · in the cloud" : ""}${e.lastStatus ? ` · last turn ${e.lastStatus}` : ""}` })),
        ],
        tick: null,
        start: "/resume ",
        search,
        // The rows carry the conversation's own number (what /resume <n> takes): no position number in front of it.
        numbered: false,
      };
    }
    case "/undo": {
      // Everything that can be taken back, newest first (FOL-263: /rewind went into /undo).
      const turns = (st.turns ?? []).slice().reverse();
      if (!turns.length && !st.patch) return null;
      return {
        title: "Take back changes",
        subtitle: "newest first · /undo patch · /undo <turn> types it straight away",
        choices: [
          ...(st.patch ? [{ v: "/undo patch", name: "The last patch from the cloud", note: clip(st.patch) }] : []),
          ...turns.map((x) => ({ v: `/undo ${x.turn}`, name: `Turn ${x.turn} and after`, note: clip(x.label) })),
          ...(turns.length ? [{ v: "/undo list", name: "List the turns", note: "each turn and the files it changed" }] : []),
        ],
        tick: null,
        start: st.patch ? "/undo patch" : `/undo ${turns[0]?.turn}`,
      };
    }
    case "/todos": {
      const list = st.todos ?? [];
      return {
        title: "The todo list",
        subtitle: "/todos add <step> · done <n> · rm <n> · clear types it straight away",
        choices: [
          { v: "/todos ", name: "Show it", note: list.length ? `${list.length} step${list.length === 1 ? "" : "s"}` : "none yet" },
          { v: "/todos add ", name: "Add a step…", note: "at the end", ask: "the step" },
          ...list.flatMap((x, i) => (x.status === "completed" ? [] : [{ v: `/todos done ${i + 1}`, name: `Done: ${clip(x.content)}`, note: `step ${i + 1}` }])),
          ...(list.length ? [{ v: "/todos rm ", name: "Remove a step…", note: "by its number", ask: "the step's number" }, { v: "/todos clear", name: "Clear the list", note: "every step goes" }] : []),
        ],
        tick: null,
        start: "/todos ",
      };
    }
    default:
      return null;
  }
}

/** The commands that open a list when typed alone (FOL-259), as /help marks them. */
export const MENU_COMMANDS = ["/where", "/model", "/permissions", "/setup", "/undo", "/resume", "/export", "/todos", "/status", "/sessions", "/help", "/update", "/theme"];

/** @param {{ steers?: boolean, extra?: Array<{ name: string, hint?: string, desc: string }> }} [o] steers: Enter sends into a running turn (foldrun's own loop, FOL-213); extra: the folder's own commands and skills. */
/**
 * @param {{ steers?: boolean, extra?: Array<{ name: string, hint?: string, desc: string }>, paint?: { name?: (s: string) => string, desc?: (s: string) => string, head?: (s: string) => string } }} [o]
 *   `paint`: how a terminal draws each part (owner, 2 Dec 2026: the command list was all dim); the words are the same without it.
 */
export function helpText({ steers = false, extra = [], paint = {} } = {}) {
  const id = (/** @type {string} */ x) => x;
  const pn = paint.name ?? id;
  const pd = paint.desc ?? id;
  const ph = paint.head ?? id;
  const own = extra.map((x) => [`${x.name}${x.hint ? ` ${x.hint}` : ""}`, x.desc]);
  const w = Math.min(30, Math.max(...[...CODE_COMMANDS, ...own].map(([c]) => c.length)));
  const tips = steers ? CODE_TIPS.map((t) => (t.startsWith("typing while a turn runs") ? "typing while a turn runs: Enter sends it into the turn — the agent reads it after what it is doing now; Tab queues it as a message of its own for after the turn (/queue); a /command is never sent: it runs beside the turn (/status, /help …), or after it when it changes the session; / and @ open the same lists as the prompt" : t)) : CODE_TIPS;
  const rows = (/** @type {string[][]} */ list) => list.map(([c, d]) => `${pn(c.padEnd(w))}  ${pd(d)}`);
  const mark = (/** @type {string} */ c) => (MENU_COMMANDS.includes(String(c).split(" ")[0] ?? "") ? `▸ ${c}` : `  ${c}`);
  // In groups, by what the person is doing (FOL-263).
  const groups = CODE_GROUPS.flatMap((g) => ["", ph(g.group), ...rows(g.commands.map(([c, d]) => [mark(c), d]))]);
  return [pd("typed alone, a command marked ▸ opens a list to choose from (↑↓, Enter); typed with its words, it runs straight away"), ...groups, ...(own.length ? ["", ph("this folder's own:"), ...rows(own)] : []), "", ...tips.map(pd)].join("\n");
}

// ------------------------------------------------------------- history

const HISTORY_MAX = 500;

/** What was typed before, newest first, as readline wants it. */
export function readHistory(file) {
  try {
    // readline draws these unguarded (↑): a line holding a control
    // character is dropped, never shown.
    const lines = fs.readFileSync(file, "utf8").split("\n").filter((l) => l && !/[\x00-\x1f\x7f-\x9f]/.test(l));
    return lines.slice(-HISTORY_MAX).reverse();
  } catch {
    return [];
  }
}

/** Adds one entry (a multi-line one on one line), private to the person. */
export function appendHistory(file, entry) {
  const one = String(entry).replace(/\s*\n\s*/g, " ").trim();
  if (!one) return;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const old = (() => {
      try {
        return fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
      } catch {
        return [];
      }
    })();
    const next = [...old.filter((l) => l !== one), one].slice(-HISTORY_MAX);
    writePrivate(file, `${next.join("\n")}\n`);
  } catch {
    /* a history that cannot be kept is not worth stopping for */
  }
}

/**
 * A file only its owner reads, written whole: a fresh private file renamed
 * over the old one — never readable in between, and a link planted at the
 * path is replaced, not followed (Codex).
 */
export function writePrivate(/** @type {string} */ file, /** @type {string} */ text) {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmp, text, { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

// ------------------------------------------------------------ completion

/** The folder's files as git sees them (tracked and untracked, not ignored). */
export function folderFiles(dir) {
  const r = spawnSync("git", ["-C", dir, "ls-files", "--cached", "--others", "--exclude-standard", "-z"], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  if (r.status !== 0) return [];
  // A name with a control character in it is never offered: readline would
  // print it to the terminal as it is (Codex).
  return [...new Set(String(r.stdout).split("\0").filter((f) => f && !/[\x00-\x1f\x7f-\x9f]/.test(f)))].sort();
}

/**
 * readline's completer: /commands at the start of the line, @paths
 * anywhere. Returns [candidates, the part being completed].
 * @param {() => string[]} files
 * @param {() => string[]} [extra] the folder's own commands and skills, as /names
 */
export function codeCompleter(files, extra = () => /** @type {string[]} */ ([])) {
  return (line) => {
    if (/^\/\S*$/.test(line)) {
      const names = [...CODE_COMMANDS.map(([c]) => c.split(" ")[0]), ...extra()];
      const hits = names.filter((n) => n.startsWith(line));
      return [hits.length ? hits : names, line];
    }
    const m = /(?:^|\s)@([^\s]*)$/.exec(line);
    if (m) {
      const part = m[1];
      const all = files();
      // Files under the part, and the folders on the way to them: Tab twice
      // walks down a tree instead of listing it all.
      const hits = new Set();
      for (const f of all) {
        if (!f.startsWith(part)) continue;
        const rest = f.slice(part.length);
        const slash = rest.indexOf("/");
        hits.add(`@${slash >= 0 ? f.slice(0, part.length + slash + 1) : f}`);
        if (hits.size > 200) break;
      }
      return [[...hits], `@${part}`];
    }
    return [[], line];
  };
}

// ---------------------------------------------------------- the message

/** A paste arrives as many lines within a few milliseconds of each other. */
export const PASTE_GAP_MS = 30;

/**
 * Lines as they came in, into what the person meant as one message: a line
 * ending in \ goes on; lines that came together (a paste) stay together.
 * Returns the message, or null when it is not finished (the last line ends
 * in \).
 * @param {string[]} lines
 */
export function joinMessage(lines) {
  const out = [];
  for (const l of lines) out.push(l);
  const last = out[out.length - 1] ?? "";
  if (/\\$/.test(last)) return null;
  return out.map((l) => l.replace(/\\$/, "")).join("\n").trim();
}

// ----------------------------------------------------------------- !shell

const NOTE_CHARS = 6_000;

/** The note a shell run leaves for the next message, cut from the front. */
export function shellNote(command, result) {
  let text = result.error ? `could not run it: ${result.error}` : result.output;
  if (text.length > NOTE_CHARS) text = `[… ${text.length - NOTE_CHARS} characters cut]\n${text.slice(-NOTE_CHARS)}`;
  return `The person ran \`${command}\` in the folder (exit ${result.code}):\n\`\`\`\n${text.trimEnd()}\n\`\`\``;
}

/** The message as sent: the notes from `!` runs first, then what was typed. */
export function withNotes(notes, task) {
  return notes.length ? `${notes.join("\n\n")}\n\n${task}` : task;
}

// ------------------------------------------------------------------- diff

/**
 * A patch for the terminal: + green, - red, hunk heads cyan, file heads
 * bold. The text has already had terminal controls taken out by the
 * caller; only these colors are added.
 * @param {string} patch
 * @param {{ green: (s: string) => string, red: (s: string) => string, cyan?: (s: string) => string, bold: (s: string) => string, dim: (s: string) => string }} c
 */
export function colorPatch(patch, c) {
  return patchRows(patch, c).map(({ text, paint }) => paint(text)).join("\n");
}

/**
 * A patch's lines as shown, each with its paint: kept apart so a line cut
 * into rows (FOL-356) paints every row as its line.
 * @param {string} patch @param {{ dim: (s: string) => string, bold: (s: string) => string, green: (s: string) => string, red: (s: string) => string, cyan?: (s: string) => string }} c
 * @returns {Array<{ text: string, paint: (s: string) => string }>}
 */
function patchRows(patch, c) {
  const cyan = c.cyan ?? c.dim;
  const same = (/** @type {string} */ x) => x;
  // A binary file's body is base85 — noise on a screen: one line instead.
  let binary = false;
  return patch
    .split("\n")
    .flatMap((l) => {
      if (l.startsWith("diff --git")) binary = false;
      else if (l === "GIT binary patch" || /^Binary files .* differ$/.test(l)) {
        if (binary) return [];
        binary = true;
        return [{ text: "  (a binary file — not shown)", paint: c.dim }];
      }
      if (binary) return [];
      if (/^(diff --git|index |--- |\+\+\+ |new file mode|deleted file mode|similarity|rename )/.test(l)) return [{ text: l, paint: c.bold }];
      if (l.startsWith("@@")) return [{ text: l, paint: cyan }];
      // Trailing spaces and tabs on a changed line drawn as · and →: a whitespace-only change is seen at approval (Codex).
      const ws = (/** @type {string} */ x) => x.replace(/[ \t]+$/, (m) => m.replace(/ /g, "·").replace(/\t/g, "→"));
      // A body row may itself start "+++"/"---" (an edit to ++i): only the file header is ws-free (Codex).
      if (l.startsWith("+")) return [{ text: l.startsWith("+++ ") ? l : ws(l), paint: c.green }];
      if (l.startsWith("-")) return [{ text: l.startsWith("--- ") ? l : ws(l), paint: c.red }];
      return [{ text: l, paint: same }];
    });
}

// ---------------------------------------------------------- the transcript

/**
 * The marks that tell a code session's three kinds of text apart (FOL-356),
 * with colour or without it (NO_COLOR, a log): what the person sent (❯ on
 * its first row, ┃ on the rest), koder's answer (◆), and the coding under
 * it — code, diffs, what a change touched — in a dim gutter (│).
 */
export const MARKS = Object.freeze({ sent: PROMPT_MARK, sentBar: "┃", answer: "◆", gutter: "│" });

/**
 * A line cut into rows of at most `room` cells, every character kept and
 * none moved: code and diffs are not re-flowed by words as prose is.
 * @param {string} line @param {number} room
 * @returns {string[]}
 */
export function cutRows(line, room) {
  const max = Math.max(2, Math.floor(room));
  const text = line.replace(/\t/g, "  ").trimEnd();
  if (displayWidth(text) <= max) return [text];
  /** @type {string[]} */
  const rows = [];
  let cur = "";
  let used = 0;
  for (const [ch, w] of cellsOf(text)) {
    if (used + w > max && cur) {
      rows.push(cur);
      cur = "";
      used = 0;
    }
    cur += ch;
    used += w;
  }
  if (cur) rows.push(cur);
  return rows;
}

/**
 * What the person sent, left on screen as its own block: ❯ before its first
 * row and a bar before every other, wrapped by words inside the screen so a
 * long message keeps its bar on every row. The caller puts a blank line
 * before it: each message starts a section.
 * @param {string} text plain text, no terminal control in it
 * @param {number} columns
 * @param {{ mark: (s: string) => string, text: (s: string) => string }} c
 * @returns {string[]}
 */
export function sentBlock(text, columns, c) {
  // The plain transcript (NO_COLOR, no terminal, or one too narrow for a band) keeps its pre-FOL-568 layout; only
  // East Asian Wide characters now count two cells (the shared width fix), so a line of them wraps where it fits.
  // "  ❯ " is four cells; one more kept free, so the last column is never written (a terminal wraps there).
  const rows = marginLines(text, Math.max(10, columns - 5));
  if (!rows.length) rows.push("");
  return rows.map((r, k) => `  ${c.mark(k === 0 ? MARKS.sent : MARKS.sentBar)}${r ? ` ${c.text(r)}` : ""}`);
}

/** The narrowest terminal a band is drawn on; below it the message is the plain ❯ ┃ block (Codex, FOL-568: at one
 *  or two columns no grapheme fits beside the kept-free last column). */
export const BAND_MIN_COLUMNS = 16;


/**
 * The rows of what the person sent, as plain parts: the mark and the row's text (FOL-568: the band draws them).
 * @param {string} text plain text, no terminal control in it
 * @param {number} columns
 * @returns {Array<{ mark: string, text: string }>}
 */
export function sentRows(text, columns) {
  // The mark's cells (bandLead) and one more kept free, so the last column is never written (a terminal wraps there).
  const room = Math.max(2, Math.max(1, Math.floor(columns) || 80) - 1 - bandLead(columns));
  /** @type {string[]} */
  let rows = marginLines(text, room >= 10 ? room : Infinity);
  // Under ten cells marginLines would not go narrower: cut by cells, graphemes whole, nothing dropped.
  if (room < 10) {
    rows = rows.flatMap((line) => {
      /** @type {string[]} */
      const cut = [];
      let cur = "";
      let w = 0;
      for (const [g, gw] of cellsOf(line)) {
        if (cur && w + /** @type {number} */ (gw) > room) {
          cut.push(cur);
          cur = "";
          w = 0;
        }
        cur += g;
        w += /** @type {number} */ (gw);
      }
      cut.push(cur);
      return cut;
    });
  }
  if (!rows.length) rows.push("");
  return rows.map((r, k) => ({ mark: k === 0 ? MARKS.sent : MARKS.sentBar, text: r }));
}

/**
 * koder's answer (FOL-356): the reply drawn as formatReply draws it, ◆ in
 * the margin of its first row — the margin is two cells either way, so
 * nothing moves and nothing gets wider.
 * @param {string} text @param {number} columns
 * @param {Parameters<typeof formatReply>[2] & { answer?: (s: string) => string }} c
 */
export function formatAnswer(text, columns, c) {
  if (c.marks === false) return formatReply(text, columns, c);
  const lines = formatReply(text, columns, c).split("\n");
  const at = lines.findIndex((l) => l.trim());
  if (at < 0) return lines.join("\n");
  const first = /** @type {string} */ (lines[at]);
  lines[at] = `${(c.answer ?? ((/** @type {string} */ x) => x))(MARKS.answer)} ${first.startsWith("  ") ? first.slice(2) : first}`;
  return lines.join("\n");
}

/**
 * koder's reply as it streams (owner, 5 Dec 2026: "it should stream"): text is pushed as the model sends it, and each
 * line is drawn, formatted, once it is whole — a paragraph or list item when its newline comes, a table only when its
 * last row has come (its columns are measured over every row), blank lines only once something follows them, code in
 * a fence in the gutter as it comes. `draw(markdown, first)` formats a piece; `first` is the piece that carries ◆.
 * What `push` and `end` return is ready to print, the first with the blank line that starts the answer.
 * `marked` false: the words go on a reply already begun (after a search's line), so no piece carries ◆.
 * `hold(line)`: a line that waits until more follows it (a goal's verdict, which is not shown when it is the last);
 * `draw`'s third argument says the piece is the reply's last.
 * @param {(markdown: string, first: boolean, last: boolean) => string} draw @param {boolean} [marked]
 * @param {(line: string) => boolean} [hold]
 */
export function replyStream(draw, marked = true, hold = () => false) {
  let text = "";
  let at = 0;
  /** Where the text's complete lines ended when last looked: a delta with no newline in it is not looked at again. */
  let seen = 0;
  /** The text from `seen` on, kept beside it: a held table's new rows are read from here, never by slicing the whole
   *  reply, which on V8 flattens the growing string for every row (quadratic, Codex). */
  let unread = "";
  /** The last look ended holding a table back: new rows of it are only noted, not read with the table again (Codex). */
  let holdingTable = false;
  let fenced = false;
  let started = false;
  const fence = (/** @type {string} */ l) => /^\s*```/.test(l);
  const table = (/** @type {string} */ l) => /^\s*\|/.test(l);
  /** @param {boolean} last @param {number} [whole] where the complete lines end (push knows it from its delta) @returns {string[]} */
  const ready = (last, whole = text.lastIndexOf("\n") + 1) => {
    const upto = last ? text.length : whole;
    // Nothing newly whole: a table held for its last row is not read again for every word of the next (Codex).
    if (!last && upto === seen) return [];
    // Only more rows of a table being held: still held, nothing to read again (a table row never opens a fence).
    if (!last && holdingTable && unread.slice(0, upto - seen).split("\n").slice(0, -1).every((l) => table(l))) {
      unread = unread.slice(upto - seen);
      seen = upto;
      return [];
    }
    unread = unread.slice(Math.max(0, upto - seen));
    seen = upto;
    if (upto <= at) return [];
    const body = text.slice(at, upto);
    const lines = (last ? body : body.slice(0, -1)).split("\n");
    // The fence state at each line's start, so what is held back is known to be prose or code.
    let inside = fenced;
    const state = lines.map((l) => {
      const was = inside;
      if (fence(l)) inside = !inside;
      return was;
    });
    let from = 0;
    if (!started) while (from < lines.length && !state[from] && !lines[from].trim()) from++;
    let to = lines.length;
    // Blank lines, an unfinished table and a fence just opened wait (at the end nothing waits: trailing blanks are dropped).
    // A fence's opening line waits for its first line of code: drawn alone it is nothing, and the blank before it with it.
    // A table or an opened fence waits only at the very end; once a blank line follows it, it is finished and drawn
    // (a second table after it does not hold the first back, Codex). A held line (a verdict) waits either way.
    let blankAfter = false;
    while (to > from && !state[to - 1]) {
      const l = lines[to - 1];
      if (!l.trim()) blankAfter = true;
      else if (last || !(hold(l) || (!blankAfter && (table(l) || fence(l))))) break;
      to--;
    }
    const consumed = (/** @type {number} */ n) => lines.slice(0, n).reduce((a, l) => a + l.length + 1, 0);
    holdingTable = !last && to < lines.length && lines.slice(to).some((l, k) => !state[to + k] && table(l));
    if (to <= from) {
      // Only leading blanks: dropped, nothing drawn.
      if (from > 0 && !started) at += Math.min(consumed(from), body.length);
      if (last) at = text.length;
      return [];
    }
    // A run of blank lines is one blank line, as formatReply makes it inside one piece; across pieces it is done here.
    let lead = from;
    while (lead + 1 < to && !state[lead] && !state[lead + 1] && !lines[lead].trim() && !lines[lead + 1].trim()) lead++;
    const piece = `${state[from] ? "```\n" : ""}${lines.slice(lead, to).join("\n")}`;
    fenced = to < lines.length ? state[to] : inside;
    at = last ? text.length : at + Math.min(consumed(to), body.length);
    const drawn = draw(piece, !started && marked, last);
    if (!drawn.trim()) return [];
    const first = !started;
    started = true;
    return [first ? `\n${drawn}` : drawn];
  };
  return {
    /** @param {string} delta */
    push(delta) {
      text += delta;
      unread += delta;
      // No newline in it: nothing new is whole, and the text is not searched again (Codex); the last newline is
      // found in the delta, not in the whole reply.
      const nl = delta.lastIndexOf("\n");
      return nl >= 0 ? ready(false, text.length - delta.length + nl + 1) : [];
    },
    end() {
      return ready(true);
    },
    /** Something of the reply is on the screen. */
    get shown() {
      return started;
    },
    get text() {
      return text;
    },
  };
}

/**
 * Rows in the coding's gutter (FOL-356): `indent`, a dim │, a space, then
 * the row; a row wider than the screen is cut into more rows, each with the
 * gutter, never running past the edge.
 * @param {Array<{ text: string, paint?: (s: string) => string }>} rows plain text, each with its paint
 * @param {number} columns @param {(s: string) => string} dim @param {string} [indent]
 * @returns {string[]}
 */
export function gutterRows(rows, columns, dim, indent = "  ") {
  // The gutter's cells, and one free at the edge.
  const room = Math.max(10, columns - displayWidth(indent) - 3);
  const bar = `${indent}${dim(MARKS.gutter)}`;
  return rows.flatMap(({ text, paint }) => cutRows(text, room).map((r) => (r ? `${bar} ${(paint ?? ((/** @type {string} */ x) => x))(r)}` : bar)));
}

/**
 * A patch in the coding's gutter: coloured as colorPatch colours it, a long
 * line cut into rows that keep its colour and the gutter.
 * @param {string} patch @param {number} columns @param {Parameters<typeof colorPatch>[1]} c @param {string} [indent]
 */
export function gutterPatch(patch, columns, c, indent = "  ") {
  return gutterRows(patchRows(patch, c), columns, c.dim, indent).join("\n");
}

// --------------------------------------------------------------- sessions

/** The last conversation of each folder, so `--continue` picks it up. */
export function readSessions(file) {
  try {
    const all = JSON.parse(fs.readFileSync(file, "utf8"));
    return all && typeof all === "object" && !Array.isArray(all) ? all : {};
  } catch {
    return {};
  }
}

/** `from`: the folder the session was started in, when it works elsewhere (the home folder, moved to ~/koder):
 *  its saved conversation counts too. `ok`: what a conversation must be to be taken up (its server, agent,
 *  place…) — the newest of those that are, so a newer one that cannot be hides no older one that can (FOL-491). */
export function lastSession(file, dir, ws, /** @type {string | undefined} */ from = undefined, /** @type {(s: any) => boolean} */ ok = () => true) {
  const all = readSessions(file);
  const found = [...new Set([dir, ...(from ? [from] : [])].map((d) => path.resolve(d)))]
    .map((d) => all[d])
    .filter((s) => s && typeof s === "object" && typeof s.context === "string" && !(ws && s.ws && s.ws !== ws) && ok(s))
    .sort((a, b) => String(b.at ?? "").localeCompare(String(a.at ?? "")));
  return found[0] ?? null;
}

export function rememberSession(file, dir, entry) {
  try {
    const all = readSessions(file);
    all[path.resolve(dir)] = { ...entry, at: new Date().toISOString() };
    // At most 100 folders, the newest kept.
    const keep = Object.entries(all)
      .sort((a, b) => String(b[1]?.at ?? "").localeCompare(String(a[1]?.at ?? "")))
      .slice(0, 100);
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    writePrivate(file, JSON.stringify(Object.fromEntries(keep), null, 2));
  } catch {
    /* not worth stopping for */
  }
}

// ------------------------------------------------------------- appearance
// What a person sees of a turn (19 Nov 2026, owner: "so the user knows
// what is going on, without leaking technical information"): plain verbs,
// paths as the folder knows them, times and money a person reads at a
// glance. The sandbox's own paths, pods and run ids stay on /status and
// the run page.

/**
 * A command call's title (FOL-608): "Run" for a command, whatever its place (the place is a tag, not a title) and for
 * cloud_jobs; null for any other tool. Read from core's table by the call's identity, never by a word of English.
 * @param {unknown} name
 * @returns {string | null}
 */
export function runLabel(name) {
  const t = toolTitle(name);
  return t.id === "run" || t.id === "cloud_jobs" ? t.title : null;
}

/** A tool's title, from core's table (FOL-608): the same on every screen. `input` refines web and extract. */
export function friendlyTool(/** @type {unknown} */ name, /** @type {unknown} */ input = undefined) {
  return toolTitle(name, input).title;
}

/**
 * Where one tool call runs: core's toolPlace (FOL-608), the words "sandbox", "outside sandbox", "cloud".
 * @param {string} name @param {Record<string, unknown>} input
 * @param {import("@foldrun/core/tool-titles").ToolWhere} where
 */
export function toolPlace(name, input, where) {
  return corePlace(name, input, where);
}

/**
 * Use the shared tool titles for gateway calls, including file_extract.
 */
export function serverToolLabel(/** @type {unknown} */ name, /** @type {unknown} */ input = undefined) {
  if (!String(name ?? "").trim()) return "Search the web";
  return toolTitle(name, input).title;
}

/** What is shown after that label: the query of a search, the url of a fetch, browse or extract, the library (and
 *  topic) of a docs read; else either. */
export function serverToolSubject(/** @type {unknown} */ name, /** @type {any} */ input) {
  const q = input && typeof input === "object" ? input : {};
  const n = String(name ?? "").trim();
  const str = (/** @type {unknown} */ v) => (typeof v === "string" ? v : "");
  if (n === "web_search") return str(q.query);
  if (n === "docs_read") return [str(q.library), str(q.topic)].filter(Boolean).join(" · ");
  // code_execution's bash (FOL-759): the command's first line, as Bash shows one.
  if (n === "bash_code_execution" || n === "code_run") { const c = str(q.command).trim(); const first = c.split("\n")[0] ?? ""; return first.length > 120 || c.includes("\n") ? `${first.slice(0, 120)}…` : first; }
  if (n === "file_generate") return str(q.name);
  if (n === "web_fetch" || n === "web_browse" || n === "file_extract") return str(q.url);
  return str(q.query) || str(q.url);
}

/**
 * A path or command from the sandbox, as the person's folder knows it: the
 * sandbox's working folders taken off (…/snapshot/x → x), a leading
 * `cd snapshot &&` dropped.
 */
export function folderRelative(/** @type {unknown} */ text) {
  return String(text ?? "")
    .replace(/^cd\s+\S*snapshot\/?\S*\s*&&\s*/, "")
    .replace(/(?:\/[^\s'"`]*)?\/snapshot\/(?=\S)/g, "")
    .replace(/(?:\/[^\s'"`]*)?\/snapshot(?=$|\s)/g, ".")
    .trim();
}

/** 0.4 → "0.4s", 12.3 → "12s", 65 → "1m 05s", 3700 → "1h 01m". */
export function formatSecs(/** @type {number} */ secs) {
  if (!Number.isFinite(secs) || secs < 0) return "";
  // Rounded once, before it is split into units: rounding each field on its own showed 9.96 as "10.0s" and
  // 119.7 as "1m 60s" (owner, 28 Nov 2026).
  const tenths = Math.round(secs * 10) / 10;
  if (tenths < 10) return `${tenths.toFixed(1)}s`;
  const whole = Math.round(secs);
  if (whole < 60) return `${whole}s`;
  const m = Math.floor(whole / 60);
  if (m < 60) return `${m}m ${String(whole % 60).padStart(2, "0")}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/**
 * formatSecs for a row redrawn in place: padded to the widest text of its unit ("59s" as wide as "9.9s",
 * "1m 05s" as "59m 59s"), so what follows it on the row does not shift each time a digit is dropped.
 */
export function tickerSecs(/** @type {number} */ secs) {
  const t = formatSecs(secs);
  return t.padEnd(t.length <= 4 ? 4 : 7);
}

/** 20480 → "20 KB". */
export function formatBytes(/** @type {number} */ n) {
  if (!Number.isFinite(n) || n < 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Dollars: 0.0421 → "$0.042", 1.5 → "$1.50", 0 → "$0.000". */
export function formatCost(/** @type {number} */ usd) {
  const n = Number.isFinite(usd) ? usd : 0;
  if (n > 0 && n < 0.001) return "<$0.001";
  return fmtUsd(n, n < 1 ? 3 : 2);
}

/** "claude-sonnet-5-5" → "Sonnet 5.5"; another model as it is named. */
export function shortModel(/** @type {unknown} */ model) {
  const m = /^(?:anthropic\/)?claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d+))?/.exec(String(model ?? ""));
  if (/^(opus|sonnet|haiku|fable)$/i.test(String(model ?? ""))) return `${String(model)[0].toUpperCase()}${String(model).slice(1).toLowerCase()}`;
  if (!m) return String(model ?? "");
  return `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}`;
}

/** 23456 → "23k". */
export const formatTokens = (/** @type {number} */ n) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

/**
 * An error event in a turn, for a person: a failed tool as its verb and exit
 * code ("Run failed · exit 1"), anything else as its first line — the agent
 * usually reads the rest and goes on, so the full text is the run page's.
 */
export function friendlyError(/** @type {unknown} */ text) {
  const t = String(text ?? "").trim();
  const tool = /^([A-Za-z][\w]*):\s*([\s\S]*)$/.exec(t);
  if (tool && (toolTitle(tool[1]).id !== "other" || tool[1].startsWith("mcp__"))) {
    const code = /exit code (\d+)/i.exec(tool[2]);
    return `${friendlyTool(tool[1])} failed${code ? ` · exit ${code[1]}` : ""}`;
  }
  return t.split("\n")[0] ?? "";
}

/** A folder, with the home folder as ~. */
export function homeTilde(/** @type {string} */ dir, home = process.env.HOME ?? "") {
  return home && (dir === home || dir.startsWith(`${home}/`)) ? `~${dir.slice(home.length)}` : dir;
}

// ---------------------------------------------------------- screen width


/**
 * How a terminal `cols` wide lays one drawn row out after it was made narrower: the physical rows it takes, and
 * the row of the cell `caretCells` cells into it (-1: none). A wide character never splits across a row end — it
 * goes to the next row whole, leaving the last cell blank — so the rows are counted grapheme by grapheme, not as
 * cells / cols (Codex, FOL-494). A row exactly as wide as the terminal is one row.
 * @param {string} text plain text, no controls @param {number} cols @param {number} [caretCells]
 * @returns {{ rows: number, caretRow: number }}
 */
export function wrappedRows(text, cols, caretCells = -1) {
  const width = Math.max(1, cols);
  let row = 0;
  let used = 0;
  let before = 0;
  let caretRow = -1;
  for (const [, w] of cellsOf(text)) {
    const next = w > 0 && used + w > width ? row + 1 : row;
    if (caretCells >= 0 && caretRow < 0 && before >= caretCells) caretRow = next;
    if (next !== row) {
      row = next;
      used = 0;
    }
    used += w;
    before += w;
  }
  // The cursor after the last character: on the row after a full one.
  if (caretCells >= 0 && caretRow < 0) caretRow = used >= width ? row + 1 : row;
  return { rows: row + 1, caretRow: Math.min(row, caretRow) };
}


// ---------------------------------------------------------- the reply

/**
 * The reply without the words the agent already said on the way (printed
 * live as "· …"): each one found whole in it is taken out, once.
 */
export function withoutSaid(/** @type {string} */ reply, /** @type {string[]} */ said) {
  let out = reply;
  for (const t of said) {
    if (t.length < 12) continue;
    const at = out.indexOf(t);
    if (at >= 0) out = out.slice(0, at) + out.slice(at + t.length);
  }
  return out.replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * The agent's reply for the terminal (19 Nov 2026): **bold**, `code` and
 * headings drawn instead of shown as marks, lists as •, every paragraph
 * wrapped to the screen with a two-space margin (a list item's lines under
 * its text). Fenced code is kept as written; a table is drawn as columns
 * (FOL-310), or one block per row when the screen is too narrow for them.
 * @param {string} text plain text, no terminal control in it
 * @param {number} columns
 * @param {{ bold: (s: string) => string, cyan: (s: string) => string, dim: (s: string) => string, head?: (s: string) => string, mark?: (s: string) => string, marks?: boolean }} c
 *   `marks: false` draws code as before FOL-356, with no gutter: for output read by a script (--print).
 */
export function formatReply(text, columns, c) {
  const width = Math.max(20, columns - 4);
  const out = [];
  let fenced = false;
  const all = text.split("\n");
  for (let i = 0; i < all.length; i++) {
    const raw = /** @type {string} */ (all[i]);
    if (/^\s*```/.test(raw)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) {
      // Code in the coding's gutter (FOL-356), cut to the screen with the gutter on every row; a script's output as before.
      if (c.marks === false) out.push(`    ${c.dim(raw)}`);
      else for (const row of gutterRows([{ text: raw, paint: c.dim }], width + 2, c.dim)) out.push(row);
      continue;
    }
    if (/^\s*\|/.test(raw)) {
      let j = i;
      while (j < all.length && /^\s*\|/.test(/** @type {string} */ (all[j]))) j++;
      const block = all.slice(i, j);
      const drawn = drawTable(block, width, c);
      for (const l of drawn ?? block.map((b) => `  ${b}`)) out.push(l);
      i = j - 1;
      continue;
    }
    if (!raw.trim()) {
      out.push("");
      continue;
    }
    const heading = /^\s{0,3}#{1,6}\s+(.*)$/.exec(raw);
    const item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(raw);
    let lead = "";
    let body = raw.trim();
    if (heading && c.head) {
      out.push(`  ${c.head(heading[1].replace(/\*\*|`/g, ""))}`);
      continue;
    }
    if (heading) body = `**${heading[1].replace(/\*\*/g, "")}**`;
    else if (item) {
      const depth = Math.min(3, Math.floor(item[1].replace(/\t/g, "  ").length / 2));
      lead = `${"  ".repeat(depth)}${/^\d/.test(item[2]) ? item[2] : "•"} `;
      body = item[3];
    }
    const words = styledWords(body);
    const room = Math.max(10, width - displayWidth(lead));
    const lines = [];
    let line = [];
    let used = 0;
    for (const w of words) {
      const len = displayWidth(w.map((x) => x.t).join(""));
      if (line.length && used + 1 + len > room) {
        lines.push(line);
        line = [];
        used = 0;
      }
      line.push(w);
      used += (line.length > 1 ? 1 : 0) + len;
    }
    if (line.length) lines.push(line);
    lines.forEach((ws, k) => {
      const pad = k === 0 ? (lead && c.mark ? c.mark(lead) : lead) : " ".repeat(displayWidth(lead));
      out.push(`  ${pad}${ws.map((w) => w.map((x) => paint(x, c)).join("")).join(" ")}`);
    });
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

/** A table row's cells: the outer bars gone, split at bars outside `code` and not escaped. */
function tableCells(/** @type {string} */ line) {
  const t = line.trim().replace(/^\|/, "").replace(/(^|[^\\])\|$/, "$1");
  const cells = [];
  let cur = "";
  let code = false;
  for (let i = 0; i < t.length; i++) {
    const ch = /** @type {string} */ (t[i]);
    if (ch === "\\" && t[i + 1] === "|") {
      cur += "|";
      i++;
    } else if (ch === "`") {
      code = !code;
      cur += ch;
    } else if (ch === "|" && !code) {
      cells.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

/** A row of words wrapped to `room` cells; a word longer than a row is cut. @param {Piece[][]} words @returns {Piece[][][]} */
function wrapWords(words, room) {
  // Room for the widest character at least: a cut that takes nothing would never end (Codex).
  room = Math.max(2, room);
  /** @type {Piece[][][]} */
  const lines = [];
  /** @type {Piece[][]} */
  let line = [];
  let used = 0;
  for (let w of words) {
    let len = displayWidth(w.map((x) => x.t).join(""));
    while (len > room) {
      // Cut the word at the row's end: what fits now, the rest on the next row.
      if (line.length) {
        lines.push(line);
        line = [];
        used = 0;
      }
      /** @type {Piece[]} */
      const head = [];
      /** @type {Piece[]} */
      const rest = [];
      let n = 0;
      for (const x of w) {
        if (n >= room) rest.push(x);
        else {
          const take = clipTo(x.t, room - n) || (n === 0 ? [...x.t][0] ?? "" : "");
          if (take) head.push({ ...x, t: take });
          if (take.length < x.t.length) rest.push({ ...x, t: x.t.slice(take.length) });
          n += displayWidth(take);
        }
      }
      lines.push([head]);
      w = rest;
      // What is left, by what was taken, while it clearly needs more rows; measured exactly once it may fit, so a
      // grapheme cut across styles (👍**🏽**) never makes a row too wide. Linear, not once per row (Codex).
      len = !w.length ? 0 : len - n > room + 2 ? len - n : displayWidth(w.map((x) => x.t).join(""));
    }
    if (!w.length) continue;
    if (line.length && used + 1 + len > room) {
      lines.push(line);
      line = [];
      used = 0;
    }
    line.push(w);
    used += (line.length > 1 ? 1 : 0) + len;
  }
  if (line.length) lines.push(line);
  return lines.length ? lines : [[]];
}

/** The longest start of `t` that fits in `n` cells. */
function clipTo(/** @type {string} */ t, /** @type {number} */ n) {
  let out = "";
  let used = 0;
  // Graphemes read lazily, only as far as fits (Codex).
  for (const { segment } of clusters.segment(t)) {
    const w = graphemeCells(segment);
    if (used + w > n) break;
    out += segment;
    used += w;
  }
  return out;
}

/**
 * A markdown table as columns (FOL-310): the header bold, a rule under it,
 * each cell wrapped to its column. Too narrow for the columns: one block per
 * row, "header: value". Null when the lines are not a table (no rule row).
 * @param {string[]} lines @param {number} width @param {{ bold: (s: string) => string, cyan: (s: string) => string, dim: (s: string) => string }} c
 * @returns {string[] | null}
 */
export function drawTable(lines, width, c) {
  if (lines.length < 2 || !/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(/** @type {string} */ (lines[1]))) return null;
  const head = tableCells(/** @type {string} */ (lines[0]));
  const n = head.length;
  const rows = lines.slice(2).map((l) => {
    const cells = tableCells(l);
    return Array.from({ length: n }, (_, k) => cells[k] ?? "");
  });
  const words = (/** @type {string} */ t) => styledWords(t);
  const plain = (/** @type {string} */ t) => words(t).map((w) => w.map((x) => x.t).join("")).join(" ");
  const sep = " │ ";
  const room = width - (n - 1) * sep.length;
  // reduce, not Math.max(...): a table of many rows or columns would overflow the call (Codex).
  const most = (/** @type {number[]} */ xs) => xs.reduce((a, b) => (b > a ? b : a), 0);
  const natural = head.map((h, k) => Math.max(1, displayWidth(plain(h)), most(rows.map((r) => displayWidth(plain(/** @type {string} */ (r[k])))))));
  const MIN = 12;
  /** @type {number[]} */
  let cols;
  if (natural.reduce((a, b) => a + b, 0) <= room) cols = natural;
  else if (n * MIN > room) {
    // One block per row: the header names each value.
    const out = [];
    for (const r of rows) {
      r.forEach((cell, k) => {
        const label = `${plain(/** @type {string} */ (head[k]))}: `;
        // A label wider than half the screen goes on its own line, the value under it.
        const own = displayWidth(label) > Math.floor(width / 2);
        if (own) wrapWords(words(label.trim()), width).forEach((ln) => out.push(`  ${c.bold(ln.map((w) => w.map((x) => x.t).join("")).join(" "))}`));
        const lw = own ? 2 : displayWidth(label);
        wrapWords(words(cell), Math.max(10, width - lw)).forEach((ln, i) => {
          out.push(`  ${i === 0 && !own ? c.bold(label) : " ".repeat(lw)}${ln.map((w) => w.map((x) => paint(x, c)).join("")).join(" ")}`);
        });
      });
      out.push("");
    }
    if (out.at(-1) === "") out.pop();
    return out;
  } else {
    // Short columns keep their width; the long ones share what is left: the
    // largest cap that fits, never under MIN (n * MIN <= room here), the rest
    // of the room to the widest (Codex: no column is ever given less).
    let lo = MIN;
    let hi = most(natural);
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (natural.reduce((a, w) => a + Math.max(MIN, Math.min(w, mid)), 0) <= room) lo = mid;
      else hi = mid - 1;
    }
    cols = natural.map((w) => Math.max(MIN, Math.min(w, lo)));
    let spare = room - cols.reduce((a, b) => a + b, 0);
    for (let k = 0; spare > 0 && k < n; k++) {
      const more = Math.min(spare, /** @type {number} */ (natural[k]) - /** @type {number} */ (cols[k]));
      if (more > 0) {
        cols[k] = /** @type {number} */ (cols[k]) + more;
        spare -= more;
      }
    }
  }
  const drawRow = (/** @type {string[]} */ cells, /** @type {boolean} */ bold) => {
    const wrapped = cells.map((cell, k) => wrapWords(words(cell), /** @type {number} */ (cols[k])));
    const h = most(wrapped.map((w) => w.length));
    const out = [];
    for (let i = 0; i < h; i++) {
      out.push(`  ${wrapped.map((w, k) => {
        const ln = w[i] ?? [];
        const txt = ln.map((wd) => wd.map((x) => paint(bold ? { ...x, bold: true } : x, c)).join("")).join(" ");
        const pad = /** @type {number} */ (cols[k]) - displayWidth(ln.map((wd) => wd.map((x) => x.t).join("")).join(" "));
        return k === n - 1 ? txt : txt + " ".repeat(Math.max(0, pad));
      }).join(c.dim(sep))}`.replace(/\s+$/, ""));
    }
    return out;
  };
  const rule = `  ${c.dim(cols.map((w) => "─".repeat(w)).join("─┼─"))}`;
  const body = rows.map((r) => drawRow(r, false));
  // Rows that wrap get a faint rule between them, or their lines run together.
  const tall = body.some((b) => b.length > 1);
  const thin = `  ${c.dim(cols.map((w) => "╌".repeat(w)).join("╌┼╌"))}`;
  return [...drawRow(head, true), rule, ...body.flatMap((b, i) => (tall && i > 0 ? [thin, ...b] : b))];
}

/** One run of characters and how it is drawn. @typedef {{ t: string, bold: boolean, code: boolean }} Piece */

/** @param {Piece} x @param {{ bold: (s: string) => string, cyan: (s: string) => string }} c */
const paint = (x, c) => (x.code ? c.cyan(x.bold ? c.bold(x.t) : x.t) : x.bold ? c.bold(x.t) : x.t);

/**
 * A line's words, each a list of pieces: ** and ` turn bold and code on and
 * off — only when they come in pairs; a lone one is shown as it is.
 * @returns {Piece[][]}
 */
function styledWords(/** @type {string} */ line) {
  const ticks = (line.match(/`/g) ?? []).length;
  const stars = (line.replace(/`[^`]*`/g, "").match(/\*\*/g) ?? []).length;
  const useTicks = ticks > 0 && ticks % 2 === 0;
  const useStars = stars > 0 && stars % 2 === 0;
  /** @type {Piece[][]} */
  const words = [];
  /** @type {Piece[]} */
  let word = [];
  let bold = false;
  let code = false;
  const put = (/** @type {string} */ ch) => {
    const last = word.at(-1);
    if (last && last.bold === bold && last.code === code) last.t += ch;
    else word.push({ t: ch, bold, code });
  };
  for (let i = 0; i < line.length; i++) {
    const ch = /** @type {string} */ (line[i]);
    if (useTicks && ch === "`") {
      code = !code;
      continue;
    }
    if (useStars && !code && ch === "*" && line[i + 1] === "*") {
      bold = !bold;
      i++;
      continue;
    }
    if (ch === " " && !code) {
      if (word.length) words.push(word);
      word = [];
      continue;
    }
    put(ch);
  }
  if (word.length) words.push(word);
  return words;
}

/**
 * The agent's words with the sandbox's folder name taken out: to the person
 * it is their folder (19 Nov 2026: "I built it in `snapshot/site/`").
 * snapshot/site/x → site/x; `snapshot/` alone → your folder.
 */
export function replyPaths(/** @type {unknown} */ text) {
  // Fenced code is left as written, and only a path — never a web address
  // — loses its sandbox part (Codex).
  let fenced = false;
  return String(text ?? "")
    .split("\n")
    .map((line) => {
      if (/^\s*```/.test(line)) {
        fenced = !fenced;
        return line;
      }
      if (fenced) return line;
      return line
        .replace(/(^|[\s`'"(\[])\/[^\s'"`:]*?\/snapshot\/(?=[^\s'"`)\]])/g, "$1")
        .replace(/(^|[\s`'"(\[])snapshot\/(?=[^\s`'")\],;:])/g, "$1")
        .replace(/`snapshot\/?`/g, "your folder")
        .replace(/(^|[\s(])snapshot\/(?=[\s.,;:)]|$)/g, "$1your folder");
    })
    .join("\n");
}

// ------------------------------------------------------------ local mode
// foldrun code on this computer: foldrun's own agent (core's engine loop)
// in the person's own folder, its model calls through a gateway key made for
// this computer (owner, 20 Nov 2026: one engine, foldrun's; Claude Code gone).

/** What a folder was last worked on with: its project and where. `entry`: a saved conversation to read it
 *  from instead (the one --continue takes up, which may be another folder's — FOL-491). */
export function folderChoice(/** @type {string} */ file, /** @type {string} */ dir, /** @type {any} */ entry = undefined) {
  const s = entry ?? readSessions(file)[path.resolve(dir)];
  if (!s || typeof s !== "object") return null;
  return {
    ws: typeof s.ws === "string" ? s.ws : null,
    mode: s.mode === "local" || s.mode === "cloud" ? s.mode : null,
    // On this computer ONLY (24 Nov 2026): no cloud agents. A folder kept by an older CLI has none of this and reads as "with cloud agents", which is what it had.
    localOnly: s.localOnly === true,
    // Claude Code was an engine until 20 Nov 2026: such a folder reads as none.
    engine: s.engine === "foldrun" ? "foldrun" : null,
  };
}

/** A project name from a folder's name: lower case, letters, digits and dashes. */
export function projectNameFor(/** @type {string} */ dir) {
  const base = path.basename(path.resolve(dir)).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return /^[a-z]/.test(base) ? base : `code-${base || "project"}`;
}

/**
 * Whether a conversation can be sent as it is: turns alternate from the
 * person's, none is empty, and every tool call the model made is answered
 * in the very next turn (Codex: a cut-off reply can hold a call with no
 * result, and the API refuses that).
 * @param {Array<{ role: string, content: Array<Record<string, unknown>> }>} list
 */
export function validConversation(list) {
  if (!Array.isArray(list) || list.length % 2 !== 0) return false;
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    if (!m || m.role !== (i % 2 === 0 ? "user" : "assistant") || !Array.isArray(m.content) || !m.content.length) return false;
    if (!m.content.every((b) => b && typeof b.type === "string")) return false;
    if (m.role === "assistant") {
      const calls = m.content.filter((b) => b.type === "tool_use").map((b) => b.id);
      const next = list[i + 1];
      if (calls.length && !next) return false;
      const answered = new Set((next?.content ?? []).filter((b) => b.type === "tool_result").map((b) => b.tool_use_id));
      if (!calls.every((id) => answered.has(id))) return false;
    }
    // The first turn answers no call: a tool result there has lost its call.
    if (m.role === "user" && i === 0 && m.content.some((b) => b.type === "tool_result")) return false;
    if (m.role === "user" && i > 0) {
      const asked = new Set(list[i - 1].content.filter((b) => b.type === "tool_use").map((b) => b.id));
      if (!m.content.filter((b) => b.type === "tool_result").every((b) => asked.has(b.tool_use_id))) return false;
    }
  }
  return true;
}

/**
 * A conversation for the foldrun engine, cut from the front to fit in
 * bytes: whole turns go (a turn starts where the person said something),
 * so what is left still begins with the person and alternates. One turn
 * too big on its own leaves nothing.
 * @param {Array<{ role: string, content: Array<Record<string, unknown>> }>} list
 */
/** Ctrl+V or Alt+V on its own: the paste-an-image key. Here, not in code-clipboard.mjs, which the prompt loads only
 *  when the key is pressed (an idle session stays under its module ceiling). @param {Buffer | string} d */
export const isImagePasteKey = (d) => {
  const t = Buffer.isBuffer(d) ? d.toString("latin1") : String(d);
  return t === "\x16" || t === "\x1bv" || t === "\x1bV";
};

/**
 * Pasted bytes as text only (Codex, 15 Dec 2026): inside the terminal's paste marks a control byte is never a key —
 * Ctrl+D (end), Ctrl+C, Ctrl+V, DEL (Backspace) and the like are dropped before the line reader sees them, so a paste
 * can never close or interrupt the prompt. Tab, line feed and return stay; so do the paste marks themselves and every
 * byte of a UTF-8 character. Returns the same buffer when nothing was dropped.
 * @param {Buffer} buf
 */
export function withoutPasteControls(buf) {
  /** @type {number[] | null} */
  let out = null;
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    // A paste mark, \x1b[200~ or \x1b[201~, is kept whole.
    if (b === 0x1b && buf[i + 1] === 0x5b && buf[i + 2] === 0x32 && buf[i + 3] === 0x30 && (buf[i + 4] === 0x30 || buf[i + 4] === 0x31) && buf[i + 5] === 0x7e) {
      if (out) out.push(...buf.subarray(i, i + 6));
      i += 5;
      continue;
    }
    const drop = (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d) || b === 0x7f;
    if (drop && !out) out = [...buf.subarray(0, i)];
    else if (!drop && out) out.push(b);
  }
  return out ? Buffer.from(out) : buf;
}

/**
 * The conversation a local turn leaves (`foldrun code --local`). Finished:
 * what came before and the whole turn. Not finished: what came before, the
 * person's message and a note of how it ended (turns must alternate; a
 * cut-off tool call is never kept unanswered). When the engine compacted
 * the conversation part-way (a `compact_boundary` message, FOL-213), what
 * came before is the compacted conversation — the summary and the newest
 * part, the person's message already in it — and the turn is what followed.
 * @param {{ history: any[], turn: any[], compacted: any[] | null, done: boolean, note: string }} p
 */
export function nextConversation({ history, turn, compacted, done, note }) {
  const before = compacted ?? history;
  const whole = [...before, ...turn];
  if (done && validConversation(whole)) return whole;
  const ending = { role: "assistant", content: [{ type: "text", text: note }] };
  // As much of the turn as stands, to its last user message (the person's,
  // one they sent mid-turn, or the answers to calls), and the note answering
  // it: what was asked and answered on the way is kept (Codex).
  for (let k = turn.length; k >= 0; k--) {
    const kept = [...before, ...turn.slice(0, k)];
    if (kept.at(-1)?.role !== "user") continue;
    const list = [...kept, ending];
    if (validConversation(list)) return list;
  }
  if (compacted) return [...compacted, ending];
  return [...history, turn[0], ending];
}

/** What an image taken out of the kept conversation leaves in its place. */
export const IMAGE_LEFT_NOTE = "[An image was here; it was taken out of the conversation to keep it small. Ask the person to send it again if you need to look at it.]";

/** An image block that carries its bytes (the person's, or one a tool such as Read returned). @param {any} b */
const isImageData = (b) => b?.type === "image" && b.source?.type === "base64" && typeof b.source.data === "string";

/**
 * The conversation with its images, newest first, kept up to `budget` bytes of image data and `most` images; each
 * older one becomes a short note, in the person's message or in a tool's result alike. The list given is never changed.
 * `only`, when given, picks the images this applies to; the others are left as they are and not counted.
 * @param {any[]} list @param {number} budget @param {number} [most] @param {(b: any) => boolean} [only]
 */
export function withoutOldImages(list, budget, most = Infinity, only) {
  let used = 0;
  let count = 0;
  const keep = (/** @type {any} */ b) => {
    if (only && !only(b)) return true;
    used += b.source.data.length;
    count += 1;
    return used <= budget && count <= most;
  };
  /** @param {any[]} blocks */
  const pass = (blocks) => {
    let changed = false;
    const out = [...blocks];
    for (let j = out.length - 1; j >= 0; j--) {
      const b = out[j];
      if (isImageData(b)) {
        if (!keep(b)) {
          out[j] = { type: "text", text: IMAGE_LEFT_NOTE };
          changed = true;
        }
      } else if (b?.type === "tool_result" && Array.isArray(b.content)) {
        const inner = pass(b.content);
        if (inner !== b.content) {
          out[j] = { ...b, content: inner };
          changed = true;
        }
      }
    }
    return changed ? out : blocks;
  };
  let changedAny = false;
  const out = [...list];
  for (let i = out.length - 1; i >= 0; i--) {
    const m = out[i];
    if (!Array.isArray(m?.content)) continue;
    const content = pass(m.content);
    if (content !== m.content) {
      out[i] = { ...m, content };
      changedAny = true;
    }
  }
  return changedAny ? out : list;
}

/** Bytes of image data in a message's own image blocks and its tool results' — those `withoutOldImages` budgets. @param {any} m */
function budgetedImageBytes(m) {
  let n = 0;
  const walk = (/** @type {any[]} */ blocks) => {
    for (const b of blocks) {
      if (isImageData(b)) n += Buffer.byteLength(b.source.data);
      else if (b?.type === "tool_result" && Array.isArray(b.content)) walk(b.content);
    }
  };
  if (Array.isArray(m?.content)) walk(m.content);
  return n;
}

/**
 * The conversation kept between turns: at most `maxBytes` of words and calls, and at most `imageBytes` of images.
 * Images are counted apart (owner, 15 Dec 2026, Hosein's report): one screenshot is often bigger than the whole
 * text allowance, and counting it there dropped every turn, the image's own included, so the agent forgot the topic
 * after each image. Older images become a note first; whole turns go only for the words. 8 MB and 10 kept images leave
 * room under what one request may carry (32 MB; past 20 images each must be at most 2000 px a side) for a new
 * prompt's own (at most 5 files a message here) and the words (Codex).
 * @param {any[]} list
 */
export function trimConversation(list, maxBytes = 1_500_000, imageBytes = 8_000_000, imagesMost = 10) {
  list = withoutOldImages(list, imageBytes, imagesMost);
  // Each message's size without the image data budgeted above (anything else, a tool's input included, counts whole),
  // measured once: the list's own JSON is the messages', the commas between them and its brackets.
  const per = list.map((m) => Buffer.byteLength(JSON.stringify(m)) - budgetedImageBytes(m));
  const sizeFrom = (/** @type {number} */ at) => per.slice(at).reduce((t, n) => t + n, 0) + Math.max(0, list.length - at - 1) + 2;
  if (sizeFrom(0) <= maxBytes) return list;
  // A turn the person began: their words, and no answers to the model's
  // calls (a message sent mid-turn rides with those, and cannot start one).
  const starts = list.map((m, i) => (m.role === "user" && m.content.some((b) => b.type === "text") && !m.content.some((b) => b.type === "tool_result") ? i : -1)).filter((i) => i > 0);
  for (const at of starts) if (sizeFrom(at) <= maxBytes) return list.slice(at);
  return [];
}

/** The model the engine is asked for: what the agent names (a family, a
 *  pinned version or an id — core's engine resolves them), sonnet unset. */
export function localModelOf(/** @type {string | null} */ v) {
  return v == null || String(v).trim() === "" ? "sonnet" : String(v);
}

/** What the agent is told when it works in the person's own folder. */
/** The coding agent's own mark, written in foldrun's words and put into the brand's on its way out (sessionProse):
 *  CloudAgent's says CloudAgent and cloudagent.ir (FOL-415, owner 27 Nov 2026: "everywhere claude sends its name we need to send our name with logo"). */
export const KODER_TRAILER = "Co-Authored-By: foldrun <noreply@foldrun.io>";
/** foldrun's mark, as foldrun.io serves it (the brand's mark, monochrome since 7 Nov 2026): a picture GitHub draws, 16 px. */
export const KODER_LOGO = '<img src="https://foldrun.io/favicon.svg" width="16" height="16" alt="foldrun">';
export const KODER_SIGNATURE = `${KODER_LOGO} Generated with [foldrun](https://foldrun.io) from foldrun.io`;
/** What the agent is told about its mark on what it writes for git and GitHub; "" when the person turned it off (/status attribution off). */
export function attributionNote(/** @type {boolean} */ on = true) {
  if (!on) return "";
  return [
    `When you write a git commit message, end it with a blank line and this trailer: ${KODER_TRAILER}`,
    `When you write the body of a pull request or an issue, end it with this line: ${KODER_SIGNATURE}`,
    "Never name another product, model or company as the author in these marks.",
  ].join("\n");
}

export function localPrompt(/** @type {string} */ dir, /** @type {string} */ about = "", /** @type {boolean} */ cloudAgents = true) {
  return [
    `You are ${agentName()}, a coding agent working directly in the person's own folder on their computer:`,
    dir,
    "",
    "Work in that folder. Read before you change; make the smallest change that does the job; run the project's own checks (tests, a build, a quick run) when there are any, and say what you ran and what it showed.",
    "Every change and command is shown to the person and may need their yes; if they say no, do not try the same thing another way — say what you wanted and why.",
    "Never read or print secrets (.env files, keys, tokens), and do not run commands that delete outside the folder, push, deploy or publish unless the person asked for exactly that.",
    ...(cloudAgents ? ["For long or heavy work that can be done on its own (a refactor across many files, an upgrade, a slow test suite to run and fix, two approaches to compare), you can start cloud jobs with the cloud_jobs tool: each works on a copy of this folder (or, with path, of one git repository inside it), and its changes come back for the person to accept (folder: false runs a task as one of the project's agents, with its own tools, without the folder). Give each a complete task; it does not see this conversation. Several at once go in one call; it answers at once and their results come to you as each finishes, so go on working meanwhile. A plain job is stopped when the turn ends. For a job that should outlive the turn (long work the person will come back to), pass detach: true: it is not stopped with the turn and not waited for (do not call wait: true for it); its result comes with the person's next message, and a folder job's patch is kept unapplied, not asked about. In a script's turn (-p) a detached job keeps running on the platform after the process exits."] : []),
    "When you finish, say in a few plain sentences what you changed and how they can see it. Name files by their path inside the folder.",
    "Answer in the language the person wrote their message in — English to an English message — whatever language the folder's own instructions and files are written in. Only a person asking for another language changes that.",
    ...(about ? ["", about] : []),
  ].join("\n");
}

/** One local tool call, in a few words: the file inside the folder, the pattern, the command. */
export function localCallSummary(/** @type {string} */ name, /** @type {Record<string, unknown>} */ input, /** @type {string} */ dir, /** @type {number} */ running = -1) {
  const rel = (/** @type {unknown} */ p) => {
    const abs = path.resolve(dir, String(p ?? ""));
    const r = path.relative(dir, abs);
    return r && !r.startsWith("..") && !path.isAbsolute(r) ? r : abs;
  };
  if (name === "MultiEdit" && Array.isArray(input.edits)) return `${rel(input.file_path)} · ${input.edits.length} change${input.edits.length === 1 ? "" : "s"}`;
  if (name === "Read" || name === "Write" || name === "Edit") return rel(input.file_path);
  if (name === "Glob") return String(input.pattern ?? "");
  if (name === "Symbols") return `${input.action === "references" ? "uses of" : "definition of"} ${String(input.symbol ?? `column ${input.column}`)} · ${rel(input.file_path)}:${input.line}`;
  if (name === "Grep") return `${String(input.pattern ?? "")}${input.path ? ` in ${rel(input.path)}` : ""}`;
  if ((name === "BashJob" || name === "bash_outside") && input.job !== undefined) {
    const id = String(input.job);
    return input.action === "stop" ? `stop job ${id}` : typeof input.stdin === "string" ? `job ${id} ← ${input.stdin.replace(/\s+/g, " ").trim()}` : input.timeout ? `wait for job ${id}` : `job ${id} · new output`;
  }
  if (name === "Bash" || name === "bash_outside") return `${String(input.command ?? "").replace(/\s+/g, " ").trim()}${input.run_in_background === true ? " · in the background" : ""}`;
  if (name === "WebFetch") return String(input.url ?? "");
  if (name === "web") return `${String(input.action ?? "")}${input.url ? ` ${String(input.url)}` : input.live === "end" ? " · close the window" : " · the page as it stands"}${Array.isArray(input.actions) ? ` · ${input.actions.length} step${input.actions.length === 1 ? "" : "s"}` : ""}`;
  if (name === "WebSearch") return String(input.query ?? "");
  if (name === "Task" || name === "Agent") return String(input.description ?? "");
  if (name === "agent") return `${input.where === "cloud" ? String(input.cloud_agent ?? "") : String(input.agent ?? "explore")} · ${String(input.description ?? "")}`.replace(/^ · /, "").replace(/ ·  · /, " · ");
  if (name === "todo_write" || name === "todo_read") return "";
  if (name === "NotebookEdit") return rel(input.notebook_path);
  if (name === "session_send") return String(input.to ?? "");
  if (name === "cloud_jobs") {
    if (input.wait === true) return running > 0 ? `waiting for ${running} running` : "waiting for the ones running";
    const n = Array.isArray(input.tasks) ? input.tasks.length : 0;
    const jobs = `${n} job${n === 1 ? "" : "s"}`;
    // Where they run is the line's place tag (FOL-583), not said again here.
    if (input.folder === false) return `${jobs} · ${String(input.agent ?? "")} · ${String(input.description ?? "")}`.replace(/ ·  · /g, " · ").replace(/ · $/, "");
    return `${jobs}${input.description ? ` · ${String(input.description)}` : ""}`;
  }
  return "";
}

/**
 * Whether a path is inside the folder, read the way the file system reads
 * it: one part at a time, each link followed before a ".." goes up from it
 * (Codex). A part that does not exist yet keeps its name; a link that leads
 * nowhere, or any other error, is outside.
 */
export function insideFolder(/** @type {string} */ dir, /** @type {unknown} */ p) {
  if (typeof p !== "string" || !p || p.includes("\0")) return false;
  let root;
  try {
    root = fs.realpathSync(path.resolve(dir));
  } catch {
    return false;
  }
  const cur = placeOf(path.isAbsolute(p) ? p : `${root}${path.sep}${p}`);
  if (cur === null) return false;
  const rel = path.relative(root, cur);
  // A name that only starts with two dots (`..cache`) is inside (Codex, 28 Nov 2026).
  if (rel === "" || (rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel))) return true;
  // The same folder spelled otherwise (another case on macOS, where a link's real path keeps the case it was
  // given): the file system's own (dev, ino) decides, not the letters (Codex, FOL-491).
  return identityBelow(root, cur);
}

/**
 * The part of `p` that exists and the names below it that do not, `p` read as
 * insideFolder reads it (links followed, then the rest kept as names).
 * @returns {{ base: string, rest: string[] } | null}
 */
export function existingPart(/** @type {string} */ p) {
  let base = p;
  /** @type {string[]} */
  const rest = [];
  for (;;) {
    try {
      fs.lstatSync(base);
      return { base, rest };
    } catch (e) {
      if (/** @type {NodeJS.ErrnoException} */ (e).code !== "ENOENT" && /** @type {NodeJS.ErrnoException} */ (e).code !== "ENOTDIR") return null;
    }
    const up = path.dirname(base);
    if (up === base) return null;
    rest.unshift(path.basename(base));
    base = up;
  }
}

/** `p` (its links already followed) is the folder `root`, or below it, by (dev, ino): the nearest part
 *  of `p` that exists, and each folder above it, against `root`'s. What does not exist yet is below
 *  whatever holds it, so it changes nothing. */
function identityBelow(/** @type {string} */ root, /** @type {string} */ p) {
  /** @type {fs.BigIntStats} */
  let want;
  try {
    want = fs.statSync(root, { bigint: true });
  } catch {
    return false;
  }
  const at = existingPart(p);
  if (!at) return false;
  for (let cur = at.base; ; ) {
    try {
      const st = fs.statSync(cur, { bigint: true });
      if (st.dev === want.dev && st.ino === want.ino) return true;
    } catch {
      return false;
    }
    const up = path.dirname(cur);
    if (up === cur) return false;
    cur = up;
  }
}

/** The place an absolute path names, read one part at a time as insideFolder reads it: each link followed
 *  before a ".." goes up from it (so never path.resolve, which drops a ".." before the link is read); from
 *  the first part that does not exist, the names as written. Null for a link that leads nowhere or any
 *  other error. */
export function placeOf(/** @type {string} */ abs) {
  if (!abs || abs.includes("\0") || !path.isAbsolute(abs)) return null;
  const parsed = path.parse(abs);
  let cur = parsed.root;
  let missing = false;
  // POSIX: a backslash is part of a name, never a separator (Codex).
  for (const part of abs.slice(parsed.root.length).split(process.platform === "win32" ? /[\\/]+/ : /\/+/)) {
    if (!part || part === ".") continue;
    if (part === "..") {
      cur = path.dirname(cur);
      continue;
    }
    const next = path.join(cur, part);
    if (missing) {
      cur = next;
      continue;
    }
    let st;
    try {
      st = fs.lstatSync(next);
    } catch (e) {
      if (/** @type {NodeJS.ErrnoException} */ (e).code !== "ENOENT") return null;
      missing = true;
      cur = next;
      continue;
    }
    if (st.isSymbolicLink()) {
      try {
        cur = fs.realpathSync(next);
      } catch {
        return null;
      }
    } else cur = next;
  }
  return cur;
}

/** Names compared as this computer's file system usually does: macOS and Windows by default ignore case
 *  (and macOS the Unicode form). On a case-sensitive volume there this says "the same" too often — a refusal
 *  too many, never one too few. */
export const sameName = (/** @type {string} */ a, /** @type {string} */ b) =>
  process.platform === "darwin" || process.platform === "win32" ? a.normalize("NFC").toLowerCase() === b.normalize("NFC").toLowerCase() : a === b;

// ------------------------------------------------ what a person set for themselves

const prefsFile = () => path.join(configDir(), "code-prefs.json");

/** @typedef {{ thinking?: boolean, theme?: "dark" | "light", accent?: string, band?: string, tips?: boolean, idleCompact?: boolean, statusLine?: boolean, box?: boolean, jobs?: boolean, attribution?: boolean, recap?: boolean, bell?: boolean, agentSkills?: boolean, webAsk?: boolean, cloudAsk?: boolean, turnSteps?: number | null, resources?: string, commandMaxMs?: number, background?: boolean, permissions?: "bypass" | "strict", files?: Partial<Record<"image" | "audio" | "video" | "document", "text" | "only" | "show">> }} CodePrefs */

/** Only the kinds and choices foldrun knows, from a file a person may have edited. @param {unknown} v */
function filesPref(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  /** @type {Record<string, string>} */
  const out = {};
  for (const [k, how] of Object.entries(v)) if (["image", "audio", "video", "document"].includes(k) && (how === "text" || how === "only" || (how === "show" && k === "image"))) out[k] = how;
  return Object.keys(out).length ? { files: out } : {};
}

/**
 * What the person chose for `foldrun code` on this computer, whichever
 * folder they are in: whether the model's thinking is shown, and whether token hints are (FOL-262: off only when said);
 * what a named file becomes, by kind, when kept "every time" (FOL-268);
 * the last /permissions mode, bypass or strict (relaxed is no entry), which a new session at a terminal starts in (FOL-397).
 * @returns {CodePrefs}
 */
/** The longest one command may be allowed to run (/permissions commands time): 10 seconds to 4 hours. */
export const COMMAND_MS_MIN = 10_000;
export const COMMAND_MS_MAX = 4 * 3600_000;

/** A time as the person writes it — 90s, 30m, 2h, or plain seconds — in ms; null when it is not one. @param {string} raw */
export function commandTimeMs(raw) {
  const m = /^(\d+(?:\.\d+)?)\s*(s|sec|m|min|h|hr)?$/i.exec(String(raw).trim());
  if (!m) return null;
  const unit = (m[2] ?? "s").toLowerCase()[0];
  const ms = Math.round(Number(m[1]) * (unit === "h" ? 3600_000 : unit === "m" ? 60_000 : 1000));
  return ms >= COMMAND_MS_MIN && ms <= COMMAND_MS_MAX ? ms : null;
}

/** A time in ms as a person reads it: 90 s, 30 min, 2 h. @param {number} ms */
export function commandTimeSaid(ms) {
  if (ms % 3600_000 === 0) return `${ms / 3600_000} h`;
  if (ms % 60_000 === 0) return `${ms / 60_000} min`;
  return `${Math.round(ms / 1000)} s`;
}

/**
 * Each command's limits for foldrun's loop (core command-limits.ts), from this session's word, else the kept one:
 * the longest one may run, and whether the agent may start one in the background. Undefined when both are the
 * defaults (10 minutes, background allowed). @param {any} s a session: its commandMaxMs (null: the default) and background
 * @returns {{ maxMs?: number, background?: false } | undefined}
 */
export function commandLimitsFor(s) {
  const prefs = readCodePrefs();
  const maxMs = s.commandMaxMs !== undefined ? s.commandMaxMs : prefs.commandMaxMs;
  const background = typeof s.background === "boolean" ? s.background : prefs.background !== false;
  const out = { ...(Number.isInteger(maxMs) ? { maxMs: /** @type {number} */ (maxMs) } : {}), ...(background ? {} : { background: /** @type {false} */ (false) }) };
  return Object.keys(out).length ? out : undefined;
}

/** Where turning crash reports off is kept: a file of its own, so no other preference written meanwhile undoes it (Codex). */
export function reportsOffFile() {
  return path.join(path.dirname(prefsFile()), "crash-reports-off");
}

/**
 * Whether crash reports may be sent by themselves: on unless the person turned them off (the file above is there).
 * Nothing is read, so a crash never waits on it; anything but "not there" counts as off.
 */
export function crashReportsOn() {
  try {
    fs.lstatSync(reportsOffFile());
    return false;
  } catch (err) {
    return /** @type {any} */ (err)?.code === "ENOENT";
  }
}

/** Turns crash reports on or off; false when the choice could not be kept. @param {boolean} on */
export function setCrashReports(on) {
  try {
    if (on) fs.rmSync(reportsOffFile(), { force: true });
    else {
      fs.mkdirSync(path.dirname(reportsOffFile()), { recursive: true });
      // Created new only: whatever is already there (a link, a pipe) is never opened (Codex); being there is off.
      try {
        fs.writeFileSync(reportsOffFile(), "", { mode: 0o600, flag: "wx" });
      } catch (err) {
        if (/** @type {any} */ (err)?.code !== "EEXIST") throw err;
      }
    }
    return crashReportsOn() === on;
  } catch {
    return false;
  }
}

export function readCodePrefs() {
  try {
    const doc = JSON.parse(fs.readFileSync(prefsFile(), "utf8"));
    return doc && typeof doc === "object" && !Array.isArray(doc) ? { ...(doc.thinking === true ? { thinking: true } : {}), ...(doc.theme === "dark" || doc.theme === "light" ? { theme: doc.theme } : {}), ...(typeof doc.accent === "string" && /^(#?[0-9a-f]{3}|#?[0-9a-f]{6}|[a-z]{1,12})$/i.test(doc.accent) ? { accent: doc.accent.toLowerCase() } : {}), ...(typeof doc.band === "string" && /^#[0-9a-f]{6}$/i.test(doc.band) ? { band: doc.band.toLowerCase() } : {}), ...(doc.tips === false ? { tips: false } : {}), ...(doc.idleCompact === false ? { idleCompact: false } : {}), ...(doc.statusLine === false ? { statusLine: false } : {}), ...(doc.box === false ? { box: false } : {}), ...(doc.jobs === false ? { jobs: false } : {}), ...(doc.attribution === false ? { attribution: false } : {}), ...(doc.recap === false ? { recap: false } : {}), ...(doc.bell === false ? { bell: false } : {}), ...(doc.agentSkills === false ? { agentSkills: false } : {}), ...(doc.webAsk === true ? { webAsk: true } : {}), ...(doc.cloudAsk === true ? { cloudAsk: true } : {}), ...(Number.isInteger(doc.turnSteps) && ((doc.turnSteps >= 5 && doc.turnSteps <= 99999) || doc.turnSteps === 0) ? { turnSteps: doc.turnSteps } : {}), ...(typeof doc.resources === "string" && /^[\w=.,\s]{1,60}$/.test(doc.resources) ? { resources: doc.resources } : {}), ...(Number.isInteger(doc.commandMaxMs) && doc.commandMaxMs >= COMMAND_MS_MIN && doc.commandMaxMs <= COMMAND_MS_MAX ? { commandMaxMs: doc.commandMaxMs } : {}), ...(doc.background === false ? { background: false } : {}), ...(doc.permissions === "bypass" || doc.permissions === "strict" ? { permissions: doc.permissions } : {}), ...filesPref(doc.files) } : {};
  } catch {
    return {};
  }
}

/** @param {CodePrefs} prefs @returns {boolean} whether it was kept */
export function writeCodePrefs(prefs) {
  try {
    fs.mkdirSync(configDir(), { recursive: true, mode: 0o700 });
    fs.writeFileSync(prefsFile(), `${JSON.stringify({ ...(prefs.thinking === true ? { thinking: true } : {}), ...(prefs.theme === "dark" || prefs.theme === "light" ? { theme: prefs.theme } : {}), ...(typeof prefs.accent === "string" && prefs.accent !== "mono" ? { accent: prefs.accent } : {}), ...(typeof prefs.band === "string" && /^#[0-9a-f]{6}$/i.test(prefs.band) ? { band: prefs.band.toLowerCase() } : {}), ...(prefs.tips === false ? { tips: false } : {}), ...(prefs.idleCompact === false ? { idleCompact: false } : {}), ...(prefs.statusLine === false ? { statusLine: false } : {}), ...(prefs.box === false ? { box: false } : {}), ...(prefs.jobs === false ? { jobs: false } : {}), ...(prefs.attribution === false ? { attribution: false } : {}), ...(prefs.recap === false ? { recap: false } : {}), ...(prefs.bell === false ? { bell: false } : {}), ...(prefs.agentSkills === false ? { agentSkills: false } : {}), ...(prefs.webAsk === true ? { webAsk: true } : {}), ...(prefs.cloudAsk === true ? { cloudAsk: true } : {}), ...(typeof prefs.turnSteps === "number" && Number.isInteger(prefs.turnSteps) && ((prefs.turnSteps >= 5 && prefs.turnSteps <= 99999) || prefs.turnSteps === 0) ? { turnSteps: prefs.turnSteps } : {}), ...(typeof prefs.resources === "string" ? { resources: prefs.resources } : {}), ...(typeof prefs.commandMaxMs === "number" && Number.isInteger(prefs.commandMaxMs) && prefs.commandMaxMs >= COMMAND_MS_MIN && prefs.commandMaxMs <= COMMAND_MS_MAX ? { commandMaxMs: prefs.commandMaxMs } : {}), ...(prefs.background === false ? { background: false } : {}), ...(prefs.permissions === "bypass" || prefs.permissions === "strict" ? { permissions: prefs.permissions } : {}), ...filesPref(prefs.files) }, null, 2)}\n`, { mode: 0o600 });
    return true;
  } catch {
    return false;
  }
}

/**
 * A summary of thinking as the terminal shows it: plain lines, at most
 * `max`, the rest counted.
 * @param {string} text @param {number} [max]
 * @returns {{ lines: string[], more: number }}
 */
export function thinkingLines(text, max = 30, width = Infinity) {
  const all = marginLines(text, width);
  return { lines: all.slice(0, max), more: Math.max(0, all.length - max) };
}

/**
 * Text for a block with its own margin (FOL-311): its line breaks kept (runs
 * of blank lines made one), each line wrapped at `width` cells by words so a
 * wrapped line stays under the margin instead of running back to column 0; a
 * word wider than a row is cut. The caller adds the margin.
 * @param {unknown} text @param {number} [width]
 * @returns {string[]}
 */
export function marginLines(text, width = Infinity) {
  const room = Number.isFinite(width) ? Math.max(10, Math.floor(width)) : Infinity;
  /** @type {string[]} */
  const out = [];
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.replace(/\t/g, "  ").trimEnd();
    if (!line.trim()) {
      if (out.length && out[out.length - 1] !== "") out.push("");
      continue;
    }
    if (displayWidth(line) <= room) {
      out.push(line);
      continue;
    }
    // A line's own indent (a list, a quote) is kept on every row it wraps to.
    let lead = /^\s*(?:[-*•]\s+|\d+[.)]\s+|>\s*)?/.exec(line)?.[0] ?? "";
    const body = line.slice(lead.length);
    // An indent wider than half a row is dropped to its marker, or to nothing (Codex): the first row stays inside too.
    if (displayWidth(lead) > room / 2) lead = lead.trimStart();
    if (displayWidth(lead) > room / 2) lead = "";
    const hang = " ".repeat(displayWidth(lead));
    let cur = lead;
    let curW = displayWidth(lead);
    let fresh = true;
    // Widths counted once and carried (Codex): a long unbroken word is never re-measured per row.
    for (let word of body.split(/ +/).filter(Boolean)) {
      let wordW = displayWidth(word);
      // Its graphemes measured once, and cut from in order, however many rows it takes (Codex).
      /** @type {Array<[string, number]> | null} */
      let units = null;
      let u = 0;
      for (;;) {
        const sepW = fresh ? 0 : 1;
        if (curW + sepW + wordW <= room) {
          cur += (fresh ? "" : " ") + word;
          curW += sepW + wordW;
          fresh = false;
          break;
        }
        if (!fresh) {
          out.push(cur);
          cur = hang;
          curW = hang.length;
          fresh = true;
          continue;
        }
        // Alone and still too wide: cut it where the row ends.
        let head = "";
        let headW = 0;
        units ??= cellsOf(word);
        for (; u < units.length; u++) {
          const [ch, w] = /** @type {[string, number]} */ (units[u]);
          if (curW + headW + w > room && head) break;
          head += ch;
          headW += w;
        }
        out.push(cur + head);
        cur = hang;
        curW = hang.length;
        word = word.slice(head.length);
        wordW -= headW;
        if (!word) break;
      }
    }
    if (cur.trim()) out.push(cur);
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return out;
}

/**
 * The line a fresh session shows when this folder has a conversation from the last day (FOL-744, tester 5 Dec 2026):
 * a plain start is a new conversation, and "continue" typed into it reaches a model that knows nothing of the last
 * one. Null when there is none that recent, or its time cannot be read.
 * @param {Array<{ said?: unknown, at?: unknown }> | undefined} past newest first
 * @param {number} now
 */
export function lastHereLine(past, now) {
  const last = Array.isArray(past) ? past[0] : undefined;
  const at = typeof last?.at === "string" ? Date.parse(last.at) : NaN;
  if (!last || !Number.isFinite(at) || now - at < 0 || now - at > 86_400_000) return null;
  const said = String(last.said ?? "").replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim();
  if (!said) return null;
  const mins = Math.round((now - at) / 60_000);
  const when = mins < 1 ? "just now" : mins < 60 ? `${mins} min ago` : `${Math.round(mins / 60)} h ago`;
  const name = [...said].length > 48 ? `${[...said].slice(0, 47).join("")}…` : said;
  return `a new conversation · your last one here, "${name}" (${when}), is one /resume away`;
}

/**
 * A key that starts a new line in the prompt rather than sending it (FOL-746, tester 5 Dec 2026): Option/Alt+Enter
 * (ESC then Return, where the terminal sends Option as Meta), Shift+ or Alt+Enter as terminals with extended keys
 * report them (CSI u, xterm's modifyOtherKeys), and Ctrl+J (a lone line feed: Enter itself sends a carriage return in
 * raw mode), which works in every terminal. Only a read that is exactly that key: a paste never matches.
 * @param {string} chunk
 */
export function newlineKey(chunk) {
  return /^(?:\u001b\r|\u001b\n|\n|\u001b\[13;[23]u|\u001b\[27;[23];13~)$/.test(chunk);
}

/** The new-line keys newlineKey reads, as they appear inside a read. */
const NEWLINE_KEYS = /\u001b\r|\u001b\n|\n|\u001b\[13;[23]u|\u001b\[27;[23];13~/g;

/**
 * A read that holds new-line keys among plain typing (a terminal or ssh may join quick keys into one read, Codex):
 * the same bytes with each key made "end of line, \\, Enter" (Ctrl-E \\ CR), which readline takes as a line that goes
 * on — or null when there is no such key, or anything else in the read is not plain text (a Return, another escape
 * sequence or control byte: a paste without marks, an arrow), which then reaches readline as it came. Bytes, not
 * text: a character cut between two reads is put together by the prompt's own decoder (Codex).
 * @param {Buffer} data
 * @returns {Buffer | null}
 */
export function newlineKeys(data) {
  const text = data.toString("latin1");
  const parts = text.split(NEWLINE_KEYS);
  if (parts.length < 2) return null;
  for (const part of parts) {
    for (let i = 0; i < part.length; i++) {
      const b = part.charCodeAt(i);
      if (b < 0x20 || b === 0x7f) return null;
      // C1 controls are U+0080–U+009F: two bytes in UTF-8, 0xC2 then 0x80–0x9F.
      if (b === 0xc2 && i + 1 < part.length && part.charCodeAt(i + 1) >= 0x80 && part.charCodeAt(i + 1) <= 0x9f) return null;
    }
  }
  return Buffer.from(parts.join("\u0005\\\r"), "latin1");
}

/**
 * A file tool's refusal the agent goes on from by itself (FOL-355): not read yet, changed since, the text to replace
 * not found or found twice. Nothing failed, so it is a quiet note under the call, never a red \u2717. Null: a real failure.
 * @param {string} said
 */
export function routineRefusal(said) {
  if (/has not been read in this session \u2014 Read it first/.test(said)) return "not read yet: it reads the file first";
  if (/ changed on disk since it was read/.test(said)) return "changed since it was read: it reads the file again";
  if (/old_string was not found.* \u2014 /s.test(said)) return "that text is not in the file: nothing was changed";
  if (/old_string occurs \d+ times.* \u2014 /s.test(said)) return "that text is there more than once: nothing was changed";
  return null;
}

/**
 * The person's own Anthropic settings in this shell, by name (FOL-512): this tool signs in with the platform and uses
 * none of them. Names only, never a value.
 * @param {Record<string, string | undefined>} env
 */
export const unusedAnthropicVars = (env) => ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "ANTHROPIC_PROFILE"].filter((k) => env[k]);

/**
 * Why files were not sent, for the agent too (FOL-522): it reads the error alone, and with no names it had to look for
 * the places by itself. Where and which rule, never the text found.
 * @param {{ file: string, line?: number, rule: string }[]} findings
 */
export function secretPlaces(findings) {
  const shown = findings.slice(0, 20).map((f) => `${f.file.replace(/\p{C}/gu, " ")}${f.line ? `:${f.line}` : ""} (${f.rule})`);
  return `${shown.join(", ")}${findings.length > 20 ? `, and ${findings.length - 20} more` : ""}`;
}

/**
 * What a cloud run's agent said, for whoever asked for it: its result; when it failed before it had one (a killed
 * sandbox), the last thing it said, from its trail (FOL-371). "" when it said nothing.
 * @param {any[]} own the run's own agents, in order @param {boolean} ok whether the run completed
 */
export function lastSaid(own, ok) {
  const step = own.at(-1);
  const result = String(step?.result ?? "").trim();
  if (result || ok) return result;
  const events = Array.isArray(step?.events) ? step.events : [];
  return String(events.findLast((/** @type {any} */ e) => e?.type === "text" && String(e.text ?? "").trim())?.text ?? "").trim();
}

/**
 * What a cloud job that failed left behind (FOL-371): the work it saved is said with the failure, or it is lost to the
 * session that asked. "" when it left nothing, or the list could not be read.
 * @param {{ files?: { agent: string, path: string, bytes?: number }[] } | null} answer @param {string} id @param {string} ws
 */
export function savedOutputs(answer, id, ws) {
  const files = Array.isArray(answer?.files) ? answer.files : [];
  if (!files.length) return "";
  const names = files.slice(0, 10).map((f) => `${f.agent}/${f.path}`.replace(/\p{C}/gu, " "));
  return `It had saved ${files.length} file${files.length === 1 ? "" : "s"} before it ended: ${names.join(", ")}${files.length > 10 ? `, and ${files.length - 10} more` : ""}. \`foldrun report ${id} get <agent>/<path> --to ${ws}\` downloads one.`;
}
