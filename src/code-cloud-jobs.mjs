import { usd as fmtUsd } from "./money.mjs";
import { agentsOf, agentCount, perAgentLimit } from "./api-shapes.mjs";
// Cloud jobs (FOL-382, owner 26 Nov 2026): the agent on this computer starts
// work on the foldrun platform, each job in its own cloud sandbox, and goes on
// working while they run — "it should be dynamic as cloud can handle multiple
// pods". A call starts its jobs and answers at once with their run ids; each
// one's result reaches the agent as it finishes (between its tool calls, the
// way a message the person sends into the turn does), or when it asks with
// `wait: true`. The pure parts live here, so they are tested without a turn.

/**
 * The most jobs one call starts. Not the platform's limit — its room is: a run
 * past the account's compute pool waits for room and starts in turn, never
 * refused (pod-room.ts, FOL-100). This only stops a model that loops from
 * starting hundreds in one call; another call starts more.
 */
export const CLOUD_JOBS_CEILING = 16;
/** One task's longest text. */
export const CLOUD_TASK_CHARS = 20_000;
/** How long `wait: true` holds the turn before it answers "still running", so the person's messages are read. */
export const CLOUD_WAIT_MS = 5 * 60_000;
/** What one delivery of results may hold: the engine keeps 20,000 characters of a block, so this stays under it. */
const NEWS_CHARS = 18_000;

/** How long a job may stay unseen (no good read of its run) before it is delivered as "unknown": 30 minutes. */
export const CLOUD_SIGHT_BUDGET_MS = 30 * 60_000;

/** The platform's five run statuses; any other string is not a verdict about the run. */
export const CLOUD_RUN_STATUSES = ["queued", "running", "awaiting-approval", "completed", "failed"];

/**
 * Whether `body` is the platform's record (or wait summary) of run `id`: an object with one of the five statuses
 * and an `id` or `runId` that is the requested run (FOL-564). `{"status":"unavailable"}` or another run's record is not.
 * @param {any} body @param {string} id
 */
export function isCloudRunRecord(body, id) {
  if (!body || typeof body !== "object" || !CLOUD_RUN_STATUSES.includes(body.status)) return false;
  const named = [body.id, body.runId].filter((x) => x !== undefined && x !== null);
  return named.length > 0 && named.every((x) => String(x) === String(id));
}

