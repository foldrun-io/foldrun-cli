// What `/usage` says inside Claude Code: the organization's plan and its two balances, from the gateway's
// GET /v1/usage. Claude Code's own /usage knows Anthropic's accounts only, so on a gateway it shows this session's
// estimated cost and nothing of the plan. Setup puts a `usage` skill in Claude Code, which its docs say replaces
// the built-in, and a UserPromptExpansion hook on it that answers with this text: no model is called, so it costs
// nothing and still answers when the plan is used up (with hooks turned off the skill needs a model call). /cost opens Claude Code's own.

/** Only printable text of a gateway's answer reaches the terminal. */
const plain = (/** @type {unknown} */ v, max = 200) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f-\u009f]/g, "").slice(0, max) : "");
const num = (/** @type {unknown} */ v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** "Thu 24 Dec, 03:30 (in 2h 35m)", in this computer's time; "" when unknown or past. */
export function resetsWords(/** @type {unknown} */ at, now = Date.now(), /** @type {string | undefined} */ timeZone = undefined) {
  const t = typeof at === "string" ? Date.parse(at) : NaN;
  if (!Number.isFinite(t) || t <= now) return "";
  const parts = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).formatToParts(t);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  const m = Math.max(1, Math.round((t - now) / 60_000));
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const left = d ? `${d}d ${h}h` : h ? `${h}h ${m % 60}m` : `${m}m`;
  return `${p.weekday} ${p.day} ${p.month}, ${p.hour}:${p.minute} (in ${left})`;
}

const WINDOWS = new Map([["week", "This week"], ["month", "This month"], ["window", "Now"]]);

/**
 * The text itself, from GET /v1/usage's JSON. An older gateway sends no `subscriptionCredit`, `brand` or
 * `topUpUrl`: those lines are then left out.
 * @param {any} u @param {{ now?: number, timeZone?: string, brand?: string, billing?: string }} [o]
 */
