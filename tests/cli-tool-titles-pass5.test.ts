// FOL-608 pass 5: what a call is (wire name + recorded display + agent + place) decides folding; its start event titles it.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { toolSummary, eventTitles } from "../src/commands.mjs";
import { serve, at, raw as rawBody } from "./fake-platform.ts";

async function turn(events: any[]) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-titles5-"));
  execFileSync("git", ["-C", d, "init", "-q"]);
  fs.writeFileSync(path.join(d, "a.txt"), "a\n");
  execFileSync("git", ["-C", d, "-c", "user.email=t@t", "-c", "user.name=t", "add", "-A"]);
  execFileSync("git", ["-C", d, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "base"]);
  const ID = "d".repeat(64);
  const WS = "/v1/workspaces/desk";
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`POST ${WS}/snapshots`]: () => ({ snapshotId: ID, files: 1, bytes: 2, compressedBytes: 100, expiresAt: "2026-11-25T00:00:00.000Z", reused: false }),
    [`POST ${WS}/agents/coder/run`]: () => ({ ok: true, runId: "run-f", test: false, snapshot: ID }),
    [`GET ${WS}/runs/run-f`]: () => ({ id: "run-f", flow: "adhoc:coder", status: "completed", snapshot: { id: ID }, startedAt: "2026-11-18T01:00:00.000Z", finishedAt: "2026-11-18T01:02:00.000Z", steps: [{ agent: "coder", group: 1, status: "completed", attempts: 1, costUsd: 0.05, events: [...events, { type: "text", text: "Done." }], result: "Done.", startedAt: "2026-11-18T01:00:00.000Z", finishedAt: "2026-11-18T01:02:00.000Z" }] }),
    [`GET ${WS}/runs/run-f/archive`]: (_b: any, q: any) => (q.get("path") === "snapshot.json" ? rawBody(JSON.stringify({ status: "unchanged", bytes: 0, modified: [], added: [], deleted: [] }), "application/json") : rawBody("", "text/x-diff")),
  });
  try {
    const r = await at(s.url, "code", d, "--to", "desk", "--task", "go", "--yes");
    return r.out.split("\n").filter((l: string) => l.includes("●"));
  } finally {
    s.close();
  }
}

const pair = (text: string, call: string, extra: any = {}, input?: any) => [
  { type: "tool", text, call, ...extra, ...(input !== undefined ? { io: { input } } : {}) },
  { type: "tool", text, call, ms: 5, ...(input !== undefined ? { io: { input } } : {}) },
];

test("P2: a captured command shows on the live line, and two different commands do not fold", async () => {
  const lines = await turn([
    ...pair("Bash", "k1", {}, JSON.stringify({ command: "npm test" })),
    ...pair("Bash", "k2", {}, JSON.stringify({ command: "npm run build" })),
  ]);
  const text = lines.join("\n");
  assert.match(text, /npm test/);
  assert.match(text, /npm run build/);
  assert.doesNotMatch(text, /×/);
});

test("P2: bare web calls recorded as Browse and Fetch do not fold together", async () => {
  const lines = await turn([
    ...pair("web", "w1", { display: { id: "web", variant: "browse", params: {} } }),
    ...pair("web", "w2", { display: { id: "web", variant: "fetch", params: {} } }),
  ]);
  const text = lines.join("\n");
  assert.match(text, /Browse/);
  assert.match(text, /Fetch/);
  assert.doesNotMatch(text, /×/);
});

test("P2: bare calls of different sub-agents do not fold; the same sub-agent's still do", async () => {
  const sub = (name: string, call: string) => pair("Bash", call).map((e) => ({ ...e, subagent: name }));
  const lines = await turn([...sub("alpha", "s1"), ...sub("beta", "s2"), ...sub("beta", "s3")]);
  const text = lines.join("\n");
  assert.equal(lines.length, 2, text);
  assert.match(lines.find((l) => l.includes("alpha")) ?? "", /Run/);
  assert.match(lines.find((l) => l.includes("beta")) ?? "", /×2/);
  assert.doesNotMatch(lines.find((l) => l.includes("alpha")) ?? "", /×/);
});

test("toolSummary takes a decoded object as well as JSON text", () => {
  assert.equal(toolSummary({ command: "ls -la" }), "ls -la");
  assert.equal(toolSummary(JSON.stringify({ url: "https://x.test" })), "https://x.test");
  assert.equal(toolSummary(null), "");
  assert.equal(toolSummary([1]), "");
});

test("P2/P3: a completion takes its title from the start event's display (report --calls, logs, failed-step context)", () => {
  const display = { id: "web", variant: "browse", params: {} };
  const events = [
    { type: "tool", text: "web", call: "w1", display, captured: true },
    { type: "tool", text: "web", call: "w1", ms: 4, captured: true },
    { type: "tool", text: "web", call: "w2", ms: 4 },
  ];
  const titleFor = eventTitles(events);
  assert.equal(titleFor(events[0]), "Browse");
  assert.equal(titleFor(events[1]), "Browse", "the completion inherits it by call id");
  assert.equal(titleFor(events[2]), "Web", "a call with no start still resolves alone");
});

test("P3: two bare Browse calls fold whether or not one also captured its {action}", async () => {
  const browse = { display: { id: "web", variant: "browse", params: {} } };
  const lines = await turn([
    ...pair("web", "b1", browse),
    ...pair("web", "b2", browse, JSON.stringify({ action: "browse" })),
  ]);
  const text = lines.join("\n");
  assert.match(text, /Browse ×2/);
});
