#!/usr/bin/env node
// foldrun — the CLI.
//
// Local-first by design: every command here works on a plain folder with no
// account, no server and no network beyond the model call itself. That is the
// point. A framework whose free version is a crippled demo gets no adoption,
// and adoption is the only reason a hosted version has customers.
//
//   foldrun init  [dir]     scaffold an account: a library, and a workspace in it
//   foldrun check [dir]     validate it — no model calls, no cost
//   foldrun run   <target>  run an agent or a flow
//   foldrun eval  [name]    run evals
//   foldrun probe <model>   can this model hold a tool loop? (live check)
//   foldrun logs  [run-id]  recent runs, or one run's full event trail
//   foldrun runs            what has run lately, across the account
//   foldrun report <run-id> one run, whole: every agent, what it cost, what it wrote
//   foldrun approvals       what is waiting for a person, anywhere in the account
//   foldrun inbox           what is waiting on YOU — assigned, started by you, the team's (read, dismiss)
//   foldrun mcp             this account as MCP tools for an AI app (Claude, Cursor, Codex), over stdio
//   foldrun approve <run-id>  release a waiting gate (asks first) — reject refuses it
//   foldrun stop  <run-id>  kill a run in flight
//   foldrun organization        the account's own defaults — timezone, notify, budget, concurrency, deploy_block, network_enforce
//   foldrun schedule       every flow in the account that fires on a clock, and when it fires next
//   foldrun triggers       why nothing ran: fired vs started per flow, and each reason
//   foldrun webhooks <verb> deliveries / redeliver <id> — the notify: webhooks a workspace sent, and each attempt
//   foldrun notifications  what mail you get, per category — set <category> on|off
//   foldrun flags          the feature flags for this account — on or off, and why (read-only)
//   foldrun backups        how the account is backed up, its snapshots — request a restore from one, requests lists them
//   foldrun organization members  who is in the account, their roles and workspaces; invite, role, access, remove
//   foldrun organization invites   the invites still out; `revoke <id>` takes one back
//   foldrun restore <ws>   a workspace's source back to a point in its history (shows the change, asks)
//   foldrun onboarding     the account's getting-started checklist, the next item first
//   foldrun billing        the balance, and what the money went on
//   foldrun browser        a real Chrome on this computer for an AI app, over MCP — setup, open, close, reset, doctor, mcp
//   foldrun gallery        the tools and skills the platform ships to every account — list, pull, upgrade <name>
//   foldrun storage <verb>  ls / cat / text / get / put / rm / share / shares / unshare — what the agents produced, and public links to it
//   foldrun text <file>     a PDF, scan, document, sheet or recording on this machine, as text — read by the platform
//   foldrun runtimes        the environments a workspace's agents need, and whether each is built
//   foldrun secrets <verb>  set / ls / rm — the vault, from the terminal
//   foldrun new   <name>    another workspace in this account
//   foldrun agent new <name>  one more agent in this workspace — also flow new, tool new (--platform: in the deployed one)
//   foldrun agent ls        the agents deployed in a workspace — also flow ls
//   foldrun eval new <name> a new eval in a deployed workspace
//   foldrun eval compare <eval> its cases under two to four models, side by side
//   foldrun proposals      proposed fixes for repeated failures — show, apply, dismiss
//   foldrun eval grades <eval> what a grader found in the real runs it graded — eval grade <eval> --run <id> grades one
//   foldrun eval trends    evals by change: each eval against its last run on a different commit
//   foldrun agent run <name>  run one agent once on a platform, no flow
//   foldrun code  [dir]     code with an agent in a sandbox on the platform: it gets the folder, you apply its patch
//   foldrun tool test <name>  exercise one tool alone — no model, no run
//   foldrun hook <verb>     ls / add / test / rm — your own code before and after every tool call and agent, and at a webhook's door
//   foldrun deploy [dir]    push this account — or one workspace — into an installation
//   foldrun pull            bring the platform's account down into this folder
//   foldrun status          what differs here from what is deployed — --platform [--history]: is the platform up
//   foldrun projects      what exists here, and there — show <name>, new <name> --platform, use <name>
//   foldrun invoke <flow>   start a flow on a running platform
//   foldrun source <verb>   ls / cat / put / new / mv / rm one workspace file on a platform
//   foldrun open  [page]    the dashboard for this workspace
//   foldrun login           sign this machine in from the browser
//   foldrun login <site>    a browser window to sign in to a site by hand; the session
//                           (cookies, storage, identity) is stored for an agent to wear
//   foldrun whoami          who the platform thinks this terminal is
//   foldrun me              the person this machine is signed in as; their name and timezone
//   foldrun doctor          what is between this terminal and the platform, checked
//   foldrun home            where its files are kept (~/.foldrun or XDG); migrate moves them
//   foldrun profiles        every account signed in here; `use <name>` switches
//   foldrun keys  <verb>    ls / create / revoke — the account's API keys
//   foldrun a2a   <verb>    ls / publish / unpublish / card / call / status / cancel — flows served to outside agents (A2A 1.0)
//   foldrun library <verb>  ls / cat / put / new / rm — the account's shared shelf on the platform
//   foldrun find  <words>   search the account the way the dashboard's ⌘K does
//   foldrun changelog       what is new on the platform
//   foldrun preferences     your own settings on the platform — the theme
//
// `check` is the one to run in CI: it catches the mistakes that otherwise only
// show up as a confidently wrong answer at 3am.

import { fileURLToPath, pathToFileURL } from "node:url";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { privateGit } from "../src/folder-repo.mjs";
import { CLOUDAGENT_COMMAND, IS_CLOUDAGENT, PACKAGE } from "../src/package.mjs";
import { guardTerminal, exitDrained } from "../src/terminal.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));

const ownVersion = () => {
  try {
    return String(JSON.parse(fs.readFileSync(path.join(HERE, "../package.json"), "utf8")).version);
  } catch {
    return "";
  }
};

// Which program the person typed: `foldrun`, or CloudAgent's `cloudagent`/`koder` (a package each since 28 Dec
// 2026, src/package.mjs; foldrun-infra/docs/cloudagent-koder-plan.md §2). bin/koder.mjs says so on globalThis —
// in-process, so a newer staged copy this one hands over to below reads it too, and a command an agent
// runs never inherits it. FOLDRUN_ENTRY=koder is the same word from a process koder starts again
// (/update restart); taken out of the environment at once.
const ENTRY = Symbol.for("foldrun.entry");
// Set only when an installed copy hands over to this one (staged): read before self-update.mjs takes it.
const handedOverFrom = process.env.FOLDRUN_HANDED_OVER_FROM;
{
  const said = process.env.FOLDRUN_ENTRY;
  delete process.env.FOLDRUN_ENTRY;
  if (said === "koder" || IS_CLOUDAGENT) /** @type {any} */ (globalThis)[ENTRY] = "koder";
  // Typed as foldrun. Said before the hand-over below, so a newer staged copy knows this
  // launcher is of this release or later — only a launcher from before says nothing at all (Codex).
  // Only the launcher says it: a staged copy handed over to keeps what its launcher said, or nothing.
  if (!handedOverFrom) /** @type {any} */ (globalThis)[ENTRY] ??= "foldrun";
}

// KODER_TOKEN and KODER_URL are koder's names for FOLDRUN_TOKEN and FOLDRUN_URL (owner, 6 Dec 2026: a
// CloudAgent person never types foldrun; plan §4): the same meaning, and when both are set the KODER_
// one wins (the name koder's own help and docs teach). Folded into the FOLDRUN_ name here, once, before
// anything reads it, and taken out of the environment: every reader, and every scrub that keeps a key
// out of an agent's commands (they remove FOLDRUN_*), then sees exactly one variable.
{
  const { foldKoderEnv } = await import("../src/brand-words.mjs");
  foldKoderEnv(process.env);
}

