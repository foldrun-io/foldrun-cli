// FOL-608: one title per tool. koder's tool lines read core's table (@foldrun/core/tool-titles): no raw code name on a
// line, a command is "Run" in every place with one quiet place tag, and what tracks a call (the running motion, folding)
// reads its identity and place, never the English.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { TOOL_TITLES, toolTitle } from "@foldrun/core/tool-titles";
import { friendlyTool, friendlyError, serverToolLabel, runLabel } from "../src/code-session.mjs";
import { callName, titleOf, jobWord, holdForeground, liveForeground, liveJobs, releaseForeground } from "../src/commands.mjs";
import { serve, at, raw as rawBody } from "./fake-platform.ts";

/** Every name a row has on the wire, and an example of each family (consult_<name>, call_<api>, delegate_<agent>). */
const NAMES: string[] = [
  ...TOOL_TITLES.flatMap((r) => r.names),
  "consult_reviewer", "call_stripe", "delegate_fixer", "mcp__foldrun_agents__consult_reviewer", "mcp__foldrun_apis__call_stripe",
  "mcp__foldrun_delegate__delegate_fixer", "mcp__foldrun_ask__ask_person", "mcp__foldrun_peers__peers_message", "mcp__foldrun_text__extract_text",
  "mcp__github__create_issue", "mcp__acme__ask_person",
];

/** A code name on a line: a path-like or snake_case word, an mcp__ prefix, or a lowercase tool word left as it was written. */
const raw = (label: string, name: string) => /_|mcp__|foldrun_/.test(label) || (label === name && !/^[A-Z][a-z]+$/.test(name));

test("no tool line prints a raw code name: every name of core's table, local and cloud turn", () => {
  assert.ok(NAMES.length > 40);
  for (const name of NAMES) {
    for (const where of [{}, { sandboxed: true }, { sandboxed: false }, { cloud: true }, { server: true }]) {
      const call = callName(name, {}, where);
      assert.equal(call.label, toolTitle(name, {}).title, `${name}: the title is core's`);
      assert.ok(!raw(call.label, name), `${name} printed as "${call.label}"`);
      assert.ok(!raw(friendlyTool(name), name), `friendlyTool(${name})`);
      assert.ok(!raw(serverToolLabel(name), name), `serverToolLabel(${name})`);
      assert.doesNotMatch(call.tag, /foldrun cloud|Sandbox run|Unsandboxed|Cloud run/);
    }
  }
});

test("a command's title is Run in the three places; the place is a tag", () => {
  const run = (name: string, where: object) => callName(name, { command: "echo x" }, where);
  assert.equal(run("Bash", { sandboxed: true }).label, "Run");
  assert.equal(run("Bash", { sandboxed: true }).place, "sandbox");
  assert.match(run("Bash", { sandboxed: true }).tag, /· .*sandbox/);
  assert.equal(run("Bash", { sandboxed: false }).place, "outside sandbox");
  assert.equal(run("bash_outside", { sandboxed: true }).label, "Run");
  assert.equal(run("bash_outside", { sandboxed: true }).place, "outside sandbox");
  assert.equal(callName("cloud_jobs", { tasks: ["x"] }, { sandboxed: true }).label, "Run");
  // A cloud turn says cloud once: no per-call tag.
  assert.equal(run("Bash", { cloud: true }).label, "Run");
  assert.equal(run("Bash", { cloud: true }).tag, "");
  assert.equal(runLabel("Bash"), "Run");
  assert.equal(runLabel("bash_outside"), "Run");
  assert.equal(runLabel("cloud_jobs"), "Run");
  assert.equal(runLabel("Read"), null);
  assert.equal(runLabel("web"), null);
});

test("a cloud job is Run · cloud, the local wait too; file tools carry no tag", () => {
  const start = callName("cloud_jobs", { tasks: ["x"] }, { sandboxed: true });
  assert.equal(`${start.label} · ${start.place}`, "Run · cloud");
  assert.match(start.tag, /cloud/);
  const wait = callName("cloud_jobs", { wait: true }, { sandboxed: true });
  assert.equal(wait.label, "Run");
  assert.equal(wait.place, "cloud");
  assert.doesNotMatch(wait.tag, /outside sandbox/);
  for (const n of ["Read", "Write", "Edit", "Glob", "Grep", "Symbols", "ask_person", "todo_write", "session_send"]) {
    assert.equal(callName(n, {}, { sandboxed: true }).tag, "", `${n} has no tag`);
  }
  assert.match(callName("web_search", {}, { sandboxed: true }).tag, /outside sandbox/);
  assert.match(callName("web", { action: "browse" }, { sandboxed: true, web: "cloud" }).tag, /cloud/);
});

