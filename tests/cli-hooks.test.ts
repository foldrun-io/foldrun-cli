// `foldrun hook ls / add / test / rm`, and what `foldrun check` says about
// hooks: a folder that is not a hook, a `hooks:` name that resolves to
// nothing (an error — a run refuses that step), and a tool.before hook on an
// agent whose web search the model provider runs (a warning — those calls
// never reach the hook). Local verbs through the real binary in a temp
// account; `hook test --to` against a fake platform.
//
//   node --test tests/cli-hooks.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, at, cli } from "./fake-platform.ts";

/** An account folder with one workspace, `main`, and one agent in it. */
function account(agent = "---\nname: a\ndescription: Does a thing.\n---\n\nYou do it.\n"): { root: string; ws: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-hooks-"));
  const ws = path.join(root, "projects/main");
  fs.mkdirSync(path.join(ws, "agents/a"), { recursive: true });
  fs.mkdirSync(path.join(root, "library"), { recursive: true });
  fs.writeFileSync(path.join(root, "AGENTS.md"), "# acct\n\nThe account.\n");
  fs.writeFileSync(path.join(ws, "AGENTS.md"), "# main\n\nOne workspace.\n");
  fs.writeFileSync(path.join(ws, "agents/a/agent.md"), agent);
  return { root, ws };
}
const run = (root: string, ...args: string[]) => cli(args, { cwd: root, env: { FOLDRUN_DATA: path.join(root, ".foldrun") } });

test("hook add scaffolds hook.md + run.mjs; ls lists workspace and library hooks; test runs the template and it allows", async () => {
  const { root, ws } = account();
  const add = await run(root, "hook", "add", "guard", "--on", "tool.before", "--tool", "Write|Edit");
  assert.equal(add.code, 0, add.out);
  assert.match(fs.readFileSync(path.join(ws, "hooks/guard/hook.md"), "utf8"), /^---\non: tool\.before\ntool: "Write\|Edit"\n/);
  const code = fs.readFileSync(path.join(ws, "hooks/guard/run.mjs"), "utf8");
  assert.match(code, /exit 2 denies/i);
  assert.match(code, /decision: "allow"/);
  const lib = await run(root, "hook", "add", "audit", "--on", "agent.after", "--library");
  assert.equal(lib.code, 0, lib.out);
  assert.ok(fs.existsSync(path.join(root, "library/hooks/audit/run.mjs")));

  const ls = await run(root, "hook", "ls");
  assert.equal(ls.code, 0, ls.out);
  assert.match(ls.out, /guard\s+project\s+tool\.before\s+Write\|Edit/);
  assert.match(ls.out, /audit\s+library\s+agent\.after/);
  const json = JSON.parse((await run(root, "hook", "ls", "--json")).out);
  assert.deepEqual(json.map((h: { name: string; scope: string; on: string }) => [h.name, h.scope, h.on]), [["guard", "workspace", "tool.before"], ["audit", "account", "agent.after"]]);

  const t = await run(root, "hook", "test", "guard", "--event", '{"tool":{"name":"Write","input":{"file_path":"x"}}}');
  assert.equal(t.code, 0, t.out);
  assert.match(t.out, /✓ guard\s+tool\.before · main · \d+ms/);
  assert.match(t.out, /decision\s+allow/);
  const w = await run(root, "hook", "test", "audit");
  assert.equal(w.code, 0, w.out);
  assert.match(w.out, /no --event, so a sample agent\.after event/);
  assert.match(w.out, /audit\s+agent\.after · library/);

  // Wrong --on, --tool on a step event, an existing name: refused, nothing written.
  // The list is core's (HOOK_EVENTS): read from it, so a release that adds an event does not break this.
  // Save `plugin`: a folder a plugin brought, not one to write.
  const HOOK_EVENTS = ((await import("@foldrun/core/hooks")).HOOK_EVENTS as readonly string[]).filter((e) => e !== "plugin");
  assert.match((await run(root, "hook", "add", "x", "--on", "plugin")).out, /not "plugin"/);
  assert.ok(HOOK_EVENTS.includes("run.before") && HOOK_EVENTS.includes("tool.before"));
  const wrong = (await run(root, "hook", "add", "x", "--on", "run.end")).out;
  assert.ok(wrong.includes(`--on takes ${HOOK_EVENTS.join(", ")} — not "run.end"`));
  // The platform's hooks are in it.
  for (const on of ["approval.before", "secret.before", "network.before", "notify.before", "deploy.before", "deploy.after"]) assert.ok(wrong.includes(on), on);
  assert.match((await run(root, "hook", "add", "x", "--on", "agent.before", "--tool", "Bash")).out, /--tool only means something on tool\.before and tool\.after/);
  assert.match((await run(root, "hook", "add", "guard", "--on", "tool.before")).out, /refusing to overwrite/);
  assert.ok(!fs.existsSync(path.join(ws, "hooks/x")));
  fs.rmSync(root, { recursive: true, force: true });
});

