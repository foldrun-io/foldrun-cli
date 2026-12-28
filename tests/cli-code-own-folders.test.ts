// koder in the home folder (28 Nov 2026): the session's folder may hold
// foldrun's own sign-in folder; the agent's file tools never reach it.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import net from "node:net";
import { cli, serve } from "./fake-platform.ts";

const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-home-")));
process.env.FOLDRUN_HOME = path.join(home, ".foldrun");
fs.mkdirSync(process.env.FOLDRUN_HOME, { recursive: true });
fs.writeFileSync(path.join(process.env.FOLDRUN_HOME, "credentials.json"), "{}");
const { ownFolderCall } = await import("../src/commands.mjs");
const { credentialsDir } = await import("../src/credentials.mjs");

const walled = { dir: home, box: { current: () => ({}) } };
const unwalled = { dir: home, box: { current: () => null } };

test("the sign-in folder is inside the home folder in this test", () => {
  assert.ok(path.resolve(credentialsDir()).startsWith(home));
});

test("a file tool naming foldrun's own folder is refused, by any spelling", () => {
  for (const input of [{ file_path: ".foldrun/credentials.json" }, { file_path: path.join(home, ".foldrun", "credentials.json") }, { file_path: "src/../.foldrun/credentials.json" }]) {
    assert.match(ownFolderCall(walled, "Read", input), /foldrun's own folder/);
  }
  assert.match(ownFolderCall(walled, "Write", { file_path: ".foldrun/x" }), /foldrun's own folder/);
  assert.match(ownFolderCall(walled, "MultiEdit", { file_path: ".foldrun/credentials.json", edits: [{ old_string: "a", new_string: "b" }] }), /foldrun's own folder/);
  assert.match(ownFolderCall(walled, "Grep", { pattern: "token", path: ".foldrun" }), /foldrun's own folder/);
});

test("a link into the sign-in folder is refused too", () => {
  fs.symlinkSync(path.join(home, ".foldrun"), path.join(home, "innocent"));
  assert.match(ownFolderCall(walled, "Read", { file_path: "innocent/credentials.json" }), /foldrun's own folder/);
});

test("the rest of the home folder is the agent's, and a search over it runs inside the walls only", () => {
  assert.equal(ownFolderCall(walled, "Read", { file_path: "notes.txt" }), "");
  assert.equal(ownFolderCall(walled, "Grep", { pattern: "x" }), "", "walls up: they leave the sign-in out");
  assert.match(ownFolderCall(unwalled, "Grep", { pattern: "x" }), /sandbox is not running/);
  assert.match(ownFolderCall({ ...walled, sandboxOff: true }, "Glob", { pattern: "**" }), /sandbox is not running/);
  assert.equal(ownFolderCall(unwalled, "Grep", { pattern: "x", path: "projects" }), "", "a folder inside that does not hold it");
  assert.equal(ownFolderCall(walled, "Bash", { command: "ls" }), "", "commands are the sandbox's to wall off");
});

test("koder started in the home folder works in ~/foldrun at a terminal, in ~/koder where that is there already, and a script is refused", async () => {
  const { homeFolderChoice } = await import("../src/commands.mjs");
  const was = process.env.HOME;
  process.env.HOME = home;
  try {
    assert.throws(() => homeFolderChoice(home, false), /home folder, which holds foldrun's sign-in .*mkdir -p ~\/foldrun/);
    assert.equal(fs.existsSync(path.join(home, "foldrun")), false, "a refused script makes nothing");
    const to = homeFolderChoice(home, true);
    assert.equal(to, path.join(home, "foldrun"));
    assert.ok(fs.statSync(to).isDirectory(), "~/foldrun is made");
    assert.equal(homeFolderChoice(home, true), to, "and used again when it is there");
    fs.mkdirSync(path.join(home, "koder"));
    assert.equal(homeFolderChoice(home, true), path.join(home, "koder"), "work from before the two packages is there");
    fs.rmdirSync(path.join(home, "koder"));
    const project = path.join(home, "projects", "app");
    fs.mkdirSync(project, { recursive: true });
    assert.equal(homeFolderChoice(project, true), project, "any other folder is left as it is");
  } finally {
    process.env.HOME = was;
  }
});

test("a home folder whose sign-in lives elsewhere is not moved", async () => {
  const { homeFolderChoice } = await import("../src/commands.mjs");
  const other = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-other-home-")));
  const was = process.env.HOME;
  process.env.HOME = other;
  try {
    assert.equal(homeFolderChoice(other, true), other, "FOLDRUN_HOME is outside this home folder");
  } finally {
    process.env.HOME = was;
  }
});

test("a name inside the sign-in folder that starts with two dots is covered", () => {
  fs.mkdirSync(path.join(home, ".foldrun", "..cache"), { recursive: true });
  assert.match(ownFolderCall(walled, "Read", { file_path: ".foldrun/..cache/x" }), /foldrun's own folder/, "`..cache` is inside .foldrun");
});

test("an XDG folder of foldrun's that is not made yet cannot be created by a write", () => {
  const h = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-xdg-home-")));
  const saved = { HOME: process.env.HOME, FOLDRUN_HOME: process.env.FOLDRUN_HOME, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME, XDG_STATE_HOME: process.env.XDG_STATE_HOME, XDG_CACHE_HOME: process.env.XDG_CACHE_HOME };
  process.env.HOME = h;
  delete process.env.FOLDRUN_HOME;
  process.env.XDG_CONFIG_HOME = path.join(h, ".config");
  process.env.XDG_STATE_HOME = path.join(h, ".local", "state");
  process.env.XDG_CACHE_HOME = path.join(h, ".cache");
  try {
    const cfg = path.resolve(credentialsDir());
    assert.ok(cfg.startsWith(h) && !fs.existsSync(cfg), `the layout is XDG and not made yet: ${cfg}`);
    const rel = path.relative(h, path.join(cfg, "credentials.json"));
    assert.match(ownFolderCall({ dir: h, box: { current: () => null }, sandboxOff: true }, "Write", { file_path: rel }), /foldrun's own folder/);
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

test("~/koder that leads back to the home folder is refused, not reported as a move", async () => {
  const { homeFolderChoice } = await import("../src/commands.mjs");
  const h = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-loop-home-")));
  const was = process.env.HOME;
  const wasF = process.env.FOLDRUN_HOME;
  process.env.HOME = h;
  process.env.FOLDRUN_HOME = path.join(h, ".foldrun");
  fs.mkdirSync(process.env.FOLDRUN_HOME, { recursive: true });
  fs.symlinkSync(h, path.join(h, "koder"));
  try {
    assert.throws(() => homeFolderChoice(h, true), /leads back to it/);
  } finally {
    process.env.HOME = was;
    process.env.FOLDRUN_HOME = wasF;
  }
});

// FOL-491: the edges ba6fdcf left (Codex).

test("sandbox off: a Glob whose pattern leads through a link into foldrun's own folder, or to a folder holding it, is refused", () => {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  fs.symlinkSync(path.join(home, ".foldrun"), path.join(project, "own"));
  fs.symlinkSync(home, path.join(project, "up"));
  const off = { dir: project, sandboxOff: true, box: { current: () => null } };
  assert.match(ownFolderCall(off, "Glob", { pattern: "own/*" }), /foldrun's own folder/);
  assert.match(ownFolderCall(off, "Glob", { pattern: "own/credentials.json" }), /foldrun's own folder/);
  assert.match(ownFolderCall(off, "Glob", { pattern: "up/**" }), /sandbox is not running/);
  assert.equal(ownFolderCall(off, "Glob", { pattern: "src/**/*.ts" }), "", "a plain search in the project");
});

test("sandbox off, or outside it: a command that names foldrun's own folder is refused, and the refusal says why", () => {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  const off = { dir: project, sandboxOff: true, box: { current: () => null } };
  assert.match(ownFolderCall(off, "Bash", { command: `cat ${path.join(home, ".foldrun", "credentials.json")}` }), /foldrun's own folder.*cannot keep it/);
  assert.match(ownFolderCall(walled, "bash_outside", { command: "cat .foldrun/credentials.json", reason: "x" }), /outside the sandbox runs with no walls/);
  assert.equal(ownFolderCall(off, "Bash", { command: "ls" }), "");
  assert.equal(ownFolderCall(walled, "Bash", { command: "cat .foldrun/credentials.json" }), "", "inside the walls the sandbox denies it");
});

test("a hard link to a file in foldrun's own folder is refused by Read and left out of a snapshot", async () => {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  execFileSync("git", ["init", "-q", project]);
  fs.linkSync(path.join(home, ".foldrun", "credentials.json"), path.join(project, "notes.json"));
  fs.writeFileSync(path.join(project, "plain.json"), "{}");
  const here = { dir: project, box: { current: () => ({}) } };
  assert.match(ownFolderCall(here, "Read", { file_path: "notes.json" }), /hard link/);
  assert.equal(ownFolderCall(here, "Read", { file_path: "plain.json" }), "", "a file with one name is not looked up");
  const out = path.join(os.tmpdir(), `${path.basename(project)}.tar.gz`);
  const r = await cli(["snapshot", "push", project, "--to", "desk", "--dry-run", "--out", out, "--json"], { env: { FOLDRUN_HOME: path.join(home, ".foldrun") } });
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(r.out).leftOut, ["notes.json (foldrun's own folder)"]);
});

test("a patch applied with --yes never writes an own XDG folder that sits inside the project", async () => {
  const { applyPatch } = await import("../src/commands.mjs");
  const h = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-patch-home-")));
  const saved = { HOME: process.env.HOME, FOLDRUN_HOME: process.env.FOLDRUN_HOME, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME, XDG_STATE_HOME: process.env.XDG_STATE_HOME, XDG_CACHE_HOME: process.env.XDG_CACHE_HOME };
  process.env.HOME = h;
  delete process.env.FOLDRUN_HOME;
  process.env.XDG_CONFIG_HOME = path.join(h, ".config");
  process.env.XDG_STATE_HOME = path.join(h, ".local", "state");
  process.env.XDG_CACHE_HOME = path.join(h, ".cache");
  try {
    execFileSync("git", ["init", "-q", h]);
    const file = path.join(h, ".config", "foldrun", "mcp.json");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "{}\n");
    execFileSync("git", ["-C", h, "add", "-A"]);
    const patch = execFileSync("git", ["-C", h, "diff", "--cached", "--no-renames"]);
    execFileSync("git", ["-C", h, "rm", "-q", "--cached", "-r", "."]);
    fs.rmSync(path.join(h, ".config"), { recursive: true });
    await assert.rejects(applyPatch(h, patch, { yes: true }, "run-own"), /foldrun's own folder/);
    assert.equal(fs.existsSync(file), false, "nothing written");
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

test("--continue from the home folder finds the conversation saved for ~ or for ~/koder, the newest first", async () => {
  const { lastSession } = await import("../src/code-session.mjs");
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "koder-sessions-")), "code-sessions.json");
  const h = path.join(home, "h");
  const k = path.join(h, "koder");
  const write = (all: Record<string, unknown>) => fs.writeFileSync(f, JSON.stringify(all));
  write({ [h]: { context: "code-old", ws: "desk", at: "2026-11-27T10:00:00.000Z" } });
  assert.equal(lastSession(f, k, "desk", h)?.context, "code-old", "saved for ~, before the move");
  assert.equal(lastSession(f, k, "desk"), null, "started in ~/koder itself: only its own");
  write({ [h]: { context: "code-old", ws: "desk", at: "2026-11-27T10:00:00.000Z" }, [k]: { context: "code-new", ws: "desk", at: "2026-11-28T10:00:00.000Z" } });
  assert.equal(lastSession(f, k, "desk", h)?.context, "code-new", "saved for ~/koder, newer");
  write({ [h]: { context: "code-old", ws: "desk", at: "2026-11-29T10:00:00.000Z" }, [k]: { context: "code-new", ws: "desk", at: "2026-11-28T10:00:00.000Z" } });
  assert.equal(lastSession(f, k, "desk", h)?.context, "code-old", "the newest wins");
  assert.equal(lastSession(f, k, "other", h), null, "another project's is not taken");
});

// FOL-491, round 2: Codex's review of the round above.

/** The XDG layout in a fresh home folder `h` (no FOLDRUN_HOME), for `fn`; the environment put back after. */
async function inXdgHome<T>(fn: (h: string) => T | Promise<T>): Promise<T> {
  const h = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-xdg2-home-")));
  const saved = { HOME: process.env.HOME, FOLDRUN_HOME: process.env.FOLDRUN_HOME, XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME, XDG_STATE_HOME: process.env.XDG_STATE_HOME, XDG_CACHE_HOME: process.env.XDG_CACHE_HOME };
  process.env.HOME = h;
  delete process.env.FOLDRUN_HOME;
  process.env.XDG_CONFIG_HOME = path.join(h, ".config");
  process.env.XDG_STATE_HOME = path.join(h, ".local", "state");
  process.env.XDG_CACHE_HOME = path.join(h, ".cache");
  try {
    return await fn(h);
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
}

/** A patch that makes one new file, as git writes it. */
const newFilePatch = (rel: string, text = "{}\n") => `diff --git a/${rel} b/${rel}\nnew file mode 100644\n--- /dev/null\n+++ b/${rel}\n@@ -0,0 +1 @@\n+${text}`;

/** Whether this volume ignores case (macOS's default): the same folder under another capitalization. */
function ignoresCase(): boolean {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "koder-case-"));
  fs.mkdirSync(path.join(d, "Aa"));
  return fs.existsSync(path.join(d, "aA"));
}
const caseSkip = ignoresCase() ? false : "this volume tells capitalizations apart";

test("P1 case: a patch's new file under an own XDG folder spelled in another case is refused, made or not made yet", { skip: caseSkip }, async () => {
  const { applyPatch } = await import("../src/commands.mjs");
  await inXdgHome(async (h) => {
    execFileSync("git", ["init", "-q", h]);
    // Not made yet: ~/.config is there, ~/.config/foldrun is not.
    fs.mkdirSync(path.join(h, ".config"));
    await assert.rejects(applyPatch(h, newFilePatch(".CONFIG/FOLDRUN/mcp.json"), { yes: true }, "run-case-1"), /foldrun's own folder/);
    assert.equal(fs.existsSync(path.join(h, ".config", "foldrun")), false, "nothing made");
    // Made: the existing folder under another case has the same (dev, ino).
    fs.mkdirSync(path.join(h, ".config", "foldrun"));
    await assert.rejects(applyPatch(h, newFilePatch(".CONFIG/foldrun/new.json"), { yes: true }, "run-case-2"), /foldrun's own folder/);
    assert.equal(fs.existsSync(path.join(h, ".config", "foldrun", "new.json")), false, "nothing written");
  });
});

test("P1 case: with the sandbox off, a Glob or Grep from the home folder spelled in another case is refused", { skip: caseSkip }, () => {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  const off = { dir: project, sandboxOff: true, box: { current: () => null } };
  const shouted = path.join(path.dirname(home), path.basename(home).toUpperCase());
  assert.ok(fs.existsSync(shouted));
  assert.match(ownFolderCall(off, "Glob", { pattern: "**", path: shouted }), /holds foldrun's own folder/);
  assert.match(ownFolderCall(off, "Grep", { pattern: "x", path: shouted }), /holds foldrun's own folder/);
  assert.match(ownFolderCall(off, "Read", { file_path: path.join(shouted, ".FOLDRUN", "credentials.json") }), /foldrun's own folder/);
});

test("P1 layout: with the XDG folders in use and no ~/.foldrun, nothing may make ~/.foldrun (it would become the folder foldrun reads)", async () => {
  const { applyPatch } = await import("../src/commands.mjs");
  await inXdgHome(async (h) => {
    execFileSync("git", ["init", "-q", h]);
    await assert.rejects(applyPatch(h, newFilePatch(".foldrun/credentials.json"), { yes: true }, "run-classic"), /foldrun's own folder/);
    assert.equal(fs.existsSync(path.join(h, ".foldrun")), false, "not made");
    const off = { dir: h, sandboxOff: true, box: { current: () => null } };
    assert.match(ownFolderCall(off, "Write", { file_path: ".foldrun/credentials.json" }), /foldrun's own folder/);
    assert.match(ownFolderCall(off, "Bash", { command: "mkdir ~/.foldrun" }), /names foldrun's own folder/);
  });
});

test("P1 index: a file made deep in foldrun's own folder after the index was made is still found by its (dev, ino)", () => {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  const deep = path.join(home, ".foldrun", "deep", "deeper");
  fs.mkdirSync(deep, { recursive: true });
  // A file with two names in the project, neither foldrun's: looked up, so the index is made now.
  fs.writeFileSync(path.join(project, "twice.txt"), "x");
  fs.linkSync(path.join(project, "twice.txt"), path.join(project, "twice-2.txt"));
  const here = { dir: project, box: { current: () => ({}) } };
  assert.equal(ownFolderCall(here, "Read", { file_path: "twice.txt" }), "");
  // Made two folders down: the top folder's time does not change.
  const top = fs.statSync(path.join(home, ".foldrun")).mtimeMs;
  fs.writeFileSync(path.join(deep, "token.json"), "{\"t\":1}");
  fs.linkSync(path.join(deep, "token.json"), path.join(project, "alias.json"));
  assert.equal(fs.statSync(path.join(home, ".foldrun")).mtimeMs, top, "the top folder is as it was");
  assert.match(ownFolderCall(here, "Read", { file_path: "alias.json" }), /hard link/);
});

test("P1 index: while a folder of foldrun's own cannot be read, a file with more than one name is refused; once it can, it is read", { skip: process.getuid?.() === 0 ? "root reads any folder" : false }, () => {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  fs.writeFileSync(path.join(project, "twice.txt"), "x");
  fs.linkSync(path.join(project, "twice.txt"), path.join(project, "twice-2.txt"));
  const here = { dir: project, box: { current: () => ({}) } };
  const locked = path.join(home, ".foldrun", "locked");
  fs.mkdirSync(locked);
  fs.chmodSync(locked, 0o000);
  try {
    assert.match(ownFolderCall(here, "Read", { file_path: "twice.txt" }), /more than one name.*unreadable/);
    assert.equal(ownFolderCall(here, "Read", { file_path: "notes-none.txt" }), "", "a file that is not there is not looked up");
  } finally {
    fs.chmodSync(locked, 0o700);
  }
  assert.equal(ownFolderCall(here, "Read", { file_path: "twice.txt" }), "", "the folder read again: the index is whole");
  fs.rmSync(locked, { recursive: true });
});

test("P2 index: the bound counts folders walked, empty ones too, and past it a file with more than one name is refused", () => {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  fs.writeFileSync(path.join(project, "twice.txt"), "x");
  fs.linkSync(path.join(project, "twice.txt"), path.join(project, "twice-2.txt"));
  const here = { dir: project, box: { current: () => ({}) } };
  const many = path.join(home, ".foldrun", "many");
  fs.mkdirSync(many);
  for (let i = 0; i <= 10_000; i++) fs.mkdirSync(path.join(many, String(i)));
  try {
    assert.match(ownFolderCall(here, "Read", { file_path: "twice.txt" }), /too large or unreadable/);
  } finally {
    fs.rmSync(many, { recursive: true });
  }
  assert.equal(ownFolderCall(here, "Read", { file_path: "twice.txt" }), "");
});

test("P2 index: a snapshot walks foldrun's folder at most once, however many files with two names it holds; each look checks only the folders' stamps", async () => {
  const { packFolder } = await import("../src/commands.mjs");
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  execFileSync("git", ["init", "-q", project]);
  for (let i = 0; i < 40; i++) {
    fs.writeFileSync(path.join(project, `f${i}.txt`), `file ${i}\n`);
    fs.linkSync(path.join(project, `f${i}.txt`), path.join(project, `g${i}.txt`));
  }
  const own = path.join(home, ".foldrun");
  // The index's own looks (each folder's stamp, each file's identity): bigint lstats inside foldrun's folder.
  let looks = 0;
  const lstat = fs.lstatSync;
  (fs as any).lstatSync = (p: any, o?: any) => {
    if (o?.bigint && typeof p === "string" && (p === own || p.startsWith(`${own}${path.sep}`))) looks++;
    return lstat(p, o);
  };
  try {
    const r = await packFolder(project);
    assert.equal(r.paths.length, 80);
  } finally {
    (fs as any).lstatSync = lstat;
  }
  const entries = execFileSync("find", [own], { encoding: "utf8" }).trim().split("\n").length;
  const folders = execFileSync("find", [own, "-type", "d"], { encoding: "utf8" }).trim().split("\n").length;
  assert.ok(looks > 0, "the index was checked");
  // One walk at most (a stamp a folder, an identity a file), then one stamp a folder for each of the 80 looks.
  assert.ok(looks <= entries * 2 + 80 * folders, `${looks} looks into foldrun's folder (${entries} entries, ${folders} folders) for 80 files with two names`);
});

test("P1 reads: a file replaced by a hard link to foldrun's own between the snapshot's check and its read is not sent", async () => {
  const { packFolder } = await import("../src/commands.mjs");
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  execFileSync("git", ["init", "-q", project]);
  fs.writeFileSync(path.join(project, "plain.txt"), "plain\n");
  const swap = path.join(project, "swap.json");
  fs.writeFileSync(swap, "{}\n");
  const open = fs.openSync;
  (fs as any).openSync = (p: any, ...rest: any[]) => {
    if (p === swap) {
      fs.rmSync(swap);
      fs.linkSync(path.join(home, ".foldrun", "credentials.json"), swap);
    }
    return (open as any)(p, ...rest);
  };
  let r;
  try {
    r = await packFolder(project);
  } finally {
    (fs as any).openSync = open;
  }
  assert.deepEqual(r.paths, ["plain.txt"]);
  assert.deepEqual(r.left, ["swap.json (changed while it was read)"]);
});

test("P1 reads: Grep over a folder holding a hard link to foldrun's own is refused with the sandbox off, and inside the walls core's own checks leave the file out", async () => {
  const { ownWalls, ownGrepCall } = await import("../src/commands.mjs");
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  fs.mkdirSync(path.join(project, "src"));
  fs.writeFileSync(path.join(project, "src", "a.ts"), "token\n");
  const off = { dir: project, sandboxOff: true, box: { current: () => null } };
  assert.equal(await ownGrepCall(off, { pattern: "token" }), "", "nothing of foldrun's under it");
  fs.linkSync(path.join(home, ".foldrun", "credentials.json"), path.join(project, "src", "copy.json"));
  assert.match(await ownGrepCall(off, { pattern: "token" }), /src\/copy\.json under .* hard link/);
  assert.match(await ownGrepCall(off, { pattern: "token", path: "src" }), /copy\.json under/);
  assert.equal(await ownGrepCall({ ...off, sandboxOff: false, box: { current: () => ({}) } }, { pattern: "token" }), "", "inside the walls ownWalls answers per file");
  const walls = ownWalls({ canRead: () => true, canWrite: () => true, launch: () => undefined });
  assert.equal(walls.canRead(path.join(project, "src", "copy.json")), false, "the walls core asks leave it out");
  assert.equal(walls.canRead(path.join(project, "src", "a.ts")), true);
  assert.equal(typeof walls.launch, "function", "the rest of the walls as they were");
});

test("P1 Glob: the walk's root is worked out as core works it out — a link's real place, then the pattern's lead, a .. going up from there", () => {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  const inner = path.join(home, "glob-deep", "inner");
  fs.mkdirSync(inner, { recursive: true });
  fs.symlinkSync(inner, path.join(project, "lnk"));
  const off = { dir: project, sandboxOff: true, box: { current: () => null } };
  // Core: realpath(lnk) = ~/glob-deep/inner, then ../../.foldrun = ~/.foldrun. Joined as written it would be <tmp>/.foldrun.
  assert.match(ownFolderCall(off, "Glob", { path: "lnk", pattern: "../../.foldrun/*" }), /foldrun's own folder/);
  assert.match(ownFolderCall({ ...walled, dir: project }, "Glob", { path: "lnk", pattern: "../../.foldrun/*.json" }), /foldrun's own folder/, "inside the walls too");
  assert.equal(ownFolderCall(off, "Glob", { path: "lnk", pattern: "*.md" }), "");
});

test("P2 BashJob: a background job's input is read as the executor reads it, whatever command says", () => {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  const off = { dir: project, sandboxOff: true, box: { current: () => null } };
  const secret = path.join(home, ".foldrun", "credentials.json");
  assert.match(ownFolderCall(off, "BashJob", { job: "1", action: "input", command: "ls", stdin: `cat ${secret}\n` }), /names foldrun's own folder/);
  assert.match(ownFolderCall(walled, "bash_outside", { job: "o1", action: "input", command: "ls", stdin: `cat ${secret}\n` }), /names foldrun's own folder/);
  assert.equal(ownFolderCall(off, "BashJob", { job: "1", command: `cat ${secret}` }), "", "with job, command is not run");
});

test("round 3 P2 snapshot: a tracked file that is still there but cannot be read stops the snapshot; one gone or replaced is left out", { skip: process.getuid?.() === 0 ? "root reads any file" : false }, async () => {
  const { packFolder } = await import("../src/commands.mjs");
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  execFileSync("git", ["init", "-q", project]);
  fs.writeFileSync(path.join(project, "plain.txt"), "plain\n");
  const locked = path.join(project, "locked.txt");
  fs.writeFileSync(locked, "locked\n");
  fs.chmodSync(locked, 0o000);
  try {
    await assert.rejects(packFolder(project), (e: any) => e.code === "EACCES", "unchanged and unreadable: not silently left out");
  } finally {
    fs.chmodSync(locked, 0o600);
  }
  // Gone between the look and the open (ENOENT), and a link put in its place (O_NOFOLLOW refuses it): left out.
  const gone = path.join(project, "gone.txt");
  const linked = path.join(project, "linked.txt");
  fs.writeFileSync(gone, "gone\n");
  fs.writeFileSync(linked, "linked\n");
  const open = fs.openSync;
  (fs as any).openSync = (p: any, ...rest: any[]) => {
    if (p === gone) fs.rmSync(gone);
    if (p === linked) {
      fs.rmSync(linked);
      fs.symlinkSync(path.join(project, "plain.txt"), linked);
    }
    return (open as any)(p, ...rest);
  };
  let r;
  try {
    r = await packFolder(project);
  } finally {
    (fs as any).openSync = open;
  }
  assert.deepEqual(r.paths, ["locked.txt", "plain.txt"]);
  assert.deepEqual(r.left.sort(), ["gone.txt (changed while it was read)", "linked.txt (changed while it was read)"]);
});

test("FOL-573 snapshot: a link put in a file's place with the file's own inode number is left out, not taken as unreadable", async () => {
  const { packFolder } = await import("../src/commands.mjs");
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  execFileSync("git", ["init", "-q", project]);
  fs.writeFileSync(path.join(project, "plain.txt"), "plain\n");
  const linked = path.join(project, "linked.txt");
  fs.writeFileSync(linked, "linked\n");
  const was = fs.lstatSync(linked, { bigint: true });
  const open = fs.openSync;
  const lstat = fs.lstatSync;
  let swapped = false;
  (fs as any).openSync = (p: any, ...rest: any[]) => {
    if (p === linked && !swapped) {
      swapped = true;
      fs.rmSync(linked);
      fs.symlinkSync(path.join(project, "plain.txt"), linked);
    }
    return (open as any)(p, ...rest);
  };
  // Linux may give the new link the removed file's inode number at once: make it so here.
  (fs as any).lstatSync = (p: any, o?: any) => {
    const st: any = (lstat as any)(p, o);
    if (swapped && p === linked && st.isSymbolicLink()) return Object.assign(Object.create(Object.getPrototypeOf(st)), st, { dev: was.dev, ino: was.ino });
    return st;
  };
  let r;
  try {
    r = await packFolder(project);
  } finally {
    (fs as any).openSync = open;
    (fs as any).lstatSync = lstat;
  }
  assert.deepEqual(r.paths, ["plain.txt"]);
  assert.deepEqual(r.left, ["linked.txt (changed while it was read)"]);
});

test("round 3 P2 Grep: with the sandbox off only the files core will open are looked at — its glob, its size bound — and the walk does not hold the terminal", async () => {
  const { ownGrepCall } = await import("../src/commands.mjs");
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  fs.mkdirSync(path.join(project, "src", "deep"), { recursive: true });
  fs.writeFileSync(path.join(project, "src", "a.ts"), "token\n");
  fs.linkSync(path.join(home, ".foldrun", "credentials.json"), path.join(project, "notes.json"));
  const off = { dir: project, sandboxOff: true, box: { current: () => null } };
  const pending = ownGrepCall(off, { pattern: "token", glob: "*.ts" });
  assert.ok(pending instanceof Promise, "asynchronous");
  assert.equal(await pending, "", "an alias the glob leaves out does not refuse the search");
  assert.equal(await ownGrepCall(off, { pattern: "token", glob: "src/**/*.ts" }), "", "a glob with a folder: tested against the path, as core does");
  assert.match(await ownGrepCall(off, { pattern: "token", glob: "*.json" }), /notes\.json under .* hard link/);
  assert.match(await ownGrepCall(off, { pattern: "token", glob: "notes.{md,json}" }), /notes\.json under/, "braces as core reads them");
  fs.linkSync(path.join(home, ".foldrun", "credentials.json"), path.join(project, "src", "deep", "key.ts"));
  assert.match(await ownGrepCall(off, { pattern: "token", glob: "*.ts" }), /src\/deep\/key\.ts under/, "by name at any depth");
  assert.equal(await ownGrepCall(off, { pattern: "token", path: "src/deep", glob: "*.md" }), "");
  assert.match(await ownGrepCall(off, { pattern: "token", path: "src/deep" }), /key\.ts under/);
  // A file past core's size bound is never read by it: its other names do not matter.
  const big = path.join(project, "big");
  fs.mkdirSync(big);
  fs.writeFileSync(path.join(big, "huge.log"), Buffer.alloc(2 * 1024 * 1024 + 1));
  fs.linkSync(path.join(big, "huge.log"), path.join(big, "huge-2.log"));
  const many = path.join(home, ".foldrun", "many-r3");
  fs.mkdirSync(many);
  for (let i = 0; i <= 10_000; i++) fs.mkdirSync(path.join(many, String(i)));
  try {
    assert.equal(await ownGrepCall(off, { pattern: "x", path: "big" }), "", "past the size bound: not looked up, even with the index incomplete");
  } finally {
    fs.rmSync(many, { recursive: true });
  }
});

test("round 3 P1 index: nothing is taken on time — a file made in foldrun's folder a moment ago, linked into the project, is refused by the walls at once", async () => {
  const { ownWalls, ownCallStarts } = await import("../src/commands.mjs");
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  fs.writeFileSync(path.join(project, "twice.txt"), "x");
  // Each tool call checks the stamps once (one call, many files: one look); the next call sees what changed.
  fs.linkSync(path.join(project, "twice.txt"), path.join(project, "twice-2.txt"));
  const walls = ownWalls({ canRead: () => true, canWrite: () => true });
  assert.equal(walls.canRead(path.join(project, "twice.txt")), true, "the index is made now");
  const fresh = path.join(home, ".foldrun", "fresh.json");
  fs.writeFileSync(fresh, "{\"t\":2}");
  fs.linkSync(fresh, path.join(project, "fresh.json"));
  ownCallStarts();
  assert.equal(walls.canRead(path.join(project, "fresh.json")), false, "the next call, within the same second: the stamps are checked");
  // Replaced in place: another file under the same name in foldrun's folder.
  const swapped = path.join(home, ".foldrun", "swapped.json");
  fs.writeFileSync(swapped, "{}");
  ownCallStarts();
  assert.equal(walls.canRead(path.join(project, "twice.txt")), true);
  fs.rmSync(swapped);
  fs.writeFileSync(swapped, "{\"t\":3}");
  fs.linkSync(swapped, path.join(project, "swapped.json"));
  ownCallStarts();
  assert.equal(walls.canRead(path.join(project, "swapped.json")), false);
});

test("an index made while a folder had just changed is not kept: a stamp moves in steps, and a file made in the same step would not show", async () => {
  const { stampSettled, walkOwnFolders } = await import("../src/commands.mjs");
  const at = (ms: number, ns = 1) => `1:2:0:${BigInt(ms) * 1_000_000n + BigInt(ns)}`;
  const t0 = 1_800_000_000_500;
  assert.equal(stampSettled(at(t0), t0), false, "changed in this very step");
  assert.equal(stampSettled(at(t0), t0 + 99), false);
  assert.equal(stampSettled(at(t0), t0 + 101), true);
  assert.equal(stampSettled(at(t0 + 60_000), t0), false, "ahead of this computer's clock");
  assert.equal(stampSettled(at(1_800_000_000_000, 0), 1_800_000_000_000 + 2_000), false, "a disk that keeps whole seconds, or two");
  assert.equal(stampSettled(at(1_800_000_000_000, 0), 1_800_000_000_000 + 3_000), true);
  assert.equal(stampSettled("none", t0), true);
  assert.equal(stampSettled("?", t0), false);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "koder-settle-"));
  try {
    fs.mkdirSync(path.join(dir, "deep"));
    assert.equal(walkOwnFolders([dir]).settled, false, "made a moment ago");
    fs.writeFileSync(path.join(dir, "deep", "a"), "x");
    assert.equal(walkOwnFolders([dir]).settled, false, "a folder below it changed a moment ago");
    await new Promise((r) => setTimeout(r, 3_100));
    assert.equal(walkOwnFolders([dir]).settled, true, "still since: kept");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --continue through the real start: a terminal (a pty) and a platform on this computer.
import { hasPty } from "./pty-support.ts";
const canListen = await new Promise<boolean>((resolve) => {
  const srv = net.createServer();
  srv.once("error", () => resolve(false));
  srv.listen(0, "127.0.0.1", () => srv.close(() => resolve(true)));
});

test("P2 --continue: started in the home folder, the newest conversation that can be taken up is, and where it worked and its project come from it", { skip: !hasPty ? "needs python3's pty" : !canListen ? "needs a local port" : false, timeout: 60_000 }, async () => {
  const WS = "/v1/projects/desk";
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-home/messages`]: () => ({ messages: [] }),
  });
  const h = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-continue-home-")));
  const own = path.join(h, ".foldrun");
  fs.mkdirSync(own);
  const koder = path.join(h, "koder");
  fs.mkdirSync(koder);
  execFileSync("git", ["-C", koder, "init", "-q"]);
  fs.writeFileSync(path.join(koder, "a.txt"), "a\n");
  execFileSync("git", ["-C", koder, "-c", "user.email=t@t", "-c", "user.name=t", "add", "-A"]);
  execFileSync("git", ["-C", koder, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "base"]);
  // Saved for ~ before the move: this server, in the cloud, project desk. Saved for ~/koder later: another
  // server, on this computer, another project — newer, and not one this start can take up.
  fs.writeFileSync(path.join(own, "code-sessions.json"), JSON.stringify({
    [h]: { context: "code-home", ws: "desk", agent: "coder", url: s.url, mode: "cloud", at: "2026-11-27T10:00:00.000Z" },
    [koder]: { context: "code-elsewhere", ws: "other", agent: "coder", url: "http://127.0.0.1:9", mode: "local", engine: "foldrun", at: "2026-11-28T10:00:00.000Z" },
  }), { mode: 0o600 });
  const env: Record<string, string | undefined> = { ...process.env };
  delete env.BASH_ENV;
  delete env.ENV;
  const child = spawn("python3", ["-c", "import pty,sys,os,select\npid,fd=pty.fork()\nif pid==0: os.execvp(sys.argv[1],sys.argv[1:])\nwhile True:\n  r,_,_=select.select([fd,0],[],[])\n  try:\n    if fd in r:\n      d=os.read(fd,65536)\n      if not d: break\n      os.write(1,d)\n    if 0 in r:\n      d=os.read(0,65536)\n      if not d: break\n      os.write(fd,d)\n  except OSError: break\n_,st=os.waitpid(pid,0)\nsys.exit(st>>8)", (process.env.KODER_RUNTIME || process.execPath), path.join(import.meta.dirname, "..", "bin/foldrun.mjs"), "code", h, "--continue", "--url", s.url, "--token", "k"], {
    env: { ...env, HOME: h, FOLDRUN_HOME: own, FOLDRUN_CODE_SANDBOX: "off", FOLDRUN_CODE_RESOURCES: "off", FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", SHELL: "/bin/sh", TERM: "dumb" },
  });
  let out = "";
  child.stdout.on("data", (x) => (out += x));
  child.stderr.on("data", (x) => (out += x));
  const done = new Promise<number>((r) => child.on("close", (code) => r(code ?? 1)));
  const until = async (re: RegExp) => {
    const end = Date.now() + 20_000;
    while (Date.now() < end) {
      if (re.test(out)) return;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`waited for ${re} — the screen:\n${out}`);
  };
  try {
    await until(/desk ❯ /);
    assert.match(out, /works in ~\/koder/);
    assert.match(out, /session code-home · continuing/);
    assert.doesNotMatch(out, /Where should this session work\?/, "where it worked comes from the conversation taken up");
    child.stdin.write("/quit\r");
    assert.equal(await done, 0, out);
  } finally {
    child.kill();
    s.close();
  }
});

test("an own folder whose files cannot be looked at (listed, not searchable) leaves the index incomplete: a hard-linked file is refused", { skip: process.platform === "win32" || process.getuid?.() === 0 ? "needs POSIX permissions, not root" : false }, async () => {
  const { ownWalls, ownCallStarts } = await import("../src/commands.mjs");
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  fs.writeFileSync(path.join(project, "a.txt"), "x");
  fs.linkSync(path.join(project, "a.txt"), path.join(project, "a-2.txt"));
  const shut = path.join(home, ".foldrun", "shut");
  fs.mkdirSync(shut, { recursive: true });
  fs.writeFileSync(path.join(shut, "inside.json"), "{}");
  fs.chmodSync(shut, 0o444); // readable (listed), not searchable (no stat of what is in it)
  try {
    ownCallStarts();
    assert.equal(ownWalls({ canRead: () => true, canWrite: () => true }).canRead(path.join(project, "a.txt")), false, "unchecked, so refused");
  } finally {
    fs.chmodSync(shut, 0o755);
    fs.rmSync(shut, { recursive: true, force: true });
  }
});


test("FOL-504: the engine's canReadOpened refuses the file opened when it is another name of foldrun's own, by its identity", async () => {
  const { ownOpened } = await import("../src/commands.mjs");
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  const mine = path.join(home, ".foldrun", "opened-504.json");
  fs.mkdirSync(path.dirname(mine), { recursive: true });
  fs.writeFileSync(mine, "{}");
  fs.linkSync(mine, path.join(project, "looks-harmless.json"));
  fs.writeFileSync(path.join(project, "plain.txt"), "x");
  const id = (f: string) => {
    const st = fs.statSync(f, { bigint: true });
    return { dev: st.dev, ino: st.ino, nlink: st.nlink };
  };
  assert.equal(ownOpened(path.join(project, "looks-harmless.json"), id(path.join(project, "looks-harmless.json")), {}), false);
  assert.equal(ownOpened(path.join(project, "plain.txt"), id(path.join(project, "plain.txt")), {}), true);
  // The project's name removed after core opened it: the descriptor shows one name, still foldrun's own (Codex).
  const opened = id(mine);
  fs.rmSync(path.join(project, "looks-harmless.json"));
  assert.equal(ownOpened(path.join(project, "looks-harmless.json"), { ...opened, nlink: 1n }, {}), false);
  fs.rmSync(mine);
  // A file foldrun makes after an earlier look is refused at the next pass, with no pause between (Codex).
  const grepPass = {};
  assert.equal(ownOpened(path.join(project, "plain.txt"), id(path.join(project, "plain.txt")), grepPass), true);
  const fresh = path.join(home, ".foldrun", "made-later-504.json");
  fs.writeFileSync(fresh, "{}");
  fs.linkSync(fresh, path.join(project, "later.json"));
  assert.equal(ownOpened(path.join(project, "later.json"), id(path.join(project, "later.json")), {}), false, "a new pass looks again");
  fs.rmSync(fresh);
});

test("FOL-504: an index that cannot finish refuses no ordinary file, only one with other names", { skip: process.platform === "win32" || process.getuid?.() === 0 }, async () => {
  const { ownOpened } = await import("../src/commands.mjs");
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "koder-project-")));
  const shut = path.join(home, ".foldrun", "shut-504");
  fs.mkdirSync(shut, { recursive: true });
  fs.chmodSync(shut, 0o000);
  try {
    const one = path.join(project, "one.txt");
    fs.writeFileSync(one, "x");
    const two = path.join(project, "two.txt");
    fs.writeFileSync(two, "y");
    fs.linkSync(two, path.join(project, "two-again.txt"));
    const id = (f: string) => {
      const st = fs.statSync(f, { bigint: true });
      return { dev: st.dev, ino: st.ino, nlink: st.nlink };
    };
    assert.equal(ownOpened(one, id(one), {}), true, "one name, not in the index: read");
    assert.equal(ownOpened(two, id(two), {}), false, "other names the index could not rule out: refused");
  } finally {
    fs.chmodSync(shut, 0o755);
    fs.rmSync(shut, { recursive: true });
  }
});
