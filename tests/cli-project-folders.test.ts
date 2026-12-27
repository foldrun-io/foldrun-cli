// `foldrun projects folders` (27 Dec 2026): a folder for each project, to open
// in Claude Desktop. What it writes, and above all what it leaves alone.
//
//   node --test tests/cli-project-folders.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { serve } from "./fake-platform.ts";
import { defaultRoot, folderText, readState, syncFolders } from "../src/desktop-folders.mjs";

const CLI = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");
const temp = (t: { after: (f: () => void) => void }) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "folders-"));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
};
const base = { brand: "CloudAgent", platform: "cloudagent", organization: "acme", again: true };
const md = (root: string, name: string) => path.join(root, name, "CLAUDE.md");

test("one folder a project, and a second run changes nothing", (t) => {
  const root = path.join(temp(t), "CloudAgent");
  assert.deepEqual(syncFolders({ ...base, root, names: ["blue", "red-desk"] }).made, ["blue", "red-desk"]);
  const text = fs.readFileSync(md(root, "red-desk"), "utf8");
  assert.equal(text, folderText("red-desk", "CloudAgent", "acme"));
  assert.match(text, /my CloudAgent project "red-desk"/);
  assert.match(text, /knowledge\/<name>\.md/);
  assert.doesNotMatch(text, /koder|foldrun/, "the customer's brand only");
  const again = syncFolders({ ...base, root, names: ["blue", "red-desk"] });
  assert.deepEqual([again.made, again.updated, again.same], [[], [], ["blue", "red-desk"]]);
  assert.deepEqual(readState(root), { platform: "cloudagent", organization: "acme", projects: ["blue", "red-desk"] });
});

test("the person's own notes stay when our part is rewritten, Windows line ends too", (t) => {
  const root = temp(t);
  syncFolders({ ...base, root, names: ["red"] });
  const old = fs.readFileSync(md(root, "red"), "utf8").replace("short questions included", "OLD WORDS");
  fs.writeFileSync(md(root, "red"), `Mine above\n${old}Mine below\n`.replace(/\n/g, "\r\n"));
  assert.deepEqual(syncFolders({ ...base, root, names: ["red"] }).updated, ["red"]);
  assert.equal(fs.readFileSync(md(root, "red"), "utf8"), `Mine above\n${folderText("red", "CloudAgent", "acme")}Mine below\n`);
});

test("a folder, file or link that is not ours is left alone", (t) => {
  const root = temp(t);
  const elsewhere = temp(t);
  fs.mkdirSync(path.join(root, "work"));
  fs.writeFileSync(path.join(root, "work", "plan.txt"), "mine");
  fs.mkdirSync(path.join(root, "own"));
  fs.writeFileSync(md(root, "own"), "my own rules\n");
  fs.writeFileSync(path.join(root, "file"), "a file");
  fs.symlinkSync(elsewhere, path.join(root, "link"), "junction");
  const r = syncFolders({ ...base, root, names: ["con", "file", "link", "own", "work", "../out"] });
  assert.deepEqual(r.left, ["con", "file", "link", "own", "work", "../out"]);
  assert.deepEqual(r.made, []);
  assert.equal(fs.readFileSync(md(root, "own"), "utf8"), "my own rules\n");
  assert.deepEqual(fs.readdirSync(path.join(root, "work")), ["plan.txt"]);
  assert.deepEqual(fs.readdirSync(elsewhere), []);
});

test("a deleted project's folder stays and is named; a removed folder comes back only when asked", (t) => {
  const root = temp(t);
  syncFolders({ ...base, root, names: ["blue", "red"] });
  assert.deepEqual(syncFolders({ ...base, root, names: ["blue"] }).gone, ["red"]);
  assert.ok(fs.existsSync(md(root, "red")));
  fs.rmSync(path.join(root, "blue"), { recursive: true });
  assert.deepEqual(syncFolders({ ...base, root, names: ["blue", "green"], again: false }).made, ["green"]);
  assert.ok(!fs.existsSync(path.join(root, "blue")));
  assert.deepEqual(syncFolders({ ...base, root, names: ["blue", "green"] }).made, ["blue"]);
});