test("the place tag is quiet: no bold, no red", () => {
  for (const place of [{ sandboxed: true }, { sandboxed: false }, { cloud: false, server: true }]) {
    const tag = callName("Bash", {}, place).tag;
    assert.doesNotMatch(tag, /\x1b\[(1|31)m/, "no bold, no red");
  }
});

test("the running motion shows on Run, by identity and place, not by the title", () => {
  liveForeground.clear();
  holdForeground("t1", "Bash", { command: "npm test" }, "sandbox");
  holdForeground("t2", "bash_outside", { command: "make" }, "outside sandbox");
  holdForeground("t3", "bash", { command: "ls" }, "sandbox");
  holdForeground("t4", "Bash", { command: "server", run_in_background: true }, "sandbox");
  holdForeground("t5", "Read", { file_path: "a" }, "sandbox");
  holdForeground("t6", "cloud_jobs", { tasks: ["x"] }, "cloud");
  holdForeground("t7", "Bash", { command: "x" }, "");
  const rows = liveJobs();
  assert.deepEqual(rows.map((r) => [r.place, r.label]).sort(), [["outside sandbox", "make"], ["sandbox", "ls"], ["sandbox", "npm test"]]);
  for (const r of rows) {
    const w = jobWord(r);
    assert.equal(w.word, "Run");
    assert.equal(w.place, r.place);
  }
  releaseForeground("t1");
  assert.equal(liveJobs().length, 2);
  liveForeground.clear();
});

test("a job row is Run with its place; a sub-agent's name follows", () => {
  assert.deepEqual([jobWord({ place: "sandbox" }).word, jobWord({ place: "sandbox" }).rest, jobWord({ place: "sandbox" }).place], ["Run", "", "sandbox"]);
  assert.equal(jobWord({ place: "outside sandbox" }).place, "outside sandbox");
  assert.equal(jobWord({ place: "cloud" }).place, "cloud");
  const sub = jobWord({ place: "sandbox", name: "looker" });
  assert.equal(`${sub.word}${sub.rest}`, "Run · looker");
});

test("friendlyError names a failed tool by its title", () => {
  assert.equal(friendlyError("Bash: Exit code 2"), "Run failed · exit 2");
  assert.equal(friendlyError("bash_outside: Exit code 1"), "Run failed · exit 1");
  assert.equal(friendlyError("mcp__foldrun_text__extract_text: it failed"), "Extract failed");
  assert.equal(friendlyError("web_fetch: 404"), "Fetch failed");
  assert.equal(friendlyError("the sandbox stopped\nmore"), "the sandbox stopped");
});

// The cloud turn's own lines, from a recorded run: every name above arrives as the platform wrote it.
test("a cloud turn's tool lines are titles, with no place tag and no raw name", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-titles-"));
  execFileSync("git", ["-C", d, "init", "-q"]);
  fs.writeFileSync(path.join(d, "a.txt"), "a\n");
  execFileSync("git", ["-C", d, "-c", "user.email=t@t", "-c", "user.name=t", "add", "-A"]);
  execFileSync("git", ["-C", d, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "base"]);
  const ID = "b".repeat(64);
  const WS = "/v1/workspaces/desk";
  const names = ["Bash", "bash_outside", "cloud_jobs", "Read", "Glob", "Grep", "Edit", "mcp__foldrun_ask__ask_person", "mcp__foldrun_peers__peers_message", "mcp__foldrun_text__extract_text", "mcp__foldrun_history__recall_runs", "mcp__foldrun_second__review", "mcp__github__create_issue", "web_search", "foldrun_extract", "debate"];
  const events = names.flatMap((text, i) => [{ type: "tool", text, call: `c${i}` }, { type: "tool", text, call: `c${i}`, ms: 5, io: { input: { command: `step ${i}` } } }]);
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`POST ${WS}/snapshots`]: () => ({ snapshotId: ID, files: 1, bytes: 6, compressedBytes: 100, expiresAt: "2026-11-25T00:00:00.000Z", reused: false }),
    [`POST ${WS}/agents/coder/run`]: () => ({ ok: true, runId: "run-t", test: false, snapshot: ID }),
    [`GET ${WS}/runs/run-t`]: () => ({ id: "run-t", flow: "adhoc:coder", status: "completed", snapshot: { id: ID }, startedAt: "2026-11-18T01:00:00.000Z", finishedAt: "2026-11-18T01:02:00.000Z", steps: [{ agent: "coder", group: 1, status: "completed", attempts: 1, costUsd: 0.05, events: [...events, { type: "text", text: "Done." }], result: "Done.", startedAt: "2026-11-18T01:00:00.000Z", finishedAt: "2026-11-18T01:02:00.000Z" }] }),
    [`GET ${WS}/runs/run-t/archive`]: (_b, q) => (q.get("path") === "snapshot.json" ? rawBody(JSON.stringify({ status: "unchanged", bytes: 0, modified: [], added: [], deleted: [] }), "application/json") : rawBody("", "text/x-diff")),
  });
  try {
    const r = await at(s.url, "code", d, "--to", "desk", "--task", "go", "--yes");
    for (const name of names.filter((n) => !["Read", "Edit"].includes(n))) assert.doesNotMatch(r.out.split("\n").filter((l: string) => l.includes("●")).join("\n"), new RegExp(`● ${name}\\b`), `${name} printed raw`);
    const lines = r.out.split("\n").filter((l: string) => l.includes("●"));
    assert.ok(lines.length >= 8, r.out);
    for (const l of lines) {
      assert.doesNotMatch(l, /mcp__|foldrun_|_/, l);
      assert.doesNotMatch(l, /· (sandbox|outside sandbox|cloud)\s*$/, `a cloud turn tags no line: ${l}`);
    }
    assert.match(r.out, /● Run/);
    assert.match(r.out, /● Ask you/);
    assert.match(r.out, /● Message a peer/);
    assert.match(r.out, /● Extract/);
    assert.match(r.out, /● Create issue/);
  } finally {
    s.close();
  }
});


