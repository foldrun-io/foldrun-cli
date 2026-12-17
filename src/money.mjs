// One way to write a dollar amount: `$1,234.56`, and `−$1.20` below zero (the
// minus sign U+2212, as the dashboard writes it). `dp` is the decimals the
// caller wants (2 for an account amount, 4 for what one run cost); the sign,
// the thousands commas and "no minus on a zero" are the same everywhere.

/**
 * @param {unknown} n an amount in dollars
 * @param {number} [dp] decimals, default 2
 * @returns {string}
 */
export function usd(n, dp = 2) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  const fixed = Math.abs(v).toFixed(dp);
  const [whole, frac] = fixed.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const zero = !/[1-9]/.test(fixed);
  return `${v < 0 && !zero ? "−" : ""}$${grouped}${frac === undefined ? "" : `.${frac}`}`;
}

/** An amount at a rate of credits per USD (the console's
 *  billing.credits_per_usd, as a budget gate carries it — FOL-669):
 *  "1,240 credits"; with no rate, "$12.40". The rate is never written here. */
export function moneyAt(usd, rate, opts = {}) {
  // opts (FOL-660, a step's share of a run): `dp`, the dollar decimals with
  // no rate (default 2); `tenths`, under ten credits keep a tenth so a small
  // amount does not read as nothing. Defaults unchanged for other callers.
  if (!(typeof rate === "number" && Number.isFinite(rate) && rate > 0)) return opts.dp === undefined ? `$${usd.toFixed(2)}` : usdAt(usd, opts.dp);
  const n = opts.tenths && Math.abs(usd * rate) < 10 ? Math.round(usd * rate * 10) / 10 : Math.round(usd * rate);
  return `${n.toLocaleString("en-US")} ${n === 1 ? "credit" : "credits"}`;
}

const usdAt = (n, dp) => usd(n, dp);

/** Welcome grants are already in the balance. Older and scoped answers
 *  omit the breakdown. Each grant keeps its own deadline. */
export function welcomeCreditLines(grants, rate) {
  if (!Array.isArray(grants)) return [];
  return grants.map(({ leftUsd, expiresAt }) =>
    `welcome gift · ${moneyAt(leftUsd, rate, { tenths: true })} left · expires ${String(expiresAt).slice(0, 10)} UTC`);
}