test("another organization's folders are never mixed in", (t) => {
  const root = temp(t);
  syncFolders({ ...base, root, names: ["red"] });
  assert.throws(() => syncFolders({ ...base, root, organization: "other", names: ["red"] }), /holds the projects of acme/);
  assert.throws(() => syncFolders({ ...base, root, platform: "foldrun", names: ["red"] }), /holds the projects of acme/);
});

test("a run that stopped half way leaves the root bound, and folders of another organization are not adopted", (t) => {
  const root = temp(t);
  const mkdir = fs.mkdirSync;
  const broken = t.mock.method(fs, "mkdirSync", ((p: string, o?: object) => {
    if (path.basename(p) === "red") throw new Error("disk full");
    return mkdir(p, o);
  }) as typeof fs.mkdirSync);
  assert.throws(() => syncFolders({ ...base, root, names: ["amber", "red"] }), /disk full/);
  broken.mock.restore();
  assert.deepEqual(fs.readdirSync(root).sort(), [".projects.json", "amber"], "no lock or temporary file stays");
  // What was made before the failure is known, so once removed it stays removed.
  fs.rmSync(path.join(root, "amber"), { recursive: true });
  assert.deepEqual(syncFolders({ ...base, root, names: ["amber"], again: false }).made, []);
  assert.throws(() => syncFolders({ ...base, root, organization: "other", names: ["blue"] }), /holds the projects of acme/);
  syncFolders({ ...base, root, names: ["blue"] });
  fs.rmSync(path.join(root, ".projects.json"));
  assert.deepEqual(syncFolders({ ...base, root, organization: "other", names: ["blue"] }).left, ["blue"]);
  assert.match(fs.readFileSync(md(root, "blue"), "utf8"), /organization "acme"/);
  fs.rmSync(path.join(root, ".projects.json"));
  assert.deepEqual(syncFolders({ ...base, root, brand: "foldrun", platform: "foldrun", names: ["blue"] }).left, ["blue"], "the same name on the other platform");
});

test("the quiet refresh makes nothing where the folders were removed", (t) => {
  const root = path.join(temp(t), "gone");
  assert.deepEqual(syncFolders({ ...base, root, names: ["red"], again: false }).made, []);
  assert.ok(!fs.existsSync(root));
});

test("one run at a time in a root; a lock left behind is taken over", (t) => {
  const root = temp(t);
  syncFolders({ ...base, root, names: ["red"] });
  const lock = path.join(root, ".projects.json.lock");
  fs.mkdirSync(lock);
  assert.throws(() => syncFolders({ ...base, root, names: ["red", "blue"], again: false }), /another run/);
  assert.ok(!fs.existsSync(path.join(root, "blue")) && fs.existsSync(lock));
  const old = new Date(Date.now() - 120_000);
  fs.utimesSync(lock, old, old);
  assert.deepEqual(syncFolders({ ...base, root, names: ["red", "blue"], again: false }).made, ["blue"]);
  assert.ok(!fs.existsSync(lock));
  // Something of the person's under that name is not a lock of ours: kept.
  fs.mkdirSync(lock);
  fs.writeFileSync(path.join(lock, "mine.txt"), "x");
  fs.utimesSync(lock, old, old);
  assert.throws(() => syncFolders({ ...base, root, names: ["red"] }));
  assert.equal(fs.readFileSync(path.join(lock, "mine.txt"), "utf8"), "x");
});

test("a CLAUDE.md closed to others stays closed", { skip: process.platform === "win32" }, (t) => {
  const root = temp(t);
  syncFolders({ ...base, root, names: ["red"] });
  fs.chmodSync(md(root, "red"), 0o600);
  fs.writeFileSync(md(root, "red"), fs.readFileSync(md(root, "red"), "utf8").replace("- If CloudAgent", "- When CloudAgent"));
  assert.deepEqual(syncFolders({ ...base, root, names: ["red"] }).updated, ["red"]);
  assert.equal(fs.statSync(md(root, "red")).mode & 0o777, 0o600);
});

