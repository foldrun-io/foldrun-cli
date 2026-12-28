// The sandbox for `foldrun code` on this computer (FOL-214, part 2).
//
// The walls themselves are core's (`@foldrun/core/local-sandbox`, on
// Anthropic's sandbox-runtime — what Claude Code uses): Seatbelt on macOS,
// bubblewrap + seccomp on Linux, fail closed. This file is how a session
// holds them: opened once, kept for the session, closed when it ends; the
// sites a command may reach; and the one way out — a command run outside,
// which is always asked.
//
// While the walls are up core narrows this process's own PATH to a folder
// of its helpers, so nothing the project could change is started by name.
// What the PERSON runs (`!cmd`, a goal's check, their clipboard) still needs
// their own environment: hostEnv() is that, as it was before the walls.

import { agentName, IS_CLOUDAGENT } from "./package.mjs";
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Where package managers keep a project's downloads inside the walls (FOL-272):
 * one folder per project, outside ~/.foldrun and the XDG foldrun folders
 * (which the walls keep unread, as they hold credentials — a cache under
 * them was refused as an overlap, Codex) — $XDG_CACHE_HOME/foldrun-packages/<project>.
 * @param {string} dir the project folder
 */
export function packageCacheFor(dir, env = process.env, home = os.homedir()) {
  let real = path.resolve(dir);
  try {
    real = fs.realpathSync(real);
  } catch {
    /* as given */
  }
  const base = typeof env.XDG_CACHE_HOME === "string" && path.isAbsolute(env.XDG_CACHE_HOME) ? env.XDG_CACHE_HOME : path.join(home, ".cache");
  const id = crypto.createHash("sha256").update(real).digest("hex").slice(0, 16);
  return path.join(base, "foldrun-packages", `${path.basename(real).replace(/[^\w.-]/g, "_").slice(0, 40)}-${id}`);
}

/** The tool that runs one command outside the walls. */
export const OUTSIDE_TOOL = "bash_outside";
export const OUTSIDE_DESCRIPTION =
  "A command in the foreground pauses the jobs this turn left running inside the sandbox while it runs and resumes them after, so one that needs such a job (a server, a lock it holds) waits until its timeout; one started with run_in_background ends those jobs instead. Run such a job outside the sandbox too, or stop it first. Run one shell command OUTSIDE the sandbox, as the person, with their full access. Only for a command that was refused inside it for a reason the task really needs — a write outside this folder, a program that needs the person's own keys (git push, a deploy, docker). The person is shown the command and asked every time; say in `reason` why it cannot run inside. A dev server goes here too, with run_in_background (the sandbox cannot listen on a port): it answers with a job id (o1), the browser then opens http://127.0.0.1:<port>, and bash_outside {job, action: 'stop'} ends it. A job ends with the turn that started it: use it within that turn, and start it again in a later one. Never use it for a command that works in Bash. Inside the sandbox, files that hold keys (~/.npmrc, ~/.ssh, ~/.aws, …) cannot be read — npm may print an EPERM about ~/.npmrc, which is not a failure when the command's own result is fine — and package managers keep downloads in a cache the sandbox provides, so npm install, npx and pip install work inside.";
export const OUTSIDE_SCHEMA = {
  type: "object",
  properties: {
    command: { type: "string", description: "The command, exactly as it should run." },
    reason: { type: "string", description: "Why it cannot run inside the sandbox, in a few words." },
    timeout: { type: "number", description: "With job, milliseconds to wait for exit. With command, milliseconds before it is stopped (default 120000, at most 600000 unless the person allows longer)." },
    run_in_background: { type: "boolean", description: "Leave it running for the rest of this turn (a dev server to open in the browser): answers at once with a job id like o1; it ends when the turn does" },
    job: { type: "string", description: "A job started here, instead of command. Supply action with job." },
    action: { type: "string", enum: ["wait", "input", "stop"], description: "Read new output (wait with timeout 0), wait for exit, send input or stop the job." },
    stdin: { type: "string", description: "Text for action input, including any trailing newline" },
  },
};

/** Every process now: pid, parent, group and state (`T` = stopped), from ps. Null when ps cannot be read. */
export function processTable() {
  // A whole path, never PATH: a turn's PATH can lead to a program in the folder, which this would run as the
  // person (Codex); the watchdog reads ps the same way. A deadline, so the hold cannot hang here.
  const r = spawnSync("/bin/ps", ["-A", "-o", "pid=,ppid=,pgid=,stat="], { encoding: "utf8", timeout: 5000 });
  if (r.status !== 0 || typeof r.stdout !== "string") return null;
  return parsePs(r.stdout, process.pid);
}

