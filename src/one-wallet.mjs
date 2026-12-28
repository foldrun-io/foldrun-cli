// One wallet, everything in credits (owner, 24 Dec 2026; foldrun-infra docs/one-wallet-plan.md): what the CLI
// prints of it. The platform works every figure out once (platform/wallet-facts.ts) and sends it as `wallet`,
// `topUps`, `walletState` and `walletChange`; nothing here adds two of them up or guesses one that is missing. An
// older platform, or an organization still on its old plan terms, sends no `wallet`: every reader here then
// answers null and the caller prints what it always did. A member limited to some projects is sent `walletState`
// alone, and reads no figure.
//
// Subscription words appear only where the platform sent a subscription, so an organization that pays as it goes
// (every foldrun one) never reads any.

import fs from "node:fs";
import path from "node:path";

/** @typedef {{ leftCredits: number, subscription: { leftCredits: number, ofCredits: number, endsAt: string } | null, topUp: { leftCredits: number, nextEndsAt: string | null, nextEndsCredits: number | null }, week: { leftCredits: number, ofCredits: number, resetsAt: string } | null, claudeDiscount: number | null, paidFrom: "subscription" | "top_up" | "none", limitReached: null | "week" | "period" }} OneWallet */
/** @typedef {{ paidFrom: string, limitReached: null | "week" | "period", resetsAt: string | null, biggerPlan?: boolean, debtStops?: boolean }} WalletState */

const num = (/** @type {unknown} */ v) => typeof v === "number" && Number.isFinite(v);

/** `wallet` of an answer, or null: an older platform, the old terms, or a caller who may not read it.
 *  @param {any} w @returns {OneWallet | null} */
export function oneWalletOf(w) {
  if (!w || typeof w !== "object" || !num(w.leftCredits) || !w.topUp || !num(w.topUp.leftCredits)) return null;
  const part = (/** @type {any} */ p) => (p && num(p.leftCredits) && num(p.ofCredits) ? p : null);
  return { ...w, subscription: part(w.subscription), week: part(w.week), claudeDiscount: num(w.claudeDiscount) ? w.claudeDiscount : null, limitReached: w.limitReached === "week" || w.limitReached === "period" ? w.limitReached : null };
}

/** `walletState`, or null. @param {any} s @returns {WalletState | null} */
export const walletStateOf = (s) => (s && typeof s === "object" && typeof s.paidFrom === "string" ? s : null);

/** "2,140 credits". @param {number} n */
export const creditsSaid = (n) => `${n.toLocaleString("en-US")} ${Math.abs(n) === 1 ? "credit" : "credits"}`;
const figure = (/** @type {number} */ n) => n.toLocaleString("en-US");
const day = (/** @type {unknown} */ iso) => String(iso ?? "").slice(0, 10);
/** "2026-12-31 10:00 UTC". @param {unknown} iso */
export const at = (iso) => `${String(iso ?? "").slice(0, 16).replace("T", " ")} UTC`;

/**
 * The parts of the wallet, one row each: [name, figures]. The total is the caller's own first line.
 * @param {OneWallet} w
 * @param {{ topUps?: any, plan?: string, renews?: boolean }} [o] `topUps`: the billing routes' list of what ends when
 * @returns {[string, string][]}
 */
export function walletRows(w, o = {}) {
  /** @type {[string, string][]} */
  const rows = [];
  if (w.subscription) rows.push([o.plan ? `${o.plan} plan` : "plan", `${figure(w.subscription.leftCredits)} of ${figure(w.subscription.ofCredits)} left · ends ${at(w.subscription.endsAt)}`]);
  if (w.week) rows.push(["this week", `${figure(w.week.leftCredits)} of ${figure(w.week.ofCredits)} left to use · resets ${at(w.week.resetsAt)}`]);
  const owed = w.topUp.leftCredits < 0;
  const ends = endsSaid(o.topUps);
  // With no plan the top-ups are the whole wallet, said above: only their ends are worth a line.
  if (w.subscription || owed) rows.push(["top-ups", owed ? `you owe ${creditsSaid(-w.topUp.leftCredits)}; your next top-up pays it first` : `${figure(w.topUp.leftCredits)} left${w.topUp.leftCredits > 0 ? " · used when a plan limit is reached" : ""}`]);
  if (ends.length) for (const e of ends) rows.push(["", e]);
  else if (!o.topUps && w.topUp.nextEndsAt && num(w.topUp.nextEndsCredits)) rows.push(["", `${creditsSaid(/** @type {number} */ (w.topUp.nextEndsCredits))} end ${day(w.topUp.nextEndsAt)}`]);
  return rows;
}