// A trail's tool inputs are JSON text; bare calls fold by wire name, never by title.
test("a cloud turn decodes JSON-text inputs (Browse, Transcribe) and folds bare calls by wire name, not across tools", async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-titles-"));
  execFileSync("git", ["-C", d, "init", "-q"]);
  fs.writeFileSync(path.join(d, "a.txt"), "a\n");
  execFileSync("git", ["-C", d, "-c", "user.email=t@t", "-c", "user.name=t", "add", "-A"]);
  execFileSync("git", ["-C", d, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "base"]);
  const ID = "d".repeat(64);
  const WS = "/v1/workspaces/desk";
  const pair = (text: string, call: string, input?: string) => [{ type: "tool", text, call }, { type: "tool", text, call, ms: 5, ...(input ? { io: { input } } : {}) }];
  const events = [
    ...pair("web_search", "a1"), ...pair("web_fetch", "a2"),
    ...pair("web_search", "b1"), ...pair("web_search", "b2"),
    ...pair("web", "c1", JSON.stringify({ action: "browse", url: "https://x.test/p" })),
    ...pair("mcp__foldrun_text__extract_text", "c2", JSON.stringify({ url: "https://x.test/talk.mp3" })),
  ];
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`POST ${WS}/snapshots`]: () => ({ snapshotId: ID, files: 1, bytes: 2, compressedBytes: 100, expiresAt: "2026-11-25T00:00:00.000Z", reused: false }),
    [`POST ${WS}/agents/coder/run`]: () => ({ ok: true, runId: "run-f", test: false, snapshot: ID }),
    [`GET ${WS}/runs/run-f`]: () => ({ id: "run-f", flow: "adhoc:coder", status: "completed", snapshot: { id: ID }, startedAt: "2026-11-18T01:00:00.000Z", finishedAt: "2026-11-18T01:02:00.000Z", steps: [{ agent: "coder", group: 1, status: "completed", attempts: 1, costUsd: 0.05, events: [...events, { type: "text", text: "Done." }], result: "Done.", startedAt: "2026-11-18T01:00:00.000Z", finishedAt: "2026-11-18T01:02:00.000Z" }] }),
    [`GET ${WS}/runs/run-f/archive`]: (_b, q) => (q.get("path") === "snapshot.json" ? rawBody(JSON.stringify({ status: "unchanged", bytes: 0, modified: [], added: [], deleted: [] }), "application/json") : rawBody("", "text/x-diff")),
  });
  try {
    const r = await at(s.url, "code", d, "--to", "desk", "--task", "go", "--yes");
    const lines = r.out.split("\n").filter((l: string) => l.includes("●"));
    const text = lines.join("\n");
    // One search, one fetch (not "Search the web ×2" hiding the fetch), then two searches folded.
    assert.equal(lines.filter((l: string) => /● Fetch/.test(l)).length, 1, r.out);
    assert.equal(lines.filter((l: string) => /● Search the web/.test(l)).length, 2, r.out);
    assert.match(text, /● Search the web .*×2/);
    assert.doesNotMatch(lines.find((l: string) => /Fetch/.test(l)) ?? "", /×/);
    assert.match(text, /● Browse/);
    assert.match(text, /● Transcribe/);
  } finally {
    s.close();
  }
});

test("lowercase bash is a command like Bash: its place, with the sandbox on and off, and its running row", () => {
  for (const [sandboxed, place] of [[true, "sandbox"], [false, "outside sandbox"]] as const) {
    const lower = callName("bash", { command: "ls" }, { sandboxed });
    const upper = callName("Bash", { command: "ls" }, { sandboxed });
    assert.equal(lower.id, "run");
    assert.equal(lower.place, place);
    assert.deepEqual([lower.label, lower.place, lower.tag], [upper.label, upper.place, upper.tag]);
    liveForeground.clear();
    holdForeground("b1", "bash", { command: "ls" }, lower.place);
    assert.deepEqual(liveJobs().map((r) => [r.place, r.label]), [[place, "ls"]]);
    liveForeground.clear();
  }
});

test("a recorded display titles the call; a bad one falls back to the table; web with no input is Web", () => {
  assert.equal(titleOf("mcp__x__y", {}, { id: "consult", variant: "name", params: { name: "reviewer" } }).title, "Consult reviewer");
  assert.equal(titleOf("web", {}, { id: "web", variant: "fetch", params: {} }).title, "Fetch");
  assert.equal(titleOf("web_fetch", {}, { id: "nonsense", variant: "x", params: {} }).id, "web");
  assert.equal(titleOf("web", {}).variant, "any");
  assert.equal(titleOf("web", {}).title, "Web");
});