// A newer foldrun staged by the auto-update (~/.foldrun/versions/<v>,
// src/self-update.mjs) runs this command instead, in this same process and
// before this copy hooks anything process-wide: it reads process.argv as
// this copy would and keeps this copy's place as the global install, so it
// updates itself later. When it is done, the process ends with its exit
// code; nothing below runs. FOLDRUN_NO_AUTO_UPDATE=1 skips it — the way
// back if a release misbehaves. (The one hook before it: on Bun, terminal.mjs
// paces stdout and stderr when imported, so exitDrained can tell what is still
// to go; a staged copy finds them paced and writes through that as it is.)
// The staged version is registered as running here (its
// versions/<v>/.running/<pid>) BEFORE anything is imported from it, and
// looked at again after: gone, this copy runs (FOL-542). The copy that runs
// the command registers itself when it is staged, and hands the replaced
// versions nothing runs on to trash — renamed, never deleted here; a
// detached child deletes them. Neither ever stops a start.
// Everything below is in the `else` of the hand-over, not behind a top-level await that never settles: Node ends
// such a process when nothing else is left (beforeExit, then this copy's exit), but Bun keeps it alive for ever
// and never says beforeExit — a staged command that ended without process.exit() hung there.
// `koder` of a foldrun package from before the split hands over to the cloudagent package once that is beside it
// (src/move.mjs): as itself, not as a staged copy of the old one. Its folder is the launcher's, or this copy's.
const launcherRoot = handedOverFrom && path.isAbsolute(handedOverFrom) ? handedOverFrom : path.resolve(HERE, "..");
// An old koder command, when an npm install took it away from a computer that had it: put back here, at any start and
// with updates off (src/place.mjs).
await Promise.all([import("../src/place.mjs"), import("../src/site.mjs")]).then(([p, s]) => p.aliasAtStart(launcherRoot, () => s.hadKoder()));
// Then what the move to the cloudagent package needs at a start (src/move.mjs), and what koder hands over to.
const beside = await import("../src/move.mjs").then((m) => m.moveAtStart(launcherRoot, process.argv.slice(2)));
if (beside) {
  delete process.env.FOLDRUN_HANDED_OVER_FROM;
  await import(pathToFileURL(beside).href);
} else {
const { selectStaged, HANDED_OVER, holdOwnVersion, pruneAtStart } = await import("../src/self-update.mjs");
// On Bun a copy that was handed over to never hands over again (Codex): an active record that moved on meanwhile is
// for the next start, and an old launcher on Bun would wait for ever behind a third copy that returned. Node goes on
// to the newest, as before.
const staged = handedOverFrom && process.versions.bun ? null : selectStaged(ownVersion());
if (staged) {
  process.env[HANDED_OVER] = path.resolve(HERE, "..");
  process.once("beforeExit", (code) => process.exit(code));
  await import(pathToFileURL(staged).href);
} else {
// Not indented: the help texts below are template literals, and an indent would change what they print.
holdOwnVersion();
pruneAtStart();

// Before anything prints: a platform's text never writes escape sequences to
// a person's terminal (src/terminal.mjs). Pipes and files are untouched.
guardTerminal();
privateGit();

let asKoder = /** @type {any} */ (globalThis)[ENTRY] === "koder";
// bin/koder.mjs hands over the words as typed; the copy that runs — a newer staged one too — splits
// them into a verb or the coding agent with its OWN verb list, so a verb a later release adds works
// from an older installed koder (Codex).
const RAW = Symbol.for("foldrun.koderRaw");
/** @type {string | null} */
let folderNote = null;
if (asKoder && /** @type {any} */ (globalThis)[RAW]) {
  /** @type {any} */ (globalThis)[RAW] = false;
  const { koderArgs } = await import("../src/koder-args.mjs");
  const { argv, note } = koderArgs(process.argv.slice(2));
  if (process.stderr.isTTY) folderNote = note;
  process.argv.splice(2, process.argv.length, ...argv);
}
// An install from before this release hands over with its own words and no word about who it is: its
// koder put "code" in front of everything (`koder deploy` arrives as `code deploy`), the same words as
// `foldrun code deploy`. Nothing here can tell the two apart for sure (the shell's `$_` is a hint that a
// child inherits — Codex), so a verb is never run from them: `code <verb>` with no such folder stops,
// naming both ways out, until the install is renewed; `code --help` alone shows all of it. Only in a
// staged copy (versions/<v>/node_modules/foldrun).
const stagedHere = /[\\/]versions[\\/]\d+\.\d+\.\d+[^\\/]*[\\/]node_modules[\\/]foldrun[\\/]bin$/.test(HERE);
const legacyCode = /** @type {any} */ (globalThis)[ENTRY] === undefined && Boolean(handedOverFrom) && stagedHere && process.argv[2] === "code";
// Spelling only (help, the session's header): the shell's word when it says koder, and the restart's mark.
const shellSaid = path.basename(String(process.env._ ?? "")).replace(/\.(cmd|ps1|exe)$/i, "");
if (legacyCode && shellSaid === "koder") {
  asKoder = true;
  /** @type {any} */ (globalThis)[ENTRY] = "koder";
}
if (legacyCode && process.argv[3] !== undefined) {
  const { PLATFORM_VERBS } = await import("../src/koder-args.mjs");
  const w = process.argv[3];
  let folder = false;
  try {
    folder = fs.statSync(path.resolve(w)).isDirectory();
  } catch {}
  if (process.argv.length === 4 && (w === "--help" || w === "-h")) process.argv.splice(2, 1);
  else if (PLATFORM_VERBS.has(w) && w !== "code" && !folder) {
    // The verb alone: what followed may hold a key the shell expanded (`login --token "$T"` — Codex).
    process.stderr.write(`  ✗ ${w} is not a folder here. For the command, renew this install — npm i -g foldrun@latest — then foldrun ${w} …, with the same words after it\n`);
    await exitDrained(2);
  } else if (w === "code" && !folder) process.argv.splice(2, 1);
}
// The brand whose words this prints (src/site.mjs wordsBrand: the package's, KODER_SITE, the saved site; offline).
const { wordsBrand } = await import("../src/site.mjs");
const { brandWords, brandStreams, ownWordsCommand, streamWords, keepData } = await import("../src/brand-words.mjs");
let WORDS = wordsBrand();
// `koder` typed on a foldrun.io computer (its package had that command too before the split) reads foldrun's words.
/** @type {any} */ (globalThis)[Symbol.for("foldrun.words")] = WORDS.id;
// foldrun on CloudAgent's computer, before the cloudagent package is there: the names it is shown are read too.
if (WORDS.id === "cloudagent") (await import("../src/brand-words.mjs")).foldKoderEnv(process.env, true);

if (folderNote) process.stderr.write(`  ${brandWords(folderNote, WORDS)}\n`);

// Node warns about stripping types from a package without "type": "module".
// True, and not the user's problem — they asked to run an agent.
process.removeAllListeners("warning");
process.on("warning", () => {});

const [, , command, ...rest] = process.argv;
const renamedFlag = new Map([
  ["workspace", "project"],
  ["workspaces", "projects"],
  ["if-workspaces", "if-projects"],
  ["account", "organization"],
  ["tenant", "organization"],
  ["team", "organization"],
]);
const oldFlag = rest.find((arg) => arg.startsWith("--") && renamedFlag.has(arg.slice(2).split("=", 1)[0]));
if (oldFlag) {
  const old = oldFlag.slice(2).split("=", 1)[0];
  console.error(`unknown flag --${old} (use --${renamedFlag.get(old)})`);
  await exitDrained(1);
}

const attachedValue = rest.find((arg) => /^--(?:project|projects|if-projects|organization)=/.test(arg));
if (attachedValue) {
  console.error(`write ${attachedValue.split("=", 1)[0]} <value> with a space`);
  await exitDrained(1);
}

// CloudAgent's words on everything a command prints that is koder's own (src/brand-words.mjs): help,
// errors, sign-in, doctor, update notices, a verb's own lines. Not a command whose output is data, a
// reply or a protocol (`code` brands its own lines itself), nor JSON. foldrun: nothing changes.
// KODER_SITE names a brand whose live answer is missing or old: ask now, without a credential, so the
// address a key goes to (src/site.mjs envSiteUrl) is today's (no answer kept: foldrun's, as before).
// Not for what is offline (--version, help) or names its own address (--url, FOLDRUN_URL) (Codex).
const OFFLINE = new Set([undefined, "--version", "-v", "--help", "-h", "help", "home", "check", "docs", "init", "update", "guide", "new", "talk"]);
// `check --to <project>` reads the deployed copy: not offline (Codex).
// Workspace commands check the site after dispatch: vocabulary may read the local folder.
if (command !== "project" && process.env.KODER_SITE && !process.env.FOLDRUN_URL && (!OFFLINE.has(command) || (command === "check" && rest.some((a) => a === "--to" || a.startsWith("--to=")))) && !rest.some((a) => a === "--help" || a === "-h" || a === "--url" || a.startsWith("--url=")))
  await (await import("../src/site.mjs")).liveChecked();
// After the live check, so the links shown match where this command goes (Codex).
WORDS = wordsBrand();
/** @type {any} */ (globalThis)[Symbol.for("foldrun.words")] = WORDS.id;
if (ownWordsCommand(command, rest)) brandStreams(WORDS);

// `foldrun update`: take the latest release now (a new major too — the
// person asked), or `--check` only to ask. Before the imports below — but
// not for `update --help`, which the help below answers without running it
// (the customer bench, 20 Nov 2026: `--help` installed the update).
if (command === "update" && !rest.includes("--help") && !rest.includes("-h")) {
  const { checkAndUpdate, announcement, isGlobalInstall, autoUpdateSetting, setAutoUpdate, notOnBun, failedFix, sourceName, bundleHeldBack } = await import("../src/self-update.mjs");
  const current = ownVersion();
  // `--auto on|off`: whether foldrun keeps itself current (owner, 26 Nov 2026, FOL-335). Only the setting.
  const autoAt = rest.findIndex((a) => a === "--auto" || a.startsWith("--auto="));
  if (autoAt >= 0) {
    // --auto on, --auto=on: an argument it does not know never falls through to installing (Codex).
    const given = rest[autoAt];
    const want = given.startsWith("--auto=") ? given.slice(7) : rest[autoAt + 1];
    if (want !== "on" && want !== "off") {
      const a = autoUpdateSetting();
      console.log(`\n  auto-update is ${a.on ? "on" : "off"}${a.by === "env" ? " (FOLDRUN_NO_AUTO_UPDATE is set)" : ""} — foldrun update --auto on|off changes it\n`);
      await exitDrained(want === undefined ? 0 : 2);
    }
    try {
      setAutoUpdate(want === "on");
    } catch (err) {
      console.error(`\n  the setting could not be saved: ${err instanceof Error ? err.message : String(err)}\n`);
      await exitDrained(1);
    }
    const a = autoUpdateSetting();
    console.log(`\n  auto-update ${want === "on" ? "on: foldrun looks for a newer release once a day and installs every new release itself, a new major included" : "off: foldrun no longer looks for updates by itself — foldrun update takes the latest when you ask"}${want === "on" && !a.on ? " (but FOLDRUN_NO_AUTO_UPDATE is set in this shell, and it wins)" : ""}\n`);
    await exitDrained(0);
  }
  const check = rest.includes("--check");
  const unknown = rest.filter((a) => a !== "--check");
  if (unknown.length) {
    console.error(`\n  foldrun update takes --check or --auto on|off — not ${unknown.join(" ")}\n`);
    await exitDrained(2);
  }
  if (!check && !isGlobalInstall()) {
    console.error(`\n  this foldrun (${current}) is not the one npm i -g installed (a git checkout, an npx cache or a project's own copy), so it is not updated — npm i -g foldrun@latest installs one\n`);
    await exitDrained(1);
  }
  const r = checkAndUpdate({ current, install: !check, major: true });
  const say = {
    busy: "an update is already running — try again in a minute",
    blocked: bundleHeldBack(current, r.latest),
    unreachable: `${sourceName()} could not be asked for the latest foldrun: ${r.error ?? ""}`,
    current: r.staged ? notOnBun(/** @type {any} */ (r)) : r.running && r.running !== r.latest ? `foldrun ${r.running} runs here; ${sourceName()}'s latest is ${r.latest}, not newer` : `foldrun ${r.running ?? current} is the latest`,
    available: `foldrun ${r.latest} is out (this is ${current})${r.major ? " — a major version" : ""}: foldrun update takes it`,
    failed: `updating to ${r.latest} failed: ${r.error ?? ""} — ${failedFix(String(r.error ?? ""), current)}`,
    updated: `foldrun updated ${current} → ${r.latest} — your next command runs it`,
    major: `foldrun ${r.latest} is out`,
  }[r.did];
  const auto = autoUpdateSetting();
  console.log(`\n  ${String(say).replace(/[\u0000-\u001f\u007f-\u009f]/g, "")}${check ? `\n  auto-update is ${auto.on ? "on" : "off"} (foldrun update --auto on|off)` : ""}\n`);
  // A CloudAgent install from before the split: the cloudagent package too, now (src/move.mjs).
  if (!check && !IS_CLOUDAGENT) {
    const { ownerRoot } = await import("../src/self-update.mjs");
    const m = await (await import("../src/move.mjs")).moveToCloudagent({ root: ownerRoot(), current });
    if (m.did === "moved") console.log(`  ${keepData("cloudagent")} ${m.version} is installed — that is the command now; ${keepData("koder")} goes on starting it\n`);
    else if (m.did === "failed") console.log(`  the ${keepData("cloudagent")} command could not be installed yet (${keepData(m.error)}) — nothing changed; it is tried again tomorrow\n`);
  }
  // updated: said now, not again at the next start.
  if (r.did === "updated") announcement(String(r.latest));
  await exitDrained(r.did === "failed" || r.did === "unreachable" || r.did === "busy" ? 1 : 0);
}

// Every other command: say what the last update did, and once a day look
// for a newer one in the background (never in CI or without a terminal).
// `--version` stays offline: it only prints, and so does help, asked for
// anywhere on the line (`foldrun deploy --help`, `update -h`: docs/cli.md,
// "not help or the version flags"; Codex, 20 Nov 2026).
const askedHelp = rest.includes("--help") || rest.includes("-h");
// Said in the computer's brand, whether or not the command's own output is branded (FOL-777, Codex). `login` waits
// for its words to be read (below): a sign-in to the platform says none, since its brand may be learnt only at its
// end and an announcement is said once (its update check still starts); a site login (`login <site>`) says it as
// any command.
const updateNow = async (announce = true) => {
  const { autoUpdate } = await import("../src/self-update.mjs");
  const { foldrunNeeded, thisCopyCommand, koderUsable, koderIsThisCopy, foldrunIsThisCopy, thisCopyInvocation } = await import("../src/koder-path.mjs");
  // The command in it names the executable that works here: koder's, foldrun's when only that runs, or this copy by
  // its path when someone else owns koder (Codex).
  // A koder of another installation would update itself, not this one (Codex): this copy by its path then.
  const { ownerRoot } = await import("../src/self-update.mjs");
  const exe = () => (koderUsable() ? (koderIsThisCopy(ownerRoot()) ? "" : thisCopyInvocation()) : foldrunNeeded() ? (foldrunIsThisCopy(ownerRoot()) ? "foldrun" : thisCopyInvocation()) : thisCopyCommand());
  const kept = (/** @type {string} */ s) => (WORDS.id !== "foldrun" && exe() ? s.replace(/\bfoldrun(?= update\b)/g, () => keepData(exe())) : s);
  autoUpdate(ownVersion(), { announce, write: (/** @type {string} */ s) => void process.stderr.write(streamWords() ? kept(s) : brandWords(kept(s), WORDS)) });
};
if (command && command !== "login" && !askedHelp && !["--help", "-h", "help", "--version", "-v"].includes(command)) await updateNow();

// `foldrun --version`: the package's own number and nothing else — no core,
// no network, no account. Before every import below, so it stays instant.
// `foldrun version` is the long form that also asks the platform.
if (command === "--version" || command === "-v") {
  console.log(ownVersion() ? `${PACKAGE} ${ownVersion()}` : `${PACKAGE} (unknown version)`);
  await exitDrained(0);
}

const HELP = `foldrun — agents are just folders

  foldrun init [dir]        create an organization folder: AGENTS.md, library/ and projects/<name>
  foldrun new <name>        another project in this organization — blank (--starter for the example researcher, writer and flow)
  foldrun agent new <name>  one more agent in this project (--to <project> in an organization)
  foldrun agent new <name> --platform  make it in the DEPLOYED project, as the dashboard's New agent does (--to, --description, --model)
  foldrun flow new <name>   one more flow — its first line names an agent you already have
  foldrun flow new <name> --platform  make it in the deployed project from a shape (--pattern pipeline|review-loop|fan-out|debate|router, --to)
  foldrun tool new <name>   one more tool: a folder with its program beside it (--transport, --language; --platform in the deployed project, --template <gallery entry>)
  foldrun agent ls          the agents deployed in a project: model, last run, owner, description (--to, --json, --stale [days]) — flow ls the flows and how each fires
  foldrun check [dir]       validate every project here, and the shared library
  foldrun check --to <ws>   validate the DEPLOYED copy instead — fetched from the platform, checked here
  foldrun check --security  only the security rules: hard-coded secrets, hidden text, agents that can leak, unpinned code — fails on a warning
  foldrun check --schema <kind>  print the JSON Schema for agent, agents-md, flow, tool, skill, eval, hook or step (--url reads the platform schema)
  foldrun check --rules     every rule check knows: id, level, what it guards against (--json)
  foldrun check --to <ws> --online  also the network checks, run by the platform: known vulnerabilities for exact runtime pins (OSV) and remote MCP servers' tool text — and what could not be checked
  foldrun agent run <name>  run one agent once on the platform (--task "…", --to, --wait, --test, --context <id>, --file <path> repeatable)
  foldrun agent run <name> --snapshot [dir|id]  …on a folder: sent first (what git would commit, checked for secrets), the agent works on it in snapshot/, and the patch of its changes is on the run (foldrun report <run-id> patch)
  foldrun code [dir] --local | --cloud  where the session works: on this computer, or in the cloud (asked at a terminal when neither is given). On this computer the agent may also start cloud jobs, each asked first (/cloud-jobs on|off, kept for the folder). --local-only is --local with cloud jobs off
  foldrun code [dir] --resources cpu=2,memory=4Gi | balanced | off  what this computer allows foldrun for this session, without the start question and not kept (--no-resources: no limit; FOLDRUN_CODE_RESOURCES is the same for a script)
  foldrun code [dir] -p "<task>"  a script's one turn (the short form of --task; flags may come between -p and the task, and a long or many-line task is never taken as the folder): --cloud sends a copy, --local runs here in the sandbox asking nothing (changes and commands only with --yes); --output-format text | json (one result object) | stream-json (one JSON event per line: system, message, tool_call, tool_result, error, result), --input-format stream-json (turns from stdin, one {"type":"user","text":"…"} per line); stdout holds only JSON, what a person reads goes to stderr; --yes applies the patch (cloud) or lets it change files (here)
  foldrun code [dir]        code with an agent on the platform: each message sends the folder (a snapshot), the agent works on it in its own sandbox, and you apply the patch it hands back after git apply --check (--to — made, with its coder agent, after a yes when it does not exist; --agent <name> (default coder, added on first use with a yes), --task "…" one turn and exit, --yes send the folder and apply without asking, --test, --context <id>, --continue the last conversation of this folder, --verbose the platform's notes as it works too, --no-beep no bell when a long turn ends, --include-messages with --task: include the session messages waiting for the conversation)
  foldrun agent run <name> --no-task  run it with no instruction, on its own prompt alone — the dashboard's Run (--to, --wait, --test)
  foldrun agent link <agent>  add to its organization, in its frontmatter: --subagent <worker> (--isolated: sandbox: own on the worker), --consult <agent> or --can-ask (--description for a worker with none); or an outside A2A agent in remotes:: --remote <name> --card <url> [--secret NAME]; or its own model: --model <name>
  foldrun agent unlink <agent>  take one away: --subagent <name>, --consult <name>, --can-ask or --remote <name>
  foldrun agent network <agent>  the sites its sandbox may reach; set the level (open, trusted, none, inherit) and --add / --remove <site> (repeatable)
  foldrun agent import <project>/<agent>  copy an agent you already have in another project into this one — its agent.md, own skills and knowledge, not its memory (--as <name>, --project <name>; --to <ws> on the platform)
  foldrun agent import --list  what could be imported into a deployed project: every other project you can read, and its agents (--to, --json)
  foldrun flow add <flow> <pattern> [key=value …]  one canvas block as a markdown edit: chain, parallel, router, fan-out, loop, review, compare, workers, approval, ask, wait, rescue, command, subflow (chain, parallel --group, subflow: key=value sets the new line's rules, as flow set. Set retry mappings on agent lines, including inside a child flow) — diff shown, checked, --dry-run
  foldrun flow rm <flow> --at <n|agent>  take one agent out of the flow (its rules too); groups renumber, agent file untouched — says what else changes, diff, checked, asks (--yes), --dry-run
  foldrun flow rm <flow> --at 2,4  take several out in one revision (one write, or one PATCH with --to), as the canvas's multi-select delete
  foldrun flow dup <flow> --at <n|agent>  copy one agent's line (marker and rules) directly under it, in parallel with it — diff, checked, --dry-run
  foldrun flow show <flow>  the flow as the canvas draws it: trigger, groups, agent chips, each agent's organization, check problems in place
  foldrun flow run <flow>   start a flow on the platform — the same command as invoke
  foldrun flow inputs <flow>  its saved input sets, as "Run with…" lists them (this folder, or --to; --json)
  foldrun flow inputs save <flow> <name> --task "…"  save one into evals/<flow>-inputs.md (a set of that name is replaced; --file for the task, --to the deployed copy)
  foldrun flow hook <flow>  the flow's webhook URL as it is now, changing nothing (--json) — the URL is a credential
  foldrun flow rotate-hook <flow>  a new webhook URL for a flow; the old one stops at once — asks first, --yes means it
  foldrun flow set <flow> --at <n|agent|agent#n|"n · agent"> key=value …  an agent line's rules, as the flow page writes them: verify, retry, on-fail, optional, when, case, else, loop, until, each, max, parallel, delegate, approve, preview, ask, wait, timeout, max_turns, limits, run, output, schema, inputs, context, reuse, instruction (key= clears). Use retry=2 or 'retry={times: 2, model: [sonnet, opus], effort: high}' — diff, checked, --dry-run
  foldrun flow trigger <flow> manual|webhook|schedule  the trigger picker (--schedule "<cron>", --timezone <zone>) — diff, checked, --dry-run
  foldrun flow compute <flow> vcpu <n> memory <GiB> disk <GiB>  what one run may hold at once across its agents (its compute:) — any of them, --clear for none
  foldrun flow compute <flow> --clear disk  drop just the named figures (vcpu, memory, disk), the rest kept
  foldrun flow filter <flow> --payload <file|-|json>   would this delivery start it? its filter: and the condition that held it back (--to <ws>: the deployed flow); exit 1 when not
  foldrun flow move <flow> --at <n|agent>  drag a card: --group <g> runs it beside group g, --after <g> gives it its own group after g (0 = first) — diff, checked, --dry-run
  foldrun flow copy <flow> --at <n|agent>[,<n>…]  those lines' markdown on stdout, as the canvas's Copy
  foldrun flow paste <flow>  flow lines from stdin or --file in as new groups (--after <g>, default last) or beside one (--group <g>) — diff, checked, --dry-run
  foldrun flow draft "<what it should do>"  Draft with AI on the platform (--to; --flow <name> redrafts one): shows the files and the check, saves on yes (--yes, --dry-run)
  foldrun assistant ["<message>"]  the dashboard's assistant (also: foldrun ai): answers from the foldrun docs and the deployed project's files, writes agents, flows, tools and skills as diffs with the check, saves on yes (--to, --yes, --dry-run, --json; --page "<what you are looking at>" as the dashboard sends the page it is on); every reply is kept — --conversation <id> carries one on; no message in a terminal is a conversation (/save, /files, /drop, /new, /quit)
  foldrun assistant history  your kept conversations, newest first (--q <text> searches them, --project, --limit <n>, --json); show <id> prints one, rm <id> deletes it
  foldrun tool test <name>  exercise one tool alone, no model and no run (key=value args, --operation, --message, --to)
  foldrun hook ls           the hooks in this project and the organization library: on, tool, description — invalid ones with the reason (--json); --to <ws>: the DEPLOYED project's, who turns each on, and what they denied, rewrote or failed lately (--runs <n>, --all)
  foldrun hook add <name> --on <event>  a hook folder: hook.md and a run.mjs that allows everything, the contract in its comments (--tool <pattern>, --library, --to); --on delivery: a webhook flow's door, named in the flow's hooks:
  foldrun hook test <name>  run one hook here on a sample event, as a run would: its answer and how long it took (--event '<json>'|@file; --to <project>: the deployed one, on the platform); a delivery hook's event is a request {method, url, headers, body, secrets} and the answer is what the sender hears
  foldrun hook rm <name>    delete a hook folder — says which agents still turn it on, asks (--yes, --library)
  foldrun extract [dir]     convert agent scripts: and single-file tools into folders (tool.md + run.*)
  foldrun run <target>      run an agent or flow HERE (target: name, or flow:name) — on the platform: flow run / invoke a flow, agent run one agent
                            signed in, its model calls go through the platform's model API; --own-key uses this shell's key (also eval, probe)
  foldrun eval [name]       run one eval, or all of them (--to <project>: the deployed evals, run on the platform; --last reads their latest results, --run <id> one run's verdict, running nothing)
  foldrun eval new <name>   a new eval in the deployed project, its agent the first one there — edit its cases, then eval <name> --to (--to)
  foldrun eval compare <eval> --models haiku,sonnet --to <ws>  the cases under 2–4 models side by side (m:effort, --agent, --repeat, --max-usd; --list, --run <id>)
  foldrun eval compare <eval> --models haiku@writer,opus:high@writer  an item's own @agent compares only that agent's places in that setting (--agent is the default for items without one)
  foldrun eval improve <eval> --to <ws>  ask the assistant for a proposed fix from the failures, wait for the draft (--no-wait)
  foldrun proposals --to <ws>            proposed fixes (--status ready, --eval) — show|apply|dismiss <id> (apply asks; --yes)
  foldrun eval grades <eval> --to <ws>   a grader's findings (trigger: runs): pass rate over --days (30), each graded run (--status fail, --limit); exit 1 on a failure
  foldrun eval grade <eval> --run <id> --to <ws>  grade one finished run now, sampled or not; exit 1 unless it passed
  foldrun eval trends --to <ws>          evals by change, as the Observe page: each eval now against its last run on a different commit, biggest drop first (--json); exit 1 when a change made one worse
  foldrun promote <run-id>  keep a finished run as a regression case in evals/ (--eval <name>, --expect "contains: …" repeatable, --case <name>); a run that went wrong takes --should "what it should have done"
  foldrun probe <model>     live check: can this model hold a tool loop here?
  foldrun logs [run-id]     recent runs in one project, or one run's full event trail (--local: this machine's)
  foldrun runs              what has run lately, across the organization — --status, --verdict, --outcome (good, done, quiet, blocked, bad, failed, needs-you, …), --since, --to, --flow <name>, --q <words>, --limit; search with --tool, --tool-error, --agent, --model, --min-tokens 50k, --min-secs, --context <id>, or --view <name>; --request <id> lists the run a cloud start's request id started (none if it never started) — how to find out whether a start whose answer was lost went through; --limit is one page: --page <n>, --before <cursor> (printed when more match), --all, --json
  foldrun runs outputs <run-id>  which files the run archived from its agents' outputs/, with their sizes (--to, --json); report <run-id> get downloads one
  foldrun runs views        your saved run searches (--local prints exactly what logs --local prints)
  foldrun runs views save <name> [filters]  save the runs filters given (--status, --flow, --to, --since, --q, --tool, --tool-error, --agent, --model, --min-tokens, --min-secs, --context) as a view; a name taken is replaced
  foldrun runs views rm <name>  delete a saved view (asks; --yes)
  foldrun runs doctor <run-id>  the run doctor: the assistant reads a failed run and the files it names, says why (platform, check, work or outside) and proposes the fix as diffs, saved on yes (--to, --yes, --dry-run, --json)
  foldrun runs rm <run-id>  delete a run's record and archived outputs (an admin); a live one is stopped first — asks first, --yes means it
  foldrun runs rm <run-id> <run-id>…  delete several: lists them, asks once, then deletes them in one runs/bulk call per project, as the dashboard does
  foldrun runs rm --until <30d|date>  delete every finished run that started before then — records, captured calls, archived outputs (an admin; --to <project>, --dry-run, --yes); live runs are left alone
  foldrun report <run-id>   one run, whole: header, every agent, what it wrote and what is still waiting
  foldrun report <run-id> patch  the patch a snapshot run made: the patch to stdout, what it changes to stderr; --apply puts it into --dir <folder> (default here) after git apply --check, asking first unless --yes (--agent <name> when several agents ran)
  foldrun report <run-id> get <agent>/<path>  download a file the run archived from that agent's outputs/ (--file <path>|-, --force)
  foldrun report <run-id> --compare [<run-id>]  beside the flow's last good run (or the one named): changed files and what differs agent by agent (--json)
  foldrun report <run-id> --tree  the run as one tree: agent → model call → tool call, with what went wrong marked (--json)
  foldrun report <run-id> --calls  also every model call, and the tool calls whose input and output were recorded
  foldrun report <run-id> call <call-id>  one tool call's recorded input and output, secrets masked (--json)
  foldrun report <run-id> live  show the browser engine, version and any fallback for each agent with a frame; --agent <name> saves the newest as a JPEG (--file <path>|-); --follow follows it as it happens, a line per frame, the newest saved over the file
  foldrun approvals         every gate waiting on a person, with its question (--to <project> for one)
  foldrun insights          recurring problems found in the runs, with what they cost and what to do (--days, --to, --json)
  foldrun inbox                         what waits on you: approvals, questions, issues, proposed fixes, your failed runs (--organization, --started, --mine, --all, --kind, --project <ws>, --unread, --dismissed)
  foldrun inbox read|unread|dismiss|restore <id>…  mark items in your own view (dismiss sets aside; it still waits where it lives)
  foldrun inbox read --all              mark all read: every unread item (--organization, --started, --mine for one tab; --kind, --project)
  foldrun mcp                           this organization as MCP tools for an AI app, over stdio, with this machine's sign-in: \`claude mcp add foldrun -- foldrun mcp\` — every flow and agent is a tool of its own (--read-only: only the tools that read; --fixed-tools: not one tool per flow and agent; --web: the web tools instead (search, fetch, browse), here or in the cloud)
  foldrun mcp --cloud-browser           the cloud browser alone (deprecated — use --web)
  foldrun mcp connections               the apps connected over OAuth: AI apps on /v1/mcp (claude.ai and the like) and REST API apps with their scopes — which app, whose, what access, last used; everyone's for an admin, else yours (--all adds the disconnected, --json)
  foldrun mcp connections <id>          inspect one: what it signed in to, its scopes and projects, who approved it, the role it acts as (--json)
  foldrun mcp disconnect <id>           end one: every token it holds stops working (asks; --yes)
  foldrun mcp clients add <name>        a machine client for /v1/mcp, signing in with client credentials (no person approves its tokens): --role viewer|editor|admin, --projects a,b, --write (else read only), --token-auth basic|post|jwt (jwt with --jwks-file <path>); prints the client id and secret, the secret once
  foldrun issues            what went wrong, grouped, open until resolved (--to <project>, --all, --status, --json)
  foldrun issues show|ack|snooze|resolve|reopen <id>  one issue — snooze --for 1d, --until <ISO time> or --times 5, --note "…"
  foldrun issues doctor <id>  the run doctor on the issue's newest run, in its project: why, and the fix as diffs, saved on yes (--yes, --dry-run, --json)
  foldrun support           your support cases with the hosted platform (--status open|pending|closed, --limit, --before <id>, --json)
  foldrun support open "<subject>"  ask the people who run it: --category account|billing|technical|agents|models|security|other --message "…" (--severity low|normal|high|urgent, --file <path> repeatable)
  foldrun support show|write|close|reopen <id>  one case — write --message "…" (--file <path>), close --solved yes|no
  foldrun support file <id> <file-id>  save a file somebody attached (--out <path>)
  foldrun approve <run-id>  release a waiting gate — asks first, --yes means it, --note "…" steers the agent; --payload releases a wait: event
  foldrun reject <run-id>   refuse one, with --note as the reason; --event-wait rejects an agent waiting on wait: event (it fails, the run ends)
  foldrun stop <run-id>     kill a run in flight — asks first, --yes means it
  foldrun stop --status running [--since 2h] [--until 1h] [--flow f]  every run a filter matches (runs/bulk): lists them, asks, stops only those (--dry-run, --to)
  foldrun stop <run-id> <run-id>…  stop several (runs/bulk): lists them, asks once (--dry-run, --yes)
  foldrun answer <run-id> "…"  answer the question an agent is asking while it works (--option <n> picks a choice)
  foldrun message <run-id> "…" say something to a running agent — it hears it after its next tool call
  foldrun sessions                          the project's conversations, the most recently used first: id, turns, last agent and status (--limit, --to, --json)
  foldrun sessions send <conversation> "…"  message another conversation of the project — it waits until that session's person includes it in a turn (--from <conversation>, --to, --json)
  foldrun sessions messages <conversation>  what a conversation was sent, oldest first (--waiting only those not yet in a turn, --take print what waits and take it — a coding agent's inbox, --wait [5m] with --take waits for the first one, --sent what it sent, --with <other> the thread with another both ways, --to, --json)
  foldrun sessions search <words>  find a foldrun code conversation kept on this computer by what was said in it — messages, replies, tool calls and their output (--here this folder only, --json)
  foldrun sessions share <email>   let someone into this project's shared session: invited as an editor if needed, then the line they paste (--to, --json)
  foldrun sessions join <organization>/<project>  take the invite waiting for you and open that project's shared session
  foldrun sessions shared [all | send "…" | pull [dir] | publish [dir] | stop]  one cloud coding agent the project's editors take turns with; every member sees every turn; all: every one you can reach, in every organization, with what is new since you last looked (--no-wait, --base, --note, --limit, --json)
  foldrun rerun <run-id>    run it again from a place (--from <n>) or from an agent (--agent <name>); --instruction "…" tells that agent something else this once; --wait
  foldrun rerun --status failed [--since 24h] [--until 2h] [--flow f]  rerun every run a filter matches, from --from <n> (default 1) — lists, asks (--dry-run, --to)
  foldrun rerun <run-id> <run-id>…  rerun several (runs/bulk), from --from <n> (default 1) — lists, asks once (--dry-run, --yes)
  foldrun observe           where the organization fails, retries and spends, per project, then the window against the one before, why runs went wrong, the agents and tools to watch (--to <project> in full, --since <days>, --json)
  foldrun usage             what the organization consumed, and what it was charged week by week (--days <n>, --json)
  foldrun usage --session [id]  where one foldrun code conversation's spend went, row by row (/cost explain, outside the session; no id lists them; --json)
  foldrun usage --calls --ids <id>,…  what single model calls cost, as the platform metered them: tokens, list price, what you pay (each reply's foldrun-call-id header; --json)
  foldrun usage --limit <n>  how many rows of by flow and by agent (the most charged; default 10, 0 hides them)
  foldrun usage compute     cores, GiB and disk its running agents may hold — the organization, each project, each live run — what they hold now, and the agents waiting for room (--json)
  foldrun usage meters      credits, the plan fee, sandbox sizes, and metered compute, storage, network and tokens — your own key at 0 credits (--since <day>, --until <day>, --json)
  foldrun usage rates       what each meter costs this organization, its plan and the plans on offer, and the price list for foldrun's models (--json)
  foldrun usage budget      spend against each cap — the organization's and each project's budget:, what is spent in its window (today, this week, this month) and how close it is (--to <project> for one, --json)
  foldrun schedule          every flow that fires on a clock, its cron line and the next times (--to <project>)
  foldrun schedule tick     fire whatever is due now — Settings' "Run scheduler now"
  foldrun guide             write the coding-agent rules: a block in AGENTS.md and CLAUDE.md importing it (--check, --print; --prompt a prompt to paste into your own coding agent, from sign-in to a live flow; --home the skill that tells this computer's coding agents how to message foldrun code sessions, --home --off takes it out)
  foldrun docs [page]       foldrun's docs, from the copy this CLI ships — what a coding agent should read (--path)
  foldrun triggers          why nothing ran: per flow, fired vs started and every reason, then the newest decisions and the deliveries at the hook and inbox URLs (--since <days>, --limit <n> of each, default 10, --to <project>, --json)
  foldrun storage <verb>    what a project produced: ls [prefix], cat <path> (--preview: a PDF, sheet, deck or zip as text), get <path>, put <file|folder>... (--into <folder/>, --as <path> for one file), rm <path> — and share <path> (--ttl <days>, --forever), shares (--all), unshare <token|id>
  foldrun storage mv <from> <to>  rename a stored file or folder (--dry-run, --json, --to <project>)
  foldrun project files mv <from> <to>  rename project source and update its references (--dry-run, --no-references, --json, --to <project>)
  foldrun library mv <kind>/<from> <kind>/<to>  rename a shared file or folder and update project references (--dry-run, --no-references, --json)
  foldrun storage text <path>  a file in a project's storage as text, read by the platform (PDF, scan, document, sheet, recording) — printed, and written beside it as <path>.txt unless --no-write (--lang, --ocr, --engine, --wait, --json; --to or --project <ws>)
  foldrun storage ls --all  every project's storage, as the organization's Storage page: a block per project, busiest first ([prefix], --json)
  foldrun runtimes          the environments a deployed project's agents need (python, pip and npm packages) and whether each is built — failed ones with the installer's error (--wait holds on while any is building)
  foldrun billing           the credits left, what ends and when, what pays now, recent ledger entries (--limit <n>)
  foldrun billing statement [YYYY-MM]  a month of the ledger (--csv for the file, --file <path> to save it)
  foldrun billing invoices  the plan's tax invoices from Stripe (number, date, amount, status, link) and every credit purchase with its receipt (--json)
  foldrun billing wallet    the credits left, burn, runway, auto top-up — also set auto-top-up --threshold <usd> --amount <usd> | off, set email <address>
  foldrun billing wallet clear email  no receipt or low-balance email (set auto-top-up off keeps the threshold and refill for next time)
  foldrun billing details   who invoices are made out to — also set --name "…" --abn … --address "line1, city, state, postcode, AU" --email …
  foldrun billing details set --clear-address | --clear-email | --clear-abn  drop one from the invoice details, the rest kept
  foldrun billing details set --buyer person|company --national-id … --economic-code … --postcode …  an Iranian invoice (the economic code is a company's)
  foldrun billing portal    a link to Stripe's billing portal (owner only)
  foldrun billing plans     your spending and monthly limit; where plans are sold, each plan's credits, weekly limit and price, and what is left of yours. Manage with plan starter|pro|max|ultra, plan cancel, plan resume (asks first)
  foldrun billing limit <usd|none>  set or clear the monthly spending limit; with a plan, the most top-ups may pay (asks first)
  foldrun billing top-up <usd>  Stripe's checkout page for adding credit (owner only; --no-browser prints it)
  foldrun billing card      Stripe's page for saving a card for auto top-up (owner only)
  foldrun browser           a real Google Chrome on this computer for an AI app (Claude Code, Cursor, Codex), driven by the gallery's own browser program: setup (checks Chrome, installs Playwright once), open [url] (sign in to sites yourself — logins stay in its own profile), close, reset (signs out of everything, asks), window shown | hidden (a window you see, the default, or in the background), first chrome | window | cloud | ask (which browser Claude normally uses; ask, the default: it asks once), doctor, mcp (the MCP server: \`claude mcp add --scope user foldrun-browser -- foldrun browser mcp\`). One window for every session: later calls reuse the open Chrome (a page of its own is a tab of it); it closes when the last session that used it ends
  foldrun gallery           the platform's built-in tools (web, docs, video) and skills (modern-website, motion-video, xlsx, docx, pptx, pdf, data-analysis and more), and whether you keep your own copy — also pull (a copy for offline runs), upgrade <name>, --json
  foldrun identity          what your cloud must trust for keyless identities: the issuer and each agent's subject (--to <project>, --json)
  foldrun jobs              the four jobs — governance, guardrail, observability, evaluation — and what each has set (--to <project>, --json)
  foldrun organization           the organization's defaults — also set <key> <value>, clear <key> (timezone, notify, budget, concurrency, compute vcpu <n> memory <GiB> disk <GiB>, deploy_block none|secrets|security, network_enforce on|off, owner, alerts <threshold> <value>, judge model|effort <value>; or <job>.<field>, e.g. governance.owner), pause [--reason] [--stop] / resume (the kill switch), telemetry [set <url> --header name=\${SECRET} (others kept; name= drops one) | clear | test] (runs as OpenTelemetry traces), providers (--check) (profiles lists saved sign-ins)
  foldrun organization clear compute <vcpu|memory|disk>…  drop just those figures of the organization's pool · clear notify <email|url>: drop one channel, the other and the events kept
  foldrun organization beta on|off  opt this organization in or out of early features
  foldrun organization export    everything the platform holds about the organization as one JSON file (owner only; --file <path>, --force)
  foldrun organization limits    what the plan lets the organization hold (projects, members, API keys, scheduled flows, shortest schedule, A2A publishing, organizations you own): each plan's figure and what is in use (--json)
  foldrun organization connections  the same for every project you may see, each row naming its project (--json); --in: the organization's ways in
  foldrun organization model     what agents run on — your own key: set <provider> --key <api key> (--key - reads stdin, or asks for it hidden in a terminal; custom --base-url --format; --use runs on it at once, as use own), remove; or foldrun's models (billed in credits): use foldrun --provider <p>, use own, prices (every model behind foldrun's proxy, in your plan or not; run one with model: <provider>/<model> or /model in foldrun code)
  foldrun project         one deployed project's settings (--to) — also set <name|description|timezone|budget|compute|notify|network_enforce|owner|alerts|judge> <value> (compute vcpu <n> memory <GiB> disk <GiB>: this project's pool) (or <job>.<field>), clear <key>, pause [--reason] [--stop] / resume (the kill switch)
  foldrun project move --project <name> --to-organization <id> --preview [--json]  preview impact and capacity
  foldrun project move --project <name> (--to-organization <id> | --owner-email <email>) [--json]  send a move offer
  foldrun project move status <id> [--json]  read a move receipt
  foldrun project clear compute <vcpu|memory|disk>…  drop just those figures of its pool · clear notify <email|url>: one channel, the rest kept (--to)
  foldrun project repo    --land <ref|sha> merges an agent commit into built-in main; the project's linked GitHub or GitLab repository and branch (--to, --json); link <connection> <owner/name> [--branch <b>] [--path <folder>] [--no-deploy-on-push], push on|off, deploys, deploy <id> [--confirm-deletes], unlink
  foldrun project vocabulary  the names the dashboard's editor completes in a project: agents, flows, skills, tools, hooks, secrets, types, documents and models (local folder by default, --local, --to <project>, --json)
  foldrun project connections  what a deployed project's agents reach out to: remote A2A agents, MCP servers, APIs and services, sites added to the network — names and hosts, never a secret (--to, --json); --in: its ways in (the API, MCP, run socket, webhook, email and A2A flows)
  foldrun notify test       send one test notification from a project and say what happened (--to <project>)
  foldrun webhooks deliveries  the notify: webhooks a project sent, newest first — status, attempts, last answer (--failed, --status <s>, --event <e>, --limit, --offset, --to)
  foldrun webhooks redeliver <id>  send one delivery again now, same X-Foldrun-Delivery id; exits 1 when refused (--to)
  foldrun webhooks subscriptions  the organization's webhook subscriptions: where foldrun POSTs the events each lists (admin) — add <url> --events a,b [--projects] [--description] (prints the signing secret once), show <id>, set <id> [--receiver <url>] [--events] [--projects x,y|'*'] [--description] [--enabled true|false] [--rotate-secret], test <id>, rm <id>; deliveries and redeliver take --subscription <id> for one's log
  foldrun notifications     what mail you get, category by category, and which are always sent (--json)
  foldrun notifications set <category> on|off  turn one off or back on — organization-wide, or --to <project> for run-alerts and approvals
  foldrun flags             the feature flags for this organization: each on or off, and why — set for this organization, for every organization, a staged rollout, or the default (--json). Read-only: the platform's operator changes them
  foldrun history [path]    every change to a deployed project, newest first (--id <revision> for its diff, --limit, --to); --library: an organization library file's versions, named <kind>/<path>
  foldrun history restore <path> --id <revision>  put one file back as that revision left it, as a new version — diff, asks (--yes, --dry-run, --to; --library for <kind>/<path>)
  foldrun restore <ws> --to <revision|time|age>  put a project's source back as it was then — shows the change, asks for the name typed back (--dry-run: the diff only, --yes)
  foldrun backups           how the organization is backed up (encrypted?), when it last was, the snapshots it is in — also request --what runs|state|storage|everything --at "<when>" [--to <ws>] [--backup <id>] [--note]
  foldrun backups requests  every restore asked of the platform organization, and where each stands (--json)
  foldrun secrets set NAME  store a secret (prompted, never echoed) — also ls, rm, status; --kind file|ssh|api|service-account|m2m|client-cert|identity|token-exchange for the other shapes; --oauth2 for a refresh token; --site <domain> (repeatable) binds it as it is stored; --organization --projects a,b or --none limits it as it is stored
  foldrun secrets ls        the secrets in scope: where each is set, its sites and projects — and on the platform whether the far end last accepted it, refused it (since when) or nothing has used it yet (--json)
  foldrun secrets rm NAME   delete one (asks; --yes) — an oauth2 secret's grant is revoked at the provider; an organization secret's saved OAuth client left unused is named, and --with-client deletes it too (asks)
  foldrun secrets sites NAME [site…]  bind a secret to sites: the egress proxy fills it for those alone and it never enters a sandbox; no sites lists them, --clear unbinds
  foldrun secrets projects NAME [project…]  limit an organization secret to those projects — every other one finds it not set; --all opens it to every project again, --none to no project, no names shows which may use it (an admin over every project; applies to runs that start after it)
  foldrun secrets projects NAME … --if-projects <a,b|all|none>  only if the list is still the one you read — refused otherwise, as Settings does
  foldrun secrets clients   the OAuth clients saved on the platform — also add <name> (--authorize-url/--token-url, --client-id, --scopes, --authorize-param name=value), rm <name>
  foldrun connect NAME      OAuth sign-in from the terminal, stored as an auto-refreshing secret — --client <saved> runs it from a saved client through the platform, --mcp <url> from an MCP server's URL
  foldrun deploy [dir]      push the whole organization, or deploy <project> for one of them
  foldrun pull [project]  bring the platform's organization down here (refuses to clobber; --force overrides)
  foldrun export [project]  a deployed project as a .zip — agents, flows, tools, skills, evals, knowledge; never memory, state or secret values (--flow <name> or --agent <name> for one, with what it needs; --file <path>|-, --force)
  foldrun import <file.zip>  take a package in: shows what it adds, would replace and still needs, then asks (--to <project>; a new name makes a project; --dry-run, --overwrite, --yes, --json)
  foldrun import <folder|file.skill|file.zip>  a skill from elsewhere into the project: reviewed for security (a blocking finding refuses it), converted, shown, then asks (--library: the organization library; --as <name>; --to, --dry-run, --overwrite, --yes, --json)
  foldrun import claude:<name> | codex:<name>  a skill this computer's Claude Code (~/.claude/skills, $CLAUDE_CONFIG_DIR) or Codex (~/.codex/skills, ~/.agents/skills) has, the same way; claude: or codex: alone lists them to pick (prints them with no terminal). Links are never followed
  foldrun import <folder|file.zip>  a plugin (plugin.json: skills, tools and hooks in one package), the same way; --overwrite replaces the installed version (--library, --to, --dry-run, --yes, --json)
  foldrun import --list | --remove <plugin>  the plugins there, and what was edited since; remove one, every part of it (--library, --to, --dry-run, --yes, --json)
  foldrun snapshot push [dir]  send a git folder for an agent on foldrun to work on: what git would commit, checked for secrets here and on the platform, answers the snapshot id (--to <project>; --dry-run, --out <file.tar.gz> (--force over one that is there), --json)
  foldrun snapshot list     the snapshots a project holds: when each was last sent, its size, what keeps it, and how full the organization is (--to <project>; --limit 1-500, default 100; --json)
  foldrun snapshot rm <id>  delete one (its first 8 characters or more), or --before <7d|2026-12-10> for every one last sent before then; asks first (--yes, --json). One a run still works on is kept
  foldrun status [project]  per project: what is added, changed or gone since the last deploy
  foldrun status --platform  is the platform up: each component, and any incident or maintenance posted (--json)
  foldrun status --platform --history  uptime per component per day and the incidents in the window, as the status page's bars (--days 1-90, default 90; --json)
  foldrun projects        what exists here and on the platform (--json for a script) — also rm <name> (--platform --yes)
  foldrun projects show <name>  what is deployed in one: its agents, flows and how each fires, its files by folder (--json)
  foldrun projects new <name> --platform  make it on the platform: blank (an AGENTS.md), or --starter for the example researcher, writer and flow
  foldrun projects demo   make the demo pipeline project on the platform — "Try the demo pipeline"
  foldrun projects folders [<dir>]  a folder on this computer for each project, to open in Claude Desktop (Projects, New project, Use a folder): each holds a CLAUDE.md naming its project, the files stay on the platform. Run again after a change; nothing is deleted (--json)
  foldrun projects use <name>  the project your commands use when they name none (no --to, no project folder) — checked on the platform, kept on this sign-in; no name shows it, --clear forgets it
  foldrun library           the organization's shared library on the platform: ls [skills|tools|hooks|knowledge|memory], cat <kind>/<path>, put <kind>/<path> (--file, else stdin), rm <kind>/<path> (asks)
  foldrun library skills ls | put <folder> | info <id> [version] | versions <id> | publish <id> <folder> | rm <id> [version]  Skills API on the key's project (--to <project>) or --organization; ls/versions take --page and --limit, ls takes --source, put takes --title, uploads take --once <key>, rm asks (--yes); --json prints the API response
  foldrun library new <kind>/<name>  a new one from the platform's template, as the Library page's New (--template <transport or gallery entry>, --language)
  foldrun find <words>      search the organization as the dashboard's ⌘K does: projects, agents, flows, tools, skills, knowledge, memory, runs (--json)
  foldrun invoke <flow>     start a flow on a running platform (--to <project>; --once <key> so a retry never starts a second run; --tag <t> repeatable)
  foldrun source links <path>  links and backlinks here, or deployed with --to <project> (--library for shared files, --json)
  foldrun source <verb>     the files on a platform, one at a time: ls, cat <path>, put <path>, mv, rm (--to <project>)
  foldrun source new <kind> <name>  the dashboard's New for any document — tools, knowledge, memory, skills (agents, flows, evals too): the platform writes the template (--agent <a> inside one agent, --template, --language, --to)
  foldrun source put <path> --check  the editor's checked save: refused with the issues (exit 1, nothing saved) when the file would not check out; --empty writes an empty file
  foldrun source share <path>  the dashboard's Move to shared: a skill, tool, script, knowledge or memory file (a skill or folder tool whole) into the organization library, then out of the project — asks (--yes), --dry-run, --overwrite (--to)
  foldrun open [page]       the dashboard for this project, in the browser
  foldrun api spec          the platform's OpenAPI 3.1 document (GET /v1/openapi.json) — stdout, or --out <file>; --asyncapi: every webhook it sends, as AsyncAPI 3.0 (GET /v1/asyncapi.json)
  foldrun api version       the API version this organization's requests get, the versions served, the rate limits, your last 30 days by version and any deprecated route you still call — also pin <YYYY-MM-DD>, unpin (admin; --json)
  foldrun changelog         what is new on the platform and what was fixed, newest first — and the API's versions, breaking changes and deprecations (--limit <n>, --json)
  foldrun version           this CLI's version, its core's, and the platform's: release, API version, component shas — warns when the platform ships a newer CLI (--json)

Signing in
  foldrun login             sign this machine in from the browser (--token <key> to skip it); on a platform with its own API address the calls go there, pages stay on the dashboard; --with github|gitlab signs in with GitHub or GitLab's device code instead (where the platform offers it)
  foldrun login <site> --url <address>
                            open a browser, sign in to that site by hand, and store the
                            session: cookies, storage and the browser identity it needs
  foldrun logout            forget this machine's key, and revoke it where allowed
  foldrun whoami            who you are on the platform: organization, role, projects
  foldrun signup status     can a stranger sign up on the platform: free sign-up, paid sign-up, the places left, and the plans sold while paid is in effect — the open /v1/signup, no key sent (--url, --json; exits 1 when it does not answer)
  foldrun signup waitlist <email>  join the sign-up waiting list while sign-up is full or closed: a sign-up link is mailed when a place opens — the open /v1/signup/waitlist, no key sent (--url, --json)
  foldrun me                the person this machine is signed in as: name, address, timezone (--json)
  foldrun me name <first> [last]   set your name (--clear for none) · foldrun me timezone <zone|auto>   the zone you read times in · foldrun me sign-ins   your GitHub and GitLab sign-ins
  foldrun organization members      who is in the organization: role, the projects each may open, when they joined (--json)
  foldrun organization invite [email]  invite someone (--role viewer|editor|admin, default editor; --projects a,b or --all; --no-send): prints the link, once. Your own foldrun login, never a key made by hand; an owner's sign-in here acts as admin, so an admin invite is the browser's
  foldrun organization role <email|id> <role>   change a member's role (viewer, editor, admin); their keys above it stop
  foldrun organization access <email|id>   which projects they may open: --projects a,b, --all or --none; never wider than yours
  foldrun organization remove <email|id>   remove a member — asks first (--yes with no terminal); their keys and pending invites stop. Transfer stays in Settings → Organization
  foldrun organization invites      the organization's pending invites — address or "anyone with the link", role, projects, who made it, when it expires, its id (--all for accepted, revoked and expired too; --json). Never the link: each works once, shown only to its maker
  foldrun organization invites revoke <id>   take an invite back: its link stops working at once (an admin's; a key may)
  foldrun organization invites resend <id>   mail a pending invite again (once in ten minutes)
  foldrun organization invites link <id>     print a pending invite's copy link, to hand over yourself
  foldrun organization invites mine          the invites waiting on you; join <id> or decline <id> answers one
  foldrun organization git          the organization's GitHub and GitLab connections (--json); connect github|gitlab [--existing] prints the address to finish it in your browser (an owner's or admin's); disconnect <id> (unlinks its projects; --yes); repos <id> [words]: what it reaches
  foldrun onboarding        the organization's getting-started checklist, done or not, the next item first; --to <project> adds that project's checklist (--json)
  foldrun preferences       your own settings on the platform — the theme; set theme system|light|dark (a key acts for whoever minted it)
  foldrun doctor            check the path to the platform: node, CLI, where its files are kept, model credential, organization, DNS, a timed /v1/healthz, and the road test (small and 64 KiB calls at every address the API names)
  foldrun home              where foldrun keeps its files on this computer: ~/.foldrun, or the XDG config, state and cache folders when those are set and there is no ~/.foldrun (--json)
  foldrun home migrate      move an existing ~/.foldrun into the XDG folders — asks first (--yes), overwrites nothing, loosens no mode
  foldrun profiles          every sign-in saved on this machine, and which one is active
  foldrun profiles prune    forget the saved sign-ins that no longer work (--unreachable: also those whose platform did not answer)
  foldrun use <name>        act as one of them from here on
  foldrun keys ls           the organization's API keys: created, last used, expires, scope, and which are a machine's CLI sign-in (they renew themselves) — also create <label> [--expires 90d], rotate <id> [--grace 1h], revoke <id>
  foldrun keys create <label> --a2a --to <ws> --flows a,b  a key for an OUTSIDE agent: it reads their cards at /a2a/<id> and calls them at /v1/inbound/<id> (--max-tasks N open at once, default 10; --expires); shown once
  foldrun keys service ls --to <ws>   the project's service accounts: identities it owns for a partner's keys, so a key outlives the person who made it (add <name>, disable <name>, rm <name>: disable and rm revoke its keys)
  foldrun keys create <label> --a2a --to <ws> --flows a,b --service <name>   an A2A key owned by that service account, not by you (90 days at most; rotate it with keys rotate)
  foldrun keys set <id> --sonnet openai/gpt-6   which model the key runs each Claude Code tier on (--opus, --haiku; - clears one, --clear all)
  foldrun keys set <id> --customer required|optional  whether every run or gateway call with it must name an end customer — create one that requires it with keys create … --require-customer
  foldrun keys create laptop --model-access --claude-code   create an API key with model access and write the URL and key into Claude Code settings on this machine
  foldrun keys create partner --model-access --role viewer --projects <one> --require-customer --cap 20 [--daily 5] [--wallet 20]   a key held tighter: a viewer in one project, limits of its own, bought credits only up to --wallet (a subscriber's own key, without --require-customer, has none at the gateway)
  foldrun keys set <id> --wallet <usd>          an organization key's wallet budget: the most bought credits may pay for its calls (0: the plan only)
  foldrun keys set <id> --media text|as-is      text: images and PDFs in its model calls are read into text by foldrun first (no image tokens); as-is (default) sends them on
  foldrun keys create ci --model-access [--daily 50] [--cap <usd>] [--wallet 5]   ONE key for the platform API and foldrun's models (/v1/messages, foldrun code with FOLDRUN_TOKEN): its role and projects as any API key, model calls paid by the plan, then the organization's own terms (or the limits given); an admin of every project
  foldrun gateway batches create <requests.jsonl> [--customer <id>]  submit one {custom_id, params} per line at standard model rates. Prints the batch as JSON.
  foldrun gateway batches list [--limit <1-1000>] [--before-id <id> | --after-id <id>]  print a page of batches as JSON, newest first
  foldrun gateway batches show <id>     print the batch status, request counts and result availability as JSON
  foldrun gateway batches cancel <id> [--yes]   request cancellation and print the updated batch as JSON
  foldrun gateway batches delete <id> [--yes]   delete an ended batch and its results and print the deletion receipt
  foldrun gateway batches results <id> [--out <file>]  download an ended batch as JSONL to stdout or a file
  foldrun gateway usage         the credits left, and any limits and when they reset, for the key Claude Code uses on this computer; /usage in Claude Code shows the same (GET /v1/usage)
  foldrun gateway status        the key, plan and address Claude Code uses on this computer, and whether the service is up; /status in Claude Code shows the same
  foldrun gateway upgrade       the larger plans, where they are sold, and the page to top up on; /upgrade and /usage-credits in Claude Code show the same
  foldrun gateway limits        whether something is used up now, when it opens again and the other ways to go on; /rate-limit-options in Claude Code shows the same
  foldrun gateway privacy       where to read what is kept and to see who has access; /privacy-settings in Claude Code shows the same
  foldrun gateway feedback "<what happened>"  send a report about Claude Code on foldrun, with the versions and nothing else; /feedback and /bug in Claude Code do the same
  foldrun gateway login         sign in again and give Claude Code a new key; /login in Claude Code does the same
  foldrun gateway logout        take foldrun's address, key, commands and models out of Claude Code's settings on this computer; /logout in Claude Code does the same
  foldrun gateway cloud start "<task>" | wait <job id> | list  a task on a copy of this folder in the cloud, its answer, and the latest jobs; /cloud and /teleport in Claude Code
  foldrun gateway cloud review [base]  a deep review in the cloud of what changed since that branch or commit (the main branch when none is given); /ultrareview in Claude Code
  foldrun gateway cloud motion <name> [file]...  a short video made in the cloud from a brief on stdin and your own pictures or sound; \`wait\` saves it in this folder; /motion in Claude Code
  foldrun gateway cloud schedule <name> "<cron>" <time zone> | unschedule <name> [--to <project>]  the task on stdin, in the cloud at set times; /schedule in Claude Code
  foldrun gateway cloud projects | project <name> | github  the project cloud jobs run in, and the address that connects GitHub; /remote-env and /web-setup in Claude Code
  foldrun gateway status-line   Claude Code's status line: with the session Claude Code sends on stdin, the model, context and plan bars, tokens, cache, the key's spend and limits, repo and folder (ASCII, every OS; NO_COLOR for no colour); with no session, the one spend line (asks the gateway; kept 10 s, --cache <s>)
  foldrun generate <format> <file>... --to <project>  create a file in project storage from Markdown, a JSON spec, SVG or ZIP inputs (txt md csv json zip docx pptx xlsx pdf svg png). --as <filename>, --template default, --dry-run for a quote, --json. Use --from <storage-path> instead of local files for a stored source.
  foldrun generate <format> <file> --here  the same with no project: a deck (.json), a page (.html), a drawing (.svg) or Markdown in, the file saved in this folder, on the key Claude Code runs on. --as <file>, --template default|dark|editorial|bold for a deck, --replace to write over the last one, --dry-run for the price; /slides, /design and /whiteboard in Claude Code run it
  foldrun text <file>       a local file as text: uploads it to the platform, which reads it — a PDF or scan (OCR in Persian or English), a Word, sheet or slide file, a recording — and prints the text (--lang fa|en|auto, --ocr auto|always|never, --engine docling, --out <path> or -o <path>, --json, --wait <s>); a long job is polled until it ends
  foldrun talk              speak a prompt: records the microphone until you stop talking, foldrun's own Whisper turns it into text (Persian with the Persian model), prints the words — Claude Code's /talk runs it (--lang auto|fa|en…, --max <s> up to 120, --silence <s>, --file <audio or video> instead of the mic, --mic <name>, --plain, --json; the gateway key from ANTHROPIC_AUTH_TOKEN or --url/--key)
  foldrun a2a ls --to <ws>  what a project serves over A2A: each flow's a2a:, card and endpoint URLs, its A2A keys (admins), recent tasks and the key that asked (--json)
  foldrun a2a publish <flow>  set a2a: publish: true in the flow (--to <ws>: the deployed copy, an admin's) — --name, --description, --example "…" (repeatable), --public-card | --private-card; diff, checked, --dry-run
  foldrun a2a publish <flow> --clear-name | --clear-description | --clear-examples  drop the card's name, description or examples (also on unpublish)
  foldrun a2a publish <flow> --accept-risk <agent,…>  accept that these agents hold a secret while they can run code (a2a: accept_risk, every one named; their answer goes to the caller) — without it such a flow is not published; --clear-accept-risk takes it out
  foldrun a2a unpublish <flow>  a2a: publish: false — no outside agent may call it; the rest of a2a: is kept (--to <ws>, --dry-run)
  foldrun a2a card <flow> --to <ws>  the flow's agent card URL and endpoint, then the card (a private card needs an A2A key in $FOLDRUN_A2A_KEY or --key-env)
  foldrun a2a call <card-url> "<text>"  send one message to an A2A 1.0 agent — a published flow or anyone's — and wait for the task (--data <json|@file>, --context <id>, --no-wait or --return-immediately, --max-wait <s>, --stream to follow it live, --json); the A2A key comes from $FOLDRUN_A2A_KEY or --key-env NAME, never this CLI's API key
  foldrun a2a status <task-id> --card <url>  the task as it stands now (--json; --stream follows it to its end) — cancel <task-id> --card <url> stops it (asks; --yes)
  foldrun customers         your own users, by the id on their runs and gateway calls: the limits each is held to and who is blocked — block <id> [--reason], unblock <id>, usage [--days 7] (model spend per customer), limits --starts-per-minute N --max-open-runs N --gateway-rpm N --gateway-concurrency N --daily-model-usd D (default / none puts one back), tracked [--all] (the end customers your plan counts), add <id…> (register ids by hand), forget <id…> (frees their places; asks, --yes), --json
  foldrun audit             the organization's audit log, newest first: sign-ins, keys, invites, secrets by name, deploys, support views (--since 7d, --action, --actor, --to, --all, --csv)
  foldrun --version         this CLI's version, offline (\`foldrun version\` also asks the platform)
  foldrun update [--check]  take the latest foldrun now (a new major too); --check only asks. On its own the CLI updates itself once a day in the background to every newer release, a new major included (switched to only once it starts on this computer); --auto on|off turns that on or off (FOLDRUN_NO_AUTO_UPDATE=1 also turns it off)
  foldrun --help            everything; \`foldrun <command> --help\`, \`-h\` or \`foldrun help <command>\` for one (never runs it)

Options
  --project <dir>         the project folder (default: .) — on init, the first project's name
  --flat                    init: the old single-folder shape, no organization around it
  --from <template>         init: start from a shipped template, e.g. templates/hello (new takes it too)
  --starter                 new, projects new: include the example researcher, writer and publish flow (a new project is blank)
  --transport <k>           tool new: script (default), http, mcp, graphql, websocket or grpc
  --language <l>            tool new, source new, library new: the script's language — javascript, python, bash
  --task "<text>"           run, invoke, flow run, agent run: the instruction for a manual run; code: one turn, then exit
  --no-task                 agent run: start it with no instruction — the agent works from its own prompt alone
  --task "<text>"           flow inputs save: the task the saved set holds (--file <path> reads it from a file)
  --snapshot [dir|id]       agent run: a folder for the agent to work on — sent first (this folder when bare), or a snapshot id foldrun snapshot push answered
  --apply                   report patch: put the patch into --dir (default this folder) after git apply --check, asking first unless --yes
  --dir <folder>            report patch: the folder --apply puts the patch into (default this one)
  --test                    run, invoke, code: a test run — nothing outward, state/ untouched, receipts on the run page
  --fresh                   run, invoke: every reuse: line runs, looking up no kept answer (its answers are kept)
  --file <path>             invoke, agent run: a file handed to the run (repeatable) — a storage path, or ./local-file uploaded to storage/inputs/ first; the first agent finds them in inputs/ and can read images and PDFs (FOL-163)
  --require-customer        keys create: every run (or gateway call) with the key must name an end customer (FOL-168)
  --customer <id>           invoke, agent run: which of your own users the run is for (FOL-168) — limits and blocks follow it; runs: only that customer's runs
  --reason "<text>"         customers block: why, kept on the block and the audit log
  --context <id>            invoke, agent run, code: a turn of that conversation — the first agent reads the earlier runs started with the same context (any id you choose, 1–200 printable characters); runs: only that conversation's runs
  --control                 report live: drive the shared page with NDJSON on stdin (action: take, input or release with mode handback or discard). Read status, frame and ack on stdout. Choose --session <id> when several are live. Watch without --control for browser phases, memory pressure and failures.
  --follow                  logs: keep tailing a live run (with --url: on the platform)
  --ws                      logs --follow, invoke --watch: follow over the run socket (one WebSocket) instead of the event stream
  --status <s>              runs, stop, rerun: only these statuses, comma-separated (failed, completed, awaiting-approval…)
  --since <span>            runs, stop, rerun: only runs started within 24h, 7d, 90m, 2w, or today (the last 24h)
  --since <day>             usage meters: the period's first UTC day, YYYY-MM-DD (default the first of this month)
  --since <span>            audit: entries from 24h, 7d, 30d ago, or a date (default 7d); --until <date> ends the window
  --action <a>              audit: one action (apikey.created) or a family (apikey, secret, member, support)
  --actor <who>             audit: one person or key — an email, key:<label>, support:<email>
  --since <days>            observe, triggers: the window in days (observe default 7 as the organization Observe page, observe --to 30 as a project's; triggers 7); observe takes --days too
  --until <span|date>       stop, rerun (bulk): only runs started before then — 2h ago, or a date; usage meters: the period's last UTC day (YYYY-MM-DD)
  --verdict <v>             runs: only completed runs whose summary leads with it — good, bad, quiet, blocked (comma-separated)
  --existing                organization git connect github: pick an installation your GitHub account already has, instead of installing the App
  --branch <name>           project repo link: the branch the project follows (default: the repository's own)
  --q <words>               runs: the runs page's text search — every word, any order, across id, flow, project, status, verdict, summary and failure; assistant history: search the conversations
  --flow <name>             export: that flow and everything it runs; runs, stop, rerun: only that flow's runs; flow add: the other flow a subflow line runs; flow draft: the existing flow to redraft
  --agent <name>            code: the agent that works on the folder (default coder); report patch: whose patch, when several agents ran; export: that agent and what it grants; flow add: the agent a chain, parallel or router line adds; rerun: from the first place that agent has; report live: whose browser frame; source new: the agent the document belongs to
  --instruction "<text>"    flow add: what a new agent does (chain, review writer, workers coordinator, parallel with --group, router with --agent)
  --after <n>               flow add, flow move, flow paste: put the new group after the nth (0 = first); --before <n> before it (flow add); default last
  --group <n>               flow add, flow move, flow paste: the group a line joins, in parallel
  --at <n|agent>            flow add, flow rm, flow dup, flow set, flow move, flow copy: where a pattern goes on (or what is taken out, copied, edited, moved) — named as the flow page names it: its place (1 = the first; agents side by side share one), "3 · writer", the agent's name, or writer#2 for its second line
  --cases <V=agent,…>       flow add: a router's branches, e.g. BUG=bugs,DOCS=docs. Use --else <agent> when none matches
  --case <V=agent>          flow add router: repeat for each branch, or use --cases. Omit --agent to use an eligible preceding group
  --worker <agent>          flow add review: the writer. --critic <agent> reviews using --criterion "<text>"
  --candidate <agent>       flow add compare: repeat 2–4 times with --judge <agent> --rubric "<text>" --mode pick|combine
  --coordinator <agent>     flow add workers: repeat --worker 1–5 times. --summary <agent> adds synthesis
  --summary-instruction "<text>"  flow add workers: what the summarizing agent should return (requires --summary <agent>)
                            flow add parallel: repeat --agent <name[=instruction]> to create a group. With --group use --agent <name> and optional --instruction
  --each <e>                flow add: lines, items or "rows of <path>"; --max <n> caps it (1-20)
  --loop <n>                flow add: extra cycles, 1-5 (loop defaults to 3, review to 2); --until <MARKER> ends it (default APPROVED)
  --judge "<claim>"         flow add loop: adds a verify: judge: check to the step
  --question "<text>"       flow add: the ask a person gets before the agent starts; answer: which question of several (its id)
  --wait <span|event>       flow add: 90s, 30m, 4h, 3d or event
  --on-fail <agent>         flow add: who takes the job over when it fails
  --off                     flow add: remove a pattern from an existing step (fan-out, loop, approval, ask, wait, rescue, command)
  --schedule "<cron>"       flow trigger: the cron line a schedule fires on (5 fields, or @daily); --timezone <zone> the zone it is read in
  --organization, --started, --mine, --all  inbox: which bucket (default: assigned to you and started by you); --project <ws> only that project's items; inbox read --all marks every unread one read
  --dismissed, --unread     inbox: what you set aside; only what you have not read
  --read-only               mcp: offer the AI app only the tools that read — no run, approve, answer, message or stop
  --models <m[:effort],…>   eval compare: two to four tiers or model ids to compare, each with an optional :effort
  --max-usd <n>             eval compare: the spend limit — no run starts once the runs and judges have spent it (default 5)
  --payload <file|-|json>   flow filter: the delivery to test — a file, - for stdin, or JSON inline
  --kind <k>                secrets set: file (--file <path>), ssh (--host, --user, --port, --key-file or a prompted password), api (--base-url, --header "Name: value" repeatable, or --basic-user <u> with the password prompted or --basic-password), service-account (--file <key.json>, --scopes, --subject <user to act as>), client-cert (--cert-file, --key-file, --passphrase, --export to put it in the sandbox as files too), identity (--audience: keyless cloud access, no credential stored), m2m (--token-url, --client-id, --scopes; secret prompted), token-exchange (RFC 8693: --token-url, --client-id, --subject-secret <NAME> whose token is traded, --audience, --scopes, --requested-token-type <urn> to narrow it)
  --oauth2                  secrets set: store an auto-refreshing OAuth credential — token URL, client id, client secret and refresh token are prompted (--token-auth picks how the app proves itself)
  --token-auth <how>        connect, secrets clients add, secrets set --kind m2m|token-exchange, secrets set --oauth2: how the app proves itself at the token URL — post (the form body, the default), basic (HTTP Basic), none (a public app), jwt (private_key_jwt: --key-file or --generate-key), mtls (a client certificate: --cert-file, --key-file); mcp clients add: basic (default), post or jwt (with --jwks-file)
  --revoke-url <url>        connect, secrets clients add: the provider's https revocation endpoint (RFC 7009), when its metadata does not give one; deleting or reconnecting the secret revokes its grant there
  --dpop                    connect, secrets clients add, secrets set --kind m2m: DPoP-bound tokens (RFC 9449) — the connection gets its own key and its requests carry proofs
  --device                  connect: sign in with a code typed on any device (RFC 8628), no browser or loopback port here; --device-url <url> when --issuer does not give the endpoint
  --with-client             secrets rm: also delete the organization secret's saved OAuth client when no connection uses it any more (asks)
  --use                     organization model set: run on the key at once, as organization model use own, in the same request
  --client <name>           connect: run the consent from that OAuth client saved on the platform (secrets clients lists them)
  --mcp <url>               connect: an MCP server that signs in with OAuth, from its URL alone — the platform finds its sign-in (RFC 9728), registers foldrun there, saves the app (mcp-<host>) with the server as its resource, and runs the consent; the secret is bound to the server's host. The server must send iss (RFC 9207). --client-id <id> (a public client) when the server lets no app register itself; --scopes to ask for other scopes
  --subagent <name>         agent link, agent unlink: a worker it delegates to (subagents:)
  --consult <name>          agent link, agent unlink: a colleague it asks (agents:)
  --can-ask                 agent link, agent unlink: ask in its tools — it may ask you while it works
  --remote <name>           agent link, agent unlink: an outside A2A agent in its remotes: (link: with --card, --secret)
  --isolated                agent link: with --subagent, sandbox: own on the worker — each job runs in its own sandbox with its own tools, secrets and network
  --backup <id>             backups request: the snapshot to restore from, as foldrun backups lists it (optional — --at names the point either way)
  --description "<text>"    agent link: what a --subagent is for, when its file has no description:; agent new --platform: its one line; agent link --remote: what the remote does
  --secret <NAME>           agent link --remote: a vault secret NAME sent to the remote as a bearer token
  --model <model>           agent new --platform, agent link: haiku, sonnet, opus, fable (latest), opus-5.5, or an id (agent link: its own model:, alone)
  --pattern <p>             flow new --platform: pipeline (default), review-loop, fan-out, debate or router
  --template <t>            tool new --platform, source new, library new: a transport (script, http, mcp, graphql, websocket, grpc) or a gallery entry to start from
  --list                    agent import: list what could be imported, import nothing
  --history                 status --platform: the daily uptime and incidents, not just now
  --eval <name>             promote: the eval file to write to (default <target>-regressions)
  --expect "<line>"         promote: an assertion in eval syntax (contains: …, judge: …) — repeatable
  --case <name>             promote: the case's name
  --tag <t>                 invoke, flow run: a label on the run — repeatable, sent as tags
  --inputs <set>            invoke, flow run: the task is a saved input set (evals/<flow>-inputs.md, or an eval case for the flow)
  --to-organization <id>    project move: exact destination organization ID
  --owner-email <email>    project move: verified email address of the destination owner
  --preview                 storage cat: the platform reads the file and prints what is in it; project move: show impact and destination capacity
  --lang <fa|en|auto>       text, storage text: the language to read it in (OCR and speech; default auto)
  --ocr <auto|always|never>  text, storage text: read the page images too — auto does it where a page has no text layer
  --wait <s>                text, storage text: seconds the platform may hold the request before answering with a job, which the CLI then polls (30, 30s, 2m)
  --no-write                storage text: print the text only; the platform writes no <path>.txt beside the file
  --json                    text, storage text: the whole result — text, kind, format, pages, OCR pages, engine, warnings, cached
  --ttl <days>              storage share: how long the link works (default 7); --forever: it never expires (keys create: the key never expires)
  --into <folder/>          storage put: upload under that folder of storage/
  --as <path>               storage put: the path one uploaded file lands at; agent import: the name the copy gets; import (a skill): the name it is installed under
  --csv                     billing statement: the CSV file instead of the table
  --csv                     audit: the log as CSV, for an auditor (--file <path> to save it)
  --threshold / --amount    billing wallet set: auto top-up refills --amount (at least the platform's least top-up, $5 by default) when the balance falls below --threshold
  --name / --abn / --address / --email  billing details set: the invoice's legal name, ABN, "line1, city, state, postcode, AU", receipt email
  --clear-address / --clear-email / --clear-abn  billing details set: drop that one from the invoice details, the rest kept
  --buyer / --national-id / --economic-code / --postcode  billing details set, an Iranian invoice: person or company, the national ID, a company's economic code, the postcode
  --clear-national-id  billing details set: take the Iranian buyer off the invoice details
  --clear-name / --clear-description / --clear-examples  a2a publish, a2a unpublish: drop that one from the card, the rest of a2a: kept
  --accept-risk <agent,…> / --clear-accept-risk  a2a publish: the agents accepted holding a secret while they can run code (a2a: accept_risk)
  --days <n>                usage: the window the charges cover (default 56); status --platform --history: 1-90 (default 90); observe: the same as --since
  --id <revision>           history: one revision in full, as diffs
  --engine <e>              text, storage text: the parser that reads the file (docling)
  --engine <e>              login: (with a site) the browser to sign in with — chrome (default: real Google Chrome, Chromium when it is not installed), chromium, firefox or safari
  --new-client              connect: enter a new OAuth client even when one is saved for the secret
  --ask                     sessions send claude:<id> | codex:<id>: answer from the end of its transcript now (the plan's model) instead of leaving the message for the live session
  --settings <file>         sessions hook install: the Claude Code settings file to add the hook to (default ~/.claude/settings.json)
  --at <n>                  approve, reject, message: only that agent, by its number from 1 as report prints it; approve/reject default to every one that is waiting
  --payload <json|text|@f>  approve: release an agent waiting on wait: event with this body, recorded as you
  --event-wait              reject: refuse an agent waiting on wait: event instead of a person's gate — it stops waiting, fails, and the run ends
  --note "<text>"           approve, reject: guidance the agent reads — or the reason for a refusal; billing credit: the ledger line's note
  --run <id>                eval --to: that eval run's verdict, by the id the run printed; runs nothing
                            flow add … command: the command that line runs in its agent's sandbox, no model
  --stale [days]            agent ls: only agents not run in that many days (never run included); bare, those past alerts: stale_days
  --reason "<text>"         organization pause, project pause: why — shown to everyone who opens it
  --stop                    organization pause, project pause: also stop every run going now (asks; --yes to mean it)
  --yes                     code: send the folder and apply the patch without asking (-p --local: let it change files and run commands in the folder); report patch: apply it without asking; approve, stop, rerun (bulk), pause --stop, flow rotate-hook, flow draft, assistant, history restore, restore <ws>, import, billing plan, project set name, organization remove, organization git disconnect, and every rm/revoke/unshare: skip the confirmation, deliberately (required with no terminal)
  --json                    report: the raw run record instead of the report; runs: { runs, next }; runs outputs: { runId, files, totalBytes }; observe, usage, api version, changelog, find, preferences, project vocabulary, flags, projects, projects show, agent ls, flow ls, agent import --list, backups requests, organization members, hook ls, secrets ls, triggers, storage ls --all: the raw document; version: {cli, core, platform}
  --events <a,b>            organization set notify: failed, awaiting-approval, completed; webhooks subscriptions add, set: the events it takes (asking, * too)
  --failed                  webhooks deliveries: only the ones that gave up
  --subscription <id>       webhooks deliveries, redeliver: an organization subscription's log instead of a project's notify: (--to)
  --projects <a,b>        webhooks subscriptions add, set: only events from these projects (set: '*' for every project)
  --receiver <url>          webhooks subscriptions set: a new address to POST to (--url stays the platform's)
  --rotate-secret           webhooks subscriptions set: a new signing secret, printed once; the old one stops at once
  --enabled true|false      webhooks subscriptions set: turn it off (no new deliveries; a retry due while it is off is skipped) or back on
  --asyncapi                api spec: the AsyncAPI 3.0 document of every webhook the platform sends instead of the OpenAPI one
  --limit <n>               runs, billing, history, changelog: how many rows; triggers: how many decisions and deliveries (default 10)
  --page <n>                runs: the nth page of --limit, newest first
  --before <cursor>         runs: the page after the cursor the last page printed (a time or a run id works too)
  --before <7d|date>        snapshot rm: every snapshot last sent before then
  --limit <n>               usage: rows of by flow and by agent, the most charged first (default 10; 0 hides them)
  --value "<text>"          secrets set: skip the prompt (careful with shell history)
  --site <domain>           secrets set, secrets sites: a site the secret is bound to — the egress proxy fills it for those alone (repeatable, or a,b)
  --clear                   secrets sites: unbind it; flow compute: no cap of its own; me name: no name; projects use: forget the default project
  --all                     runs: every run that matches, every page; secrets projects: every project may use the organization secret again; storage ls: every project's storage; storage shares: expired and revoked links too; mcp connections: the disconnected ones too; organization invite, organization access: every project
  --none                    secrets projects, secrets set: no project may use the organization secret; organization access: no projects
  --if-projects <a,b|all|none>  secrets projects: change it only while the list is still this one (refused, 409, when someone changed it since)
  --if-version <n>          organization model use: change it only while the choice is still that choiceVersion (organization model --json; 0: never chosen)
  --projects <a,b>        secrets set: store an organization secret limited to those projects, in the same write (with --organization); organization invite, organization access: the projects they may open
  --add <site>              agent network: add a site to its network: list (repeatable)
  --remove <site>           agent network: take a site off its network: list (repeatable)
  --out <file>              api spec: where to write the OpenAPI document (default: stdout); check: where to write the JSON or SARIF report; text: where to write the text (-o <file> too; refused when it exists, --force overwrites)
  --file <path>             source put, library put, flow paste: the local file to send (default: stdin); secrets set --kind file|service-account: the file it holds; storage get, report get, report live, organization export, export, billing statement: where to write it (- for stdout)
  --message "<why>"         source put: recorded on the file's revision; tool test: what a websocket tool sends once open
  --check                   source put: refuse the save when the file would not check out (422: the issues printed, nothing written)
  --empty                   source put: write an empty file on purpose (empty input is refused otherwise)
  --organization                 secrets: organization scope instead of the project's
  --wait                    invoke, agent run: hold on and print the result
  --path <p>                tool test: the path an http tool should probe, appended to its base:
  --operation <name>        tool test: the named query a graphql tool runs, or the Service/Method a grpc tool calls (a read only), its variables or fields as key=value
  --on <event>              hook add: what it listens for — tool.before, tool.after, agent.before, agent.after, run.before, or webhook.before (a webhook, before any run)
  --tool <pattern>          hook add: which tools a tool.before or tool.after hook sees — Bash, Write|Edit, mcp__* (default all)
  --library                 hook add, hook rm: in the organization library (every project), not this project; import (a skill): into the organization library
  --event <json|@file>      hook test: the event the hook reads on stdin (default: a sample for its on:)
  --watch                   invoke: follow the run's trace here as it happens
  --print                   open: print the URL only
  --budget <usd>            run starts and evals: a budget at or below the configured ceiling
  --caps <json>             run starts and evals: stricter limits, max_turns, timeout, or compute (vcpu, memory, disk)
  --from <n>                invoke, flow run, rerun: start at place n; the earlier ones are recorded as skipped (a bulk rerun defaults to 1)
  --no-browser              login, connect, billing top-up/card/plan: print the address instead of opening it
  --provider <name>         connect, secrets clients add: OAuth provider preset (for example google, github, microsoft or figma)
  --no-pkce                 connect, secrets clients add: leave PKCE off (only for an app with a secret whose provider refuses it)
  --issuer <url>            secrets clients add: the provider's issuer, checked against the iss it sends back (RFC 9207)
  --scopes "<a b c>"        connect: space-separated scopes (default: the provider's example; with --client, the saved client's default — the connection keeps the ones asked for)
  --client-id / --client-secret  connect: the OAuth app (prompted if omitted; secret never echoed)
  --port <n>                connect: loopback port for the redirect (default 8642 — register http://localhost:8642/callback on the app)
  --authorize-url / --token-url  connect, secrets clients add: the provider's own OAuth addresses
  --authorize-param name=value   connect, secrets clients add: an extra authorize-URL parameter the provider documents (repeatable — e.g. access_type=offline)
  --role <r>                keys create, organization invite: viewer, editor (default) or admin
  --no-send                 organization invite: make the link, mail nothing
  --expires <span>          keys create: when it stops working — 30d, 90d (default, as in the dashboard), 365d or never; --forever is never
  --grace <span>            keys rotate: keep the old key working for 1h or 24h while you swap the new one in (default 0: revoked now)
  --a2a                     keys create: an A2A key for an outside agent — with --to <project> and --flows a,b; --max-tasks <n> caps its open tasks (1–100, default 10)
  --cap <usd>, --daily <usd>  keys create --model-access: optional limits of the key's own, $0.01–$100000; on an organization on its subscription they bind only a key or call for an end customer
  --wallet <usd>            keys create --model-access: bought credits up to --wallet once the plan is used ($0–$100000; 0: the plan only; unsaid: the organization's own terms)
  --model-access            keys create: an API key that may also call foldrun's models — paid by the plan, then the organization's own terms
  --claude-code             keys create --model-access: also write the gateway URL and the key into Claude Code's settings (~/.claude/settings.json, or $CLAUDE_CONFIG_DIR) — nothing to copy
  --opus, --sonnet, --haiku <model>  keys set <id>: which model that Claude Code tier runs on with a model-enabled key (e.g. openai/gpt-6; - clears it)
  --key-env <NAME>          a2a call, a2a status, a2a cancel, a2a card: the environment variable holding the A2A key (default FOLDRUN_A2A_KEY) — a key is never taken on the command line
  --card <url>              a2a status, a2a cancel: the agent card of the agent that holds the task; agent link --remote: the https URL of its agent card
  --stream                  a2a call, a2a status: follow the task live over server-sent events (SendStreamingMessage, SubscribeToTask) when the agent's card says it streams

Platform options (deploy, invoke, secrets, logs, keys)
  --to <project>          deploy: the project on the platform to deploy to (default: the folder name); invoke, flow run, agent run, connect, secrets, storage, runs, logs, report: the project on the platform it acts on; flow add/show, agent link: edit or show the deployed copy instead of this folder; hook test: run the deployed hook on the platform; hook ls: list the deployed project's hooks and what they did lately; restore <ws>: the commit, date or age to put it back to (3d, 2026-09-28T14:00)
  --organization <name>           organization to deploy into (default: default, local only)
  --data <dir>              the installation's data directory
  --url <url>               a running platform (or FOLDRUN_URL, or where you last signed in)
  --token <key>             API key for --url (or FOLDRUN_TOKEN, or the one from foldrun login)
  --timeout <s>             seconds one request may take (or FOLDRUN_TIMEOUT; default 30, tool test 300)
  FOLDRUN_TIMEOUT=<s>       seconds one request to the platform may take (default 30)
  --profile <name>          use one saved profile for this command (see foldrun profiles)
  --quiet                   leave out the dim "acting as …" line a platform command prints on stderr
  --local                   deploy: into the installation on this machine, even when signed in
  --commit <sha>            deploy: record which commit this is
  --overwrite               import: replace files the project already has with different text (refused otherwise)
  --overwrite               source share: replace a library file of the same path (refused otherwise)
  --dry-run                 source share: list what would move, move nothing
  --dry-run                 deploy: check and report, change nothing; flow add, flow set, flow trigger, flow compute, flow move, flow paste, flow draft, assistant, history restore, agent link, agent unlink: show the diff, write nothing; restore <ws>: the diff only, restore nothing; import: the preview only, write nothing; stop, rerun (bulk): list what matches, touch nothing
  --no-runtimes             deploy: do not wait for the project's environments to be built
  --force                   deploy: deploy even while runs are in flight; pull, storage get, text: overwrite local files
  --yes                     deploy: allow deleting files this folder no longer has (asked otherwise; required with no terminal)
  --platform --yes          projects rm: delete it on the platform, deliberately
  --format <text|json|sarif>  check: how to print the findings (--json is --format json; sarif is for GitHub code scanning); --out <file> writes it there
  --fail-on <level>         check: exit 1 on a finding at this level or above — error (default), warn, info, never; --security makes it warn
  --rule <id>               check: only this rule, or a category (secret, security, content, supply-chain, config); repeat or comma-separate
  --changed                 check: only findings in files changed against git HEAD (--base <ref> compares with that ref instead, e.g. origin/main)
  --write-baseline          check: accept every current finding into .foldrun/check-baseline.json, so later checks show only new ones (--no-baseline ignores it)
  --platform                projects new, agent new, flow new, tool new: make it on the platform, not in this folder

Nothing here needs an organization. Set ANTHROPIC_API_KEY to run; init and check
work without one. \`foldrun login\` is for the hosted platform, or your own.`;

/** Print, then exit once stdout has taken all of it: the help is larger than
 *  a pipe's 64 KiB, and process.exit() right after console.log cut
 *  `foldrun --help | less` (and the test reading it) at 65536 bytes. */
const printAndExit = (/** @type {string} */ text) => new Promise(() => process.stdout.write(text + "\n", () => process.exit(0)));

/** What `koder --help` adds on top: the program first, then every verb as `koder <verb>`. */
const KODER_HEAD = IS_CLOUDAGENT ? `cloudagent — the coding agent, and the CloudAgent platform behind it

  cloudagent [dir]          open the coding agent in this folder (or dir) — the flags under cloudagent [dir] below
  cloudagent -p "<task>"    one turn, for a script
  cloudagent <verb>         the platform: login, deploy, check, run, eval, keys, organization, secrets… — all below
  cloudagent ./<folder>     the agent in a folder that has a verb's name (cloudagent ./docs)
  cloudagent --version      this version
` : `koder — the coding agent, and the CloudAgent platform behind it

  koder [dir]               open the coding agent in this folder (or dir) — the flags under koder [dir] below
  koder -p "<task>"         one turn, for a script
  koder <verb>              the platform: login, deploy, check, run, eval, keys, organization, secrets… — all below
  koder ./<folder>          the agent in a folder that has a verb's name (koder ./docs)
  koder --version           this version
`;

/** The help as the person's program spells it. */
const helpText = (/** @type {string} */ text, whole = false) => {
  if (!asKoder || WORDS.id === "foldrun") return text;
  return (whole ? `${KODER_HEAD}\n` : "") + asKoderText((whole ? text.replace(/^foldrun — agents are just folders\n/, "The platform — agents are just folders\n") : text).replaceAll("`foldrun --help`", `\`${CLOUDAGENT_COMMAND} --help\``));
};
const { asKoder: asKoderText } = asKoder ? await import("../src/koder-args.mjs") : { asKoder: (/** @type {string} */ t) => t };

if (!command || command === "--help" || command === "-h") {
  await printAndExit(helpText(HELP, true));
}

// Flags first, so the workspace is known before anything loads the core:
// single-workspace mode is an environment decision, read at import time.
// Flags that take no value. Without the list, `--organization --value X` read
// `--value` as the account's argument and stored an empty secret; `--force
// ./dir` swallowed the directory. A flag followed by another flag is also
// boolean, so an unlisted switch at least does not eat its neighbour.
const BOOLEAN_FLAGS = new Set(["hook", "replace", "no-references", "confirm-deletes", "no-deploy-on-push", "asyncapi", "fixed-tools", "cloud-browser", "web", "stream", "ws", "rotate-secret", "here", "ask", "no-sandbox", "local-only", "apply", "read-only", "organization", "follow", "control", "force", "oauth2", "wait", "watch", "print", "prompt", "dry-run", "help", "no-browser", "local", "test", "flat", "yes", "platform", "json", "forever", "all", "check", "new-client", "quiet", "off", "can-ask", "preview", "csv", "failed", "starter", "history", "list", "library", "clear", "security", "changed", "write-baseline", "no-baseline", "rules", "calls", "tree", "tool-error", "stop", "last", "no-pkce", "generate-key", "device", "write", "dpop", "export", "isolated", "no-wait", "dismissed", "unread", "started", "mine", "none", "a2a", "gateway", "claude-code", "login", "unreachable", "public-card", "private-card", "return-immediately", "online", "overwrite", "no-send", "event-wait", "with-client", "use", "clear-name", "clear-description", "clear-examples", "clear-accept-risk", "clear-address", "clear-email", "clear-abn", "clear-national-id", "clear-buyer", "clear-economic-code", "no-task", "empty", "plain", "no-beep", "require-customer", "no-write", "verbose", "waiting", "sent", "include-messages", "take", "home", "continue", "cloud", "model-access", "own-key", "no-resources", "fresh", "in", "existing"]);
// Flags said more than once collect into a list: `--tag a --tag b`.
const REPEATABLE = new Set(["tag", "expect", "header", "site", "add", "remove", "rule", "authorize-param", "example", "accept-risk"]);
/** Flags that become a list only when given more than once (FOL-163 `--file`). */
const LIST_WHEN_REPEATED = new Set(["file"]);
const FLOW_ADD_REPEATABLE = new Set(["agent", "case", "candidate", "worker"]);
// `--wait` is a switch everywhere but `flow add <flow> wait`, where it takes
// a span: `--wait 30m`, `--wait event`. Only a value that reads as one is
// taken, so `invoke x --wait` and friends are as they were.
const WAIT_VALUE = /^(\d+(\.\d+)?\s*[smhd]|event)$/i;
// `text` and `storage text` take --wait as plain seconds (`--wait 30`), and
// `-o <file>` as --out.
const textVerb = () => command === "text" || (command === "storage" && positional[0] === "text");
const flags = {};
const positional = [];
/** The words that were not flags, before any `--`: a `-y` among them is looked at (src/known-flags.mjs). */
const bare = [];
const { isFlag, flagProblem, watchFlags, jsonUnread, wrote } = await import("../src/known-flags.mjs");
// `-p` with a flag (or nothing) after it: the prompt is a word of its own, found after the loop (FOL-691).
let promptLater = false;
/** Where a `-p` with no prompt right after it stood among the words (FOL-691): a word after it is the prompt first. */
let promptAt = 0;
for (let i = 0; i < rest.length; i++) {
  if (rest[i] === "-o" && rest[i + 1] !== undefined && textVerb()) {
    flags.out = rest[++i];
    continue;
  }
  // `foldrun code -p "…"`: a script's one turn, as \`claude -p\` (FOL-223) — the short form of --task.
  // A flag after -p is a flag, never the prompt (FOL-691: `-p --yes --local "<brief>"` took --yes as the prompt).
  if (rest[i] === "-p" && command === "code" && rest[i + 1] !== undefined && !rest[i + 1].startsWith("-")) {
    flags.task = rest[++i];
    continue;
  }
  if (rest[i] === "-p" && command === "code") {
    promptLater = true;
    promptAt = positional.length;
    continue;
  }
  // After a lone `--` every word is a word, dashes and all.
  if (rest[i] === "--") {
    positional.push(...rest.slice(i + 1));
    break;
  }
  // Text that only starts with dashes ("--- a heading") is a word too.
  if (!isFlag(rest[i])) {
    positional.push(rest[i]);
    bare.push(rest[i]);
    continue;
  }
  const name = rest[i].slice(2);
  const gatewayTarget = command === "gateway" && /^(url|token)=(.*)$/s.exec(name);
  if (gatewayTarget) {
    flags[gatewayTarget[1]] = gatewayTarget[2];
    continue;
  }
  const next = rest[i + 1];
  let value;
  if (name === "wait" && next !== undefined && (WAIT_VALUE.test(next) || (textVerb() && /^\d+(\.\d+)?$/.test(next)))) value = rest[++i];
  else if ((BOOLEAN_FLAGS.has(name) && !(name === "organization" && command === "deploy")) || next === undefined || next === "--" || isFlag(next)) value = true;
  else value = rest[++i];
  if (REPEATABLE.has(name) && typeof value === "string") flags[name] = [...(Array.isArray(flags[name]) ? flags[name] : []), value];
  // Keep every occurrence of a flow slot, including a missing value, so
  // the pattern can reject it. Single-value patterns collapse the list below.
  else if (command === "flow" && FLOW_ADD_REPEATABLE.has(name) && flags[name] !== undefined) flags[name] = [...(Array.isArray(flags[name]) ? flags[name] : [flags[name]]), value];
  // `--file` stays one path for commands that read one.
  else if (LIST_WHEN_REPEATED.has(name) && typeof value === "string" && flags[name] !== undefined && flags[name] !== true) flags[name] = [...(Array.isArray(flags[name]) ? flags[name] : [flags[name]]), value];
  else flags[name] = value;
}
// Other flow commands and single-agent patterns keep the last repeated flag.
// Parallel joins check for inline instructions before choosing the last agent.
if (command === "flow") {
  for (const key of FLOW_ADD_REPEATABLE) {
    const repeatable = positional[0] === "add" && (key !== "agent" || positional[2] === "parallel");
    if (!repeatable && Array.isArray(flags[key])) flags[key] = flags[key].at(-1);
  }
}
// The same test as login's dispatch: a site named, a site login (above).
if (command === "login" && !askedHelp) await updateNow(positional.length > 0);

if (promptLater && flags.task === undefined && !(flags.help === true || rest.includes("-h"))) {
  const { promptFromWords } = await import("../src/code-args.mjs");
  const got = promptFromWords(positional, undefined, promptAt);
  if ("problem" in got) {
    process.stderr.write(`  ✗ ${got.problem}\n`);
    // Every exit waits for its words to leave (FOL-497).
    await exitDrained(2);
  } else {
    flags.task = got.task;
    positional.splice(0, positional.length, ...got.positional);
  }
}

// Help, before anything runs. `foldrun deploy --help` used to parse --help
// into a flag nothing read and then DEPLOY (2026-09-30, to the wrong account).
// --help or -h anywhere, or `foldrun help <command>`, prints that command's
// lines and exits 0 — no platform is contacted, no file is touched.
if (flags.help === true || rest.includes("-h") || command === "help") {
  const [parent, group, action] = (command === "help" ? positional : [command, ...positional]).filter((word) => word !== "-h");
  const which = parent === "gateway" && group === "batches"
    ? ["gateway batches", action && HELP.includes(`foldrun gateway batches ${action} `) ? action : ""].filter(Boolean).join(" ")
    : parent === "project" && group === "move" ? "project move" : parent;
  await printAndExit(helpText(helpFor(which), !which));
}

// A flag nothing reads stops here, before a file or the platform is touched (src/known-flags.mjs). It used to be
// ignored: `deploy desk --yes --dryrun` deployed for real.
{
  const wrong = flagProblem(command, positional, flags, bare, asKoder && WORDS.id !== "foldrun" ? CLOUDAGENT_COMMAND : "foldrun");
  if (wrong) {
    const said = "problem" in wrong ? `\n  ✗ ${wrong.problem}\n\n` : `  ${wrong.note}\n`;
    process.stderr.write(streamWords() ? said : brandWords(said, WORDS));
    if ("problem" in wrong) await exitDrained(1);
  }
}
if (command !== "code") watchFlags(flags);
// `--json` where only some verbs have it: text a verb prints without having read the flag goes to stderr, so a
// script never takes it for JSON; the end of the command says so.
let textForJson = false;
if (jsonUnread()) {
  const out = process.stdout.write;
  process.stdout.write = /** @type {any} */ (function (/** @type {any[]} */ ...a) {
    if (!jsonUnread()) return /** @type {any} */ (out).apply(process.stdout, a);
    textForJson = true;
    return /** @type {any} */ (process.stderr.write)(...a);
  });
}

/** The lines of HELP about one command: its `foldrun <command>` usage lines
 *  and the options whose description names it. The whole text when nothing
 *  matches or none was named. */
function helpFor(which) {
  if (!which) return HELP;
  const esc = which.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const usage = new RegExp(`^\\s*foldrun ${esc}(\\s|$)`);
  // An option's text is clauses split by ";", each "<commands>: what it
  // does there". Only the part before a clause's first colon names
  // commands, as a comma list — "approve, reject: …" names approve too.
  // Matching anywhere up to a colon let prose in the text name a command:
  // secrets' --kind reads "api (--base-url, --header "Name: value"…" and
  // showed under `api --help`.
  const item = new RegExp(`^${esc}(\\s|$)`);
  const names = (text) =>
    text.split(";").some((clause) => {
      const colon = clause.indexOf(":");
      return colon > 0 && clause.slice(0, colon).split(",").some((x) => item.test(x.trim()));
    });
  const lines = HELP.split("\n");
  const own = lines.filter((l) => usage.test(l));
  const opts = lines.filter((l) => /^\s*--/.test(l) && names(l.replace(/^\s*--\S+(\s+(\/\s+)?--\S+)*(\s"?<[^>]+>"?)?\s+/, "")));
  if (!own.length && !opts.length) return HELP;
  return ["", ...own, ...(opts.length ? ["", "Options:", ...opts] : []), "", "`foldrun --help` for everything."].join("\n");
}

// Commands that are about an ACCOUNT, not one folder: they read or write the
// account AGENTS.md, the shared library and several workspaces at once, so
// pinning FOLDRUN_WORKSPACE would collapse the layout to one of them.
// `deploy` has always been in this set — it writes into an installation,
// which has accounts and many workspaces.
const ACCOUNT_WIDE = new Set(["deploy", "pull", "status", "projects", "new"]);

async function localProjectContext() {
  // `init` and `check` take a directory; `run` and `eval` take the name of a
  // thing to run, so a directory there would be ambiguous — use --project.
  const takesDir = command === "init" || command === "check" || command === "extract";
  // For `init` the flag names the first WORKSPACE, not a directory — the
  // directory it makes is the account. A value that looks like a path is still
  // read as one, so `foldrun init --project ./desk` keeps working.
  const flagIsName = (
    command === "init" &&
    typeof flags.project === "string" &&
    !flags.project.includes(path.sep) &&
    !flags.project.includes("/") &&
    !fs.existsSync(flags.project));
  let here = path.resolve(
    (flagIsName ? undefined : flags.project) ?? (takesDir ? positional.shift() ?? "." : "."),
  );

  // Which shape is this? One helper in the core answers, so `check`, `deploy`,
  // `status` and the runtime's own account scope cannot drift apart.
  const { detectLayout, installationDataRoot } = await import("@foldrun/core/layout");
  let layout;
  // `check /no/such/folder` checked nothing and said "no problems". A word that is no folder may name a project here.
  if ((command === "check" || command === "extract") && !fs.existsSync(here)) {
    const said = String(rest[0] === undefined ? here : path.relative(process.cwd(), here) || here);
    const top = detectLayout(process.cwd());
    if (top.workspacesDir && top.workspaces.includes(said)) here = path.join(top.workspacesDir, said);
    else {
      console.error(`\n  no such folder or project: ${said.replace(/[\u0000-\u001f\u007f-\u009f]/g, "")}${top.workspaces?.length ? ` — this organization has ${top.workspaces.join(", ")}` : ""}\n`);
      await exitDrained(1);
    }
  }
  try {
    layout = detectLayout(here);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    await exitDrained(1);
    throw error;
  }
  const byName =
    typeof flags.project === "string" && layout.workspacesDir && layout.workspaces.includes(flags.project)
      ? path.join(layout.workspacesDir, flags.project)
      : null;

  /**
   * The workspace directory this command should act on.
   *
   * At an account root with exactly one workspace there is nothing to ask about
   * — that is the one. With several, a command that needs one says so itself,
   * by name, rather than picking.
   */
  function pinned() {
    // `--project blog-desk` inside an account names one of its workspaces, not
    // a directory relative to here. Only when it IS one of them, so a path that
    // happens to look like a name still resolves as a path.
    if (byName) return byName;
    if (layout.workspaceDir && layout.kind !== "empty") return layout.workspaceDir;
    if (layout.kind === "account" && layout.workspacesDir && layout.workspaces.length === 1) {
      return path.join(layout.workspacesDir, layout.workspaces[0]);
    }
    if (layout.kind === "empty") return here;
    return null;
  }

  // `init` makes a new account in the directory it is given. It never resolves
  // to a workspace above it: a home directory holding some unrelated `agents/`
  // (a git repo of that name) passes the workspace test, and `init` anywhere
  // under it used to scaffold into the home directory itself (2026-10-21).
  const workspace = (command === "init" ? null : pinned()) ?? here;
  if (!ACCOUNT_WIDE.has(command)) process.env.FOLDRUN_WORKSPACE = workspace;
  // The account scope, decided once here and honoured by the core's
  // singleAccountRoot — so `library/` beside `workspaces/` is what an agent's
  // skills: and tools: resolve against, exactly as it is on the
  // platform.
  process.env.FOLDRUN_ACCOUNT ??= layout.accountRoot;

  // Where the secrets, keys and run store live.
  //
  // An account on a laptop keeps them at its own root, in `.foldrun/`, so every
  // workspace under it shares one vault — the way workspaces in an account share
  // one vault on the platform. A flat workspace keeps them inside itself, which
  // is where they have always been.
  //
  // A workspace that belongs to an INSTALLATION is a third case: it sits at
  // `<data>/<tenant>/projects/<name>`, and its secrets belong to the tenant,
  // two levels up — so pointing --project at one and defaulting to `.foldrun/`
  // opened an empty store beside it. Every declared secret came back missing,
  // and the error told you to add secrets that were already there. The shape
  // alone cannot tell an installation from an account folder (they are the same
  // shape); the installation's key file at the data root can.
  const installationRoot = installationDataRoot(layout.accountRoot);

  if (command === "deploy") {
    // The destination is an installation, so --data names it outright. Without
    // one, dataRoot()'s own default applies: data/ at the project root.
    if (flags.data) process.env.FOLDRUN_DATA = path.resolve(flags.data);
  } else {
    process.env.FOLDRUN_DATA ??=
      installationRoot ??
      (layout.kind === "flat" || layout.kind === "empty"
        ? path.join(workspace, ".foldrun")
        : path.join(layout.accountRoot, ".foldrun"));
  }

  return { workspace, layout };
}

const { run, explain } = await import("../src/commands.mjs");

try {
  const remoteProjectMove = command === "project" && positional[0] === "move";
  const { workspace, layout } = remoteProjectMove ? {} : await localProjectContext();
  const code = await run(command, positional, flags, workspace, layout);
  if (textForJson && jsonUnread() && !code) {
    console.error(`  ✗ ${command}${positional[0] ? ` ${positional[0]}` : ""} has no --json: what it said above is text${wrote() ? ", and it was done" : ""}\n`);
    // Done is done: a script that retries on a failure must not do it twice.
    await exitDrained(wrote() ? 0 : 1);
  }
  // Only once what was printed has left: a JSON document past a pipe's 64 KiB was cut (FOL-497).
  await exitDrained(code ?? 0);
} catch (err) {
  // The whole chain, not the top: "fetch failed" is the top, and the
  // ECONNREFUSED underneath it is the part that says what to do.
  // One branding pass, so kept words stay kept: the stream's own when it is wrapped (Codex).
  // A pinned install the platform asked for (a version, not @latest) is kept as written: the brand's installer
  // would fetch the latest.
  // An error naming what a person chose (a profile called koder) carries it marked, to be printed as it is.
  const marked = /** @type {any} */ (err)?.marked;
  const said = explain(err).replace(String(/** @type {any} */ (err)?.message ?? ""), (m) => (typeof marked === "string" ? marked : m)).replace(/npm i -g foldrun@(?:<[^>]*>|\d[\w.+-]*)/g, (m) => keepData(m));
  console.error(`\n  ${streamWords() ? said : brandWords(said, WORDS)}\n`);
  await exitDrained(1);
}
} // else: no staged copy runs the command (the hand-over above)
} // else: no cloudagent package beside a koder of the foldrun one
