// `foldrun import` of a skill (owner, 14 Dec 2026; foldrun-infra docs/skill-import-plan.md):
// a folder, a .skill, claude:<name>, codex:<name>; the review shown, refused on a blocking
// finding, applied only with the digest that was reviewed.
//
//   node --test tests/cli-skill-import.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, cli, failing } from "./fake-platform.ts";
import { API_VERSION } from "../src/commands.mjs";
import { skillSource, listSkillHome, skillRoots, namesHoldSkill, skillBytes, oneLine } from "../src/skill-source.mjs";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-cli-skill-import-"));
// Its fixtures (12 MB of them for the size limit) gone however the file is run (Codex).
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** A home with a Claude Code and a Codex skills folder in it. */
function home() {
  const h = fs.mkdtempSync(path.join(tmp, "home-"));
  const skill = (dir: string, name: string, description = `does ${name}`) => {
    fs.mkdirSync(path.join(dir, name, "scripts"), { recursive: true });
    fs.writeFileSync(path.join(dir, name, "SKILL.md"), `---\nname: ${name}\ndescription: ${description}\n---\n\nDo ${name}.\n`);
    fs.writeFileSync(path.join(dir, name, "scripts", "run.sh"), "echo hi\n");
  };
  const claude = path.join(h, ".claude", "skills");
  const codex = path.join(h, ".codex", "skills");
  const agents = path.join(h, ".agents", "skills");
  for (const d of [claude, codex, agents]) fs.mkdirSync(d, { recursive: true });
  skill(claude, "pdf-tidy", "Tidies PDFs");
  skill(claude, "notes");
  skill(codex, "review");
  skill(agents, "shared");
  skill(agents, "review", "the second one of that name");
  // Not skills: a folder with no SKILL.md, a file, a dot-folder, and a link out.
  fs.mkdirSync(path.join(claude, "empty"));
  fs.writeFileSync(path.join(claude, "README.md"), "x");
  skill(codex, ".system");
  const outside = path.join(h, "elsewhere");
  skill(outside, "secret-skill");
  fs.symlinkSync(path.join(outside, "secret-skill"), path.join(claude, "linked"));
  return { h, claude, codex, agents, outside };
}

const env = (h: string) => ({ HOME: h, CLAUDE_CONFIG_DIR: "", CODEX_HOME: "" }) as NodeJS.ProcessEnv;

test("claude: and codex: list only real skill folders — never a link, a dot-folder or a folder without SKILL.md", () => {
  const { h, claude: cl } = home();
  if (process.platform !== "win32") {
    // A name with a backslash cannot be picked (no skill name holds one): not offered.
    fs.mkdirSync(path.join(cl, "odd\\name"));
    fs.writeFileSync(path.join(cl, "odd\\name", "SKILL.md"), "x");
  }
  const e = env(h);
  assert.deepEqual(listSkillHome("claude", e, h).map((x) => x.name), ["notes", "pdf-tidy"]);
  assert.equal(listSkillHome("claude", e, h).find((x) => x.name === "pdf-tidy")?.description, "Tidies PDFs");
  fs.writeFileSync(path.join(h, ".claude", "skills", "notes", "SKILL.md"), "---\nname: notes\ndescription: >-\n  Keeps notes\n  tidy.\nother: x\n---\n");
  assert.equal(listSkillHome("claude", e, h).find((x) => x.name === "notes")?.description, "Keeps notes tidy.");
  // ~/.codex/skills first, then ~/.agents/skills; the first of a name wins.
  const codex = listSkillHome("codex", e, h);
  assert.deepEqual(codex.map((x) => x.name), ["review", "shared"]);
  assert.equal(codex[0]!.root, path.join(h, ".codex", "skills"));
});

test("$CLAUDE_CONFIG_DIR and $CODEX_HOME are where the skills are read from", () => {
  const { h } = home();
  const cfg = path.join(h, "cfg");
  fs.mkdirSync(path.join(cfg, "skills", "other"), { recursive: true });
  fs.writeFileSync(path.join(cfg, "skills", "other", "SKILL.md"), "---\nname: other\n---\n");
  assert.deepEqual(skillRoots("claude", { CLAUDE_CONFIG_DIR: cfg }, h), [path.join(cfg, "skills")]);
  assert.deepEqual(listSkillHome("claude", { CLAUDE_CONFIG_DIR: cfg }, h).map((x) => x.name), ["other"]);
  assert.deepEqual(skillRoots("codex", { CODEX_HOME: cfg }, h), [path.join(cfg, "skills"), path.join(h, ".agents", "skills")]);
  // A `..` in the setting is not normalised into another folder: nothing is read from it.
  const { h: h2, claude: c2 } = home();
  const dotted = { HOME: h2, CLAUDE_CONFIG_DIR: `${h2}/elsewhere/../.claude`, CODEX_HOME: "" } as NodeJS.ProcessEnv;
  assert.ok(skillRoots("claude", dotted, h2)[0]?.includes(".."));
  assert.deepEqual(listSkillHome("claude", dotted, h2), []);
  assert.ok(fs.existsSync(path.join(c2, "notes")));
});

