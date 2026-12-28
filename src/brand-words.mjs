// koder's own words in the person's brand (owner, 6 Dec 2026: "peole in dash, admin. doc. all shouldnt not
// see foldrun … its the same platfrom but cloudagent serves iranians"; foldrun-infra/docs/cloudagent-koder-plan.md
// §4, slice D).
//
// `koder` is CloudAgent's name of before 28 Dec 2026 (owner: "we can retire koder and use cloudagent"). It is still
// what the shared lines call the coding agent in the source, and nobody reads it: foldrun's people read
// `foldrun code` (foldrunWords), CloudAgent's `cloudagent`. The one exception is a CloudAgent computer whose
// foldrun package from before the split has not got the cloudagent package yet: `koder` is the only command there.
//
// For CloudAgent, koder's own text is put into CloudAgent's words on its way out: help, errors, the
// sign-in, doctor, update notices, the status line, and every platform verb's own lines. Never anything
// koder did not write: a model's reply, a tool's result, a file's or a run's contents, JSON for a script,
// the MCP and API protocols (bin/foldrun.mjs leaves those commands and `--json` out; the coding session
// passes only its own lines through here). The lesson that a render-time swap broke docs (lessons.md,
// 4 Dec 2026) was about prose with code in it; here the rules are exact and few, and what they must leave
// alone is named (KEEP below) and tested (tests/cli-brand-words.test.ts).
//
// What changes, in this order:
//   - the way to install it            npm i -g foldrun@…        → curl -fsSL https://cloudagent.ir/install.sh | sh
//   - support                          hello@foldrun.io          → https://cloudagent.ir/contact
//   - the docs and the site            docs.foldrun.io, foldrun.io → docs.cloudagent.ir, cloudagent.ir
//   - the variables a person types     FOLDRUN_TOKEN, FOLDRUN_URL … → CLOUDAGENT_TOKEN, CLOUDAGENT_URL … (SETTINGS, foldKoderEnv)
//   - commands                         `foldrun <verb>`, `foldrun code` → `cloudagent <verb>`, `cloudagent`
//   - MCP server names an app is given foldrun, foldrun-browser    → cloudagent, cloudagent-browser
//   - the name                         foldrun, foldrun's        → CloudAgent, CloudAgent's
// What stays (KEEP): a platform address (dash.foldrun.io, api.foldrun.io and the Iran front are where a
// CloudAgent computer really signs in until CloudAgent's own API is live, so a link there must work; the
// dashboard's name moves once it is, `live`), and
// names that are a path or an identifier, never prose: ~/.foldrun, @foldrun/core, foldrun-…, FOLDRUN_…
// other than the two above, the Foldrun-Version header.

import { PLATFORM_VERBS } from "./koder-args.mjs";
import { CLOUDAGENT_COMMAND, IS_CLOUDAGENT, agentName, typedAsKoder } from "./package.mjs";

/** @typedef {{ id: string, name: string, site: string, home: string, dashboard: string, docs: string, support: string, install: string, command?: string, live?: boolean, keepHosts?: boolean }} Brand */

/**
 * The settings a person gives as variables. CloudAgent's people know each as CLOUDAGENT_<name>, foldrun's by
 * `foldrun`; `read` is where this code reads it, and `old` what CloudAgent's was called until 28 Dec 2026, which
 * goes on working where the new one is not set (scripts and CI have it). Variables only scripts inside the platform
 * read keep their FOLDRUN_ name (tests/cli-brand-words.test.ts lists them).
 * @type {ReadonlyArray<Readonly<{ name: string, read: string, foldrun: string, old: string }>>}
 */
