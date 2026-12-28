#!/usr/bin/env node
// What `cloudagent` runs (bin/cloudagent.mjs), and what an old `koder` command still starts. koder was CloudAgent's
// command until 28 Dec 2026 (owner: "we can retire koder and use cloudagent"; foldrun-infra/docs/
// cloudagent-koder-plan.md §2): no package installs it any more, but computers have it in Claude Code's and Claude
// Desktop's settings, in scripts and in CI, so where it was installed it goes on as a forwarder (src/place.mjs), and
// a person who types it is told the new name once a day (src/move.mjs). The foldrun package keeps this file because
// such settings hold its path; it hands over to the cloudagent package beside it (src/move.mjs).
//
// `cloudagent` alone opens the coding agent; `cloudagent <verb>` is every platform verb `foldrun <verb>` has. Which
// words go where is src/koder-args.mjs, applied by bin/foldrun.mjs, which does the work itself, in this process, so
// the two can never drift. Only `--version` is answered here.

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
/** @type {any} */ (globalThis)[Symbol.for("foldrun.entry")] = "koder";
// CLOUDAGENT_TOKEN, CLOUDAGENT_URL … are CloudAgent's names for FOLDRUN_TOKEN, FOLDRUN_URL … (src/brand-words.mjs),
// after the entry is said (foldrun's own program leaves them alone): folded before anything here reads the environment
// (bin/foldrun.mjs folds again; a second fold finds nothing).
(await import("../src/brand-words.mjs")).foldKoderEnv(process.env);

if (args.length === 1 && (args[0] === "--version" || args[0] === "-v")) {
  // A foldrun package from before the split hands every koder over to the cloudagent package beside it
  // (bin/foldrun.mjs): that one says its own name and version, and ends the process.
  const { forwardTo } = await import("../src/move.mjs");
  const to = forwardTo(path.resolve(HERE, ".."));
  if (to) await import(pathToFileURL(to).href);
  let v = "";
  try {
    v = String(JSON.parse(fs.readFileSync(path.join(HERE, "../package.json"), "utf8")).version);
  } catch {
    /* printed without a number */
  }
  // The version that runs, not the files here: after `koder update` to a new major, or an auto-update, a
  // newer copy is staged and every start hands over to it (bin/foldrun.mjs). This said the old number
  // while koder ran the new one (26 Nov 2026).
  try {
    const { activeBin, startsHere } = await import("../src/self-update.mjs");
    const staged = activeBin(v);
    // On Bun a release that does not say it runs there is not handed over to (selectStaged): this copy's number.
    if (staged && startsHere(staged)) v = String(JSON.parse(fs.readFileSync(path.join(path.dirname(staged), "../package.json"), "utf8")).version);
  } catch {
    /* the installed number */
  }
  const { IS_CLOUDAGENT } = await import("../src/package.mjs");
  if (IS_CLOUDAGENT) {
    (await import("../src/move.mjs")).sayRenamed(args);
    console.log(`cloudagent ${v}`.trim());
    process.exit(0);
  }
  // A CloudAgent computer that has not got the cloudagent package yet: koder is its only command. Else foldrun's.
  let own = false;
  try {
    own = (await import("../src/site.mjs")).wordsBrand().id === "cloudagent";
  } catch {
    /* foldrun's */
  }
  console.log(`${own ? "koder (CloudAgent)" : "foldrun"} ${v}`.trim());
  process.exit(0);
}

// The words go over as typed: bin/foldrun.mjs — this copy's, or a newer staged one it hands over to in
// this same process — splits them with its own verb list (src/koder-args.mjs), so an older installed
// koder never decides for a newer release (Codex). It reads both marks from globalThis.
/** @type {any} */ (globalThis)[Symbol.for("foldrun.koderRaw")] = true;
process.argv = [process.argv[0], path.join(HERE, "foldrun.mjs"), ...args];
await import(pathToFileURL(path.join(HERE, "foldrun.mjs")).href);
