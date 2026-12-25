#!/usr/bin/env node
// These pages describe one wallet (plan credits, top-ups that last 12 months). They may go public only where
// production sells on those terms: its price list then says how long a top-up lasts (topUpMonths). Until then a
// production build stops here and the live site stays as it is. Any other build (a laptop, CI, a preview) goes on.
// Runs for Cloudflare Pages' main build, or with TERMS_CHECK=1. Remove it once one wallet is on in production.
if (process.env.TERMS_CHECK !== "1" && !(process.env.CF_PAGES === "1" && process.env.CF_PAGES_BRANCH === "main")) process.exit(0);
const url = process.env.TERMS_URL || "https://api.foldrun.io/v1/pricing";
let months;
try {
  const r = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "foldrun-site-build" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  months = /** @type {any} */ (await r.json()).topUpMonths;
} catch (err) {
  console.error(`terms-live: ${url} did not answer (${err instanceof Error ? err.message : err}); not published`);
  process.exit(1);
}
if (!(typeof months === "number" && months > 0)) {
  console.error("terms-live: production does not sell on one wallet yet (no topUpMonths), and these pages describe it; not published");
  process.exit(1);
}
console.log(`terms-live: one wallet is on sale in production (a top-up lasts ${months} months)`);
