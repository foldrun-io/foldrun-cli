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