/** ps's rows, or null when this process (`self`) is not among them: then it is not a reading of this machine (Codex). */
export function parsePs(/** @type {string} */ out, /** @type {number} */ self) {
  /** @type {{ pid: number, ppid: number, pgid: number, stat: string }[]} */
  const rows = [];
  for (const line of out.split("\n")) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)/.exec(line);
    if (m) rows.push({ pid: Number(m[1]), ppid: Number(m[2]), pgid: Number(m[3]), stat: m[4] });
  }
  // A table without this process in it is not a reading of this machine (Codex).
  return rows.some((x) => x.pid === self) ? rows : null;
}

/**
 * Hold what runs inside the sandbox still while a command the person let out runs (Codex, 5 Dec 2026): a job
 * inside could otherwise rewrite the script, or a file it reads, under a command that runs with the person's
 * own rights. Each process group the turn started inside (not one of the outside jobs in `keep`) is stopped,
 * never ended — a dev server or watcher goes on as it was once `resume()` runs, which the caller does in a
 * `finally`. A child that moved to a group of its own is found by its parents and held too, and every held
 * process is checked to be stopped before the command may start. When that cannot be made sure (a stop
 * refused, ps unreadable, a process still running), all of it is resumed and `ok` is false: the caller does
 * not run the command (Codex).
 * @param {Iterable<number> | undefined} groups
 * @param {Set<number>} keep
 * @param {{ signal?: (pid: number, signal: NodeJS.Signals) => void, table?: () => ({ pid: number, ppid: number, pgid: number, stat: string }[] | null), wait?: (ms: number) => void, tries?: number }} [io]
 */
export function holdGroups(groups, keep, io = {}) {
  const signal = io.signal ?? ((pid, sig) => process.kill(pid, sig));
  const table = io.table ?? processTable;
  const wait = io.wait ?? ((ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms));
  const tries = io.tries ?? 20;
  /** @type {Set<number>} */
  const held = new Set();
  let done = false;
  const resume = () => {
    if (done) return;
    done = true;
    for (const g of held) {
      try {
        signal(-g, "SIGCONT");
      } catch {
        /* gone while held */
      }
    }
  };
  /** @param {string} why */
  const refuse = (why) => {
    resume();
    return { ok: false, count: 0, why, resume };
  };
  /** @param {number} g */
  const stop = (g) => {
    if (held.has(g) || keep.has(g) || !Number.isInteger(g) || g <= 1 || g === process.pid) return null;
    try {
      signal(-g, "SIGSTOP");
      held.add(g);
      return null;
    } catch (e) {
      return /** @type {any} */ (e)?.code === "ESRCH" ? null : `could not stop process group ${g}: ${/** @type {any} */ (e)?.code ?? e}`;
    }
  };
  const wanted = [...(groups ?? [])];
  if (!wanted.some((g) => Number.isInteger(g) && g > 1 && !keep.has(g))) return { ok: true, count: 0, why: "", resume };
  for (const g of wanted) {
    const no = stop(g);
    if (no) return refuse(no);
  }
  const ownGroup = (() => {
    const rows = table();
    return rows?.find((x) => x.pid === process.pid)?.pgid ?? process.pid;
  })();
  for (let i = 0; i < tries; i++) {
    const rows = table();
    if (!rows) return refuse("ps could not be read to make sure the jobs inside the sandbox are stopped");
    // Everything below a held group, whatever group it moved to (setsid), is held too.
    const below = new Set(rows.filter((x) => held.has(x.pgid)).map((x) => x.pid));
    for (let grew = true; grew; ) {
      grew = false;
      for (const x of rows) if (!below.has(x.pid) && below.has(x.ppid)) (below.add(x.pid), (grew = true));
    }
    for (const x of rows) {
      if (!below.has(x.pid) || held.has(x.pgid) || x.pgid === ownGroup) continue;
      const no = stop(x.pgid);
      if (no) return refuse(no);
    }
    const running = rows.filter((x) => below.has(x.pid) && !x.stat.startsWith("T") && !x.stat.startsWith("Z"));
    if (!running.length && rows.every((x) => !below.has(x.pid) || held.has(x.pgid) || x.pgid === ownGroup)) return { ok: true, count: held.size, why: "", resume };
    wait(25);
  }
  return refuse("the jobs inside the sandbox did not stop in time");
}

