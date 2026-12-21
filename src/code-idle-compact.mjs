// Idle compaction in a foldrun code session on a laptop (owner, 30 Nov 2026: "build compaction everywhere").
// While the prompt waits after a local turn, the kept conversation is summarised shortly before its cache
// expires, with the same summary turn /compact uses. Since 6 Dec 2026 (owner: "go with recommendation") the
// summary is kept aside, not swapped in: the conversation stays as it was, and only a person who comes back
// after the cache really expired is offered the choice — go on as is (the whole conversation read again) or
// from the summary. Everything here is pure, so it tests without a terminal; commands.mjs holds the timer and the turn.

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import { CACHE_TTL_MS, IDLE_COMPACT_TOKENS } from "./code-hints.mjs";

const MIN = 60_000;
/** The last minute before the cache expires is too late to start: the request could finish after it. */
export const IDLE_MARGIN_MS = MIN;
/** The margin for a lifetime: a minute, and no more than a quarter of a short one (a test's 20 s). */
const marginFor = (/** @type {number} */ ttlMs) => Math.min(IDLE_MARGIN_MS, ttlMs / 4);

/** The cache's lifetime: FOLDRUN_CODE_CACHE_TTL_MS when set (a test uses a short one), else the gateway's five minutes. */
export function idleTtlMs(env = process.env) {
  return Number(env.FOLDRUN_CODE_CACHE_TTL_MS) || CACHE_TTL_MS;
}

/**
 * When to write the summary: five minutes before the cache expires; for a lifetime under ten minutes, a minute and
 * a half before it (three and a half minutes into five), which leaves the request half a minute before the last
 * safe moment (idleDeadline) and spares the person who is only reading the reply.
 * @param {number} lastAt when the last local turn ended (ms)
 * @param {number} ttlMs
 */
export function idleFireAt(lastAt, ttlMs) {
  return lastAt + (ttlMs < 10 * MIN ? ttlMs - 1.5 * marginFor(ttlMs) : ttlMs - 5 * MIN);
}

/** On unless the person said off (`/status compact off`) or FOLDRUN_CODE_IDLE_COMPACT=0. @param {{ idleCompact?: boolean }} prefs */
export function idleEnabled(prefs, env = process.env) {
  return prefs?.idleCompact !== false && env.FOLDRUN_CODE_IDLE_COMPACT !== "0";
}

/** What a block of the conversation weighs in characters: as core's engine-compact counts it (images 4800). */
function blockChars(/** @type {any} */ b) {
  if (b?.type === "text") return String(b.text ?? "").length;
  if (b?.type === "thinking") return String(b.thinking ?? "").length;
  if (b?.type === "image") return 4800;
  if (b?.type === "tool_use") return String(b.name ?? "").length + JSON.stringify(b.input ?? {}).length;
  if (b?.type === "tool_result") {
    const c = b.content;
    return typeof c === "string" ? c.length : Array.isArray(c) ? c.reduce((/** @type {number} */ n, /** @type {any} */ x) => n + blockChars(x), 0) : 0;
  }
  return JSON.stringify(b).length;
}

/** The kept conversation's size, four characters a token, as engine-compact's estimateTokens counts it. @param {any[] | null | undefined} list */
export function historyTokens(list) {
  if (!Array.isArray(list)) return 0;
  return list.reduce((n, m) => n + Math.ceil((Array.isArray(m?.content) ? m.content : []).reduce((/** @type {number} */ k, /** @type {any} */ b) => k + blockChars(b), 0) / 4), 0);
}

/** A hash of a conversation as it is saved (its JSON): two terminals hold the same one when these are equal. @param {unknown} list */
export const conversationHash = (list) => crypto.createHash("sha256").update(JSON.stringify(list ?? [])).digest("hex");

/** Past this time a start is too late: a minute before the cache expires. */
export const idleDeadline = (/** @type {number} */ lastAt, /** @type {number} */ ttlMs) => lastAt + ttlMs - marginFor(ttlMs);

