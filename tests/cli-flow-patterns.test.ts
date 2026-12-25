// `foldrun flow add`, `flow show`, `agent link` / `unlink` — the dashboard
// canvas, from a terminal.
//
// What these pin: the bytes each pattern writes are core's (the canvas's)
// bytes, byte for byte; an edit `check` would call an error is refused and
// nothing is written; --dry-run writes nothing; on a platform the edit goes
// as the canvas sends it (PATCH { edit } / { list } / { set }); and `flow
// show` is plain text when it is not talking to a person.
//
//   node --test tests/cli-flow-patterns.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { applyPatternEdit, editFrontmatterList, setFrontmatterScalar } from "@foldrun/core/flow-patterns";
import { serve, at } from "./fake-platform.ts";
import { createHash } from "node:crypto";
const sha = (t: string) => createHash("sha256").update(t, "utf8").digest("hex");

const ROOT = path.join(import.meta.dirname, "..");
const CLI = path.join(ROOT, "bin/foldrun.mjs");
const ENV = { ...process.env, FOLDRUN_DATA: undefined, FOLDRUN_URL: undefined, FOLDRUN_TOKEN: undefined, FOLDRUN_HOME: "/nonexistent/foldrun-home", NO_COLOR: "1" };
const run = (cwd: string, ...args: string[]) => spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, ...args], { encoding: "utf8", cwd, env: ENV });

const FLOW = `---
name: publish
trigger: schedule
schedule: "0 9 * * 1"   # Monday
timezone: Australia/Sydney
---

Prose above the steps stays.

1. [[researcher]] — find one topic
2. [[writer]] — draft it
3. [[editor]] — tighten it

Notes below stay too.
`;
const agent = (name: string, extra = "", description = `The ${name}.`) =>
  `---\nname: ${name}\n${description ? `description: ${description}\n` : ""}model: haiku\ntools: [write]\n${extra}---\n\nYou are the ${name}.\n`;

/** An account with one workspace holding the flow above and its agents. */
function desk(): { root: string; ws: string } {
  const root = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-patterns-")), "acme");
  spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, "init", root, "--project", "main"], { encoding: "utf8", env: ENV });
  const ws = path.join(root, "projects/main");
  fs.rmSync(path.join(ws, "flows"), { recursive: true, force: true });
  fs.rmSync(path.join(ws, "agents"), { recursive: true, force: true });
  fs.rmSync(path.join(ws, "evals"), { recursive: true, force: true });
  fs.mkdirSync(path.join(ws, "flows"), { recursive: true });
  fs.writeFileSync(path.join(ws, "flows/publish.md"), FLOW);
  fs.writeFileSync(path.join(ws, "flows/digest.md"), "---\nname: digest\ntrigger: manual\n---\n\n1. [[writer]] — sum it up\n");
  for (const a of ["researcher", "writer", "editor", "fixer"]) {
    fs.mkdirSync(path.join(ws, "agents", a), { recursive: true });
    fs.writeFileSync(path.join(ws, "agents", a, "agent.md"), agent(a));
  }
  fs.mkdirSync(path.join(ws, "agents/bare"), { recursive: true });
  fs.writeFileSync(path.join(ws, "agents/bare/agent.md"), agent("bare", "", ""));
  return { root, ws };
}
const flowOf = (ws: string) => fs.readFileSync(path.join(ws, "flows/publish.md"), "utf8");

test("flow add review and its new-step aliases reject the loop-only judge flag", () => {
  const { root, ws } = desk();
  try {
    for (const pattern of ["review", "evaluator", "critic"]) {
      const result = run(root, "flow", "add", "publish", pattern, "--worker", "writer", "--critic", "editor", "--judge", "cites sources");
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.match(result.stderr, /review does not accept --judge/);
      assert.equal(flowOf(ws), FLOW);
    }
  } finally {
    fs.rmSync(path.dirname(root), { recursive: true, force: true });
  }
});