/** The variable that names the sandbox's $TMPDIR to a command run outside it. */
export const SANDBOX_TMP = `${IS_CLOUDAGENT ? "CLOUDAGENT" : "FOLDRUN"}_SANDBOX_TMP`;

/** What the agent is told when the walls are up. */
export const SANDBOX_NOTE =
  `Your Bash commands run inside a sandbox on this computer: they can write only inside this folder and $TMPDIR (never git's hooks or config; not /tmp or anywhere else — put scratch files in $TMPDIR; bash_outside keeps the person's own $TMPDIR and finds that folder as $${SANDBOX_TMP}, so a script you wrote to $TMPDIR/x is run outside as $${SANDBOX_TMP}/x), can read everything except the person's keys and credentials (the variables of their shell that hold keys are not set either), and reach the network at common package and code sites; any other site is asked of the person while the command runs (on a yes it goes through, inside the sandbox, and stays allowed this session — so just run the command; never send it outside the sandbox only to reach a site). A command inside it runs without the person being asked, so prefer it. When a command is refused for one of the other reasons and the task really needs it, use bash_outside, which asks the person first — do not try to get around the sandbox any other way. To test the app you are building in a browser: a command inside the sandbox cannot listen on a port, so start the dev server with bash_outside and run_in_background (asked), open http://127.0.0.1:<port> with the web tool's browse, and stop the job when done.`;

/** What the agent is told when the walls could not be put up (FOL-616): the turn goes on, without programs or changes. */
export function wallsDownNote(/** @type {{ refused: string, readsHeld?: string | null }} */ no) {
  return `The sandbox on this computer did not start this turn (${String(no.refused).replace(/[\r\n]+/g, " ").slice(0, 300)}), so no program runs and no file is changed: Bash, Edit, MultiEdit and Write are refused, each with this reason. ${no.readsHeld ? "This folder overlaps a place credentials live, so its files are not read either; your other tools work." : "Reading files in this folder, searching them and your other tools work."} Answer from what you can read; when the task needs a command or a change, say so and that the person can run /permissions sandbox off (every command is then asked) or /where cloud. Do not retry a refused command another way.`;
}

/**
 * The places credentials live, as real paths (FOL-616): core's DENY_READ and the session's own list, `~/` meaning the
 * home folder. Null when core's list cannot be loaded — then nothing is read without the walls (Codex: a partial list
 * kept here would let through what it leaves out).
 * @param {readonly string[]} [extra] @returns {Promise<string[] | null>}
 */
export async function credentialPlaces(extra = []) {
  /** @type {readonly string[]} */
  let deny = [];
  try {
    deny = (await import("@foldrun/core/local-sandbox")).DENY_READ ?? [];
  } catch {
    deny = [];
  }
  if (!Array.isArray(deny) || !deny.length) return null;
  const home = os.homedir();
  return [...deny, ...extra].map((d) => realPath(d.startsWith("~/") ? path.join(home, d.slice(2)) : d === "~" ? home : d));
}

/** A path as it really is (links followed); as written when it is not there. */
function realPath(/** @type {string} */ p) {
  try {
    return fs.realpathSync.native(p);
  } catch {
    return path.resolve(p);
  }
}

/**
 * The credential place a path holds or sits in, or null (FOL-616). Both ways: a search from the home folder would walk
 * into ~/.ssh, and a read of ~/.ssh/id_rsa is inside it. The path's own links are followed, and so are its parents'.
 * @param {string} p @param {readonly string[]} places
 */
export function overlapOf(p, places) {
  let at = path.resolve(p);
  // A path that is not there yet: its nearest parent that is, then the rest as written.
  let rest = "";
  while (!fs.existsSync(at) && path.dirname(at) !== at) {
    rest = rest ? path.join(path.basename(at), rest) : path.basename(at);
    at = path.dirname(at);
  }
  const root = rest ? path.join(realPath(at), rest) : realPath(at);
  const under = (/** @type {string} */ f, /** @type {string} */ top) => f === top || f.startsWith(top.endsWith(path.sep) ? top : `${top}${path.sep}`);
  for (const abs of places) if (under(abs, root) || under(root, abs)) return abs;
  return null;
}