/** Whether it is past the last moment to start (or to have finished): the deadline. */
export const idleLate = (/** @type {number} */ now, /** @type {number} */ lastAt, /** @type {number} */ ttlMs) => now > idleDeadline(lastAt, ttlMs);

/** Whether the cache has actually expired (lastAt + its lifetime): what "it finished after the cache expired" is measured against. */
export const idleExpired = (/** @type {number} */ now, /** @type {number} */ lastAt, /** @type {number} */ ttlMs) => now > lastAt + ttlMs;

/**
 * What the request offers ahead of the conversation, hashed: the tools, their descriptions, the server tools, the model
 * actually SENT (read from the request body) and the system prompt actually sent (AGENTS.md included). The cache of the
 * last turn holds exactly this prefix.
 * @param {{ tools?: unknown, extraTools?: Array<{ name?: unknown, description?: unknown, input_schema?: unknown }>, serverTools?: unknown, model?: unknown, systemPrompt?: unknown, systemTail?: unknown }} o
 */
export const toolsKeyOf = (o) => conversationHash([o.tools, (o.extraTools ?? []).map((x) => [x.name, x.description, x.input_schema]), o.serverTools ?? [], o.model ?? null, o.systemPrompt ?? "", ...(o.systemTail ? [o.systemTail] : [])]);

/**
 * A local turn's measurement, and the prefix it was made with, recorded together and only when the turn's usage was
 * read (so only after a request succeeded). Returns whether it was recorded.
 * @param {any} s @param {{ lastInput: number, model?: string, sent?: string | null, at?: number, toolsKey?: string }} used
 */
export function recordLocalMeasure(s, used, now = Date.now()) {
  if (!(used.lastInput > 0)) return false;
  (s.measure ??= {}).local = { tokens: used.lastInput, model: used.model || undefined, sent: used.sent || undefined, asked: typeof s.model === "string" ? s.model : undefined, at: used.at || now };
  if (used.toolsKey !== undefined) s.lastToolsKey = used.toolsKey;
  return true;
}

/** The waiting messages this session has not shown or said: what stops idle compaction. @param {any[]} waiting @param {any} s */
export function unseenMessages(waiting, s) {
  return (waiting ?? []).filter((m) => typeof m?.id === "string" && !(s.shownMessages instanceof Set && s.shownMessages.has(m.id)) && !(s.messagesSaid instanceof Set && s.messagesSaid.has(m.id)));
}

/**
 * The commit's last look at the messages: true (stop, leave the conversation as it was) when the answer is unknown —
 * nothing came back, it is not a list of messages, or an entry has no string id — or an unseen message is waiting; false only for a list with none.
 * @param {any} got what the poll answered @param {any} s
 */
export function messagesStopCommit(got, s) {
  if (!got || typeof got !== "object" || !Array.isArray(got.messages)) return true;
  // An entry without a usable string id cannot be told from a message not seen: inconclusive.
  if (got.messages.some((/** @type {any} */ m) => typeof m?.id !== "string" || !m.id)) return true;
  return unseenMessages(got.messages, s).length > 0;
}

/** Whether a process is alive on this host: signal 0 throws ESRCH only when there is none (EPERM: it exists). */
function pidAlive(/** @type {number} */ pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return /** @type {any} */ (err)?.code !== "ESRCH";
  }
}

/** A guard older than this, held by a dead process on this host, may be removed. */
const GUARD_DEAD_MS = 5_000;

/**
 * Create `file` exclusively (O_EXCL) holding who made it. Throws EEXIST when it is there.
 * @param {string} file @param {{ host: string, now: () => number, token: string }} c
 */
function createExcl(file, c) {
  const fd = fs.openSync(file, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY, 0o600);
  try {
    fs.writeSync(fd, JSON.stringify({ pid: process.pid, host: c.host, at: c.now(), token: c.token }));
  } finally {
    fs.closeSync(fd);
  }
}

/** Remove `file` when it still holds our token (never somebody else's). @param {string} file @param {string} token */
function removeIfOurs(file, token) {
  try {
    if (JSON.parse(fs.readFileSync(file, "utf8")).token === token) fs.unlinkSync(file);
  } catch {
    /* already gone */
  }
}