test("hook test: exit 2 is a deny with stderr as the reason; a hook that crashes is a failure and exits 1", async () => {
  const { root, ws } = account();
  await run(root, "hook", "add", "no-rm", "--on", "tool.before", "--tool", "Bash");
  fs.writeFileSync(path.join(ws, "hooks/no-rm/run.mjs"), 'process.stderr.write("not rm -rf"); process.exit(2);\n');
  const deny = await run(root, "hook", "test", "no-rm", "--event", '{"tool":{"name":"Bash","input":{"command":"rm -rf /"}}}');
  assert.equal(deny.code, 0, deny.out);
  assert.match(deny.out, /decision\s+deny/);
  assert.match(deny.out, /reason\s+not rm -rf/);
  fs.writeFileSync(path.join(ws, "hooks/no-rm/run.mjs"), 'throw new Error("boom");\n');
  const crash = await run(root, "hook", "test", "no-rm");
  assert.equal(crash.code, 1, crash.out);
  assert.match(crash.out, /✗ no-rm[\s\S]*failed\s+exited 1/);
  assert.match((await run(root, "hook", "test", "ghost")).out, /no hook named ghost in hooks\/ or the library/);
  assert.match((await run(root, "hook", "test", "no-rm", "--event", "{nope")).out, /--event is not JSON/);
  fs.rmSync(root, { recursive: true, force: true });
});

test("hook rm names the agents that still turn it on, needs --yes without a terminal, and deletes the folder", async () => {
  const { root, ws } = account("---\nname: a\ndescription: Does a thing.\nhooks: [guard]\n---\n\nYou do it.\n");
  await run(root, "hook", "add", "guard", "--on", "tool.before");
  const pipe = await run(root, "hook", "rm", "guard");
  assert.equal(pipe.code, 1);
  assert.match(pipe.out, /pass --yes/);
  assert.ok(fs.existsSync(path.join(ws, "hooks/guard")));
  const rm = await run(root, "hook", "rm", "guard", "--yes");
  assert.equal(rm.code, 0, rm.out);
  assert.match(rm.out, /removed hooks\/guard — take it out of: main\/agents\/a/);
  assert.ok(!fs.existsSync(path.join(ws, "hooks/guard")));
  assert.match((await run(root, "hook", "rm", "guard", "--yes")).out, /no hooks\/guard in main/);
  fs.rmSync(root, { recursive: true, force: true });
});

test("check: a bad hook.md and a hook folder with no run.mjs are errors; a library hook is checked once, as library/", async () => {
  const { root, ws } = account();
  fs.mkdirSync(path.join(ws, "hooks/bad"), { recursive: true });
  fs.writeFileSync(path.join(ws, "hooks/bad/hook.md"), "---\non: agent.before\ntool: Bash\ntimeout: 500\n---\n");
  fs.writeFileSync(path.join(ws, "hooks/bad/run.mjs"), 'console.log("{}");\n');
  fs.mkdirSync(path.join(ws, "hooks/half"), { recursive: true });
  fs.writeFileSync(path.join(ws, "hooks/half/hook.md"), "---\non: tool.before\n---\n");
  fs.mkdirSync(path.join(root, "library/hooks/late"), { recursive: true });
  fs.writeFileSync(path.join(root, "library/hooks/late/hook.md"), "---\non: agent.after\ntimeout: 0\n---\n");
  fs.writeFileSync(path.join(root, "library/hooks/late/run.mjs"), "\n");
  const r = await run(root, "check");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /error\s+hooks\/bad\/hook\.md\s+tool: only means something on tool\.before and tool\.after/);
  assert.match(r.out, /error\s+hooks\/half\s+no run\.mjs beside hook\.md/);
  assert.match(r.out, /library\/hooks\/late\/hook\.md\s+timeout: is seconds, 1 to 120/);
  fs.rmSync(root, { recursive: true, force: true });
});

