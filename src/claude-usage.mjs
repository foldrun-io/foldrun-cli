// What `/usage` says inside Claude Code: the organization's plan and its two balances, from the gateway's
// GET /v1/usage. Claude Code's own /usage knows Anthropic's accounts only, so on a gateway it shows this session's
// estimated cost and nothing of the plan. Setup puts a `usage` skill in Claude Code, which its docs say replaces
// the built-in, and a UserPromptExpansion hook on it that answers with this text: no model is called, so it costs
// nothing and still answers when the plan is used up (with hooks turned off the skill needs a model call). /cost opens Claude Code's own.

/** Only printable text of a gateway's answer reaches the terminal. */
export const plain = (/** @type {unknown} */ v, max = 200) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f-\u009f]/g, "").slice(0, max) : "");
export const num = (/** @type {unknown} */ v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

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
  if (u?.wallet && typeof u.wallet === "object") return walletText(u, o);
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

/**
 * The same for an organization on one wallet (`wallet` in the answer, 24 Dec 2026): one balance in credits, filled by
 * the plan and by top-ups, with the plan's weekly limit.
 * @param {any} u @param {{ now?: number, timeZone?: string, brand?: string, billing?: string }} o
 */
function walletText(u, o) {
  const now = o.now ?? Date.now();
  const w = u.wallet;
  const n = (/** @type {unknown} */ v, down = false) => { const x = num(v) ?? 0; return (down ? Math.floor(x + 1e-6) : Math.round(x)).toLocaleString("en-US"); };
  const when = (/** @type {string} */ word, /** @type {unknown} */ at) => { const t = resetsWords(at, now, o.timeZone); return t ? ` · ${word} ${t}` : ""; };
  /** @type {[string, string][]} */
  const rows = [["Credits", `${n(w.leftCredits, true)} left`]];
  if (w.subscription) rows.push(["From your plan", `${n(w.subscription.leftCredits, true)} of ${n(w.subscription.ofCredits)} left${when("ends", w.subscription.endsAt)}`]);
  if (w.week) rows.push(["This week", `${n(w.week.leftCredits, true)} of ${n(w.week.ofCredits)} left to use${when("resets", w.week.resetsAt)}`]);
  if (w.subscription || w.topUp?.nextEndsAt) {
    const ends = resetsWords(w.topUp?.nextEndsAt, now, o.timeZone);
    rows.push(["From top-ups", `${n(w.topUp?.leftCredits, true)} left${ends ? ` · ${num(w.topUp.nextEndsCredits) !== null ? `${n(w.topUp.nextEndsCredits)} of them end` : "the first end"} ${ends}` : ""}`]);
  }
  if (u.metered === true) {
    const rate = num(u.creditsPerUsd) ?? 100;
    const cap = num(u.capUsd);
    const daily = num(u.dailyUsd);
    if (cap !== null) rows.push(["This key", `${n((num(u.spentUsd) ?? 0) * rate)} of ${n(cap * rate)} credits used`]);
    if (daily !== null) rows.push(["This key today", `${n((num(u.todayUsd) ?? 0) * rate)} of ${n(daily * rate)} credits used`]);
  }
  if (u.walletOff) rows.push(["", "this key uses the plan alone and never spends top-ups"]);
  const plan = plain(u.plan, 40);
  const out = [`${plain(u.brand, 40) || o.brand || "foldrun"}${plan ? ` · ${plan} plan` : ""}`, ""];
  const pad = Math.max(...rows.map(([name]) => name.length));
  for (const [name, v] of rows) out.push(`  ${name.padEnd(pad)}  ${v}`);
  out.push("");
  const less = num(w.claudeDiscount);
  // What the plan's credits pay for everything but Claude (28 Dec 2026); an older platform does not say.
  const other = num(w.otherRate);
  const full = w.limitReached === "week" ? "This week's limit is reached" : w.limitReached === "period" ? "Your plan's credits are used up" : "";
  const back = resetsWords(w.limitReached === "week" ? w.week?.resetsAt : w.subscription?.endsAt, now, o.timeZone);
  if (w.paidFrom === "subscription") out.push(`  Claude is paid from your plan${less !== null && less > 1 ? `, ${less.toLocaleString("en-US")}x below Anthropic's price` : ""}. Everything else is at ${other !== null && other > 0 && other !== 1 ? `${other.toLocaleString("en-US")} times ` : ""}the normal price.`);
  else if (w.paidFrom === "top_up" && !u.walletOff) out.push(full ? `  ${full}, so work goes on from your top-ups at the normal price${back ? ` until ${back}` : ""}.` : "  Credits pay for every model, tools and cloud runs.");
  else {
    if (full) out.push(`  ${full}${back ? `. It opens again ${back}` : ""}.`);
    // Money that is there and still cannot pay is held by the monthly spending limit or by work under way: a top-up
    // would not help, so it is not offered. A key of the plan alone is never paid from one.
    const has = (num(w.limitReached ? w.topUp?.leftCredits : w.leftCredits) ?? 0) >= 1;
    if (has && !u.walletOff) out.push("  Your credits cannot pay now: the monthly spending limit may be reached, or running work holds them.");
    else if (u.walletOff) { if (!full) out.push("  Your plan cannot pay now."); }
    else out.push(full ? "  A top-up lets you go on now." : "  You have no credits left. Top up to go on.");
  }
  const url = plain(u.topUpUrl) || (o.billing ?? "");
  if (/^https:\/\/\S+$/.test(url)) out.push("", `  ${w.subscription ? "Top up or see your plan" : "Top up"}: ${url}`);
  out.push("  Claude Code's own figures for this session: /cost");
  return out.join("\n");
}

/**
 * What stops the key now, from the same answer as usageText, for `/rate-limit-options`. `opens`: when, in words, or "".
 * `keyOnly`: the key's own limit. `topUpHelps`: false when credits are there and held, or the key never spends them.
 * @param {any} u @param {{ now?: number, timeZone?: string }} [o]
 * @returns {{ said: string, opens: string, keyOnly: boolean, topUpHelps: boolean }}
 */
export function limitNow(u, o = {}) {
  const now = o.now ?? Date.now();
  const when = (/** @type {unknown} */ at) => resetsWords(at, now, o.timeZone);
  const topUpHelps = !u?.walletOff;
  const over = (/** @type {unknown} */ used, /** @type {unknown} */ cap) => { const c = num(cap); return c !== null && (num(used) ?? 0) >= c; };
  if (u?.metered === true && over(u.spentUsd, u.capUsd)) return { said: "This key has used all it was allowed.", opens: "", keyOnly: true, topUpHelps: false };
  if (u?.metered === true && over(u.todayUsd, u.dailyUsd)) return { said: "This key has used all it was allowed today.", opens: "", keyOnly: true, topUpHelps: false };
  const held = { said: "Your credits cannot pay now: the monthly spending limit may be reached, or running work holds them.", opens: "", keyOnly: false, topUpHelps: false };
  const w = u?.wallet && typeof u.wallet === "object" ? u.wallet : null;
  if (w) {
    const full = w.limitReached === "week" ? "This week's limit is reached" : w.limitReached === "period" ? "Your plan's credits are used up" : "";
    const opens = full ? when(w.limitReached === "week" ? w.week?.resetsAt : w.subscription?.endsAt) : "";
    if (w.paidFrom === "subscription") return { said: "No limit is reached: Claude is paid from your plan.", opens: "", keyOnly: false, topUpHelps };
    if (w.paidFrom === "top_up" && !u.walletOff) return { said: full ? `${full}, and work goes on from your top-ups at the normal price.` : "No limit is reached: work is paid from your credits.", opens, keyOnly: false, topUpHelps };
    if (topUpHelps && (num(full ? w.topUp?.leftCredits : w.leftCredits) ?? 0) >= 1) return { ...held, said: full ? `${full}. ${held.said}` : held.said, opens };
    return { said: full ? `${full}.` : u.walletOff ? "Your plan cannot pay now." : "You have no credits left.", opens, keyOnly: false, topUpHelps };
  }
  const left = num(u?.leftUsd);
  const plan = plain(u?.plan, 40);
  if (left === null) {
    // A key that is not told of the whole organization: only the plan's windows, or nothing at all.
    const shown = (Array.isArray(u?.limits) ? u.limits : []).filter((/** @type {any} */ x) => num(x?.percent) !== null);
    const at100 = shown.filter((/** @type {any} */ x) => x.percent >= 100);
    if (at100.length) return { said: "Your plan's limit is reached.", opens: when(at100.map((/** @type {any} */ x) => x.resetsAt).filter((/** @type {any} */ t) => typeof t === "string").sort().at(-1)), keyOnly: false, topUpHelps };
    return { said: shown.length ? "No plan limit is reached now. This key cannot see the organization's credits." : "This key cannot see the organization's plan or credits, so what is left is not known here.", opens: "", keyOnly: false, topUpHelps };
  }
  if (u?.room !== false) return !plan && left < 0.01 ? { said: "You have no credits left.", opens: "", keyOnly: false, topUpHelps } : { said: "No limit is reached now.", opens: "", keyOnly: false, topUpHelps };
  const full = (Array.isArray(u?.caps) ? u.caps : []).filter((/** @type {any} */ x) => (num(x?.percent) ?? 0) >= 100).map((/** @type {any} */ x) => x.resetsAt);
  if (num(u?.subscriptionCredit?.leftUsd) !== null && u.subscriptionCredit.leftUsd <= 0) full.push(u.subscriptionCredit.resetsAt);
  const opens = when(full.filter((/** @type {any} */ t) => typeof t === "string").sort().at(-1));
  if (u.extraUsage) return { said: "Your plan is used up for now, so Claude is paid from your credits.", opens, keyOnly: false, topUpHelps };
  if (topUpHelps && left >= 0.01) return { ...held, said: `Your plan's limit is reached. ${held.said}`, opens };
  return { said: plan ? "Your plan's limit is reached." : "You have no credits left.", opens, keyOnly: false, topUpHelps };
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

/** Claude Code titles every such answer "A hook blocked your prompt" (Desktop) or "operation blocked by hook" (terminal),
 *  and gives a hook no other way to answer without Claude (2.1.358): people took it for an error (28 Dec 2026). */
export const HOOK_TITLE_NOTE = "(\"blocked\" is only Claude Code's title for an answer given without using Claude)";

/** The hook's answer: the typed command is not sent to Claude, and this text is shown in its place. */
export const usageHookAnswer = (/** @type {string} */ text) =>
  JSON.stringify({ decision: "block", reason: `${HOOK_TITLE_NOTE}\n\n${text}`, hookSpecificOutput: { hookEventName: "UserPromptExpansion", suppressOriginalPrompt: true } });
