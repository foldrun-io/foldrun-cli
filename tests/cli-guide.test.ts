// The coding-agent rules, as Next.js writes them: a managed block in
// AGENTS.md pointing at the docs this CLI ships, and CLAUDE.md importing it.
//
//   node --test tests/cli-guide.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { cli } from "./fake-platform.ts";
import { AGENT_RULES_START, AGENT_RULES_END, agentRulesBlock, hasCurrentAgentRules, rulesProgram, withAgentRules, writeAgentFiles } from "../src/guide.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-guide-"));
// The block spells this computer's brand (its saved site): these tests read none of the developer's (Codex).
process.env.FOLDRUN_HOME = tmp();
delete process.env.KODER_SITE;
delete process.env.KODER_HOME;
const CLI = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");

test("init writes the block into the account AGENTS.md after its frontmatter, and CLAUDE.md as @AGENTS.md", async () => {
  const dir = tmp();
  const r = await cli(["init", path.join(dir, "acct")]);
  assert.equal(r.code, 0, r.out);
  const agents = fs.readFileSync(path.join(dir, "acct", "AGENTS.md"), "utf8");
  assert.ok(agents.startsWith("---\n"), "the frontmatter stays first, so the account's settings still parse");
  assert.ok(agents.includes(agentRulesBlock()));
  assert.equal(fs.readFileSync(path.join(dir, "acct", "CLAUDE.md"), "utf8"), "@AGENTS.md\n");
  // Idempotent: again changes nothing.
  assert.deepEqual(writeAgentFiles(path.join(dir, "acct")), { agentsMd: "unchanged", claudeMd: "unchanged" });
  fs.rmSync(dir, { recursive: true, force: true });
});

test("an old block is replaced in place; the person's text around it is kept byte for byte", () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "AGENTS.md"), `---\ntimezone: Australia/Sydney\n---\n\nWrite plainly.\n\n${AGENT_RULES_START}\nold wording\n${AGENT_RULES_END}\n\nNever quote prices.\n`);
  fs.writeFileSync(path.join(dir, "CLAUDE.md"), "My own Claude notes.\n");
  const r = writeAgentFiles(dir);
  assert.deepEqual(r, { agentsMd: "updated", claudeMd: "updated" });
  const agents = fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8");
  assert.ok(agents.startsWith("---\ntimezone: Australia/Sydney\n---\n\nWrite plainly.\n\n"));
  assert.ok(agents.endsWith(`${AGENT_RULES_END}\n\nNever quote prices.\n`));
  assert.doesNotMatch(agents, /old wording/);
  assert.equal(agents.split(AGENT_RULES_START).length, 2, "one block, never two");
  assert.equal(fs.readFileSync(path.join(dir, "CLAUDE.md"), "utf8"), "My own Claude notes.\n\n@AGENTS.md\n");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("with neither file, both are created; a CLAUDE.md-only folder gets the block in CLAUDE.md", () => {
  const a = tmp();
  assert.deepEqual(writeAgentFiles(a), { agentsMd: "created", claudeMd: "created" });
  const b = tmp();
  fs.writeFileSync(path.join(b, "CLAUDE.md"), "notes\n");
  const r = writeAgentFiles(b);
  assert.equal(r.claudeMd, "updated");
  assert.ok(!fs.existsSync(path.join(b, "AGENTS.md")));
  assert.ok(fs.readFileSync(path.join(b, "CLAUDE.md"), "utf8").includes(agentRulesBlock()));
  for (const d of [a, b]) fs.rmSync(d, { recursive: true, force: true });
});