export const SETTINGS = Object.freeze([
  ...["TOKEN", "URL", "TIMEOUT", "NO_AUTO_UPDATE", "HOME", "A2A_KEY", "CODE_RESOURCES"].map((n) => ({ name: n, read: `FOLDRUN_${n}`, foldrun: `FOLDRUN_${n}`, old: `KODER_${n}` })),
  { name: "SITE", read: "KODER_SITE", foldrun: "FOLDRUN_SITE", old: "KODER_SITE" },
  ...["ACCENT", "CLOUD_AT_MEMORY", "EXIT_GRACE_MS"].map((n) => ({ name: n, read: `KODER_${n}`, foldrun: `FOLDRUN_CODE_${n}`, old: `KODER_${n}` })),
  ...["LOG", "BODY_IDLE_MS", "CHILD_MS", "CLOUD_QUIET_MS", "END_MS", "HEADERS_MS", "HEADLESS_ASK_MS", "MCP_LOCK_MS", "MCP_START_MS", "QUIET_MS", "STALL_MS", "STOP_GRACE_MS"]
    .map((n) => ({ name: n, read: `FOLDRUN_KODER_${n}`, foldrun: `FOLDRUN_CODE_${n}`, old: `FOLDRUN_KODER_${n}` })),
].map((s) => Object.freeze(s)));
/** Any name one of them has, longest first, and the setting it is. */
const SETTING_OF = new Map(SETTINGS.flatMap((s) => [s.read, s.foldrun, s.old].map((n) => /** @type {const} */ ([n, s]))));
const SETTING_NAMES = new RegExp(`(?<![A-Za-z0-9_])(?:${[...SETTING_OF.keys()].sort((a, b) => b.length - a.length).join("|")})(?![A-Z0-9_])`, "g");

/**
 * The names a person gave into the ones this code reads, in place; the others removed. CLOUDAGENT_X wins over the
 * KODER_X of before it, that one over FOLDRUN_X. In the foldrun package typed as `foldrun`, CLOUDAGENT_X is left
 * alone: a computer may have both programs, and CloudAgent's key is not foldrun's (`cloudagent` false).
 * Returns the names that were taken.
 * @param {NodeJS.ProcessEnv} env @param {boolean} [cloudagent]
 */
export function foldKoderEnv(env, cloudagent = IS_CLOUDAGENT || typedAsKoder()) {
  /** @type {string[]} */
  const given = [];
  // A staged copy (auto-update's hand-over) starts with the names already folded: they come in the
  // environment, FOLDRUN_KODER_GIVEN, which the scrubs keep out of agents' commands like every FOLDRUN_ (Codex).
  if (env === process.env) for (const n of String(env.FOLDRUN_KODER_GIVEN ?? "").split(",")) if (givenSetting(n)) GIVEN_KODER.add(n);
  for (const s of SETTINGS) {
    // The last one wins, so the oldest name first.
    for (const n of [s.old, s.foldrun, ...(cloudagent ? [`CLOUDAGENT_${s.name}`] : [])]) {
      if (n === s.read || !(n in env)) continue;
      const v = env[n];
      delete env[n];
      if (!v) continue;
      env[s.read] = v;
      given.push(n);
      if (env === process.env) {
        for (const g of [...GIVEN_KODER]) if (givenSetting(g) === s) GIVEN_KODER.delete(g);
        GIVEN_KODER.add(n);
      }
    }
  }
  if (env === process.env && GIVEN_KODER.size) env.FOLDRUN_KODER_GIVEN = [...GIVEN_KODER].join(",");
  return given;
}

/** A setting's name as this program's people know it, for a line that does not pass brandWords. */
export const shownSetting = (/** @type {string} */ read) => {
  const s = /** @type {any} */ (SETTING_OF.get(read));
  return agentName() === "foldrun code" ? s.foldrun : `CLOUDAGENT_${s.name}`;
};

/** The setting a name a person may give stands for. */
export const givenSetting = (/** @type {string} */ name) => SETTINGS.find((s) => name === `CLOUDAGENT_${s.name}` || name === s.old || name === s.foldrun);