const rejectedAddOptions: [string, string[], RegExp][] = [
  ...([
    ["chain", "--agent", "writer"],
    ["parallel", "--agent", "writer", "--agent", "editor"],
    ["router", "--agent", "writer", "--case", "READY=editor"],
    ["review", "--worker", "writer", "--critic", "editor"],
    ["compare", "--candidate", "writer", "--candidate", "editor", "--judge", "fixer", "--rubric", "Check it"],
    ["workers", "--coordinator", "researcher", "--worker", "writer"],
    ["subflow", "--flow", "digest"],
  ].map(([pattern, ...args]) => [`${pattern} with --off`, [pattern, ...args, "--off"], /--off.*existing step/] as [string, string[], RegExp])),
  ["new parallel group with a shared instruction",
    ["parallel", "--agent", "writer", "--agent", "editor", "--instruction", "Draft this"], /--agent.*=instruction/],
  ["workers with no summary agent",
    ["workers", "--coordinator", "researcher", "--worker", "writer", "--summary-instruction", "Sum it up"], /--summary-instruction requires --summary <agent>/],
  ["router with instructions and no preceding group",
    ["router", "--after", "0", "--instruction", "Say READY", "--case", "READY=editor"], /--instruction requires --agent <name>/],
  ["router with instructions for an existing decision group",
    ["router", "--instruction", "Say READY", "--case", "READY=editor"], /--instruction requires --agent <name>/],
  ["parallel join discarding an earlier agent's inline instruction",
    ["parallel", "--group", "1", "--agent", "writer=Draft this", "--agent", "editor"], /--agent <name>.*--instruction/],
  ["parallel join with an empty instruction",
    ["parallel", "--group", "1", "--agent", "writer", "--instruction"], /--instruction needs text/],
];

for (const [label, args, error] of rejectedAddOptions) {
  test(`flow add rejects ${label} before writing`, (t) => {
    const { root, ws } = desk();
    t.after(() => fs.rmSync(path.dirname(root), { recursive: true, force: true }));
    const result = run(root, "flow", "add", "publish", ...args);
    assert.match(result.stderr, error);
    assert.equal(result.status, 1);
    assert.equal(flowOf(ws), FLOW);
  });
}

