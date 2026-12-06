// The status line under a foldrun code prompt (FOL-269). The owner, 24 Nov
// 2026: "show session name, session internal name, session id and model and
// effort and token and things like this here in one line under the coding
// command, minimal, in one line and if they don't fit in one line can be
// pushed to second or third line".
//
// Fields are whole: a row breaks between them, never inside one. At most
// three rows; what does not fit in three is left off from the end.

import { displayWidth, clipCells } from "./code-session.mjs";

/** The status line's word while /permissions bypass is on. */
export const BYPASS_FIELD = "BYPASS: nothing is asked";

/** "5.4k" for 5_412. */
const k = (/** @type {number} */ n) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}k` : String(Math.round(n)));

/** "2 agents · 1 command running", from the live jobs; null when none. @param {{ place: string, agent?: boolean }[] | undefined} live */
function liveWord(live) {
  if (!Array.isArray(live) || !live.length) return null;
  const agents = live.filter((j) => j.agent === true).length;
  const cmds = live.length - agents;
  return [agents ? `${agents} ${agents === 1 ? "agent" : "agents"}` : "", cmds ? `${cmds} ${cmds === 1 ? "command" : "commands"}` : ""].filter(Boolean).join(" · ") + " running";
}

/**
 * "session: koder $0.196 · Claude Code $0.163": koder's charge, then the same tokens at the list price — Claude
 * Code's where every call was on Anthropic's models, else the providers' own. "≈" in front: one is an estimate.
 * Null when there is nothing charged yet.
 * @param {string} what @param {{ koderUsd: number, claudeUsd: number, unpriced: number, claudeOnly?: boolean, fromPlatform?: boolean }} x
 * @param {(usd: number) => string} cost
 */
function moneyField(what, x, cost) {
  if (!(x.koderUsd > 0)) return null;
  const est = x.fromPlatform === true ? "" : "≈ ";
  const list = x.claudeUsd > 0 ? ` · ${x.claudeOnly === false ? "list price" : "Claude Code"} ${cost(x.claudeUsd)}${x.unpriced ? " (some unpriced)" : ""}` : "";
  return `${est}${what}: koder ${cost(x.koderUsd)}${list}`;
}

/**
 * The fields, in order of what tells two sessions apart first.
 * @param {any} s the session
 * @param {{ now?: number, ttlMs: number, model?: (m: string) => string, cost?: (usd: number) => string, stats?: { hit: number | null, koderUsd: number, claudeUsd: number, unpriced: number, claudeOnly?: boolean, fromPlatform?: boolean, last?: { koderUsd: number, claudeUsd: number, unpriced: number, claudeOnly?: boolean, fromPlatform?: boolean } } | null, live?: { place: string, agent?: boolean }[] }} o
 * @returns {string[]}
 */
export function statusFields(s, o) {
  const now = o.now ?? Date.now();
  const side = s.mode === "local" ? "local" : "cloud";
  const m = s.measure?.[side];
  /** @type {(string | null)[]} */
  const f = s.shared ? [
    // In the shared session: where, and how many are in it — nothing of the private conversation.
    `shared · ${s.shared.account}/${s.shared.project}`,
    Number.isInteger(s.shared.people) && s.shared.people > 0 ? `${s.shared.people} ${s.shared.people === 1 ? "person" : "people"}` : null,
    // The shared agent runs in the project's cloud, whatever the private side is.
    "cloud",
  ] : [
    // /permissions bypass (FOL-308): first, so it is never the field left off — painted red by the caller.
    s.bypass === true ? BYPASS_FIELD : null,
    typeof s.label === "string" && s.label ? s.label : "new conversation",
    typeof s.context === "string" ? s.context : null,
    // After /model the last model and its cache no longer stand for the next turn (Codex).
    s.modelChanged === true ? "new model next" : (m?.model || s.model) ? (o.model ? o.model(String(m?.model || s.model)) : String(m?.model || s.model)) : null,
    typeof s.effort === "string" && s.effort !== "default" ? `effort ${s.effort}` : null,
    m && Number(m.tokens) > 0 ? `${k(Number(m.tokens))} tokens` : null,
    m && m.stale === true && s.modelChanged !== true ? "cache reset" : m && Number.isFinite(m.at) && s.modelChanged !== true ? (now - m.at < o.ttlMs ? `cache ${Math.max(1, Math.round((o.ttlMs - (now - m.at)) / 60_000))}m left` : "cache expired") : null,
    // How much of what the model read this session came from the cache (koder-context-plan Part 1).
    o.stats && o.stats.hit !== null ? `${o.stats.hit}% cached` : null,
    side === "local" ? "this computer" : "cloud",
    // The last request and the session: what koder charged, and what Claude Code would pay for the same tokens at
    // Anthropic's list price (owner, 6 Dec 2026). The platform's own figures where it gave them; "≈" marks an estimate.
    o.stats?.last && o.cost ? moneyField("this request", o.stats.last, o.cost) : null,
    o.stats && o.cost && o.stats.koderUsd > 0 ? moneyField("session", o.stats, o.cost) : Number(s.costUsd) > 0 && o.cost ? o.cost(Number(s.costUsd)) : null,
    liveWord(o.live),
  ];
  return f.filter((x) => typeof x === "string" && x.length > 0).map((x) => String(x).replace(/[\x00-\x1f\x7f-\x9f]/g, ""));
}

/**
 * The fields as rows of at most `cols` cells, broken between fields; at most `max` rows.
 * A field longer than a row alone is clipped to it.
 * @param {string[]} fields @param {number} cols
 * @returns {string[]}
 */
export function wrapFields(fields, cols, max = 3) {
  const sep = " · ";
  /** @type {string[]} */
  const rows = [];
  let row = "";
  for (const raw of fields) {
    const f = displayWidth(raw) > cols ? clipCells(raw, cols) : raw;
    if (!row) row = f;
    else if (displayWidth(row) + sep.length + displayWidth(f) <= cols) row += sep + f;
    else {
      rows.push(row);
      if (rows.length === max) return rows;
      row = f;
    }
  }
  if (row) rows.push(row);
  return rows.slice(0, max);
}