/**
 * When the walls could not be put up (FOL-616), whether this folder may still be read without them: not when it holds,
 * or sits inside, a place credentials live — the very thing the walls would have kept out. The path that overlaps, or null.
 * @param {string} dir @param {readonly string[]} [extra]
 */
export async function credentialOverlap(dir, extra = []) {
  const places = await credentialPlaces(extra);
  if (!places) return "the list of credential places (it could not be loaded)";
  return overlapOf(dir, places);
}

/** A site as the sandbox takes it: `api.example.com` or `*.example.com`; else null. */
export function siteOf(/** @type {string} */ typed) {
  const t = String(typed ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/:].*$/, "");
  if (!/^(\*\.)?([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(t)) return null;
  // A wildcard over a whole public ending (`*.com`) is everything: refused.
  if (t.startsWith("*.") && t.slice(2).split(".").length < 2) return null;
  return t;
}

/** A variable's name that says it holds a key, and a value that is one whatever it is called. */
const SECRET_NAME = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|PASSPHRASE|CREDENTIAL|AUTH|COOKIE|SESSION|PRIVATE|SIGNATURE|DSN|_PAT$|^PAT$)/i;
const SECRET_VALUE = /(:\/\/[^/\s:@]+:[^/\s@]+@)|^(gh[pousr]_|github_pat_|sk-|sk_live_|rk_live_|xox[abprs]-|AKIA|ASIA|AIza|glpat-|npm_|eyJ[A-Za-z0-9_-]{10,}\.)/;
/** Names that only look like one: plain settings a shell needs. */
const NOT_SECRET = new Set(["SSH_AUTH_SOCK_DISABLED", "KEYBOARD", "GPG_TTY", "XAUTHORITY_DISABLED"]);

/**
 * The environment a command inside the sandbox starts with: the person's,
 * less every variable that holds a key. Such a command is not asked, and
 * the walls hide key FILES, not what was exported in the shell (GH_TOKEN,
 * AWS_SECRET_ACCESS_KEY, a DATABASE_URL with its password, the ssh agent's
 * socket) — so those stay outside (Codex). A command that needs one goes
 * through bash_outside, which is asked.
 * @param {Record<string, string | undefined>} env
 * @returns {{ env: Record<string, string | undefined>, kept: string[] }} `kept`: the names left out
 */
export function sandboxEnv(env) {
  /** @type {Record<string, string | undefined>} */
  const out = {};
  const kept = [];
  for (const [k, v] of Object.entries(env)) {
    if (typeof v !== "string") continue;
    if (!NOT_SECRET.has(k) && (SECRET_NAME.test(k) || SECRET_VALUE.test(v))) kept.push(k);
    else out[k] = v;
  }
  // A foldrun command run in here says the sandbox hid the sign-in, not "foldrun login" (FOL-550 follow-up).
  out.FOLDRUN_IN_SANDBOX = "1";
  return { env: out, kept: kept.sort() };
}

/** @type {NodeJS.ProcessEnv | null} */
let before = null;
/** The person's environment: as it was before the walls narrowed this process's. */
export const hostEnv = () => before ?? process.env;

/**
 * The session's walls: opened at the first turn on this computer, the same
 * handle from then on.
 * @param {{ dir: string, sites: () => string[], denyRead?: () => string[], askSite?: (host: string, port: number) => Promise<boolean | { allow: false, reason: string }>, gitCacheFile?: string }} o
 * `gitCacheFile`: where core keeps git's per-repository answers between sessions (FOL-619); core uses it only in a
 * folder every sandbox denies (~/.foldrun), else keeps them in memory as before.
 */
/** The refusals that come from the folder's size (core's nested-repository search), kept rather than walked again. */
const TOO_BIG = /more than \d+ folders to search|folders go deeper than \d+ levels/;
/** How long that answer is kept: a folder does not shrink by 100,000 folders between two messages. */
export const TOO_BIG_KEEP_MS = 10 * 60_000;

/** The most folders core's nested-repository search reads (local-sandbox.ts GIT_SEARCH_DIRS). */
export const SEARCH_DIRS_MAX = 100_000;

/**
 * Whether a folder has more than `max` folders below it, counted without stopping the process: core's search is
 * synchronous, and in a folder of 100,000+ folders it froze the keyboard for ~10 s right after the prompt (owner's
 * screenshot, 4 Dec 2026: "when i enter koder it hangs"). Links are not followed; a folder that cannot be read is
 * left to core to judge. Several reads at a time, so it is quick too.
 * @param {string} dir @param {number} [max] @param {number} [width] @returns {Promise<boolean>}
 */
