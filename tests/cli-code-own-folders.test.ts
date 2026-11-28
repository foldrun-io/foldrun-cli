// koder in the home folder (28 Nov 2026): the session's folder may hold
// foldrun's own sign-in folder; the agent's file tools never reach it.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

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
  assert.match(ownFolderCall(walled, "Edit", { file_path: "a.txt", edits: [{ file_path: ".foldrun/credentials.json" }] }), /foldrun's own folder/);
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

test("koder started in the home folder works in ~/koder at a terminal, and a script is refused", async () => {
  const { homeFolderChoice } = await import("../src/commands.mjs");
  const was = process.env.HOME;
  process.env.HOME = home;
  try {
    assert.throws(() => homeFolderChoice(home, false), /home folder, which holds foldrun's sign-in .*mkdir -p ~\/koder/);
    assert.equal(fs.existsSync(path.join(home, "koder")), false, "a refused script makes nothing");
    const to = homeFolderChoice(home, true);
    assert.equal(to, path.join(home, "koder"));
    assert.ok(fs.statSync(to).isDirectory(), "~/koder is made");
    assert.equal(homeFolderChoice(home, true), to, "and used again when it is there");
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
