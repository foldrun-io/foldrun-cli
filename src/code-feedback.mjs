// Feedback and bug reports to the foldrun organization (owner, 4 Dec 2026: "add feeback collecting auto send us feedback and
// bug reports"). Three kinds, one route (POST /v1/feedback):
//   feedback — the person's words, from `/help feedback <text>`;
//   bug      — their words and koder's own record of this session's last turns (which steps, how long, how they
//              ended), from `/help bug <text>`;
//   crash    — sent by itself: written down as it happens, sent at the next start of a session on the same platform
//              and account, unless the person turned reports off (`/status reports off`).
// What goes is koder's own record, never the conversation: no prompt, reply, file, command, path, message or error
// text. Only fields of a fixed shape leave (numbers, short identifiers), and a crash carries its error's kind and the
// places in koder's own code it went through — not its message (Codex: a message can hold anything).

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { traceFile } from "./code-trace.mjs";
import { IS_CLOUDAGENT } from "./package.mjs";

/** The program's name at the triage desk, which takes both: the cloudagent package's, and the one foldrun's has always sent. */
const CLIENT = IS_CLOUDAGENT ? "cloudagent" : "koder";

/** Largest context sent, in bytes of JSON (the platform takes at most 16,384). */
export const CONTEXT_BYTES = 15_000;
/** The words a person may send, in characters (the platform takes at most 4,000). */
export const TEXT_CHARS = 4_000;
/** Crashes kept waiting at most, and sent at most per start. */
const KEEP_MAX = 20;
const SEND_MAX = 5;
/** The same crash again within this long is not written down again (a crash loop). */
const SAME_CRASH_MS = 10 * 60_000;
/** A waiting report larger than this is not koder's: never read. */
const FILE_BYTES = 32 * 1024;

/** A value of a fixed shape: a finite number, a boolean, or a short identifier. Anything else is left out. */
function safeValue(/** @type {unknown} */ v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v === "boolean" || v === null) return v;
  if (typeof v === "string" && /^[A-Za-z0-9_.:+-]{1,48}$/.test(v)) return v;
  return undefined;
}

/** The fields of koder's record that may go, each of a fixed shape: what happened and how long. */
const SAFE_FIELDS = ["t", "ev", "step", "ms", "how", "messages", "openTools", "openRequests", "status", "code", "origin", "signal", "turn", "where", "attempt", "used", "at", "cloud", "node", "platform"];

/**
 * This process's last lines of koder's record, as a bug report carries them: only SAFE_FIELDS, only fixed shapes.
 * @param {{ pid?: number, max?: number, file?: string | null, since?: string }} [o]
 */
export function recentTrace({ pid = process.pid, max = 120, file = traceFile(), since = sessionFrom } = {}) {
  if (!file) return [];
  const text = readTail(file, 512 * 1024, false);
  if (text === null) return [];
  /** @type {Record<string, unknown>[]} */
  const out = [];
  for (const line of text.split("\n")) {
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (!e || typeof e !== "object" || e.pid !== pid || (since && !(typeof e.t === "string" && e.t >= since))) continue;
    /** @type {Record<string, unknown>} */
    const keep = {};
    for (const k of SAFE_FIELDS) {
      const v = safeValue(e[k]);
      if (v !== undefined) keep[k] = v;
    }
    out.push(keep);
  }
  return out.slice(-max);
}

/**
 * The last `max` bytes of a plain file, opened once (no link followed, never waiting on a pipe) and checked on that
 * same open (Codex). `own`: only a private file of this user, no larger than `max`. Null when it is not such a file.
 * @param {string} file @param {number} max @param {boolean} own
 */
function readTail(file, max, own) {
  let fd = -1;
  try {
    const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0);
    fd = fs.openSync(file, flags);
    const st = fs.fstatSync(fd);
    if (!st.isFile()) return null;
    if (own && ((typeof process.getuid === "function" && st.uid !== process.getuid()) || (st.mode & 0o077) !== 0 || st.size > max)) return null;
    const n = Math.min(st.size, max);
    const buf = Buffer.alloc(n);
    const got = fs.readSync(fd, buf, 0, n, st.size - n);
    return buf.subarray(0, got).toString("utf8");
  } catch {
    return null;
  } finally {
    if (fd >= 0) try { fs.closeSync(fd); } catch { /* closed */ }
  }
}

/**
 * Context of at most CONTEXT_BYTES: the trace's oldest lines dropped first.
 * @param {Record<string, unknown>} base @param {Record<string, unknown>[]} trace
 */
