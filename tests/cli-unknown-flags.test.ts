// A flag no command reads stops the command (src/known-flags.mjs). It was
// ignored: `deploy desk --yes --dryrun` deployed for real and deleted files.
// The other half matters as much: every flag the help, the docs, the setup
// scripts and the CLI's own command strings use must go on being taken.
//
//   node --test tests/cli-unknown-flags.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { flagProblem, isFlag, closest } from "../src/known-flags.mjs";
import { FLAGS_BY_COMMAND } from "../src/flag-table.mjs";
import { render } from "../scripts/flag-table.mjs";
import { PLATFORM_VERBS } from "../src/koder-args.mjs";
import { serve, at, cli } from "./fake-platform.ts";

const ROOT = path.join(import.meta.dirname, "..");
const read = (f: string) => fs.readFileSync(path.join(ROOT, f), "utf8");

test("src/flag-table.mjs is what the code says (node scripts/flag-table.mjs writes it)", () => {
  assert.equal(read("src/flag-table.mjs"), render());
  // `update` and `help` are bin/foldrun.mjs's own, `repo` is gone and only says so; everything else has a row.
  assert.deepEqual([...PLATFORM_VERBS].filter((v) => !(v in FLAGS_BY_COMMAND) && !["update", "help", "repo"].includes(v)), []);
});

/** What flagProblem says of a command line as typed (quotes and `…` already gone). */
function said(line: string): string | null {
  const words = line.split(/\s+/).filter(Boolean);
  const own = words[0] === "koder" && !PLATFORM_VERBS.has(words[1]) ? ["code", ...words.slice(1)] : words.slice(1);
  const end = own.indexOf("--");
  const args = end < 0 ? own : own.slice(0, end);
  const flags: Record<string, unknown> = {};
  for (const w of args.slice(1)) if (isFlag(w)) flags[w.slice(2)] = true;
  // gateway takes --url=… and --token=… (bin/foldrun.mjs)
  if (args[0] === "gateway") for (const k of Object.keys(flags)) if (/^(url|token)=/.test(k)) delete flags[k];
  if (args[0] === "update" || args[0] === "help" || args[0].startsWith("-")) return null;
  const wrong = flagProblem(args[0], args.slice(1).filter((w) => !isFlag(w)), flags, []);
  return wrong ? ("problem" in wrong ? wrong.problem : wrong.note) : null;
}

test("every flag the help shows is taken by the command it is shown with", async () => {
  const help = (await cli(["--help"])).out;
  const bad: string[] = [];
  let checked = 0;
  for (const l of help.split("\n")) {
    const usage = /^\s*foldrun ([a-z][a-z0-9-]*)\b/.exec(l);
    if (usage) {
      for (const [, f] of l.matchAll(/(?<![\w-])--([a-z][a-z0-9-]*)/g)) {
        checked++;
        const wrong = said(`foldrun ${usage[1]} --${f}`);
        if (wrong) bad.push(`${l.trim().slice(0, 80)}: ${wrong}`);
      }
      continue;
    }
    // "  --a / --b <x>   command, command verb: what it does there; command: …"
    const opt = /^\s*(--\S+(?:\s+(?:\/\s+)?--\S+)*)(?:\s"?<[^>]+>"?)?\s+(.*)$/.exec(l);
    if (!opt) continue;
    const commands = opt[2].split(";").flatMap((clause) => (clause.includes(":") ? clause.split(":")[0].split(",") : [])).map((x) => x.trim().split(" ")[0]).filter((w) => PLATFORM_VERBS.has(w) && w !== "update");
    for (const [, f] of opt[1].matchAll(/--([a-z][a-z0-9-]*)/g)) {
      for (const cmd of commands) {
        checked++;
        const wrong = said(`foldrun ${cmd} --${f}`);
        if (wrong) bad.push(`${l.trim().slice(0, 80)}: ${wrong}`);
      }
    }
  }
  assert.ok(checked > 400, `only ${checked} flags found in the help`);
  assert.deepEqual(bad, []);
});