/**
 * A guard `<lock>.steal` whose holder is dead (this host: ESRCH, and older than 5 s; another host or unreadable: older
 * than `foreignStaleMs`) is removed — by unlink only, and only if it still reads the same as when it was judged.
 * Returns true when the guard cannot be read for a reason that will not pass (fail at once).
 * @param {string} guard @param {{ host: string, now: () => number, foreignStaleMs: number }} c
 */
function dropDeadGuard(guard, c) {
  let text = "";
  let age = 0;
  try {
    text = fs.readFileSync(guard, "utf8");
    age = c.now() - fs.statSync(guard).mtimeMs;
  } catch (err) {
    if (/** @type {any} */ (err)?.code !== "ENOENT") return true;
    try {
      fs.lstatSync(guard);
      return true; // EEXIST on create yet unreadable: a dangling link, it stays so
    } catch {
      return false; // gone meanwhile
    }
  }
  let g = /** @type {any} */ (null);
  try {
    g = JSON.parse(text);
  } catch {
    /* unreadable as a guard */
  }
  const named = g && Number.isInteger(g.pid) && typeof g.host === "string";
  const dead = named ? (g.host === c.host ? !pidAlive(g.pid) && age > GUARD_DEAD_MS : age > c.foreignStaleMs) : age > c.foreignStaleMs;
  if (!dead) return false;
  // ACCEPTED RESIDUAL RACE (documented, not fixed): if a guard holder crashes inside its microsecond hold while two
  // other writers reclaim that same dead guard at once, the read-compare-unlink below is not atomic, so one may unlink
  // a guard the other has just re-created. The window is tiny and the lock's own checks still cover the common case.
  try {
    if (fs.readFileSync(guard, "utf8") === text) fs.unlinkSync(guard);
  } catch (err) {
    return /** @type {any} */ (err)?.code !== "ENOENT"; // gone meanwhile: look again; anything else will not pass
  }
  return false;
}

/**
 * One look at the lock, no waiting: "have" (created, ours), "wait" (held, or something changed: look again after a
 * pause) or "fail" (an error that will not pass: a directory or a dangling link at the path, no permission).
 * A lock held by a DEAD holder is taken over only by the holder of the guard `<lock>.steal` (created with O_EXCL): it
 * re-reads the lock, renames it away only if it still reads exactly as it was judged dead, removes that, creates the
 * lock with O_EXCL and removes the guard. Whoever cannot get the guard waits; a live owner's lock is never renamed.
 * `c.hook(name, info)` is for tests: it runs at "dead-seen" (before the guard) and "guarded" (guard held, before the re-read).
 * @param {string} lockFile
 * @param {{ token: string, host: string, now: () => number, foreignStaleMs: number, hook?: (name: string, info: { text: string }) => void }} c
 * @returns {"have" | "wait" | "fail"}
 */
