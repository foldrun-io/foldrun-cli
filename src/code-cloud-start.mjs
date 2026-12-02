// What a person sees, and what the debug log keeps, while a CLOUD turn is starting (owner, 1 Dec 2026: a "say hi"
// turn took 65 s, 60 of them with no event on screen). Pure: the clock and the outputs are passed in.

import { trace } from "./code-trace.mjs";

/** Silence, from the last event, after which one dim line says the turn is alive. */
export const QUIET_NOTICE_MS = 15_000;

/** The platform's configuration notes (what the sandbox is set to): not progress, left to the run page. */
const SETTINGS_NOTE = /^\s*(clock|credential|credentials|isolation|network|dns|egress|limits|timing)\b/i;

/**
 * `say` prints one line; `dim` styles it; `log` is the debug log's `trace`.
 * @param {{ clock?: () => number, say?: (line: string) => void, dim?: (s: string) => string, quietMs?: number, log?: (ev: string, data?: Record<string, unknown>) => void }} [o]
 */
export function cloudStart({ clock = Date.now, say = () => {}, dim = (s) => s, quietMs = QUIET_NOTICE_MS, log = trace } = {}) {
  const t0 = clock();
  /** @type {Record<string, number>} */
  const at = {};
  const mark = (/** @type {string} */ name) => { if (!(name in at)) at[name] = clock() - t0; };
  let lastEvent = t0;
  /** The agent has said or done something: from then on the turn speaks for itself. */
  let speaking = false;
  let noticed = false;
  let coldSaid = false;
  const shown = new Set();
  return {
    /** The run id is known. */
    created() { mark("createdMs"); },
    /** A run frame: the first with status running is the sandbox being up. */
    frame(/** @type {any} */ run) { if (run?.status === "running") mark("runningMs"); },
    /**
     * One new event of the run. Returns the dim line to print for a setup `info` event (once each, only
     * before the agent speaks), else null.
     */
    event(/** @type {any} */ e) {
      lastEvent = clock();
      if (e?.type === "info") {
        mark("firstInfoMs");
        if (speaking) return null;
        const text = String(e.text ?? "").replace(/\s+/g, " ").trim();
        if (!text || SETTINGS_NOTE.test(text) || shown.has(text)) return null;
        shown.add(text);
        // The platform's "still starting" tick (FOL-641) comes every 10 s: said once, with why (FOL-647: a node gone
        // after 10 idle minutes is started again, about a minute).
        if (/^sandbox: still starting/i.test(text)) {
          if (coldSaid) return null;
          coldSaid = true;
          return dim("  · starting a cloud sandbox — up to about a minute when it has been idle for 10+ minutes (Ctrl-C stops)");
        }
        return dim(`  · ${text.slice(0, 160)}`);
      }
      if (e?.type === "text") mark("firstTextMs");
      speaking = true;
      return null;
    },
    /** Called every second: after quietMs without an event before the agent speaks, one line, once. */
    tick() {
      if (speaking || noticed || clock() - lastEvent < quietMs) return;
      noticed = true;
      say(dim("  · still working: waiting for the model (Ctrl-C stops)"));
    },
    /** The turn is over: one `cloud_phases` line, no text. */
    end(/** @type {string} */ how) {
      log("cloud_phases", { how, ...Object.fromEntries(["createdMs", "runningMs", "firstInfoMs", "firstTextMs"].map((k) => [k, at[k] ?? null])), totalMs: clock() - t0 });
    },
  };
}