export function usageText(u, o = {}) {
  const now = o.now ?? Date.now();
  const rate = num(u?.creditsPerUsd);
  const amount = (/** @type {number} */ usd, down = false) => {
    if (!rate) return `$${usd.toFixed(2)}`;
    const c = usd * rate;
    return (down ? Math.floor(c + 1e-6) : Math.round(c)).toLocaleString("en-US");
  };
  const unit = rate ? " credits" : "";
  const when = (/** @type {unknown} */ at) => {
    const w = resetsWords(at, now, o.timeZone);
    return w ? ` · resets ${w}` : "";
  };
  /** @type {[string, string][]} */
  const rows = [];
  const left = num(u?.leftUsd);
  const wide = left !== null;
  const plan = plain(u?.plan, 40);
  const subLeft = num(u?.subscriptionCredit?.leftUsd);
  const subOf = num(u?.subscriptionCredit?.ofUsd);
  const subResets = u?.subscriptionCredit?.resetsAt;
  if (subLeft !== null && subOf !== null) {
    rows.push(["Subscription credit", `${amount(subLeft, true)} of ${amount(subOf)} left${when(subResets)}`]);
    rows.push(["", "pays for Claude's messages"]);
  }
  // An account-wide answer's caps bind the plan; its `limits` are the login pool's own and do not (as the panel).
  const given = wide ? u?.caps : u?.limits;
  /** @type {any[]} */
  const windows = Array.isArray(given) ? given.slice(0, 4) : [];
  for (const w of windows) {
    const pct = num(w?.percent);
    if (pct === null) continue;
    // Rounded up to 100 while the plan still has room would say it is full.
    const shown = Math.max(0, Math.min(u?.room === true ? 99 : 100, Math.round(pct)));
    rows.push([WINDOWS.get(w.name) ?? plain(w.name, 20), `${shown}% used${when(w.resetsAt)}`]);
  }
  if (left !== null) {
    rows.push([rate ? "Credits" : "Balance", `${amount(left, true)} left`]);
    // Without a subscription credit credits pay for Claude as well.
    rows.push(["", subLeft !== null || plan ? "pay for web search and other tools, cloud runs and other models" : "pay for Claude and other models, web search and other tools, and cloud runs"]);
    if (u?.walletOff) rows.push(["", "this key uses the plan alone and never spends them"]);
  }
  if (u?.metered === true) {
    const cap = num(u.capUsd);
    const daily = num(u.dailyUsd);
    const spent = num(u.spentUsd) ?? 0;
    const today = num(u.todayUsd) ?? 0;
    if (!wide || cap !== null) rows.push(["This key", cap !== null ? `${amount(spent)} of ${amount(cap)}${unit} used` : `${amount(spent)}${unit} used`]);
    if (!wide || daily !== null) rows.push(["This key today", daily !== null ? `${amount(today)} of ${amount(daily)}${unit} used` : `${amount(today)}${unit} used`]);
  }
  const name = plain(u?.brand, 40) || o.brand || "foldrun";
  const out = [`${name}${plan ? ` · ${plan} plan` : ""}`, ""];
  const pad = Math.max(0, ...rows.map(([n]) => n.length));
  for (const [n, v] of rows) out.push(`  ${n.padEnd(pad)}  ${v}`);
  if (!rows.length) out.push("  There are no usage figures for this key.");
  if (u?.room === false) {
    // The full window that resets last is the one that holds the plan.
    const full = windows.filter((w) => (num(w?.percent) ?? 0) >= 100).map((w) => w.resetsAt);
    if (subLeft !== null && subLeft <= 0) full.push(subResets);
    const free = resetsWords(full.filter((t) => typeof t === "string").sort().at(-1), now, o.timeZone);
    out.push("");
    if (u.extraUsage) out.push("  Your plan is used up for now, so Claude is paid from your credits.");
    else {
      out.push(`  Your plan's limit is reached${free ? `. It opens again ${free}` : ""}.`);
      // Credits that are there and still cannot pay are held by the monthly spending limit or by work under way:
      // a top-up would not help, so it is not offered.
      if (!u.walletOff && left !== null) out.push(left < 0.01 ? "  Credits also pay for Claude, so a top-up lets you go on now."
        : "  Your credits cannot pay for Claude now: the monthly spending limit may be reached, or running work holds them.");
    }
  }
  const url = plain(u?.topUpUrl) || (wide ? o.billing ?? "" : "");
  out.push("");
  if (/^https:\/\/\S+$/.test(url)) out.push(`  ${plan ? "Top up or see your plan" : "Top up"}: ${url}`);
  out.push("  Claude Code's own figures for this session: /cost");
  return out.join("\n");
}

/** The text for this gateway and key; always words, never an error.
 *  @param {{ base: string, key: string, brand: string, billing: string, userAgent: string, now?: number, timeZone?: string }} o */
export async function readUsage(o) {
  if (!o.base || !o.key) return `Claude Code is not set up with ${o.brand} on this computer. Run the setup to use it, or /cost for Claude Code's own usage.`;
  let res;
  try {
    res = await fetch(`${o.base}/v1/usage`, { headers: { authorization: `Bearer ${o.key}`, accept: "application/json", "user-agent": o.userAgent }, signal: AbortSignal.timeout(6000) });
  } catch {
    return `${o.brand} could not be reached, so your usage is not known now. Check your connection and try again.`;
  }
  /** @type {any} */
  let body = null;
  try { body = await res.json(); } catch { /* a page, not an answer */ }
  if (res.ok && typeof body?.metered === "boolean") return usageText(body, o);
  const said = plain(body?.error?.message, 400);
  return `${o.brand} did not give your usage (${res.status})${said ? `: ${said}` : ". Try again in a minute."}`;
}

/** The hook's answer: the typed command is not sent to Claude, and this text is shown in its place. */
export const usageHookAnswer = (/** @type {string} */ text) =>
  JSON.stringify({ decision: "block", reason: text, hookSpecificOutput: { hookEventName: "UserPromptExpansion", suppressOriginalPrompt: true } });