/**
 * What of the top-ups ends when, soonest first; [] when nothing ends. A plan on the older terms has it too.
 * @param {any} topUps
 */
export function endsSaid(topUps) {
  const ends = Array.isArray(topUps?.ends) ? topUps.ends.filter((/** @type {any} */ e) => num(e?.credits) && typeof e?.endsAt === "string") : [];
  if (!ends.length) return [];
  const never = num(topUps.neverEndsCredits) ? topUps.neverEndsCredits : 0;
  return [
    ...ends.slice(0, 5).map((/** @type {any} */ e) => `${creditsSaid(e.credits)}${e.kind === "gift" ? " from your welcome gift" : ""} end ${day(e.endsAt)}`),
    ...(ends.length > 5 ? [`and ${ends.length - 5} later — --json has every one`] : []),
    ...(never > 0 ? [`${creditsSaid(never)} never end`] : []),
  ];
}

/**
 * Who pays now, in one sentence with no figure of the organization's use: a member limited to some projects
 * reads it too.
 * @param {WalletState} s @param {{ subscriber: boolean }} o
 */
export function whoPays(s, o) {
  // The platform's own judgement (28 Dec 2026): not even a new week's credits open the work again.
  if (s.debtStops) return "The wallet is in debt, so new work cannot start. Top up to start again.";
  if (s.paidFrom === "subscription") return "The plan's credits are used first, then top-ups.";
  const full = s.limitReached === "week" ? "This week's plan credits are used." : s.limitReached === "period" ? "This period's plan credits are used." : "";
  if (s.paidFrom === "top_up") {
    if (!full) return o.subscriber ? "Top-ups pay for everything now." : "Credits pay for everything: models, tools, compute and storage.";
    return `${full} Top-ups pay at the standard price${s.resetsAt ? ` until ${at(s.resetsAt)}` : ""}.`;
  }
  if (!full) return "There are no credits left. New work starts again when you top up.";
  return `${full} There are no top-ups. New work starts again ${s.resetsAt ? `${at(s.resetsAt)}. To go on now, top up${s.biggerPlan ? " or choose a bigger plan" : ""}` : "when you top up"}.`;
}

/** What everything but Claude costs from the plan's credits, where that is not the standard price (28 Dec 2026).
 *  @param {any} rate */
const otherSaid = (rate) => (num(rate) && rate !== 1 ? ` Everything else costs ${rate} times the standard price from the plan's credits.` : "");

/** What Claude costs from the plan, or "" where no plan pays. @param {OneWallet | null} w */
export function claudePriceSaid(w) {
  if (!w?.subscription) return "";
  const claude = w.claudeDiscount !== null && w.claudeDiscount > 1 ? `Claude costs Anthropic's list price divided by ${w.claudeDiscount} from the plan's credits, the standard price from top-ups.` : "";
  return `${claude}${otherSaid(/** @type {any} */ (w).otherRate)}`.trim();
}

/** An organization still on its old plan terms, with one wallet on sale: what its renewal changes. "" otherwise.
 *  @param {any} x `walletChange` */
export function changeSaid(x) {
  if (!x || typeof x !== "object" || !num(x.credits) || !num(x.week) || !num(x.claudeDiscount) || typeof x.at !== "string") return "";
  return `From ${day(x.at)}, your ${x.name} plan gives ${creditsSaid(x.credits)} a month that pay for everything, up to ${figure(x.week)} a week. Claude will cost Anthropic's list price divided by ${x.claudeDiscount}.${otherSaid(x.otherRate)} Until then nothing changes.`;
}

/** The session box's one field, in the words of the gateway's own status line: "Pro · 2,140 credits left ·
 *  weekly limit 32%". @param {OneWallet} w @param {{ plan?: string, low?: boolean }} [o] */