const MARKED = /\u0001([^\u0002]*)\u0002/g;
/** koder as a word of prose or a command: not a path, a file, a variable, a hyphenated or underscored name. */
const KODER_WORD = /(?<![\w./\\@~-])koder(?![\w/\\-]|\.(?:mjs|log|json|cmd|ir|io)\b)/g;

/** The coding agent as foldrun's people know it: `koder <verb>` is `foldrun <verb>`, koder itself `foldrun code`. */
function foldrunWords(/** @type {string} */ text) {
  if (!/koder/i.test(text)) return text.replace(MARKED, "$1");
  /** @type {string[]} */
  const kept = [];
  return text
    .replace(MARKED, (_, k) => `\u0001${kept.push(k) - 1}\u0002`)
    .replace(/(?<![\w./\\@~-])koder ([a-z][a-z0-9-]*)/g, (m, word) => (PLATFORM_VERBS.has(word) ? `foldrun ${word}` : m))
    .replace(/(?<![\w./\\@~-])koder(?= --version\b| <[a-z]| \d+\.\d+\.\d+)/g, "foldrun")
    .replace(/(?<![\w./\\@~-])koder-browser\b/g, "foldrun-browser")
    .replace(KODER_WORD, "foldrun code")
    .replace(SETTING_NAMES, (n) => /** @type {any} */ (SETTING_OF.get(n)).foldrun)
    .replace(/\u0001(\d+)\u0002/g, (_, i) => kept[Number(i)]);
}

/**
 * `text` as `brand` says it: foldrun's words, or CloudAgent's with the command its package installs
 * (`brand.command`: cloudagent, or koder from a foldrun package of before the split).
 * @param {string} text @param {Brand} brand
 */