/** `o` without `keys`. @param {any} o @param {string[]} keys */
const withoutKeys = (o, keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

/**
 * A run record made from the wait response alone, for when the detail read failed after the platform said the run
 * ended. `result` and `costUsd` sit at the top of the wait response, not in steps, so they are carried as one
 * step; `detailUnavailable` tells the patch step that nothing is known about the folder's changes.
 * @param {any} summary @param {string} id
 */
export function cloudSummaryRun(summary, id) {
  const steps = agentsOf(summary);
  // A full record (steps that carry their own result or cost) is left as it is.
  if (steps.some((/** @type {any} */ x) => x && (x.result !== undefined || x.costUsd !== undefined))) return summary;
  const cost = Number(summary.costUsd);
  return {
    ...withoutKeys(summary, ["steps"]),
    id,
    agents: [...steps, { agent: null, result: typeof summary.result === "string" ? summary.result : "", costUsd: Number.isFinite(cost) ? cost : 0 }],
    detailUnavailable: true,
  };
}

/**
 * Whether a failed read of a run is worth trying again (FOL-564). Only the platform's own verdict about the run
 * ends a job; losing sight of it says nothing about the run. A sign-in refusal (401/403), a 404 (the run is gone)
 * or any other 4xx the platform means is final; a network error, a timeout (no status), 408, 429 and every 5xx retry.
 * @param {any} err
 * @returns {{ retry: boolean, why: string }}
 */
export function cloudReadDecision(err) {
  // The platform answered and did nothing (an API-version refusal): final, whatever its status says.
  if (err?.definite === true) return { retry: false, why: "the platform refused the request" };
  const status = Number(err?.status);
  if (!Number.isFinite(status) || status <= 0) return { retry: true, why: "no answer" };
  if (status === 401 || status === 403) return { retry: false, why: "sign-in refused" };
  if (status === 404) return { retry: false, why: "the run is gone" };
  if (status === 408 || status === 429 || status >= 500) return { retry: true, why: `HTTP ${status}` };
  return { retry: false, why: `HTTP ${status}` };
}

/** The wait before the n-th retry (1-based): 2 s growing to 30 s; `base` is settable so tests need not sleep. */
export function cloudReadDelayMs(/** @type {number} */ n, base = 2000) {
  return Math.min(30_000, base * 2 ** Math.max(0, n - 1));
}

/**
 * The note of a job whose run could not be seen any more. The run is NOT stopped.
 * @param {string} id @param {string} ws @param {string} why
 */
export function cloudUnseenNote(id, ws, why) {
  return `Lost sight of this run (${why}). That says nothing about the run: it may still be running, and it was NOT stopped. \`foldrun runs ${id} --to ${ws}\` shows what it is doing; \`foldrun stop ${id} --to ${ws}\` stops it if the person wants that. Do not start it again unless the person asks.`;
}

/** The most repositories one job takes beside its own (FOL-566). */
export const CLOUD_WITH_CEILING = 8;

/** A path as cloud_jobs takes one: plain text, not empty; "" when it is not one. @param {unknown} p */
const pathOf = (p) => (typeof p === "string" && p.trim() && !/[\x00-\x1f\x7f-\x9f]/.test(p) ? p.trim() : "");

/**
 * A `with` list as cloud_jobs takes one (FOL-566): the repositories inside this folder a job gets beside its own.
 * @param {unknown} w @returns {{ with: string[] } | { problem: string }}
 */
function withOf(w) {
  if (!Array.isArray(w) || !w.length) return { problem: "with is a list of repositories inside this folder, relative to it (e.g. [\"foldrun-core\"]), each copied beside the job's own" };
  if (w.length > CLOUD_WITH_CEILING) return { problem: `with names at most ${CLOUD_WITH_CEILING} repositories` };
  const list = w.map(pathOf);
  if (list.some((x) => !x)) return { problem: "each entry of with is a folder inside this one, relative to it, plain text (e.g. \"foldrun-core\")" };
  return { with: list };
}

/**
 * The tasks a cloud_jobs call names, or why they cannot be run. A task is its instruction, or (FOL-566)
 * `{ task, path?, with? }`: the instruction with the repository it works in and the ones it takes beside it.
 * `places` is each task's own path and with, as written (not yet the call's defaults).
 * @param {unknown} input
 * @returns {{ tasks: string[], places: Array<{ path?: unknown, with?: unknown }>, error?: undefined } | { error: string, tasks?: undefined, places?: undefined }}
 */
export function cloudTasks(input) {
  const raw = /** @type {{ tasks?: unknown }} */ (input ?? {}).tasks;
  const items = Array.isArray(raw) ? raw : [];
  /** @type {Array<{ path?: unknown, with?: unknown }>} */
  const places = [];
  const tasks = [];
  for (const t of items) {
    if (t && typeof t === "object" && !Array.isArray(t)) {
      const o = /** @type {Record<string, unknown>} */ (t);
      const odd = Object.keys(o).filter((k) => k !== "task" && k !== "path" && k !== "with");
      if (odd.length) return { error: `a task is its instruction, or { task, path, with } — not ${odd.map((k) => JSON.stringify(k)).join(", ")}` };
      tasks.push(typeof o.task === "string" ? o.task.trim() : "");
      places.push({ ...(o.path !== undefined ? { path: o.path } : {}), ...(o.with !== undefined ? { with: o.with } : {}) });
    } else {
      tasks.push(typeof t === "string" ? t.trim() : "");
      places.push({});
    }
  }
  if (!tasks.length || tasks.some((t) => !t)) return { error: "cloud_jobs needs tasks: a list of instructions, none empty" };
  if (tasks.length > CLOUD_JOBS_CEILING) return { error: `one cloud_jobs call starts at most ${CLOUD_JOBS_CEILING} jobs (a guard against a runaway loop, not the platform's limit): start these ${CLOUD_JOBS_CEILING} now and the rest with another call` };
  if (tasks.some((t) => t.length > CLOUD_TASK_CHARS)) return { error: `each task must be under ${CLOUD_TASK_CHARS} characters` };
  return { tasks, places };
}

/**
 * A cloud_jobs call, read strictly: a batch to start (with the folder, or as
 * one of the project's agents without it), or a wait for the ones running.
 * `places` (FOL-566): each task's repository and the ones beside it, the call's
 * path and with filled in where the task names none; there only when a task
 * names its own or the call has with, else `path` is every task's as before.
 * @param {unknown} input
 * @param {{ agents: string[], own: string } | null} cloud the project's agents, for a job without the folder
 * @returns {{ problem: string } | { wait: true } | { folder: boolean, tasks: string[], agent: string | null, description: string, path?: string, places?: Array<{ path?: string, with?: string[] }>, detach?: true }}
 */
export function cloudJobsInput(input, cloud) {
  const i = /** @type {any} */ (input && typeof input === "object" ? input : {});
  if (i.wait !== undefined) {
    if (i.wait !== true) return { problem: "wait is true or left out" };
    if (i.detach !== undefined) return { problem: "wait: true goes alone — detach belongs to the call that starts jobs" };
    if (i.tasks !== undefined) return { problem: "wait: true goes alone — it collects the jobs already started; start new ones in a call of their own" };
    return { wait: true };
  }
  // FOL-648: a detached job is not stopped when the turn ends.
  if (i.detach !== undefined && typeof i.detach !== "boolean") return { problem: "detach must be true or false (true: the jobs keep running after this turn ends; false or left out: they stop with it)" };
  const detach = i.detach === true ? { detach: /** @type {const} */ (true) } : {};
  if (i.folder !== undefined && typeof i.folder !== "boolean") return { problem: "folder must be true or false (true: a copy of the folder goes; false: only the task)" };
  // FOL-351: a repository inside the folder, by its path relative to the folder. Where it leads is checked
  // against the disk where the job starts (cloudJobRepo); here only its shape.
  if (i.path !== undefined) {
    if (i.folder === false) return { problem: "path goes with folder: true — it names the repository inside this folder whose copy a job gets" };
    if (typeof i.path !== "string" || !i.path.trim()) return { problem: "path is a folder inside this one, relative to it, e.g. \"repo-b\"" };
    if (/[\x00-\x1f\x7f-\x9f]/.test(i.path)) return { problem: "path holds a control character" };
  }
  // FOL-566: repositories a job gets beside its own, for every task of the call that does not name its own.
  /** @type {string[] | undefined} */
  let callWith;
  if (i.with !== undefined) {
    if (i.folder === false) return { problem: "with goes with folder: true — it names repositories inside this folder copied beside the job's own" };
    const w = withOf(i.with);
    if ("problem" in w) return { problem: w.problem };
    callWith = w.with;
  }
  const t = cloudTasks(i);
  if (!t.tasks) return { problem: t.error ?? "no tasks" };
  const description = String(i.description ?? "").replace(/[\x00-\x1f\x7f-\x9f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  const own = t.places.some((p) => p.path !== undefined || p.with !== undefined);
  if (i.folder !== false) {
    if (!own && !callWith) return { folder: true, tasks: t.tasks, agent: null, description, ...(i.path !== undefined ? { path: String(i.path).trim() } : {}), ...detach };
    /** @type {Array<{ path?: string, with?: string[] }>} */
    const places = [];
    for (const [k, p] of t.places.entries()) {
      /** @type {{ path?: string, with?: string[] }} */
      const place = {};
      if (p.path !== undefined) {
        const got = pathOf(p.path);
        if (!got) return { problem: `task ${k + 1}: path is a folder inside this one, relative to it, plain text (e.g. "repo-b")` };
        place.path = got;
      } else if (i.path !== undefined) place.path = String(i.path).trim();
      // An empty list on a task: none beside it, whatever the call says (Codex).
      if (Array.isArray(p.with) && !p.with.length) {
        /* none */
      } else if (p.with !== undefined) {
        const w = withOf(p.with);
        if ("problem" in w) return { problem: `task ${k + 1}: ${w.problem}` };
        place.with = w.with;
      } else if (callWith) place.with = callWith;
      places.push(place);
    }
    return { folder: true, tasks: t.tasks, agent: null, description, ...(i.path !== undefined ? { path: String(i.path).trim() } : {}), places, ...detach };
  }
  if (own) return { problem: "a task's own path or with goes with folder: true — a job without the folder is sent no repository" };
  if (!cloud) return { problem: "folder: false runs the job as one of the project's agents, and the project has none yet" };
  // Shown whole before it leaves, so plain text only (Codex, FOL-258).
  if (t.tasks.some((x) => /[\x00-\x08\x0b-\x1f\x7f-\x9f]/.test(x))) return { problem: "each task is plain text only (one holds a control character)" };
  const agent = i.agent === undefined ? cloud.own : i.agent;
  if (typeof agent !== "string" || !cloud.agents.includes(agent)) return { problem: `agent: one of ${cloud.agents.join(", ")}` };
  return { folder: false, tasks: t.tasks, agent, description, ...detach };
}

/**
 * The account's room on the platform as GET /v1/organization/usage/compute
 * answers it, in a line for the agent: what is held and by how many steps,
 * what waits, and that more wait their turn rather than fail. "" when it
 * could not be read.
 * @param {any} d
 */
export function cloudRoomText(d) {
  if (!d || typeof d !== "object") return "";
  const pool = d.compute ?? {};
  const used = d.inUse ?? {};
  const steps = agentCount(used);
  const vcpu = Number(used.vcpu) || 0;
  const cap = typeof pool.vcpu === "number" && pool.vcpu > 0 ? pool.vcpu : null;
  const waiting = Array.isArray(d.waiting) ? d.waiting.length : 0;
  const parts = [`${steps} step${steps === 1 ? "" : "s"} running on the organization${cap !== null ? `, holding ${vcpu} of its ${cap} vCPU` : ""}`];
  const largest = perAgentLimit(pool, "Vcpu");
  if (cap !== null && typeof largest === "number" && largest > 0) {
    const free = Math.max(0, Math.floor((cap - vcpu) / largest));
    parts.push(`room for about ${free} more step${free === 1 ? "" : "s"} of the largest size to start now`);
  }
  if (waiting) parts.push(`${waiting} waiting for room`);
  const rw = d.runsWaiting;
  const line = rw && typeof rw.limit === "number" ? ` A job past the room waits its turn and starts when there is room (up to ${rw.limit} runs may wait; past that a start is refused).` : " A job past the room waits its turn and starts when there is room.";
  return `The platform now: ${parts.join("; ")}.${line}`;
}

/**
 * What the batch may cost, from what this session's finished cloud jobs
 * cost: an average, said as one, or that nothing is known yet. Never a
 * number made up (lessons, 24 Nov 2026).
 * @param {number[]} costs each finished job's cost in USD, this session
 * @param {number} n jobs in the batch
 */
export function cloudEstimate(costs, n) {
  const known = costs.filter((x) => Number.isFinite(x) && x >= 0);
  if (!known.length) return "costs foldrun credits — what each uses is known only as it runs (no cloud job has finished in this session to go by)";
  const avg = known.reduce((a, b) => a + b, 0) / known.length;
  return `costs foldrun credits — about ${fmtUsd(avg * n, 2)} if they cost what this session's ${known.length} earlier cloud job${known.length === 1 ? "" : "s"} did on average ($${avg.toFixed(2)} each); a guess, not a quote`;
}

/**
 * The question's head line: how many jobs, where, what goes, what it costs.
 * @param {{ n: number, folder: boolean, ws: string, host: string, agent: string, estimate: string, repo?: string, copies?: string[] }} o `repo`: cloud_jobs' path, the repository inside the folder that goes instead of it (FOL-351); `copies`: what goes when the tasks name their own repositories (FOL-566), one entry for each copy sent
 */
export function cloudAskLine(o) {
  const many = o.n === 1 ? "1 cloud job" : `${o.n} cloud jobs, side by side`;
  const what = o.copies?.length ? `${o.copies.length === 1 ? "a copy of " : `${o.copies.length} copies — `}${o.copies.join("; ")} — in this folder` : `a copy of ${o.repo ? `the repository ${o.repo} in this folder` : "this folder"}`;
  return o.folder
    ? `${many}: sends ${what} to ${o.ws} on ${o.host} and runs ${o.agent} there — ${o.estimate}`
    : `${many} in ${o.ws} on ${o.host} as its agent ${o.agent}, with that agent's own tools — only the text below is sent, no file of this folder — ${o.estimate}`;
}

/**
 * What the agent hears when a call has started its jobs.
 * @param {{ started: Array<{ n: number, id: string, task: string }>, refused: Array<{ n: number, task: string, why: string, unknown?: boolean, gone?: boolean }>, unsure: boolean, room: string, folder: boolean, running: number, ws: string, detach?: boolean, headless?: boolean }} o
 */
export function cloudStartedText(o) {
  const clip = (/** @type {string} */ t) => (t.length > 120 ? `${t.slice(0, 120)}…` : t).replace(/\s+/g, " ");
  const lines = [];
  if (o.started.length) {
    lines.push(`Started ${o.started.length} cloud job${o.started.length === 1 ? "" : "s"}${o.folder ? " on a copy of this folder" : ""}; they run on the platform while you go on:`);
    for (const j of o.started) lines.push(`#${j.n} run ${j.id} — ${clip(j.task)}`);
  }
  // A start whose answer was lost and could not be found again is not "not started" (FOL-482): it may be running
  // and billing, and saying otherwise sends the agent to start it a second time.
  const notStarted = o.refused.filter((j) => !j.unknown && !j.gone);
  const gone = o.refused.filter((j) => j.gone);
  const unknown = o.refused.filter((j) => j.unknown);
  if (notStarted.length) {
    lines.push(`Not started (${notStarted.length}):`);
    for (const j of notStarted) lines.push(`#${j.n} — ${clip(j.task)}: ${j.why}`);
  }
  if (gone.length) {
    lines.push(`Started, and since deleted (${gone.length}) — each ran or is gone; do not start them again unless asked:`);
    for (const j of gone) lines.push(`#${j.n} — ${clip(j.task)}: ${j.why}`);
  }
  if (unknown.length) {
    lines.push(`Whether these started is UNKNOWN (${unknown.length}) — do not start them again; each may be running:`);
    for (const j of unknown) lines.push(`#${j.n} — ${clip(j.task)}: ${j.why}`);
  }
  if (o.unsure && !unknown.length) lines.push(`One start went unanswered and may be running anyway: foldrun runs --to ${o.ws} shows it.`);
  if (o.room) lines.push(o.room);
  if (o.started.length && o.detach) lines.push(cloudDetachedText(o.started.map((j) => j.id), o.ws, o.headless === true, o.folder));
  else if (o.started.length) {
    lines.push(`Each job's result comes to you here as it finishes, between your tool calls (${o.running} running in this turn now). Go on with other work meanwhile; do not do the same work yourself.${o.folder ? " A job's changes go into the folder only after the person says yes, so read changed files again before you edit them." : ""} Before you end your reply, call cloud_jobs with wait: true to collect the rest — a job still running when your reply ends is waited for, and its result goes with the person's next message.`);
  }
  return lines.join("\n");
}

/**
 * What the agent is told about jobs started with detach: true (FOL-648). They are not stopped when the turn
 * ends and are not waited for; in a script's turn (-p) the process exits, so they go on on the platform.
 * @param {string[]} ids @param {string} ws @param {boolean} headless @param {boolean} [folder]
 */
export function cloudDetachedText(ids, ws, headless, folder = true) {
  const list = ids.join(", ");
  if (headless) return `Detached: ${list} keep running on the platform and are NOT stopped when this script's turn ends — the process exits and does not wait for them, so their results and cost do not come back here (the cost is read later from the platform). See them with \`foldrun runs --to ${ws}\`; read one with \`foldrun report <run> --to ${ws}\`.${folder ? ` A folder job's changes are never put into the folder from here: \`foldrun report <run> patch --to ${ws} --apply --dir <folder>\` does it.` : ""} Do not call cloud_jobs with wait: true for them.`;
  return `Detached: ${list} are NOT stopped when this turn ends and are not waited for — do not call cloud_jobs with wait: true for them; go on. Each result comes with the person's next message once the job has finished${folder ? "; a folder job's patch is not asked about (no turn is waiting) — it is kept unapplied and the person is told how to put it in" : ""}. Ctrl-C or leaving foldrun code stops them.`;
}

/**
 * One finished job, for the agent. `outcome`: what became of a folder job's patch in a few words (the summary
 * line); `changes`: the same in full; `note`: anything else, in its part only.
 * @typedef {{ n: number, id: string, task: string, status: string, cost: number, reply: string, outcome?: string, changes?: string, note?: string }} CloudResult
 */

/** @param {number} v */
const usd = (v) => (Number.isFinite(v) ? fmtUsd(v, v < 0.01 && v > 0 ? 4 : 2) : "cost not known");

/** At most this many results in one block; the rest wait for the next (none is dropped). */
const NEWS_JOBS = 10;
/** The longest a part's text about the changes may be. */
const CHANGES_CHARS = 700;

/**
 * Finished jobs as one block, summary first — a line per job with its status,
 * cost and what became of its changes, then each job's report, cut so the block
 * stays under the engine's limit however many came at once (owner: 10+ jobs must
 * not flood the conversation). Takes at most NEWS_JOBS results; `used` says how
 * many, and the caller keeps the rest for the next block. What became of a
 * patch is never cut: only the report is, and the whole report is a command away.
 * @param {CloudResult[]} done
 * @param {{ running: number, ws: string }} o
 * @returns {{ text: string, used: number }}
 */
export function cloudNewsBlock(done, o) {
  if (!done.length) return { text: "", used: 0 };
  for (let k = Math.min(done.length, NEWS_JOBS); k >= 1; k--) {
    const some = done.slice(0, k);
    const later = done.length - k;
    const head = [`[cloud jobs: ${k} results available${later ? ` (${later} more with results, in the next message)` : ""}${o.running ? `, ${o.running} still watching` : ", none still being watched"}]`];
    for (const r of some) head.push(`#${r.n} run ${r.id}: ${r.status}, ${usd(r.cost)}${r.outcome ? ` — ${r.outcome}` : ""}`);
    const summary = head.join("\n");
    const fixed = some.map((r) => {
      const task = r.task.length > 200 ? `${r.task.slice(0, 200)}…` : r.task;
      // A long file list is cut in its middle: what was decided and where a kept patch is come last, and stay (Codex).
      const changes = r.changes ? (r.changes.length > CHANGES_CHARS ? `${r.changes.slice(0, 250)} … ${r.changes.slice(-(CHANGES_CHARS - 250))}` : r.changes) : "";
      return { head: `--- #${r.n} (run ${r.id}): ${r.status}\nTask: ${task}`, tail: [changes, r.note ?? ""].filter(Boolean).join("\n") };
    });
    const overhead = summary.length + fixed.reduce((a, f) => a + f.head.length + f.tail.length + 120, 0);
    const each = Math.min(6_000, Math.floor((NEWS_CHARS - overhead) / k));
    if (each < 300 && k > 1) continue;
    const parts = some.map((r, i) => {
      const reply = r.reply.trim();
      const room = Math.max(300, each);
      const cut = reply.length > room ? `${reply.slice(0, room)}\n[report cut — foldrun report ${r.id} --to ${o.ws} has all of it]` : reply || "(no report)";
      const f = /** @type {{ head: string, tail: string }} */ (fixed[i]);
      return [f.head, `Report:\n${cut}`, f.tail].filter(Boolean).join("\n");
    });
    return { text: `${summary}\n\n${parts.join("\n\n")}`, used: k };
  }
  return { text: "", used: 0 };
}

/** The whole of `done` as text, block after block — for a test, and for a caller that wants all at once. */
export function cloudNewsText(/** @type {CloudResult[]} */ done, /** @type {{ running: number, ws: string }} */ o) {
  const out = [];
  for (let at = 0; at < done.length; ) {
    const b = cloudNewsBlock(done.slice(at), o);
    if (!b.used) break;
    out.push(b.text);
    at += b.used;
  }
  return out.join("\n\n");
}

/** The nudge given once when the agent ends its reply with jobs still running. */
export function cloudStillRunningText(/** @type {number} */ running) {
  return `[cloud jobs: still watching ${running}. Their results have not reached you. Call cloud_jobs with wait: true to collect them before you finish, unless the person asked you not to wait; if you end the reply now, they are waited for and their results go with the person's next message.]`;
}