export function walletField(w, o = {}) {
  const limit = w.limitReached === "week" ? "weekly limit reached" : w.limitReached === "period" ? "this period's credits used" : "";
  const week = !limit && w.week && w.week.ofCredits > 0 ? `weekly limit ${Math.max(0, Math.min(100, Math.floor(((w.week.ofCredits - w.week.leftCredits) / w.week.ofCredits) * 100)))}%` : "";
  return [o.low ? "low credits" : "", o.plan ?? "", limit, limit && w.paidFrom === "top_up" ? "top-ups pay" : "", `${creditsSaid(w.leftCredits)} left`, week].filter(Boolean).join(" · ");
}

/** The usage bars of Claude Code's status panel: this week and this period, where a plan pays.
 *  @param {OneWallet} w @returns {{ name: string, percent: number, resetsAt: string }[]} */
export function walletBars(w) {
  const bar = (/** @type {string} */ name, /** @type {any} */ p, /** @type {string} */ resetsAt) => (p && p.ofCredits > 0 ? [{ name, percent: Math.max(0, Math.min(100, ((p.ofCredits - p.leftCredits) / p.ofCredits) * 100)), resetsAt }] : []);
  return [...bar("week", w.week, w.week?.resetsAt ?? ""), ...bar("month", w.subscription, w.subscription?.endsAt ?? "")];
}

/**
 * The gateway's word that top-ups have started to pay (x-foldrun-notice, URI-encoded, with x-foldrun-notice-id):
 * null for any other notice (the operator's own is read elsewhere) and for one that cannot be read.
 * @param {{ get: (name: string) => string | null }} headers @returns {{ id: string, text: string } | null}
 */
export function topUpNoticeOf(headers) {
  const id = String(headers.get("x-foldrun-notice-id") ?? "").trim();
  if (!/^top-up-pays-[a-z]+-\d{1,16}$/.test(id)) return null;
  try {
    const text = decodeURIComponent(String(headers.get("x-foldrun-notice") ?? "")).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ").trim().slice(0, 400);
    return text ? { id, text } : null;
  } catch {
    return null;
  }
}

/** The same word from a read of the wallet, with the same id, for a turn whose answers koder does not see the
 *  headers of (a cloud turn, an API with no relay). Null while no limit is full or top-ups do not pay.
 *  @param {OneWallet | null | undefined} w @param {{ plan?: string, renews?: boolean }} o @returns {{ id: string, text: string } | null} */
export function topUpPays(w, o) {
  if (!w?.limitReached || w.paidFrom !== "top_up" || !w.subscription || !o.plan) return null;
  const week = w.limitReached === "week" && w.week;
  const until = week ? week.resetsAt : w.subscription.endsAt;
  const till = week ? `until it resets at ${at(until)}` : o.renews ? `until the next ones come at ${at(until)}` : "from here on";
  return { id: `top-up-pays-${w.limitReached}-${Date.parse(until)}`, text: `${week ? `You've hit your ${o.plan} weekly limit.` : `You've used all of this period's ${o.plan} credits.`} Work goes on from your top-up credits ${till}. Claude costs its full price there.` };
}

/**
 * Whether a notice is new on this computer, and from now on it is not: the id lasts until the limit resets, so it
 * is said once, whichever session reads it first. `who` keeps two sign-ins apart. A folder that cannot be written
 * says it once a process.
 * @param {string} dir @param {string} who @param {string} id
 */
export function firstTime(dir, who, id) {
  const key = `${who}|${id}`;
  if (saidHere.has(key)) return false;
  saidHere.add(key);
  const file = path.join(dir, "notices-said.json");
  /** @type {string[]} */
  let said = [];
  try {
    const kept = JSON.parse(fs.readFileSync(file, "utf8"));
    if (Array.isArray(kept)) said = kept.filter((x) => typeof x === "string");
  } catch {
    /* none yet */
  }
  if (said.includes(key)) return false;
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${file}.${process.pid}`, JSON.stringify([...said, key].slice(-40)), { mode: 0o600 });
    fs.renameSync(`${file}.${process.pid}`, file);
  } catch {
    /* said once here */
  }
  return true;
}
const saidHere = new Set();
