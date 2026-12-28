// @ts-check
// Which program a person gets when they type this one's command (FOL-266): `cloudagent` in the cloudagent
// package, `koder` in a foldrun package that still answers to it (an install from before 28 Dec 2026). Another
// program called koder exists (a Python coding CLI on PyPI); on a machine with both, the first on PATH wins.
// The checks say which one that is, and how to fix it. "koder" in the names below is whichever command it is.
import { keepLiteral } from "./brand-words.mjs";
import { CLOUDAGENT_COMMAND as CMD, IS_CLOUDAGENT, PACKAGE } from "./package.mjs";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const MJS = `${CMD}.mjs`;
/** This package's own command. */
export const OWN_KODER = fileURLToPath(new URL(`../bin/${MJS}`, import.meta.url));

const real = (/** @type {string} */ p) => {
  try {
    return fs.realpathSync(p);
  } catch {
    return p;
  }
};

/**
 * The first `koder` on PATH, and whether it is this package's.
 * @returns {{ found: null } | { found: string, ours: boolean }}
 */
export function koderOnPath(env = process.env, platform = process.platform, own = OWN_KODER) {
  const names = platform === "win32" ? [`${CMD}.cmd`, `${CMD}.exe`, `${CMD}.ps1`, CMD] : [CMD];
  for (const dir of String(env.PATH ?? env.Path ?? "").split(path.delimiter)) {
    if (!dir) continue;
    for (const n of names) {
      const p = path.join(dir, n);
      let st;
      try {
        st = fs.statSync(p);
      } catch {
        continue;
      }
      if (!st.isFile()) continue;
      // The shell skips a file it cannot run and goes on looking (Codex).
      if (platform !== "win32") {
        try {
          fs.accessSync(p, fs.constants.X_OK);
        } catch {
          continue;
        }
      }
      return { found: p, ours: isOurs(p, platform, own) };
    }
  }
  return { found: null };
}

/** npm links the bin straight to bin/koder.mjs on macOS and Linux; on Windows it writes a small wrapper that names it. */
function isOurs(/** @type {string} */ p, /** @type {string} */ platform, /** @type {string} */ own) {
  if (real(p) === real(own)) return true;
  if (platform !== "win32") return isFoldrunKoder(real(p)) || launcherOf(p);
  try {
    // A wrapper is small: a 4 KB cap keeps a large file that merely names the path from counting (foldrun-bc).
    if (fs.statSync(p).size > 4096) return false;
    return new RegExp(`[\\\\/]${PACKAGE}[\\\\/]bin[\\\\/]${CMD}\\.mjs`).test(fs.readFileSync(p, "utf8"));
  } catch {
    return false;
  }
}

/**
 * A small launcher script that starts foldrun's koder under another runtime (`exec /…/bun "/…/foldrun/bin/koder.mjs"`,
 * as a Bun install writes it, 4 Dec 2026): ours when the file it starts is.
 */
function launcherOf(/** @type {string} */ p) {
  const target = launcherTarget(p);
  return target ? isFoldrunKoder(real(target)) : false;
}
/** The bin/koder.mjs a small shell launcher at `p` starts, if it is one. */
function launcherTarget(/** @type {string} */ p, mjs = MJS) {
  try {
    if (fs.statSync(p).size > 4096) return undefined;
    const text = fs.readFileSync(p, "utf8");
    const e = mjs.replace(".", "\\.");
    // npm's Windows shim: the target beside it ("%dp0%\node_modules\foldrun\bin\<mjs>", Codex).
    const shim = new RegExp(`"%(?:~)?dp0%?\\\\?([^"]*node_modules\\\\(?:foldrun|cloudagent)\\\\bin\\\\${e})"`, "i").exec(text);
    if (shim) return path.join(path.dirname(p), shim[1]);
    if (!text.startsWith("#!")) return undefined;
    // The target quoted (spaces allowed) or bare (Codex: a path with a space in it).
    // A line starting with exec, never a word in a comment (Codex); npm's $basedir from the launcher's folder.
    const m = new RegExp(`^\\s*exec\\s+(?:"[^"]+"|'[^']+'|\\S+)\\s+(?:"([^"]+[\\\\/]bin[\\\\/]${e})"|'([^']+[\\\\/]bin[\\\\/]${e})'|([^"'\\s]+[\\\\/]bin[\\\\/]${e}))`, "m").exec(text);
    const t = m ? m[1] ?? m[2] ?? m[3] : undefined;
    return t ? t.replace(/^\$\{?basedir\}?/, path.dirname(p)) : undefined;
  } catch {
    return undefined;
  }
}