test("a state file that is not ours, or damaged, is never written over", (t) => {
  const root = temp(t);
  for (const text of ['{"mine":1}', "{broken", '{"platform":"cloudagent","organization":"acme","projects":["red",{"name":"blue"}]}']) {
    fs.writeFileSync(path.join(root, ".projects.json"), text);
    assert.throws(() => syncFolders({ ...base, root, names: ["red"] }), /nothing was changed/);
    assert.deepEqual(fs.readdirSync(root), [".projects.json"]);
    assert.equal(fs.readFileSync(path.join(root, ".projects.json"), "utf8"), text);
  }
});

test("a linked state file is left as it is", (t) => {
  const root = temp(t), real = path.join(temp(t), "state.json");
  fs.writeFileSync(real, JSON.stringify({ platform: base.platform, organization: base.organization, projects: [] }));
  fs.symlinkSync(real, path.join(root, ".projects.json"));
  assert.throws(() => syncFolders({ ...base, root, names: ["red"] }), /nothing was changed/);
  assert.ok(fs.lstatSync(path.join(root, ".projects.json")).isSymbolicLink());
});

test("a folder the person made under a deleted project's name is never offered for deletion", (t) => {
  const root = temp(t);
  syncFolders({ ...base, root, names: ["red"] });
  fs.rmSync(path.join(root, "red"), { recursive: true });
  fs.mkdirSync(path.join(root, "red"));
  fs.writeFileSync(path.join(root, "red", "mine.txt"), "mine");
  assert.deepEqual(syncFolders({ ...base, root, names: [] }).gone, []);
});

/** The CLI with a home of its own. */
function run(home: string, args: string[], stdin = "", holdMs = 0): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve) => {
    const child = spawn(process.env.KODER_RUNTIME || process.execPath, [CLI, ...args], {
      env: { ...process.env, HOME: home, USERPROFILE: home, FOLDRUN_HOME: path.join(home, "config"), FOLDRUN_URL: "", FOLDRUN_TOKEN: "", KODER_SITE: "", NO_COLOR: "1" },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("close", (code) => resolve({ stdout, stderr, code: code ?? 1 }));
    child.stdin.write(stdin);
    setTimeout(() => child.stdin.end(), holdMs);
  });
}

test("the command makes them, and `foldrun mcp` adds a project made since, without a word on stdout", async (t) => {
  const home = temp(t);
  let names = ["red"];
  const s = await serve({
    "GET /v1/me": () => ({ organization: "acme", role: "admin" }),
    "GET /v1/projects": () => ({ projects: names.map((name) => ({ name })) }),
    "POST /v1/mcp": (body: string) => ({ jsonrpc: "2.0", id: JSON.parse(body).id, result: {} }),
  });
  t.after(() => s.close());
  const root = defaultRoot({ id: "foldrun" }, home);
  const at = ["--url", s.url, "--token", "k"];
  const ping = `${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" })}\n`;

  await run(home, ["mcp", ...at], ping, 700);
  assert.ok(!fs.existsSync(root), "never made for a person who did not set them up");

  const r = await run(home, ["projects", "folders", "--json", ...at]);
  assert.equal(r.code, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).made, ["red"]);

  names = ["green", "red"];
  const m = await run(home, ["mcp", ...at], ping, 1500);
  assert.equal(m.stdout.trim().split("\n").length, 1, "protocol only");
  assert.ok(fs.existsSync(md(root, "green")));

  const named = await run(home, ["projects", "folders", path.join(home, "else"), ...at]);
  assert.match(named.stdout, /2 project folders in/);
  assert.ok(fs.existsSync(md(path.join(home, "else"), "red")));
});