// Every palette block: the CLI's flags, and the edit the canvas would post.
const CASES: [string, string[], any][] = [
  ["chain", ["--agent", "fixer", "--instruction", "check it", "--after", "1"], { op: "insert", target: "fixer", instruction: "check it", at: { rail: 1 } }],
  ["step (chain's alias), last by default", ["--agent", "fixer"], { op: "insert", target: "fixer", at: { rail: 3 } }],
  ["parallel", ["--agent", "fixer", "--group", "2", "--instruction", "Check the draft"], { op: "insert", target: "fixer", instruction: "Check the draft", at: { column: 1 } }],
  ["parallel (last agent wins with --group)", ["--agent", "writer", "--agent", "fixer", "--group", "2"], { op: "insert", target: "fixer", at: { column: 1 } }],
  ["router", ["--agent", "researcher", "--instruction", "reply BUG or DOCS", "--cases", "BUG=writer,DOCS=editor", "--else", "fixer", "--after", "3"],
    { op: "router", router: "researcher", instruction: "reply BUG or DOCS", rail: 3, cases: [{ value: "BUG", target: "writer" }, { value: "DOCS", target: "editor" }], else: "fixer" }],
  ["parallel (new group)", ["--agent", "writer=Draft", "--agent", "editor=Review", "--agent", "fixer"],
    { op: "parallel", rail: 3, targets: [{ target: "writer", instruction: "Draft" }, { target: "editor", instruction: "Review" }, { target: "fixer" }] }],
  ["route (preceding group)", ["--case", "BUG=writer", "--case", "DOC=editor", "--case", "Q=fixer", "--case", "OTHER=researcher"],
    { op: "router", rail: 3, cases: [{ value: "BUG", target: "writer" }, { value: "DOC", target: "editor" }, { value: "Q", target: "fixer" }, { value: "OTHER", target: "researcher" }] }],
  ["review", ["--worker", "writer", "--critic", "editor", "--criterion", "Check sources"],
    { op: "review", rail: 3, worker: "writer", critic: "editor", criticInstruction: "Check sources.", until: "APPROVED", loop: 2 }],
  ["evaluator (legacy)", ["--at", "editor", "--loop", "2"],
    { op: "options", step: 2, set: { loop: "2", until: "APPROVED" } }],
  ["ensemble", ["--candidate", "writer=Brief", "--candidate", "writer=Detailed", "--judge", "editor", "--rubric", "Cite sources", "--mode", "combine"],
    { op: "compare", rail: 3, candidates: [{ target: "writer", instruction: "Brief" }, { target: "writer", instruction: "Detailed" }], judge: "editor", judgeInstruction: "Cite sources", mode: "combine" }],
  ["delegate", ["--coordinator", "researcher", "--worker", "writer", "--worker", "fixer", "--instruction", "Plan", "--summary", "editor", "--summary-instruction", "Sum it up"],
    { op: "workers", rail: 3, coordinator: "researcher", roster: ["writer", "fixer"], instruction: "Plan", summary: { target: "editor", instruction: "Sum it up" } }],
  ["fan-out", ["--at", "2", "--each", "lines", "--max", "5"], { op: "options", step: 1, set: { each: "lines", max: "5" } }],
  ["loop", ["--at", "editor", "--loop", "2", "--until", "SHIP", "--judge", "cites every source"], { op: "options", step: 2, set: { loop: "2", until: "SHIP", verify: "judge: cites every source" } }],
  ["approval", ["--at", "3"], { op: "approve", step: 2, on: true }],
  ["ask", ["--at", "1", "--question", "Which topic?"], { op: "options", step: 0, set: { ask: "Which topic?" } }],
  ["wait", ["--at", "2", "--wait", "30m"], { op: "options", step: 1, set: { wait: "30m" } }],
  ["wait (event)", ["--at", "2", "--wait", "event"], { op: "options", step: 1, set: { wait: "event" } }],
  ["rescue", ["--at", "2", "--on-fail", "fixer"], { op: "options", step: 1, set: { "on-fail": "fixer" } }],
  ["command", ["--at", "3", "--run", 'node "project/scripts/check.mjs" --strict'], { op: "options", step: 2, set: { run: 'node "project/scripts/check.mjs" --strict' } }],
  ["subflow", ["--flow", "digest", "--after", "0"], { op: "insert", target: "digest", subflow: true, at: { rail: 0 } }],
];

for (const [label, args, edit] of CASES) {
  test(`flow add ${label} writes exactly what the canvas writes`, () => {
    const { root, ws } = desk();
    const pattern = label.split(" ")[0];
    const r = run(root, "flow", "add", "publish", pattern, ...args);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(flowOf(ws), applyPatternEdit(FLOW, edit));
    assert.match(r.stdout, /flows\/publish\.md/);
    assert.match(r.stdout, /^\s+\+ /m, "the diff is printed");
  });
}

test("a router rejects mixed branch flag spellings before writing", () => {
  const { root, ws } = desk();
  const r = run(root, "flow", "add", "publish", "router", "--case", "BUG=writer", "--cases", "OTHER=editor");
  assert.equal(r.status, 1);
  assert.match(r.stderr + r.stdout, /use either repeated --case or one --cases list/);
  assert.equal(flowOf(ws), FLOW);
});

test("a router rejects a missing value between repeated --case flags", () => {
  const { root, ws } = desk();
  const r = run(root, "flow", "add", "publish", "router", "--case", "BUG=writer", "--case", "--case", "DOC=editor");
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr + r.stdout, /router: --case needs outcome=agent/);
  assert.equal(flowOf(ws), FLOW);
});

test("a router starting an empty flow needs a deciding agent", () => {
  const { root, ws } = desk();
  const raw = "---\nname: publish\ntrigger: manual\n---\n";
  fs.writeFileSync(path.join(ws, "flows/publish.md"), raw);
  const args = ["flow", "add", "publish", "router", "--case", "BUG=writer"];
  const refused = run(root, ...args);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr + refused.stdout, /preceding group is not eligible/);
  assert.equal(flowOf(ws), raw);
  const added = run(root, ...args, "--agent", "researcher");
  assert.equal(added.status, 0, added.stderr + added.stdout);
  assert.equal(flowOf(ws), applyPatternEdit(raw, {
    op: "router", rail: 0, router: "researcher", cases: [{ value: "BUG", target: "writer" }],
  }));
});

