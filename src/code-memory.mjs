// How full this computer's memory is, for hybrid mode (owner, 4 Dec 2026: "koder [should] watch memory of the
// computer; once it sees memory is at 80% it launches the cloud agents"): a sub-agent that would run here runs in
// the cloud instead while memory is that full.
//
// "Used" is what Activity Monitor calls Memory Used — app memory (anonymous pages less purgeable) + wired +
// compressed — not total minus free: macOS keeps free memory near zero by caching files, which is not pressure.
// On Linux, 1 − MemAvailable/MemTotal. Programs by full path: koder's sandbox narrows this process's PATH.

import fs from "node:fs";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { shownSetting } from "./brand-words.mjs";

/** Percent used (0–100) from vm_stat's text and the memory size, or null when it cannot be read. */
export function usedFromVmStat(/** @type {string} */ text, /** @type {number} */ total) {
  const page = Number(/page size of (\d+) bytes/.exec(text)?.[1]);
  const n = (/** @type {string} */ k) => Number(new RegExp(`${k}:\\s+(\\d+)`).exec(text)?.[1]);
  const anon = n("Anonymous pages"), purge = n("Pages purgeable"), wired = n("Pages wired down"), comp = n("Pages occupied by compressor");
  if (![page, anon, wired, comp].every(Number.isFinite) || !(total > 0)) return null;
  const used = (anon - (Number.isFinite(purge) ? purge : 0) + wired + comp) * page;
  return Math.max(0, Math.min(100, (used / total) * 100));
}

/** Percent used from /proc/meminfo's text, or null. */
export function usedFromMeminfo(/** @type {string} */ text) {
  const kb = (/** @type {string} */ k) => Number(new RegExp(`^${k}:\\s+(\\d+) kB`, "m").exec(text)?.[1]);
  const total = kb("MemTotal"), avail = kb("MemAvailable");
  if (!(total > 0) || !Number.isFinite(avail)) return null;
  return Math.max(0, Math.min(100, (1 - avail / total) * 100));
}

let last = { at: 0, value: /** @type {number | null} */ (null) };

/** This computer's memory used, in percent, or null; read at most every two seconds. */
export function memoryUsed(now = Date.now()) {
  if (now - last.at < 2000) return last.value;
  /** @type {number | null} */ let value = null;
  try {
    if (process.platform === "darwin") {
      const r = spawnSync("/usr/bin/vm_stat", [], { encoding: "utf8", timeout: 3000 });
      if (r.status === 0) value = usedFromVmStat(String(r.stdout), os.totalmem());
    } else if (process.platform === "linux") {
      value = usedFromMeminfo(fs.readFileSync("/proc/meminfo", "utf8"));
    } else {
      value = (1 - os.freemem() / os.totalmem()) * 100;
    }
  } catch {}
  last = { at: now, value };
  return value;
}

/** The percent at which a sub-agent goes to the cloud: KODER_CLOUD_AT_MEMORY (1–100; 0 turns it off), else 80. */
export function cloudAtMemory(env = process.env) {
  const v = env.KODER_CLOUD_AT_MEMORY;
  if (v === undefined || v === "") return 80;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : 80;
}

/**
 * Whether a sub-agent call that would run here goes to the cloud, and why: hybrid mode (a cloud to go to), a call
 * that did not ask for the cloud itself, and memory at or over the line.
 * @param {any} input the agent tool's input @param {boolean} hasCloud
 * @returns {{ input: any, note: string } | null}
 */
export function overflowToCloud(input, hasCloud, used = memoryUsed(), at = cloudAtMemory()) {
  if (!hasCloud || !at || used === null || used < at) return null;
  const i = input && typeof input === "object" ? input : {};
  if (i.where === "cloud") return null;
  const { agent: _a, ...rest } = i;
  return { input: { ...rest, where: "cloud", overflow: true }, note: `memory ${Math.round(used)}% used (over ${at}%): this sub-agent runs in the cloud on a copy of the folder, not on this computer — ${shownSetting("KODER_CLOUD_AT_MEMORY")} sets the line, 0 turns it off` };
}