test("check: a hooks: name in an agent or AGENTS.md that is in neither hooks/ nor the library is an error", async () => {
  const { root, ws } = account("---\nname: a\ndescription: Does a thing.\nhooks: [guard, ghost]\n---\n\nYou do it.\n");
  fs.writeFileSync(path.join(ws, "AGENTS.md"), "---\nhooks: [phantom]\n---\n# main\n");
  fs.writeFileSync(path.join(root, "AGENTS.md"), "---\nhooks: [shared]\n---\n# acct\n");
  await run(root, "hook", "add", "guard", "--on", "tool.before");
  await run(root, "hook", "add", "shared", "--on", "agent.before", "--library");
  const r = await run(root, "check");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /error\s+agents\/a\s+hooks: \[ghost\] — no hooks\/ghost\/hook\.md in this project or the organization library/);
  assert.match(r.out, /error\s+AGENTS\.md\s+hooks: \[phantom\]/);
  assert.doesNotMatch(r.out, /hooks: \[guard\]|hooks: \[shared\]/, "a workspace hook and a library hook both resolve");
  fs.rmSync(root, { recursive: true, force: true });
});

test("check: a tool.before hook on an agent whose web search runs at the model provider is a warning; a search API is not", async () => {
  const agent = (search: string) => `---\nname: a\ndescription: Does a thing.\ntools: [web]\nhooks: [guard]\nweb:\n  search: ${search}\n---\n\nYou do it.\n`;
  const { root, ws } = account(agent("anthropic"));
  await run(root, "hook", "add", "guard", "--on", "tool.before");
  const r = await run(root, "check");
  assert.match(r.out, /warn\s+agents\/a\s+web\.search: anthropic runs on the model provider's servers, so tool\.before hook guard never sees those calls/);
  fs.writeFileSync(path.join(ws, "agents/a/agent.md"), agent("brave"));
  const ok = await run(root, "check");
  assert.doesNotMatch(ok.out, /never sees/);
  fs.rmSync(root, { recursive: true, force: true });
});

test("hook test --to posts { event } to the deployed workspace's hooks/<name>/test and prints the answer", async () => {
  const s = await serve({
    "POST /v1/projects/blog-desk/hooks/guard/test": () => ({ on: "tool.before", ok: true, decision: "deny", reason: "no pushes", ms: 12 }),
  });
  const r = await at(s.url, "hook", "test", "guard", "--to", "blog-desk", "--event", '{"tool":{"name":"Bash","input":{"command":"git push"}}}');
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /guard\s+tool\.before · blog-desk · 12ms/);
  assert.match(r.out, /decision\s+deny/);
  assert.match(r.out, /reason\s+no pushes/);
  const post = s.seen.find((x) => x.method === "POST")!;
  assert.equal(post.url, "/v1/projects/blog-desk/hooks/guard/test");
  assert.deepEqual(JSON.parse(post.body), { event: { tool: { name: "Bash", input: { command: "git push" } } } });
});

test("hook --help names every verb and touches nothing", async () => {
  const s = await serve({});
  const r = await at(s.url, "hook", "test", "x", "--to", "blog-desk", "--help");
  s.close();
  assert.equal(r.code, 0, r.out);
  for (const v of [/foldrun hook ls/, /foldrun hook add <name> --on <event>/, /foldrun hook test <name>/, /foldrun hook rm <name>/, /--on <event>\s+hook add:/, /--event <json\|@file>\s+hook test:/, /--library\s+hook add, hook rm:/]) {
    assert.match(r.out, v);
  }
  assert.equal(s.seen.length, 0);
});

