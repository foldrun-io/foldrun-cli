// The API's answers as this CLI reads them, in either shape.
//
// The CLI asks for API_VERSION (commands.mjs), but an older platform may only
// know an earlier version, and then answers in that version's shape. Every
// field a version change renamed is read here, new name first, so one reader
// serves both (foldrun-web server/api-version.ts, server/public-names.ts).

/** @typedef {Record<string, any>} Obj */

const plain = (/** @type {unknown} */ v) => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * The per-agent records of a run (or of a run start, a comparison, a parsed
 * flow): `agents` since 2026-12-14, `steps` before. Always an array.
 * @param {any} x @returns {any[]}
 */
export function agentsOf(x) {
  if (!plain(x)) return [];
  if (Array.isArray(x.agents)) return x.agents;
  if (Array.isArray(x.steps)) return x.steps;
  return [];
}

/**
 * A count of agents (a schedule row, a usage bucket, compute in use, a budget
 * gate): `agents` since 2026-12-14, `steps` before. `fallback` when neither is a number.
 * @param {any} x @param {number} [fallback] @returns {number}
 */
export function agentCount(x, fallback = 0) {
  if (!plain(x)) return fallback;
  if (typeof x.agents === "number") return x.agents;
  if (typeof x.steps === "number") return x.steps;
  return fallback;
}

/**
 * How many agents ran, on a row that is itself one agent (observe, insights):
 * `ran` since 2026-12-14, `steps` before.
 * @param {any} x @returns {number}
 */
export function ranOf(x) {
  if (!plain(x)) return 0;
  if (typeof x.ran === "number") return x.ran;
  if (typeof x.steps === "number") return x.steps;
  return 0;
}

/**
 * The index of an agent in a run, from 0 (an approval, a question, a hook's
 * recent decision, rerunOf): `at` since 2026-12-14, `step` before. Null when
 * there is none. A string `at` is a time, never an index (reusedFrom).
 * @param {any} x @returns {number | null}
 */
export function atOf(x) {
  if (!plain(x)) return null;
  if (typeof x.at === "number") return x.at;
  if (typeof x.step === "number") return x.step;
  return null;
}

/**
 * The gates an approval acted on: `at` (a list of indexes) since 2026-12-14,
 * `steps` before. Null when the answer names none.
 * @param {any} x @returns {number[] | null}
 */
export function decidedOf(x) {
  if (!plain(x)) return null;
  if (Array.isArray(x.at)) return x.at;
  if (Array.isArray(x.steps)) return x.steps;
  return null;
}

/**
 * One compute limit per agent (`agentVcpu`, `agentMemGiB`, `agentDiskGiB`,
 * `agentDefault`), read by its new name with the old `step…` one behind it.
 * @param {any} compute @param {"Vcpu" | "MemGiB" | "DiskGiB" | "Default"} which
 */
export function perAgentLimit(compute, which) {
  if (!plain(compute)) return undefined;
  const v = compute[`agent${which}`] ?? compute[`step${which}`];
  if (which === "Default" && typeof v === "string") return v.replace(/^step/, "agent");
  if (which === "Default" && Array.isArray(v)) return v.map((s) => (typeof s === "string" ? s.replace(/^step/, "agent") : s));
  return v;
}

/** Hook events by their names before 2026-12-13, and what they are called now. */
export const HOOK_EVENT_NAMES = Object.freeze({
  "tool.call": "tool.before",
  "tool.result": "tool.after",
  "step.start": "agent.before",
  "step.end": "agent.after",
  delivery: "webhook.before",
  start: "run.before",
});

/**
 * A hook event by today's name, whichever the platform sent.
 * @param {unknown} name @returns {string}
 */
export function hookEvent(name) {
  const s = typeof name === "string" ? name : "";
  return Object.hasOwn(HOOK_EVENT_NAMES, s) ? HOOK_EVENT_NAMES[/** @type {keyof typeof HOOK_EVENT_NAMES} */ (s)] : s;
}

/**
 * The sentence of a refusal: `{type: "error", error: {message}}` since
 * 2026-11-22, `{error: "…"}` before. "" when the body says none.
 * @param {any} body @returns {string}
 */
export function errorText(body) {
  if (!plain(body)) return "";
  if (typeof body.error === "string") return body.error;
  if (plain(body.error) && typeof body.error.message === "string") return body.error.message;
  return "";
}

/**
 * A field of a refusal (`code`, `known`, `runId`, …): inside `error` since
 * 2026-11-22, at the top level before.
 * @param {any} body @param {string} key
 */
export function errorField(body, key) {
  if (!plain(body)) return undefined;
  if (plain(body.error) && body.error[key] !== undefined) return body.error[key];
  return body[key];
}

/**
 * A refusal in the flat shape this CLI reads, `{error: "…", code, …}`: since
 * 2026-11-22 the platform answers `{type: "error", error: {type, message,
 * code, …}}`, its fields inside `error`. The same conversion the platform's
 * own downgrade makes for an older pin; `errorType` keeps the envelope's type.
 * Anything else comes back as it was.
 * @param {any} body
 */
