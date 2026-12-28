#!/usr/bin/env node
// CloudAgent's command: `cloudagent` and its alias `koder` in the cloudagent package (owner, 28 Dec 2026: a package
// each; foldrun-infra/docs/cloudagent-koder-plan.md §2). The foldrun package has no such command any more, but
// keeps this file: a CloudAgent install from before the split runs it (its koder command, Claude Desktop's
// settings hold its path), and hands over to the cloudagent package once that is here (src/move.mjs).
//
// `koder` alone opens the coding agent (what `foldrun code` did); `koder <verb>` is every platform verb
// `foldrun <verb>` had: deploy, check, run, eval, login, keys, team, secrets… Which words go where is
// src/koder-args.mjs, applied by bin/foldrun.mjs. The work itself is done by bin/foldrun.mjs, in this process, so the two can never
// drift; it is told it runs as koder (help spelled `koder`).
//
// Only `--version` is answered here, and it names the brand (foldrun, or CloudAgent on a CloudAgent
// computer), so this koder is easy to tell apart from another program of the same name on PATH.

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// KODER_TOKEN, KODER_URL … are koder's names for FOLDRUN_TOKEN, FOLDRUN_URL … (src/brand-words.mjs): folded
// before anything here reads the environment (bin/foldrun.mjs folds again; a second fold finds nothing).
(await import("../src/brand-words.mjs")).foldKoderEnv(process.env);
const args = process.argv.slice(2);

/** @type {any} */ (globalThis)[Symbol.for("foldrun.entry")] = "koder";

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
    console.log(`cloudagent ${v}`.trim());
    process.exit(0);
  }
  // The brand it belongs to (KODER_SITE, else the saved site; offline): a CloudAgent computer reads CloudAgent.
  let brand = "foldrun";
  try {
    brand = (await import("../src/site.mjs")).wordsBrand().name;
  } catch {
    /* foldrun's */
  }
  console.log(`koder (${brand}) ${v}`.trim());
  process.exit(0);
}

// The words go over as typed: bin/foldrun.mjs — this copy's, or a newer staged one it hands over to in
// this same process — splits them with its own verb list (src/koder-args.mjs), so an older installed
// koder never decides for a newer release (Codex). It reads both marks from globalThis.
/** @type {any} */ (globalThis)[Symbol.for("foldrun.koderRaw")] = true;
process.argv = [process.argv[0], path.join(HERE, "foldrun.mjs"), ...args];
await import(pathToFileURL(path.join(HERE, "foldrun.mjs")).href);