test("--off removes rules from existing steps and flow rm removes inserted steps", () => {
  const { root, ws } = desk();
  run(root, "flow", "add", "publish", "ask", "--at", "1", "--question", "Which?");
  run(root, "flow", "add", "publish", "approval", "--at", "2");
  assert.equal(run(root, "flow", "add", "publish", "ask", "--at", "1", "--off").status, 0);
  assert.equal(run(root, "flow", "add", "publish", "approval", "--at", "2", "--off").status, 0);
  assert.equal(flowOf(ws), FLOW);
  const added = run(root, "flow", "add", "publish", "chain", "--agent", "fixer");
  assert.equal(added.status, 0, added.stderr + added.stdout);
  assert.match(flowOf(ws), /4\. \[\[fixer\]\]/);
  const removed = run(root, "flow", "rm", "publish", "--at", "fixer", "--yes");
  assert.equal(removed.status, 0, removed.stderr + removed.stdout);
  assert.doesNotMatch(flowOf(ws), /\[\[fixer\]\]/);
});

test("--dry-run prints the diff and writes nothing", () => {
  const { root, ws } = desk();
  const r = run(root, "flow", "add", "publish", "chain", "--agent", "fixer", "--dry-run");
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /\+ 4\. \[\[fixer\]\]/);
  assert.match(r.stdout, /--dry-run: nothing written/);
  assert.equal(flowOf(ws), FLOW);
});

test("an edit check would call an error is refused, and nothing is written", () => {
  const { root, ws } = desk();
  const r = run(root, "flow", "add", "publish", "chain", "--agent", "nobody");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /\[\[nobody\]\] is not an agent/);
  assert.match(r.stdout, /refused/);
  assert.equal(flowOf(ws), FLOW);
  const sub = run(root, "flow", "add", "publish", "subflow", "--flow", "nothing-here");
  assert.equal(sub.status, 1);
  assert.match(sub.stdout, /\[\[flow:nothing-here\]\] does not exist/);
  assert.equal(flowOf(ws), FLOW);
});

// An error already in the workspace — here a folder tool whose program is
// gone, whose message names a path — is not the edit's doing. Each check runs
// on a fresh temporary copy, so the path differs; it must still match.
test("an error that was there before the edit does not block it", () => {
  const { root, ws } = desk();
  fs.mkdirSync(path.join(ws, "tools/broken"), { recursive: true });
  fs.writeFileSync(path.join(ws, "tools/broken/tool.md"), "---\nname: broken\ntransport: script\nrun: run.mjs\ndescription: gone\n---\n");
  const before = run(root, "check");
  assert.match(before.stdout, /tools\/broken/, "check does report it");
  const r = run(root, "flow", "add", "publish", "approval", "--at", "3");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.doesNotMatch(r.stdout, /refused/);
});

test("a value the grammar cannot read is refused in the parser's words", () => {
  const { root, ws } = desk();
  const r = run(root, "flow", "add", "publish", "loop", "--at", "2", "--loop", "9");
  assert.equal(r.status, 1);
  assert.match(r.stderr, /loop: is a whole number of extra cycles, 1 to 5/);
  const each = run(root, "flow", "add", "publish", "fan-out", "--at", "2", "--each", "columns");
  assert.match(each.stderr, /lines, items, or rows/);
  assert.equal(flowOf(ws), FLOW);
});

