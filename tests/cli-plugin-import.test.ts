// `foldrun import` of a plugin (foldrun-docs/plugins.md): a folder or a .zip, --list and --remove.
//
//   node --test tests/cli-plugin-import.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, cli } from "./fake-platform.ts";
import { namesHoldPlugin, pluginSource } from "../src/plugin-source.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-cli-plugin-"));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

function plugin(files: Record<string, string> = {}, manifest = "plugin.json") {
  const dir = path.join(fs.mkdtempSync(path.join(tmp, "p-")), "github");
  for (const [f, text] of Object.entries({ [manifest]: '{"name":"github"}', "skills/pr/SKILL.md": "x", ...files })) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), text);
  }
  return dir;
}
const review = (over: Record<string, unknown> = {}) => ({
  dryRun: true, name: "github", displayName: "GitHub", version: "1.2.0", installed: null,
  parts: [{ kind: "skill", name: "pr", dir: "skills/pr" }, { kind: "hook", name: "github", dir: "hooks/github" }],
  hooks: { name: "github", events: ["PreToolUse"] }, secrets: ["GITHUB_TOKEN"],
  findings: [{ rule: "plugin/hook", level: "confirm", file: "hooks.json", message: "PreToolUse runs ./check" }],
  left: [{ part: "agents", reason: "a plugin's agents are not imported" }],
  digest: "d-1", planDigest: "p-1", plan: { add: ["skills/pr/SKILL.md"], overwrite: [], unchanged: [], remove: [], edited: [] },
  blocking: false, installable: true, refusal: null, ...over,
});
const run = (url: string, ...args: string[]) => cli(["import", ...args, "--url", url, "--token", "k"], { env: { HOME: tmp }, cwd: tmp });

test("what a plugin is: its manifest at the top or in the one top folder, in either format, and never a skill", async () => {
  const names = (...p: string[]) => namesHoldPlugin(p.map((x) => ({ path: x })));
  assert.ok(names("plugin.json") && names("a/plugin.json", "a/x") && names("a/.claude-plugin/plugin.json") && names("./a/plugin.json", "__MACOSX/a/._plugin.json"));
  assert.ok(!names("plugin.json", "project.md", "agents/clerk/agent.md"), "a project is one still");
  assert.ok(names("plugin.json", "AGENTS.md", "agents/reviewer.md"));
  assert.ok(!names("tools/plugin.json", "tools/x/tool.md"), "a project's own folder is no wrapper");
  assert.ok(!names("a/plugin.json", "b/x") && !names("SKILL.md", "plugin.json") && !names("agents/w/agent.md"));
  assert.ok(await pluginSource(plugin({}, ".claude-plugin/plugin.json")));
  assert.equal(await pluginSource("claude:notes", { cwd: tmp }), null);
});

test("a folder: .env and .git stay here, a link is refused", async () => {
  const dir = plugin({ ".env": "KEY=s3cret", ".git/config": "x" });
  const src = (await pluginSource(dir))!;
  assert.deepEqual(src.left, [".env"]);
  const { unzip } = (await import("@foldrun/core")) as unknown as { unzip: (b: Buffer) => { path: string }[] };
  assert.deepEqual(unzip(src.bytes).map((e) => e.path).sort(), ["github/plugin.json", "github/skills/pr/SKILL.md"]);
  fs.symlinkSync("/etc/passwd", path.join(dir, "passwd"));
  await assert.rejects(pluginSource(dir), /passwd is a link/);
});

test("a .zip: one that holds an .env is not sent, a large program inside is no matter, a link on the way is refused", async () => {
  const { zip } = (await import("@foldrun/core")) as unknown as { zip: (f: { path: string; data: Buffer }[]) => Buffer };
  const file = (name: string, extra: { path: string; data: Buffer }[]) => {
    const p = path.join(fs.realpathSync(tmp), name);
    fs.writeFileSync(p, zip([{ path: "g/plugin.json", data: Buffer.from("{}") }, ...extra]));
    return p;
  };
  await assert.rejects(pluginSource(file("env.zip", [{ path: "g/.env", data: Buffer.from("K=1") }])), /holds g\/\.env/);
  const big = file("big.zip", [{ path: "g/app.js", data: Buffer.alloc(2 * 1024 * 1024, "x") }]);
  assert.ok(await pluginSource(big));
  const dir = plugin();
  const link = path.join(tmp, "sub", "way");
  fs.mkdirSync(path.dirname(link));
  fs.symlinkSync(path.dirname(dir), link);
  assert.equal(await pluginSource(path.join(link, "github")), null);
  assert.equal(await pluginSource(`${link}/../${path.basename(path.dirname(dir))}/github`), null);
  const through = await run("http://127.0.0.1:9", path.join(link, "github"), "--to", "desk", "--yes");
  assert.equal(through.code, 1);
  assert.match(through.out, /link/);
  await assert.rejects(pluginSource(file("git.zip", [{ path: "g/.GIT/config", data: Buffer.from("x") }])), /\.git folder/);
  assert.equal(await pluginSource(file("package.zip", [{ path: "g/foldrun-package.json", data: Buffer.from("{}") }])), null, "a package stays one");
  // A link in a .zip: its entry says so in the directory's Unix mode.
  const linked = file("linked.zip", [{ path: "g/to", data: Buffer.from("/etc/passwd") }]);
  const raw = fs.readFileSync(linked);
  const at = raw.lastIndexOf(Buffer.from("PK\x01\x02", "latin1"));
  raw.writeUInt8(3, at + 5);
  raw.writeUInt32LE((0o120777 << 16) >>> 0, at + 38);
  fs.writeFileSync(linked, raw);
  await assert.rejects(pluginSource(linked), /g\/to is a link/);
  const both = await cli(["import", "--list", "--remove", "github", "--yes", "--url", "http://127.0.0.1:9", "--token", "k"], { env: { HOME: tmp }, cwd: tmp });
  assert.equal(both.code, 1);
  assert.match(both.out, /one at a time/);
});