/** This package's command from another install (a global one beside a checkout): bin/<command>.mjs in a package of this name. */
function isFoldrunKoder(/** @type {string} */ file) {
  if (path.basename(file) !== MJS || path.basename(path.dirname(file)) !== "bin") return false;
  try {
    return JSON.parse(fs.readFileSync(path.join(path.dirname(file), "..", "package.json"), "utf8")).name === PACKAGE;
  } catch {
    return false;
  }
}

/** One line for a check: ok, and what to print. */
export function koderLine(env = process.env, platform = process.platform, own = OWN_KODER) {
  const k = koderOnPath(env, platform, own);
  if (IS_CLOUDAGENT) {
    if (k.found === null) return { ok: false, text: `the ${CMD} command is not on PATH — put npm's global folder (\`npm prefix -g\`) on it` };
    if (k.ours) return { ok: true, text: `the coding agent; ${keepLiteral("`koder`", { id: "other" })} is a second name for it` };
    return { ok: false, text: `${keepLiteral(k.found, { id: "other" })} is another program called ${CMD}, found first on PATH — put npm's global folder (\`npm prefix -g\`) ahead of it` };
  }
  // `foldrun code` is the program to run when koder is missing or another one's: kept as written on CloudAgent (Codex).
  const fallback = keepLiteral("`foldrun code`", { id: "other" });
  if (k.found === null) return { ok: true, text: `not on PATH — ${fallback} works the same` };
  if (k.ours) return { ok: true, text: "the short name for `foldrun code`" };
  return {
    ok: false,
    text: `${keepLiteral(k.found, { id: "other" })} is another program called koder, found first on PATH — use ${fallback}, or put npm's global folder (\`npm prefix -g\`) ahead of it on PATH`,
  };
}

/** Whether koder on PATH is ours and new enough for platform verbs (a launcher's version is its target's: Bun's
 *  launcher may sit apart from the checkout, Codex). Asked once per process. */