test("hook ls --to <ws> reads the DEPLOYED workspace's hooks: who turns each on, and what they did lately", async () => {
  const doc = {
    hooks: [
      { name: "no-rm-rf", scope: "workspace", path: "hooks/no-rm-rf", onFor: ["writer"], on: "tool.before", tool: "Bash", timeoutSec: 10, description: "refuses rm -rf" },
      { name: "audit", scope: "account", path: "hooks/audit", onFor: [], error: "run.mjs is missing" },
    ],
    recent: [{ runId: "run-1", flow: "publish", agent: "writer", step: 2, t: "2026-10-13T01:02:03Z", record: { hook: "no-rm-rf", event: "tool.before", did: "deny", tool: "Bash", reason: "rm -rf is refused", ms: 4 } }],
  };
  const s = await serve({ "/v1/projects/blog-desk/hooks": (_b: unknown, q: URLSearchParams) => ({ ...doc, q: q.toString() }) });
  const r = await at(s.url, "hook", "ls", "--to", "blog-desk", "--runs", "200", "--all");
  const j = await at(s.url, "hook", "ls", "--to", "blog-desk", "--json");
  s.close();
  assert.equal(s.seen[0].method, "GET");
  assert.equal(s.seen[0].url, "/v1/projects/blog-desk/hooks");
  assert.equal(s.seen[0].query.get("runs"), "200");
  assert.equal(s.seen[0].query.get("all"), "1");
  assert.equal(r.code, 1, "an invalid hook fails the listing, as locally");
  assert.match(r.out, /✓ no-rm-rf\s+project\s+tool\.before\s+Bash\s+on for writer — refuses rm -rf/);
  assert.match(r.out, /✗ audit\s+library\s+run\.mjs is missing/);
  assert.match(r.out, /2026-10-13 01:02\s+no-rm-rf deny tool\.before Bash\s+run-1 step 2 writer — rm -rf is refused/);
  assert.deepEqual(JSON.parse(j.out.slice(j.out.indexOf("{"))).hooks, doc.hooks);
});