export function fitContext(base, trace) {
  const t = [...trace];
  for (;;) {
    const ctx = t.length ? { ...base, trace: t } : base;
    if (Buffer.byteLength(JSON.stringify(ctx)) <= CONTEXT_BYTES || !t.length) return ctx;
    t.shift();
  }
}

/** Who is sending: koder, its version, the computer's system and runtime. @param {string} version */
export function clientOf(version) {
  return {
    name: CLIENT,
    version: String(version).slice(0, 40),
    os: `${os.platform()} ${os.release()} ${os.arch()}`.slice(0, 80),
    runtime: (typeof (/** @type {any} */ (globalThis).Bun) !== "undefined" ? `bun ${/** @type {any} */ (globalThis).Bun.version}` : `node ${process.version}`).slice(0, 80),
  };
}

/** A frame as it may leave: a file koder ships, line and column. */
const FRAME = /^(?:src|bin)\/[A-Za-z0-9_\/.-]{1,100}\.(?:mjs|js|cjs):\d{1,7}:\d{1,7}$/;
/** Error kinds that may be named: JavaScript's own, and koder's. */
const KINDS = new Set(["Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "EvalError", "URIError", "AggregateError", "AbortError", "TimeoutError", "HttpError", "SystemError"]);
/** @param {unknown} v */
function errorKind(v) {
  return typeof v === "string" && KINDS.has(v) ? v : undefined;
}
/** Node's and libuv's codes only (ERR_…, E…): never a free string (Codex). @param {unknown} v */
function errorCode(v) {
  return typeof v === "string" && /^(?:ERR_[A-Z0-9_]{1,60}|E[A-Z0-9]{2,20})$/.test(v) ? v : undefined;
}
/** A frame of a file koder ships: the shape, no `..`, and the file there — checked when kept and again when sent. */
function shippedFrame(/** @type {string} */ f) {
  if (!FRAME.test(f)) return false;
  const file = f.replace(/:\d+:\d+$/, "");
  if (file.split("/").some((p) => p === ".." || p === "." || p === "")) return false;
  try {
    return fs.lstatSync(path.join(PACKAGE, file)).isFile();
  } catch {
    return false;
  }
}
/** A waiting report's name: the platform and account it is for, when, which process, which crash. */
const NAME = /^[0-9a-f]{8}-\d+-\d+-[0-9a-f]{16}\.json$/;
/** @param {{ url: string, account: string }} to */
function destOf(to) {
  return crypto.createHash("sha256").update(`${to.url}\n${to.account}`).digest("hex").slice(0, 8);
}
/** How a crash reached Node. */
const ORIGINS = new Set(["uncaughtException", "unhandledRejection"]);

/** koder's own package folder: the only place a crash's frames are named from. */
const PACKAGE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * A crash as it may leave: its error's kind and code, and the frames in koder's own code (package-relative file,
 * line, column, function name of a fixed shape). Never the message, nor a frame outside the package.
 * @param {unknown} err
 */
export function crashShape(err) {
  const e = /** @type {any} */ (err);
  const kind = errorKind(e?.name) ?? (e instanceof Error ? "Error" : typeof err === "object" ? "object" : typeof err);
  const code = errorCode(e?.code);
  /** @type {string[]} */
  const frames = [];
  for (const line of String(e?.stack ?? "").split("\n").slice(1, 40)) {
    const m = /^\s*at (?:(.+?) \()?(?:file:\/\/)?(.+?):(\d+):(\d+)\)?\s*$/.exec(line);
    if (!m) continue;
    let file = m[2] ?? "";
    // Node's own (node:internal/…) and anything else with a scheme is not koder's code.
    if (/^[a-z][a-z0-9+.-]*:(?!\\)/i.test(file) && !/^[A-Za-z]:[\\/]/.test(file)) continue;
    try {
      file = decodeURIComponent(file);
    } catch {
      continue;
    }
    const rel = path.relative(PACKAGE, path.resolve(file));
    if (rel.startsWith("..") || path.isAbsolute(rel) || rel.includes("node_modules")) continue;
    // Only a file koder ships (src/ or bin/, and there), by position: no function name, which a message could fake.
    const shown = `${rel.split(path.sep).join("/")}:${m[3]}:${m[4]}`;
    if (!shippedFrame(shown)) continue;
    frames.push(shown);
    if (frames.length >= 15) break;
  }
  return { kind: String(kind), ...(code !== undefined ? { code } : {}), frames };
}

/** Where crashes wait to be sent: one file each, beside koder's record (or where it would be with the record off). */
export function pendingDir() {
  return path.join(path.dirname(traceFile({ ...process.env, FOLDRUN_KODER_LOG: "" }) ?? path.join(os.homedir(), ".local", "state", "foldrun", "koder.log")), "crash-pending");
}

/**
 * Which platform and account a crash belongs to: set once the session is signed in. A crash before that is not
 * kept — it could not be sent to the right place (Codex).
 * @type {{ url: string, account: string } | null}
 */
let binding = null;
/** The session the binding is for. @type {object | null} */
let owner = null;
/** When it began: the trace a report carries starts there, never an earlier session's (Codex). */
let sessionFrom = "";
/**
 * Sets which session crashes belong to (null: none, and the binding goes too), or with `check`, tells whether that
 * session is still the one.
 * @param {object | null} set @param {object} [check]
 */
export function crashOwner(set, check) {
  if (check !== undefined) return owner === check;
  owner = set;
  sessionFrom = set === null ? "" : new Date().toISOString();
  if (set === null) binding = null;
  return true;
}
/** @param {{ url: string, account: string } | null} b */
export function bindCrashes(b) {
  binding = b && typeof b.url === "string" && b.url && typeof b.account === "string" ? { url: b.url, account: b.account } : null;
}

/**
 * A crash written down as it happens — synchronously: the process is about to end. Never throws.
 * @param {unknown} err @param {string} origin @param {string} version
 */
export function keepCrash(err, origin, version) {
  try {
    if (!binding) return;
    const dir = pendingDir();
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const shape = crashShape(err);
    const sig = crypto.createHash("sha256").update(`${shape.kind}\n${shape.frames.join("\n")}`).digest("hex").slice(0, 16);
    // Each platform and account its own queue, quota and cooldown: one account's backlog never stops another's (Codex).
    const dest = destOf(binding);
    const all = fs.readdirSync(dir).filter((n) => n.startsWith(`${dest}-`) && NAME.test(n.replace(/\.sending-.*$/, "")));
    if (all.length >= KEEP_MAX) return;
    // A crash loop: the same crash again soon is not written again — remembered apart from the queue, so a report
    // already sent still counts (Codex). One empty file per kind of crash, its time the last one seen.
    const now = Date.now();
    // One slot per kind of crash per ten minutes, taken by an exclusive create: of two processes crashing together
    // only one writes (Codex); a link or pipe already there is never opened (wx fails on any existing name).
    const window = Math.floor(now / SAME_CRASH_MS);
    // The window before counts too, by when its crash was: 12:09:59 and 12:10:00 are one crash loop (Codex).
    try {
      if (now - fs.lstatSync(path.join(dir, `seen-${dest}-${sig}-${window - 1}`)).mtimeMs < SAME_CRASH_MS) return;
    } catch { /* none */ }
    try {
      fs.writeFileSync(path.join(dir, `seen-${dest}-${sig}-${window}`), "", { mode: 0o600, flag: "wx" });
    } catch {
      return;
    }
    for (const n of fs.readdirSync(dir)) {
      const m = /^seen-[0-9a-f]{8}-[0-9a-f]{16}-(\d+)$/.exec(n);
      if (m && Number(m[1]) < window - 1) try { fs.rmSync(path.join(dir, n), { force: true }); } catch { /* gone */ }
    }
    const body = {
      kind: "crash",
      requestId: crypto.randomUUID(),
      client: clientOf(version),
      context: fitContext({ origin: ORIGINS.has(origin) ? origin : "unknown", error: shape }, recentTrace({ max: 40 })),
      to: binding,
    };
    // Written under another name and published whole by a rename: a start sending meanwhile never sees half (Codex).
    const tmp = path.join(dir, `.new-${process.pid}-${crypto.randomBytes(6).toString("hex")}`);
    fs.writeFileSync(tmp, JSON.stringify(body), { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, path.join(dir, `${dest}-${now}-${process.pid}-${sig}.json`));
  } catch {
    /* nothing to do */
  }
}

/**
 * One waiting report, read only if it is koder's own: a plain file (no link), owned by this user, private, small;
 * then rebuilt from its checked fields, so nothing else in it goes (Codex). Null otherwise.
 * @param {string} file
 */
function readReport(file) {
  try {
    const raw = readTail(file, FILE_BYTES, true);
    if (raw === null) return null;
    const doc = JSON.parse(raw);
    if (!doc || doc.kind !== "crash" || typeof doc.requestId !== "string" || !/^[0-9a-f-]{36}$/.test(doc.requestId)) return null;
    const c = doc.client ?? {};
    const ctx = doc.context ?? {};
    const err = ctx.error ?? {};
    const frames = Array.isArray(err.frames) ? err.frames.filter((/** @type {unknown} */ f) => typeof f === "string" && shippedFrame(f)).slice(0, 15) : [];
    const trace = Array.isArray(ctx.trace)
      ? ctx.trace.slice(-40).map((/** @type {any} */ e) => {
          /** @type {Record<string, unknown>} */
          const keep = {};
          for (const k of SAFE_FIELDS) {
            const v = safeValue(e?.[k]);
            if (v !== undefined) keep[k] = v;
          }
          return keep;
        })
      : [];
    return {
      to: { url: String(doc.to?.url ?? ""), account: String(doc.to?.account ?? "") },
      body: {
        kind: "crash",
        requestId: doc.requestId,
        client: {
          name: CLIENT,
          version: typeof c.version === "string" && /^[0-9A-Za-z.+-]{1,40}$/.test(c.version) ? c.version : "?",
          ...(typeof c.os === "string" && /^[a-z0-9]{2,12} [0-9A-Za-z._-]{1,40} [a-z0-9_]{2,10}$/.test(c.os) ? { os: c.os } : {}),
          ...(typeof c.runtime === "string" && /^(?:node v|bun )[0-9A-Za-z.+-]{1,40}$/.test(c.runtime) ? { runtime: c.runtime } : {}),
        },
        context: fitContext({ origin: ORIGINS.has(ctx.origin) ? ctx.origin : "unknown", error: { kind: errorKind(err.kind) ?? "Error", ...(errorCode(err.code) !== undefined ? { code: errorCode(err.code) } : {}), frames } }, trace),
      },
    };
  } catch {
    return null;
  }
}

/**
 * Sends the crashes waiting for this platform and account, oldest first, at most SEND_MAX. Each is claimed first (a
 * rename, so two starts never send the same one), sent with its own request id (a retry is the same report), and
 * removed once taken or refused as malformed; on any other failure it goes back for the next start. `allowed()` is
 * asked before each one: reports turned off stop the rest (Codex). Never throws. Returns how many went.
 * @param {{ url: string, account: string }} to
 * @param {(body: any, requestId: string) => Promise<unknown>} send POST /v1/feedback
 * @param {() => boolean} [allowed]
 */
export async function sendPendingCrashes(to, send, allowed = () => true) {
  let sent = 0;
  let tried = 0;
  const dir = pendingDir();
  let names = [];
  try {
    // A claim left by a start that ended mid-send (over 10 minutes old) goes back in the queue.
    for (const n of fs.readdirSync(dir)) {
      const m = /^(.+\.json)\.sending-\d+-(\d+)$/.exec(n);
      if (!m || !NAME.test(/** @type {string} */ (m[1]))) continue;
      // The claim's time is in its name, set by the same rename that claimed it (Codex).
      if (Date.now() - Number(m[2]) <= 10 * 60_000) continue;
      try {
        fs.renameSync(path.join(dir, n), path.join(dir, /** @type {string} */ (m[1])));
      } catch { /* taken meanwhile */ }
    }
    // Only this platform's and account's, by name: another's are never even claimed.
    const dest = destOf(to);
    names = fs.readdirSync(dir).filter((n) => NAME.test(n) && n.startsWith(`${dest}-`)).sort();
  } catch {
    return 0;
  }
  for (const n of names) {
    if (tried >= SEND_MAX || !allowed()) break;
    const file = path.join(dir, n);
    const claimed = `${file}.sending-${process.pid}-${Date.now()}`;
    try {
      fs.renameSync(file, claimed);
    } catch {
      continue; // another start took it
    }
    const rep = readReport(claimed);
    if (!rep) {
      try { fs.rmSync(claimed, { force: true }); } catch { /* gone */ }
      continue;
    }
    // Another platform's or account's: left for a session there.
    if (rep.to.url !== to.url || rep.to.account !== to.account) {
      try { fs.renameSync(claimed, file); } catch { /* gone */ }
      continue;
    }
    tried++;
    try {
      await send(rep.body, rep.body.requestId);
      sent++;
      fs.rmSync(claimed, { force: true });
    } catch (err) {
      const status = Number(/** @type {any} */ (err)?.status);
      if (status === 400 || status === 413) {
        try { fs.rmSync(claimed, { force: true }); } catch { /* gone */ }
        continue;
      }
      try { fs.renameSync(claimed, file); } catch { /* gone */ }
      break;
    }
  }
  return sent;
}