export async function foldersOver(dir, max = SEARCH_DIRS_MAX, width = 32) {
  const fsp = (await import("node:fs/promises")).default;
  const path = (await import("node:path")).default;
  /** @type {string[]} */
  const todo = [dir];
  // Counted as found, so one folder of a million sub-folders stops at the limit too (Codex).
  let seen = 1;
  let over = false;
  let busy = 0;
  /** Readers with nothing to do, woken when there is more or all is done (no busy waiting: Codex). @type {Array<() => void>} */
  let idle = [];
  const wake = () => {
    const w = idle;
    idle = [];
    for (const f of w) f();
  };
  const reader = async () => {
    for (;;) {
      if (over) return;
      const d = todo.pop();
      if (d === undefined) {
        if (busy === 0) return wake();
        await new Promise((r) => idle.push(() => r(undefined)));
        continue;
      }
      busy++;
      try {
        let entries;
        try {
          // Read as it goes (opendir): never a whole huge listing at once.
          entries = await fsp.opendir(d);
        } catch {
          continue;
        }
        try {
          for await (const e of entries) {
            if (over) break;
            // A repository's own .git is not searched by core (Codex: counting it could refuse a sandbox core opens).
            if (!e.isDirectory() || e.name === ".git") continue;
            if (++seen > max) {
              over = true;
              break;
            }
            todo.push(path.join(d, e.name));
            wake();
          }
        } catch {
          // A folder that stopped reading part way (a mount gone): core judges it, as any it cannot read.
        }
      } finally {
        busy--;
        if (over || (busy === 0 && !todo.length)) wake();
      }
    }
  };
  await Promise.all(Array.from({ length: width }, reader));
  return over;
}

