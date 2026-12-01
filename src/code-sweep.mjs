// @ts-check
// What `foldrun code` leaves on the computer and clears at its start, so the disk does not grow:
//   - patches kept unapplied (`foldrun-patch-*` in the temp folder, made by applyPatch), after 14 days;
//   - workers' copies and baselines of sessions that are gone (code-worker.mjs, sweepLeftovers).
// Never anything of a live session, and never a failure that reaches the person.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** A kept patch is removed after this long. */
export const PATCH_KEPT_MS = 14 * 24 * 3600 * 1000;

/**
 * Remove kept-patch folders older than `maxAge`: only a real folder of ours (not a link, the same owner) named
 * foldrun-patch-…, holding nothing but .patch files. Returns the folders removed.
 * @param {{ tmp?: string, now?: number, maxAge?: number }} [o]
 * @returns {string[]}
 */
export function sweepKeptPatches(o = {}) {
  const tmp = o.tmp ?? os.tmpdir();
  const now = o.now ?? Date.now();
  const maxAge = o.maxAge ?? PATCH_KEPT_MS;
  /** @type {string[]} */
  const removed = [];
  let names = [];
  try {
    names = fs.readdirSync(tmp);
  } catch {
    return removed;
  }
  const uid = typeof process.getuid === "function" ? process.getuid() : null;
  for (const n of names) {
    if (!/^foldrun-patch-[A-Za-z0-9]+$/.test(n)) continue;
    const at = path.join(tmp, n);
    try {
      const st = fs.lstatSync(at);
      if (!st.isDirectory() || (uid !== null && st.uid !== uid) || now - st.mtimeMs <= maxAge) continue;
      const inside = fs.readdirSync(at);
      if (!inside.every((f) => f.endsWith(".patch") && fs.lstatSync(path.join(at, f)).isFile())) continue;
      fs.rmSync(at, { recursive: true, force: true });
      removed.push(at);
    } catch {
      /* tried again next time */
    }
  }
  return removed;
}

/**
 * Everything swept at the start of a session. Quiet and best effort.
 * @param {{ copies?: string, baselines?: string, tmp?: string, now?: number }} [o]
 */
export async function sweepAtStart(o = {}) {
  try {
    sweepKeptPatches({ tmp: o.tmp, now: o.now });
  } catch {
    /* nothing to do */
  }
  try {
    const W = await import("./code-worker.mjs");
    const { packageCacheFor } = await import("./code-sandbox.mjs");
    let baselines = o.baselines;
    if (!baselines) baselines = path.join((await import("./credentials.mjs")).cacheDir(), "worker-baselines");
    W.sweepLeftovers(o.copies ?? W.copyRoot(), baselines, (c) => packageCacheFor(c));
  } catch {
    /* nothing to do */
  }
}