test("usage errors name what is missing", () => {
  const { root } = desk();
  assert.match(run(root, "flow", "add", "publish").stderr, /the patterns are chain, parallel, router, fan-out, loop, review, compare, workers, approval, ask, wait, rescue, command, subflow/);
  assert.match(run(root, "flow", "add", "publish", "teleport").stderr, /"teleport" is not a pattern/);
  assert.match(run(root, "flow", "add", "publish", "ask", "--question", "x").stderr, /which agent\? --at <n>, --at <agent>, --at <agent>#<n> or --at "<n> · <agent>" — publish has 1 · researcher, 2 · writer, 3 · editor/);
  assert.match(run(root, "flow", "add", "publish", "parallel", "--agent", "fixer").stderr, /repeat --agent at least twice, or give --group/);
  assert.match(run(root, "flow", "add", "nope", "chain", "--agent", "fixer").stderr, /no flow "nope"/);
});

test("--help on the new verbs prints help and touches nothing", () => {
  const { root, ws } = desk();
  for (const args of [["flow", "add", "publish", "chain", "--agent", "fixer", "--help"], ["agent", "link", "writer", "--can-ask", "-h"], ["help", "flow"]]) {
    const r = run(root, ...args);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /foldrun flow add <flow> <pattern>|foldrun agent link/);
  }
  assert.equal(flowOf(ws), FLOW);
  assert.doesNotMatch(fs.readFileSync(path.join(ws, "agents/writer/agent.md"), "utf8"), /ask/);
});

test("agent link / unlink edit one frontmatter list, byte for byte, and say who else uses the agent", () => {
  const { root, ws } = desk();
  const file = path.join(ws, "agents/writer/agent.md");
  const before = fs.readFileSync(file, "utf8");
  const r = run(root, "agent", "link", "writer", "--consult", "editor");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(fs.readFileSync(file, "utf8"), editFrontmatterList(before, "agents", "editor", "add"));
  assert.match(r.stdout, /used by 2 flows \(digest, publish\)/);

  assert.equal(run(root, "agent", "link", "writer", "--can-ask").status, 0);
  assert.match(fs.readFileSync(file, "utf8"), /^tools: \[write, ask\]$/m);
  assert.equal(run(root, "agent", "unlink", "writer", "--can-ask").status, 0);
  assert.equal(run(root, "agent", "unlink", "writer", "--consult", "editor").status, 0);
  assert.equal(fs.readFileSync(file, "utf8"), editFrontmatterList(before, "agents", "editor", "add").replace("agents: [editor]", "agents: []"));

  const again = run(root, "agent", "unlink", "writer", "--consult", "editor");
  assert.match(again.stdout, /does not have editor as a consult — nothing to remove/);
  assert.match(run(root, "agent", "link", "writer", "--consult", "writer").stderr, /does not consult itself/);
  assert.match(run(root, "agent", "link", "writer", "--consult", "ghost").stderr, /no agent "ghost"/);
  assert.match(run(root, "agent", "link", "writer").stderr, /exactly one of them/);
});

test("a sub-agent with no description needs one: --description, or it refuses with no terminal", () => {
  const { root, ws } = desk();
  const refused = run(root, "agent", "link", "writer", "--subagent", "bare");
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /bare has no description:.*--description/);
  assert.doesNotMatch(fs.readFileSync(path.join(ws, "agents/writer/agent.md"), "utf8"), /subagents/);

  const bareBefore = fs.readFileSync(path.join(ws, "agents/bare/agent.md"), "utf8");
  const r = run(root, "agent", "link", "writer", "--subagent", "bare", "--description", "Checks the draft's facts.");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(fs.readFileSync(path.join(ws, "agents/bare/agent.md"), "utf8"), setFrontmatterScalar(bareBefore, "description", "Checks the draft's facts."));
  assert.match(fs.readFileSync(path.join(ws, "agents/writer/agent.md"), "utf8"), /^subagents: \[bare\]$/m);
});