test("a delivery hook: add scaffolds the door contract; test runs it in the door's engine; check wants it in a webhook flow's hooks:", async () => {
  const { root, ws } = account();
  const add = await run(root, "hook", "add", "door", "--on", "webhook.before");
  assert.equal(add.code, 0, add.out);
  assert.match(fs.readFileSync(path.join(ws, "hooks/door/hook.md"), "utf8"), /^---\non: webhook.before\nsecrets: \[\]/);
  assert.match(fs.readFileSync(path.join(ws, "hooks/door/run.mjs"), "utf8"), /export default function \(req, foldrun\)/);
  const t = await run(root, "hook", "test", "door");
  assert.equal(t.code, 0, t.out);
  assert.match(t.out, /✓ door\s+delivery · main/);
  assert.match(t.out, /run\s+starts/);

  fs.writeFileSync(path.join(ws, "hooks/door/run.mjs"), 'export default (req, f) => { console.log("got", req.method); return req.query.c ? { respond: { body: req.query.c } } : { refuse: "no", status: 403 }; }');
  const echo = await run(root, "hook", "test", "door", "--event", '{"method":"GET","url":"https://h/x?c=chal-9"}');
  assert.equal(echo.code, 0, echo.out);
  assert.match(echo.out, /answers\s+200 text\/plain/);
  assert.match(echo.out, /chal-9/);
  assert.match(echo.out, /log\s+got GET/);
  const no = await run(root, "hook", "test", "door", "--event", '{"method":"POST","url":"https://h/x"}');
  assert.match(no.out, /refused\s+403 no/);

  // In an agent: an error. In a flow that is not a webhook: a warning. In a webhook flow: fine.
  fs.writeFileSync(path.join(ws, "agents/a/agent.md"), "---\nname: a\ndescription: Does a thing.\nhooks: [door]\n---\n\nYou do it.\n");
  fs.mkdirSync(path.join(ws, "flows"), { recursive: true });
  fs.writeFileSync(path.join(ws, "flows/in.md"), "---\ntrigger: webhook\nhooks: [door]\n---\n\n1. [[a]] — handle it\n");
  fs.writeFileSync(path.join(ws, "flows/cron.md"), "---\ntrigger: manual\nhooks: [door]\n---\n\n1. [[a]] — handle it\n");
  const check = await run(root, "check");
  assert.match(check.out, /door is a webhook.before hook \(on: webhook.before\)/);
  assert.match(check.out, /webhook.before hooks run only at a webhook's door/);
  assert.doesNotMatch(check.out, /flows\/in\.md.*hooks:/);
});

test("a start hook: add scaffolds its contract; test runs it in the engine; check takes it in a flow, an agent and AGENTS.md", async () => {
  const { root, ws } = account();
  const add = await run(root, "hook", "add", "gate", "--on", "run.before");
  assert.equal(add.code, 0, add.out);
  const md = fs.readFileSync(path.join(ws, "hooks/gate/hook.md"), "utf8");
  assert.match(md, /^---\non: run.before\ntimeout: 1/);
  assert.match(fs.readFileSync(path.join(ws, "hooks/gate/run.mjs"), "utf8"), /start: \{ door, account, project/);
  assert.doesNotMatch(md, /secrets:/);
  assert.match(fs.readFileSync(path.join(ws, "hooks/gate/run.mjs"), "utf8"), /return \{ allow: true \}/);
  const t = await run(root, "hook", "test", "gate");
  assert.equal(t.code, 0, t.out);
  assert.match(t.out, /✓ gate\s+start · main/);
  assert.match(t.out, /run\s+made/);

  fs.writeFileSync(path.join(ws, "hooks/gate/run.mjs"), 'export default (s) => s.door === "a2a" ? { refuse: "not over A2A" } : { allow: true }');
  const no = await run(root, "hook", "test", "gate", "--event", '{"door":"a2a","task":"x","caller":{"kind":"a2a-key"},"target":{"kind":"flow","name":"f"}}');
  assert.equal(no.code, 0, no.out);
  assert.match(no.out, /refused\s+not over A2A/);
  fs.writeFileSync(path.join(ws, "hooks/gate/run.mjs"), "export default () => { throw new Error('nope') }");
  const boom = await run(root, "hook", "test", "gate");
  assert.equal(boom.code, 1, boom.out);
  assert.match(boom.out, /the start is refused/);

  // A start hook may be named anywhere: a flow of any trigger, an agent, AGENTS.md.
  fs.writeFileSync(path.join(ws, "agents/a/agent.md"), "---\nname: a\ndescription: Does a thing.\nhooks: [gate]\n---\n\nYou do it.\n");
  fs.writeFileSync(path.join(ws, "AGENTS.md"), "---\nhooks: [gate]\n---\n# main\n");
  fs.mkdirSync(path.join(ws, "flows"), { recursive: true });
  fs.writeFileSync(path.join(ws, "flows/cron.md"), "---\ntrigger: manual\nhooks: [gate]\n---\n\n1. [[a]] — handle it\n");
  const check = await run(root, "check");
  assert.doesNotMatch(check.out, /gate/);
  // secrets: on a start hook is refused by its definition.
  fs.writeFileSync(path.join(ws, "hooks/gate/hook.md"), "---\non: run.before\nsecrets: [KEY]\n---\n");
  assert.match((await run(root, "check")).out, /a run.before hook takes no secrets/);
});

test("the platform's hooks: add scaffolds each contract; test runs it in the engine; check wants deploy.* in AGENTS.md", async () => {
  const { root, ws } = account();
  for (const on of ["approval.before", "approval.after", "secret.before", "network.before", "notify.before", "deploy.before", "deploy.after"]) {
    const name = on.replace(".", "-");
    const add = await run(root, "hook", "add", name, "--on", on);
    assert.equal(add.code, 0, add.out);
    const md = fs.readFileSync(path.join(ws, `hooks/${name}/hook.md`), "utf8");
    assert.match(md, new RegExp(`^---\\non: ${on.replace(".", "\\.")}\\ntimeout: 1`));
    const code = fs.readFileSync(path.join(ws, `hooks/${name}/run.mjs`), "utf8");
    assert.match(code, /export default function \(what\)/);
    assert.doesNotMatch(code, /\bstep\b/i, "no 'step' in what a person reads");
    // The scaffold's own timeout is checked above (timeout: 1). Each `hook test` is a
    // new process whose engine starts cold, and that start counts against the timeout:
    // 20–100 ms on 14 Dec 2026, but ~1.4 s once on a loaded laptop (13 Dec). The run
    // below gets headroom so this checks what the hook does, not how busy the machine is.
    fs.writeFileSync(path.join(ws, `hooks/${name}/hook.md`), md.replace(/^timeout: 1\b/m, "timeout: 3"));
    const t = await run(root, "hook", "test", name);
    assert.equal(t.code, 0, t.out);
    assert.match(t.out, new RegExp(`✓ ${name}\\s+${on.replace(".", "\\.")} · main`));
  }
  assert.match(fs.readFileSync(path.join(ws, "hooks/secret-before/run.mjs"), "utf8"), /NAME only — never its value/);

  fs.writeFileSync(path.join(ws, "hooks/approval-before/run.mjs"), "export default (a) => a.by.email === a.startedBy ? { refuse: 'a second person approves' } : { note: 'ok' }");
  const own = await run(root, "hook", "test", "approval-before", "--event", JSON.stringify({ gate: { kind: "approve" }, decision: "approve", by: { email: "ana@example.com" }, startedBy: "ana@example.com" }));
  assert.equal(own.code, 0, own.out);
  assert.match(own.out, /refused\s+a second person approves/);
  fs.writeFileSync(path.join(ws, "hooks/notify-before/run.mjs"), "export default (n) => ({ body: { ...n.body, text: '[sales] ' + n.body.text } })");
  const tagged = await run(root, "hook", "test", "notify-before");
  assert.match(tagged.out, /body\s+\{"text":"\[sales\] ✗ leads failed/);
  fs.writeFileSync(path.join(ws, "hooks/network-before/run.mjs"), "export default () => { throw new Error('nope') }");
  const boom = await run(root, "hook", "test", "network-before");
  assert.equal(boom.code, 1, boom.out);
  assert.match(boom.out, /failed\s+.*nope.*the site is refused/);

  // Named on a flow or an agent: approval/secret/network/notify are fine; deploy.* never runs there.
  fs.writeFileSync(path.join(ws, "agents/a/agent.md"), "---\nname: a\ndescription: Does a thing.\nhooks: [secret-before, network-before, deploy-before]\n---\n\nYou do it.\n");
  fs.mkdirSync(path.join(ws, "flows"), { recursive: true });
  fs.writeFileSync(path.join(ws, "flows/f.md"), "---\ntrigger: manual\nhooks: [approval-before, notify-before]\n---\n\n1. [[a]] — handle it\n");
  fs.writeFileSync(path.join(ws, "AGENTS.md"), "---\nhooks: [deploy-after]\n---\n# main\n");
  const check = await run(root, "check");
  assert.match(check.out, /deploy-before is a deploy\.before hook; a deploy is the project's as a whole/);
  assert.doesNotMatch(check.out, /approval-before|notify-before|secret-before|network-before|deploy-after/);
  // notify.before on an agent: asked for that agent's own runs only (core askNotifyBefore reads the run's target), never for its work in a flow.
  fs.writeFileSync(path.join(ws, "agents/a/agent.md"), "---\nname: a\ndescription: Does a thing.\nhooks: [notify-before]\n---\n\nYou do it.\n");
  const agentNotify = await run(root, "check");
  assert.match(agentNotify.out, /notify-before is a notify\.before hook; on an agent it is asked only for messages about this agent's own runs/);
});

test("a deploy here asks the live copy's deploy.before hook, and its refusal stops it (core deployProject)", async () => {
  const { root, ws } = account();
  fs.mkdirSync(path.join(ws, "hooks/freeze"), { recursive: true });
  fs.writeFileSync(path.join(ws, "hooks/freeze/hook.md"), "---\non: deploy.before\ntimeout: 3\n---\n");
  fs.writeFileSync(path.join(ws, "hooks/freeze/run.mjs"), "export default (d) => d.files.added.some((p) => p.startsWith('knowledge/')) ? { refuse: 'no new knowledge this week' } : {}");
  fs.writeFileSync(path.join(ws, "AGENTS.md"), "---\nhooks: [freeze]\n---\n# main\n");
  const first = await run(root, "deploy", "main", "--yes");
  assert.equal(first.code, 0, first.out);
  fs.mkdirSync(path.join(ws, "knowledge"), { recursive: true });
  fs.writeFileSync(path.join(ws, "knowledge/new.md"), "---\ntype: note\n---\n# new\n");
  const no = await run(root, "deploy", "main", "--yes");
  assert.equal(no.code, 1, no.out);
  assert.match(no.out, /hook freeze refused this deploy: no new knowledge this week — main was not deployed/);
});

// A Node loader (NODE_OPTIONS --import) breaks the module: only where cli() starts Node.
test("a deploy here whose core cannot load deployProject is refused, never written without its deploy.before hooks", { skip: /^bun/.test(path.basename(process.env.KODER_RUNTIME || process.execPath)) && "a Node loader; Bun does not read NODE_OPTIONS --import" }, async () => {
  const { root, ws } = account();
  fs.mkdirSync(path.join(ws, "hooks/freeze"), { recursive: true });
  fs.writeFileSync(path.join(ws, "hooks/freeze/hook.md"), "---\non: deploy.before\n---\n");
  fs.writeFileSync(path.join(ws, "hooks/freeze/run.mjs"), "export default () => ({ refuse: 'frozen' })");
  fs.writeFileSync(path.join(ws, "AGENTS.md"), "---\nhooks: [freeze]\n---\n# main\n");
  // A core whose deploy-project module will not load (a broken install, an error as it starts).
  const breaker = path.join(root, "break-deploy-project.mjs");
  fs.writeFileSync(breaker, [
    'import { register } from "node:module";',
    'register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) { if (s === "@foldrun/core/deploy-project") throw new Error("broken on purpose"); return next(s, c); }`));',
  ].join("\n"));
  assert.equal((await run(root, "deploy", "main", "--yes")).code, 0, "the first deploy: no live copy, nothing to ask");
  fs.writeFileSync(path.join(ws, "agents/a/agent.md"), "---\nname: a\ndescription: Changed.\n---\n\nYou do it.\n");
  const r = await cli(["deploy", "main", "--yes"], { cwd: root, env: { FOLDRUN_DATA: path.join(root, ".foldrun"), NODE_OPTIONS: `--import ${breaker}` } });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /broken on purpose/);
  assert.match(r.out, /nothing was deployed/);
  assert.match(fs.readFileSync(path.join(root, ".foldrun/default/workspaces/main/agents/a/agent.md"), "utf8"), /Does a thing/, "the live copy is unchanged");
});

test("a deploy over the API prints what the platform's deploy hooks said", async () => {
  const { root } = account();
  const fake = await serve({
    "/v1/projects/main/deploy": (body: string) => ({ ok: true, added: ["AGENTS.md"], updated: [], removed: [], issues: [], warnings: [], blockedBy: [], preserved: 0, commit: "c0ffee", ...(JSON.parse(body).dryRun ? {} : { hooks: ["hook audit (deploy.after): logged to #deploys"] }) }),
    "/v1/me": () => ({ actor: { kind: "user", email: "dev@example.com" }, account: "acct", role: "owner", workspaces: null }),
    "/v1/projects/main/runtimes": () => ({ runtimes: [] }),
  });
  try {
    const r = await run(root, "deploy", "main", "--yes", "--url", fake.url, "--token", "k");
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /deployed/);
    assert.match(r.out, /hook audit \(deploy\.after\): logged to #deploys/);
  } finally {
    fake.close();
  }
});

test("hook test says what a failing platform hook really does: a rejection stands; a deploy that mends the hook goes ahead", async () => {
  const { root, ws } = account();
  for (const on of ["approval.before", "deploy.before", "secret.before"]) {
    const name = on.replace(".", "-");
    assert.equal((await run(root, "hook", "add", name, "--on", on)).code, 0);
    fs.writeFileSync(path.join(ws, `hooks/${name}/run.mjs`), "export default () => { throw new Error('nope') }");
    // Cold-start headroom (see the contract test above): the hook must fail by throwing, not by a slow engine.
    const md = path.join(ws, `hooks/${name}/hook.md`);
    fs.writeFileSync(md, fs.readFileSync(md, "utf8").replace(/^timeout: 1\b/m, "timeout: 3"));
  }
  const approve = await run(root, "hook", "test", "approval-before");
  assert.equal(approve.code, 1, approve.out);
  assert.match(approve.out, /failed\s+.*nope.*the approval is refused/);
  const reject = await run(root, "hook", "test", "approval-before", "--event", JSON.stringify({ gate: { kind: "approve" }, decision: "reject", by: { email: "bo@example.com" } }));
  assert.equal(reject.code, 1, reject.out);
  assert.match(reject.out, /failed\s+.*nope.*the rejection still stands/);
  assert.doesNotMatch(reject.out, /held closed|refused/);
  const deploy = await run(root, "hook", "test", "deploy-before");
  assert.equal(deploy.code, 1, deploy.out);
  assert.match(deploy.out, /failed\s+.*nope.*nothing is deployed/);
  const mend = await run(root, "hook", "test", "deploy-before", "--event", JSON.stringify({ files: { added: [], updated: ["hooks/deploy-before/run.mjs"], removed: [], truncated: false } }));
  assert.equal(mend.code, 1, mend.out);
  assert.match(mend.out, /failed\s+.*nope.*this deploy changes hooks\/deploy-before\/, so it goes ahead/);
  const secret = await run(root, "hook", "test", "secret-before");
  assert.match(secret.out, /failed\s+.*nope.*the request is refused/);
  // More paths than the event lists: the platform decides on all of them, so no prediction.
  const cut = await run(root, "hook", "test", "deploy-before", "--event", JSON.stringify({ files: { added: [], updated: ["agents/a/agent.md"], removed: [], truncated: true } }));
  assert.equal(cut.code, 1, cut.out);
  assert.match(cut.out, /failed\s+.*nope.*nothing is deployed, unless a path past the event's list changes hooks\/deploy-before\//);
  // A hand-written event whose lists are not lists: the hook's own failure is still said.
  const odd = await run(root, "hook", "test", "deploy-before", "--event", JSON.stringify({ files: { updated: {} } }));
  assert.equal(odd.code, 1, odd.out);
  assert.match(odd.out, /failed\s+.*nope/);
  assert.doesNotMatch(odd.out, /TypeError/);
});

test("check: a project hook named like a hook the organization turns on is an error; one only the project has is not", async () => {
  const { root, ws } = account();
  fs.writeFileSync(path.join(root, "AGENTS.md"), "---\nhooks: [guard, mine]\n---\n\nThe account.\n");
  for (const [dir, name] of [[path.join(root, "library"), "guard"], [ws, "guard"], [ws, "mine"]] as const) {
    fs.mkdirSync(path.join(dir, "hooks", name), { recursive: true });
    fs.writeFileSync(path.join(dir, "hooks", name, "hook.md"), "---\non: tool.before\n---\n");
    fs.writeFileSync(path.join(dir, "hooks", name, "run.mjs"), 'console.log("{}");\n');
  }
  const r = await run(root, "check");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /error\s+hooks\/guard\s+the organization's AGENTS\.md turns on its own guard hook .* rename the project's hooks\/guard/);
  assert.doesNotMatch(r.out, /turns on its own mine hook/);
  fs.rmSync(root, { recursive: true, force: true });
});
