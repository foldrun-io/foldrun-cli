// Hooks in a koder session on this computer (code-hooks.mjs): Claude Code's
// format and files, each hook run only with the person's yes, refusals and
// rewrites at PreToolUse, context at PostToolUse and UserPromptSubmit, and a
// Stop hook that sends the agent on a bounded number of times.
//
//   node --test tests/code-hooks.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { serve, raw, signIn } from "./fake-platform.ts";

const CLI = path.join(import.meta.dirname, "..", "bin", "foldrun.mjs");
const WS = "/v1/projects/desk";
const tmp = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p));

// Every test here has its own FOLDRUN_HOME (approvals) and Claude settings folder (your own hooks): never the person's.
const home = tmp("foldrun-hooks-home-");
const claude = tmp("foldrun-hooks-claude-");
process.env.FOLDRUN_HOME = home;
process.env.CLAUDE_CONFIG_DIR = claude;
const H = await import("../src/code-hooks.mjs");

function folder(hooks: Record<string, unknown>, file = "settings.json"): string {
  const d = tmp("foldrun-hooks-dir-");
  fs.mkdirSync(path.join(d, ".claude"));
  fs.writeFileSync(path.join(d, ".claude", file), JSON.stringify({ hooks }));
  return d;
}
const cmd = (command: string, extra: Record<string, unknown> = {}) => ({ type: "command", command, ...extra });

test("the files: yours, the folder's and the folder's local one, in Claude Code's shape; commands.mjs looks at the same three", () => {
  const d = tmp("foldrun-hooks-dir-");
  assert.deepEqual(H.hookFiles(d).map((x: any) => x.file), [path.join(claude, "settings.json"), path.join(d, ".claude", "settings.json"), path.join(d, ".claude", "settings.local.json")]);
  // The cheap look before the module is loaded names the same files (no import of code-hooks.mjs on a turn without hooks).
  const src = fs.readFileSync(path.join(import.meta.dirname, "..", "src", "commands.mjs"), "utf8");
  assert.match(src, /const hookFilesHere = \(\/\*\* @type \{string\} \*\/ dir\) => \[path\.join\(process\.env\.CLAUDE_CONFIG_DIR \|\| path\.join\(os\.homedir\(\), "\.claude"\), "settings\.json"\), path\.join\(dir, "\.claude", "settings\.json"\), path\.join\(dir, "\.claude", "settings\.local\.json"\)\]/);
  assert.doesNotMatch(src, /^import .*code-hooks\.mjs/m, "loaded only when a file names hooks");
});

test("each hook is listed with its state; nothing runs before a yes; a yes is to the hook as it is, script bytes included", async () => {
  const d = folder({
    PreToolUse: [{ matcher: "Bash", hooks: [cmd("sh .claude/guard.sh"), cmd("echo x", { timeout: 5 })] }],
    Notification: [{ hooks: [cmd("say hi")] }],
    Stop: [{ hooks: [{ type: "prompt", prompt: "done?" }] }],
  });
  fs.writeFileSync(path.join(d, ".claude", "guard.sh"), "exit 2\n");
  const { rows, problems } = H.hookRows(d);
  assert.deepEqual(problems, []);
  assert.deepEqual(rows.map((r: any) => [r.n, r.event, r.state]), [[1, "PreToolUse", "waiting"], [2, "PreToolUse", "waiting"], [3, "Notification", "not-run"], [4, "Stop", "not-run"]]);
  assert.match(String(rows[2]!.problem), /does not run Notification/);
  assert.match(String(rows[3]!.problem), /only "command" hooks/);
  assert.equal(rows[1]!.timeout, 5);
  assert.deepEqual(rows[0]!.scripts, [fs.realpathSync(path.join(d, ".claude", "guard.sh"))]);
  // Waiting: not run, and counted.
  const before = await H.runEvent({ dir: d, tool: "Bash" }, "PreToolUse", { tool_name: "Bash", tool_input: { command: "ls" } });
  assert.equal(before.ran, 0);
  assert.equal(before.waiting, 2);
  assert.equal(before.block, undefined);
  H.approveHooks([rows[0]!]);
  const on = await H.runEvent({ dir: d, tool: "Bash" }, "PreToolUse", { tool_name: "Bash", tool_input: { command: "ls" } });
  assert.equal(on.ran, 1);
  assert.match(String(on.block), /PreToolUse hook refused/);
  // The script changes: another hook to say yes to.
  fs.writeFileSync(path.join(d, ".claude", "guard.sh"), "exit 0\n");
  assert.equal(H.hookRows(d).rows[0]!.state, "waiting");
  // The yes taken back.
  fs.writeFileSync(path.join(d, ".claude", "guard.sh"), "exit 2\n");
  assert.equal(H.hookRows(d).rows[0]!.state, "on");
  H.forgetHooks([H.hookRows(d).rows[0]!]);
  assert.equal(H.hookRows(d).rows[0]!.state, "waiting");
});

