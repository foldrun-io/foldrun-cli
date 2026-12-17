// `foldrun agent new`, `flow new`, `tool new` — one document inside a
// workspace, with the frontmatter its format requires.
//
// The templates come from core, shared with the dashboard's New button and
// checked by the same validator. What these tests pin is that the files land
// in the RIGHT workspace in every folder shape, and that `foldrun check`
// passes on what was written — a scaffold the validator then rejects is
// worse than no scaffold.
//
//   node --test tests/cli-scaffold.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = path.join(import.meta.dirname, "..");
const CLI = path.join(ROOT, "bin/foldrun.mjs");
// A home of its own: the person's saved site (~/.foldrun/site.json) must not change what the CLI prints here.
const ENV = { ...process.env, FOLDRUN_HOME: fs.mkdtempSync(path.join(os.tmpdir(), "scaffold-home-")), FOLDRUN_DATA: undefined, FOLDRUN_URL: undefined, FOLDRUN_TOKEN: undefined, KODER_SITE: "", NO_COLOR: "1" };

const run = (cwd: string, ...args: string[]) => spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, ...args], { encoding: "utf8", cwd, env: ENV });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-scaffold-"));
const read = (...p: string[]) => fs.readFileSync(path.join(...p), "utf8");
const exists = (...p: string[]) => fs.existsSync(path.join(...p));

/** An account with one workspace, and one with two. */
function account(...workspaces: string[]): string {
  const root = path.join(tmp(), "acme");
  spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, "init", root, "--project", workspaces[0]], { encoding: "utf8", env: ENV });
  for (const w of workspaces.slice(1)) run(root, "new", w);
  return root;
}

test("agent new writes the agent, names every key, and check passes on it", () => {
  const root = account("main");
  const r = run(root, "agent", "new", "checker");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const file = path.join(root, "workspaces/main/agents/checker/agent.md");
  assert.ok(fs.existsSync(file));
  assert.match(read(file), /^name: checker$/m);
  assert.match(r.stdout, /created agent checker/);
  // Every frontmatter key the template wrote is explained beside it.
  for (const key of ["name", "description", "model", "effort", "tools"]) {
    assert.match(r.stdout, new RegExp(`^\\s+${key}\\s`, "m"), `${key} is explained`);
  }
  assert.match(r.stdout, /foldrun check/);
  assert.equal(run(root, "check").status, 0, "the scaffold validates");
});

test("flow new names an agent that actually exists here", () => {
  const root = account("main");
  run(root, "agent", "new", "checker");
  const r = run(root, "flow", "new", "nightly");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const flow = read(root, "workspaces/main/flows/nightly.md");
  assert.match(flow, /^trigger: manual$/m);
  assert.match(flow, /\[\[(checker|researcher|writer)\]\]/, "a real agent, not a placeholder");
  assert.equal(run(root, "check").status, 0);
});

test("tool new makes a folder with the program beside the definition", () => {
  const root = account("main");
  const r = run(root, "tool", "new", "uuid-service");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(exists(root, "workspaces/main/tools/uuid-service/tool.md"));
  assert.ok(exists(root, "workspaces/main/tools/uuid-service/run.mjs"), "the code is a file, not a fenced block");
  assert.match(read(root, "workspaces/main/tools/uuid-service/tool.md"), /^run: run\.mjs$/m);
  assert.doesNotMatch(read(root, "workspaces/main/tools/uuid-service/tool.md"), /^transport:/m);
  assert.equal(run(root, "check").status, 0);
});

