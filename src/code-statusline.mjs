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

// ------------------------------------------------------------------ the session box
//
// Tester Hosein and the owner, 6 Dec 2026: "keep that box always visible … show usage in it; pin the last prompt",
// "make the box 90% width so we consume more of the horizontal space rather than vertical". One framed box about
// 90% of the terminal's width, the fields side by side over at most three rows, the person's last message on one
// row under them. It is drawn where the status line was (under the prompt, and under the working line while a turn
// runs), so it is always on the screen and the terminal's scrollback stays whole: a box pinned to the top of the
// screen needs a scrolling region, and Apple Terminal (measured 6 Dec 2026) and xterm drop every line that scrolls
// out of a region that does not start at the top row — the conversation would be gone from the scrollback.

/** Below this many columns there is no box: the plain status rows instead. */
export const BOX_MIN_COLS = 60;

/** The box's width in cells, borders included, for a terminal `cols` wide: 90% of it, the last column always free. */
export function boxWidth(/** @type {number} */ cols) {
  return Math.min(Math.floor(cols * 0.9), cols - 3);
}

/**
 * The session box as plain rows, each `boxWidth(cols)` cells wide plus a two-cell indent; [] below BOX_MIN_COLS.
 * `kind` says how a row is painted: the frame, a row of fields, the last message.
 * @param {{ title: string, fields: string[], asked?: string | null, cols: number, maxRows?: number }} o
 * @returns {Array<{ kind: "top" | "fields" | "asked" | "bottom", text: string, body?: string }>}
 */
export function boxLayout(o) {
  const cols = Math.floor(Number(o.cols) || 0);
  if (cols < BOX_MIN_COLS) return [];
  const width = boxWidth(cols);
  const inner = width - 4; // "│ " … " │"
  const title = clipCells(` ${String(o.title).replace(/[\x00-\x1f\x7f-\x9f]/g, "")} `, inner - 1);
  const top = `  ╭─${title}${"─".repeat(Math.max(0, width - 3 - displayWidth(title)))}╮`;
  const pad = (/** @type {string} */ t) => `${t}${" ".repeat(Math.max(0, inner - displayWidth(t)))}`;
  /** @type {Array<{ kind: "top" | "fields" | "asked" | "bottom", text: string, body?: string }>} */
  const rows = [{ kind: "top", text: top, body: title }];
  const fields = o.fields.map((f) => String(f).replace(/[\x00-\x1f\x7f-\x9f]+/g, "")).filter(Boolean);
  for (const r of wrapFields(fields, inner, o.maxRows ?? 3)) rows.push({ kind: "fields", text: `  │ ${pad(r)} │`, body: r });
  const asked = typeof o.asked === "string" ? o.asked.replace(/[\x00-\x1f\x7f-\x9f]+/g, " ").replace(/\s+/g, " ").trim() : "";
  if (asked) {
    const body = `❯ ${clipCells(asked, inner - 2)}`;
    rows.push({ kind: "asked", text: `  │ ${pad(body)} │`, body });
  }
  rows.push({ kind: "bottom", text: `  ╰${"─".repeat(width - 2)}╯` });
  return rows;
}

/**
 * The plan's use as one field, from GET /v1/billing/coding-plan, and with GET /v1/billing's wallet when it was read:
 * "Pro · 12,400 credits left · weekly cap 40%" — the plan, what the wallet may still spend (its top-ups and the plan's
 * credit, in credits where the platform sets a rate), each cap that holds the plan's credit, and "limit reached" first
 * when there is no room ("plan used up · pay as you go" when the wallet carries on). An account on its wallet alone:
 * "1,240 credits left". Without the wallet (a project-scoped member is not shown it, an older platform): "plan Pro · credit
 * 7% used", else "plan Pro · month 42% used", the window nearest its limit. Null when the platform said nothing.
 * @param {any} u
 * @param {{ totalUsd?: unknown, creditsPerUsd?: unknown, payg?: unknown, paygOff?: unknown, walletOnly?: unknown } | null} [wallet]
 */
export function planField(u, wallet = null) {
  const cr = u?.credits && typeof u.credits === "object" ? u.credits : null;
  const name = typeof cr?.plan?.name === "string" ? cr.plan.name.replace(/[\x00-\x1f\x7f-\x9f]/g, "").trim().slice(0, 24) : "";
  const windows = Array.isArray(cr?.allowance?.windows) ? cr.allowance.windows.filter((/** @type {any} */ w) => Number.isInteger(w?.usedPct) && typeof w?.name === "string" && /^[a-z]{1,12}$/.test(w.name)) : [];
  // A plan with credit counts in it (the wallet's), as `billing` shows it: its windows only for a plan without (Codex).
  const credit = cr?.allowance?.credit;
  const creditPct = credit && typeof credit.usd === "number" && credit.usd > 0 && typeof credit.usedUsd === "number" ? Math.round((credit.usedUsd / credit.usd) * 100) : null;
  const pct = (/** @type {number} */ n) => Math.max(0, Math.min(999, n));
  // The caps that hold the plan's credit (weekly, monthly; the platform marks them `capped`).
  const caps = creditPct !== null ? windows.filter((/** @type {any} */ w) => w.capped === true).map((/** @type {any} */ w) => `${w.name === "week" ? "weekly" : w.name === "month" ? "monthly" : w.name} cap ${pct(w.usedPct)}%`) : [];
  const top = creditPct === null ? windows.sort((/** @type {any} */ a, /** @type {any} */ b) => b.usedPct - a.usedPct)[0] : null;
  const total = wallet && typeof wallet.totalUsd === "number" && Number.isFinite(wallet.totalUsd) ? Math.max(0, wallet.totalUsd) : null;
  const rate = wallet && typeof wallet.creditsPerUsd === "number" && wallet.creditsPerUsd > 0 ? wallet.creditsPerUsd : null;
  // No room left in the plan: said first, so a narrow box never cuts it off (Codex). With pay as you go on, the
  // wallet may still pay — said as that, not as a stop and not as nothing (Codex).
  // Whether pay as you go would pay is the platform's answer (`payg`, its limit and the money there), not the switch:
  // the switch alone says only "plan used up" (Codex).
  const payg = wallet && typeof wallet.payg === "boolean" ? wallet.payg : null;
  const noRoom = cr?.allowance && cr.allowance.room === false ? (payg === true ? "plan used up · pay as you go" : payg === null && cr.allowance.extraUsage === true ? "plan used up" : "plan limit reached") : "";
  if (total !== null) {
    // Rounded down: never more than there is.
    const left = rate ? `${Math.floor(total * rate + 1e-9).toLocaleString("en-US")} credits left` : `$${total.toFixed(2)} left`;
    // On the wallet alone with pay as you go off, nothing paid runs: said first (Codex).
    // The wallet alone at its monthly limit (or no money free) stops too (Codex).
    const off = !name && wallet ? (wallet.paygOff === true ? "pay as you go off" : wallet.walletOnly === true && wallet.payg === false ? "limit reached" : "") : "";
    return [name, off, noRoom, left, ...caps, top ? `${top.name} ${pct(top.usedPct)}%` : ""].filter(Boolean).join(" · ");
  }
  if (!name && !top && creditPct === null) return null;
  const used = creditPct !== null ? `credit ${pct(creditPct)}% used` : top ? `${top.name} ${pct(top.usedPct)}% used` : "";
  return [name ? `plan ${name}` : "plan", noRoom, used, ...caps].filter(Boolean).join(" · ");
}