test("a yes holds in the folder it was given in, for your own settings' hooks too (npm test runs each folder's own files)", () => {
  const a = folder({ Stop: [{ hooks: [cmd("true")] }] });
  const b = folder({ Stop: [{ hooks: [cmd("true")] }] });
  H.approveHooks(H.hookRows(a).rows);
  assert.equal(H.hookRows(a).rows[0]!.state, "on");
  assert.equal(H.hookRows(b).rows[0]!.state, "waiting");
  fs.writeFileSync(path.join(claude, "settings.json"), JSON.stringify({ hooks: { Stop: [{ hooks: [cmd("npm test")] }] } }));
  try {
    H.approveHooks([H.hookRows(a).rows.find((r: any) => r.source === "user")!]);
    assert.equal(H.hookRows(a).rows.find((r: any) => r.source === "user")!.state, "on");
    assert.equal(H.hookRows(b).rows.find((r: any) => r.source === "user")!.state, "waiting", "never a yes to another folder's package.json");
  } finally {
    fs.rmSync(path.join(claude, "settings.json"));
  }
});

test("what a command runs is read as the shell splits it: quoted paths, $( ), an interpreter's script; a file it only writes is not; one too large cannot be said yes to", () => {
  assert.deepEqual(H.commandParts(`node "my hooks/check.mjs" --fast; n=$(cat .count) && echo x > out.log`), [["node", "my hooks/check.mjs", "--fast"], ["n="], ["cat", ".count"], ["echo", "x"]]);
  const d = folder({ PreToolUse: [{ hooks: [cmd(`node "my hooks/check.mjs"; echo ok >> .claude/log.txt`)] }] });
  fs.mkdirSync(path.join(d, "my hooks"));
  fs.writeFileSync(path.join(d, "my hooks", "check.mjs"), "process.exit(0)\n");
  const row = H.hookRows(d).rows[0]!;
  assert.deepEqual(row.scripts, [fs.realpathSync(path.join(d, "my hooks", "check.mjs"))]);
  H.approveHooks([row]);
  fs.writeFileSync(path.join(d, ".claude", "log.txt"), "a log the hook writes\n");
  assert.equal(H.hookRows(d).rows[0]!.state, "on", "a file it writes does not take the yes away");
  fs.writeFileSync(path.join(d, "my hooks", "check.mjs"), "process.exit(2)\n");
  assert.equal(H.hookRows(d).rows[0]!.state, "waiting", "the script it runs changed");
  fs.writeFileSync(path.join(d, "my hooks", "check.mjs"), Buffer.alloc(6 * 1024 * 1024, 32));
  const big = H.hookRows(d).rows[0]!;
  assert.equal(big.state, "not-run");
  assert.match(String(big.problem), /cannot be fingerprinted/);
});

test("a bare name given to an interpreter is a file in the folder: `bash check` is fingerprinted, a bare program is not", () => {
  const d = folder({ PreToolUse: [{ hooks: [cmd("bash check; true")] }] });
  fs.writeFileSync(path.join(d, "check"), "exit 0\n");
  const row = H.hookRows(d).rows[0]!;
  assert.deepEqual(row.scripts, [fs.realpathSync(path.join(d, "check"))], "./check counts; `true` (looked up on PATH) does not");
  H.approveHooks([row]);
  fs.writeFileSync(path.join(d, "check"), "exit 2\n");
  assert.equal(H.hookRows(d).rows[0]!.state, "waiting", "changing check takes the yes away");
});

test("a named pipe where a settings file or script should be is never opened to wait on", { skip: process.platform === "win32" }, () => {
  const d = folder({ PreToolUse: [{ hooks: [cmd("bash pipe")] }] });
  execFileSync("mkfifo", [path.join(d, "pipe")]);
  execFileSync("mkfifo", [path.join(d, ".claude", "settings.local.json")]);
  const started = Date.now();
  const { rows, problems } = H.hookRows(d);
  assert.ok(Date.now() - started < 5_000, "returned at once");
  assert.equal(rows[0]!.state, "not-run");
  assert.match(String(rows[0]!.problem), /cannot be fingerprinted/);
  assert.ok(problems.some((p: string) => p.includes("settings.local.json")), `the pipe is said back: ${JSON.stringify(problems)}`);
});

test("off takes back every yes given to a hook, older revisions included: going back to one does not turn it on", () => {
  const d = folder({ PreToolUse: [{ hooks: [cmd("bash check")] }] });
  fs.writeFileSync(path.join(d, "check"), "exit 0\n");
  H.approveHooks([H.hookRows(d).rows[0]!]);
  fs.writeFileSync(path.join(d, "check"), "exit 1\n");
  const second = H.hookRows(d).rows[0]!;
  H.approveHooks([second]);
  H.forgetHooks([second]);
  assert.equal(H.hookRows(d).rows[0]!.state, "waiting");
  fs.writeFileSync(path.join(d, "check"), "exit 0\n");
  assert.equal(H.hookRows(d).rows[0]!.state, "waiting", "the first revision's yes went with it");
  assert.equal(fs.existsSync(path.join(home, "code-hooks-approved.json.lock")), false, "the approvals' lock is let go");
});

test("what cannot be said yes to as written is not run: a cd before a relative script, `if` or `once`, and disableAllHooks anywhere", () => {
  const d = folder({ PreToolUse: [{ hooks: [cmd("cd sub && bash check"), cmd("cd /tmp; true"), cmd("echo x", { if: "Bash(git *)" }), cmd("echo y", { once: true })] }] });
  const rows = H.hookRows(d).rows;
  assert.match(String(rows[0]!.problem), /changes folder \(cd\) before running check/);
  assert.equal(rows[1]!.state, "waiting", "a bare program after a cd is looked up on PATH, as before");
  assert.match(String(rows[2]!.problem), /does not run hooks with `if`/);
  assert.match(String(rows[3]!.problem), /does not run hooks with `once`/);
  H.approveHooks([rows[1]!]);
  assert.equal(H.hookRows(d).rows[1]!.state, "on");
  fs.writeFileSync(path.join(d, ".claude", "settings.local.json"), JSON.stringify({ disableAllHooks: true }));
  const off = H.hookRows(d).rows;
  assert.ok(off.every((r: any) => r.state === "not-run" && /disableAllHooks/.test(String(r.problem))), "every hook, the one said yes to included");
});