test("a source: claude:<name>, codex:<name>, no name, a folder, a .skill — and a link is refused, never followed", async () => {
  const { h, claude } = home();
  const o = { env: env(h), home: h, cwd: tmp };
  assert.deepEqual(await skillSource("claude:", o), { kind: "list", from: "claude" });
  assert.deepEqual(await skillSource("codex:", o), { kind: "list", from: "codex" });
  const { seen, ...named } = (await skillSource("claude:pdf-tidy", o)) as { seen: { real: string } };
  assert.deepEqual(named, { kind: "folder", from: "claude", dir: path.join(claude, "pdf-tidy"), label: "claude:pdf-tidy" });
  assert.equal(seen.real, fs.realpathSync(path.join(claude, "pdf-tidy")), "the folder as checked, to be read as it was");
  assert.equal(((await skillSource("codex:shared", o)) as { dir: string }).dir, path.join(h, ".agents", "skills", "shared"));
  await assert.rejects(skillSource("claude:linked", o), /is a link — foldrun never follows a link/);
  await assert.rejects(skillSource("claude:../elsewhere", o), /named by its folder/);
  await assert.rejects(skillSource("claude:.hidden", o), /named by its folder/);
  await assert.rejects(skillSource("claude:empty", o), /has no SKILL\.md/);
  await assert.rejects(skillSource("claude:nope", o), /no Claude Code skill named nope .*there: notes, pdf-tidy/);
  // A folder here.
  const folder = path.join(claude, "notes");
  assert.equal((await skillSource(folder, o)).kind, "folder");
  await assert.rejects(skillSource(path.join(claude, "linked"), o), /is a link/);
  await assert.rejects(skillSource(path.join(claude, "empty"), o), /has no SKILL\.md/);
  const file = path.join(tmp, "x.skill");
  fs.writeFileSync(file, "PK");
  await assert.rejects(skillSource(file, o), /not a zip whose list of files can be read here/);
  fs.writeFileSync(file, (await import("@foldrun/core") as unknown as { zip: (e: Array<{ path: string; data: Buffer }>) => Buffer }).zip([{ path: "SKILL.md", data: Buffer.from("x") }]));
  assert.equal((await skillSource(file, o)).kind, "archive");
  // A .zip is a skill by its names, else the package it always was.
  const { zip: makeZip } = (await import("@foldrun/core")) as unknown as { zip: (e: Array<{ path: string; data: Buffer }>) => Buffer };
  const zip = path.join(tmp, "x.zip");
  const kindOf = async (entries: Array<[string, Buffer | string]>) => {
    fs.writeFileSync(zip, makeZip(entries.map(([p, d]) => ({ path: p, data: Buffer.from(d) }))));
    return (await skillSource(zip, o)).kind;
  };
  assert.equal(await kindOf([["notes/SKILL.md", "x"], ["notes/a.md", "y"]]), "archive");
  assert.equal(await kindOf([["foldrun-package.json", "{}"], ["SKILL.md", "x"]]), "package");
  assert.equal(await kindOf([["project/foldrun-package.json", "{}"], ["project/SKILL.md", "x"]]), "package");
  for (const marker of ["projects", "workspaces"]) {
    await assert.rejects(kindOf([["SKILL.md", "x"], [`${marker}/desk/AGENTS.md`, "project"]]), /cannot be told/);
    const bytes = makeZip([{ path: "SKILL.md", data: Buffer.from("skill") }, { path: `${marker}/desk/AGENTS.md`, data: Buffer.from("project") }]);
    await assert.rejects(skillBytes({ kind: "archive", bytes }), /cannot be told/);
    const ambiguous = path.join(tmp, `marker-${marker}`);
    fs.mkdirSync(path.join(ambiguous, marker, "desk"), { recursive: true });
    fs.writeFileSync(path.join(ambiguous, "SKILL.md"), "skill");
    fs.writeFileSync(path.join(ambiguous, marker, "desk/AGENTS.md"), "project");
    await assert.rejects(skillSource(ambiguous, o), /cannot be told/);
    await assert.rejects(skillBytes({ kind: "folder", dir: ambiguous }), /cannot be told/);
  }
  // Its kind is told by its names alone: a file past the skill limits keeps it a skill, refused by the skill review.
  assert.equal(await kindOf([["SKILL.md", "x"], ["scripts/big.bin", Buffer.alloc(6 * 1024 * 1024)]]), "archive");
  // Not a zip this can read the list of: never sent unseen, a package or not (Codex).
  // Sent as a package, nothing that holds a .git folder or a .env leaves (Codex).
  await assert.rejects(kindOf([["repo/.git/config", "x"], ["repo/my-skill/SKILL.md", "x"]]), /\.git folder/);
  await assert.rejects(kindOf([["agents/a/agent.md", "x"], ["agents/a/prod.env", "K=1"]]), /an \.env file may hold secrets/);
  fs.writeFileSync(zip, "PK not a zip");
  await assert.rejects(skillSource(zip, o), /not a zip whose list of files can be read here/);
  fs.writeFileSync(zip, "PK unlisted SKILL.md .env");
  await assert.rejects(skillSource(zip, o), /not a zip whose list of files can be read here/);
  // What is classified is what is sent: the bytes are read once.
  fs.writeFileSync(zip, makeZip([{ path: "SKILL.md", data: Buffer.from("x") }]));
  const got = await skillSource(zip, o);
  fs.writeFileSync(zip, "changed since");
  assert.equal((got as { bytes: Buffer }).bytes.subarray(0, 2).toString(), "PK");
  // A folder on the way that is a link: refused, as the leaf is.
  fs.symlinkSync(claude, path.join(tmp, "linked-parent"));
  await assert.rejects(skillSource("linked-parent/notes", o), /a folder on the way to .* is a link/);
  // Outside this folder and the home folder, from the top: a real path is taken, one through a link is not.
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-skill-outside-"));
  fs.mkdirSync(path.join(outside, "real", "s"), { recursive: true });
  fs.writeFileSync(path.join(outside, "real", "s", "SKILL.md"), "x");
  fs.symlinkSync(path.join(outside, "real"), path.join(outside, "via"));
  assert.equal((await skillSource(path.join(outside, "real", "s"), o)).kind, "folder");
  await assert.rejects(skillSource(path.join(outside, "via", "s"), o), /a folder on the way to .* is a link/);
  // `link/..` is not undone on paper: it is refused, never taken as a folder here.
  fs.mkdirSync(path.join(tmp, "notes"), { recursive: true });
  fs.writeFileSync(path.join(tmp, "notes", "SKILL.md"), "x");
  await assert.rejects(skillSource("linked-parent/../notes", o), /goes back up out of a link/);
  await assert.rejects(skillSource("missing/../notes", o), /not a folder here/);
  // A package reached through a link is imported as it always was (a "latest.zip" link to an export).
  const pkgDir = fs.mkdtempSync(path.join(tmp, "pkg-"));
  fs.writeFileSync(path.join(pkgDir, "export.zip"), makeZip([{ path: "foldrun-package.json", data: Buffer.from("{}") }]));
  fs.symlinkSync(path.join(pkgDir, "export.zip"), path.join(pkgDir, "latest.zip"));
  const viaPkg = await skillSource(path.join(pkgDir, "latest.zip"), o);
  assert.equal(viaPkg.kind, "package");
  assert.equal((viaPkg as { bytes: Buffer }).bytes.subarray(0, 2).toString(), "PK");
  fs.symlinkSync(pkgDir, path.join(tmp, "pkg-link"));
  assert.equal((await skillSource("pkg-link/export.zip", o)).kind, "package");
  // …but a .skill or a skill zip through one is not.
  fs.writeFileSync(path.join(pkgDir, "s.zip"), makeZip([{ path: "SKILL.md", data: Buffer.from("x") }]));
  await assert.rejects(skillSource("pkg-link/s.zip", o), /a folder on the way to .* is a link/);
  // A package is said without being read where only a skill is wanted.
  fs.writeFileSync(zip, makeZip([{ path: "foldrun-package.json", data: Buffer.from("{}") }]));
  assert.deepEqual(await skillSource(zip, { ...o, skillOnly: true }), { kind: "package", file: zip, bytes: null });
  // A skill file that is a link is refused, never read through.
  fs.writeFileSync(zip, makeZip([{ path: "SKILL.md", data: Buffer.from("x") }]));
  fs.symlinkSync(zip, path.join(tmp, "via-link.zip"));
  await assert.rejects(skillSource(path.join(tmp, "via-link.zip"), o), /is a link/);
});

test("a skill's name or description is shown on one line: what breaks or reorders a line is a ?", () => {
  assert.equal(oneLine("a\nb\u202ec\td"), "a?b?c?d");
  assert.equal(oneLine("pdf-tidy"), "pdf-tidy");
});