export function flatError(body) {
  if (!plain(body) || body.type !== "error" || !plain(body.error)) return body;
  const { type, message, ...rest } = body.error;
  return { ...rest, error: typeof message === "string" ? message : "", ...(typeof type === "string" ? { errorType: type } : {}) };
}

/**
 * `res` with a refusal's JSON body made flat (flatError); any other response
 * as it was. Read once, here, so every reader of a refusal reads one shape.
 * @param {Response} res @returns {Promise<Response>}
 */
export async function flatRefusal(res) {
  if (res.ok) return res;
  if (!/\bjson\b/i.test(res.headers.get("content-type") ?? "")) return res;
  let text;
  try {
    text = await res.clone().text();
  } catch {
    return res;
  }
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return res;
  }
  const flat = flatError(body);
  if (flat === body) return res;
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  return new Response(JSON.stringify(flat), { status: res.status, statusText: res.statusText, headers });
}

/**
 * How many agents a run start or rerun answered with: a count (`agents`, or
 * `steps` before 2026-12-14), or with `?wait` the records themselves. "?"
 * when the answer says neither.
 * @param {any} body @returns {number | "?"}
 */
export function startedCount(body) {
  if (!plain(body)) return "?";
  for (const key of ["agents", "steps"]) {
    if (typeof body[key] === "number") return body[key];
    if (Array.isArray(body[key])) return body[key].length;
  }
  return "?";
}

/** The version from which requests name projects only by `project`,
 *  `projects`, `allProjects` and `ifProjects` (foldrun-web
 *  server/project-request-names.ts): older ones read the earlier names. */
export const PROJECT_REQUEST_API = "2026-12-29";

/** [today's name, the name before PROJECT_REQUEST_API]. */
const PROJECT_REQUEST_NAMES = [["project", "workspace"], ["projects", "workspaces"], ["allProjects", "allWorkspaces"], ["ifProjects", "ifWorkspaces"]];

/** The objects nested in a body whose names follow the top level's. */
const PROJECT_REQUEST_NESTED = [
  { method: "PATCH", path: /^\/v1\/me\/onboarding$/, at: "checklist" },
  { method: "PATCH", path: /^\/v1\/me\/notifications$/, at: "preferences[]" },
  { method: "POST", path: /^\/v1\/mcp\/oauth\/authorize$/, at: "shown" },
];

/** Doors whose bodies are another protocol's (MCP, A2A, inbound, /v1/messages). */
const FOREIGN = /^\/v1\/(?:inbound(?:\/|$)|repos\/webhooks(?:\/|$)|a2a(?:\/|$)|mcp\/?$|messages(?:\/|$)|hooks\/)/;

/** @param {any} o */
function oldNames(o) {
  if (!plain(o)) return o;
  /** @type {Obj} */
  const out = {};
  for (const [k, v] of Object.entries(o)) out[PROJECT_REQUEST_NAMES.find(([next]) => next === k)?.[1] ?? k] = v;
  return out;
}

/**
 * A request written with today's project names, as a platform answering in
 * `version` reads it: before PROJECT_REQUEST_API the body's and query's
 * `project`, `projects`, `allProjects`, `ifProjects` go as `workspace`,
 * `workspaces`, `allWorkspaces`, `ifWorkspaces` (every platform before it
 * reads those; a platform from before 22 Dec 2026 reads no other). Anything
 * that is not a JSON object body, and other protocols' doors, go as they are.
 * @template B
 * @param {string} version @param {string} method @param {URL} url @param {B} body
 * @returns {{ url: URL, body: B | string }}
 */
export function projectRequestFor(version, method, url, body) {
  if (version >= PROJECT_REQUEST_API || !url.pathname.startsWith("/v1/") || FOREIGN.test(url.pathname)) return { url, body };
  let to = url;
  for (const [next, old] of PROJECT_REQUEST_NAMES) {
    if (!to.searchParams.has(next) || to.searchParams.has(old)) continue;
    if (to === url) to = new URL(url);
    for (const v of url.searchParams.getAll(next)) to.searchParams.append(old, v);
    to.searchParams.delete(next);
  }
  if (typeof body !== "string" || !/"(?:project|projects|allProjects|ifProjects)"\s*:/.test(body)) return { url: to, body };
  let parsed;
  try { parsed = JSON.parse(body); } catch { return { url: to, body }; }
  if (!plain(parsed)) return { url: to, body };
  /** @type {Obj} */
  const out = oldNames(parsed);
  for (const n of PROJECT_REQUEST_NESTED) {
    if (n.method !== method.toUpperCase() || !n.path.test(url.pathname)) continue;
    const each = n.at.endsWith("[]");
    const key = each ? n.at.slice(0, -2) : n.at;
    if (each && Array.isArray(out[key])) out[key] = out[key].map(oldNames);
    else if (!each && plain(out[key])) out[key] = oldNames(out[key]);
  }
  return { url: to, body: JSON.stringify(out) };
}