test("flow show draws the groups, the chips and each agent's sub-agents and consultees — plain text on a pipe", () => {
  const { root, ws } = desk();
  run(root, "flow", "add", "publish", "parallel", "--agent", "fixer", "--group", "2");
  run(root, "flow", "add", "publish", "loop", "--at", "editor", "--loop", "2", "--until", "SHIP");
  run(root, "flow", "add", "publish", "approval", "--at", "editor");
  run(root, "flow", "add", "publish", "rescue", "--at", "researcher", "--on-fail", "fixer");
  run(root, "flow", "add", "publish", "wait", "--at", "writer", "--wait", "4h");
  run(root, "agent", "link", "writer", "--subagent", "fixer");
  run(root, "agent", "link", "writer", "--consult", "editor");
  run(root, "agent", "link", "writer", "--can-ask");
  fs.appendFileSync(path.join(ws, "flows/publish.md"), "4. [[ghost]] — nobody\n");

  // No NO_COLOR here: not a terminal is enough to drop the escapes.
  const r = spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, "flow", "show", "publish"], { encoding: "utf8", cwd: root, env: { ...ENV, NO_COLOR: undefined } });
  assert.doesNotMatch(r.stdout, /\x1b\[/, "no colour when not a terminal");
  assert.match(r.stdout, /trigger\s+schedule 0 9 \* \* 1 · Australia\/Sydney/);
  assert.match(r.stdout, /1\.\s+researcher\s+\[on-fail → fixer\]/);
  assert.match(r.stdout, /2\.\s+2 in parallel/);
  assert.match(r.stdout, /├ writer\s+\[wait 4h\]/);
  assert.match(r.stdout, /└ fixer/);
  assert.match(r.stdout, /3\.\s+editor\s+\[approve\] \[loop 2 until SHIP\]/);
  assert.match(r.stdout, /↳ sub-agent fixer/);
  assert.match(r.stdout, /· consults editor/);
  assert.match(r.stdout, /may ask you/);
  assert.match(r.stdout, /4\.\s+ghost[\s\S]*✗ \[\[ghost\]\] is not an agent/, "check's error sits on its step");
  assert.equal(r.status, 1, "a flow with a check error exits 1");
});

test("flow show hides retry settings on a hand-edited subflow call", (t) => {
  const { root, ws } = desk();
  t.after(() => fs.rmSync(path.dirname(root), { recursive: true, force: true }));
  fs.writeFileSync(path.join(ws, "flows/publish.md"), [
    "1. [[flow:digest]] — call the child",
    "   retry: {times: 2, model: opus, effort: high}",
    "2. [[editor]] — edit the result",
    "   retry: {times: 2, model: opus, effort: high}",
    "",
  ].join("\n"));
  const shown = run(root, "flow", "show", "publish");
  assert.equal(shown.status, 0, shown.stdout + shown.stderr);
  assert.match(shown.stdout, /flow:digest +— call the child/);
  assert.match(shown.stdout, /editor +\[retry 2 · opus · high\]/);
});

test("flow show marks a step whose agent runs a hook that may ask a person (FOL-792)", () => {
  const { root, ws } = desk();
  fs.mkdirSync(path.join(ws, "hooks/deletes"), { recursive: true });
  fs.writeFileSync(path.join(ws, "hooks/deletes/hook.md"), "---\non: tool.before\ntool: Bash\ncan: [ask]\n---\nAsks before a delete.\n");
  fs.writeFileSync(path.join(ws, "hooks/deletes/run.mjs"), 'console.log("{}")\n');
  const file = path.join(ws, "agents/editor/agent.md");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace(/^---\n/, "---\nhooks: [deletes]\n"));
  const r = spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, "flow", "show", "publish"], { encoding: "utf8", cwd: root, env: { ...ENV, NO_COLOR: "1" } });
  assert.match(r.stdout, /editor\s+.*\[hook may ask: deletes\]/);
  assert.doesNotMatch(r.stdout, /researcher\s+.*hook may ask/, "an agent without the hook is not marked");
});

// ---------------------------------------------------------------- on a platform

function platformDesk() {
  const files: Record<string, string> = {
    "AGENTS.md": "---\nname: blog-desk\n---\n",
    "flows/publish.md": FLOW,
    "agents/researcher/agent.md": agent("researcher"),
    "agents/writer/agent.md": agent("writer"),
    "agents/editor/agent.md": agent("editor"),
    "agents/bare/agent.md": agent("bare", "", ""),
  };
  return {
    files,
    routes: {
      "/v1/projects/blog-desk/source": (_b: string, q: URLSearchParams) => (q.get("path") ? { path: q.get("path"), content: files[q.get("path")!] } : { files: Object.keys(files) }),
      "/v1/projects/blog-desk": () => ({ name: "blog-desk" }),
      "PATCH /v1/projects/blog-desk/flows/publish": () => ({ ok: true }),
      "PATCH /v1/projects/blog-desk/agents/writer": () => ({ ok: true, changed: true }),
      "PATCH /v1/projects/blog-desk/agents/bare": () => ({ ok: true, changed: true }),
    },
  };
}