export function brandWords(text, brand) {
  if (typeof text !== "string") return text;
  if (!brand) return text.replace(MARKED, "$1");
  if (brand.id === "foldrun") return foldrunWords(text);
  const cmd = brand.command ?? CLOUDAGENT_COMMAND;
  // Marks (keepLiteral) come off even where nothing else changes (Codex).
  if (!/foldrun|koder_/i.test(text) && (cmd === "koder" || !text.includes("koder"))) return text.replace(MARKED, "$1");
  const docsHost = new URL(brand.docs).host;
  // Spans marked with keepLiteral (a command written on purpose, e.g. the status line's foldrun command when
  // another koder comes first on PATH, Codex): set aside and put back as written, without the marks.
  /** @type {string[]} */
  const kept = [];
  let t = text.replace(/\u0001([^\u0002]*)\u0002/g, (_, k) => `\u0001${kept.push(k) - 1}\u0002`);
  // `account model use foldrun --provider <p>` takes the brand's id as the same value (commands.mjs).
  t = t.replace(/\buse foldrun(?= --provider)/g, `use ${brand.id}`);
  // A name a flag or verb takes (a project, a profile, an agent) is an identifier: kept as written (Codex).
  t = t.replace(/((?:--to|--project|--profile|--agent)[ =]|\b(?:pull|use) )([^\s`'",;)]+)/g, (m, lead, id) => (/foldrun/i.test(id) ? `${lead}\u0001${kept.push(id) - 1}\u0002` : m));
  // koder's own help head names both brands; a CloudAgent person reads only theirs.
  t = t.replaceAll("(foldrun, CloudAgent)", `(${brand.name})`);
  t = t.replace(/\bnpm (?:i|install) -g foldrun(?:@[\w.-]+)?/g, brand.install);
  t = t.replace(/\bhello@foldrun\.io\b/g, brand.support);
  // koder's own address in a commit trailer (Co-Authored-By: koder <noreply@…>).
  t = t.replace(/\bnoreply@foldrun\.io\b/g, `noreply@${brand.site}`);
  // The dashboard, only once the brand's own is live (`live`: its API was seen answering as itself);
  // before that, foldrun's dashboard is where a CloudAgent team really is.
  if (brand.live) t = t.replace(/https:\/\/dash\.foldrun\.io/g, brand.dashboard).replace(/(?<![\w.-])dash\.foldrun\.io/g, new URL(brand.dashboard).host);
  t = t.replace(/https:\/\/docs\.foldrun\.io/g, brand.docs).replace(/(?<![\w.-])docs\.foldrun\.io/g, docsHost);
  // `keepHosts`: a coding session's messages name hosts a person allowed (`/permissions sandbox allow
  // foldrun.io`): those are data (Codex).
  if (!brand.keepHosts) t = t.replace(/https:\/\/foldrun\.io(?![\w.-])/g, brand.home).replace(/(?<![\w.@/-])foldrun\.io(?![\w-])/g, brand.site);
  t = t.replace(SETTING_NAMES, (n) => `CLOUDAGENT_${/** @type {any} */ (SETTING_OF.get(n)).name}`);
  // Commands: `foldrun code` is koder alone; every platform verb is koder's; `foldrun` alone is koder.
  t = t.replace(/(?<![\w./@-])foldrun (code\b ?|[a-z][a-z0-9-]*)/g, (m, word) => {
    if (word.startsWith("code")) return word === "code" ? cmd : `${cmd} `;
    return PLATFORM_VERBS.has(word) ? `${cmd} ${word}` : m;
  });
  t = t.replace(/`foldrun`/g, `\`${cmd}\``);
  // The program before a flag or a placeholder (`foldrun --version`, `foldrun <command> --help`): koder.
  t = t.replace(/(?<![\w./@-])foldrun(?= --?[a-z]| <[a-z])/g, cmd);
  // The program by its number or its updates: koder's.
  t = t.replace(/(?<![\w./@-])foldrun(?= \d+\.\d+\.\d+| updated\b)/g, cmd).replace(/\b(latest|this|the installed|installed) foldrun\b(?![\w./-])/g, `$1 ${cmd}`);
  // The MCP servers an app is told to add: the names cloudagent.ir's setup gives them (a second name would add the same server twice).
  t = t.replace(/(mcp add (?:--scope \S+ )?)foldrun(?= --)/g, `$1${brand.id}`).replace(/(?<![\w./@-])foldrun-browser\b/g, `${cmd}-browser`);
  if (cmd !== "koder") t = t.replace(/(?<![\w./\\@~-])koder-browser\b/g, `${cmd}-browser`).replace(KODER_WORD, cmd);
  // The name, where it is a word of prose (not a path, a package, a hyphenated or underscored name).
  // A value in double quotes ("foldrun": the docs_read tool's library, a name in JSON) is a value, kept.
  const word = (/** @type {string} */ m, /** @type {number} */ at, /** @type {string} */ all) => (all[at - 1] === '"' && all[at + m.length] === '"' ? m : brand.name);
  t = t.replace(/(?<![\w./@\\-])foldrun(?=['’]s\b)/gi, word);
  t = t.replace(/(?<![\w./@\\-])foldrun(?![\w/\\-]|\.(?:io|dev|ir|json|mjs|ts)\b)/gi, word);
  return t.replace(/\u0001(\d+)\u0002/g, (_, i) => kept[Number(i)]);
}

/** `text` marked to pass brandWords as written: only where the brand is not foldrun and the streams take the
 *  marks off again (else a mark would show). @param {string} text @param {{ id: string } | null | undefined} brand */
export const keepLiteral = (text, brand) => (!brand || !branded ? text : `\u0001${text}\u0002`);

/** Data marked to pass brandWords as written, for text that always goes through brandWords (the coding
 *  session's `say`), whatever the brand: brandWords takes the marks off for foldrun too. @param {unknown} text */
export const keepData = (text) => `\u0001${String(text)}\u0002`;

/** Whether brandStreams put this process's output through brandWords: marks are only made then (Codex). */
let branded = false;

/** The names this process was given (foldKoderEnv), so `--key-env CLOUDAGENT_X` reads only one that was set. */
export const GIVEN_KODER = new Set();

/** Commands whose whole output is koder's own words: sign-in, accounts, doctor, update, keys and the gateway
 *  setup, a team's and a plan's settings. Every other command prints data as well (a run's or a tool's answer,
 *  a file, a diff, the docs, a flow's markdown), so only its help and its error line are rewritten (Codex,
 *  five rounds: an exclusion list kept missing one). */
export const OWN_WORDS = Object.freeze(
  new Set(["login", "logout", "profiles", "doctor", "update", "gateway", "billing", "usage", "version", "browser"]),
);

/**
 * Whether a command's whole output is koder's own words (OWN_WORDS), or it was asked for help; never
 * JSON, SARIF or another machine format, nor `--version` (the update's own check wants "foldrun <v>").
 * @param {string | undefined} command @param {string[]} args
 */
export function ownWordsCommand(command, args) {
  if (command === "--version" || command === "-v") return false;
  if (args.some((a) => a === "--json" || a === "--format" || a.startsWith("--format=") || a === "--output-format" || a.startsWith("--output-format="))) return false;
  if (command === undefined || command === "help" || command === "--help" || command === "-h" || args.includes("--help") || args.includes("-h")) return true;
  // `browser mcp` answers an AI app, not a person.
  return OWN_WORDS.has(command) && !(command === "browser" && args.includes("mcp"));
}

/**
 * Put every string written to stdout and stderr into `brand`'s words from now on (the streams' current
 * write, guarded or not, still does the writing). Buffers pass as they are:
 * koder's own words are strings.
 * @param {Brand} brand @param {NodeJS.WriteStream[]} [streams]
 */
export function brandStreams(brand, streams = [process.stdout, process.stderr]) {
  streamsAsked = true;
  streamBrand = brand;
  if (!brand) return;
  streamsWrapped = true;
  branded = true;
  for (const stream of streams) {
    // Each stream wrapped once, whichever call names it (Codex).
    if (wrappedStreams.has(stream)) continue;
    wrappedStreams.add(stream);
    const write = stream.write.bind(stream);
    /** @type {any} */
    const branded = (/** @type {any} */ chunk, /** @type {any} */ encoding, /** @type {any} */ cb) => write(typeof chunk === "string" && streamBrand ? brandWords(chunk, streamBrand) : chunk, encoding, cb);
    stream.write = /** @type {typeof stream.write} */ (branded);
  }
}

/** `text` marked to pass the streams' brand as written, whichever brand they are in now (a sign-in may have
 *  changed it, rebrandStreams): an address the browser is also sent to must read the same (Codex). */
/** The brand the streams print in now, once a command's words were wrapped (a sign-in may have changed it); else null. */
export const streamWords = () => (streamsWrapped ? streamBrand : null);

export const keepStreamLiteral = (/** @type {string} */ text) => keepLiteral(text, streamBrand);

/** Whether this command asked for its words in a brand (brandStreams), the brand now, and whether the
 *  streams are wrapped yet. */
let streamsAsked = false;
let streamsWrapped = false; const wrappedStreams = new WeakSet();
/** @type {Brand | null} */
let streamBrand = null;

/**
 * The brand a command's own words are in, changed mid-command: a sign-in learns the brand only from the
 * address it signs in at (`koder login --url https://dash.cloudagent.ir` on a computer with no saved
 * site printed foldrun's words, FOL-777). Only for a command that asked for its words in a brand
 * (brandStreams); for any other it does nothing.
 * @param {Brand} brand
 */
export function rebrandStreams(brand) {
  // foldrun's words again: only for streams already wrapped (a server's answer naming foldrun, Codex).
  if (brand?.id === "foldrun" && !streamsWrapped) return;
  if (!streamsAsked || !brand) return;
  brandStreams(brand);
}