test("a refusal naming a path or skill is said on one line, whatever the name holds", async () => {
  const { h } = home();
  await assert.rejects(skillSource("claude:no\u001b[2Jpe", { env: env(h), home: h }), (err: Error) => !/\u001b/.test(err.message) && /no\?\[2Jpe/.test(err.message));
  await assert.rejects(skillSource("missing\nfolder", { cwd: tmp, env: env(h), home: h }), (err: Error) => !err.message.includes("\n"));
  await assert.rejects(skillSource("~/missing/../.claude/skills/notes", { cwd: tmp, env: env(h), home: h }), /not a folder here/);
  // `..` from a folder reached by a link is its real parent's, as the system reads it.
  const realBase = fs.mkdtempSync(path.join(tmp, "realbase-"));
  fs.mkdirSync(path.join(realBase, "work"));
  fs.mkdirSync(path.join(realBase, "notes"));
  fs.writeFileSync(path.join(realBase, "notes", "SKILL.md"), "---\nname: notes\n---\n");
  const viaLink = path.join(tmp, `via-${path.basename(realBase)}`);
  fs.symlinkSync(path.join(realBase, "work"), viaLink);
  const up = await skillSource("../notes", { cwd: viaLink, env: env(h), home: h });
  assert.equal(up.kind, "folder");
  assert.equal(fs.realpathSync((up as { dir: string }).dir), fs.realpathSync(path.join(realBase, "notes")));
  // `~/` is this person's home where no shell expanded it.
  const fromHome = await skillSource("~/.claude/skills/notes", { cwd: tmp, env: env(h), home: h });
  assert.equal(fromHome.kind, "folder");
  assert.equal((fromHome as { dir: string }).dir, path.join(h, ".claude", "skills", "notes"));
  await assert.rejects(skillSource("", { cwd: tmp, env: env(h), home: h }), /no source given/);
  await assert.rejects(skillSource("  ", { cwd: tmp, env: env(h), home: h }), /no source given/);
  // A name with a newline stays a name of that home, never a path here.
  await assert.rejects(skillSource("claude:a\nb", { cwd: tmp, env: env(h), home: h }), /no Claude Code skill named a\?b/);
});

test("names that hold a skill: SKILL.md at the top or in the one top folder", () => {
  assert.equal(namesHoldSkill([{ path: "SKILL.md" }]), true);
  assert.equal(namesHoldSkill([{ path: "a/" }, { path: "a/SKILL.md" }, { path: "a/x.py" }]), true);
  assert.equal(namesHoldSkill([{ path: "a/SKILL.md" }, { path: "b/x" }]), false);
  assert.equal(namesHoldSkill([{ path: "agents/w/agent.md" }]), false);
  // A Finder zip: its __MACOSX/ tree and ./ are not what the skill reader sees.
  assert.equal(namesHoldSkill([{ path: "./notes/SKILL.md" }, { path: "__MACOSX/notes/._SKILL.md" }, { path: "notes/.DS_Store" }]), true);
  assert.equal(namesHoldSkill([{ path: ".git/HEAD" }, { path: "my-skill/SKILL.md" }]), true);
});

test("a folder is read without following a link inside it, and zipped under its own name", async () => {
  const { claude } = home();
  const bytes = await skillBytes({ kind: "folder", dir: path.join(claude, "pdf-tidy") });
  const { unzip } = (await import("@foldrun/core")) as unknown as { unzip: (b: Buffer) => Array<{ path: string; data: Buffer }> };
  assert.deepEqual(unzip(bytes).map((e) => e.path).sort(), ["pdf-tidy/SKILL.md", "pdf-tidy/scripts/run.sh"]);
  // A .env file (a skill's scripts may keep keys there) never leaves this computer, and is named.
  fs.writeFileSync(path.join(claude, "pdf-tidy", ".env"), "API_KEY=secret\n");
  fs.writeFileSync(path.join(claude, "pdf-tidy", "scripts", "prod.env"), "X=1\n");
  const left: string[] = [];
  const noEnv = await skillBytes({ kind: "folder", dir: path.join(claude, "pdf-tidy") }, left);
  assert.deepEqual(unzip(noEnv).map((e) => e.path).sort(), ["pdf-tidy/SKILL.md", "pdf-tidy/scripts/run.sh"]);
  assert.deepEqual(left.sort(), [".env", "scripts/prod.env"]);
  assert.ok(!noEnv.includes(Buffer.from("API_KEY=secret")));
  fs.rmSync(path.join(claude, "pdf-tidy", ".env"));
  fs.rmSync(path.join(claude, "pdf-tidy", "scripts", "prod.env"));
  // A worktree's .git file (where its repository is) and the Finder's .DS_Store are never sent.
  fs.writeFileSync(path.join(claude, "pdf-tidy", ".git"), "gitdir: /Users/someone/secret/repo/.git/worktrees/x\n");
  fs.writeFileSync(path.join(claude, "pdf-tidy", ".DS_Store"), "x");
  const plain = await skillBytes({ kind: "folder", dir: path.join(claude, "pdf-tidy") });
  assert.deepEqual(unzip(plain).map((e) => e.path).sort(), ["pdf-tidy/SKILL.md", "pdf-tidy/scripts/run.sh"]);
  // A folder swapped since it was checked: refused, nothing read.
  const checked = (await skillSource(path.join(claude, "pdf-tidy"), { cwd: tmp })) as { kind: "folder"; dir: string; seen: { dev: number; ino: number; real: string } };
  fs.renameSync(path.join(claude, "pdf-tidy"), path.join(claude, "pdf-tidy-was"));
  fs.mkdirSync(path.join(claude, "pdf-tidy"));
  fs.writeFileSync(path.join(claude, "pdf-tidy", "SKILL.md"), "other");
  await assert.rejects(skillBytes(checked), /changed since it was checked/);
  // A backslash in a file name (a name's character off Windows): a zip would make it a folder, so it is refused.
  if (process.platform !== "win32") {
    fs.writeFileSync(path.join(claude, "notes", "a\\b.txt"), "x");
    await assert.rejects(skillBytes({ kind: "folder", dir: path.join(claude, "notes") }), /backslash in a file name/);
    fs.rmSync(path.join(claude, "notes", "a\\b.txt"));
    fs.mkdirSync(path.join(tmp, "team\\notes"));
    fs.writeFileSync(path.join(tmp, "team\\notes", "SKILL.md"), "x");
    await assert.rejects(skillBytes({ kind: "folder", dir: path.join(tmp, "team\\notes") }), /backslash in the folder's name/);
  }
  // A link inside the skill: refused by core's reader, nothing sent.
  fs.symlinkSync("/etc/passwd", path.join(claude, "notes", "passwd"));
  await assert.rejects(skillBytes({ kind: "folder", dir: path.join(claude, "notes") }), /is a link/);
});

// ---------------------------------------------------------------- against the platform

const review = (over: Record<string, unknown> = {}) => ({
  kind: "skill",
  name: "pdf-tidy",
  source: "claude",
  findings: [
    { rule: "skill/network", level: "confirm", file: "scripts/run.sh", line: 1, message: "calls api.example.com" },
    { rule: "skill/converted", level: "info", file: "SKILL.md", message: "allowed-tools has no meaning here" },
  ],
  conversion: [{ file: "SKILL.md", change: "allowed-tools dropped", reason: "foldrun grants tools per agent" }],
  files: [{ path: "SKILL.md", bytes: 60 }, { path: "scripts/run.sh", bytes: 8 }],
  digest: "d-1",
  planDigest: "p-1",
  plan: { add: ["skills/pdf-tidy/SKILL.md", "skills/pdf-tidy/scripts/run.sh"], overwrite: [] },
  blocking: false,
  installable: true,
  ...over,
});

const run = (url: string, h: string, ...args: string[]) => cli([...args, "--url", url, "--token", "k"], { env: { HOME: h, CLAUDE_CONFIG_DIR: "", CODEX_HOME: "" }, cwd: tmp });

test("foldrun import claude:<name> --yes: reviews (dryRun), shows it, then applies with the digest reviewed", async () => {
  const { h } = home();
  const s = await serve({
    "POST /v1/projects/desk/import": (_b, q) => (q.get("dryRun") ? review() : { kind: "skill", name: "pdf-tidy", written: ["skills/pdf-tidy/SKILL.md", "skills/pdf-tidy/scripts/run.sh"], digest: "d-1" }),
  });
  const r = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--yes");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.equal(s.seen.length, 2);
  const [dry, apply] = s.seen;
  assert.equal(dry!.query.get("kind"), "skill");
  assert.equal(dry!.query.get("dryRun"), "1");
  assert.equal(dry!.query.get("from"), "claude");
  assert.equal(dry!.headers["content-type"], "application/zip");
  assert.ok(dry!.body.startsWith("PK") && dry!.body.includes("pdf-tidy/SKILL.md"), "the skill, zipped under its folder's name");
  assert.equal(apply!.query.get("dryRun"), null);
  assert.equal(apply!.query.get("expect"), "d-1");
  assert.equal(apply!.query.get("overwrite"), null);
  assert.equal(apply!.body, dry!.body, "the bytes reviewed are the bytes applied");
  assert.ok(apply!.headers["idempotency-key"]);
  assert.match(r.out, /skill pdf-tidy from claude:pdf-tidy \(Claude Code\) → project desk/);
  assert.match(r.out, /needs your OK \(1\)[\s\S]*calls api\.example\.com/);
  assert.match(r.out, /for your information \(1\)/);
  assert.match(r.out, /allowed-tools dropped — foldrun grants tools per agent/);
  assert.match(r.out, /pdf-tidy installed in project desk/);
});

test("--library and --to together are refused before anything is sent; a relative $CLAUDE_CONFIG_DIR is read from here", async () => {
  const { h } = home();
  const s = await serve({});
  const r = await run(s.url, h, "import", "claude:pdf-tidy", "--library", "--to", "desk", "--yes");
  s.close();
  assert.notEqual(r.code, 0);
  assert.match(r.out, /one place: --library .* or --to/);
  assert.equal(s.seen.length, 0);
  const s4 = await serve({});
  const two = await run(s4.url, h, "import", "claude:pdf-tidy", "codex:review", "--to", "desk", "--yes");
  s4.close();
  assert.notEqual(two.code, 0);
  assert.match(two.out, /one at a time/);
  assert.equal(s4.seen.length, 0);
  const s2 = await serve({});
  const noTo = await run(s2.url, h, "import", "claude:pdf-tidy", "--yes", "--to");
  s2.close();
  assert.notEqual(noTo.code, 0);
  assert.match(noTo.out, /--to needs the project's name/);
  assert.equal(s2.seen.length, 0);
  assert.deepEqual(listSkillHome("claude", { CLAUDE_CONFIG_DIR: path.relative(process.cwd(), path.join(h, ".claude")) }, h).map((x) => x.name), ["notes", "pdf-tidy"]);
});

test("--library sends it to the library route; --dry-run sends only the review", async () => {
  const { h } = home();
  const s = await serve({ "POST /v1/organization/skills/import": () => review({ source: "codex", name: "review" }) });
  const r = await run(s.url, h, "import", "codex:review", "--library", "--dry-run");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.equal(s.seen.length, 1);
  assert.equal(s.seen[0]!.query.get("kind"), null);
  assert.equal(s.seen[0]!.query.get("from"), "codex");
  assert.match(r.out, /→ the library/);
  assert.match(r.out, /nothing written/);
});

test("a blocking finding refuses it: nothing is applied", async () => {
  const { h, claude } = home();
  const s = await serve({
    "POST /v1/projects/desk/import": () => review({ blocking: true, findings: [{ rule: "skill/decode-run", level: "block", file: "scripts/run.sh", line: 3, message: "decodes base64 and runs it" }] }),
  });
  const r = await run(s.url, h, "import", path.join(claude, "notes"), "--to", "desk", "--yes");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.equal(s.seen.length, 1, "only the review was sent");
  assert.match(r.out, /cannot install \(1\)[\s\S]*decodes base64 and runs it .*scripts\/run\.sh:3 \(skill\/decode-run\)/);
  assert.match(r.out, /cannot be installed/);
});

test("a 422 blocked at apply lists the findings; a 409 stale says run again", async () => {
  const { h } = home();
  let answer: unknown = failing(422, { code: "blocked", findings: [{ rule: "skill/reverse-shell", level: "block", file: "x.sh", message: "opens a shell to another machine" }] });
  const s = await serve({ "POST /v1/projects/desk/import": (_b, q) => (q.get("dryRun") ? review() : answer) });
  const r = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--yes");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /opens a shell to another machine/);
  assert.match(r.out, /refused/);
  const asJson = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--yes", "--json");
  assert.equal(asJson.code, 1, asJson.out);
  assert.equal(JSON.parse(asJson.out.slice(asJson.out.indexOf("{"), asJson.out.lastIndexOf("}") + 1)).findings[0].rule, "skill/reverse-shell");
  // The API's nested error shape: the findings beside the code.
  answer = failing(422, { error: { code: "blocked", message: "blocked", findings: [{ rule: "skill/keychain", level: "block", file: "y.sh", message: "lists the keychain" }] } });
  const nested = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--yes");
  assert.equal(nested.code, 1, nested.out);
  assert.match(nested.out, /lists the keychain/);
  answer = failing(409, { code: "stale" });
  const again = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--yes");
  s.close();
  assert.equal(again.code, 1, again.out);
  assert.match(again.out, /changed since the review .*run the import again/);
});

test("a name that is taken: refused without --overwrite; --as imports it under another name; a 409 clash says so", async () => {
  const { h } = home();
  const taken = review({ plan: { add: [], overwrite: ["skills/pdf-tidy/SKILL.md"], keep: [] } });
  const s = await serve({
    "POST /v1/projects/desk/import": (_b, q) => {
      if (q.get("as") === "pdf-tidy-2") return q.get("dryRun") ? review({ name: "pdf-tidy-2" }) : { kind: "skill", name: "pdf-tidy-2", written: ["skills/pdf-tidy-2/SKILL.md"], digest: "d-2" };
      if (q.get("dryRun")) return taken;
      return q.get("overwrite") ? { kind: "skill", name: "pdf-tidy", written: ["skills/pdf-tidy/SKILL.md"], digest: "d-1" } : failing(409, { code: "clash" });
    },
  });
  const refused = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--yes");
  assert.equal(refused.code, 1, refused.out);
  assert.match(refused.out, /--as <name> imports it under another name, --overwrite replaces it/);
  assert.equal(s.seen.length, 1);

  const renamed = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--yes", "--as", "pdf-tidy-2");
  assert.equal(renamed.code, 0, renamed.out);
  assert.equal(s.seen.at(-1)!.query.get("as"), "pdf-tidy-2");
  assert.equal(s.seen.at(-2)!.query.get("as"), "pdf-tidy-2", "the review was of the new name too");
  assert.match(renamed.out, /pdf-tidy-2 installed/);

  const replaced = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--yes", "--overwrite");
  assert.equal(replaced.code, 0, replaced.out);
  assert.equal(s.seen.at(-1)!.query.get("overwrite"), "1");
  assert.equal(s.seen.at(-1)!.query.get("expectPlan"), "p-1");
  assert.equal(s.seen.at(-1)!.query.get("expect"), "d-1");

  // A clash the review did not see (another import since): the 409 says what to do.
  const s2 = await serve({ "POST /v1/projects/desk/import": (_b, q) => (q.get("dryRun") ? review() : failing(409, { code: "clash" })) });
  const clash = await run(s2.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--yes");
  s.close();
  s2.close();
  assert.equal(clash.code, 1, clash.out);
  assert.match(clash.out, /already in project desk — --as <name> .*--overwrite/);
  // The platform's own reason, when it gives one: an overwrite is not offered where it would not settle it.
  const s3 = await serve({ "POST /v1/projects/desk/import": (_b, q) => (q.get("dryRun") ? review() : failing(409, { code: "clash", error: "the skill folder notes already declares the name pdf-tidy" })) });
  const named = await run(s3.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--yes");
  s3.close();
  assert.equal(named.code, 1, named.out);
  assert.match(named.out, /notes already declares the name pdf-tidy — nothing was written; --as <name>/);
  assert.doesNotMatch(named.out, /--overwrite/);
});

test("no terminal and no --yes: refused after the review; claude: alone prints the list; --json is the answer", async () => {
  const { h } = home();
  const s = await serve({ "POST /v1/projects/desk/import": (_b, q) => (q.get("dryRun") ? review() : { kind: "skill", name: "pdf-tidy", written: ["skills/pdf-tidy/SKILL.md"], digest: "d-1" }) });
  const asked = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk");
  assert.notEqual(asked.code, 0);
  assert.match(asked.out, /--yes/);
  assert.equal(s.seen.length, 1);

  const listed = await run(s.url, h, "import", "claude:");
  assert.equal(listed.code, 0, listed.out);
  assert.match(listed.out, /claude:notes/);
  assert.match(listed.out, /claude:pdf-tidy +Tidies PDFs/);
  assert.doesNotMatch(listed.out, /linked|empty|README/);
  const listedJson = await run(s.url, h, "import", "codex:", "--json");
  assert.deepEqual(JSON.parse(listedJson.out.slice(listedJson.out.indexOf("{"))).skills.map((x: { name: string }) => x.name), ["review", "shared"]);

  const noYes = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--json");
  assert.notEqual(noYes.code, 0);
  assert.match(noYes.out, /--json asks nothing/);
  const json = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--json", "--yes");
  s.close();
  assert.equal(json.code, 0, json.out);
  assert.deepEqual(JSON.parse(json.out.slice(json.out.indexOf("{"))).written, ["skills/pdf-tidy/SKILL.md"]);
});

test("a package .zip still imports as a package; --library on one is refused", async () => {
  const { h } = home();
  const { zip } = (await import("@foldrun/core")) as unknown as { zip: (e: Array<{ path: string; data: Buffer }>) => Buffer };
  const file = path.join(tmp, "pkg.zip");
  fs.writeFileSync(file, zip([{ path: "foldrun-package.json", data: Buffer.from("{}") }, { path: "flows/a.md", data: Buffer.from("x") }]));
  const s = await serve({ "POST /v1/projects/desk/import": () => ({ kind: "flow", name: "a", added: [], overwritten: [], unchanged: ["flows/a.md"] }) });
  const r = await run(s.url, h, "import", file, "--to", "desk", "--dry-run");
  assert.equal(r.code, 0, r.out);
  assert.equal(s.seen[0]!.query.get("kind"), null);
  const lib = await run(s.url, h, "import", file, "--library");
  s.close();
  assert.notEqual(lib.code, 0);
  assert.match(lib.out, /is a package, not a skill/);
  const s3 = await serve({});
  const bareAs = await run(s3.url, h, "import", file, "--to", "desk", "--yes", "--as");
  s3.close();
  assert.notEqual(bareAs.code, 0);
  assert.match(bareAs.out, /is a package, not a skill/);
  assert.equal(s3.seen.length, 0);
  // A skill .zip goes the skill way.
  const skillZip = path.join(tmp, "skill.zip");
  fs.writeFileSync(skillZip, zip([{ path: "notes/SKILL.md", data: Buffer.from("---\nname: notes\n---\n") }]));
  const s2 = await serve({ "POST /v1/projects/desk/import": () => review({ name: "notes", source: "plain" }) });
  const r2 = await run(s2.url, h, "import", skillZip, "--to", "desk", "--dry-run");
  s2.close();
  assert.equal(r2.code, 0, r2.out);
  assert.equal(s2.seen[0]!.query.get("kind"), "skill");
  assert.match(r2.out, /skill notes from .*skill\.zip \(a plain skill\)/);
});

test("codex:<name> takes the first real skill folder of that name, as the list does; a skills folder that is a link is never read through", async () => {
  const { h, codex, agents } = home();
  fs.mkdirSync(path.join(codex, "notes"));
  fs.mkdirSync(path.join(agents, "notes"));
  fs.writeFileSync(path.join(agents, "notes", "SKILL.md"), "---\nname: notes\n---\n");
  const o = { env: env(h), home: h, cwd: tmp };
  assert.ok(listSkillHome("codex", env(h), h).some((x) => x.name === "notes" && x.root === agents));
  assert.equal(((await skillSource("codex:notes", o)) as { dir: string }).dir, path.join(agents, "notes"));
  // ~/.claude/skills itself a link: nothing listed, nothing read through it.
  const h2 = fs.mkdtempSync(path.join(tmp, "home-"));
  fs.mkdirSync(path.join(h2, ".claude"));
  fs.symlinkSync(path.join(h, ".claude", "skills"), path.join(h2, ".claude", "skills"));
  assert.deepEqual(listSkillHome("claude", env(h2), h2), []);
  await assert.rejects(skillSource("claude:notes", { env: env(h2), home: h2 }), /is a link — foldrun never reads skills through a link/);
  // ~/.claude itself a link: the same.
  const h3 = fs.mkdtempSync(path.join(tmp, "home-"));
  fs.symlinkSync(path.join(h, ".claude"), path.join(h3, ".claude"));
  assert.deepEqual(listSkillHome("claude", env(h3), h3), []);
  await assert.rejects(skillSource("claude:notes", { env: env(h3), home: h3 }), /or the folder it is in is a link/);
  // $CLAUDE_CONFIG_DIR outside the home folder, under a link: never read through.
  const far = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-skill-far-"));
  fs.symlinkSync(path.join(h, ".claude"), path.join(far, "cfg-link"));
  assert.deepEqual(listSkillHome("claude", { CLAUDE_CONFIG_DIR: path.join(far, "cfg-link") }, h2), []);
  fs.mkdirSync(path.join(far, "real"));
  fs.symlinkSync(far, path.join(far, "real", "up"));
  assert.deepEqual(listSkillHome("claude", { CLAUDE_CONFIG_DIR: path.join(far, "real", "up", "cfg-link") }, h2), []);
  // A link further up, under the home folder: $CODEX_HOME at ~/dots/codex where ~/dots is a link.
  const h4 = fs.mkdtempSync(path.join(tmp, "home-"));
  fs.symlinkSync(h, path.join(h4, "dots"));
  const e4 = { HOME: h4, CODEX_HOME: path.join(h4, "dots", ".codex") } as NodeJS.ProcessEnv;
  assert.equal(listSkillHome("codex", e4, h4).some((x) => x.root.startsWith(path.join(h4, "dots"))), false);
  await assert.rejects(skillSource("codex:review", { env: e4, home: h4 }), /is a link/);
});

test("an answer that is no skill review is refused before anything is shown or applied; the platform's refusal is said and nothing asked", async () => {
  const { h } = home();
  const s = await serve({ "POST /v1/projects/desk/import": () => ({ kind: "flow", added: [], overwritten: [], unchanged: [] }) });
  const r = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--yes");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /did not answer with a skill review/);
  assert.doesNotMatch(r.out, /found nothing/);
  assert.equal(s.seen.length, 1);
  // A review with no verdict (blocking, installable) is no review: never read as a yes.
  for (const gone of ["blocking", "installable"]) {
    const partial = review();
    delete (partial as Record<string, unknown>)[gone];
    const s3 = await serve({ "POST /v1/projects/desk/import": () => partial });
    const r3 = await run(s3.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--yes");
    s3.close();
    assert.equal(r3.code, 1, r3.out);
    assert.match(r3.out, /did not answer with a skill review/);
    assert.equal(s3.seen.length, 1);
  }

  const s2 = await serve({ "POST /v1/projects/desk/import": () => review({ installable: false, refusal: "another skill is already called pdf-tidy — import under a new name (as)" }) });
  const r2 = await run(s2.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--yes");
  s2.close();
  assert.equal(r2.code, 1, r2.out);
  assert.match(r2.out, /another skill is already called pdf-tidy .*--as <name>/);
  assert.equal(s2.seen.length, 1, "nothing applied");

  // An install answer that cannot be read is not reported as installed.
  const s3 = await serve({ "POST /v1/projects/desk/import": (_b, q) => (q.get("dryRun") ? review() : { ok: true }) });
  const r3 = await run(s3.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--yes");
  s3.close();
  assert.equal(r3.code, 1, r3.out);
  assert.match(r3.out, /could not be read — whether pdf-tidy was written is unknown/);
  assert.doesNotMatch(r3.out, /installed in/);
});

test("an overwrite shows the files it keeps; a refusal exits 1 with --json --dry-run as without", async () => {
  const { h } = home();
  const s = await serve({ "POST /v1/projects/desk/import": () => review({ plan: { add: [], overwrite: ["skills/pdf-tidy/SKILL.md"], keep: ["skills/pdf-tidy/old.sh"] } }) });
  const r = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--overwrite", "--dry-run");
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /kept \(1\)[\s\S]*skills\/pdf-tidy\/old\.sh/);
  assert.match(r.out, /replaced \(1\)[\s\S]*~ skills\/pdf-tidy\/SKILL\.md/);
  s.close();
  const no = review({ installable: false, refusal: "skills/pdf-tidy/x.bin is already there and would be kept, but cannot be reviewed — remove it, or import under a new name (as)" });
  const s2 = await serve({ "POST /v1/projects/desk/import": () => no });
  const plain = await run(s2.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--overwrite", "--dry-run");
  const json = await run(s2.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--overwrite", "--dry-run", "--json");
  s2.close();
  assert.equal(plain.code, 1, plain.out);
  assert.match(plain.out, /cannot be reviewed .*--as <name>/);
  assert.equal(json.code, 1, json.out);
});

test("--as with no name is refused before anything is sent; an overwrite review with no plan digest is no review", async () => {
  const { h } = home();
  const s = await serve({ "POST /v1/projects/desk/import": () => review({ planDigest: undefined }) });
  const noName = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--yes", "--as");
  assert.notEqual(noName.code, 0);
  assert.match(noName.out, /--as needs the name/);
  assert.equal(s.seen.length, 0);
  const over = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--yes", "--overwrite");
  s.close();
  assert.equal(over.code, 1, over.out);
  assert.match(over.out, /did not answer with a skill review/);
  assert.equal(s.seen.length, 1, "nothing applied");
});

test("the review's names and paths are shown one to a line: a newline or a direction mark in one is a ?", async () => {
  const { h } = home();
  const s = await serve({ "POST /v1/projects/desk/import": () => review({ findings: [{ rule: "skill/network", level: "confirm", file: "a\nb.sh", message: "calls\u202ehost" }], files: [{ path: "x\ny.md", bytes: 1 }], plan: { add: [], overwrite: ["SKILL.md"], keep: ["old\nfake.md"] } }) });
  const r = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--dry-run", "--overwrite");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /calls\?host a\?b\.sh/);
  assert.match(r.out, /x\?y\.md/);
  assert.match(r.out, /= old\?fake\.md/);
});

test("a blocking finding the platform explains says its reason and remedy", async () => {
  const { h } = home();
  const s = await serve({ "POST /v1/projects/desk/import": () => review({ blocking: true, installable: false, refusal: "old.sh, which an overwrite keeps, cannot be reviewed — import under a new name (as)", findings: [{ rule: "skill/decode-run", level: "block", file: "old.sh", message: "decodes and runs" }] }) });
  const r = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--overwrite", "--yes");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /old\.sh, which an overwrite keeps, cannot be reviewed .* — nothing written \(--as <name>/);
});

test("an .env file left out is said, on stderr with --json; an archive holding one is refused before anything is sent", async () => {
  const { h, claude } = home();
  const { zip: mk } = (await import("@foldrun/core")) as unknown as { zip: (e: Array<{ path: string; data: Buffer }>) => Buffer };
  const arch = path.join(tmp, "with-env.skill");
  fs.writeFileSync(arch, mk([{ path: "SKILL.md", data: Buffer.from("x") }, { path: "config/.env.local", data: Buffer.from("K=v") }]));
  const s0 = await serve({});
  const a = await run(s0.url, h, "import", arch, "--to", "desk", "--dry-run");
  s0.close();
  assert.notEqual(a.code, 0);
  assert.match(a.out, /holds config\/\.env\.local — an \.env file may hold secrets/);
  assert.equal(s0.seen.length, 0);
  // A name the reader would tidy into .env counts as one.
  await assert.rejects(skillBytes({ kind: "archive", bytes: mk([{ path: "SKILL.md", data: Buffer.from("x") }, { path: "./x/.env/.", data: Buffer.from("K=v") }]) }), /holds .*\.env.* an \.env file may hold secrets/);
  // A skill's folder with a file beside it and no manifest is neither a skill nor a package: refused, nothing sent.
  const mixed = path.join(tmp, "mixed.zip");
  fs.writeFileSync(mixed, mk([{ path: "notes/SKILL.md", data: Buffer.from("x") }, { path: "notes/.env", data: Buffer.from("K=v") }, { path: "README.md", data: Buffer.from("r") }]));
  const s1 = await serve({});
  const m = await run(s1.url, h, "import", mixed, "--to", "desk", "--dry-run");
  s1.close();
  assert.notEqual(m.code, 0);
  assert.match(m.out, /holds a skill \(a SKILL.md\) beside other files/);
  assert.equal(s1.seen.length, 0);
  // A name ending in a backslash is a file to core's reader, so it is checked as one.
  await assert.rejects(skillBytes({ kind: "archive", bytes: mk([{ path: "SKILL.md", data: Buffer.from("x") }, { path: ".env\\", data: Buffer.from("K=v") }]) }), /an \.env file may hold secrets/);
  await assert.rejects(skillBytes({ kind: "archive", bytes: mk([{ path: "SKILL.md", data: Buffer.from("x") }, { path: ".git/config", data: Buffer.from("[remote]") }]) }), /holds a \.git folder/);
  // One whose list of files cannot be read is not sent unseen.
  await assert.rejects(skillBytes({ kind: "archive", bytes: Buffer.from("not a zip at all") }), /list of files cannot be read/);
  fs.writeFileSync(path.join(claude, "pdf-tidy", ".env"), "API_KEY=x\n");
  const s = await serve({ "POST /v1/projects/desk/import": () => review() });
  const r = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--dry-run");
  const j = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--dry-run", "--json");
  s.close();
  assert.match(r.out, /not sent — an \.env file may hold secrets .*: \.env/);
  assert.match(j.out, /not sent — an \.env file/);
  assert.equal(JSON.parse(j.out.slice(j.out.indexOf("{"))).kind, "skill");
});

test("every finding that needs an OK is shown, however many", async () => {
  const { h } = home();
  const many = Array.from({ length: 40 }, (_, i) => ({ rule: "skill/network", level: "confirm", file: "a.sh", line: i + 1, message: `calls host-${i}.example.com` }));
  const s = await serve({ "POST /v1/projects/desk/import": () => review({ findings: many }) });
  const r = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--dry-run");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /host-39\.example\.com/);
});

test("a skill past what the platform takes in one request (10 MB zipped) is refused before anything is sent", async () => {
  const { h, claude } = home();
  const crypto = await import("node:crypto");
  // A folder: three files the reader takes (under 5 MB each) that zip past 10 MB.
  const big = path.join(claude, "big");
  fs.mkdirSync(big);
  fs.writeFileSync(path.join(big, "SKILL.md"), "---\nname: big\ndescription: big\n---\n");
  for (const n of [1, 2, 3]) fs.writeFileSync(path.join(big, `blob${n}.bin`), crypto.randomBytes(4 * 1024 * 1024));
  const s = await serve({});
  const r = await run(s.url, h, "import", "claude:big", "--to", "desk", "--dry-run");
  s.close();
  assert.notEqual(r.code, 0);
  assert.match(r.out, /at most 10 MB zipped; nothing was sent/);
  assert.equal(s.seen.length, 0);
  // A .skill file past it: refused before its payload is read.
  const file = path.join(tmp, "huge.skill");
  fs.writeFileSync(file, Buffer.alloc(11 * 1024 * 1024));
  await assert.rejects(skillSource(file, { cwd: tmp, env: env(h), home: h }), /at most 10 MB zipped/);
});

test("a zip with no manifest, a skill deeper down and a .env is refused before anything is sent; without the .env it is still a package (Codex)", async () => {
  const { namesLookLikeSkill, namesHoldSkill } = await import("../src/skill-source.mjs");
  const e = (...ps: string[]) => ps.map((p) => ({ path: p }));
  assert.equal(namesLookLikeSkill(e("skills/x/SKILL.md", "skills/x/.env")), true);
  assert.equal(namesLookLikeSkill(e("a/skills/x/SKILL.md", ".env.local")), true);
  assert.equal(namesLookLikeSkill(e("skills/x/SKILL.md", "agents/a/agent.md")), false);
  assert.equal(namesLookLikeSkill(e("foldrun-package.json", "skills/x/SKILL.md", "skills/x/.env")), false);
  assert.equal(namesHoldSkill(e("skills/x/SKILL.md", "skills/x/.env")), false);
  // Every .env spelling the shared rule knows, and a manifest only where core's package reader finds one.
  assert.equal(namesLookLikeSkill(e("skills/notes/SKILL.md", "skills/notes/prod.env")), true);
  assert.equal(namesLookLikeSkill(e("pkg/foldrun-package.json", "pkg/agents/a.md", "tidy/SKILL.md", "tidy/.env")), true);
  assert.equal(namesLookLikeSkill(e("pkg/foldrun-package.json", "pkg/skills/x/SKILL.md", "pkg/skills/x/.env")), false);
  assert.equal(namesLookLikeSkill(e("tidy/skill.md", "tidy/.env")), true);
  assert.equal(namesLookLikeSkill(e("skill.md", "run.sh", ".git/config")), true);
  assert.equal(namesLookLikeSkill(e("skills/foldrun-package.json", "skills/tidy/SKILL.md", "skills/tidy/.env")), true);
  assert.equal(namesHoldSkill(e("pkg/foldrun-package.json", "pkg/SKILL.md")), false);
  assert.equal(namesLookLikeSkill(e("AGENTS.md", "knowledge/SKILL.md")), false);
  assert.equal(namesHoldSkill(e("knowledge/SKILL.md")), false);
  assert.equal(namesHoldSkill(e("library/SKILL.md")), true);
  assert.equal(namesHoldSkill(e("SKILL.md", "scripts/run.sh", "references/a.md")), true);
  assert.equal(namesHoldSkill(e("SKILL.md", "AGENTS.md", "agents/w/agent.md")), false);
  assert.equal(namesLookLikeSkill(e("SKILL.md", "AGENTS.md", "agents/w/agent.md")), true);
  assert.equal(namesHoldSkill(e("SKILL.md", "agents/openai.yaml")), true);
  assert.equal(namesHoldSkill(e("SKILL.md", "project.md")), false);
  assert.equal(namesHoldSkill(e("my-skill/SKILL.md", "my-skill/evals/evals.json")), true);
  assert.equal(namesHoldSkill(e("p/SKILL.md", "p/project.md")), false);
  assert.equal(namesHoldSkill(e("project/SKILL.md", "project/AGENTS.md", "project/agents/w/agent.md")), false);
  assert.equal(namesLookLikeSkill(e("project/SKILL.md", "project/AGENTS.md", "project/agents/w/agent.md")), true);
});

test("a zip's list is read only from an end record that fits it: one inside a comment is not taken (Codex)", async () => {
  const { zipEntryNames } = await import("../src/skill-source.mjs");
  const { zip } = await import("@foldrun/core");
  const real = zip([{ path: "tidy/SKILL.md", data: Buffer.from("x") }, { path: "tidy/.env", data: Buffer.from("K=1") }]);
  assert.deepEqual(zipEntryNames(real)?.map((x: any) => x.path), ["tidy/SKILL.md", "tidy/.env"]);
  // A fake end record (no entries) put in the real one's comment: the real list is still the one read.
  const fake = Buffer.alloc(22);
  fake.writeUInt32LE(0x06054b50, 0);
  const withComment = Buffer.concat([real.subarray(0, real.length - 2), Buffer.from([fake.length, 0]), fake]);
  assert.deepEqual(zipEntryNames(withComment)?.map((x: any) => x.path), ["tidy/SKILL.md", "tidy/.env"]);
});

test("an archive is sent rebuilt from the files the skill reader takes out of it (Codex)", async () => {
  const { skillBytes } = await import("../src/skill-source.mjs");
  const { zip, unzip } = await import("@foldrun/core");
  const bytes = zip([{ path: "tidy/SKILL.md", data: Buffer.from("---\nname: tidy\ndescription: T.\n---\nTidy.\n") }, { path: "tidy/run.sh", data: Buffer.from("echo hi\n") }]);
  const out = await skillBytes({ kind: "archive", bytes });
  assert.deepEqual(unzip(out).map((x: any) => x.path).sort(), ["tidy/SKILL.md", "tidy/run.sh"]);
  const top = zip([{ path: "SKILL.md", data: Buffer.from("---\nname: t\ndescription: T.\n---\nT.\n") }]);
  assert.deepEqual(unzip(await skillBytes({ kind: "archive", bytes: top })).map((x: any) => x.path), ["SKILL.md"]);
});

test("an overwrite review that does not say which files it keeps is not confirmed: nothing is applied (Codex)", async () => {
  const { h } = home();
  const s = await serve({
    "POST /v1/projects/desk/import": (_b, q) => (q.get("dryRun") ? review({ plan: { add: [], overwrite: ["skills/pdf-tidy/SKILL.md"] } }) : { kind: "skill", name: "pdf-tidy", written: [], digest: "d-1" }),
  });
  const r = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--yes", "--overwrite");
  s.close();
  assert.notEqual(r.code, 0);
  assert.match(r.out, /which files an overwrite keeps/);
  assert.equal(s.seen.length, 1, "the review alone");
});

test("a package is sent rebuilt from the files its list names: bytes it no longer names stay here (Codex)", async () => {
  const { packageBytes } = await import("../src/skill-source.mjs");
  const { zip, unzip } = await import("@foldrun/core");
  const kept = zip([{ path: "agents/w/agent.md", data: Buffer.from("w") }]);
  // A stale payload before the listed one (as an archive changed in place keeps it): not in what is sent.
  const stale = Buffer.concat([Buffer.from("SECRET=stale-bytes"), kept]);
  const fixed = Buffer.from(stale);
  const eocd = fixed.length - 22;
  fixed.writeUInt32LE(fixed.readUInt32LE(eocd + 16) + 18, eocd + 16);
  const cdAt = fixed.readUInt32LE(eocd + 16);
  fixed.writeUInt32LE(fixed.readUInt32LE(cdAt + 42) + 18, cdAt + 42);
  const out = await packageBytes("p.zip", fixed);
  assert.equal(out.includes("stale-bytes"), false);
  assert.deepEqual(unzip(out).map((x: any) => x.path), ["agents/w/agent.md"]);
  await assert.rejects(packageBytes("p.zip", zip([{ path: "agents/w/.env", data: Buffer.from("K=1") }])), /an \.env file may hold secrets/);
  await assert.rejects(packageBytes("p.zip", zip([{ path: "tidy/SKILL.md", data: Buffer.from("x") }])), /changed while it was read/);
  await assert.rejects(packageBytes("p.zip", zip([{ path: "repo/.claude/skills/tidy/SKILL.md", data: Buffer.from("x") }, { path: "repo/README.md", data: Buffer.from("r") }])), /nothing a project imports/);
});

test("a dry run that would replace files without --overwrite fails as the install would, in both formats (Codex)", async () => {
  const { h } = home();
  const s = await serve({ "POST /v1/projects/desk/import": () => review({ plan: { add: [], overwrite: ["skills/pdf-tidy/SKILL.md"], keep: [] } }) });
  const plain = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--dry-run");
  const json = await run(s.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--dry-run", "--json");
  s.close();
  assert.equal(plain.code, 1, plain.out);
  assert.match(plain.out, /already in project desk/);
  assert.equal(json.code, 1, json.out);
  assert.equal(s.seen.length, 2, "the reviews alone");
});

test("a folder holding a SKILL.md and a project's own files is refused before anything is sent (Codex)", async () => {
  const d = fs.mkdtempSync(path.join(tmp, "proj-"));
  fs.writeFileSync(path.join(d, "SKILL.md"), "---\nname: p\ndescription: P.\n---\nP.\n");
  fs.writeFileSync(path.join(d, "AGENTS.md"), "# project\n");
  await assert.rejects(skillSource(d), /cannot be told — nothing was sent/);
  fs.rmSync(path.join(d, "AGENTS.md"));
  fs.mkdirSync(path.join(d, "agents", "openai.yaml.d"), { recursive: true });
  assert.equal((await skillSource(d)).kind, "folder");
});

test("a folder named any way (claude:, a path) with a project's files is not sent (Codex)", async () => {
  const d = fs.mkdtempSync(path.join(tmp, "projb-"));
  fs.writeFileSync(path.join(d, "SKILL.md"), "---\nname: p\ndescription: P.\n---\nP.\n");
  fs.writeFileSync(path.join(d, "AGENTS.md"), "# the skill's own notes\n");
  assert.ok((await skillBytes({ kind: "folder", dir: d })).length > 0, "an AGENTS.md beside a skill is its own");
  fs.mkdirSync(path.join(d, "agents", "w"), { recursive: true });
  fs.writeFileSync(path.join(d, "agents", "w", "agent.md"), "---\nname: w\n---\nW.\n");
  await assert.rejects(skillBytes({ kind: "folder", dir: d }), /cannot be told — nothing was sent/);
});

test("only text-only skill imports can step back, for both review and apply", async () => {
  const { h, claude } = home();
  const archive = path.join(h, "pdf-tidy.skill");
  const folder = path.join(claude, "pdf-tidy");
  const refuse = (version: string) => failing(400, { error: `unknown API version ${version}`, code: "unknown_api_version", known: ["2026-12-16"] });
  const route = "POST /v1/projects/desk/import";
  const legacy = await serve({ [route]: (_b, _q, headers) => headers["foldrun-version"] === "2026-12-16" ? review() : refuse(API_VERSION) });
  try {
    const r = await run(legacy.url, h, "import", "claude:pdf-tidy", "--to", "desk", "--dry-run");
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(legacy.seen.map((x) => x.headers["foldrun-version"]), [API_VERSION, "2026-12-16"]);
  } finally {
    legacy.close();
  }
  fs.writeFileSync(path.join(folder, "logo.png"), Buffer.from([0, 255]));
  fs.writeFileSync(archive, await skillBytes({ kind: "folder", dir: folder }));
  for (const library of [true, false]) {
    const platform = await serve({
      [library ? "POST /v1/organization/skills/import" : route]: (_b, q) => q.has("dryRun") ? review() : refuse("2026-12-18"),
    });
    try {
      const r = await run(platform.url, h, "import", library ? archive : "claude:pdf-tidy", ...(library ? ["--library"] : ["--to", "desk"]), "--yes");
      assert.notEqual(r.code, 0, r.out);
      assert.deepEqual(platform.seen.map((x) => x.headers["foldrun-version"]), ["2026-12-18", "2026-12-18"]);
      assert.equal(platform.seen[1].query.has("dryRun"), false);
    } finally {
      platform.close();
    }
  }
});

test("library skills sends nested multipart filenames, project header and version cursors", async (t) => {
  const { claude } = home();
  const skill = { type: "skill", id: "skill_one", display_title: "Tidy PDFs" };
  const version = { type: "skill_version", id: "skver_one", skill_id: skill.id, version: "1234" };
  const s = await serve({
    "POST /v1/skills": () => skill,
    "GET /v1/skills": () => ({ data: [skill], next_page: null }),
    "GET /v1/skills/skill_one": () => skill,
    "DELETE /v1/skills/skill_one": () => ({ id: skill.id, type: "skill_deleted" }),
    "POST /v1/skills/skill_one/versions": () => version,
    "GET /v1/skills/skill_one/versions": () => ({ data: [version], next_page: null }),
    "GET /v1/skills/skill_one/versions/1234": () => version,
    "DELETE /v1/skills/skill_one/versions/1234": () => ({ id: "1234", type: "skill_version_deleted" }),
  });
  t.after(() => s.close());
  const run = (...args: string[]) => cli(["library", "skills", ...args, "--json", "--url", s.url, "--token", "k"]);
  for (const file of [".git", ".skill-api.json", ".import.json"]) fs.writeFileSync(path.join(claude, "pdf-tidy", file), "local metadata");
  const put = await run("put", path.join(claude, "pdf-tidy"), "--title", "Tidy PDFs", "--to", "desk", "--once", "tidy-release");
  assert.equal(put.code, 0, put.out);
  const posted = s.seen.find(r => r.method === "POST")!;
  assert.equal(posted.headers["idempotency-key"], "tidy-release");
  assert.equal(posted.headers["anthropic-workspace-id"], "desk");
  assert.doesNotMatch(posted.body, /local metadata|\.skill-api\.json|filename="pdf-tidy\/\.git"/);
  assert.match(posted.body, /filename="pdf-tidy\/scripts\/run.sh"/);
  assert.match(posted.body, /name="display_title"\r\n\r\nTidy PDFs/);
  for (const args of [
    ["ls", "--organization", "--limit", "1", "--source", "custom"], ["versions", skill.id, "--page", "cursor"],
    ["publish", skill.id, path.join(claude, "pdf-tidy")], ["info", skill.id], ["info", skill.id, "1234"],
    ["rm", skill.id, "1234", "--yes"], ["rm", skill.id, "--yes"],
  ]) {
    const r = await run(...args);
    assert.equal(r.code, 0, r.out);
  }
  assert.ok(s.seen.some(r => r.query.get("scope") === "organization"));
  assert.ok(s.seen.some(r => r.query.get("page") === "cursor"));
  fs.writeFileSync(path.join(claude, "pdf-tidy", "example%22.md"), "example");
  const before = s.seen.length;
  const refused = await run("publish", skill.id, path.join(claude, "pdf-tidy"));
  assert.notEqual(refused.code, 0);
  assert.match(refused.out, /multipart cannot preserve/);
  assert.equal(s.seen.length, before);
});

test("library skills rejects unsafe deletion segments and ambiguous or linked uploads before any request", async (t) => {
  const s = await serve({});
  t.after(() => s.close());
  const { h, claude } = home();
  const folder = path.join(claude, "pdf-tidy");
  fs.symlinkSync(claude, path.join(h, "alias"));
  const agent = path.join(folder, "agents/w");
  fs.mkdirSync(agent, { recursive: true });
  fs.writeFileSync(path.join(agent, "agent.md"), "private project agent");
  const invalid = [
    ...["", ".", "..", "a/b"].map(v => ["rm", "skill_one", v, "--yes"]),
    ["rm", "skill_one", "--version", "1234", "--yes"], ["rm", "skill_one", "--version", "--yes"],
    ["rm", "..", "--yes"], ["ls", "--to"], ["ls", "--to", " "],
    ["put", folder, "--organization"], ["publish", "skill_one", folder],
    ["put", path.join(h, "alias/notes")],
  ];
  for (const args of invalid) {
    const r = await cli(["library", "skills", ...args, "--url", s.url, "--token", "k"]);
    assert.notEqual(r.code, 0, JSON.stringify(args));
  }
  assert.deepEqual(s.seen.filter(r => r.url.startsWith("/v1/skills")), []);
});