test("--to edits the deployed copy with the canvas's own PATCH { edit }", async () => {
  const d = platformDesk();
  const s = await serve(d.routes);
  const r = await at(s.url, "flow", "add", "publish", "router", "--to", "blog-desk", "--agent", "researcher", "--cases", "BUG=writer", "--else", "editor");
  s.close();
  assert.equal(r.code, 0, r.out);
  const patch = s.seen.find((x) => x.method === "PATCH");
  assert.ok(patch, "a PATCH was sent");
  assert.deepEqual(JSON.parse(patch!.body), {
    edit: { op: "router", router: "researcher", rail: 3, cases: [{ value: "BUG", target: "writer" }], else: "editor" },
    expect: sha(d.files["flows/publish.md"]),
  });
  assert.match(r.out, /\+ 5\. \[\[writer\]\]/);
  assert.match(r.out, /in blog-desk — a revision on the platform/);
});

test("--to with --dry-run, or an edit check refuses, sends no PATCH", async () => {
  const d = platformDesk();
  const s = await serve(d.routes);
  const dry = await at(s.url, "flow", "add", "publish", "ask", "--to", "blog-desk", "--at", "1", "--question", "Which?", "--dry-run");
  const bad = await at(s.url, "flow", "add", "publish", "chain", "--to", "blog-desk", "--agent", "ghost");
  s.close();
  assert.equal(dry.code, 0, dry.out);
  assert.equal(bad.code, 1, bad.out);
  assert.match(bad.out, /refused/);
  assert.equal(s.seen.filter((x) => x.method === "PATCH").length, 0);
});

test("agent link --to posts the description first, then the list edit", async () => {
  const d = platformDesk();
  const s = await serve(d.routes);
  const r = await at(s.url, "agent", "link", "writer", "--to", "blog-desk", "--subagent", "bare", "--description", "Checks facts.");
  s.close();
  assert.equal(r.code, 0, r.out);
  const patches = s.seen.filter((x) => x.method === "PATCH").map((x) => [x.url, JSON.parse(x.body)]);
  assert.deepEqual(patches, [
    ["/v1/projects/blog-desk/agents/bare", { set: { key: "description", value: "Checks facts." } }],
    ["/v1/projects/blog-desk/agents/writer", { list: { key: "subagents", name: "bare", action: "add" } }],
  ]);
});

test("flow show --to reads the deployed copy", async () => {
  const d = platformDesk();
  d.files["flows/publish.md"] = FLOW.replace("2. [[writer]] — draft it", "2!. [[writer]] — draft it\n   ask: Which list?");
  const s = await serve(d.routes);
  const r = await at(s.url, "flow", "show", "publish", "--to", "blog-desk");
  s.close();
  assert.match(r.out, /blog-desk on http/);
  assert.match(r.out, /2\.\s+writer\s+\[approve\] \[ask: Which list\?\]/);
});

test("flow show --to says which secrets are left to set, and stays quiet when the platform does not know", async () => {
  const d = platformDesk();
  const flowsAnswer = (secrets: unknown) => ({ ...d.routes, "/v1/projects/blog-desk/flows": () => ({ flows: [{ name: "publish", secrets }] }) });
  const show = async (secrets: unknown) => {
    const s = await serve(flowsAnswer(secrets) as typeof d.routes);
    const r = await at(s.url, "flow", "show", "publish", "--to", "blog-desk");
    s.close();
    return r.out;
  };
  assert.match(await show({ needed: ["A_KEY", "B_KEY", "C_KEY"], missing: ["A_KEY", "B_KEY"] }), /2 things left: A_KEY, B_KEY · foldrun secrets set A_KEY --to blog-desk/);
  assert.match(await show({ needed: ["A_KEY"], missing: [] }), /secrets {2}A_KEY · all set/);
  assert.doesNotMatch(await show(null), /secrets/);
});