export function lockStep(lockFile, c) {
  try {
    createExcl(lockFile, c);
    return "have";
  } catch (err) {
    if (/** @type {any} */ (err)?.code !== "EEXIST") return "fail";
  }
  let text = "";
  try {
    text = fs.readFileSync(lockFile, "utf8");
  } catch (err) {
    if (/** @type {any} */ (err)?.code !== "ENOENT") return "fail"; // a directory, no permission
    try {
      fs.lstatSync(lockFile);
      return "fail"; // a link to nothing: it stays so
    } catch {
      return "wait"; // gone meanwhile
    }
  }
  let held = /** @type {any} */ (null);
  try {
    held = JSON.parse(text);
  } catch {
    /* being written, or not ours */
  }
  let dead = false;
  if (held && Number.isInteger(held.pid) && typeof held.host === "string") {
    dead = held.host === c.host ? !pidAlive(held.pid) : c.now() - Number(held.at) > c.foreignStaleMs;
  } else {
    // Not readable as a lock (the holder died between creating it and writing it, or it is another kind of file): only a long age says dead.
    try {
      dead = c.now() - fs.statSync(lockFile).mtimeMs > c.foreignStaleMs;
    } catch {
      return "wait";
    }
  }
  if (!dead) return "wait";
  c.hook?.("dead-seen", { text });
  const guard = `${lockFile}.steal`;
  try {
    createExcl(guard, c);
  } catch (err) {
    if (/** @type {any} */ (err)?.code !== "EEXIST") return "fail";
    return dropDeadGuard(guard, c) ? "fail" : "wait";
  }
  try {
    c.hook?.("guarded", { text });
    // Only the guard's holder gets here, and only a dead holder's lock is ever renamed: look once more that it is still that one.
    let again = "";
    try {
      again = fs.readFileSync(lockFile, "utf8");
    } catch {
      return "wait";
    }
    if (again !== text) return "wait";
    const gone = `${lockFile}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.dead`;
    try {
      fs.renameSync(lockFile, gone);
    } catch (err) {
      return /** @type {any} */ (err)?.code === "ENOENT" ? "wait" : "fail";
    }
    try {
      fs.unlinkSync(gone);
    } catch {
      /* already gone */
    }
    try {
      createExcl(lockFile, c);
      return "have";
    } catch (err) {
      return /** @type {any} */ (err)?.code === "EEXIST" ? "wait" : "fail";
    }
  } finally {
    removeIfOurs(guard, c.token);
  }
}

/** @param {{ host?: string, now?: () => number, foreignStaleMs?: number, hook?: (name: string, info: { text: string }) => void }} o */
function lockContext(o) {
  return {
    token: `${process.pid}-${crypto.randomBytes(8).toString("hex")}`,
    host: o.host ?? os.hostname(),
    now: o.now ?? Date.now,
    foreignStaleMs: o.foreignStaleMs ?? 60_000,
    hook: o.hook,
  };
}

/**
 * One lock for every writer of a file: `lockFile` is created exclusively (O_EXCL) holding the holder's pid, hostname
 * and time. A lock is taken over ONLY when its holder is dead (on this host, process.kill(pid, 0) says ESRCH; on
 * another host, or one not readable as a lock, when it is older than `foreignStaleMs`: 60 s) — never by age alone on
 * this host, and only through the guard described at lockStep. A live holder is waited for, up to `maxWaitMs` (10 s):
 * every retry checks that and pauses. A persistent filesystem error gives up at once (`reason: "error"`); a lock that
 * stayed held, `reason: "busy"`. `fn` runs inside it. This waits synchronously: the idle commit uses withEngineLockAsync.
 * @template T
 * @param {string} lockFile @param {() => T} fn
 * @param {{ maxWaitMs?: number, waitMs?: number, foreignStaleMs?: number, host?: string, now?: () => number, hook?: (name: string, info: { text: string }) => void }} [o]
 * @returns {{ locked: true, value: T } | { locked: false, reason: "busy" | "error" }}
 */
export function withEngineLock(lockFile, fn, o = {}) {
  const maxWaitMs = o.maxWaitMs ?? 10_000;
  const waitMs = o.waitMs ?? 50;
  const c = lockContext(o);
  const began = Date.now();
  for (let first = true; ; first = false) {
    // The first attempt is immediate; every later one is made only while the budget lasts.
    if (!first && Date.now() - began >= maxWaitMs) return { locked: false, reason: "busy" };
    const step = lockStep(lockFile, c);
    if (step === "have") break;
    if (step === "fail") return { locked: false, reason: "error" };
    const left = maxWaitMs - (Date.now() - began);
    if (left <= 0) return { locked: false, reason: "busy" };
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.min(waitMs, left));
  }
  try {
    return { locked: true, value: fn() };
  } finally {
    removeIfOurs(lockFile, c.token);
  }
}

/**
 * The same lock, waited for without blocking: the pause between looks is a timer, and `o.signal` aborting (a key, a
 * message) ends the wait at once (`reason: "cancelled"`). `fn` may be async; it runs once the lock is held, so what must
 * be looked at last (a final poll, a cancel check) is looked at inside it.
 * @template T
 * @param {string} lockFile @param {() => T | Promise<T>} fn
 * @param {{ maxWaitMs?: number, waitMs?: number, foreignStaleMs?: number, host?: string, now?: () => number, signal?: AbortSignal, hook?: (name: string, info: { text: string }) => void }} [o]
 * @returns {Promise<{ locked: true, value: T } | { locked: false, reason: "busy" | "error" | "cancelled" }>}
 */