let koderOk = /** @type {boolean | undefined} */ (undefined);
export function koderUsable() {
  if (koderOk !== undefined) return koderOk;
  const k = koderOnPath();
  return (koderOk = Boolean(k.found && k.ours && koderTakesVerbs(launcherTarget(String(k.found)) ?? String(k.found))));
}
/** Whether foldrun is on PATH as a program that runs (not a folder, not a file without the execute bit; Codex). */
let foldrunOk = /** @type {boolean | undefined} */ (undefined);
let foldrunFile = "";
const PKG = real(path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
/** The package folder a command file runs: its own when it links to bin/*.mjs, else a launcher's target's. */
const pkgOf = (/** @type {string} */ f, /** @type {string} */ mjs) => {
  const r = real(f);
  if (path.basename(r) === mjs) return real(path.join(path.dirname(r), ".."));
  const t = launcherTarget(f, mjs);
  return t ? real(path.join(path.dirname(t), "..")) : "";
};
/** Whether the foldrun on PATH is this very installation (unknown counts as yes: no other copy proven). */
export function foldrunIsThisCopy(root = PKG) {
  if (!foldrunRuns() || !foldrunFile) return false;
  const p = pkgOf(foldrunFile, "foldrun.mjs");
  return !p || p === real(root);
}
export function foldrunRuns() {
  if (foldrunOk !== undefined) return foldrunOk;
  const dirs = String(process.env.PATH ?? process.env.Path ?? "").split(path.delimiter).filter(Boolean);
  const names = process.platform === "win32" ? ["foldrun.cmd", "foldrun.exe", "foldrun.ps1", "foldrun"] : ["foldrun"];
  // A program that runs, and ours (Codex): npm's link to bin/foldrun.mjs, or a small wrapper that names it.
  const ours = (/** @type {string} */ f) => {
    try {
      if (!fs.statSync(f).isFile()) return false;
      if (process.platform !== "win32") fs.accessSync(f, fs.constants.X_OK);
      const isFoldrun = (/** @type {string} */ r) => path.basename(r) === "foldrun.mjs" && path.basename(path.dirname(r)) === "bin" && JSON.parse(fs.readFileSync(path.join(path.dirname(r), "..", "package.json"), "utf8")).name === "foldrun";
      if (isFoldrun(real(f))) return true;
      // A small launcher: the target it execs, checked as above (never a name in a comment, Codex).
      if (fs.statSync(f).size > 4096) return false;
      // The forms we make: a shell line starting with exec, or npm's Windows shim ("%dp0%\…\bin\foldrun.mjs").
      const text = fs.readFileSync(f, "utf8");
      const m = /^\s*exec\s+(?:"[^"]+"|'[^']+'|\S+)\s+(?:"([^"]+[\\/]bin[\\/]foldrun\.mjs)"|'([^']+[\\/]bin[\\/]foldrun\.mjs)'|([^"'\s]+[\\/]bin[\\/]foldrun\.mjs))/m.exec(text);
      const shim = process.platform === "win32" ? /"%(?:~)?dp0%?\\?([^"]*node_modules\\foldrun\\bin\\foldrun\.mjs)"/i.exec(text) : null;
      // npm's POSIX shim names its target from its own folder ("$basedir/../lib/…", Codex).
      const raw = m ? m[1] ?? m[2] ?? m[3] : undefined;
      const target = raw ? raw.replace(/^\$\{?basedir\}?/, path.dirname(f)) : shim ? path.join(path.dirname(f), shim[1]) : undefined;
      return target ? isFoldrun(real(target)) : false;
    } catch {
      return false;
    }
  };
  // The first foldrun on PATH that runs decides (a file without the execute bit is skipped, as the shell skips it):
  // someone else's there is what a pasted `foldrun` would run.
  const runnable = (/** @type {string} */ f) => {
    try {
      if (!fs.statSync(f).isFile()) return false;
      if (process.platform !== "win32") fs.accessSync(f, fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  };
  for (const d of dirs) for (const n of names) {
    const f = path.join(d, n);
    if (runnable(f)) {
      foldrunFile = f;
      return (foldrunOk = ours(f));
    }
  }
  return (foldrunOk = false);
}
/** Whether a command to copy must name foldrun rather than koder: koder is not usable here and foldrun runs. Never in
 *  the cloudagent package: foldrun is another package there, with accounts of its own. */
export const foldrunNeeded = () => !IS_CLOUDAGENT && !koderUsable() && foldrunRuns();
/** Whether the koder at `file` runs platform verbs (`koder gateway …`): 49.2.0 or newer, as cloudagent.ir's
 *  setup asks (KODER_PLATFORM_MIN); an older one reads `gateway` as a folder (Codex). */
function koderTakesVerbs(/** @type {string} */ file) {
  // bin/koder.mjs's package; else, for npm's Windows wrapper (koder.cmd) or a launcher in a prefix's bin,
  // the package npm put beside it (Codex).
  const dir = path.dirname(file);
  const candidates = [path.join(dir, "node_modules", PACKAGE, "package.json"), path.join(dir, "..", "lib", "node_modules", PACKAGE, "package.json")];
  try {
    candidates.unshift(path.join(path.dirname(fs.realpathSync(file)), "..", "package.json"));
  } catch {}
  for (const f of candidates) {
    try {
      const j = JSON.parse(fs.readFileSync(f, "utf8"));
      if (j.name !== PACKAGE) continue;
      const [a, b] = String(j.version ?? "").split(".").map(Number);
      return a > 49 || (a === 49 && b >= 2);
    } catch {}
  }
  return false;
}

/** This copy as a command to paste, for when neither name runs it here (no koder of ours, no foldrun of ours;
 *  Codex): the running runtime and entry point, shell-quoted; "" otherwise. Asked once per process. */
let copyCmd = /** @type {string | undefined} */ (undefined);
export function thisCopyCommand() {
  if (copyCmd !== undefined) return copyCmd;
  return (copyCmd = !koderUsable() && (IS_CLOUDAGENT || !foldrunRuns()) ? thisCopyInvocation() : "");
}
/** This copy's runtime and entry point as a command to paste, shell-quoted (PowerShell: the call operator). */
export function thisCopyInvocation() {
  const win = process.platform === "win32";
  const q = (/** @type {string} */ v) => (win ? `'${v.replaceAll("'", "''")}'` : `'${v.replaceAll("'", "'\\''")}'`);
  const cmd = `${q(process.execPath)} ${q(process.argv[1] ?? OWN_KODER)}`;
  return win ? `& ${cmd}` : cmd;
}
/** Whether the koder on PATH is this very installation (its package folder is `root`: the installation this copy
 *  runs as, which after a handover is the one that handed over, Codex). */
export function koderIsThisCopy(root = PKG) {
  const k = koderOnPath();
  if (!k.found) return false;
  // npm's Windows shim and others resolved to their package; unknown counts as this copy (Codex).
  const p = pkgOf(String(k.found), MJS);
  return !p || p === real(root);
}
