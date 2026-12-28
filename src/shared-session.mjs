// The project's shared session (FOL-550): one coding agent of the project
// that any editor takes turns with, one at a time, and every member reads —
// the same history for all. Choices of `foldrun sessions` and of koder's
// `/sessions` (no new top-level command, owner lock 24 Nov 2026):
//
//   share <email>          let someone in: invited to the project as an editor when they are not in it, then
//                          one line to paste — `foldrun sessions join <account>/<project>`
//   join <account>/<proj>  take the invite waiting for you (if any) and open the shared session
//   shared                 the history: who asked what, what the agent answered, the code's revision, who joined
//   shared all             every shared session you can reach, in every team, with what is new since you last looked
//   shared send "<text>"   take a turn (follows it live; --no-wait leaves it running)
//   shared watch           follow the session live: every turn, answer and tool step, until Ctrl-C (--timeout <s>)
//   shared pull [dir]      the shared code into a folder (the folder remembers the revision it holds)
//   shared publish [dir]   that folder as the next revision — only on the revision it was pulled at
//   shared stop [<turn>]   stop the running turn (its starter, or an admin); with a turn id, take back that waiting turn
//
// Everything goes through the platform (GET/POST /v1/projects/<p>/shared-agent…); nothing here is billed but the
// turns themselves, which the project's account pays, as any cloud turn.

import { ownText } from "./site.mjs";
import { agentName } from "./package.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";

/** A join code: `<account>/<project>`, each one name. Null when it is not one. */
export function parseJoinCode(code) {
  const m = /^\s*(?:foldrun\s+sessions\s+join\s+)?([A-Za-z0-9][A-Za-z0-9._-]{0,63})\/([A-Za-z0-9][A-Za-z0-9._-]{0,127})\s*$/.exec(String(code ?? ""));
  return m ? { account: m[1], project: m[2] } : null;
}

/** The line a person pastes to join. */
export function joinLine(account, project) {
  return `foldrun sessions join ${account}/${project}`;
}

/** Where pulled folders remember which revision they hold (outside the folder, so it is never published). */
function pullsFile() {
  const base = process.env.FOLDRUN_CONFIG_DIR || path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "foldrun");
  return path.join(base, "shared-pulls.json");
}

