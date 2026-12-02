// The recap shown on coming back to a conversation (FOL-576, owner 30 Nov 2026: "does koder shows like this task
// recap and every thing if no add to its plan"): what was done, what is next, the cloud jobs still running or
// finished while away, and the files the last compaction listed. Made from what the session already keeps — the
// transcript, the todo list, the goal, its jobs, the kept conversation — with no model call: a plain summary does.
//
// Every value here was written by the agent, a job or the person: shown as text, one line each, never as a command.

/** How many characters one recap line keeps of a message. */
export const RECAP_CLIP = 140;

/** The words of one line: control characters out, spaces folded, clipped. */
export function recapText(/** @type {unknown} */ text, max = RECAP_CLIP) {
  const one = String(text ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const chars = [...one];
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : one;
}

/** A reply's first sentence or line, without the goal line it may end with. */
export function replyGist(/** @type {unknown} */ reply) {
  const lines = String(reply ?? "")
    .split("\n")
    .map((l) => l.replace(/[*_`#>]/g, "").trim())
    .filter((l) => l && !/^GOAL (NOT )?MET\b/.test(l));
  const first = lines[0] ?? "";
  const sentence = /^(.{20,}?[.!?])(\s|$)/.exec(first)?.[1] ?? first;
  return recapText(sentence);
}

/** What is left, from a reply whose last line is GOAL NOT MET: … ("" when it does not say). */
export function goalLeftOf(/** @type {unknown} */ reply) {
  const last = String(reply ?? "").trim().split("\n").at(-1)?.replace(/[*_`]/g, "").trim() ?? "";
  return /^GOAL NOT MET\b[:\s—-]*(.*)$/.exec(last)?.[1]?.trim() ?? "";
}

/** Where koder's carried part of a conversation ends and the person's own message begins (code-context carryNote). */
const CARRY_END = "(end of the earlier part — the person's message follows)";

/**
 * Whether a paragraph is a note the session put in front of the person's words, not something they typed: the
 * bracketed notes koder writes (a goal, a todo list, an image sent, a cloud job's result, …) — each starts with one of
 * these words and closes its bracket on its first line or at its end — and the record of a `!` command. A message of
 * the person's own that starts with a bracket, such as "[release] check the build", is not one (Codex).
 */
export function isSessionNote(/** @type {string} */ p) {
  const t = p.trim();
  if (/^The person (ran `|took back )/.test(t)) return true;
  if (!/^\[(The person |The session's |The image |This session |A cloud job |Cloud job|Sent with this message |You were started by |… )/.test(t)) return false;
  return t.endsWith("]") || (t.split("\n")[0] ?? "").trimEnd().endsWith("]");
}

/** A block the session sends into a turn by itself (cloudSteer, cloud_jobs' wait): the cloud jobs' results or a reminder, never typed. */
const CLOUD_BLOCK = /^\[cloud jobs: /;
/** The notes that carry cloud jobs' results before the person's words: their reports run over many paragraphs. */
const CLOUD_NOTE = /^\[(Cloud job results given to you as the turn stopped|Cloud jobs that finished after your last words)/m;

/**
 * What the person typed, out of a message as the session sent it: the carried earlier part and the notes before it left
 * out. A block that is the cloud jobs' results alone is none of theirs. A message that carries cloud results before
 * the person's words (withNotes: notes, then what was typed) keeps only its last paragraph: a report's own paragraphs
 * cannot be told from theirs (Codex). The recap reads what the session kept of the exchange first; this is for a
 * conversation kept without it.
 */
export function personText(/** @type {string} */ text) {
  let t = String(text ?? "");
  const end = t.lastIndexOf(CARRY_END);
  if (end >= 0) t = t.slice(end + CARRY_END.length);
  if (CLOUD_BLOCK.test(t.trim())) return "";
  const paras = t.split(/\n{2,}/);
  if (CLOUD_NOTE.test(t)) return (paras.filter((p) => p.trim()).at(-1) ?? "").trim();
  while (paras.length && (!paras[0].trim() || isSessionNote(paras[0]))) paras.shift();
  return paras.join("\n\n").trim();
}

/** The text of a message's content: a string, or its text blocks; never a tool's result or a compaction summary. */
function textOf(/** @type {any} */ content, /** @type {boolean} */ person) {
  const blocks = typeof content === "string" ? [content] : Array.isArray(content) ? content.filter((b) => b && b.type === "text" && typeof b.text === "string").map((b) => String(b.text)) : [];
  return blocks
    .filter((t) => !t.startsWith("The conversation history before this point was compacted"))
    .map((t) => (person ? personText(t) : t))
    .filter(Boolean)
    .join("\n");
}

/** The files a compaction summary lists: `<read-files>` and `<modified-files>`, as core writes them (engine-compact fileLists). */
export function compactedFiles(/** @type {unknown} */ summaryText) {
  const t = String(summaryText ?? "");
  const list = (/** @type {string} */ tag) => {
    const m = new RegExp(`<${tag}>\\n([\\s\\S]*?)\\n</${tag}>`).exec(t);
    return m ? m[1].split("\n").map((x) => x.trim()).filter(Boolean) : [];
  };
  return { read: list("read-files"), changed: list("modified-files") };
}

/**
 * What a kept conversation (the engine's messages, as code-engine/<id>.json holds them) says: the last thing the
 * person said, the agent's last words, its latest todo list, and the files its last compaction listed.
 * @param {unknown} messages
 */
export function fromConversation(messages) {
  const list = Array.isArray(messages) ? messages : [];
  /** @type {string} */
  let you = "";
  /** @type {string} */
  let agent = "";
  /** @type {Array<{ content: string, status: string }> | null} */
  let todos = null;
  /** @type {{ read: string[], changed: string[] }} */
  let files = { read: [], changed: [] };
  for (const m of list) {
    if (!m || typeof m !== "object") continue;
    const content = /** @type {any} */ (m).content;
    if (/** @type {any} */ (m).role === "user") {
      if (Array.isArray(content)) {
        for (const b of content) {
          if (b?.type === "text" && typeof b.text === "string" && b.text.includes("<summary>")) {
            const f = compactedFiles(b.text);
            if (f.read.length || f.changed.length) files = f;
          }
        }
      }
      const said = textOf(content, true).trim();
      if (said) you = said;
    } else if (/** @type {any} */ (m).role === "assistant") {
      const said = textOf(content, false).trim();
      if (said) agent = said;
      if (Array.isArray(content)) {
        for (const b of content) {
          if (b?.type === "tool_use" && b.name === "todo_write" && Array.isArray(b.input?.todos)) {
            todos = b.input.todos.filter((/** @type {any} */ x) => x && typeof x.content === "string").map((/** @type {any} */ x) => ({ content: String(x.content), status: String(x.status ?? "pending") }));
          }
        }
      }
    }
  }
  return { you, agent, todos, files };
}

/** A run's statuses that are not over (commands.mjs isLive): it is still running, or waits on a person. */
export const LIVE_JOB = new Set(["queued", "running", "waiting", "awaiting-approval"]);

/**
 * The recap's lines, plain: `[label, text]` pairs the caller paints. Empty when there is nothing to say.
 * @param {{
 *   you?: string, agent?: string, turns?: number,
 *   goal?: string | null, goalThen?: string | null,
 *   todos?: Array<{ content: string, status: string }> | null,
 *   jobs?: Array<{ agent: string, task: string, status: string, summary?: string | null }>,
 *   files?: { read: string[], changed: string[] } | null,
 * }} r
 * @returns {Array<[string, string]>}
 */
export function recapLines(r) {
  /** @type {Array<[string, string]>} */
  const out = [];
  const you = recapText(r.you ?? "");
  const agent = replyGist(r.agent ?? "");
  if (you) out.push(["you asked", you]);
  if (agent) out.push(["the agent", agent]);
  if (typeof r.turns === "number" && r.turns > 1) out.push(["so far", `${r.turns} messages in this conversation`]);
  if (typeof r.goal === "string" && r.goal.trim()) {
    const left = goalLeftOf(r.agent ?? "");
    out.push(["goal", `${recapText(r.goal)}${left ? ` — not met yet: ${recapText(left, 100)}` : ""}`]);
  } else if (typeof r.goalThen === "string" && r.goalThen.trim()) {
    // The goal it had when it was left: /resume does not set it again by itself.
    out.push(["goal then", `${recapText(r.goalThen)} — not set now: /goal sets it again`]);
  }
  const todos = Array.isArray(r.todos) ? r.todos : [];
  const open = [...todos.filter((t) => t.status === "in_progress"), ...todos.filter((t) => t.status === "pending")];
  if (open.length) {
    const done = todos.filter((t) => t.status === "completed").length;
    const shown = open.slice(0, 3).map((t) => `${t.status === "in_progress" ? "▸ " : ""}${recapText(t.content, 60)}`);
    out.push(["next", `${shown.join(" · ")}${open.length > 3 ? ` · +${open.length - 3} more` : ""} (${done} of ${todos.length} done)`]);
  } else if (todos.length) out.push(["todos", `all ${todos.length} done`]);
  for (const j of (r.jobs ?? []).slice(0, 5)) {
    const asks = j.status === "awaiting-approval";
    const live = asks || LIVE_JOB.has(j.status);
    const what = `${recapText(j.agent, 40)}: ${recapText(j.task, 70)}`;
    out.push([live ? "still running" : "finished while away", `${what}${asks ? " — waiting for an approval" : live ? "" : ` — ${recapText(j.status, 20)}${j.summary ? `: ${recapText(j.summary, 80)}` : ""}`}`]);
  }
  if ((r.jobs ?? []).length > 5) out.push(["jobs", `+${(r.jobs ?? []).length - 5} more — /status`]);
  const files = r.files ?? { read: [], changed: [] };
  const names = (/** @type {string[]} */ l) => `${l.slice(0, 4).map((f) => recapText(f, 60)).join(", ")}${l.length > 4 ? ` +${l.length - 4} more` : ""}`;
  if (files.changed.length) out.push(["changed before compacting", names(files.changed)]);
  if (files.read.length) out.push(["read before compacting", names(files.read)]);
  return out;
}
