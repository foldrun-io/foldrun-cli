#!/usr/bin/env node
/**
 * May this commit's CLI be published? Only when production runs the platform
 * it needs (.github/needs-platform.json). The CLI installs itself on people's
 * computers, so one that is ahead of the API breaks them.
 *
 * Exit 0: publish. Exit 3: hold (production is older, or did not answer: not
 * knowing is a hold). Exit 1: the file is wrong. Nothing here stops a merge;
 * after the production release, re-run the held `release` run, or merge
 * anything, and it publishes.
 */
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const VERSION = /^v(\d{4})\.(\d{1,2})\.(\d{1,2})\.(\d+)$/;

/** @param {string} v */
const parts = (v) => VERSION.exec(v)?.slice(1).map(Number) ?? null;

/** Is `running` the needed platform or newer? Null when either is not a version. @param {string} running @param {string} needed */
export function runsNeeded(running, needed) {
  const a = parts(running);
  const b = parts(needed);
  if (!a || !b) return null;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
}

/** @param {{ needed: string, urls: string[], get?: typeof fetch, tries?: number, waitMs?: number }} o */
export async function gate({ needed, urls, get = fetch, tries = 3, waitMs = 5000 }) {
  if (!parts(needed)) return { code: 1, said: `needs-platform.json: "platform" is not a version (v2026.12.25.2): ${needed}` };
  for (const url of urls) {
    let running = "";
    for (let i = 0; i < tries && !running; i++) {
      if (i) await new Promise((r) => setTimeout(r, waitMs));
      try {
        const res = await get(`${url}/v1/version`, { signal: AbortSignal.timeout(10_000) });
        if (res.ok) running = String(/** @type {{ version?: string } | null} */ (await res.json())?.version ?? "");
      } catch {
        // Asked again; no answer at all is a hold.
      }
    }
    const ok = runsNeeded(running, needed);
    if (ok === null) return { code: 3, said: `held: ${url} did not say which version it runs` };
    if (!ok) return { code: 3, said: `held: ${url} runs ${running}, this CLI needs ${needed}` };
  }
  return { code: 0, said: `production runs ${needed} or newer` };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = new URL("../.github/needs-platform.json", import.meta.url);
  const needed = String(JSON.parse(fs.readFileSync(file, "utf8")).platform ?? "");
  const { code, said } = await gate({ needed, urls: ["https://api.foldrun.io", "https://api.cloudagent.ir"] });
  console.log(said);
  process.exitCode = code;
}