test("--language picks the program's language, and --transport its kind", async () => {
  const root = account("main");
  assert.equal(run(root, "tool", "new", "py-thing", "--language", "python").status, 0);
  assert.ok(exists(root, "workspaces/main/tools/py-thing/run.py"));

  assert.equal(run(root, "tool", "new", "remote-api", "--transport", "http").status, 0);
  assert.match(read(root, "workspaces/main/tools/remote-api/tool.md"), /^base: /m);

  // A GraphQL API is one file too, with core's template (FOL-679).
  assert.equal(run(root, "tool", "new", "gh-api", "--transport", "graphql").status, 0);
  assert.match(read(root, "workspaces/main/tools/gh-api/tool.md"), /^mutations: false/m);
  assert.match(read(root, "workspaces/main/tools/gh-api/tool.md"), /^url: https:\/\//m);

  // A WebSocket tool too (FOL-681) — with a core that has its template;
  // an older one says so and writes nothing rather than a guess.
  const ws = run(root, "tool", "new", "price-feed", "--transport", "websocket");
  const kinds = await import("@foldrun/core/kinds");
  if (typeof (kinds as Record<string, unknown>).websocketToolStarter === "function") {
    assert.equal(ws.status, 0, ws.stderr);
    assert.match(read(root, "workspaces/main/tools/price-feed/tool.md"), /^url: wss?:\/\//m);
    assert.match(read(root, "workspaces/main/tools/price-feed/tool.md"), /^url: wss:\/\//m);
  } else {
    assert.equal(ws.status, 1);
    assert.match(ws.stderr, /--transport websocket needs a newer @foldrun\/core/);
    assert.ok(!exists(root, "workspaces/main/tools/price-feed/tool.md"));
  }

  // A gRPC service is a folder: tool.md and the .proto it names, with core's
  // template (FOL-680) — or, on a core without one, a sentence and no file.
  const grpc = run(root, "tool", "new", "billing", "--transport", "grpc");
  if (typeof (kinds as Record<string, unknown>).grpcToolStarter === "function") {
    assert.equal(grpc.status, 0, grpc.stderr);
    assert.match(read(root, "workspaces/main/tools/billing/tool.md"), /^target: /m);
    assert.match(read(root, "workspaces/main/tools/billing/tool.md"), /^proto: \[billing\.proto\]/m);
    assert.match(read(root, "workspaces/main/tools/billing/billing.proto"), /^service Example/m);
  } else {
    assert.equal(grpc.status, 1);
    assert.match(grpc.stderr, /--transport grpc needs a newer @foldrun\/core/);
    assert.ok(!exists(root, "workspaces/main/tools/billing/tool.md"), "nothing was written");
  }

  const bad = run(root, "tool", "new", "nope", "--transport", "carrier-pigeon");
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /--transport takes script, http, mcp, graphql, websocket or grpc/);
  assert.ok(!exists(root, "workspaces/main/tools/nope/tool.md"), "nothing was written");
});

test("in an account with two workspaces it asks which, and --to answers", () => {
  const root = account("blog-desk", "ads-desk");
  const asked = run(root, "agent", "new", "checker");
  assert.equal(asked.status, 1);
  assert.match(asked.stderr, /which project\? --to <name> — this account has ads-desk, blog-desk/);

  const r = run(root, "agent", "new", "checker", "--to", "ads-desk");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(exists(root, "workspaces/ads-desk/agents/checker/agent.md"));
  assert.ok(!exists(root, "workspaces/blog-desk/agents/checker/agent.md"));

  const wrong = run(root, "agent", "new", "other", "--to", "nowhere-desk");
  assert.equal(wrong.status, 1);
  assert.match(wrong.stderr, /no project called "nowhere-desk" here/);
});

test("standing inside a workspace of an account needs no --to", () => {
  const root = account("blog-desk", "ads-desk");
  const inside = path.join(root, "workspaces", "ads-desk");
  const r = run(inside, "flow", "new", "nightly");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(exists(inside, "flows/nightly.md"));
});

test("a flat workspace works the same, with no account around it", () => {
  const dir = path.join(tmp(), "my-desk");
  spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, "init", dir, "--flat"], { encoding: "utf8", env: ENV });
  const r = run(dir, "agent", "new", "checker");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(exists(dir, "agents/checker/agent.md"));
  assert.equal(run(dir, "check").status, 0);
});

test("a folder that is not a workspace is told what it is", () => {
  const dir = tmp();
  const r = run(dir, "agent", "new", "checker");
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /not a project/);
});

test("it refuses to overwrite one that exists, and the name must be kebab-case", () => {
  const root = account("main");
  assert.equal(run(root, "agent", "new", "checker").status, 0);
  const twice = run(root, "agent", "new", "checker");
  assert.equal(twice.status, 1);
  assert.match(twice.stderr, /already has agents\/checker\/agent\.md — refusing to overwrite/);

  const shouty = run(root, "agent", "new", "Checker One");
  assert.equal(shouty.status, 1);
  assert.match(shouty.stderr, /kebab-case only/);
});