export async function withEngineLockAsync(lockFile, fn, o = {}) {
  const maxWaitMs = o.maxWaitMs ?? 10_000;
  const waitMs = o.waitMs ?? 50;
  const c = lockContext(o);
  const began = Date.now();
  for (let first = true; ; first = false) {
    if (o.signal?.aborted) return { locked: false, reason: "cancelled" };
    if (!first && Date.now() - began >= maxWaitMs) return { locked: false, reason: "busy" };
    const step = lockStep(lockFile, c);
    if (step === "have") break;
    if (step === "fail") return { locked: false, reason: "error" };
    const left = maxWaitMs - (Date.now() - began);
    if (left <= 0) return { locked: false, reason: "busy" };
    await new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        o.signal?.removeEventListener("abort", done);
        resolve(undefined);
      };
      const timer = setTimeout(done, Math.ceil(Math.min(waitMs, left)));
      o.signal?.addEventListener("abort", done, { once: true });
    });
  }
  try {
    return { locked: true, value: await fn() };
  } finally {
    removeIfOurs(lockFile, c.token);
  }
}

/**
 * The order bytes wait in after a view hands back what it read: those bytes first, then what was still to be read to
 * that view (the replay's rest), then whatever arrived later — the order they came in.
 * @template T @param {T[]} back @param {T[]} rest @param {T[]} later
 */
export const handedBackOrder = (back, rest, later) => [...back, ...rest, ...later];

/** The request header an idle summary sends, and the response header a gateway answers it with: no server tool runs. */
export const SERVER_TOOLS_NONE = "foldrun-server-tools";

/** The header the relay adds to a refusal it made for an idle summary (it has told the guard already). */
export const RELAY_IDLE_STOP = "x-relay-idle-stop";

/** The header on every response the relay makes itself, rather than forwards from upstream. */
export const RELAY_LOCAL = "x-relay-local";

