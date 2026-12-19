import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { initOrganizationGit } from "../src/organization-git.mjs";

test("init commits exactly starter files on main and respects containing repositories and collections", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "organization-init-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const account = path.join(root, "account");
  fs.mkdirSync(account);
  fs.writeFileSync(path.join(account, "AGENTS.md"), "Instructions\n");
  fs.writeFileSync(path.join(account, "personal.txt"), "untracked\n");
  initOrganizationGit(account, ["AGENTS.md"], null);
  const git = (...args: string[]) => execFileSync("git", ["-C", account, ...args], { encoding: "utf8" }).trim();
  assert.equal(git("branch", "--show-current"), "main");
  assert.equal(git("ls-tree", "-r", "--name-only", "HEAD"), "AGENTS.md");
  const nested = path.join(account, "new");
  fs.mkdirSync(nested);
  initOrganizationGit(nested, [], null);
  initOrganizationGit(root, [], null);
  assert.equal(fs.existsSync(path.join(nested, ".git")), false);
  assert.equal(fs.existsSync(path.join(root, ".git")), false);
});
