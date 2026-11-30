// The parts of `foldrun code` that make a session easy to work in (19 Nov
// 2026): a prompt that remembers what you typed (↑, kept between
// sessions), Tab completion of /commands and @paths, a paste of many lines
// kept as one message, a trailing \ to go on to the next line, `!command`
// run in the folder with its output sent along with the next message, a
// colored diff before applying, and the last conversation of a folder kept
// so `--continue` picks it up. Pure helpers here; commands.mjs wires them.

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { configDir } from "./credentials.mjs";

/** Every slash command, with what it does — /help prints this list. */
/** The commands, in the groups /help shows (FOL-263; owner, 24 Nov 2026: "i think we need to orgnize them"). */
export const CODE_GROUPS = [
  { group: "Where & how", commands: [
    ["/where [local|local+cloud|cloud|send <task>|web here|cloud]", "where this session works (and web here|cloud: where the agent's web search, fetch and browse run — the cloud by default): this computer only (the agent sends nothing to the cloud), this computer with agents in the cloud, or the cloud (on a copy; you apply what comes back) — send <task> sends one task to the cloud and you stay where you are"],
    ["/model [<model>|effort <level>|thinking on|off|theme auto|dark|light]", "the model and how it thinks: Default, Max, Fast or any model behind foldrun's proxy (/model deepseek/deepseek-chat sets it straight away); effort: how hard it thinks — low, medium, high, xhigh, max, or default (the model's own), the effort: line of the agent's file, here and in the cloud; thinking on|off: a summary of its thinking above each reply, in teal italics (off by default, remembered for you on this computer; /export --thinking writes it too); theme auto|dark|light: the colours of your message's band — auto follows the terminal (COLORFGBG), dark or light sets it"],
  ] },
  { group: "Give it a job", commands: [
    ["/plan <task>", "the agent reads and says how it would do it — nothing is changed or run (this computer)"],
    ["/goal <what must be true>", "set a goal: the agent keeps going turn after turn until it is met — /goal --check \"<command>\" <goal> takes it as met only when your command exits 0; /goal clear drops it"],
    ["/review", "have the agent review what is changed in the folder and not committed — it reports, it changes nothing"],
    ["/init", "have the agent write (or bring up to date) this folder's AGENTS.md: what it is, how to build, test and run it"],
  ] },
  { group: "What it can use", commands: [
    ["/permissions [strict|relaxed|web ask|bypass|sandbox …|resources …|rm <n>|reset]", "what the agent may do without asking (web ask|bypass: whether its search, fetch and cloud browse are asked first — not by default) (and resources: the CPU and memory this computer allows foldrun): strict asks for every command, relaxed lets the ones that only look run; sandbox [on|off|allow <site>|deny <site>]: the walls its commands run in on this computer; the rules kept for this folder (rm <n>; reset asks everything again)"],
    ["/setup [instructions|skills|agents|mcp …|dirs [path]|check]", "what the agent reads and reaches here — instructions: the files it reads (AGENTS.md, CLAUDE.md); skills: the ones this folder holds (/<skill> [what to do] uses one); agents: the sub-agents it can hand a job to, and your project's agents a cloud job can run as; mcp [on|off|tools|add|rm …]: MCP servers, each started only with your yes, every tool call asked; dirs [path]: another folder it may read without asking; check: what a session needs (node, git, the folder, your sign-in, the project and its agent)"],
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
    ["/status [cost|explain|usage|context|tips on|off|line on|off|jobs on|off|attribution on|off]", "this session: turns, model, where it works, the account — cost: what it spent; explain: where it went, row by row; usage: your foldrun plan and the credit left; context: what fills the agent's context; tips on|off: a line before a turn that re-reads the whole conversation; line on|off: the status line under the prompt; jobs on|off: a row with a spinner for each background job (here, outside the sandbox, cloud) under the working line, on by default; attribution on|off: koder's mark on what it writes — the trailer Co-Authored-By: koder <noreply@foldrun.io> on commits, a line Generated with koder from foldrun.io on pull requests and issues, a line on an exported conversation; on by default"],
    ["/sessions [send <id> <text>|read|trust <id>|untrust <id>]", "this session's id and the other sessions of this project on this computer — send messages one (the agent can too, when you ask it); read shows what they sent this one; trust lets one's messages in without asking (into a running turn, or a turn of their own), its answer sent back"],
  ] },
  { group: "App", commands: [
    ["/help", "these commands"],
    ["/update [now|check|auto on|off|restart]", "foldrun itself: now takes the latest release (a new major too) and starts again on this conversation; check only asks; auto on|off is whether it updates itself once a day; restart starts again on this folder, place, account, agent and conversation (typed during a turn, now and restart wait for it to end)"],
    ["/quit", "leave — exit or quit typed alone too (Ctrl-D too)"],
  ] },
];