test("import: the review is shown, and what was reviewed is what is applied", async () => {
  const s = await serve({ "POST /v1/projects/desk/plugins": (_b, q) => (q.get("dryRun") ? review() : { ...review(), ok: true, written: ["skills/pr/SKILL.md"] }) });
  const r = await run(s.url, plugin(), "--to", "desk", "--yes");
  s.close();
  assert.equal(r.code, 0, r.out);
  const [dry, apply] = s.seen;
  assert.equal(dry!.query.get("dryRun"), "1");
  assert.deepEqual([...apply!.query], [["expect", "d-1"], ["expectPlan", "p-1"]]);
  assert.equal(apply!.body, dry!.body);
  for (const t of [/plugin GitHub 1\.2\.0 from github → project desk/, /left out agents/, /secrets to set: GITHUB_TOKEN/, /PreToolUse runs \.\/check/, /\+ skills\/pr\/SKILL\.md/, /hooks: \[github\]/]) assert.match(r.out, t);
});

test("one that is installed needs --overwrite; a refusal writes nothing", async () => {
  const s = await serve({ "POST /v1/organization/plugins": (_b, q) => (q.get("dryRun") ? review(q.get("update") ? { installed: { version: "1.0.0" }, plan: { add: [], overwrite: ["skills/pr/SKILL.md"], unchanged: [], remove: [], edited: ["skills/pr/SKILL.md", "tools/old/tool.md"] } } : { installed: { version: "1.0.0" }, installable: false, refusal: "github is already installed" }) : { ok: true, written: [] }) });
  const no = await run(s.url, plugin(), "--library", "--yes");
  assert.equal(no.code, 1);
  assert.match(no.out, /already installed — nothing written \(--overwrite replaces it\)/);
  assert.equal(s.seen.length, 1);
  const yes = await run(s.url, plugin(), "--library", "--yes", "--overwrite");
  s.close();
  assert.equal(yes.code, 0, yes.out);
  assert.match(yes.out, /~ skills\/pr\/SKILL\.md edited here: your change is lost/);
  assert.match(yes.out, /= tools\/old\/tool\.md edited here: kept/);
  assert.equal(s.seen.at(-1)!.query.get("update"), "1");
});

test("--remove takes a plugin's name only: nothing that names the project itself is ever asked", async () => {
  const s = await serve({});
  for (const name of ["..", ".", "../..", "a/b", "%2e%2e"]) {
    const r = await run(s.url, "--remove", name, "--to", "desk", "--yes");
    assert.equal(r.code, 1);
    assert.match(r.out, /is not a plugin's name/);
  }
  s.close();
  assert.equal(s.seen.length, 0);
});

test("--list and --remove", async () => {
  const plan = { name: "github", removed: ["skills/pr/SKILL.md"], kept: ["tools/gh/tool.md"], usedBy: [{ agent: "clerk", kind: "hook", name: "github" }], planDigest: "p-9" };
  const s = await serve({
    "GET /v1/projects/desk/plugins": () => ({ plugins: [{ name: "github", version: "1.2.0", parts: [{ kind: "skill", name: "pr", edited: ["SKILL.md"] }] }] }),
    "DELETE /v1/projects/desk/plugins/github": (_b, q) => (q.get("dryRun") ? plan : { ok: true, ...plan }),
  });
  const l = await run(s.url, "--list", "--to", "desk");
  assert.match(l.out, /github 1\.2\.0[\s\S]*skill\s+pr \(1 edited here\)/);
  const r = await run(s.url, "--remove", "github", "--to", "desk", "--yes");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /- skills\/pr\/SKILL\.md[\s\S]*edited here: kept[\s\S]*clerk uses its hook github[\s\S]*removed/);
  assert.equal(s.seen.at(-1)!.query.get("expectPlan"), "p-9");
});