test("flow add command: --run is required, --off takes it off, and a removed model option beside it is ignored", () => {
  const { root, ws } = desk();
  assert.match(run(root, "flow", "add", "publish", "command", "--at", "3").stderr, /command: --run "<command>"/);
  assert.equal(run(root, "flow", "add", "publish", "command", "--at", "3", "--run", "npm test").status, 0);
  assert.match(flowOf(ws), /3\. \[\[editor\]\] — tighten it\n   run: npm test/);
  assert.equal(run(root, "flow", "add", "publish", "command", "--at", "3", "--off").status, 0);
  assert.equal(flowOf(ws), FLOW);
  fs.writeFileSync(path.join(ws, "flows/publish.md"), FLOW.replace("3. [[editor]] — tighten it", "3. [[editor]] — tighten it\n   model: opus"));
  const r = run(root, "flow", "add", "publish", "command", "--at", "3", "--run", "npm test");
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(flowOf(ws), /run: npm test/);
  assert.match(flowOf(ws), /model: opus/, "the author can still migrate the old line");
});

test("flow set clears both legacy settings while adding a retry mapping", () => {
  const { root, ws } = desk();
  const file = path.join(ws, "flows/publish.md");
  fs.writeFileSync(file, FLOW.replace(" — draft it\n", " — draft it\n   model: sonnet\n   effort: low\n"));
  const result = run(root, "flow", "set", "publish", "--at", "writer", "model=", "effort=", "retry={times: 2, model: opus}");
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.doesNotMatch(flowOf(ws), /\n\s+(model|effort):/);
  assert.match(flowOf(ws), /retry: \{times: 2, model: opus\}/);
});

test("flow add and flow set refuse a retry mapping on a subflow call", () => {
  const { root, ws } = desk();
  const retry = "retry={times: 2, model: opus}";
  const add = run(root, "flow", "add", "publish", "subflow", "--flow", "digest", retry);
  assert.notEqual(add.status, 0);
  assert.match(add.stderr, /set retry on the relevant agent line inside the child flow/);
  assert.equal(flowOf(ws), FLOW);
  const plain = run(root, "flow", "add", "publish", "subflow", "--flow", "digest", "--after", "3");
  assert.equal(plain.status, 0, plain.stderr || plain.stdout);
  const before = flowOf(ws);
  const set = run(root, "flow", "set", "publish", "--at", "4", retry);
  assert.notEqual(set.status, 0);
  assert.match(set.stdout + set.stderr, /set retry on the relevant agent line inside the child flow/);
  assert.equal(flowOf(ws), before);
});


test("a review dry-run previews both groups without writing", () => {
  const { root, ws } = desk();
  const r = run(root, "flow", "add", "publish", "critic", "--worker", "writer", "--critic", "editor", "--dry-run");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /loop: 2/);
  assert.match(r.stdout, /until: APPROVED/);
  assert.equal(flowOf(ws), FLOW);
});

const dashboard = new URL("../../foldrun-web/", import.meta.url);
const dashboardModel = new URL("components/flow-pattern-model.ts", dashboard);

test("the review CLI writes the dashboard sheet's exact Markdown", { skip: !fs.existsSync(dashboardModel) }, async (t) => {
  // The dashboard's test loader resolves its aliases, including core source.
  await import(new URL("tests/register.mjs", dashboard).href);
  const { newPatternDraft, patternPayload } = await import(dashboardModel.href);
  const { previewPattern } = await import(new URL("app/dashboard/[workspace]/flows/pattern-preview.ts", dashboard).href);
  const { root, ws } = desk();
  t.after(() => fs.rmSync(path.dirname(root), { recursive: true, force: true }));
  const result = run(root, "flow", "add", "publish", "review", "--after", "1", "--worker", "writer",
    "--instruction", "Draft", "--critic", "editor", "--criterion", "Check citations");
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const draft = newPatternDraft(1, true);
  draft.primary = { target: "writer", instruction: "Draft" };
  draft.secondary = { target: "editor", instruction: "Check citations" };
  const edit = patternPayload("review", 1, draft, { preceding: true, eligible: [], hasNext: true });
  assert.ok(edit);
  assert.deepEqual(await previewPattern(FLOW, edit), { text: flowOf(ws) });
});
