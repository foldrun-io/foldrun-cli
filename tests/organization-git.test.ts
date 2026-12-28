import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { initOrganizationGit } from "../src/organization-git.mjs";

test("init commits exactly starter files on main and respects containing repositories and collections", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "organization-init-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const account = path.join(root, "account");
  fs.mkdirSync(account);
  fs.writeFileSync(path.join(account, "AGENTS.md"), "Instructions\n");
  fs.writeFileSync(path.join(account, "personal.txt"), "untracked\n");
  await initOrganizationGit(account, ["AGENTS.md"], null);
  assert.equal(fs.existsSync(path.join(account, ".git")), false);
  const profile = { account: "test", token: "fixture", url: "https://example.test" };
  await initOrganizationGit(account, ["AGENTS.md"], profile, { flat: true, request: async () => new Response() });
  const git = (...args: string[]) => execFileSync("git", ["-C", account, ...args], { encoding: "utf8" }).trim();
  assert.equal(git("branch", "--show-current"), "main");
  assert.equal(git("ls-tree", "-r", "--name-only", "HEAD"), "AGENTS.md");
  const nested = path.join(account, "new");
  fs.mkdirSync(nested);
  await initOrganizationGit(nested, [], profile);
  await initOrganizationGit(root, [], profile);
  assert.equal(fs.existsSync(path.join(nested, ".git")), false);
  assert.equal(fs.existsSync(path.join(root, ".git")), false);
});

test("signed-in init skips Git when its executable is unavailable", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "init-without-git-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const previous = process.env.PATH;
  try {
    process.env.PATH = dir;
    await initOrganizationGit(dir, [], { account: "test", token: "fixture", url: "https://example.test" });
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    if (previous === undefined) delete process.env.PATH;
    else process.env.PATH = previous;
  }
});

test("the Git helper selects the saved key for the requested Organization and brand", async t => {
  const { credential } = await import("../src/organization-git.mjs");
  const { saveCredential } = await import("../src/credentials.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "organization-credentials-"));
  const before = process.env.FOLDRUN_HOME;
  process.env.FOLDRUN_HOME = dir;
  t.after(() => {
    if (before === undefined) delete process.env.FOLDRUN_HOME; else process.env.FOLDRUN_HOME = before;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  saveCredential("https://api.foldrun.dev", { account: "first", token: "fixture-first" });
  saveCredential("https://api.cloudagent.ir", { account: "second", token: "fixture-second" });
  const get = (host: string, org: string, under = "") => credential("get", "protocol=https\nhost=" + host + "\npath=" + under + org + ".git\n\n");
  assert.match(get("git.foldrun.dev", "first"), /password=fixture-first\n/);
  assert.match(get("api.cloudagent.ir", "second", "v1/git/"), /password=fixture-second\n/);
  assert.equal(get("git.foldrun.dev", "second"), "");
  assert.equal(get("elsewhere.invalid", "first"), "");
});

test("signed-in flat init sets the Organization origin and helper without adding credentials to the repo", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flat-origin-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, "AGENTS.md"), "Instructions\n");
  await initOrganizationGit(dir, ["AGENTS.md"], { account: "flat", url: "https://api.cloudagent.ir", brand: "cloudagent", token: "fixture-only" }, { flat: true, request: async () => new Response() });
  const config = fs.readFileSync(path.join(dir, ".git/config"), "utf8");
  assert.match(config, /https:\/\/api\.cloudagent\.ir\/v1\/git\/flat\.git/);
  // Ours alone at this address: the empty one first drops the computer's own helpers, which would keep the key.
  assert.match(config, /\[credential "https:\/\/api\.cloudagent\.ir\/v1\/git\/flat\.git"\]/);
  assert.doesNotMatch(config, /\[credential\]/);
  assert.match(config, /helper = *\n\s*helper = !koder project repo credential/);
  assert.doesNotMatch(config, /fixture-only/);
});

test("disabled installation skips flat and Organization remotes", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "disabled-origin-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const log = t.mock.method(console, "log", () => {});
  const request = async () => Response.json({ error: { type: "not_found_error", message: "Built-in git is not enabled here" } }, { status: 404 });
  for (const flat of [false, true]) {
    await initOrganizationGit(dir, [], { account: "org", url: "https://example.test", token: "fixture" }, { flat, request });
    assert.deepEqual(fs.readdirSync(dir), []);
  }
  assert.equal(log.mock.callCount(), 2);
});