test("new is the only verb, and a missing name says what to type", () => {
  const root = account("main");
  const verb = run(root, "agent", "edit", "checker");
  assert.equal(verb.status, 1);
  assert.match(verb.stderr, /new, run, link, unlink, import, ls are the verbs, not "edit"/);

  const nameless = run(root, "flow", "new");
  assert.equal(nameless.status, 1);
  assert.match(nameless.stderr, /which flow\? `foldrun flow new <name>`/);
});

test("extract migrates agent grants, preserves other header text and retains program arguments", () => {
  const root = tmp();
  const agent = path.join(root, "agents/reporter");
  fs.mkdirSync(agent, { recursive: true });
  fs.mkdirSync(path.join(root, "scripts"));
  const script = "scripts/report.py";
  fs.writeFileSync(path.join(root, script), '"""Print the report."""\n');
  fs.writeFileSync(path.join(root, "scripts/report.json"), '{"args":{"month":"Report month"}}');
  const raw = "---\nname: reporter # keep\ntools: [read] # keep this too\nscripts: [report.py]\n---\nOriginal body.\n";
  fs.writeFileSync(path.join(agent, "agent.md"), raw);
  const preview = run(root, "extract", "--dry-run");
  assert.equal(preview.status, 0, preview.stderr);
  assert.match(preview.stdout, /tools\/report\/tool\.md and tools\/report\/report\.py/);
  assert.equal(read(agent, "agent.md"), raw);
  assert.ok(!exists(root, "tools"));
  const result = run(root, "extract");
  assert.equal(result.status, 0, result.stderr);
  assert.match(read(root, "tools/report/tool.md"), /run: "report.py"/);
  assert.match(read(root, "tools/report/tool.md"), /description: "Print the report."/);
  assert.match(read(root, "tools/report/tool.md"), /args: {"month":"Report month"}/);
  assert.equal(read(root, "tools/report/report.py"), '"""Print the report."""\n');
  assert.equal(read(root, "tools/report/report.json"), '{"args":{"month":"Report month"}}');
  assert.ok(!exists(root, script));
  assert.match(read(agent, "agent.md"), /name: reporter # keep\ntools: \[read, "report"\] # keep this too/);
  assert.ok(read(agent, "agent.md").endsWith("---\nOriginal body.\n"));
});

test("extract checks all destinations before it moves a program, and a shared library tool migrates once", async () => {
  const { extractAgentScripts } = await import("../src/extract-agent-scripts.mjs");
  const root = fs.realpathSync(tmp());
  const library = path.join(root, "library");
  fs.mkdirSync(path.join(library, "scripts"), { recursive: true });
  fs.writeFileSync(path.join(library, "scripts", "format.py"), '"""Format a report.\n:param text: Input text\n"""\n');
  for (const project of ["a", "b"]) {
    const ws = path.join(root, project);
    fs.mkdirSync(path.join(ws, "agents/editor"), { recursive: true });
    fs.writeFileSync(path.join(ws, "agents/editor/agent.md"), "---\nname: editor\nscripts:\n  - format.py\n---\nEdit.\n");
  }
  const second = path.join(root, "b");
  fs.mkdirSync(path.join(second, "tools/format"), { recursive: true });
  assert.throws(() => extractAgentScripts(second, library, false), /shadow/);
  assert.ok(exists(library, "scripts/format.py"));
  fs.rmdirSync(path.join(second, "tools/format"));
  for (const project of ["a", "b"]) {
    assert.deepEqual(extractAgentScripts(path.join(root, project), library, false), [["format", "format.py", "library/"]]);
    assert.match(read(root, project, "agents/editor/agent.md"), /tools: \["format"\]/);
  }
  assert.ok(!exists(library, "scripts/format.py"));
  assert.match(read(library, "tools/format/tool.md"), /args: {"text":"Input text"}/);
});

test("extract supplies a check finding for a tool that needs a description", async () => {
  const { extractAgentScripts } = await import("../src/extract-agent-scripts.mjs");
  const { checkFiles, readTree } = await import("@foldrun/core");
  const root = fs.realpathSync(tmp());
  fs.mkdirSync(path.join(root, "agents/editor"), { recursive: true });
  fs.mkdirSync(path.join(root, "scripts"));
  fs.writeFileSync(path.join(root, "agents/editor/agent.md"), "---\nname: editor\nscripts: [count.sh]\n---\nCount.\n");
  fs.writeFileSync(path.join(root, "scripts/count.sh"), "echo 1\n");
  const issues = () => checkFiles(readTree(root));
  assert.equal(issues().filter(f => f.rule === "tool/scripts-field" && f.level === "error").length, 2);
  extractAgentScripts(root, path.join(root, "library"), false);
  const after = issues();
  assert.ok(after.every(f => f.rule !== "tool/scripts-field"));
  assert.ok(after.some(f => f.file === "tools/count/tool.md" && f.message.includes("TODO")));
});

test("extract updates imported agent files with scalar tools and CRLF", async () => {
  const { extractAgentScripts } = await import("../src/extract-agent-scripts.mjs");
  const root = fs.realpathSync(tmp());
  fs.mkdirSync(path.join(root, ".agents/agents"), { recursive: true });
  fs.mkdirSync(path.join(root, "scripts"));
  fs.writeFileSync(path.join(root, "scripts", "monthly.report.mjs"), "/** Report. */\n");
  const file = path.join(root, ".agents/agents/editor.md");
  fs.writeFileSync(file, "---\r\ntools: read, write # keep\r\nscripts: [monthly.report.mjs]\r\n---\r\nAct.\r\n");
  extractAgentScripts(root, path.join(root, "library"), false);
  assert.match(read(file), /tools: \["read","write","monthly.report"\] # keep\r\n/);
  assert.ok(read(file).endsWith("---\r\nAct.\r\n"));
});

test("a granted program inside a skill stays available to the skill after extraction", async () => {
  const { extractAgentScripts } = await import("../src/extract-agent-scripts.mjs");
  const root = fs.realpathSync(tmp());
  const agent = path.join(root, "agents/reporter");
  const helper = "skills/reports/scripts/clean.py";
  fs.mkdirSync(path.dirname(path.join(agent, helper)), { recursive: true });
  fs.writeFileSync(path.join(agent, helper), '"""Clean a report."""\n');
  fs.writeFileSync(path.join(agent, "agent.md"), `---\nscripts: [{name: clean, run: ./${helper}}]\n---\n`);
  extractAgentScripts(root, path.join(root, "library"), false);
  assert.equal(read(agent, helper), read(root, "tools/clean/clean.py"));
});

test("extract preserves explicit callable names, built-in grants, denials and agent precedence", async () => {
  const { extractAgentScripts } = await import("../src/extract-agent-scripts.mjs");
  const root = fs.realpathSync(tmp());
  const agent = path.join(root, "agents/editor");
  fs.mkdirSync(agent, { recursive: true });
  fs.mkdirSync(path.join(root, ".agents/agents"), { recursive: true });
  fs.writeFileSync(path.join(root, ".agents/agents/editor.md"), "---\nscripts: [missing.py]\n---\n");
  fs.mkdirSync(path.join(root, "scripts"));
  fs.writeFileSync(path.join(root, "scripts/render.py"), "print(1)\n");
  fs.writeFileSync(path.join(root, "scripts/send.py"), "print(2)\n");
  const file = path.join(agent, "agent.md");
  fs.writeFileSync(file, "---\ntools: [write]\ndisallowedTools: [send_mail]\nscripts:\n  - {name: write, run: ../../scripts/render.py}\n  - {name: send-mail, run: shared/send.py}\n---\n");
  extractAgentScripts(root, path.join(root, "library"), false);
  assert.match(read(file), /tools: \[write, "\[\[write\]\]"\]/);
  assert.match(read(file), /disallowedTools: \[send_mail\]/);
  assert.match(read(root, "tools/write/tool.md"), /run: "render.py"/);
  assert.match(read(root, ".agents/agents/editor.md"), /scripts: \[missing.py\]/);
});

test("extract keeps a program referenced through the flow's working directory", async () => {
  const { extractAgentScripts } = await import("../src/extract-agent-scripts.mjs");
  const root = fs.realpathSync(tmp());
  for (const dir of ["agents/reporter", "scripts", "flows"]) fs.mkdirSync(path.join(root, dir), { recursive: true });
  fs.writeFileSync(path.join(root, "scripts/report.py"), "print(1)\n");
  fs.writeFileSync(path.join(root, "agents/reporter/agent.md"), "---\nscripts: [report.py]\n---\n");
  fs.writeFileSync(path.join(root, "flows/report.md"), '1. [[reporter]] — Report\n   run: python3 "$PWD/../../scripts/report.py"\n');
  assert.throws(() => extractAgentScripts(root, path.join(root, "library"), false), /report.md references report.py/);
  assert.ok(exists(root, "scripts/report.py"));
});