test("the earlier CLAUDE.md guide block is removed on upgrade", () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, "AGENTS.md"), "---\nname: x\n---\n");
  fs.writeFileSync(path.join(dir, "CLAUDE.md"), "<!-- foldrun:guide v1 -->\n# old long guide\n<!-- /foldrun:guide -->\n");
  writeAgentFiles(dir);
  const claude = fs.readFileSync(path.join(dir, "CLAUDE.md"), "utf8");
  assert.doesNotMatch(claude, /foldrun:guide/);
  assert.match(claude, /@AGENTS\.md/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("guide --check fails without the block and passes after `foldrun guide`", async () => {
  const dir = tmp();
  await cli(["init", path.join(dir, "acct")]);
  fs.writeFileSync(path.join(dir, "acct", "AGENTS.md"), "---\nname: acct\n---\n\nhand-edited, block gone\n");
  const before = await cli(["guide", "--check"], { cwd: path.join(dir, "acct") });
  assert.equal(before.code, 1, before.out);
  const write = await cli(["guide"], { cwd: path.join(dir, "acct") });
  assert.equal(write.code, 0, write.out);
  assert.equal((await cli(["guide", "--check"], { cwd: path.join(dir, "acct") })).code, 0);
  assert.match(fs.readFileSync(path.join(dir, "acct", "AGENTS.md"), "utf8"), /hand-edited, block gone/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("`foldrun check` re-adds the block when a coding agent runs it, as `next dev` does", async () => {
  const dir = tmp();
  await cli(["init", path.join(dir, "acct")]);
  fs.writeFileSync(path.join(dir, "acct", "AGENTS.md"), "---\nname: acct\n---\n");
  const out = await new Promise<string>((resolve) => {
    const child = spawn((process.env.KODER_RUNTIME || process.execPath), [CLI, "check"], { cwd: path.join(dir, "acct"), env: { ...process.env, CLAUDECODE: "1", FOLDRUN_HOME: "/nonexistent", FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1" } });
    let o = "";
    child.stdout.on("data", (d) => (o += d));
    child.stderr.on("data", (d) => (o += d));
    child.on("close", () => resolve(o));
  });
  assert.match(out, /coding-agent rules written for claude-code/);
  assert.ok(fs.readFileSync(path.join(dir, "acct", "AGENTS.md"), "utf8").includes(AGENT_RULES_START));
  fs.rmSync(dir, { recursive: true, force: true });
});

test("`foldrun docs` lists the bundled pages and prints one; an unknown page suggests a near one", async () => {
  const list = await cli(["docs"]);
  assert.equal(list.code, 0, list.out);
  assert.match(list.out, /coding-agents\s+Working with a coding agent/);
  assert.match(list.out, /flows\s+Flows/);
  const page = await cli(["docs", "coding-agents"]);
  assert.equal(page.code, 0, page.out);
  assert.match(page.out, /^# Working with a coding agent/);
  // Its prompt is the sign-in's, as `guide --prompt` prints it: one address, one brand.
  const dir = tmp();
  for (const site of ["foldrun.io", "cloudagent.ir"]) {
    const env = { HOME: dir, FOLDRUN_HOME: path.join(dir, "fr"), KODER_SITE: site };
    const [shown, prompt] = await Promise.all([cli(["docs", "coding-agents"], { cwd: dir, env }), cli(["guide", "--prompt"], { cwd: dir, env })]);
    assert.ok(shown.out.includes(prompt.out.trim()), site);
    assert.equal(shown.out.includes("https://dash.foldrun.io"), site === "foldrun.io", site);
  }
  const local = await cli(["docs", "coding-agents"], { cwd: dir, env: { HOME: dir, FOLDRUN_HOME: path.join(dir, "fr"), KODER_SITE: "", FOLDRUN_URL: "http://localhost:3977" } });
  assert.match(local.out, /login --url http:\/\/localhost:3977`/);
  assert.doesNotMatch(local.out, /dash\.foldrun\.io/);
  fs.rmSync(dir, { recursive: true, force: true });
  const miss = await cli(["docs", "flow"]);
  assert.notEqual(miss.code, 0);
  assert.match(miss.out, /did you mean .*flows/);
});

test("the bundled docs are the customer's: no design records, no operator routes, nothing internal", () => {
  const dir = path.join(import.meta.dirname, "..", "docs");
  const names = fs.readdirSync(dir);
  assert.ok(names.includes("coding-agents.md") && names.includes("flows.md") && names.includes("api.md"));
  for (const n of names) assert.ok(!n.endsWith("-adr.md") && n !== "environment.md" && n !== "README.md", `${n} should not ship`);
  const api = fs.readFileSync(path.join(dir, "api.md"), "utf8");
  assert.doesNotMatch(api, /^## (Super admin|Operator)/m);
  assert.doesNotMatch(api, /^## Operations/m);
  const all = names.map((n) => fs.readFileSync(path.join(dir, n), "utf8")).join("\n");
  for (const word of ["dev.foldrun.io", "stage.foldrun.io", "192.168.", "/etc/foldrun", "box-tunnel"]) {
    assert.ok(!all.includes(word), `the bundled docs mention "${word}"`);
  }
  // The platform's operator, not a "super admin": an account has no such
  // role, and a self-hosted install has no operator console (30 Oct 2026).
  assert.doesNotMatch(all, /super[ -]?admin/i, "the bundled docs say super admin");
});

test("the bundled API guide distinguishes issue and secret inputs from current response fields", () => {
  const api = fs.readFileSync(path.join(import.meta.dirname, "..", "docs", "api.md"), "utf8");
  const row = (route: string) => api.split("\n").find((line) => line.startsWith(`| \`${route}\` |`)) ?? "";
  const issues = row("/v1/issues?status=&project=");
  assert.match(issues, /`project` filters issues by project/);
  assert.match(issues, /`project`\/`projects`/);
  const secrets = row("/v1/secrets?project=");
  assert.match(secrets, /PATCH also takes `projects`/);
  assert.match(secrets, /PUT takes the same `projects`/);
  assert.match(secrets, /responses use `projects` from `2026-12-27`/);
  assert.match(secrets, /audited as `secret\.projects` \(PATCH; `secret\.workspaces` to a caller pinned before `2026-12-29`\)/);
  assert.match(secrets, /The previous names `workspace`, `workspaces` and `ifWorkspaces` \(and `\?workspace=`\) are deprecated/);
});

test("the CLI's own words name the platform's operator, never a super admin", () => {
  const root = path.join(import.meta.dirname, "..");
  for (const f of ["bin/foldrun.mjs", ...fs.readdirSync(path.join(root, "src")).filter((n) => n.endsWith(".mjs")).map((n) => `src/${n}`)]) {
    assert.doesNotMatch(fs.readFileSync(path.join(root, f), "utf8"), /super[ -]?admin/i, `${f} says super admin`);
  }
});

test("the bundled docs match ../foldrun-docs when it is beside this checkout", async () => {
  if (!fs.existsSync(path.join(import.meta.dirname, "..", "..", "foldrun-docs"))) return;
  const out = await new Promise<{ code: number; o: string }>((resolve) => {
    const child = spawn((process.env.KODER_RUNTIME || process.execPath), [path.join(import.meta.dirname, "..", "scripts/sync-docs.mjs"), "--check"]);
    let o = "";
    child.stdout.on("data", (d) => (o += d));
    child.stderr.on("data", (d) => (o += d));
    child.on("close", (code) => resolve({ code: code ?? 1, o }));
  });
  assert.equal(out.code, 0, out.o);
});

// FOL-495: every coding agent on this computer learns to message koder sessions, as a skill.
test("guide --home: a skill for Claude Code and the shared agents folder; a person's own skill is kept; --off takes only foldrun's and stays off", async () => {
  const { SKILL_OWNED, writeAgentHomeFiles } = await import("../src/guide.mjs");
  const home = tmp();
  fs.mkdirSync(path.join(home, ".claude"));
  fs.mkdirSync(path.join(home, ".codex"));
  const env = { HOME: home, FOLDRUN_HOME: path.join(home, "fr") };
  const claude = path.join(home, ".claude", "skills", "foldrun-sessions", "SKILL.md");
  const shared = path.join(home, ".agents", "skills", "foldrun-sessions", "SKILL.md");
  fs.mkdirSync(path.dirname(shared), { recursive: true });
  fs.writeFileSync(shared, "my own skill\n");
  const r = await cli(["guide", "--home"], { env });
  assert.equal(r.code, 0, r.out);
  const text = fs.readFileSync(claude, "utf8");
  assert.ok(text.startsWith("---\nname: foldrun-sessions\n"));
  assert.ok(text.includes(SKILL_OWNED));
  assert.match(text, /Never type into another session's terminal/);
  assert.match(text, /foldrun sessions messages <your-name> --take/);
  assert.doesNotMatch(text, /koder|cloudagent/i);
  assert.equal(fs.readFileSync(shared, "utf8"), "my own skill\n", "a person's skill of the same name is never overwritten");
  assert.match(r.out, /kept \(not foldrun's/);
  // No agent folder → nothing written there.
  const bare = tmp();
  assert.deepEqual(writeAgentHomeFiles(bare, {}).map((x: any) => x.result), ["absent", "absent"]);
  assert.equal(fs.existsSync(path.join(bare, ".agents")), false);
  // --off: foldrun's file goes, the person's stays, and the choice is kept.
  const rm = await cli(["guide", "--home", "--off"], { env });
  assert.equal(rm.code, 0, rm.out);
  assert.equal(fs.existsSync(claude), false);
  assert.equal(fs.readFileSync(shared, "utf8"), "my own skill\n");
  assert.equal(JSON.parse(fs.readFileSync(path.join(home, "fr", "code-prefs.json"), "utf8")).agentSkills, false);
  // FOLDRUN_NO_AGENT_FILES=1 writes nothing.
  assert.deepEqual(writeAgentHomeFiles(home, { FOLDRUN_NO_AGENT_FILES: "1" }), []);
  fs.rmSync(home, { recursive: true, force: true });
  fs.rmSync(bare, { recursive: true, force: true });
});

test("the account rules block points a coding agent at the session inbox, never a terminal", () => {
  assert.match(agentRulesBlock(), /never type into its terminal/);
  // The browser may have changed the project: pull comes before a change, not only after a refused deploy.
  assert.match(agentRulesBlock("foldrun"), /Before you change a project that is already deployed, run `foldrun pull <project>`/);
  assert.match(agentRulesBlock("koder"), /koder sessions messages <your-name> --take/);
});

test("the rules block teaches the brand's own program: foldrun on foldrun, koder on CloudAgent (owner, 15 Dec 2026)", () => {
  const data = tmp();
  const env = (site?: string) => ({ FOLDRUN_HOME: data, ...(site ? { KODER_SITE: site } : {}) });
  assert.equal(rulesProgram(env()), "foldrun");
  assert.equal(rulesProgram(env("foldrun.io")), "foldrun");
  assert.equal(rulesProgram(env("cloudagent.ir")), "koder");
  const f = agentRulesBlock("foldrun");
  assert.match(f, /`foldrun check`/);
  assert.match(f, /`foldrun sessions messages <your-name> --take`/);
  assert.doesNotMatch(f, /`koder /);
  const k = agentRulesBlock("koder");
  assert.match(k, /`koder check`/);
  assert.doesNotMatch(k, /`foldrun /);
  fs.rmSync(data, { recursive: true, force: true });
});

test("the same account prose under the two spellings is the same file to deploy and diff (Codex)", () => {
  const prose = (b: string) => `---\nname: acct\n---\n\n${b}\n\nOur own context.\n`;
  const f = prose(agentRulesBlock("foldrun"));
  const k = prose(agentRulesBlock("cloudagent"));
  assert.notEqual(withAgentRules(f), withAgentRules(k), "written: each keeps its own spelling");
  assert.equal(withAgentRules(f, { compare: true }), withAgentRules(k, { compare: true }));
  assert.notEqual(withAgentRules(f, { compare: true }), withAgentRules(prose(agentRulesBlock("cloudagent")).replace("Our own", "Other"), { compare: true }));
});

test("a block written under the other brand is current, and kept as it is (Codex); koder's is written again", () => {
  const dir = tmp();
  const koder = `---\nname: acct\n---\n\n${agentRulesBlock("koder")}\n`, other = koder.replace(agentRulesBlock("koder"), agentRulesBlock("cloudagent"));
  fs.writeFileSync(path.join(dir, "AGENTS.md"), other);
  fs.writeFileSync(path.join(dir, "CLAUDE.md"), "@AGENTS.md\n");
  assert.equal(rulesProgram(), "foldrun");
  assert.ok(hasCurrentAgentRules(dir));
  assert.deepEqual(writeAgentFiles(dir), { agentsMd: "unchanged", claudeMd: "unchanged" });
  assert.equal(fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8"), other);
  fs.writeFileSync(path.join(dir, "AGENTS.md"), koder);
  assert.equal(writeAgentFiles(dir).agentsMd, "updated", "the retired name");
  assert.doesNotMatch(fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8"), /koder/);
  // An old block is refreshed in this computer's spelling.
  fs.writeFileSync(path.join(dir, "AGENTS.md"), `${AGENT_RULES_START}\nold words\n${AGENT_RULES_END}\n`);
  assert.equal(writeAgentFiles(dir).agentsMd, "updated");
  assert.ok(fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8").includes(agentRulesBlock("foldrun")));
  fs.rmSync(dir, { recursive: true, force: true });
});

test("guide --home refuses --check and --print before writing anything", async () => {
  const home = tmp();
  fs.mkdirSync(path.join(home, ".claude"));
  for (const extra of ["--check", "--print"]) {
    const r = await cli(["guide", "--home", extra], { env: { HOME: home, FOLDRUN_HOME: path.join(home, "fr") } });
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out, /not with --check or --print/);
  }
  assert.equal(fs.existsSync(path.join(home, ".claude", "skills")), false);
  fs.rmSync(home, { recursive: true, force: true });
});

test("guide --prompt prints the start prompt for the dashboard it will sign in to, and writes nothing", async () => {
  const dir = tmp();
  const run = (args: string[], env = {}) => cli(["guide", "--prompt", ...args], { cwd: dir, env: { HOME: dir, FOLDRUN_HOME: path.join(dir, "fr"), KODER_SITE: "foldrun.io", ...env } });
  const f = await run([]);
  assert.equal(f.code, 0, f.out);
  assert.match(f.out, /^Build me an agent on foldrun/);
  assert.match(f.out, /`foldrun login --url https:\/\/dash\.foldrun\.io`/);
  assert.match(f.out, /https:\/\/dash\.foldrun\.io\/dashboard\/NAME\/settings\?tab=secrets/);
  const at = await run(["--url", "http://localhost:3977"]);
  assert.match(at.out, /`foldrun login --url http:\/\/localhost:3977`/);
  assert.doesNotMatch(at.out, /dash\.foldrun\.io/);
  // An API address: its dashboard, where the pages are.
  assert.match((await run(["--url", "https://api.foldrun.dev"])).out, /login --url https:\/\/dash\.foldrun\.dev`/);
  const k = await run([], { KODER_SITE: "cloudagent.ir" });
  assert.match(k.out, /^Build me an agent on CloudAgent/);
  assert.match(k.out, /`koder login --url https:\/\/dash\.cloudagent\.ir`/);
  assert.match(k.out, /https:\/\/docs\.cloudagent\.ir\/en\/coding-agents/);
  assert.doesNotMatch(k.out, /foldrun|%/i);
  // Whatever named the site, its words, program and address are one brand's.
  fs.mkdirSync(path.join(dir, "fr"), { recursive: true });
  fs.writeFileSync(path.join(dir, "fr", "credentials.json"), JSON.stringify({ version: 1, current: "f", profiles: {
    f: { url: "https://api.foldrun.io", app: "https://dash.foldrun.io", token: "t", account: "a", brand: "foldrun" },
    c: { url: "https://api.cloudagent.ir", app: "https://dash.cloudagent.ir", token: "t", account: "a", brand: "cloudagent" },
  } }));
  const cloudagent = /`koder login --url https:\/\/dash\.cloudagent\.ir`/;
  const foldrun = /`foldrun login --url https:\/\/dash\.foldrun\.io`/;
  for (const [what, args, env, want] of [
    ["the site's name, before the profile", [], { KODER_SITE: "cloudagent.ir" }, cloudagent],
    ["the site's address", [], { KODER_SITE: "https://cloudagent.ir/" }, cloudagent],
    ["its dashboard's address", [], { KODER_SITE: "https://dash.cloudagent.ir" }, cloudagent],
    ["foldrun's address", [], { KODER_SITE: "https://foldrun.io" }, foldrun],
    ["an address given wins over the site", ["--url", "https://dash.cloudagent.ir"], {}, cloudagent],
    ["and the other way", ["--url", "https://api.foldrun.io"], { KODER_SITE: "cloudagent.ir" }, foldrun],
    ["a profile named wins over the site", ["--profile", "c"], {}, cloudagent],
    ["no site: the profile", [], { KODER_SITE: "" }, foldrun],
  ] as [string, string[], Record<string, string>, RegExp][]) {
    const r = await run(args, env);
    assert.equal(r.code, 0, `${what}: ${r.out}`);
    assert.match(r.out, want, what);
    assert.doesNotMatch(r.out, want === cloudagent ? /foldrun/i : /koder login|CloudAgent/i, what);
  }
  assert.notEqual((await run([], { KODER_SITE: "https://cloudagent.ir.example.com" })).code, 0, "not a site koder knows");
  assert.equal(fs.existsSync(path.join(dir, "AGENTS.md")), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("the bundled docs are found where the package's path has a space, as a Windows path is no URL path either", async (t) => {
  const root = tmp();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const at = path.join(root, "a folder with a space");
  fs.mkdirSync(at, { recursive: true });
  for (const part of ["src", "docs"]) fs.cpSync(path.join(import.meta.dirname, "..", part), path.join(at, part), { recursive: true });
  fs.symlinkSync(path.join(import.meta.dirname, "..", "node_modules"), path.join(at, "node_modules"), "junction");
  const guide = await import(pathToFileURL(path.join(at, "src", "guide.mjs")).href);
  assert.ok(guide.docPages().length > 20, "every page is listed");
  assert.match(guide.docPage("mcp"), /^# MCP/m);
  // The same on Windows: URL.pathname there is "/C:/…", which is no folder.
  assert.doesNotMatch(fs.readFileSync(path.join(import.meta.dirname, "../src/guide.mjs"), "utf8"), /import\.meta\.url\)\.pathname/);
});

test("koder's hint in an empty list names koder", async (t) => {
  const dir = tmp();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal((await cli(["init", path.join(dir, "acct")])).code, 0);
  assert.equal((await cli(["new", "shop"], { cwd: path.join(dir, "acct") })).code, 0);
  const r = spawnSync(process.execPath, [path.join(import.meta.dirname, "..", "bin/koder.mjs"), "hook", "ls"], {
    cwd: path.join(dir, "acct", "projects", "shop"), encoding: "utf8", env: { ...process.env, KODER_SITE: "cloudagent.ir", NO_COLOR: "1" },
  });
  assert.match(r.stdout, /`koder hook add <name>/, r.stdout + r.stderr);
});