/** Every `foldrun …`/`koder …` command line with a flag in some text, ending where a shell or a quote would end it. */
function linesIn(text: string): string[] {
  const out: string[] = [];
  const flat = text.replace(/\\\r?\n\s*/g, " ").replace(/\$\{[^{}]*\}/g, "x").replace(/\\?"[^"\n]{0,200}?\\?"/g, (m) => (/\b(foldrun|koder) /.test(m) ? m : "x"));
  for (const m of flat.matchAll(/(?<![\w./@-])(foldrun|koder) ([a-z][a-z0-9-]*)((?: [^\n`'"|&;>)(#·…—]*)?)/g)) {
    if (PLATFORM_VERBS.has(m[2]) && / --[a-z]/.test(m[3])) out.push(`${m[1]} ${m[2]}${m[3].replace(/[[\]<>{},|\\$]|\.+(?= |$)/g, " ")}`);
  }
  return out;
}

test("every command line in the docs, the CLI's own text and its scripts is taken", () => {
  const files = [
    ...fs.readdirSync(path.join(ROOT, "docs")).filter((f) => f.endsWith(".md")).map((f) => `docs/${f}`),
    ...fs.readdirSync(path.join(ROOT, "src")).filter((f) => f.endsWith(".mjs") && f !== "known-flags.mjs").map((f) => `src/${f}`),
    ...fs.readdirSync(path.join(ROOT, "scripts")).map((f) => `scripts/${f}`),
    "bin/foldrun.mjs", "bin/koder.mjs", "README.md", "claude-plugin/foldrun/skills/talk/SKILL.md",
  ];
  const bad: string[] = [];
  let checked = 0;
  for (const f of files) {
    for (const line of linesIn(read(f))) {
      checked++;
      const wrong = said(line);
      if (wrong) bad.push(`${f}: ${line.slice(0, 120)} — ${wrong.split("\n")[0]}`);
    }
  }
  assert.ok(checked > 300, `only ${checked} command lines found`);
  assert.deepEqual(bad, []);
});

// What runs on customers' machines without anybody typing it: Claude Code's settings (status line, hooks, MCP
// servers), and the setup scripts (foldrun-ir src/scripts/claude-code.sh and .ps1, copied to cloudagent.ir).
const EMITTED = [
  "gateway status-line", "gateway status-line --cache 0",
  ...["usage", "status", "upgrade", "limits", "privacy", "feedback", "login", "logout", "cloud"].map((v) => `gateway ${v} --hook`),
  "gateway login --url u", "gateway cloud list --to p", "gateway cloud wait run-1 --to p", "gateway cloud start --to p",
  "generate pptx --here --json", "sessions hook claude", "sessions hook install", "talk --plain --max 60",
  "mcp --url u", "mcp --web --url u", "mcp --cloud-browser --url u", "browser mcp --url u", "browser setup --url u",
  "login --url u", "whoami --url u", "doctor --url u", "guide --home", "guide --home --off", "mcp --help",
  "keys create laptop --model-access --cap 20 --daily 5 --wallet 5 --claude-code --url u",
  "keys create laptop --gateway --cap 20 --daily 5 --claude-code", "keys create laptop --gateway --login --claude-code",
];

test("what Claude Code's settings and the setup scripts run is taken without a word", () => {
  for (const line of EMITTED) for (const exe of ["foldrun", "koder"]) assert.equal(said(`${exe} ${line}`), null, line);
});

test("a program's own command line with a flag this release does not know goes on, with a note", () => {
  for (const line of ["mcp --long-gone", "browser mcp --long-gone", "gateway status-line --long-gone", "gateway usage --hook --long-gone", "sessions hook claude --long-gone"]) {
    assert.match(said(`foldrun ${line}`) ?? "", /^ignored: .*--long-gone/, line);
  }
});

test("deploy --dryrun stops before anything is asked or sent, and names --dry-run", async () => {
  const s = await serve({});
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flags-"));
  fs.mkdirSync(path.join(dir, "agents/a"), { recursive: true });
  fs.writeFileSync(path.join(dir, "agents/a/agent.md"), "---\nname: a\n---\nHi.\n");
  for (const args of [["--yes", "--dryrun"], ["--yes", "--dry_run"], ["-y"], ["--yes", "—dry-run"], ["--receiver", "x"], ["--yes=true"]]) {
    const r = await cli(["deploy", dir, ...args, "--url", s.url, "--token", "k"]);
    assert.notEqual(r.code, 0, args.join(" "));
    assert.match(r.stderr, /Nothing was run/, args.join(" "));
    assert.equal(s.seen.length, 0, args.join(" "));
  }
  const r = await cli(["deploy", dir, "--yes", "--dryrun", "--url", s.url, "--token", "k"]);
  assert.match(r.stderr, /does not read --dryrun — did you mean --dry-run\?/);
  s.close();
});

test("--dry-run on a verb that never reads it sends nothing", async () => {
  const s = await serve({ "/v1/secrets": () => ({ ok: true, secrets: [{ name: "KEY" }] }), "/v1/projects/p/secrets": () => ({ ok: true, secrets: [{ name: "KEY" }] }) });
  const r = await at(s.url, "secrets", "rm", "KEY", "--to", "p", "--yes", "--dry-run");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /no --dry-run, so nothing was sent/);
  assert.deepEqual(s.seen.filter((x) => x.method !== "GET"), []);
});

test("a read ignores another command's flag as before, and refuses one nothing knows", () => {
  assert.equal(said("foldrun audit --receiver x"), null);
  assert.match(said("foldrun audit --recevier x") ?? "", /does not read --recevier/);
  assert.match(said("foldrun keys rm x --receiver y") ?? "", /does not read --receiver/);
});

test("--json where a command has none is refused, naming the ones that have it", async () => {
  const s = await serve({});
  const r = await at(s.url, "deploy", "--json");
  s.close();
  assert.notEqual(r.code, 0);
  assert.match(r.stderr, /deploy has no --json.*runs/s);
  assert.equal(r.stdout, "");
  assert.equal(s.seen.length, 0);
});

test("--json on a verb without it keeps text out of stdout and fails", async () => {
  const s = await serve({ "/v1/keys": () => ({ keys: [] }), "/v1/organization/library": () => ({ files: [] }), "/v1/projects/p/secrets": () => ({ secrets: [{ name: "KEY" }] }) });
  const r = await at(s.url, "secrets", "ls", "--to", "p", "--json");
  s.close();
  if (r.stdout) JSON.parse(r.stdout);
  else assert.equal(r.code, 1, r.out);
});

test("words after -- and text that starts with dashes are words", async () => {
  assert.equal(isFlag("--dry-run"), true);
  assert.equal(isFlag("--to=x"), true);
  for (const w of ["--", "---", "--- a heading", "--why does it stop", "-x", "x"]) assert.equal(isFlag(w), false, w);
  const bodies: string[] = [];
  const s = await serve({ "/v1/projects": () => ({ projects: [{ name: "p" }], workspaces: [{ name: "p" }] }), "POST /v1/projects/p/runs/run-1/message": (b) => (bodies.push(b), { ok: true }) });
  const r = await cli(["message", "run-1", "--to", "p", "--url", s.url, "--token", "k", "--", "--not a flag", "--nor-this"]);
  s.close();
  assert.doesNotMatch(r.out, /Nothing was run/);
  assert.equal(bodies.length, 1, r.out);
  assert.match(bodies[0], /--not a flag/);
});

test("closest: a swap, a missing dash, nothing far", () => {
  assert.equal(closest("dryrun", ["dry-run", "to"]), "dry-run");
  assert.equal(closest("roel", ["role", "to"]), "role");
  assert.equal(closest("bogus", ["to", "all", "json"]), undefined);
});
