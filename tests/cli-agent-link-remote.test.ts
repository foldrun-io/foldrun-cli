// `foldrun agent link <agent> --remote <name> --card <url>` and `unlink --remote`:
// one outside A2A agent in its remotes:, the same line the platform PATCH writes.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = path.join(import.meta.dirname, "..");
const CLI = path.join(ROOT, "bin/foldrun.mjs");
const ENV = { ...process.env, FOLDRUN_DATA: undefined, FOLDRUN_URL: undefined, FOLDRUN_TOKEN: undefined, FOLDRUN_HOME: "/nonexistent/foldrun-home", NO_COLOR: "1" };

const LEAD = `---\nname: lead\ndescription: The lead.\nmodel: haiku\ntools: [read]\n---\n\nYou are the lead.\n`;
const READER = `---\nname: reader\nmodel: haiku\ntools: [code]\n---\n\nYou read.\n`;

function desk() {
  const root = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-link-remote-")), "acme");
  spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, "init", root, "--workspace", "main"], { encoding: "utf8", env: ENV });
  const ws = path.join(root, "workspaces/main");
  for (const d of ["flows", "agents", "evals"]) fs.rmSync(path.join(ws, d), { recursive: true, force: true });
  const file = (a: string) => path.join(ws, "agents", a, "agent.md");
  for (const [a, text] of [["lead", LEAD], ["reader", READER]]) {
    fs.mkdirSync(path.dirname(file(a)), { recursive: true });
    fs.writeFileSync(file(a), text);
  }
  return { root, file };
}

const cli = (cwd: string, args: string[]) => spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, ...args], { cwd, encoding: "utf8", env: ENV });


test("--remote adds an outside agent to remotes:, replaces it by name, and unlink takes it out", () => {
  const { root, file } = desk();
  const add = cli(root, ["agent", "link", "lead", "--remote", "checker", "--card", "https://agents.example.com/.well-known/agent-card.json", "--secret", "CHECK_TOKEN"]);
  assert.equal(add.status, 0, add.stdout + add.stderr);
  let text = fs.readFileSync(file("lead"), "utf8");
  assert.match(text, /^remotes: \[\{"name":"checker","card":"https:\/\/agents\.example\.com\/\.well-known\/agent-card\.json","secret":"CHECK_TOKEN"\}\]$/m);
  assert.match(text, /tools: \[read\]/);

  const again = cli(root, ["agent", "link", "lead", "--remote", "checker", "--card", "https://other.example.com/card.json"]);
  assert.equal(again.status, 0, again.stdout + again.stderr);
  text = fs.readFileSync(file("lead"), "utf8");
  assert.equal((text.match(/"checker"/g) ?? []).length, 1);
  assert.match(text, /other\.example\.com/);

  const off = cli(root, ["agent", "unlink", "lead", "--remote", "checker"]);
  assert.equal(off.status, 0, off.stdout + off.stderr);
  assert.doesNotMatch(fs.readFileSync(file("lead"), "utf8"), /remotes:/);
});

test("--remote without --card is refused and writes nothing", () => {
  const { root, file } = desk();
  const before = fs.readFileSync(file("lead"), "utf8");
  const r = cli(root, ["agent", "link", "lead", "--remote", "checker"]);
  assert.notEqual(r.status, 0);
  assert.match(r.stdout + r.stderr, /--card is required/);
  assert.equal(fs.readFileSync(file("lead"), "utf8"), before);
});

test("--remote keeps a comment after the list, refuses a plain-http card and mixed modes (Codex)", () => {
  const { root, file } = desk();
  fs.writeFileSync(file("lead"), "---\nname: lead\ndescription: The lead.\nremotes:\n  - name: ' old '\n    card: https://old.example.com/card.json\n\n# what it may use\ntools: [read]\n---\n\nYou lead.\n");
  const off = cli(root, ["agent", "unlink", "lead", "--remote", "old"]);
  assert.equal(off.status, 0, off.stdout + off.stderr);
  const text = fs.readFileSync(file("lead"), "utf8");
  assert.doesNotMatch(text, /remotes:/);
  assert.match(text, /# what it may use\ntools: \[read\]/);

  const before = fs.readFileSync(file("lead"), "utf8");
  const http = cli(root, ["agent", "link", "lead", "--remote", "x", "--card", "http://plain.example.com/card.json"]);
  assert.notEqual(http.status, 0);
  assert.match(http.stdout + http.stderr, /https/);
  const mixed = cli(root, ["agent", "link", "lead", "--remote", "x", "--card", "https://a.example.com/card.json", "--subagent", "reader"]);
  assert.notEqual(mixed.status, 0);
  assert.match(mixed.stdout + mixed.stderr, /--remote goes alone/);
  assert.equal(fs.readFileSync(file("lead"), "utf8"), before);
});

test("--remote: a comment inside the list is refused, never lost; blank lines between entries are inside it; a bare --secret is refused (Codex)", () => {
  const { root, file } = desk();
  const commented = "---\nname: lead\ndescription: The lead.\nremotes:\n  - name: a\n    card: https://a.example.com/card.json\n\n# the second\n  - name: b\n    card: https://b.example.com/card.json\ntools: [read]\n---\n\nYou lead.\n";
  fs.writeFileSync(file("lead"), commented);
  const refused = cli(root, ["agent", "unlink", "lead", "--remote", "a"]);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stdout + refused.stderr, /comments inside it/);
  assert.equal(fs.readFileSync(file("lead"), "utf8"), commented);
  fs.writeFileSync(file("lead"), commented.replace("# the second\n", ""));
  const off = cli(root, ["agent", "unlink", "lead", "--remote", "a"]);
  assert.equal(off.status, 0, off.stdout + off.stderr);
  const text = fs.readFileSync(file("lead"), "utf8");
  assert.match(text, /^remotes: \[\{"name":"b","card":"https:\/\/b\.example\.com\/card\.json"\}\]$/m);
  assert.doesNotMatch(text, /- name: b/);
  const bare = cli(root, ["agent", "link", "lead", "--remote", "b", "--card", "https://b.example.com/card.json", "--secret"]);
  assert.notEqual(bare.status, 0);
  assert.match(bare.stdout + bare.stderr, /--secret takes/);
});