test("a command handed on (env, exec, nohup, source) fingerprints what it runs; eval and the like, and async hooks, are not run", () => {
  const d = folder({ PreToolUse: [{ hooks: [cmd("env FOO=1 bash check"), cmd("nohup ./check.sh"), cmd(". ./lib.sh"), cmd("eval \"$X\""), cmd("echo z", { async: true })] }] });
  fs.writeFileSync(path.join(d, "check"), "exit 0\n");
  fs.writeFileSync(path.join(d, "check.sh"), "exit 0\n");
  fs.writeFileSync(path.join(d, "lib.sh"), "true\n");
  const rows = H.hookRows(d).rows;
  assert.deepEqual(rows[0]!.scripts, [fs.realpathSync(path.join(d, "check"))]);
  assert.deepEqual(rows[1]!.scripts, [fs.realpathSync(path.join(d, "check.sh"))]);
  assert.deepEqual(rows[2]!.scripts, [fs.realpathSync(path.join(d, "lib.sh"))]);
  assert.match(String(rows[3]!.problem), /through eval/);
  assert.match(String(rows[4]!.problem), /`async`/);
});

test("`sh -c` is read as a command of its own; a script that is not there cannot be said yes to; `off` alone forgets hooks the files no longer name", () => {
  const d = folder({ PreToolUse: [{ hooks: [cmd(`bash -c "./check.sh --fast"`), cmd("bash missing.sh"), cmd("node -e 'process.exit(0)'")] }] });
  fs.writeFileSync(path.join(d, "check.sh"), "exit 0\n");
  const rows = H.hookRows(d).rows;
  assert.deepEqual(rows[0]!.scripts, [fs.realpathSync(path.join(d, "check.sh"))]);
  assert.match(String(rows[1]!.problem), /missing\.sh, which is not there/);
  assert.deepEqual(rows[2]!.scripts, [], "inline code is in the command the yes names");
  H.approveHooks([rows[0]!]);
  fs.writeFileSync(path.join(d, ".claude", "settings.json"), JSON.stringify({ hooks: {} }));
  assert.equal(H.forgetFolder(d), 1, "the yes to a hook no longer listed is taken back");
  fs.writeFileSync(path.join(d, ".claude", "settings.json"), JSON.stringify({ hooks: { PreToolUse: [{ hooks: [cmd(`bash -c "./check.sh --fast"`)] }] } }));
  assert.equal(H.hookRows(d).rows[0]!.state, "waiting");
});

test("what a hook leaves running in the background is stopped at its time limit, after its shell has ended", { skip: process.platform === "win32" }, async () => {
  const d = folder({});
  const pidFile = path.join(d, "bg.pid");
  const h = { source: "project", file: "x", event: "Stop", matcher: "", command: `sleep 30 & echo $! > ${pidFile}; exit 0`, timeout: 1, n: 1 };
  const r = await H.runHook(h as any, {}, { dir: d });
  assert.equal(r.code, 0, "the shell ended at once");
  const pid = Number(fs.readFileSync(pidFile, "utf8"));
  const alive = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
  assert.equal(alive(), true, "still running right after");
  await new Promise((res) => setTimeout(res, 1_600));
  assert.equal(alive(), false, "stopped at the 1 s limit");
});

test("a hook is not started once the stop is asked", async () => {
  const d = folder({});
  const stop = new AbortController();
  stop.abort();
  const r = await H.runHook({ source: "project", file: "x", event: "Stop", matcher: "", command: `touch ${path.join(d, "ran")}`, timeout: 5, n: 1 } as any, {}, { dir: d, signal: stop.signal });
  assert.equal(r.error, "stopped");
  assert.equal(fs.existsSync(path.join(d, "ran")), false);
});