/** Every command, in /help's order: [name with its words, what it does]. */
export const CODE_COMMANDS = CODE_GROUPS.flatMap((g) => g.commands);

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
 *   /todos and /goal alone), or a setting of your own screen (/status
 *   line|tips|jobs). Nothing here asks a question, opens a list, changes what the running turn reads (the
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
 *   past?: Array<{ said: string, at?: string }>, turns?: Array<{ turn: number, label: string }>,
 *   todos?: Array<{ content: string, status?: string }>, queue?: string[], mcp?: Array<{ name: string, state: string, source?: string }>,
 *   explained?: boolean, tips?: boolean, repo?: boolean, line?: boolean, patch?: string, effort?: string, auto?: boolean, update?: string }} st
 * @returns {{ title: string, subtitle: string, choices: Array<{ v: string, name: string, note: string, ask?: string, optional?: boolean, path?: boolean }>, tick: string | null, start: string, search?: { prefix: string, name: string, note: string, hint: string } } | null}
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

export function commandMenu(name, st) {
  const clip = (/** @type {string} */ x) => String(x).replace(/\s+/g, " ").trim().slice(0, 60);
  switch (name) {
    case "/model":
      // The model, how hard it thinks, and whether its thinking shows: one command (FOL-263, owner).
      return {
        title: "The model",
        subtitle: "/model <model> · effort <level> · second <provider/model> · thinking on|off types it straight away",
        choices: [
          { v: "/model", name: "Model…", note: "Default, Max, Fast or any model behind foldrun's proxy" },
          { v: "/model effort", name: "How hard it thinks…", note: st.effort ? `now ${st.effort === "default" ? "the model's own" : st.effort}` : "low to max, or the model's own" },
          { v: st.thinking === true ? "/model thinking off" : "/model thinking on", name: st.thinking === true ? "Hide its thinking" : "Show its thinking", note: st.thinking === true ? "replies only" : "a summary, in teal italics, above each reply" },
          { v: "/model second", name: "A second opinion…", note: "another provider's model debates and reviews code when the agent asks" },
        ],
        tick: null,
        start: "/model",
      };
    case "/setup":
      // What the agent reads and reaches here: one command (FOL-263; owner's yes to /setup, 24 Nov 2026).
      return {
        title: "What the agent reads and reaches",
        subtitle: "/setup instructions · skills · agents · mcp · dirs <path> · check types it straight away",
        choices: [
          { v: "/setup instructions", name: "Instructions", note: "the files it reads here (AGENTS.md, CLAUDE.md)" },
          { v: "/setup skills", name: "Skills", note: "the ones this folder holds — /<skill> uses one" },
          { v: "/setup agents", name: "Sub-agents", note: "the agents it can hand a job to" },
          { v: "/setup mcp", name: "MCP servers", note: "start, stop, add or remove one" },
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
            ? { v: "/update auto on", name: "Turn auto-update on", note: "now off · once a day, patches and features install themselves" }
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
          { v: "/permissions steps ", name: "Steps per turn…", note: st.turnSteps ? `a turn stops after ${st.turnSteps}; off takes it away` : "no limit (the default); a number stops a turn there", ask: "a number of steps, or off" },
        ],
        tick: st.bypass === true ? "/permissions bypass" : st.strict === true ? "/permissions strict" : "/permissions relaxed",
        start: "/permissions ",
      };
    case "/status":
      // One command for what the session is, has spent and holds (FOL-263: /cost, /usage, /context went in).
      return {
        title: "This session",
        subtitle: "/status cost · explain · usage · context · tips on|off · line on|off · jobs on|off · attribution on|off types it straight away",
        choices: [
          { v: "/status", name: "The session", note: "turns, model, where it works, the account" },
          { v: "/status cost", name: "What it spent", note: "turns here and in the cloud" },
          { v: "/status explain", name: "Where it went", note: "row by row: model calls, tokens, the cache, the hints given" },
          { v: "/status usage", name: "Plan and credit", note: "your foldrun plan and what is left" },
          { v: "/status context", name: "What fills the context", note: "instructions, skills, the conversation" },
          { v: st.tips === false ? "/status tips on" : "/status tips off", name: st.tips === false ? "Token hints on" : "Token hints off", note: "a line before a turn that re-reads the conversation" },
          { v: st.line === false ? "/status line on" : "/status line off", name: st.line === false ? "Status line on" : "Status line off", note: "the line under the prompt" },
          { v: st.jobs === false ? "/status jobs on" : "/status jobs off", name: st.jobs === false ? "Background jobs on" : "Background jobs off", note: "a row each, with a spinner, under the working line" },
          { v: st.attribution === false ? "/status attribution on" : "/status attribution off", name: st.attribution === false ? "koder's mark on" : "koder's mark off", note: "Co-Authored-By: koder on commits, a koder line on pull requests and issues" },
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
          { v: "/sessions send ", name: "Send a message…", note: "it waits until that session's person sends their next message", ask: "<id> <text>" },
          { v: "/sessions read", name: "Read what they sent", note: "messages other sessions sent this one" },
          { v: "/sessions trust ", name: "Trust a session…", note: "its messages come in without asking, and get the answer back", ask: "<id>" },
          { v: "/sessions trust", name: "Trusted sessions", note: "the ones trusted in this conversation (/sessions untrust <id> ends one)" },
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
        subtitle: "/setup mcp on|off|restart|tools|forget <name> · add · rm types it straight away",
        choices: [
          { v: "/setup mcp ", name: "List them", note: "every server, whether it runs, its tools" },
          ...servers.flatMap((x) => [
            { v: `/setup mcp ${x.state === "on" ? "off" : "on"} ${x.name}`, name: `${x.state === "on" ? "Stop" : "Start"} ${clip(x.name)}`, note: x.state === "on" ? "running now" : x.state === "waiting" ? "waits for your yes" : "not running" },
            ...(x.state === "on" ? [{ v: `/setup mcp tools ${x.name}`, name: `Tools of ${clip(x.name)}`, note: "what it offers the agent" }, { v: `/setup mcp restart ${x.name}`, name: `Restart ${clip(x.name)}`, note: "stop it and start it again" }] : []),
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
          ...past.map((e, i) => ({ v: `/resume ${i + 1}`, name: `${i + 1}. ${clip(e.said)}`, note: `${String(e.at ?? "").slice(0, 16).replace("T", " ")}${e.onlyThere ? " · in the cloud" : ""}` })),
        ],
        tick: null,
        start: "/resume ",
        search,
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
export const MENU_COMMANDS = ["/where", "/model", "/permissions", "/setup", "/undo", "/resume", "/export", "/todos", "/status", "/sessions", "/help", "/update"];

/** @param {{ steers?: boolean, extra?: Array<{ name: string, hint?: string, desc: string }> }} [o] steers: Enter sends into a running turn (foldrun's own loop, FOL-213); extra: the folder's own commands and skills. */
export function helpText({ steers = false, extra = [] } = {}) {
  const own = extra.map((x) => [`${x.name}${x.hint ? ` ${x.hint}` : ""}`, x.desc]);
  const w = Math.min(30, Math.max(...[...CODE_COMMANDS, ...own].map(([c]) => c.length)));
  const tips = steers ? CODE_TIPS.map((t) => (t.startsWith("typing while a turn runs") ? "typing while a turn runs: Enter sends it into the turn — the agent reads it after what it is doing now; Tab queues it as a message of its own for after the turn (/queue); a /command is never sent: it runs beside the turn (/status, /help …), or after it when it changes the session; / and @ open the same lists as the prompt" : t)) : CODE_TIPS;
  const rows = (/** @type {string[][]} */ list) => list.map(([c, d]) => `${c.padEnd(w)}  ${d}`);
  const mark = (/** @type {string} */ c) => (MENU_COMMANDS.includes(String(c).split(" ")[0] ?? "") ? `▸ ${c}` : `  ${c}`);
  // In groups, by what the person is doing (FOL-263).
  const groups = CODE_GROUPS.flatMap((g) => ["", g.group, ...rows(g.commands.map(([c, d]) => [mark(c), d]))]);
  return ["typed alone, a command marked ▸ opens a list to choose from (↑↓, Enter); typed with its words, it runs straight away", ...groups, ...(own.length ? ["", "this folder's own:", ...rows(own)] : []), "", ...tips].join("\n");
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
export const MARKS = Object.freeze({ sent: "❯", sentBar: "┃", answer: "◆", gutter: "│" });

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
 * The cells the mark takes before a sent row, from the cells a row may use (one short of the width, so the last
 * column is never written): "  ❯ " is 4, a compact "❯ " is 2, and on a terminal too narrow for either, 0 — the
 * words alone. sentRows wraps and bandRows draws by this same budget, so no word is cut after being wrapped.
 * @param {number} columns
 * @returns {0 | 2 | 4}
 */
export function bandLead(columns) {
  const avail = Math.max(1, Math.floor(columns) || 80) - 1;
  return avail >= 14 ? 4 : avail >= 6 ? 2 : 0;
}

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

/** Mark every saved conversation `context` (in whichever folder) as having read outside content, before the one
 *  record that says so goes (a start of it that ran, found after a restart: FOL-461, Codex round 30 #5). True when
 *  the mark is on disk, or there was no saved entry to mark (no file); false when it could not be written — or the
 *  file could not be read or is not the object it should be, where readSessions' {} would have answered "nothing to
 *  mark" and let the record go (Codex round 31 #5). */
export function markSessionOutside(file, context) {
  try {
    let text;
    try {
      text = fs.readFileSync(file, "utf8");
    } catch (err) {
      if (/** @type {any} */ (err)?.code === "ENOENT") return true;
      return false;
    }
    const all = JSON.parse(text);
    if (!all || typeof all !== "object" || Array.isArray(all)) return false;
    let changed = false;
    for (const e of Object.values(all)) {
      if (e && typeof e === "object" && e.context === context && e.outsideSeen !== true) {
        e.outsideSeen = true;
        changed = true;
      }
    }
    if (changed) writePrivate(file, JSON.stringify(all, null, 2));
    return true;
  } catch {
    return false;
  }
}

// ------------------------------------------------------------- appearance
// What a person sees of a turn (19 Nov 2026, owner: "so the user knows
// what is going on, without leaking technical information"): plain verbs,
// paths as the folder knows them, times and money a person reads at a
// glance. The sandbox's own paths, pods and run ids stay on /status and
// the run page.

const VERBS = /** @type {Record<string, string>} */ ({
  Bash: "Run", bash: "Run", Read: "Read", Edit: "Edit", MultiEdit: "Edit", Write: "Write", NotebookEdit: "Edit",
  Grep: "Search", Glob: "Find", LS: "List", WebFetch: "Fetch", WebSearch: "Search the web", web: "Web",
  Task: "Delegate", Agent: "Delegate", TodoWrite: "Plan", install: "Install", ask: "Ask you", cloud_jobs: "Cloud run", foldrun_docs: "Read foldrun docs", session_send: "Message a session",
  agent: "Sub-agent", todo_write: "Todos", todo_read: "Todos", bash_outside: "Unsandboxed run",
});

/**
 * A command call's name by where it runs (FOL-606): "Sandbox run", "Unsandboxed run", "Cloud run"; null for any
 * other tool (it keeps its own name and its place tag). cloud_jobs is always a cloud run, whatever its place.
 * @param {unknown} name @param {unknown} place
 * @returns {"Sandbox run" | "Unsandboxed run" | "Cloud run" | null}
 */
export function runLabel(name, place) {
  const n = String(name ?? "");
  if (n === "cloud_jobs") return "Cloud run";
  if (n !== "Bash" && n !== "bash" && n !== "bash_outside") return null;
  if (place === "sandbox") return "Sandbox run";
  if (place === "outside sandbox") return "Unsandboxed run";
  if (place === "foldrun cloud") return "Cloud run";
  return null;
}

/** A tool's name as a verb a person reads; unknown ones as they are. */
export function friendlyTool(/** @type {unknown} */ name) {
  const n = String(name ?? "").trim();
  if (VERBS[n]) return VERBS[n];
  // mcp__<server>__<tool>; a server's name may hold "_" (foldrun_install).
  const mcp = /^mcp__.+?__(.+)$/.exec(n);
  if (!mcp) return n;
  const words = mcp[1].replace(/_/g, " ");
  return `${words[0].toUpperCase()}${words.slice(1)}`;
}

/**
 * Where one tool call runs, as its line says it (owner, 30 Nov 2026: "we should see if its running local sandbox, if
 * its running outside local sandbox and if its running in foldrun cloud"; FOL-583). From where the call is actually
 * sent, never from what the agent asked for:
 * - "foldrun cloud": every call of a cloud turn, a server tool the gateway runs, the cloud browser, cloud jobs, a
 *   cloud sub-agent, a message to a session;
 * - "outside sandbox": bash_outside; a command or file call with the sandbox off (/permissions sandbox off); the web
 *   from this computer (your connection, your Chrome window); what koder itself does in its own process (foldrun's
 *   docs read from the files it carries, waiting on the cloud jobs it holds);
 * - "sandbox": a command or file call inside this session's sandbox; a sub-agent in a sandbox of its own (it never
 *   starts without one); an MCP server started inside the sandbox;
 * - "": nothing runs anywhere (todos, a question to you), or an MCP server at a web address (the place is its own).
 * `where.mcp` names the place of an MCP tool as its server was started; `where.agent` resolves a sub-agent job as
 * its handler will (null: it is refused, nothing runs, no place).
 * @param {string} name @param {Record<string, unknown>} input
 * @param {{ cloud?: boolean, sandboxed?: boolean, web?: "cloud" | "here", server?: boolean, mcp?: (tool: string) => string, agent?: (input: Record<string, unknown>) => { where: string, own?: boolean } | null }} where
 * @returns {"" | "sandbox" | "outside sandbox" | "foldrun cloud"}
 */
export function toolPlace(name, input, where) {
  if (where.cloud === true || where.server === true) return "foldrun cloud";
  const n = String(name ?? "");
  if (n === "bash_outside") return "outside sandbox";
  // Waiting reads what this koder holds of the jobs it started, and may answer without asking the cloud (Codex).
  if (n === "cloud_jobs") return input?.wait === true ? "outside sandbox" : "foldrun cloud";
  if (n === "session_send") return "foldrun cloud";
  if (n === "foldrun_docs") return "outside sandbox";
  if (/^mcp__/.test(n)) return /** @type {any} */ (where.mcp?.(n) ?? "");
  if (n === "agent") {
    // As the handler resolves it (Codex): refused, no place; a worker in a sandbox of its own runs in one or not at
    // all, even with the session's sandbox off.
    const job = where.agent ? where.agent(input) : { where: input?.where === "cloud" ? "cloud" : "here" };
    if (!job) return "";
    if (job.where === "cloud") return "foldrun cloud";
    if (job.own === true) return "sandbox";
    return where.sandboxed === false ? "outside sandbox" : "sandbox";
  }
  // The web tool browses where /where web puts it; search and fetch here exist only when the web is here.
  if (n === "web") return where.web === "here" ? "outside sandbox" : "foldrun cloud";
  if (n === "web_search" || n === "web_fetch" || n === "WebSearch" || n === "WebFetch") return "outside sandbox";
  if (["Bash", "Read", "Write", "Edit", "MultiEdit", "NotebookEdit", "Glob", "Grep", "LS", "Symbols", "install"].includes(n)) return where.sandboxed === false ? "outside sandbox" : "sandbox";
  return "";
}

/**
 * A server tool the gateway ran itself (FOL-304, FOL-519), as a label a person reads: web_search → Search,
 * web_fetch → Fetch, web_browse → Browse, foldrun_<name> → its name capitalised, underscores as spaces
 * (foldrun_extract → Extract). Any other name the same way; none at all → Search, as before.
 */
export function serverToolLabel(/** @type {unknown} */ name) {
  const n = String(name ?? "").trim();
  const known = /** @type {Record<string, string>} */ ({ web_search: "Search", web_fetch: "Fetch", web_browse: "Browse" })[n];
  if (known) return known;
  const words = n.replace(/^foldrun_/, "").replace(/_/g, " ").trim();
  return words ? `${words[0].toUpperCase()}${words.slice(1)}` : "Search";
}

/** What is shown after that label: the query of a search, the url of a fetch, browse or extract; else either. */
export function serverToolSubject(/** @type {unknown} */ name, /** @type {any} */ input) {
  const q = input && typeof input === "object" ? input : {};
  const n = String(name ?? "").trim();
  const str = (/** @type {unknown} */ v) => (typeof v === "string" ? v : "");
  if (n === "web_search") return str(q.query);
  if (n === "web_fetch" || n === "web_browse" || n === "foldrun_extract") return str(q.url);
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
  return n < 1 ? `$${n.toFixed(3)}` : `$${n.toFixed(2)}`;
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
  if (tool && (VERBS[tool[1]] || tool[1].startsWith("mcp__"))) {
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

/** Every range Unicode marks East Asian Width W or F (Unicode 16.0.0), as start,end pairs: what terminals
 *  draw two cells wide. Generated from the Unicode database (FOL-568, Codex: a hand list missed ⌚ and ︙). */
const WIDE = [0x1100,0x115f,0x231a,0x231b,0x2329,0x232a,0x23e9,0x23ec,0x23f0,0x23f0,0x23f3,0x23f3,0x25fd,0x25fe,0x2614,0x2615,0x2630,0x2637,0x2648,0x2653,0x267f,0x267f,0x268a,0x268f,0x2693,0x2693,0x26a1,0x26a1,0x26aa,0x26ab,0x26bd,0x26be,0x26c4,0x26c5,0x26ce,0x26ce,0x26d4,0x26d4,0x26ea,0x26ea,0x26f2,0x26f3,0x26f5,0x26f5,0x26fa,0x26fa,0x26fd,0x26fd,0x2705,0x2705,0x270a,0x270b,0x2728,0x2728,0x274c,0x274c,0x274e,0x274e,0x2753,0x2755,0x2757,0x2757,0x2795,0x2797,0x27b0,0x27b0,0x27bf,0x27bf,0x2b1b,0x2b1c,0x2b50,0x2b50,0x2b55,0x2b55,0x2e80,0x2e99,0x2e9b,0x2ef3,0x2f00,0x2fd5,0x2ff0,0x303e,0x3041,0x3096,0x3099,0x30ff,0x3105,0x312f,0x3131,0x318e,0x3190,0x31e5,0x31ef,0x321e,0x3220,0x3247,0x3250,0xa48c,0xa490,0xa4c6,0xa960,0xa97c,0xac00,0xd7a3,0xf900,0xfaff,0xfe10,0xfe19,0xfe30,0xfe52,0xfe54,0xfe66,0xfe68,0xfe6b,0xff01,0xff60,0xffe0,0xffe6,0x16fe0,0x16fe4,0x16ff0,0x16ff1,0x17000,0x187f7,0x18800,0x18cd5,0x18cff,0x18d08,0x1aff0,0x1aff3,0x1aff5,0x1affb,0x1affd,0x1affe,0x1b000,0x1b122,0x1b132,0x1b132,0x1b150,0x1b152,0x1b155,0x1b155,0x1b164,0x1b167,0x1b170,0x1b2fb,0x1d300,0x1d356,0x1d360,0x1d376,0x1f004,0x1f004,0x1f0cf,0x1f0cf,0x1f18e,0x1f18e,0x1f191,0x1f19a,0x1f200,0x1f202,0x1f210,0x1f23b,0x1f240,0x1f248,0x1f250,0x1f251,0x1f260,0x1f265,0x1f300,0x1f320,0x1f32d,0x1f335,0x1f337,0x1f37c,0x1f37e,0x1f393,0x1f3a0,0x1f3ca,0x1f3cf,0x1f3d3,0x1f3e0,0x1f3f0,0x1f3f4,0x1f3f4,0x1f3f8,0x1f43e,0x1f440,0x1f440,0x1f442,0x1f4fc,0x1f4ff,0x1f53d,0x1f54b,0x1f54e,0x1f550,0x1f567,0x1f57a,0x1f57a,0x1f595,0x1f596,0x1f5a4,0x1f5a4,0x1f5fb,0x1f64f,0x1f680,0x1f6c5,0x1f6cc,0x1f6cc,0x1f6d0,0x1f6d2,0x1f6d5,0x1f6d7,0x1f6dc,0x1f6df,0x1f6eb,0x1f6ec,0x1f6f4,0x1f6fc,0x1f7e0,0x1f7eb,0x1f7f0,0x1f7f0,0x1f90c,0x1f93a,0x1f93c,0x1f945,0x1f947,0x1f9ff,0x1fa70,0x1fa7c,0x1fa80,0x1fa89,0x1fa8f,0x1fac6,0x1face,0x1fadc,0x1fadf,0x1fae9,0x1faf0,0x1faf8,0x20000,0x2fffd,0x30000,0x3fffd];
/** Whether a code point is in WIDE, by binary search over its pairs. */
function wide(/** @type {number} */ cp) {
  let lo = 0;
  let hi = WIDE.length / 2 - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cp < /** @type {number} */ (WIDE[2 * mid])) hi = mid - 1;
    else if (cp > /** @type {number} */ (WIDE[2 * mid + 1])) lo = mid + 1;
    else return true;
  }
  return false;
}

/** The cells a character takes on screen: wide (CJK, emoji) 2, combining marks 0. */
function cells(/** @type {string} */ ch) {
  const cp = /** @type {number} */ (ch.codePointAt(0));
  if ((cp >= 0x300 && cp <= 0x36f) || (cp >= 0x200b && cp <= 0x200f) || (cp >= 0xfe00 && cp <= 0xfe0f)) return 0;
  if (cp >= 0x1100 && wide(cp)) return 2;
  return 1;
}

const clusters = new Intl.Segmenter(undefined, { granularity: "grapheme" });
/** How many cells a text takes on screen: each grapheme as wide as its widest character, so 👍🏽 or 👩‍💻 is two, not four (FOL-348, Codex). */
const graphemeCells = (/** @type {string} */ g) => {
  let w = 0;
  for (const ch of g) w = Math.max(w, cells(ch));
  // A flag (two regional indicators) and an emoji asked for as one (VS16) are drawn two wide (Codex).
  return w < 2 && (/\p{Regional_Indicator}{2}/u.test(g) || (g.includes("\ufe0f") && w > 0)) ? 2 : w;
};
/** Anything but printable ASCII may join the character before it (a ZWJ, a skin tone, a vowel sign, a combining
 *  mark): such text is cut by grapheme. Printable ASCII is counted by character, as fast as before (Codex). */
const JOINS = /[^\x20-\x7e]/;
/** The text's graphemes, each with its cells. */
/** @type {(t: string) => Array<[string, number]>} */
export const cellsOf = (t) => (JOINS.test(t) ? [...clusters.segment(t)].map(({ segment }) => [segment, graphemeCells(segment)]) : [...t].map((ch) => [ch, cells(ch)]));
export const displayWidth = (/** @type {string} */ t) => {
  if (!JOINS.test(t)) return [...t].reduce((n, ch) => n + cells(ch), 0);
  let n = 0;
  for (const { segment } of clusters.segment(t)) n += graphemeCells(segment);
  return n;
};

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

/** At most n cells of a text, its start kept, … where cut. */
export function clipCells(/** @type {string} */ t, /** @type {number} */ n) {
  if (n <= 0) return "";
  if (displayWidth(t) <= n) return t;
  let out = "";
  let used = 0;
  // By grapheme, never inside one: 👍🏽 is kept or cut whole (Codex).
  for (const [g, w] of cellsOf(t)) {
    if (used + /** @type {number} */ (w) > n - 1) break;
    out += g;
    used += /** @type {number} */ (w);
  }
  return `${out}…`;
}

/** At most n cells of a text, its END kept (what is being typed), … where cut. */
export function clipCellsEnd(/** @type {string} */ t, /** @type {number} */ n) {
  if (n <= 0) return "";
  if (displayWidth(t) <= n) return t;
  const gs = cellsOf(t);
  let out = "";
  let used = 0;
  for (let i = gs.length - 1; i >= 0; i--) {
    const [g, w] = /** @type {[string, number]} */ (gs[i]);
    if (used + w > n - 1) break;
    out = g + out;
    used += w;
  }
  return `…${out}`;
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

export function trimConversation(list, maxBytes = 1_500_000) {
  const size = (/** @type {unknown} */ x) => Buffer.byteLength(JSON.stringify(x));
  if (size(list) <= maxBytes) return list;
  // A turn the person began: their words, and no answers to the model's
  // calls (a message sent mid-turn rides with those, and cannot start one).
  const starts = list.map((m, i) => (m.role === "user" && m.content.some((b) => b.type === "text") && !m.content.some((b) => b.type === "tool_result") ? i : -1)).filter((i) => i > 0);
  for (const at of starts) {
    const rest = list.slice(at);
    if (size(rest) <= maxBytes) return rest;
  }
  return [];
}

/** The tiers foldrun's agents name, as the model the engine asks the gateway for. */
export function localModelOf(/** @type {string | null} */ v) {
  const tier = { fast: "haiku", default: "sonnet", max: "opus" }[String(v ?? "default")];
  return tier ?? String(v);
}

/** What the agent is told when it works in the person's own folder. */
/** koder's own mark (FOL-415, owner 27 Nov 2026: "everywhere claude sends its name we need to send our name with logo"). */
export const KODER_TRAILER = "Co-Authored-By: koder <noreply@foldrun.io>";
/** foldrun's mark, as foldrun.io serves it (the brand's mark, monochrome since 7 Nov 2026): a picture GitHub draws, 16 px. */
export const KODER_LOGO = '<img src="https://foldrun.io/favicon.svg" width="16" height="16" alt="koder">';
export const KODER_SIGNATURE = `${KODER_LOGO} Generated with [koder](https://foldrun.io) from foldrun.io`;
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
    "You are foldrun code, a coding agent working directly in the person's own folder on their computer:",
    dir,
    "",
    "Work in that folder. Read before you change; make the smallest change that does the job; run the project's own checks (tests, a build, a quick run) when there are any, and say what you ran and what it showed.",
    "Every change and command is shown to the person and may need their yes; if they say no, do not try the same thing another way — say what you wanted and why.",
    "Never read or print secrets (.env files, keys, tokens), and do not run commands that delete outside the folder, push, deploy or publish unless the person asked for exactly that.",
    ...(cloudAgents ? ["For long or heavy work that can be done on its own (a refactor across many files, an upgrade, a slow test suite to run and fix, two approaches to compare), you can start cloud jobs with the cloud_jobs tool: each works on a copy of this folder (or, with path, of one git repository inside it), and its changes come back for the person to accept (folder: false runs a task as one of the project's agents, with its own tools, without the folder). Give each a complete task; it does not see this conversation. Several at once go in one call; it answers at once and their results come to you as each finishes, so go on working meanwhile."] : []),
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
  if (name === "Edit" && Array.isArray(input.edits)) {
    const files = [...new Set(input.edits.map((/** @type {any} */ e) => (typeof e?.file_path === "string" ? rel(e.file_path) : "?")))];
    return `${files.length} file${files.length === 1 ? "" : "s"}: ${files.slice(0, 4).join(", ")}${files.length > 4 ? `, +${files.length - 4}` : ""}`;
  }
  if (name === "Read" || name === "Write" || name === "Edit") return rel(input.file_path);
  if (name === "Glob") return String(input.pattern ?? "");
  if (name === "Symbols") return `${input.action === "references" ? "uses of" : "definition of"} ${String(input.symbol ?? `column ${input.column}`)} · ${rel(input.file_path)}:${input.line}`;
  if (name === "Grep") return `${String(input.pattern ?? "")}${input.path ? ` in ${rel(input.path)}` : ""}`;
  if ((name === "Bash" || name === "bash_outside") && input.job !== undefined) {
    const id = String(input.job);
    return input.stop === true ? `stop job ${id}` : typeof input.stdin === "string" ? `job ${id} ← ${input.stdin.replace(/\s+/g, " ").trim()}` : input.wait ? `wait for job ${id}` : `job ${id} · new output`;
  }
  if (name === "Bash" || name === "bash_outside") return `${String(input.command ?? "").replace(/\s+/g, " ").trim()}${input.run_in_background === true ? " · in the background" : ""}`;
  if (name === "WebFetch") return String(input.url ?? "");
  if (name === "web") return `${String(input.action ?? "")}${input.url ? ` ${String(input.url)}` : input.live === "end" ? " · close the window" : " · the page as it stands"}${Array.isArray(input.actions) ? ` · ${input.actions.length} step${input.actions.length === 1 ? "" : "s"}` : ""}`;
  if (name === "WebSearch") return String(input.query ?? "");
  if (name === "Task" || name === "Agent") return String(input.description ?? "");
  if (name === "agent") return `${input.where === "cloud" ? String(input.cloud_agent ?? "") : String(input.agent ?? "explore")} · ${String(input.description ?? "")}`.replace(/^ · /, "").replace(/ ·  · /, " · ");
  if (name === "todo_write" || name === "todo_read") return "";
  if (name === "NotebookEdit") return rel(input.notebook_path);
  if (name === "foldrun_docs") return `${String(input.page ?? "the list of pages")}${input.find ? ` · ${String(input.find)}` : ""}`;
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

/** @typedef {{ thinking?: boolean, theme?: "dark" | "light", tips?: boolean, statusLine?: boolean, jobs?: boolean, attribution?: boolean, agentSkills?: boolean, webAsk?: boolean, cloudAsk?: boolean, turnSteps?: number | null, resources?: string, permissions?: "bypass" | "strict", files?: Partial<Record<"image" | "audio" | "video" | "document", "text" | "only" | "show">> }} CodePrefs */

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
export function readCodePrefs() {
  try {
    const doc = JSON.parse(fs.readFileSync(prefsFile(), "utf8"));
    return doc && typeof doc === "object" && !Array.isArray(doc) ? { ...(doc.thinking === true ? { thinking: true } : {}), ...(doc.theme === "dark" || doc.theme === "light" ? { theme: doc.theme } : {}), ...(doc.tips === false ? { tips: false } : {}), ...(doc.statusLine === false ? { statusLine: false } : {}), ...(doc.jobs === false ? { jobs: false } : {}), ...(doc.attribution === false ? { attribution: false } : {}), ...(doc.agentSkills === false ? { agentSkills: false } : {}), ...(doc.webAsk === true ? { webAsk: true } : {}), ...(doc.cloudAsk === true ? { cloudAsk: true } : {}), ...(Number.isInteger(doc.turnSteps) && doc.turnSteps >= 5 && doc.turnSteps <= 99999 ? { turnSteps: doc.turnSteps } : {}), ...(typeof doc.resources === "string" && /^[\w=.,\s]{1,60}$/.test(doc.resources) ? { resources: doc.resources } : {}), ...(doc.permissions === "bypass" || doc.permissions === "strict" ? { permissions: doc.permissions } : {}), ...filesPref(doc.files) } : {};
  } catch {
    return {};
  }
}

/** @param {CodePrefs} prefs @returns {boolean} whether it was kept */
export function writeCodePrefs(prefs) {
  try {
    fs.mkdirSync(configDir(), { recursive: true, mode: 0o700 });
    fs.writeFileSync(prefsFile(), `${JSON.stringify({ ...(prefs.thinking === true ? { thinking: true } : {}), ...(prefs.theme === "dark" || prefs.theme === "light" ? { theme: prefs.theme } : {}), ...(prefs.tips === false ? { tips: false } : {}), ...(prefs.statusLine === false ? { statusLine: false } : {}), ...(prefs.jobs === false ? { jobs: false } : {}), ...(prefs.attribution === false ? { attribution: false } : {}), ...(prefs.agentSkills === false ? { agentSkills: false } : {}), ...(prefs.webAsk === true ? { webAsk: true } : {}), ...(prefs.cloudAsk === true ? { cloudAsk: true } : {}), ...(typeof prefs.turnSteps === "number" && Number.isInteger(prefs.turnSteps) && prefs.turnSteps >= 5 && prefs.turnSteps <= 99999 ? { turnSteps: prefs.turnSteps } : {}), ...(typeof prefs.resources === "string" ? { resources: prefs.resources } : {}), ...(prefs.permissions === "bypass" || prefs.permissions === "strict" ? { permissions: prefs.permissions } : {}), ...filesPref(prefs.files) }, null, 2)}\n`, { mode: 0o600 });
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