export function sandboxFor(o) {
  /** @type {any} */
  let walls = null;
  /** The last "too big to search" refusal and when (above). @type {{ at: number, refusal: any } | null} */
  let tooBig = null;
  /** @type {{ refused: string, hint?: string } | null} */
  let refusal = null;
  /** @type {string[]} */
  let openedWith = [];
  const same = (/** @type {string[]} */ a, /** @type {string[]} */ b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const close = async () => {
    const w = walls;
    walls = null;
    if (w) {
      try {
        await w.close();
      } catch {
        /* coming down anyway */
      }
    }
    // Only when no walls are left is the saved environment the live one again.
    before = null;
  };
  /** @type {Promise<any> | null} */
  let opening = null;
  const api = {
    /** The walls, or null with `refusal()` saying why. Reopened when the sites changed. One at a time: an open
     *  started early (when the session opens, so the first message does not wait on it) is waited for, then asked
     *  again, which answers at once from what it found. */
    async open() {
      while (opening) await opening.catch(() => undefined);
      const p = api.openNow();
      opening = p;
      try {
        return await p;
      } finally {
        if (opening === p) opening = null;
      }
    },
    async openNow() {
      const sites = [...new Set(o.sites())].sort();
      if (walls && same(sites, openedWith)) return walls;
      // A folder too big to search for nested repositories was walked again on every message, for the same refusal:
      // 8–40 s before each reply in a folder of repositories (measured 4 Dec 2026, /Users/mine/foldrun, 100,000+
      // folders). That answer is kept for a while; the sandbox stays off just the same (nothing is opened on it).
      if (!walls && tooBig && Date.now() - tooBig.at < TOO_BIG_KEEP_MS) {
        refusal = tooBig.refusal;
        return null;
      }
      // Too big to search, found without freezing: the same refusal core gives, never its blocking walk.
      if (!walls && (await foldersOver(o.dir))) {
        refusal = {
          refused: `the sandbox did not start: the project has more than ${SEARCH_DIRS_MAX} folders to search for nested git repositories`,
          hint: `This folder is too big to search on each message: start ${agentName()} inside one repository in it (cd into it first), or /where cloud. Asked again in ${Math.round(TOO_BIG_KEEP_MS / 60_000)} minutes.`,
        };
        tooBig = { at: Date.now(), refusal };
        return null;
      }
      if (walls) await close();
      /** @type {any} */
      let core;
      /** @type {readonly string[]} */
      let trusted = [];
      try {
        core = await import("@foldrun/core/local-sandbox");
        trusted = (await import("@foldrun/core/network")).TRUSTED_SITES ?? [];
      } catch {
        refusal = { refused: "this foldrun's engine has no local sandbox.", hint: "Update foldrun (`foldrun update`)." };
        return null;
      }
      const saved = { ...process.env };
      let got;
      try {
        got = await core.openLocalSandbox({ cwd: o.dir, sites: [...new Set([...trusted, ...sites])], denyRead: o.denyRead?.() ?? [], cache: packageCacheFor(o.dir, hostEnv()), ...(o.gitCacheFile ? { gitCacheFile: o.gitCacheFile } : {}) }, {}, o.askSite);
      } catch (err) {
        got = { refused: `the sandbox did not start: ${err instanceof Error ? err.message : String(err)}` };
      }
      if (core.isRefusal(got)) {
        refusal = got;
        if (TOO_BIG.test(String(got.refused ?? ""))) {
          refusal = { ...got, hint: `${got.hint ? `${got.hint} ` : ""}This folder is too big to search on each message: start ${agentName()} inside one repository in it (cd into it first), or /where cloud. Asked again in ${Math.round(TOO_BIG_KEEP_MS / 60_000)} minutes.` };
          tooBig = { at: Date.now(), refusal };
        }
        return null;
      }
      tooBig = null;
      before = saved;
      refusal = null;
      walls = got;
      openedWith = sites;
      return walls;
    },
    current: () => walls,
    refusal: () => refusal,
    trustedCount: async () => {
      try {
        return ((await import("@foldrun/core/network")).TRUSTED_SITES ?? []).length;
      } catch {
        return 0;
      }
    },
    // An open still running (one started early, before the first message) is waited for first, so what it puts up
    // is taken down too, never left behind by a session that ended meanwhile (Codex).
    close: async () => {
      while (opening) await opening.catch(() => undefined);
      await close();
    },
  };
  return api;
}

/**
 * One command outside the walls, as the person: their environment less the
 * session's keys, in the folder. What it printed (the end of it), and how
 * it ended.
 * @param {string} command
 * `max` is the longest it may run (/permissions commands time); 10 minutes when not given.
 * @param {{ dir: string, env: Record<string, string | undefined>, signal: AbortSignal, timeout?: number, max?: number }} o
 * @returns {Promise<{ text: string, isError: boolean }>}
 */
export function runOutside(command, o) {
  const max = Number.isInteger(o.max) && /** @type {number} */ (o.max) >= 1000 ? Math.min(2_147_483_647, /** @type {number} */ (o.max)) : 600_000;
  const ms = Math.min(max, Math.max(1000, Number.isFinite(o.timeout) ? Number(o.timeout) : Math.min(120_000, max)));
  return new Promise((resolve) => {
    let out = "";
    let cut = false;
    const keep = (/** @type {Buffer} */ b) => {
      out += b.toString("utf8");
      if (out.length > 30_000) {
        out = out.slice(-30_000);
        cut = true;
      }
    };
    /** @type {import("node:child_process").ChildProcess} */
    let child;
    try {
      child = spawn("/bin/sh", ["-c", command], { cwd: o.dir, env: o.env, stdio: ["ignore", "pipe", "pipe"], detached: true });
    } catch (err) {
      resolve({ text: `the command was not run: ${err instanceof Error ? err.message : String(err)}`, isError: true });
      return;
    }
    let why = "";
    const end = (/** @type {string} */ reason) => {
      why = reason;
      try {
        if (child.pid) process.kill(-child.pid, "SIGKILL");
      } catch {
        /* gone */
      }
    };
    const timer = setTimeout(() => end(`stopped after ${Math.round(ms / 1000)}s`), Math.ceil(ms));
    const onAbort = () => end("stopped by the person");
    o.signal.addEventListener("abort", onAbort, { once: true });
    child.stdout?.on("data", keep);
    child.stderr?.on("data", keep);
    child.on("error", (err) => {
      clearTimeout(timer);
      o.signal.removeEventListener("abort", onAbort);
      resolve({ text: `the command was not run: ${err.message}`, isError: true });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      o.signal.removeEventListener("abort", onAbort);
      const body = `${cut ? "[the start was cut]\n" : ""}${out}`.trimEnd();
      if (why) resolve({ text: `${body}\n[${why}]`.trim(), isError: true });
      else resolve({ text: `${body}\n[exit ${code ?? 1} — ran outside the sandbox]`.trim(), isError: code !== 0 });
    });
  });
}