export function readPulls() {
  try {
    const v = JSON.parse(fs.readFileSync(pullsFile(), "utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

export function rememberPull(dir, entry) {
  const all = readPulls();
  all[path.resolve(dir)] = entry;
  fs.mkdirSync(path.dirname(pullsFile()), { recursive: true, mode: 0o700 });
  const tmp = `${pullsFile()}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(all, null, 2) + "\n", { mode: 0o600 });
  fs.renameSync(tmp, pullsFile());
}

/** The shared sessions this person joined from this computer (FOL-689): `/sessions shared` reaches one from any
 *  folder. Kept beside the pulls, keyed by platform and session, with the profile it is reached with. */
function joinedFile() {
  return path.join(path.dirname(pullsFile()), "shared-joined.json");
}

/** @returns {Array<{ url: string, account: string, project: string, profile: string | null, at: string }>} newest first */
export function readJoined() {
  try {
    const v = JSON.parse(fs.readFileSync(joinedFile(), "utf8"));
    const list = v && typeof v === "object" && !Array.isArray(v) ? Object.values(v) : [];
    return /** @type {any[]} */ (list)
      .filter((e) => e && typeof e.url === "string" && parseJoinCode(`${e.account}/${e.project}`))
      .sort((a, b) => String(b.at ?? "").localeCompare(String(a.at ?? "")));
  } catch {
    return [];
  }
}

/** Remember (or with `forget`, drop) one joined session. */
export function rememberJoined(/** @type {{ url: string, account: string, project: string, profile?: string | null }} */ e, forget = false) {
  /** @type {Record<string, any>} */
  let all = {};
  try {
    const v = JSON.parse(fs.readFileSync(joinedFile(), "utf8"));
    if (v && typeof v === "object" && !Array.isArray(v)) all = v;
  } catch {}
  const key = `${e.url}|${e.account}/${e.project}`;
  if (forget) delete all[key];
  else all[key] = { url: e.url, account: e.account, project: e.project, profile: e.profile ?? null, at: new Date().toISOString() };
  fs.mkdirSync(path.dirname(joinedFile()), { recursive: true, mode: 0o700 });
  const tmp = `${joinedFile()}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(all, null, 2) + "\n", { mode: 0o600 });
  fs.renameSync(tmp, joinedFile());
}

/**
 * Incremental server-sent-events parser (WHATWG rules). `feed` takes decoded text cut anywhere; a blank line
 * dispatches `{event, data, id}` when data was set. `id` is the last id seen so far (or undefined).
 * @param {(e: {event: string, data: string, id: string | undefined}) => void} onEvent
 */
export function createSseParser(onEvent) {
  let buf = "";
  let event = "";
  /** @type {string[] | null} */
  let data = null;
  /** @type {string | undefined} */
  let lastId;
  // A chunk that ended on "\r" already ended its line: a "\n" opening the next chunk belongs to it.
  let skipLf = false;
  const line = (/** @type {string} */ l) => {
    if (l === "") {
      if (data) onEvent({ event: event || "message", data: data.join("\n"), id: lastId });
      event = "";
      data = null;
      return;
    }
    if (l[0] === ":") return;
    const i = l.indexOf(":");
    const field = i < 0 ? l : l.slice(0, i);
    let value = i < 0 ? "" : l.slice(i + 1);
    if (value[0] === " ") value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") (data ??= []).push(value);
    else if (field === "id" && !value.includes("\0")) lastId = value;
  };
  return {
    feed(/** @type {string} */ text) {
      if (skipLf && text) {
        if (text[0] === "\n") text = text.slice(1);
        skipLf = false;
      }
      buf += text;
      let start = 0;
      for (;;) {
        const m = /[\r\n]/.exec(buf.slice(start));
        if (!m) break;
        const at = start + m.index;
        const l = buf.slice(start, at);
        // A "\r" last in the chunk ends the line now; a "\n" starting the next chunk is skipped.
        if (buf[at] === "\r" && at === buf.length - 1) skipLf = true;
        start = at + (buf[at] === "\r" && buf[at + 1] === "\n" ? 2 : 1);
        line(l);
      }
      buf = buf.slice(start);
    },
    // The stream ended: a half line or an event not closed by a blank line is dropped.
    flush() {
      buf = "";
      skipLf = false;
      event = "";
      data = null;
    },
  };
}

/** Trim, then remove one pair of quotes ("…", '…', “…”) wrapping the whole string. */
export function stripQuotes(s) {
  const t = String(s ?? "").trim();
  const pairs = { '"': '"', "'": "'", "\u201c": "\u201d" };
  return t.length >= 2 && pairs[t[0]] === t[t.length - 1] ? t.slice(1, -1).trim() : t;
}

const sleepMs = (/** @type {number} */ ms, /** @type {AbortSignal | undefined} */ signal) =>
  new Promise((resolve) => {
    if (signal?.aborted) return resolve(undefined);
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve(undefined);
    };
    const timer = setTimeout(done, Math.ceil(ms));
    signal?.addEventListener("abort", done, { once: true });
  });

/**
 * Follow the shared session's event stream until `signal` aborts: reconnects with a backoff (1 s … 15 s) and
 * Last-Event-ID. Returns "stopped" (aborted) or "unsupported" (the platform answered 404). 401/403 throw.
 * `onDown(seconds)` is called once per outage that lasts more than 30 s.
 *
 * @param {{
 *   open: (lastEventId: string | undefined, afterDrop?: boolean, signal?: AbortSignal) => Promise<any>,
 *   onState?: (v: any) => void,
 *   onLive?: (v: any) => void,
 *   onDown?: (secs: number) => void,
 *   onUnsupported?: () => void,
 *   signal?: AbortSignal,
 *   idleMs?: number,
 *   sleep?: (ms: number, signal: AbortSignal | undefined) => Promise<any>,
 * }} opts
 */
export async function followShared({ open, onState, onLive, onDown, onUnsupported, signal, idleMs = 45_000, sleep = sleepMs }) {
  /** @type {string | undefined} */
  let lastId;
  let backoff = 1000;
  /** @type {number | null} */
  let downSince = null;
  let warned = false;
  // A callback's own error ends the follow; it is not a dropped connection.
  const run = (/** @type {() => void} */ f) => {
    try {
      f();
    } catch (err) {
      throw Object.assign(err instanceof Error ? err : new Error(String(err)), { fatal: true });
    }
  };
  // True when the connection before failed, ended under 5 s or went idle.
  let afterDrop = false;
  while (!signal?.aborted) {
    let got = false;
    let failed = true;
    let idle = false;
    /** @type {number | null} */
    let openedAt = null;
    // Each attempt has its own signal: the outer abort ends it, and so does an open that stays silent for idleMs.
    const attempt = new AbortController();
    const onOuter = () => attempt.abort();
    if (signal?.aborted) attempt.abort();
    else signal?.addEventListener("abort", onOuter, { once: true });
    try {
      /** @type {any} */
      let openTimer;
      const opening = Promise.resolve().then(() => open(lastId, afterDrop, attempt.signal));
      opening.catch(() => {});
      const raced = await Promise.race([opening, new Promise((resolve) => { openTimer = setTimeout(() => resolve(null), Math.ceil(idleMs)); })]);
      clearTimeout(openTimer);
      /** @type {any} */
      let res = raced;
      if (raced === null) {
        attempt.abort();
        idle = true;
        res = { status: 0, ok: false, body: null };
      }
      openedAt = Date.now();
      if (res.status === 404) {
        onUnsupported?.();
        return "unsupported";
      }
      if (res.status === 401 || res.status === 403) throw Object.assign(new Error(`the shared session stream refused: HTTP ${res.status}`), { fatal: true, access: true });
      if (res.ok && res.body) {
        let lostAccess = false;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        const parser = createSseParser((ev) => {
          got = true;
          /** @type {any} */
          let v;
          try {
            v = JSON.parse(ev.data);
          } catch {
            return;
          }
          if (ev.event === "end") {
            if (v?.reason === "access") lostAccess = true;
            return;
          }
          if (lostAccess) return;
          if (ev.event === "state") run(() => onState?.(v));
          else if (ev.event === "live") {
            run(() => onLive?.(v));
            if (ev.id) lastId = ev.id;
          }
        });
        const onAbort = () => reader.cancel().catch(() => {});
        signal?.addEventListener("abort", onAbort, { once: true });
        try {
          for (;;) {
            // No bytes at all (keepalive comments count) for idleMs: the connection is cancelled and counted as a drop.
            /** @type {any} */
            let timer;
            const r = await Promise.race([reader.read(), new Promise((resolve) => { timer = setTimeout(() => resolve(null), Math.ceil(idleMs)); })]);
            clearTimeout(timer);
            if (r === null) {
              idle = true;
              reader.cancel().catch(() => {});
              break;
            }
            if (r.done) break;
            parser.feed(decoder.decode(r.value, { stream: true }));
            if (lostAccess) {
              reader.cancel().catch(() => {});
              break;
            }
          }
          if (lostAccess) throw Object.assign(new Error("the shared session stream ended: access lost"), { fatal: true, access: true });
          if (!idle) {
            parser.feed(decoder.decode());
            parser.flush();
            if (lostAccess) throw Object.assign(new Error("the shared session stream ended: access lost"), { fatal: true, access: true });
          }
          failed = false;
        } finally {
          signal?.removeEventListener("abort", onAbort);
        }
      }
    } catch (err) {
      if (/** @type {any} */ (err)?.fatal) throw err;
    } finally {
      signal?.removeEventListener("abort", onOuter);
    }
    if (signal?.aborted) break;
    const lasted = openedAt !== null && Date.now() - openedAt >= 5_000;
    afterDrop = failed || idle || !lasted;
    // A connection that lived under 5 s is a drop, events or not; only a lasting one that delivered ends the outage.
    if (got && lasted && !idle) {
      backoff = 1000;
      downSince = null;
      warned = false;
    }
    downSince ??= Date.now();
    const secs = Math.round((Date.now() - downSince) / 1000);
    if (!warned && secs > 30) {
      warned = true;
      onDown?.(secs);
    }
    await sleep(backoff, signal);
    backoff = Math.min(backoff * 2, 15_000);
  }
  return "stopped";
}

/**
 * Turns the session's events into printed lines, one `print(line)` per line. Keeps what it already showed, so a
 * state event that repeats a turn prints nothing twice.
 *
 * @param {{ c: any, plainText: (s: any) => string, print: (line: string) => void }} opts
 */
export function sharedView({ c, plainText, print }) {
  /** @type {Map<string, string>} */
  const statuses = new Map();
  const announced = new Set();
  // The live text of each turn so far (lines joined with "\n").
  /** @type {Map<string, string>} */
  const liveText = new Map();
  const squash = (/** @type {string} */ x) => x.replace(/\s+/g, " ").trim();
  /** @type {any} */
  let busy = null;
  let revision = 0;
  const final = (/** @type {string} */ s) => s === "done" || s === "failed" || s === "stopped";
  // Joins already shown or known (FOL-688): `<at>|<by>`, so a state that repeats them prints nothing.
  const joins = new Set();
  const joinKey = (/** @type {any} */ m) => `${m.at}|${m.mine ? "me" : ""}`; // by time, not name: a member who renames is not joined again (review)
  const joinLine = (/** @type {any} */ m) => {
    joins.add(joinKey(m));
    print(c.dim(`  ${plainText(m.mine ? "you" : m.by)} joined`));
  };
  const members = (/** @type {any} */ st) => (Array.isArray(st?.members) ? st.members.filter((/** @type {any} */ m) => m && typeof m.at === "string") : []);
  const head = (/** @type {any} */ t) => {
    announced.add(t.id);
    const who = plainText(t.mine ? "you" : t.by);
    if (t.kind === "publish") return print(`  ${c.white(who)} published code`);
    print(`  ${c.white(who)}: ${plainText(String(t.prompt ?? "").split("\n")[0].slice(0, 200))}`);
  };
  const end = (/** @type {any} */ t, /** @type {number} */ before) => {
    if (t.status === "done") {
      print(typeof t.revision === "number" && t.revision > before ? `  ${c.cyan(`→ revision ${t.revision}`)}` : c.dim("  no code changed"));
    } else if (t.status === "failed") print(`${c.red("  failed")}${t.note ? c.dim(` — ${plainText(t.note)}`) : ""}`);
    else print(c.dim("  stopped"));
  };
  const answer = (/** @type {any} */ t, /** @type {number} */ max, /** @type {boolean} */ more) => {
    if (!t.answer) return;
    const lines = String(t.answer).trim().split("\n");
    for (const l of lines.slice(0, max)) print(`    ${plainText(l)}`);
    if (more && lines.length > max) print(c.dim(`    … ${lines.length - max} more lines`));
  };
  return {
    history(/** @type {any} */ st, limit = 10) {
      const all = st.turns ?? [];
      const shown = new Set(all.slice(-limit));
      // Joins since the oldest turn shown go among the turns, in time order; earlier ones are only remembered.
      const since = all.slice(-limit)[0]?.at ?? "";
      const pending = members(st).filter((/** @type {any} */ m) => {
        if (m.at >= since) return true;
        joins.add(joinKey(m));
        return false;
      });
      if (!shown.size && !pending.length) print(c.dim("  no turns yet — type to take the first"));
      let before = 0;
      for (const t of all) {
        while (shown.has(t) && pending.length && pending[0].at <= t.at) joinLine(pending.shift());
        if (shown.has(t)) {
          head(t);
          answer(t, 4, true);
          if (final(t.status)) end(t, before);
          else print(c.dim(t.status === "running" ? "    running…" : "    waits for its turn"));
        }
        if (typeof t.revision === "number") before = Math.max(before, t.revision);
        statuses.set(t.id, t.status);
        if (t.status === "waiting") announced.delete(t.id);
        else announced.add(t.id);
      }
      for (const m of pending) joinLine(m);
      if (!shown.size && pending.length) print(c.dim("  no turns yet — type to take the first"));
      busy = st.busy ?? null;
      revision = Math.max(revision, Number(st.revision) || 0);
    },
    // Record the turns of a state without printing them (all but `except`).
    seed(/** @type {any} */ st, /** @type {string} */ except = "") {
      for (const t of st.turns ?? []) {
        if (t.id === except) continue;
        statuses.set(t.id, t.status);
        if (t.status !== "waiting") announced.add(t.id);
      }
      for (const m of members(st)) joins.add(joinKey(m));
      busy = st.busy ?? null;
      revision = Math.max(revision, Number(st.revision) || 0);
    },
    state(/** @type {any} */ st) {
      let before = revision;
      // Someone joined since the last state (FOL-688): said once. A platform without joins sends none.
      for (const m of members(st)) if (!joins.has(joinKey(m))) joinLine(m);
      // Live text of a turn the session no longer lists is let go.
      const ids = new Set((st.turns ?? []).map((/** @type {any} */ t) => t.id));
      for (const k of [...liveText.keys()]) if (!ids.has(k)) liveText.delete(k);
      for (const t of st.turns ?? []) {
        const old = statuses.get(t.id);
        if (t.status === "waiting" && old === undefined && !t.mine) {
          const by = st.busy?.by ?? busy?.by;
          print(c.dim(`  ${plainText(t.by)} waits for ${by ? `${plainText(by)}'s` : "the running"} turn`));
        }
        if (!announced.has(t.id) && (t.status === "running" || final(t.status))) head(t);
        if (final(t.status) && !final(old ?? "")) {
          // The answer is printed unless the live text already held all of it.
          const live = liveText.get(t.id);
          if (!(live !== undefined && squash(live).includes(squash(String(t.answer ?? ""))))) answer(t, Infinity, false);
          end(t, before);
        }
        if (typeof t.revision === "number") before = Math.max(before, t.revision);
        statuses.set(t.id, t.status);
      }
      busy = st.busy ?? null;
      revision = Math.max(revision, Number(st.revision) || 0);
    },
    live(/** @type {any} */ e) {
      const name = plainText(String(e.title || e.tool || ""));
      if (e.kind === "text") {
        const text = String(e.text ?? "");
        liveText.set(e.turn, liveText.has(e.turn) ? `${liveText.get(e.turn)}\n${text}` : text);
        for (const l of text.split("\n")) print(`    ${plainText(l)}`);
      } else if (e.kind === "tool") print(`    ${c.grey("⏺")} ${c.grey(name)}`);
      else if (e.kind === "tool_end" && e.ok === false) print(`    ${c.red("✗")} ${c.grey(name)}`);
    },
    queued(/** @type {any} */ a, /** @type {any} */ freshState = undefined) {
      if (typeof a?.held === "string" && a.held) {
        print(c.dim(`  waits — ${plainText(a.held)}`));
        return;
      }
      const by = a?.by ?? freshState?.busy?.by;
      print(c.dim(by ? `  waits for ${plainText(by)}'s turn` : "  waits for the current turn"));
    },
  };
}

/**
 * What changed between two states of a shared session, as one short line each, for a koder window that is NOT
 * inside it (FOL-688): someone joined, someone started a turn, a turn ended (and the revision it made), someone
 * published code. Only what others did: the reader's own is never news. No answer, tool line or file: the session
 * itself shows those to whoever opens it.
 *
 * @param {any} before
 * @param {any} after
 * @param {(s: any) => string} plainText
 * @returns {string[]}
 */
export function sharedNotices(before, after, plainText) {
  /** @type {string[]} */
  const out = [];
  const final = (/** @type {string} */ x) => x === "done" || x === "failed" || x === "stopped";
  const key = (/** @type {any} */ m) => `${m?.at}|${m?.mine ? "me" : ""}`;
  const had = new Set((Array.isArray(before?.members) ? before.members : []).map(key));
  for (const m of Array.isArray(after?.members) ? after.members : []) {
    if (m && !m.mine && !had.has(key(m))) out.push(`${plainText(m.by)} joined`);
  }
  /** @type {Map<string, string>} */
  const was = new Map((Array.isArray(before?.turns) ? before.turns : []).map((/** @type {any} */ t) => [t.id, t.status]));
  for (const t of Array.isArray(after?.turns) ? after.turns : []) {
    if (!t || t.mine) continue;
    const old = was.get(t.id);
    const who = plainText(t.by);
    if (t.kind === "publish") {
      if (old === undefined) out.push(`${who} published code${typeof t.revision === "number" ? ` → revision ${t.revision}` : ""}`);
      continue;
    }
    if (t.status === "running" && old !== "running") out.push(`${who} started a turn: ${plainText(String(t.prompt ?? "").split("\n")[0].slice(0, 80))}`);
    if (final(t.status) && !final(old ?? "")) {
      if (t.status === "done") out.push(typeof t.revision === "number" ? `${who}'s turn ended → revision ${t.revision}` : `${who}'s turn ended, no code changed`);
      else out.push(`${who}'s turn ${t.status === "failed" ? "failed" : "was stopped"}`);
    }
  }
  return out;
}

/** One turn as a line or two: who, what they asked, how it ended. */
export function turnLines(t, c, plainText) {
  const when = String(t.at ?? "").slice(0, 16).replace("T", " ");
  const status = t.status === "running" ? c.amber("running") : t.status === "done" ? c.green("done") : t.status === "stopped" ? c.dim("stopped") : c.red(t.status);
  const rev = t.revision !== null && t.revision !== undefined ? c.cyan(` → revision ${t.revision}`) : "";
  const head = t.kind === "publish"
    ? `  ${c.white(plainText(t.by))}${t.mine ? c.dim(" (you)") : ""} ${c.dim(`published code · ${when}`)}${rev}`
    : `  ${c.white(plainText(t.by))}${t.mine ? c.dim(" (you)") : ""} ${c.dim(`· ${when} ·`)} ${status}${rev}`;
  const out = [head];
  if (t.prompt) out.push(`    ${c.grey("asked:")} ${plainText(String(t.prompt).split("\n")[0].slice(0, 300))}`);
  if (t.answer) {
    const lines = String(t.answer).trim().split("\n");
    out.push(...lines.slice(0, 12).map((l) => `    ${plainText(l)}`));
    if (lines.length > 12) out.push(`    ${c.dim(`… ${lines.length - 12} more lines (--json shows all)`)}`);
  }
  if (t.note) out.push(`    ${c.dim(plainText(t.note))}`);
  return out;
}

/**
 * `foldrun sessions shared …`. `d` carries what commands.mjs owns: the platform address and project, its HTTP
 * helpers, the folder packer and the colours.
 */
export async function sharedCmd(args, flags, d) {
  const { url, ws, remoteCall, remoteBytes, packFolder, pushPacked, c, plainText } = d;
  const base = `/v1/projects/${encodeURIComponent(ws)}/shared-agent`;
  // Every line that names the session names its team too when it is known (FOL-689): `acme/desk`, not `desk`.
  const label = typeof d.team === "string" && d.team ? `${d.team}/${ws}` : ws;
  const verb = args[0] ?? "show";
  const show = (state, limit = 10) => {
    console.log(`\n  ${c.bold(`shared session of ${plainText(label)}`)} ${c.dim(state.revision > 0 ? `· code at revision ${state.revision}` : "· no code yet")}`);
    if (state.busy) console.log(`  ${c.amber("●")} ${plainText(state.busy.by)}${state.busy.mine ? " (you)" : ""} ${c.dim(`is running a turn since ${String(state.busy.since).slice(11, 16)}`)}`);
    // Who has joined it (FOL-688), first first.
    const joined = Array.isArray(state.members) ? state.members : [];
    if (joined.length) console.log(`  ${c.dim(`joined: ${joined.map((m) => plainText(m.mine ? "you" : m.by)).join(", ")}`)}`);
    const turns = (state.turns ?? []).slice(-limit);
    if (!turns.length) console.log(`\n  ${c.dim(ownText`no turns yet — foldrun sessions shared send "…" takes the first`)}`);
    for (const t of turns) {
      console.log();
      for (const l of turnLines(t, c, plainText)) console.log(l);
    }
    console.log(`\n  ${c.dim("send \"…\" takes a turn · watch follows live · pull/publish move the code")}\n`);
  };
  const timeoutMs = Number(flags.timeout) > 0 ? Math.ceil(Number(flags.timeout) * 1000) : 60 * 60_000;
  // Follows the stream until `onState` aborts, SIGINT or the timeout. Returns "ended" | "unsupported" | "interrupted" | "timeout".
  const follow = async (onState, onLive, ac, quiet, hasTimeout) => {
    let why = "ended";
    const onSig = () => {
      why = "interrupted";
      ac.abort();
    };
    process.once("SIGINT", onSig);
    const timer = hasTimeout || verb === "send" ? setTimeout(() => {
      why = "timeout";
      ac.abort();
    }, timeoutMs) : null;
    try {
      const r = await followShared({
        open: (id, afterDrop, sig) => d.openStream(`${base}/stream`, id, sig ?? ac.signal, afterDrop),
        onState,
        onLive,
        onDown: (secs) => { if (!quiet) console.log(c.dim(`  no connection for ${secs}s — still trying`)); },
        signal: ac.signal,
      });
      return r === "unsupported" ? r : why;
    } catch (err) {
      if (/** @type {any} */ (err)?.moved) {
        console.log(`  ${c.red("✗")} ${plainText(err.message)}`);
        return "access";
      }
      if (/** @type {any} */ (err)?.access) {
        console.log(`  ${c.red("✗")} you no longer have access to the shared session of ${plainText(label)}`);
        return "access";
      }
      throw err;
    } finally {
      process.removeListener("SIGINT", onSig);
      if (timer) clearTimeout(timer);
    }
  };
  // Reading it is a look (FOL-688): "since you last looked" starts again from here, in koder and the dashboard too.
  // Best effort: a platform without the route, or a refusal, changes nothing here.
  const look = () => remoteCall(url, { ...flags, quiet: true }, `${base}/seen`, { method: "POST", body: "{}" }).catch(() => {});
  if (verb === "all") {
    // Every shared session this person can reach, in every team they are in, the most recently active first, with
    // what others did since they last looked (GET /v1/me/shared).
    const got = await remoteCall(url, flags, "/v1/me/shared");
    const rows = Array.isArray(got?.sessions) ? got.sessions : [];
    if (flags.json === true) {
      console.log(JSON.stringify(rows, null, 2));
      return 0;
    }
    if (!rows.length) {
      console.log(`\n  ${c.dim(ownText`no shared session you can reach yet — \`foldrun sessions shared send "…"\` starts this project's; \`foldrun sessions join <organization>/<project>\` joins one you were sent`)}\n`);
      return 0;
    }
    console.log();
    for (const r of rows) {
      const what = r.busy
        ? `${r.busy.mine ? "your" : `${plainText(r.busy.by)}'s`} turn is running`
        : Number(r.unseen) > 0
          ? `${r.unseen} new since you last looked${Array.isArray(r.unseenBy) && r.unseenBy.length ? ` from ${r.unseenBy.map(plainText).join(", ")}` : ""}`
          : r.lastAt
            ? `last active ${String(r.lastAt).slice(0, 16).replace("T", " ")}`
            : "nothing yet";
      const rev = r.revision > 0 ? ` · revision ${r.revision}` : "";
      console.log(`  ${c.bold(`${plainText(r.organization ?? r.team)}/${plainText(r.project)}`)}${r.current ? c.dim(" (this organization)") : ""} ${c.dim(`— ${what}${rev}`)}`);
    }
    console.log(`\n  ${c.dim(ownText`open one: foldrun sessions join <organization>/<project>, or /sessions shared in ${agentName()}`)}\n`);
    return 0;
  }
  if (verb === "show" || verb === "ls" || verb === "history") {
    const state = await remoteCall(url, flags, `${base}?limit=${Number(flags.limit) || 20}`);
    await look();
    if (flags.json === true) {
      console.log(JSON.stringify(state, null, 2));
      return 0;
    }
    show(state, Number(flags.limit) || 10);
    return 0;
  }
  if (verb === "watch") {
    if (typeof d.openStream !== "function") throw new Error("this platform has no live stream yet — `foldrun sessions shared` shows the history");
    const view = sharedView({ c, plainText, print: console.log });
    let first = true;
    console.log();
    let lookedAt = 0;
    const r = await follow((st) => {
      if (first) view.history(st);
      else view.state(st);
      first = false;
      // Watching is looking: at most once a minute (FOL-688).
      if (Date.now() - lookedAt >= 60_000) {
        lookedAt = Date.now();
        void look();
      }
    }, (e) => view.live(e), new AbortController(), false, Number(flags.timeout) > 0);
    if (r === "access") return 1;
    if (r === "unsupported") throw new Error("this platform has no live stream yet — `foldrun sessions shared` shows the history");
    console.log();
    return 0;
  }
  if (verb === "send") {
    const prompt = stripQuotes(args.slice(1).join(" "));
    if (!prompt) throw new Error('`foldrun sessions shared send "what to do"`');
    // The turn runs the project's coder agent: added the way koder adds it when the project has none (asked first).
    if (typeof d.ensureCoder === "function") await d.ensureCoder(ws);
    // What the session holds before this turn: the baseline for "→ revision n" and who is busy.
    /** @type {any} */
    let before = {};
    try {
      before = (await remoteCall(url, flags, `${base}?limit=20`)) ?? {};
    } catch {
      // an older platform, or any error: the send goes on without a seed
    }
    const request = crypto.randomUUID();
    /** @type {any} */
    let started;
    try {
      started = await remoteCall(url, flags, base, { method: "POST", body: JSON.stringify({ prompt, request }), headers: { "idempotency-key": request } });
    } catch (err) {
      if (/** @type {any} */ (err)?.code === "not_started" || /** @type {any} */ (err)?.body?.code === "not_started") throw new Error("the turn could not start — send it again");
      throw err;
    }
    const json = flags.json === true;
    if (json && flags.wait !== true && flags["no-wait"] === true) {
      console.log(JSON.stringify(started, null, 2));
      return 0;
    }
    const view = sharedView({ c, plainText, print: json ? () => {} : console.log });
    if (!json) console.log(`\n  ${c.dim(`→ shared session of ${plainText(label)}`)}`);
    view.seed(before);
    if (started.queued) {
      /** @type {any} */
      let fresh;
      if (!started.by && !started.held) fresh = await remoteCall(url, flags, `${base}?limit=20`).catch(() => undefined);
      view.queued(started, fresh);
    }
    if (flags["no-wait"] === true) {
      console.log(`  ${c.dim(ownText`turn ${started.turn} · foldrun sessions shared shows how it ended`)}\n`);
      return 0;
    }
    if (typeof d.openStream === "function") {
      /** @type {any} */
      let last = null;
      const ac = new AbortController();
      const r = await follow((st) => {
        view.state(st);
        const t = (st.turns ?? []).find((/** @type {any} */ x) => x.id === started.turn);
        if (t && ["done", "failed", "stopped"].includes(t.status)) {
          last = t;
          ac.abort();
        }
      }, (e) => view.live(e), ac, json, true);
      if (r === "access") return 1;
      if (r !== "unsupported") {
        if (last) {
          if (json) console.log(JSON.stringify(last, null, 2));
          else console.log();
          return last.status === "done" ? 0 : 1;
        }
        console.log(c.dim(r === "timeout" ? ownText`  still running — foldrun sessions shared shows how it ends` : "  stopped watching — the turn goes on") + "\n");
        return 0;
      }
    }
    // An older platform: the history read every few seconds.
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      await new Promise((r) => setTimeout(r, 4_000));
      const g = d.openStream?.identityGone?.();
      if (g) {
        console.log(`  ${c.red("✗")} ${plainText(g)}`);
        return 1;
      }
      const state = await remoteCall(url, flags, `${base}?limit=20`);
      const t = (state.turns ?? []).find((x) => x.id === started.turn);
      if (t && t.status !== "running" && t.status !== "waiting") {
        if (json) console.log(JSON.stringify(t, null, 2));
        else {
          console.log();
          for (const l of turnLines(t, c, plainText)) console.log(l);
          console.log();
        }
        return t.status === "done" ? 0 : 1;
      }
      if (Date.now() > deadline) {
        console.log(`  ${c.dim(ownText`still running — foldrun sessions shared shows how it ends`)}\n`);
        return 0;
      }
    }
  }
  if (verb === "pull") {
    const dir = path.resolve(args[1] ?? `${ws}-shared`);
    const known = readPulls()[dir];
    if (fs.existsSync(dir) && fs.readdirSync(dir).length && !known && flags.force !== true) {
      throw new Error(`${dir} is not empty and was not pulled here before — pick an empty folder, or --force to write over it`);
    }
    const { bytes, headers } = await remoteBytes(url, flags, `${base}/revision`, "the shared code");
    const revision = Number(headers?.get?.("x-foldrun-revision") ?? NaN);
    const { unpackSnapshot } = await import("@foldrun/core/snapshot-archive");
    const { entries } = unpackSnapshot(Buffer.from(bytes));
    // A pulled folder is the shared code exactly: a file the revision no longer has goes, only among files a pull wrote.
    // What the last pull wrote here, path → sha256 (an older record listed paths only).
    /** @type {Record<string, string | null>} */
    const wrote = Array.isArray(known?.files) ? Object.fromEntries(known.files.map((/** @type {string} */ p) => [p, null])) : { ...(known?.files ?? {}) };
    const at = (/** @type {string} */ p) => path.join(dir, ...p.split("/"));
    const sha = (/** @type {Buffer} */ b) => crypto.createHash("sha256").update(b).digest("hex");
    // A file the last pull wrote and that was changed here since is not written over without --force.
    const edited = Object.entries(wrote).filter(([p, h]) => h && fs.existsSync(at(p)) && fs.statSync(at(p)).isFile() && sha(fs.readFileSync(at(p))) !== h).map(([p]) => p);
    if (edited.length && flags.force !== true) {
      throw new Error(`changed here since the last pull: ${edited.slice(0, 5).join(", ")}${edited.length > 5 ? ` and ${edited.length - 5} more` : ""} — publish them first, or --force to take the shared code over them`);
    }
    const next = new Set(entries.map((e) => e.path));
    // What the revision no longer has goes first (only files a pull wrote), and folders that empties.
    for (const gone of Object.keys(wrote)) {
      if (next.has(gone)) continue;
      fs.rmSync(at(gone), { force: true });
      for (let d = path.dirname(at(gone)); d.startsWith(dir + path.sep); d = path.dirname(d)) {
        try {
          fs.rmdirSync(d);
        } catch {
          break;
        }
      }
    }
    fs.mkdirSync(dir, { recursive: true });
    /** @type {Record<string, string>} */
    const written = {};
    for (const e of entries) {
      const to = at(e.path);
      if (!to.startsWith(dir + path.sep)) continue;
      // A folder of the last revision that is now a file: it is empty once its files went above.
      if (fs.existsSync(to) && fs.statSync(to).isDirectory()) fs.rmdirSync(to);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.writeFileSync(to, e.content, { mode: e.mode });
      fs.chmodSync(to, e.mode);
      written[e.path] = sha(e.content);
    }
    // publish sends what git would commit (the same packer as foldrun code): a folder outside any repository gets one.
    if (spawnSync("git", ["-C", dir, "rev-parse", "--is-inside-work-tree"], { stdio: "ignore" }).status !== 0) spawnSync("git", ["-C", dir, "init", "-q"], { stdio: "ignore" });
    rememberPull(dir, { workspace: ws, url, revision: Number.isFinite(revision) ? revision : null, files: written });
    console.log(`\n  ${c.green("✓")} revision ${Number.isFinite(revision) ? revision : "?"} of ${plainText(ws)}'s shared code → ${plainText(dir)} ${c.dim(`(${entries.length} files)`)}`);
    console.log(`  ${c.dim(ownText`change it, then foldrun sessions shared publish ${args[1] ?? `${ws}-shared`} — it becomes the next revision if nobody moved the code first`)}\n`);
    return 0;
  }
  if (verb === "publish") {
    const dir = path.resolve(args[1] ?? ".");
    const known = readPulls()[dir];
    const baseRev = flags.base !== undefined ? Number(flags.base) : known?.workspace === ws ? known.revision : null;
    if (!Number.isInteger(baseRev)) throw new Error(`which revision is ${dir} based on? pull it first (foldrun sessions shared pull), or say --base <n>`);
    const { packed } = await packFolder(dir);
    const snap = await pushPacked(url, flags, ws, packed);
    const note = typeof flags.note === "string" ? flags.note : undefined;
    const r = await remoteCall(url, flags, `${base}/revision`, { method: "POST", body: JSON.stringify({ snapshot: String(snap.snapshotId), base: baseRev, ...(note ? { note } : {}) }) });
    // What this folder now holds is that revision: the next pull compares against what was published.
    if (r.published || r.revision === baseRev) {
      const { unpackSnapshot } = await import("@foldrun/core/snapshot-archive");
      const files = Object.fromEntries(unpackSnapshot(Buffer.from(packed.archive)).entries.map((e) => [e.path, crypto.createHash("sha256").update(e.content).digest("hex")]));
      rememberPull(dir, { workspace: ws, url, revision: r.revision, files });
    }
    console.log(r.published
      ? `\n  ${c.green("✓")} published ${plainText(dir)} as revision ${r.revision} of ${plainText(ws)}'s shared code — the next turn works on it\n`
      : `\n  ${c.dim(`nothing new: the shared code is already this (revision ${r.revision})`)}\n`);
    return 0;
  }
  if (verb === "stop") {
    const turn = args[1] ? String(args[1]) : "";
    const r = await remoteCall(url, flags, `${base}/stop`, { method: "POST", body: JSON.stringify(turn ? { turn } : {}) });
    console.log(turn ? `\n  ${c.green("✓")} took back turn ${plainText(turn)}\n` : `\n  ${c.green("✓")} stopped · the code stays at revision ${r.revision}\n`);
    return 0;
  }
  throw new Error(`\`foldrun sessions shared\` takes send, watch, pull, publish or stop — not "${verb}"`);
}

/**
 * `foldrun sessions share <email>`: let a person into the project's shared session. Someone not in the account is
 * invited as an editor of this project (mailed); a member without this project is given it; then the join line.
 */
export async function shareCmd(args, flags, d) {
  const { url, ws, remoteCall, c, plainText } = d;
  const email = String(args[0] ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("`foldrun sessions share <email>` — the address of the person to let in");
  const me = await remoteCall(url, flags, "/v1/me");
  const account = String(me?.organization ?? me?.account ?? "");
  let said = "";
  try {
    const { members = [] } = await remoteCall(url, flags, "/v1/organization");
    const m = members.find((x) => String(x.email).toLowerCase() === email.toLowerCase());
    const projects = m?.projects ?? m?.workspaces;
    if (!m) {
      const r = await remoteCall(url, flags, "/v1/organization", { method: "POST", body: JSON.stringify({ email, role: "editor", projects: [ws] }) });
      said = r.sent === false ? `invited ${email} as an editor of ${ws} — the mail did not go (${r.sendError ?? "no mail"}); the join line below takes the invite too` : `invited ${email} as an editor of ${ws} (mailed)`;
    } else if (Array.isArray(projects) && !projects.includes(ws)) {
      await remoteCall(url, flags, `/v1/organization/members/${encodeURIComponent(m.id)}`, { method: "PATCH", body: JSON.stringify({ projects: [...projects, ws] }) });
      said = `${email} can now open ${ws}${m.role === "viewer" ? ` — as a viewer: they read the session; \`foldrun organization role ${email} editor\` (an admin) lets them take turns` : ""}`;
    } else {
      said = `${email} is already in ${ws}${m.role === "viewer" ? ` as a viewer (reads only) — \`foldrun organization role ${email} editor\` (an admin) lets them take turns` : ""}`;
    }
  } catch (err) {
    const status = /** @type {any} */ (err)?.status;
    if (status !== 401 && status !== 403) throw err;
    said = `you cannot invite people in this organization — an admin runs \`foldrun sessions share ${email}\` (or \`foldrun organization invite ${email} --projects ${ws}\`)`;
  }
  const line = joinLine(account, ws);
  if (flags.json === true) {
    console.log(JSON.stringify({ email, account, project: ws, join: line, said }, null, 2));
    return 0;
  }
  console.log(`\n  ${c.green("✓")} ${plainText(said)}`);
  console.log(`\n  send them this to paste:\n\n    ${c.bold(line)}\n`);
  console.log(`  ${c.dim(`in ${agentName()}: /sessions join ` + `${account}/${ws}` + " · they see every turn and answer in this session; their own sessions stay theirs")}\n`);
  return 0;
}

/**
 * `foldrun sessions join <account>/<project>`: take the invite waiting for this person to that account (if one
 * is), then open the shared session. A machine signed in to another account is told how to switch.
 */
export async function joinCmd(args, flags, d) {
  const { url, remoteCall, c, plainText } = d;
  const code = parseJoinCode(args.join(" "));
  if (!code) throw new Error("`foldrun sessions join <organization>/<project>` — the line `foldrun sessions share` printed");
  const { invites = [] } = await remoteCall(url, flags, "/v1/me/invites").catch(() => ({ invites: [] }));
  const waiting = invites.find((i) => (i.organization ?? i.account) === code.account);
  if (waiting) {
    await remoteCall(url, flags, `/v1/me/invites/${encodeURIComponent(waiting.id)}`, { method: "POST", body: JSON.stringify({ action: "join" }) });
    console.log(`\n  ${c.green("✓")} joined ${plainText(code.account)} as ${waiting.role}`);
  }
  // Another team than this machine's sign-in: a sign-in there from this one (FOL-689), kept beside it — no second
  // login, and the person's own team stays the one every other command uses.
  let use = flags;
  if (typeof d.teamFlags === "function") use = await d.teamFlags(code.account, flags);
  else {
    const me = await remoteCall(url, flags, "/v1/me");
    if (String(me?.organization ?? me?.account ?? "") !== code.account) {
      console.log(`\n  ${c.amber("!")} this machine is signed in to ${plainText(String(me?.organization ?? me?.account ?? "another organization"))} — run ${c.bold(ownText`foldrun login`)} and pick ${plainText(code.account)}, then paste the join line again\n`);
      return 1;
    }
  }
  try {
    rememberJoined({ url, account: code.account, project: code.project, profile: typeof use.profile === "string" ? use.profile : null });
  } catch {}
  if (typeof d.onJoined === "function") {
    await d.onJoined(code, use);
    return 0;
  }
  return sharedCmd(["show"], use, { ...d, ...(use !== flags && typeof d.depsFor === "function" ? d.depsFor(use) : {}), ws: code.project, team: code.account });
}