/** The `model` a request body names, or undefined (a body that is not JSON text, or has no model). @param {unknown} body */
export function modelInBody(body) {
  try {
    const text = typeof body === "string" ? body : body instanceof Uint8Array ? Buffer.from(body).toString("utf8") : "";
    const m = text ? JSON.parse(text)?.model : undefined;
    return typeof m === "string" && m ? m : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The fetch the engine's requests go through. Only the model request (`guard.url`) is watched; every other call goes
 * straight through. The model named in the request body is handed to `guard.sent` (a normal turn records it: the
 * model actually SENT is what the cache belongs to). With `guard.idle` (an idle summary): before EVERY dispatch (an
 * engine retry included) the deadline is looked at and the model must be `guard.model` (the one the cache was made
 * with); on the response headers, a gateway that does not say `foldrun-server-tools: none` ends the request before its
 * body is read. Each throws after `guard.stop(reason)`. A relay-made response (x-relay-local) is returned intact.
 * @param {typeof fetch} real
 * @param {{ url: string, idle?: boolean, late?: () => boolean, model?: string, sent?: (model: string | undefined) => void, stop: (reason: "late" | "gateway" | "model") => void } | undefined} guard
 * @returns {typeof fetch}
 */
export function guardedFetch(real, guard) {
  return async (input, init) => {
    const where = typeof input === "string" ? input : input instanceof URL ? input.href : /** @type {Request} */ (input)?.url;
    if (!guard || where !== guard.url) return real(input, init);
    let sent = modelInBody(init?.body);
    if (sent === undefined && typeof Request !== "undefined" && input instanceof Request) sent = modelInBody(await input.clone().text().catch(() => ""));
    guard.sent?.(sent);
    if (!guard.idle) return real(input, init);
    if (guard.late?.()) {
      guard.stop("late");
      throw new Error("idle compaction: too late to send");
    }
    if (guard.model === undefined || sent !== guard.model) {
      guard.stop("model");
      throw new Error("idle compaction: the request names another model than the cache was made with");
    }
    const res = await real(input, init);
    const relayStop = res.headers.get(RELAY_IDLE_STOP);
    // A response the relay made itself (a stall, a refusal) is an ordinary failed attempt, never "the gateway omitted the echo".
    // It is returned intact: it carries `x-should-retry: false`, so core's engine does not send the idle request again.
    if (res.headers.get(RELAY_LOCAL)) return res;
    if (relayStop || String(res.headers.get(SERVER_TOOLS_NONE) ?? "").trim().toLowerCase() !== "none") {
      try {
        await res.body?.cancel();
      } catch {
        /* closing */
      }
      // The relay stopped it itself (and said so to the guard): not the gateway's fault, and not said twice.
      if (relayStop) throw new Error(`idle compaction: stopped at the model relay (${relayStop})`);
      guard.stop("gateway");
      throw new Error("idle compaction: the gateway does not honour foldrun-server-tools: none");
    }
    return res;
  };
}

/**
 * The checks made right before the request, or the reason to skip (no request, nothing written): the sign-in
 * moved, the measure is not of this conversation's cache (stale, another model, other tools), the deadline
 * passed, or another terminal changed the saved conversation.
 * @param {{ accountMoved?: boolean, stale?: boolean, modelChanged?: boolean, measureModel?: string, model?: string, toolsChanged?: boolean, now: number, lastAt: number, ttlMs: number, disk?: unknown, held?: unknown }} o
 */
export function idleReady(o) {
  if (o.accountMoved) return "organization changed";
  if (o.stale) return "cache prefix changed";
  if (o.modelChanged) return "model changed";
  // measureModel is the model the measured turn asked for; a measure from an older version has none: skip.
  if (!o.measureModel || !o.model || o.measureModel !== o.model) return "model changed";
  if (o.toolsChanged) return "tools changed";
  if (o.now > idleDeadline(o.lastAt, o.ttlMs)) return "too late";
  if (conversationHash(o.disk) !== conversationHash(o.held)) return "conversation changed elsewhere";
  return null;
}

/** The local break hint is not said when idle compaction ran; a cloud turn's always is. */
export const idleHushesBreak = (/** @type {{ ran: boolean, where: string }} */ o) => o.ran === true && o.where === "local";

/** What `/status compact on` says once saved. @param {"on" | "off"} want */
export function idleSavedText(want, env = process.env) {
  if (want === "off") return "idle compact off — for you, in every folder";
  if (env.FOLDRUN_CODE_IDLE_COMPACT === "0") return "idle compact saved on — FOLDRUN_CODE_IDLE_COMPACT=0 keeps it off in this shell";
  return "idle compact on — while you are away, a long conversation on this computer gets a summary just before its cache expires; nothing changes unless you come back after it expired and choose it";
}

/**
 * Why it must not run now, or null. The same list guards the arming and the firing.
 * @param {{ enabled?: boolean, headless?: boolean, interactive?: boolean, hasHistory?: boolean, turnRunning?: boolean, listOpen?: boolean, questionOpen?: boolean, typing?: boolean, tokens?: number }} o
 */
export function idleSkip(o) {
  if (o.enabled === false) return "off";
  if (o.headless || o.interactive === false) return "headless";
  if (!o.hasHistory) return "no conversation";
  if (o.turnRunning) return "turn running";
  if (o.listOpen) return "list open";
  if (o.questionOpen) return "question open";
  if (o.typing) return "typing";
  if (!((Number(o.tokens) || 0) >= IDLE_COMPACT_TOKENS)) return "small";
  return null;
}

/**
 * Milliseconds from now to the timer, or null when there is nothing to arm: no local turn measured, a
 * conversation under the threshold, this idle period done already, or the cache already expired (the break
 * hint's case). Already past the fire time but not expired: 0.
 * The size is the kept conversation's (historyTokens), not the last call's read.
 * @param {{ measure?: { at?: number } | null, tokens?: number, now: number, ttlMs: number, doneFor?: number | null }} o
 */
export function idleDelay(o) {
  const at = o.measure?.at;
  if (typeof at !== "number" || !Number.isFinite(at)) return null;
  if (o.doneFor === at) return null;
  if (!((Number(o.tokens) || 0) >= IDLE_COMPACT_TOKENS)) return null;
  if (o.now >= at + o.ttlMs) return null;
  return Math.max(0, idleFireAt(at, o.ttlMs) - o.now);
}

/** "180k" for 180_000, "950" for 950. */
export const idleTokens = (/** @type {number} */ n) => (n >= 1_000 ? `${Math.round(n / 1_000)}k` : String(Math.max(0, Math.round(n))));

/** The one dim line on success; `late`: it finished after the deadline. @param {{ minutes: number, from: number, to: number, late?: boolean }} o */
export const idleDoneLine = (o) => o.late
  ? `… idle ${Math.max(1, Math.round(o.minutes))}m: the conversation was summarised (its cache had just expired; ${idleTokens(o.from)} → ${idleTokens(o.to)} tokens)`
  : `… idle ${Math.max(1, Math.round(o.minutes))}m: the conversation was summarised before its cache expired (${idleTokens(o.from)} → ${idleTokens(o.to)} tokens)`;

/** The one dim line on failure or cancel. @param {{ minutes: number }} o */
export const idleFailLine = (o) => `… idle ${Math.max(1, Math.round(o.minutes))}m: the conversation could not be summarised, so it was left as it was`;

/** What /status says. @param {{ enabled: boolean, ranAt?: number | null, now?: number }} o */
export function idleStatusText(o) {
  const last = typeof o.ranAt === "number" ? `last ran ${Math.max(0, Math.round(((o.now ?? Date.now()) - o.ranAt) / MIN))} min ago` : "has not run this session";
  return `${o.enabled ? "on" : "off"} — ${last} (/status compact ${o.enabled ? "off" : "on"})`;
}

/** The history a summary takes the place of — shared by /compact and the idle path. @param {string} summary */
export function summaryHistory(summary) {
  return [
    { role: "user", content: [{ type: "text", text: "(The earlier conversation was shortened at the person's request. What follows is your own summary of it; the folder itself is the truth about the files.)" }] },
    { role: "assistant", content: [{ type: "text", text: summary }] },
  ];
}

/**
 * Whether to offer the summary kept aside, before the person's message is sent: one was written, the conversation is
 * still the one it summarised, and its cache has really expired — counted from the summary's own call, which read
 * the conversation and so kept its cache alive. Only at a terminal.
 * @param {{ aside?: { text: string, heldHash: string, at: number } | null, hash: string, now: number, ttlMs: number, interactive: boolean }} o
 */
export function asideOffer(o) {
  const a = o.aside;
  if (!a || !o.interactive || typeof a.text !== "string" || !a.text.trim()) return false;
  if (a.heldHash !== o.hash) return false;
  return o.now > a.at + o.ttlMs;
}

/**
 * The question asked before the message: what each way reads. Enter keeps the conversation as it is (nothing lost).
 * @param {{ minutes: number, fullTokens: number, fullCost?: string, summaryTokens: number, summaryCost?: string }} o
 */
export function asideQuestion(o) {
  const at = (/** @type {number} */ n, /** @type {string | undefined} */ cost) => `about ${idleTokens(n)} tokens${cost ? ` (~${cost})` : ""}`;
  return [
    `back after ${Math.max(1, Math.round(o.minutes))} min: the cache has expired, so this message reads the conversation again — ${at(o.fullTokens, o.fullCost)}.`,
    `a summary was written while you were away: going on from it reads ${at(o.summaryTokens, o.summaryCost)}; the conversation before it is replaced by the summary.`,
  ];
}

/** The answer: "summary" for s / summary, anything else (Enter included) goes on as is. @param {unknown} said */
export const asideChoice = (said) => (/^\s*s(ummary)?\s*$/i.test(String(said ?? "")) ? "summary" : "continue");