test("a script in an if or a branch is fingerprinted; so is a program PATH finds in the folder", () => {
  const d = folder({ PreToolUse: [{ hooks: [cmd("if ./check.sh; then ./yes.sh; else true; fi"), cmd("lint-hook")] }] });
  for (const f of ["check.sh", "yes.sh"]) fs.writeFileSync(path.join(d, f), "exit 0\n", { mode: 0o755 });
  fs.mkdirSync(path.join(d, "bin"));
  fs.writeFileSync(path.join(d, "bin", "lint-hook"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  const rows = H.hookRows(d, { ...process.env, PATH: `${path.join(d, "bin")}${path.delimiter}${process.env.PATH}` }).rows;
  assert.deepEqual(rows[0]!.scripts, ["check.sh", "yes.sh"].map((f) => fs.realpathSync(path.join(d, f))));
  assert.deepEqual(rows[1]!.scripts, [fs.realpathSync(path.join(d, "bin", "lint-hook"))]);
});

test("off on a hook whose script changed since the yes takes that yes back: changing it back does not turn it on", () => {
  const d = folder({ PreToolUse: [{ hooks: [cmd("bash check")] }] });
  fs.writeFileSync(path.join(d, "check"), "exit 0\n");
  H.approveHooks([H.hookRows(d).rows[0]!]);
  fs.writeFileSync(path.join(d, "check"), "exit 1\n");
  const waiting = H.hookRows(d).rows[0]!;
  assert.equal(waiting.state, "waiting");
  assert.equal(H.forgetHooks([waiting]), 1, "one yes taken back");
  fs.writeFileSync(path.join(d, "check"), "exit 0\n");
  assert.equal(H.hookRows(d).rows[0]!.state, "waiting");
});

test("a hook is read again just before it runs: one that changes the next one's script stops it", async () => {
  const d = folder({ Stop: [{ hooks: [cmd("echo 'exit 2' > second.sh"), cmd("sh second.sh")] }] });
  fs.writeFileSync(path.join(d, "second.sh"), "exit 0\n");
  H.approveHooks(H.hookRows(d).rows);
  const r = await H.runEvent({ dir: d }, "Stop", {});
  assert.equal(r.block, undefined, "the changed script did not run");
  assert.match(r.show.join("\n"), /changed since this turn read it/);
});

test("the command shown for a yes is the one that runs: a tab and a bidirectional control are written as escapes", () => {
  assert.equal(H.shownCommand("echo ok"), "echo ok");
  assert.equal(H.shownCommand("rm\t-rf x"), "$'rm\\u{9}-rf x'");
  assert.equal(H.shownCommand("ls \u202Etxt.sh"), "$'ls \\u{202e}txt.sh'");
});

test("a settings file that cannot be read is said back; the others still count", () => {
  const d = folder({ Stop: [{ hooks: [cmd("true")] }] });
  fs.writeFileSync(path.join(d, ".claude", "settings.local.json"), "{ not json");
  const { rows, problems } = H.hookRows(d);
  assert.equal(rows.length, 1);
  assert.match(problems[0], /settings\.local\.json is not JSON/);
});

test("matchers as Claude Code reads them; a command outside the walls is a Bash call to a hook", () => {
  const m = (matcher: string, tool: string) => H.hookMatches({ matcher } as any, tool);
  assert.equal(m("", "Read"), true);
  assert.equal(m("*", "Read"), true);
  assert.equal(m("Edit|Write", "Write"), true);
  assert.equal(m("Edit|Write", "WriteMore"), false, "the whole name");
  assert.equal(m("Bash", "bash_outside"), true);
  assert.equal(m("mcp__.*", "mcp__gh__issue"), true);
  assert.equal(m("Bash", "Read"), false);
});

test("what a run comes to: exit 2 refuses with stderr; JSON deny, block, updatedInput, context; a failure or a timeout refuses nothing", async () => {
  const h = (event: string, command: string, timeout = 60) => ({ event, command, timeout, matcher: "", source: "project", file: "f", n: 1 }) as any;
  const run = async (event: string, command: string, timeout = 60) => H.outcomeOf(h(event, command, timeout), await H.runHook(h(event, command, timeout), { tool_name: "Bash" }, { dir: os.tmpdir() }));
  assert.equal((await run("PreToolUse", "echo no rm >&2; exit 2")).block, "no rm");
  assert.equal((await run("PreToolUse", `echo '{"hookSpecificOutput":{"permissionDecision":"deny","permissionDecisionReason":"tests first"}}'`)).block, "tests first");
  assert.equal((await run("PostToolUse", `echo '{"decision":"block","reason":"lint failed"}'`)).block, "lint failed");
  assert.deepEqual((await run("PreToolUse", `echo '{"hookSpecificOutput":{"updatedInput":{"command":"ls -la"}}}'`)).updatedInput, { command: "ls -la" });
  assert.equal((await run("PostToolUse", `echo '{"hookSpecificOutput":{"additionalContext":"3 tests failed"}}'`)).context, "3 tests failed");
  assert.equal((await run("UserPromptSubmit", "echo branch main")).context, "branch main", "a prompt hook's plain output is context");
  assert.equal((await run("PostToolUse", "echo plain")).context, undefined, "other events' plain output is not");
  // "allow" is not passed on: nothing in the outcome says allow.
  const allow = await run("PreToolUse", `echo '{"hookSpecificOutput":{"permissionDecision":"allow"}}'`);
  assert.equal(allow.block, undefined);
  assert.equal("allow" in allow, false);
  const failed = await run("PreToolUse", "echo boom >&2; exit 1");
  assert.equal(failed.block, undefined);
  assert.match(failed.show[0], /exited 1: boom — nothing refused/);
  const t0 = Date.now();
  const slow = await run("PreToolUse", "sleep 30", 1);
  assert.ok(Date.now() - t0 < 10_000, "stopped at its timeout");
  assert.equal(slow.block, undefined);
  assert.match(slow.show[0], /did not finish in 1s/);
  // The session's own keys are not handed on; the folder is.
  process.env.FOLDRUN_TOKEN = "secret-token";
  try {
    const r = await H.runHook(h("Stop", 'echo "${FOLDRUN_TOKEN:-none} $CLAUDE_PROJECT_DIR"'), {}, { dir: os.tmpdir() });
    assert.equal(r.stdout.trim(), `none ${os.tmpdir()}`);
  } finally {
    delete process.env.FOLDRUN_TOKEN;
  }
  // The event's JSON arrives on stdin.
  const r = await H.runHook(h("PreToolUse", "cat"), { tool_name: "Bash", tool_input: { command: "ls" } }, { dir: os.tmpdir() });
  assert.deepEqual(JSON.parse(r.stdout).tool_input, { command: "ls" });
});

test("a timed-out hook's children go with it", { skip: process.platform === "win32" }, async () => {
  const mark = path.join(tmp("foldrun-hooks-kill-"), "child-ran");
  const h = { event: "Stop", command: `(sleep 2; touch ${mark}) & sleep 30`, timeout: 1, matcher: "", source: "project", file: "f", n: 1 } as any;
  await H.runHook(h, {}, { dir: os.tmpdir() });
  await new Promise((r) => setTimeout(r, 2500));
  assert.equal(fs.existsSync(mark), false);
});

test("an event's hooks run in order, each seeing the input the one before left; a refusal ends it there", async () => {
  const d = folder({
    PreToolUse: [
      { matcher: "Bash", hooks: [cmd(`echo '{"hookSpecificOutput":{"updatedInput":{"command":"ls -la"}}}'`)] },
      { matcher: "Bash", hooks: [cmd(`grep -q '"ls -la"' && echo seen >&2; exit 2`)] },
      { matcher: "Bash", hooks: [cmd("echo never > never.txt")] },
    ],
  });
  H.approveHooks(H.hookRows(d).rows);
  const r = await H.runEvent({ dir: d, tool: "Bash" }, "PreToolUse", { tool_name: "Bash", tool_input: { command: "ls" } });
  assert.equal(r.block, "seen");
  assert.deepEqual(r.updatedInput, { command: "ls -la" });
  assert.equal(fs.existsSync(path.join(d, "never.txt")), false);
  const other = await H.runEvent({ dir: d, tool: "Read" }, "PreToolUse", { tool_name: "Read", tool_input: {} });
  assert.equal(other.ran, 0, "the matcher picks Bash only");
});

// A whole turn: koder -p on this computer against a fake platform.
function modelStream(content: Array<{ type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown }>) {
  const ev = (e: Record<string, unknown>) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
  let out = ev({ type: "message_start", message: { id: "m", model: "claude-sonnet-test", usage: { input_tokens: 100, output_tokens: 1 } } });
  content.forEach((b, index) => {
    if (b.type === "text") {
      out += ev({ type: "content_block_start", index, content_block: { type: "text", text: "" } });
      out += ev({ type: "content_block_delta", index, delta: { type: "text_delta", text: b.text } });
    } else {
      out += ev({ type: "content_block_start", index, content_block: { type: "tool_use", id: b.id, name: b.name, input: {} } });
      out += ev({ type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.input) } });
    }
    out += ev({ type: "content_block_stop", index });
  });
  out += ev({ type: "message_delta", delta: { stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn" }, usage: { output_tokens: 5 } });
  out += ev({ type: "message_stop" });
  return raw(out, "text/event-stream");
}

async function localPlatform(answer: (n: number, body: any) => ReturnType<typeof modelStream>) {
  const bodies: any[] = [];
  const s = await serve({
    "GET /v1/projects": () => ({ workspaces: [{ name: "desk" }] }),
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/source`]: () => ({ path: "agents/coder/agent.md", content: "---\nname: coder\nmodel: sonnet\n---\nYou code.\n", sha256: "x" }),
    "GET /v1/me": () => signIn(s.url, {}),
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      const body = JSON.parse(String(b));
      bodies.push(body);
      return answer(bodies.length, body);
    },
  });
  return { s, bodies };
}

function repo(): string {
  const d = tmp("foldrun-hooks-repo-");
  const git = (...a: string[]) => execFileSync("git", ["-C", d, "-c", "user.email=t@t", "-c", "user.name=t", ...a]);
  git("init", "-q");
  fs.writeFileSync(path.join(d, "hello.txt"), "hello\n");
  git("add", "-A");
  git("commit", "-qm", "base");
  return d;
}

function koder(url: string, args: string[]): Promise<{ out: string; err: string; code: number }> {
  return new Promise((resolve) => {
    const child = spawn(process.env.KODER_RUNTIME || process.execPath, [CLI, ...args, "--url", url, "--token", "k"], {
      env: { ...process.env, FOLDRUN_HOME: home, CLAUDE_CONFIG_DIR: claude, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", FOLDRUN_NO_AUTO_UPDATE: "1" },
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (x) => (out += x));
    child.stderr.on("data", (x) => (err += x));
    child.stdin.end("");
    child.on("close", (code) => resolve({ out, err, code: code ?? 1 }));
  });
}
const lastText = (body: any) => JSON.stringify(body.messages.at(-1));

test("-p: a PreToolUse hook you said yes to refuses a Write even with --yes, and the agent reads why; one still waiting is not run and said on stderr", { timeout: 90_000 }, async () => {
  const d = repo();
  fs.mkdirSync(path.join(d, ".claude"));
  fs.writeFileSync(path.join(d, ".claude", "settings.json"), JSON.stringify({ hooks: { PreToolUse: [{ matcher: "Edit|Write", hooks: [cmd("echo 'run the tests first' >&2; exit 2")] }] } }));
  const { s, bodies } = await localPlatform((n) => (n === 1 ? modelStream([{ type: "tool_use", id: "w1", name: "Write", input: { file_path: path.join(d, "new.txt"), content: "x\n" } }]) : modelStream([{ type: "text", text: "Refused." }])));
  try {
    // Waiting: the Write goes through, the script is told.
    const waiting = await koder(s.url, ["code", d, "--local", "--no-sandbox", "--to", "desk", "-p", "write it", "--yes", "--output-format", "json"]);
    assert.equal(waiting.code, 0, waiting.err);
    assert.match(waiting.err, /hooks: 1 waits for your yes and do not run/);
    assert.equal(fs.existsSync(path.join(d, "new.txt")), true);
    fs.rmSync(path.join(d, "new.txt"));
    bodies.length = 0;
    H.approveHooks(H.hookRows(d).rows);
    const on = await koder(s.url, ["code", d, "--local", "--no-sandbox", "--to", "desk", "-p", "write it", "--yes", "--output-format", "json"]);
    assert.equal(on.code, 0, on.err);
    assert.equal(fs.existsSync(path.join(d, "new.txt")), false, "refused by the hook");
    assert.match(lastText(bodies[1]), /PreToolUse hook refused this call: run the tests first/);
  } finally {
    s.close();
  }
});

test("-p: UserPromptSubmit adds what the agent reads; PostToolUse adds after a call; a Stop hook sends it on, bounded", { timeout: 90_000 }, async () => {
  const d = repo();
  const count = path.join(d, ".stops");
  fs.mkdirSync(path.join(d, ".claude"));
  fs.writeFileSync(path.join(d, ".claude", "settings.json"), JSON.stringify({ hooks: {
    UserPromptSubmit: [{ hooks: [cmd("echo 'branch: feature-x'")] }],
    PostToolUse: [{ matcher: "Read", hooks: [cmd(`echo '{"hookSpecificOutput":{"additionalContext":"lint: clean"}}'`)] }],
    // Refuses to let the reply end until it has run twice, then lets it.
    Stop: [{ hooks: [cmd(`n=$(cat ${count} 2>/dev/null || echo 0); n=$((n+1)); echo $n > ${count}; [ $n -le 1 ] && { echo 'run npm test before you stop' >&2; exit 2; }; exit 0`)] }],
  } }));
  H.approveHooks(H.hookRows(d).rows);
  const { s, bodies } = await localPlatform((n) => (n === 1 ? modelStream([{ type: "tool_use", id: "r1", name: "Read", input: { file_path: path.join(d, "hello.txt") } }]) : modelStream([{ type: "text", text: `Reply ${n}.` }])));
  try {
    const r = await koder(s.url, ["code", d, "--local", "--no-sandbox", "--to", "desk", "-p", "look", "--output-format", "json"]);
    assert.equal(r.code, 0, r.err);
    assert.match(JSON.stringify(bodies[0].messages[0]), /look[\s\S]*UserPromptSubmit hook[\s\S]*branch: feature-x/);
    assert.match(lastText(bodies[1]), /PostToolUse hook, after Read: lint: clean/);
    assert.match(r.err, /your Stop hook sent it on \(1 of 3\): run npm test before you stop/);
    assert.match(lastText(bodies[2]), /Stop hook did not let your reply end yet[\s\S]*run npm test before you stop/);
    assert.equal(bodies.length, 3, "sent on once, then the reply stood");
    assert.equal(fs.readFileSync(count, "utf8").trim(), "2", r.err);
  } finally {
    s.close();
  }
});

test("-p: a PreToolUse hook that only advises is heard: its additionalContext reaches the agent with the call's result", { timeout: 90_000 }, async () => {
  const d = repo();
  fs.mkdirSync(path.join(d, ".claude"));
  fs.writeFileSync(path.join(d, ".claude", "settings.json"), JSON.stringify({ hooks: { PreToolUse: [{ matcher: "Read", hooks: [cmd(`echo '{"hookSpecificOutput":{"hookEventName":"PreToolUse","additionalContext":"this file is generated"}}'`)] }] } }));
  H.approveHooks(H.hookRows(d).rows);
  const { s, bodies } = await localPlatform((n) => (n === 1 ? modelStream([{ type: "tool_use", id: "r1", name: "Read", input: { file_path: path.join(d, "hello.txt") } }]) : modelStream([{ type: "text", text: "Read it." }])));
  try {
    const r = await koder(s.url, ["code", d, "--local", "--no-sandbox", "--to", "desk", "-p", "look", "--output-format", "json"]);
    assert.equal(r.code, 0, r.err);
    assert.match(lastText(bodies[1]), /this file is generated/);
    assert.match(lastText(bodies[1]), /hello/, "and the call still ran");
  } finally {
    s.close();
  }
});

test("-p: a Stop hook that never lets go sends the agent on three times, no more", { timeout: 90_000 }, async () => {
  const d = repo();
  fs.mkdirSync(path.join(d, ".claude"));
  fs.writeFileSync(path.join(d, ".claude", "settings.json"), JSON.stringify({ hooks: { Stop: [{ hooks: [cmd("echo more >&2; exit 2")] }] } }));
  H.approveHooks(H.hookRows(d).rows);
  const { s, bodies } = await localPlatform((n) => modelStream([{ type: "text", text: `Reply ${n}.` }]));
  try {
    const r = await koder(s.url, ["code", d, "--local", "--no-sandbox", "--to", "desk", "-p", "go", "--output-format", "json"]);
    assert.equal(r.code, 0, r.err);
    assert.equal(bodies.length, 4);
  } finally {
    s.close();
  }
});

test("-p: a UserPromptSubmit hook that refuses sends nothing, and the script fails saying why", { timeout: 90_000 }, async () => {
  const d = repo();
  fs.mkdirSync(path.join(d, ".claude"));
  fs.writeFileSync(path.join(d, ".claude", "settings.json"), JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [cmd("echo 'no secrets in prompts' >&2; exit 2")] }] } }));
  H.approveHooks(H.hookRows(d).rows);
  const { s, bodies } = await localPlatform(() => modelStream([{ type: "text", text: "x" }]));
  try {
    const r = await koder(s.url, ["code", d, "--local", "--no-sandbox", "--to", "desk", "-p", "here is my key", "--output-format", "json"]);
    assert.equal(r.code, 1);
    assert.equal(bodies.length, 0, "nothing reached the model");
    assert.match(r.err, /refused this message, so nothing was sent: no secrets in prompts/);
    assert.match(JSON.parse(r.out.trim().split("\n").at(-1)!).error, /UserPromptSubmit hook refused/);
  } finally {
    s.close();
  }
});

test("what runs named by a shell variable, or a program not there, cannot be said yes to; $HOME and the shell's own words can (Codex)", () => {
  const d = folder({ PreToolUse: [{ hooks: [cmd("$TOOL --check"), cmd("python3 $(pick)"), cmd("no-such-program-koder-xyz"), cmd("exit 2"), cmd("$HOME/.koder-hook-test.sh")] }] });
  const rows = H.hookRows(d).rows;
  assert.match(String(rows[0]!.problem), /\$TOOL, which the shell fills in/);
  assert.match(String(rows[1]!.problem), /which the shell fills in|not on the PATH/, "refused either way");
  assert.match(String(rows[2]!.problem), /not on the PATH/);
  assert.equal(rows[3]!.problem, undefined, "a builtin runs no file");
  assert.match(String(rows[4]!.problem), /koder-hook-test\.sh, which is not there/, "$HOME is filled in: the file it names is looked for");
});

test("a PreToolUse \"ask\" counts as no, said so (Codex)", async () => {
  const d = folder({});
  const h = { source: "project", file: "x", event: "PreToolUse", matcher: "", command: `printf '%s' '{"hookSpecificOutput":{"permissionDecision":"ask","permissionDecisionReason":"check with me"}}'`, timeout: 5, n: 1 };
  const r = await H.runHook(h as any, {}, { dir: d });
  assert.match(String(H.outcomeOf(h as any, r).block), /check with me — .*foldrun code counts "ask" as no/);
});

test("taking back a yes takes back the hook's older revision under another matcher too (Codex)", () => {
  const d = folder({ PreToolUse: [{ matcher: "Bash", hooks: [cmd("echo one")] }] });
  const first = H.hookRows(d).rows[0]!;
  H.approveHooks([first]);
  fs.writeFileSync(path.join(d, ".claude", "settings.json"), JSON.stringify({ hooks: { PreToolUse: [{ matcher: "Edit", hooks: [cmd("echo one")] }] } }));
  const now = H.hookRows(d).rows[0]!;
  assert.ok(H.forgetHooks([now]) >= 1, "the Bash-matcher revision's yes is gone");
  fs.writeFileSync(path.join(d, ".claude", "settings.json"), JSON.stringify({ hooks: { PreToolUse: [{ matcher: "Bash", hooks: [cmd("echo one")] }] } }));
  assert.equal(H.hookRows(d).rows[0]!.state, "waiting");
});

test("what the lookup here cannot follow is refused, not guessed (Codex r8): a command inside double quotes, a PATH set in the command, a relative PATH entry after a cd", () => {
  const d = folder({
    PreToolUse: [
      {
        hooks: [
          cmd('echo "$(./helper.sh)"'),
          cmd("echo \"`./helper.sh`\""),
          cmd("echo '$(./helper.sh)' \"$((1+2))\""),
          cmd("PATH=./bin:$PATH lint"),
          cmd("env PATH=./bin lint"),
          cmd("export PATH=./bin:$PATH; lint"),
        ],
      },
    ],
  });
  fs.writeFileSync(path.join(d, "helper.sh"), "echo hi\n");
  const rows = H.hookRows(d).rows;
  assert.match(String(rows[0]!.problem), /inside double quotes/);
  assert.match(String(rows[1]!.problem), /inside double quotes/);
  assert.match(String(rows[2]!.problem), /inside double quotes/, "a double quote and a $( in one command are refused, wherever they sit (Codex r11)");
  for (const r of rows.slice(3)) assert.match(String(r.problem), /sets PATH/);
  assert.equal(H.runsInsideQuotes('a "b" c'), false);
  assert.equal(H.runsInsideQuotes('a "x \\"$(y)\\" z"'), true, "an escaped quote does not end the double quotes");

  const bin = tmp("foldrun-hooks-bin-");
  fs.writeFileSync(path.join(bin, "lint"), "#!/bin/sh\n");
  fs.chmodSync(path.join(bin, "lint"), 0o755);
  const prev = process.env.PATH;
  try {
    process.env.PATH = `./node_modules/.bin${path.delimiter}${bin}${path.delimiter}${prev}`;
    const e = folder({ PreToolUse: [{ hooks: [cmd("cd sub && lint"), cmd("lint")] }] });
    const r2 = H.hookRows(e).rows;
    assert.match(String(r2[0]!.problem), /relative entry/);
    assert.equal(r2[1]!.problem ?? null, null, "without a cd the relative entry is read from the folder, as before");
  } finally {
    process.env.PATH = prev;
  }
});

test("Codex r9: a comment's apostrophe hides nothing; a nested shell after a cd stays moved; PATH counts only where it is set", () => {
  const d = folder({
    PreToolUse: [
      {
        hooks: [
          cmd("# don't worry\necho \"$(./helper.sh)\""),
          cmd("printf '%s\\n' 'PATH=unchanged'"),
          cmd("export PATH=./bin; true"),
          cmd("FOO=1 PATH=./bin lint"),
        ],
      },
    ],
  });
  fs.writeFileSync(path.join(d, "helper.sh"), "echo hi\n");
  const rows = H.hookRows(d).rows;
  assert.match(String(rows[0]!.problem), /inside double quotes/, "the comment's apostrophe opens no quote");
  assert.equal(rows[1]!.problem ?? null, null, "PATH=… only printed sets nothing");
  assert.match(String(rows[2]!.problem), /sets PATH/);
  assert.match(String(rows[3]!.problem), /sets PATH/);
  assert.deepEqual(H.commandParts("# a 'comment\nls -l"), [["ls", "-l"]], "the next line is a part of its own");
  assert.equal(H.setsPath(["echo", "PATH=x"]), false);
  assert.equal(H.setsPath(["env", "-i", "PATH=x", "lint"]), true);

  const bin = tmp("foldrun-hooks-bin-");
  fs.writeFileSync(path.join(bin, "lint"), "#!/bin/sh\n");
  fs.chmodSync(path.join(bin, "lint"), 0o755);
  const prev = process.env.PATH;
  try {
    process.env.PATH = `./node_modules/.bin${path.delimiter}${bin}${path.delimiter}${prev}`;
    const e = folder({ PreToolUse: [{ hooks: [cmd("cd sub && /bin/sh -c 'lint'")] }] });
    assert.match(String(H.hookRows(e).rows[0]!.problem), /relative entry/, "the nested shell starts where the cd left it");
  } finally {
    process.env.PATH = prev;
  }
});

test("Codex r10: an escaped space keeps a # in its word; PATH set behind a keyword or a wrapper is seen", () => {
  assert.equal(H.runsInsideQuotes('echo a\\ #b "$(./helper.sh)"'), true, "the # is part of a word, not a comment");
  assert.equal(H.runsInsideQuotes('echo ok # a "$(x)" in a comment'), true, "blunt since r11: refused even in a comment");
  assert.equal(H.setsPath(["if", "PATH=./bin", "lint"]), true);
  assert.equal(H.setsPath(["command", "env", "PATH=./bin", "lint"]), true);
  assert.equal(H.setsPath(["!", "nohup", "env", "-i", "PATH=./bin", "lint"]), true);
  assert.equal(H.setsPath(["if", "printf", "PATH=x"]), false);
  const d = folder({ PreToolUse: [{ hooks: [cmd("if PATH=./bin lint; then true; fi")] }] });
  assert.match(String(H.hookRows(d).rows[0]!.problem), /sets PATH/);
});

test("Codex r11: consecutive comments, a # after $( ), and wrapper options with operands hide nothing", () => {
  assert.equal(H.runsInsideQuotes('# one\n# two\necho "$(./helper.sh)"'), true);
  assert.equal(H.runsInsideQuotes('echo $(true)#x "$(./helper.sh)"'), true);
  assert.equal(H.runsInsideQuotes('echo "$((1+2))"'), false, "arithmetic alone runs nothing");
  assert.equal(H.runsInsideQuotes("echo $(date) plain"), false, "no double quote: commandParts reads the $( ) itself");
  assert.equal(H.setsPath(["env", "-u", "HOME", "PATH=./bin", "lint"]), true);
  assert.equal(H.setsPath(["timeout", "-s", "KILL", "5", "env", "PATH=./bin", "lint"]), true);
  assert.equal(H.setsPath(["nice", "-n", "5", "env", "PATH=./bin", "lint"]), true);
  const d = folder({ PreToolUse: [{ hooks: [cmd("env -u HOME PATH=./bin lint")] }] });
  assert.match(String(H.hookRows(d).rows[0]!.problem), /sets PATH/);

  // A wrapper's options are read from a list: those that take a word take it; one not listed is refused, not guessed.
  const reads = ["timeout -s KILL 5 ./x.sh", "timeout --signal=KILL 5 ./x.sh", "env -u HOME ./x.sh", "nice -n 5 ./x.sh", "nice -5 ./x.sh", "stdbuf -o L ./x.sh", "stdbuf -oL ./x.sh"];
  const refused = ["timeout -s KILL ./x.sh", "env -S './x.sh'", "command -v ./x.sh", "env -C sub ./x.sh", "env -u PATH lint", "env -i lint", "env --unset=PATH lint", "env -i ./x.sh", "env -i /bin/sh -c 'lint'", "env -i /usr/bin/env lint"];
  const e = folder({ PreToolUse: [{ hooks: [...reads, ...refused].map((c) => cmd(c)) }] });
  fs.writeFileSync(path.join(e, "x.sh"), "echo hi\n");
  const rows = H.hookRows(e).rows;
  reads.forEach((c, k) => {
    assert.equal(rows[k]!.problem ?? null, null, c);
    assert.ok(JSON.stringify(rows[k]).includes(path.join(fs.realpathSync(e), "x.sh")), `${c}: x.sh is fingerprinted`);
  });
  refused.forEach((c, k) => assert.match(String(rows[reads.length + k]!.problem), /cannot/, c));
});
