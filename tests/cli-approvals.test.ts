// The four commands that answer "what is waiting for me, and what happened":
// approvals, approve, reject, runs and report — pinned through the real
// binary against a fake platform.
//
// Approving is the one outward thing this CLI can do: the step behind a gate
// is the one that publishes, sends or posts. So the tests that matter most
// here are the ones about NOT doing it — no confirmation, no approval; not a
// terminal, no approval; a run with nothing waiting, no approval.
//
//   node --test tests/cli-approvals.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, cli, at, failing, WORKSPACES } from "./fake-platform.ts";

// ------------------------------------------------------------- the fixtures

const gate = {
  workspace: "blog-desk",
  runId: "run-aaa",
  flow: "publish",
  step: 2,
  agent: "publisher",
  question: "Publish this draft to the site?",
  asked: true,
  startedAt: "2026-09-16T01:00:00.000Z",
  waitingSince: "2026-09-16T01:05:00.000Z",
};

const waitingRun = {
  id: "run-aaa",
  flow: "publish",
  status: "awaiting-approval",
  startedAt: "2026-09-16T01:00:00.000Z",
  finishedAt: null,
  summary: null,
  steps: [
    { agent: "researcher", group: 1, status: "completed", attempts: 1, costUsd: 0.01, events: [], result: "Found three sources.", startedAt: "2026-09-16T01:00:00.000Z", finishedAt: "2026-09-16T01:01:00.000Z" },
    { agent: "writer", group: 2, status: "completed", attempts: 1, costUsd: 0.02, events: [], result: "Drafted it.", startedAt: "2026-09-16T01:01:00.000Z", finishedAt: "2026-09-16T01:02:00.000Z" },
    { agent: "publisher", group: 3, status: "awaiting-approval", attempts: 0, costUsd: null, events: [], result: null, instruction: "publish the draft", ask: "Publish this draft to the site?", preview: ["draft/post.mdx"], previewFiles: ["draft/post.mdx"] },
  ],
};

const completedRun = {
  id: "run-ok",
  flow: "rankings",
  status: "completed",
  startedAt: "2026-09-15T19:00:00.000Z",
  finishedAt: "2026-09-15T19:09:00.000Z",
  summary: "GOOD — 12 cases closed, report at https://example.test/report",
  steps: [
    {
      agent: "position-tracker",
      group: 1,
      status: "completed",
      attempts: 1,
      costUsd: 0.0434,
      tokens: { input: 12648, output: 1381 },
      startedAt: "2026-09-15T19:00:00.000Z",
      finishedAt: "2026-09-15T19:01:00.000Z",
      verify: "matches: GOOD|BAD",
      result: "## Report\n\nTwo thousand keywords ranking.",
      conclusion: "Two thousand keywords ranking.",
      events: [{ t: "2026-09-15T19:01:00.000Z", type: "info", text: "files: saved positions.md, drop-cases.md" }],
    },
  ],
};

const failedRun = {
  id: "run-bad",
  flow: "rankings",
  status: "failed",
  startedAt: "2026-09-15T19:00:00.000Z",
  finishedAt: "2026-09-15T19:09:00.000Z",
  summary: "BAD — the case keeper could not close",
  steps: [
    {
      agent: "case-keeper",
      group: 3,
      status: "failed",
      attempts: 2,
      costUsd: 0.0967,
      startedAt: "2026-09-15T19:08:00.000Z",
      finishedAt: "2026-09-15T19:09:00.000Z",
      verify: "matches: GOOD|BAD",
      result: null,
      events: [
        { t: "2026-09-15T19:08:30.000Z", type: "tool", text: "read state/drops/index.md" },
        { t: "2026-09-15T19:09:00.000Z", type: "error", text: "the ledger row had no run id" },
      ],
      tries: [
        { n: 1, status: "failed", error: "verify `matches: GOOD|BAD` → no match" },
        { n: 2, status: "failed", error: "verify `matches: GOOD|BAD` → no match" },
      ],
    },
    { agent: "reporter", group: 4, status: "skipped", attempts: 0, costUsd: null, events: [], result: null },
  ],
};

const runsIn = (runs: any[]) => ({ runs: runs.map((r) => ({ ...r, steps: r.steps.map((s: any) => ({ agent: s.agent, status: s.status, costUsd: s.costUsd })) })) });

// ------------------------------------------------------------- approvals

test("approvals says so plainly when nothing is waiting", async () => {
  const s = await serve({ "/v1/approvals": () => ({ approvals: [] }) });
  const r = await at(s.url, "approvals");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /nothing is waiting on a person/);
});

test("approvals names the workspace, the step, the question and what it previews", async () => {
  const s = await serve({
    "/v1/approvals": () => ({ approvals: [gate] }),
    "/v1/projects/blog-desk/runs/run-aaa": () => waitingRun,
  });
  const r = await at(s.url, "approvals");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /run-aaa/);
  assert.match(r.out, /blog-desk · publish/);
  assert.match(r.out, /step 3 · publisher/);
  assert.match(r.out, /Publish this draft to the site\?/);
  assert.match(r.out, /previews storage\/: draft\/post\.mdx/);
  assert.match(r.out, /waiting/);
  assert.match(r.out, /foldrun approve <run-id>/);
});

test("approvals --to keeps one workspace's gates", async () => {
  const other = { ...gate, workspace: "rank-desk", runId: "run-bbb" };
  const s = await serve({
    "/v1/approvals": () => ({ approvals: [gate, other] }),
    "/v1/projects/blog-desk/runs/run-aaa": () => waitingRun,
  });
  const r = await at(s.url, "approvals", "--to", "blog-desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /run-aaa/);
  assert.doesNotMatch(r.out, /run-bbb/);
});

// FOL-167: a tool.before hook with can: [ask] holds one call for a person.
const held = {
  kind: "question",
  id: "q_held1",
  workspace: "blog-desk",
  runId: "run-live",
  flow: "publish",
  agent: "publisher",
  step: 0,
  question: "Approve this Bash call?\nrun: ./deploy.sh prod\n\nAsked by hook prod-guard: deploys to prod",
  askedAt: "2026-09-16T01:05:00.000Z",
  approval: { tool: "Bash", hooks: ["prod-guard"] },
};

test("approvals lists a call a hook holds as an approval, with the gate id to decide it", async () => {
  const s = await serve({ "/v1/approvals": () => ({ approvals: [], questions: [held] }) });
  const r = await at(s.url, "approvals");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /run-live/);
  assert.match(r.out, /a Bash call, held by hook prod-guard/);
  assert.match(r.out, /run: \.\/deploy\.sh prod/);
  assert.match(r.out, /foldrun approve run-live --gate q_held1/);
  assert.doesNotMatch(r.out, /foldrun answer/, "it is not a question to type into");
});

test("approve --gate: refused on a pipe without --yes; with --yes it posts the gate id alone", async () => {
  const routes = {
    "/v1/projects": () => WORKSPACES,
    "/v1/approvals": () => ({ approvals: [], questions: [held] }),
    "POST /v1/projects/blog-desk/runs/run-live/approve": () => ({ ok: true, decision: "approve", gate: "q_held1", steps: [0] }),
  };
  const s1 = await serve(routes);
  const no = await at(s1.url, "approve", "run-live", "--to", "blog-desk", "--gate", "q_held1");
  s1.close();
  assert.equal(no.code, 1, no.out);
  assert.equal(s1.seen.filter((x) => x.method === "POST").length, 0, "nothing was approved");

  const s = await serve(routes);
  const r = await at(s.url, "approve", "run-live", "--to", "blog-desk", "--gate", "q_held1", "--yes");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /lets this one call run/);
  assert.match(r.out, /approved — the call runs/);
  assert.deepEqual(JSON.parse(s.seen.find((x) => x.method === "POST")!.body), { decision: "approve", gate: "q_held1" });
});

test("reject --gate sends the note as the reason and needs no confirmation; an unknown gate posts nothing", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/approvals": () => ({ approvals: [], questions: [held] }),
    "POST /v1/projects/blog-desk/runs/run-live/approve": () => ({ ok: true, decision: "reject", gate: "q_held1", steps: [0] }),
  });
  const r = await at(s.url, "reject", "run-live", "--to", "blog-desk", "--gate", "q_held1", "--note", "not on a Friday");
  const bad = await at(s.url, "approve", "run-live", "--to", "blog-desk", "--gate", "q_nope", "--yes");
  const mixed = await at(s.url, "approve", "run-live", "--to", "blog-desk", "--gate", "q_held1", "--raise", "3", "--yes");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(s.seen.find((x) => x.method === "POST")!.body), { decision: "reject", gate: "q_held1", reason: "not on a Friday" });
  assert.notEqual(bad.code, 0);
  assert.match(bad.out, /no call waiting on approval q_nope/);
  assert.notEqual(mixed.code, 0);
  assert.match(mixed.out, /goes with neither --at, --raise/);
  assert.equal(s.seen.filter((x) => x.method === "POST").length, 1, "only the reject was posted");
});

test("a held call is shown exactly: spaces kept, control characters escaped, not dropped", async () => {
  const odd = { ...held, question: "Approve this Bash call?\nrun: mv 'release  notes' x\u001b[2Ky" };
  const s = await serve({ "/v1/approvals": () => ({ approvals: [], questions: [odd] }) });
  const r = await at(s.url, "approvals");
  s.close();
  assert.match(r.out, /mv 'release {2}notes' x\\x1b\[2Ky/);
});

test("answer refuses a held call by its id, and never picks one on its own", async () => {
  const plain = { ...held, id: "q_plain", question: "Which list?", approval: undefined };
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/approvals": () => ({ approvals: [], questions: [held, plain] }),
    "POST /v1/projects/blog-desk/runs/run-live/answer": () => ({ ok: true, answer: "the second" }),
  });
  const named = await at(s.url, "answer", "run-live", "--question", "q_held1", "yes", "--to", "blog-desk");
  const auto = await at(s.url, "answer", "run-live", "the second", "--to", "blog-desk");
  s.close();
  assert.notEqual(named.code, 0);
  assert.match(named.out, /foldrun approve run-live --gate q_held1/);
  assert.equal(auto.code, 0, auto.out);
  const posts = s.seen.filter((x) => x.method === "POST");
  assert.equal(posts.length, 1);
  assert.equal(JSON.parse(posts[0].body).question, "q_plain", "the held call is passed over");
});

test("--gate with --at is refused before anything is posted", async () => {
  const s = await serve({ "/v1/projects": () => WORKSPACES, "/v1/approvals": () => ({ approvals: [], questions: [held] }) });
  const r = await at(s.url, "approve", "run-live", "--to", "blog-desk", "--gate", "q_held1", "--at", "2", "--yes");
  s.close();
  assert.notEqual(r.code, 0);
  assert.match(r.out, /neither --at/);
  assert.equal(s.seen.filter((x) => x.method === "POST").length, 0);
});

// ------------------------------------------------------ approve and reject

test("approve without --yes on a pipe refuses, and posts nothing", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-aaa": () => waitingRun,
  });
  const r = await at(s.url, "approve", "run-aaa", "--to", "blog-desk");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /approving needs a person/);
  assert.equal(s.seen.filter((x) => x.method === "POST").length, 0, "nothing was approved");
});

test("approve --yes posts the decision, and says what it is about to release first", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-aaa": () => waitingRun,
    "POST /v1/projects/blog-desk/runs/run-aaa/approve": () => ({ ok: true, decision: "approve", steps: [2] }),
  });
  const r = await at(s.url, "approve", "run-aaa", "--to", "blog-desk", "--yes", "--note", "skip the Sydney batch");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /publishes, sends or posts/, "it says what approving means");
  assert.match(r.out, /note the agent will read: skip the Sydney batch/);
  assert.match(r.out, /approved 1 step of run-aaa/);
  const post = s.seen.find((x) => x.method === "POST");
  assert.ok(post, "the decision was posted");
  assert.deepEqual(JSON.parse(post!.body), { decision: "approve", note: "skip the Sydney batch", step: 2 });
});

test("reject sends the note as the reason too, and needs no confirmation", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-aaa": () => waitingRun,
    "POST /v1/projects/blog-desk/runs/run-aaa/approve": () => ({ ok: true, decision: "reject", steps: [2] }),
  });
  const r = await at(s.url, "reject", "run-aaa", "--to", "blog-desk", "--note", "the draft names a price");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /rejected 1 step of run-aaa/);
  const post = s.seen.find((x) => x.method === "POST")!;
  assert.deepEqual(JSON.parse(post.body), { decision: "reject", note: "the draft names a price", reason: "the draft names a price", step: 2 });
});

test("--at decides one gate, by the number the report prints", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-aaa": () => waitingRun,
    "POST /v1/projects/blog-desk/runs/run-aaa/approve": () => ({ ok: true, decision: "approve", steps: [2] }),
  });
  const r = await at(s.url, "approve", "run-aaa", "--to", "blog-desk", "--yes", "--at", "3");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(s.seen.find((x) => x.method === "POST")!.body), { decision: "approve", step: 2 });
});

test("a step that is not waiting is refused, with the ones that are", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-aaa": () => waitingRun,
  });
  const r = await at(s.url, "approve", "run-aaa", "--to", "blog-desk", "--yes", "--at", "1");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /step 1 of run-aaa is not waiting on a person — 3 is/);
  assert.equal(s.seen.filter((x) => x.method === "POST").length, 0);
});

// ------------------------------------------------- approve --payload (wait: event)

const eventRun = {
  ...waitingRun,
  id: "run-evt",
  steps: [
    waitingRun.steps[0],
    { agent: "writer", group: 2, status: "awaiting-approval", waitFor: "event", attempts: 0, costUsd: null, events: [], result: null, instruction: "draft once the brief arrives" },
  ],
};

test("approve --payload releases the wait: event step with the body, JSON as JSON", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-evt": () => eventRun,
    "POST /v1/projects/blog-desk/runs/run-evt/approve": () => ({ ok: true, decision: "approve", steps: [1] }),
  });
  const r = await at(s.url, "approve", "run-evt", "--to", "blog-desk", "--yes", "--payload", '{"brief":"spring sale"}');
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(s.seen.find((x) => x.method === "POST")!.body), { decision: "approve", payload: { brief: "spring sale" } });
});

test("approve --payload @file sends the file; plain text stays text", async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-payload-")), "brief.txt");
  fs.writeFileSync(file, "the spring sale brief");
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-evt": () => eventRun,
    "POST /v1/projects/blog-desk/runs/run-evt/approve": () => ({ ok: true, decision: "approve", steps: [1] }),
  });
  const r = await at(s.url, "approve", "run-evt", "--to", "blog-desk", "--yes", "--payload", `@${file}`);
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(s.seen.find((x) => x.method === "POST")!.body), { decision: "approve", payload: "the spring sale brief" });
});

test("approve --payload on a run with no wait: event step is refused, nothing posted", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-aaa": () => waitingRun,
  });
  const r = await at(s.url, "approve", "run-aaa", "--to", "blog-desk", "--yes", "--payload", "hi");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /no step of it is waiting on `wait: event`/);
  assert.equal(s.seen.filter((x) => x.method === "POST").length, 0);
});

test("reject --payload is refused before anything is sent", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-evt": () => eventRun,
  });
  const r = await at(s.url, "reject", "run-evt", "--to", "blog-desk", "--payload", "hi");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /cannot go with reject/);
  assert.equal(s.seen.filter((x) => x.method === "POST").length, 0);
});

test("a finished run has no gate, and says so instead of approving", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-ok": () => completedRun,
  });
  const r = await at(s.url, "approve", "run-ok", "--to", "blog-desk", "--yes");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /no step of it is waiting on a person/);
  assert.equal(s.seen.filter((x) => x.method === "POST").length, 0);
});

test("without --to the run's workspace is found, and a run in none of them says which door was tried", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/rank-desk/runs/run-ok": () => completedRun,
  });
  const found = await at(s.url, "report", "run-ok");
  assert.equal(found.code, 0, found.out);
  assert.match(found.out, /rank-desk/);

  const missing = await at(s.url, "report", "run-nope");
  s.close();
  assert.equal(missing.code, 1, missing.out);
  assert.match(missing.out, /no run "run-nope" in any project/);
});

// ------------------------------------------------------------------ runs

test("runs merges every workspace, newest first, with the summary underneath", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs": () => runsIn([failedRun]),
    "/v1/projects/rank-desk/runs": () => runsIn([completedRun]),
  });
  const r = await at(s.url, "runs");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /blog-desk/);
  assert.match(r.out, /rank-desk/);
  assert.match(r.out, /rankings/);
  assert.match(r.out, /1\/2/, "steps done over total");
  assert.match(r.out, /GOOD — 12 cases closed/);
  assert.match(r.out, /\$0\.10/, "the failed run's cost");
});

test("runs --status keeps only those, and says so when nothing matches", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs": () => runsIn([failedRun]),
    "/v1/projects/rank-desk/runs": () => runsIn([completedRun]),
  });
  const failed = await at(s.url, "runs", "--status", "failed");
  assert.equal(failed.code, 0, failed.out);
  assert.match(failed.out, /run-bad/);
  assert.doesNotMatch(failed.out, /run-ok/);

  const none = await at(s.url, "runs", "--status", "queued");
  s.close();
  assert.equal(none.code, 0, none.out);
  assert.match(none.out, /no runs matching status queued/);
});

test("runs --since drops what is older, and a bad span is refused before any call", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs": () => runsIn([failedRun]),
    "/v1/projects/rank-desk/runs": () => runsIn([completedRun]),
  });
  const old = await at(s.url, "runs", "--since", "1h");
  assert.equal(old.code, 0, old.out);
  assert.match(old.out, /no runs matching the last 1h/);

  const today = await at(s.url, "runs", "--since", "today");
  assert.equal(today.code, 0, today.out);
  assert.match(today.out, /no runs matching today/);

  const wide = await at(s.url, "runs", "--since", "52w");
  assert.match(wide.out, /run-ok/);

  const bad = await at(s.url, "runs", "--since", "yesterday");
  s.close();
  assert.equal(bad.code, 1, bad.out);
  assert.match(bad.out, /--since wants a span like 24h, 7d, 90m or today/);
});

test("runs --to asks one workspace and --limit caps the list", async () => {
  const s = await serve({
    "/v1/projects/blog-desk/runs": () => runsIn([failedRun, { ...completedRun, id: "run-two", startedAt: "2026-09-14T19:00:00.000Z" }]),
  });
  const r = await at(s.url, "runs", "--to", "blog-desk", "--limit", "1");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /run-bad/);
  assert.doesNotMatch(r.out, /run-two/);
  assert.ok(!s.seen.some((x) => x.url === "/v1/projects"), "--to asks for no workspace list");
});

test("a workspace that will not answer is named, and the rest still print", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs": () => failing(500, { error: "the box is mid-deploy" }),
    "/v1/projects/rank-desk/runs": () => runsIn([completedRun]),
  });
  const r = await at(s.url, "runs");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /run-ok/);
  assert.match(r.out, /blog-desk/);
  assert.match(r.out, /mid-deploy/);
});

// ---------------------------------------------------------------- report

test("report reads a completed run end to end: header, step, verify, files, links", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-ok": () => completedRun,
  });
  const r = await at(s.url, "report", "run-ok", "--to", "blog-desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /rankings/);
  assert.match(r.out, /blog-desk · completed/);
  assert.match(r.out, /9m/, "how long it took");
  assert.match(r.out, /\$0\.0434/);
  assert.match(r.out, /12,648 in \/ 1,381 out tokens/);
  assert.match(r.out, /g1 position-tracker/);
  assert.match(r.out, /verify: matches: GOOD\|BAD/);
  assert.match(r.out, /Two thousand keywords ranking\./);
  assert.match(r.out, /wrote  positions\.md, drop-cases\.md/);
  assert.match(r.out, /published  https:\/\/example\.test\/report/);
});

test("report on a failed run shows the error and the last events, and exits 1", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-bad": () => failedRun,
  });
  const r = await at(s.url, "report", "run-bad", "--to", "blog-desk");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /2 attempts/);
  assert.match(r.out, /verify `matches: GOOD\|BAD` → no match/);
  assert.match(r.out, /the ledger row had no run id/, "the last events are there");
  assert.match(r.out, /skipped/, "the step that never ran is still listed");
});

test("report on a parked run ends with what is still waiting, and how to release it", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-aaa": () => waitingRun,
  });
  const r = await at(s.url, "report", "run-aaa", "--to", "blog-desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /waiting on a person: Publish this draft to the site\?/);
  assert.match(r.out, /foldrun approve run-aaa --to blog-desk/);
});

test("report --json is the record itself, and nothing else", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-ok": () => completedRun,
  });
  const r = await at(s.url, "report", "run-ok", "--to", "blog-desk", "--json");
  s.close();
  assert.equal(r.code, 0, r.out);
  const parsed = JSON.parse(r.out.slice(r.out.indexOf("{")));
  assert.equal(parsed.id, "run-ok");
  assert.equal(parsed.steps.length, 1);
});

// --------------------------------------------------- from any folder shape

test("every one of them works from an account folder, a flat one, and nowhere in particular", async () => {
  const s = await serve({
    "/v1/approvals": () => ({ approvals: [] }),
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs": () => runsIn([failedRun]),
    "/v1/projects/rank-desk/runs": () => runsIn([completedRun]),
  });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-approvals-"));
  const account = path.join(home, "acme");
  await cli(["init", account, "--project", "blog-desk"]);
  const flat = path.join(home, "solo");
  await cli(["init", flat, "--flat"]);

  for (const cwd of [account, path.join(account, "projects", "blog-desk"), flat, os.tmpdir()]) {
    for (const command of [["approvals"], ["runs"]]) {
      const r = await cli([...command, "--url", s.url, "--token", "k"], { cwd });
      assert.equal(r.code, 0, `${command[0]} in ${cwd}: ${r.out}`);
    }
  }
  s.close();
});

test("without a platform they say which door to open, rather than failing at a fetch", async () => {
  const r = await cli(["approvals"]);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /`foldrun approvals` reads a running platform/);
});

test("approve --gate with --note is refused (an approved call carries no guidance); a typed \\t and a tab look different", async () => {
  const odd = { ...held, question: "run: cat 'a\\tb' 'a\tb'" };
  const s = await serve({ "/v1/projects": () => WORKSPACES, "/v1/approvals": () => ({ approvals: [], questions: [odd] }) });
  const r = await at(s.url, "approve", "run-live", "--to", "blog-desk", "--gate", "q_held1", "--note", "only staging", "--yes");
  const list = await at(s.url, "approvals");
  s.close();
  assert.notEqual(r.code, 0);
  assert.match(r.out, /--note does not reach the agent/);
  assert.equal(s.seen.filter((x) => x.method === "POST").length, 0);
  assert.match(list.out, /cat 'a\\\\tb' 'a\\tb'/);
});

test("the old --step is refused before anything is sent — never widened to every waiting gate", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-aaa": () => waitingRun,
    "POST /v1/projects/blog-desk/runs/run-aaa/approve": () => ({ ok: true, decision: "approve", steps: [1, 2] }),
  });
  const r = await at(s.url, "approve", "run-aaa", "--to", "blog-desk", "--yes", "--step", "2");
  s.close();
  assert.notEqual(r.code, 0, r.out);
  assert.match(r.out, /--step is now --at/);
  assert.equal(s.seen.filter((x) => x.method === "POST").length, 0);
});

test("message --at counts from 1 like approve: --at 2 sends the API's step 1", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-aaa": () => waitingRun,
    "POST /v1/projects/blog-desk/runs/run-aaa/message": () => ({ ok: true, step: 1, message: "m" }),
  });
  const r = await at(s.url, "message", "run-aaa", "look again", "--to", "blog-desk", "--at", "2");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(s.seen.find((x) => x.method === "POST")!.body), { text: "look again", step: 1 });
  assert.match(r.out, /agent 2/);
});

// ------------------------------------------------- API 2026-12-14: `agents`, `at`, and `all`

const twoPeople = {
  ...waitingRun,
  id: "run-two",
  steps: undefined,
  agents: [
    waitingRun.steps[0],
    { ...waitingRun.steps[2], agent: "editor", group: 2 },
    { ...waitingRun.steps[2], group: 2 },
  ],
};

test("two agents waiting on a person, none named: one call each, naming it — only what was shown and confirmed is decided", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-two": () => twoPeople,
    "POST /v1/projects/blog-desk/runs/run-two/approve": (b: string) => ({ ok: true, decision: "approve", at: [JSON.parse(b).step] }),
  });
  const r = await at(s.url, "approve", "run-two", "--to", "blog-desk", "--yes");
  s.close();
  assert.equal(r.code, 0, r.out);
  const posts: Record<string, unknown>[] = s.seen.filter((x) => x.method === "POST").map((x) => JSON.parse(x.body));
  assert.ok(posts.every((b) => b.all === undefined), "never `all`: it would decide whatever waits when it lands");
  assert.deepEqual(posts, [{ decision: "approve", step: 1 }, { decision: "approve", step: 2 }]);
  assert.match(r.out, /\(2 steps\)|2 steps/);
});

test("one of the confirmed agents is no longer waiting: it is said, and the other is still decided", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-two": () => twoPeople,
    "POST /v1/projects/blog-desk/runs/run-two/approve": (b: string) =>
      JSON.parse(b).step === 1 ? failing(409, { type: "error", error: { type: "invalid_request_error", message: "that agent is not waiting on a person" } }) : { ok: true, decision: "approve", at: [2] },
  });
  const r = await at(s.url, "approve", "run-two", "--to", "blog-desk", "--yes");
  s.close();
  assert.match(r.out, /step 2: .*not waiting on a person/);
  assert.equal(s.seen.filter((x) => x.method === "POST").length, 2);
  assert.equal(r.code, 1, "a partial answer is a failing exit");
});

const twoEvents = {
  ...eventRun,
  id: "run-evts",
  steps: undefined,
  agents: [eventRun.steps[0], eventRun.steps[1], { ...eventRun.steps[1], agent: "editor" }],
};

test("approve --payload with two agents on wait: event sends no `all` (the API refuses it beside a payload)", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-evts": () => twoEvents,
    "POST /v1/projects/blog-desk/runs/run-evts/approve": () => ({ ok: true, decision: "approve", at: [1, 2] }),
  });
  const r = await at(s.url, "approve", "run-evts", "--to", "blog-desk", "--yes", "--payload", "hi");
  s.close();
  assert.equal(r.code, 0, r.out);
  const body = JSON.parse(s.seen.find((x) => x.method === "POST")!.body);
  assert.equal(body.all, undefined);
  assert.equal(body.payload, "hi");
});

test("one agent shown and confirmed: it is named in the body, so another that parks meanwhile is not decided instead", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-aaa": () => waitingRun,
    "POST /v1/projects/blog-desk/runs/run-aaa/approve": () => ({ ok: true, decision: "approve", at: [2] }),
  });
  const r = await at(s.url, "approve", "run-aaa", "--to", "blog-desk", "--yes");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(s.seen.find((x) => x.method === "POST")!.body), { decision: "approve", step: 2 });
});

test("a refusal that is not 'no longer waiting' (a hook's veto, 403) stops there: the next confirmed agent is not sent", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-two": () => twoPeople,
    "POST /v1/projects/blog-desk/runs/run-two/approve": () => failing(403, { type: "error", error: { type: "permission_error", message: "an approval.before hook refused it" } }),
  });
  const r = await at(s.url, "approve", "run-two", "--to", "blog-desk", "--yes");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.equal(s.seen.filter((x) => x.method === "POST").length, 1, "stopped after the veto");
  assert.match(r.out, /not sent: step 3/);
});

// FOL-793: a gate's opening has an id; the CLI names it, so the decision
// reaches the opening it showed and never one that opened since.
const gatedRun = {
  ...waitingRun,
  steps: [
    ...waitingRun.steps.slice(0, 2),
    { ...waitingRun.steps[2], gate: { id: "sg-00000000000000a1", kind: "step", openedAt: "2026-09-16T01:05:00.000Z" } },
  ],
};

test("a gate with an id is decided by that id; --gate sg-… names it; a stale id is refused before anything is sent", async () => {
  const s = await serve({
    "/v1/projects": () => WORKSPACES,
    "/v1/projects/blog-desk/runs/run-aaa": () => gatedRun,
    "POST /v1/projects/blog-desk/runs/run-aaa/approve": () => ({ ok: true, decision: "approve", steps: [2] }),
  });
  let plain, named, stale, mixed;
  try {
    plain = await at(s.url, "approve", "run-aaa", "--to", "blog-desk", "--yes");
    named = await at(s.url, "reject", "run-aaa", "--to", "blog-desk", "--gate", "sg-00000000000000a1");
    stale = await at(s.url, "approve", "run-aaa", "--to", "blog-desk", "--yes", "--gate", "sg-00000000000000b2");
    mixed = await at(s.url, "approve", "run-aaa", "--to", "blog-desk", "--yes", "--gate", "sg-00000000000000a1", "--at", "3");
  } finally {
    s.close();
  }
  assert.equal(plain.code, 0, plain.out);
  assert.equal(named.code, 0, named.out);
  const posts = s.seen.filter((x) => x.method === "POST").map((x) => JSON.parse(x.body));
  assert.deepEqual(posts, [
    { decision: "approve", gate: "sg-00000000000000a1", step: 2 },
    { decision: "reject", gate: "sg-00000000000000a1", step: 2 },
  ]);
  assert.notEqual(stale.code, 0);
  assert.match(stale.out, /no agent of run-aaa is waiting under gate sg-00000000000000b2/);
  assert.notEqual(mixed.code, 0);
  assert.match(mixed.out, /--gate sg-… names one opening/);
});

test("approvals shows a gate's id", async () => {
  const s = await serve({
    "/v1/approvals": () => ({ approvals: [{ ...gate, gate: "sg-00000000000000a1" }], questions: [] }),
    "/v1/projects/blog-desk/runs/run-aaa": () => gatedRun,
  });
  let r;
  try {
    r = await at(s.url, "approvals");
  } finally {
    s.close();
  }
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /gate sg-00000000000000a1/);
});

// ---- FOL-794: agent.before hooks hold an agent's start (hg-…).

const HG = "hg-00000000000000a1";
const startHeld = (extra: object = {}) => ({
  id: "run-s", flow: "send", status: "awaiting-approval", startedAt: "2026-12-24T09:59:00.000Z", finishedAt: null,
  steps: [{ agent: "sender", group: 1, status: "awaiting-approval", attempts: 1, costUsd: null, events: [], result: null, instruction: "send it",
    gate: { id: HG, openedAt: "2026-12-24T10:00:00.000Z", kind: "hook", asks: [{ hook: "big-send", reason: "goes to 240 people", digest: "d" }] }, ...extra }],
});
const startRoutes = (run: object) => ({
  "/v1/projects": () => WORKSPACES,
  "/v1/projects/blog-desk/runs/run-s": () => run,
  "POST /v1/projects/blog-desk/runs/run-s/approve": () => ({ ok: true, decision: "approve", at: [0] }),
});

test("a start a hook holds: approvals says which hook and why, and approve and reject name its id", async () => {
  // One that waited on an event first is still a person's now.
  for (const run of [startHeld(), startHeld({ waitFor: "event" })]) {
    const s = await serve({ ...startRoutes(run), "/v1/approvals": () => ({ approvals: [{ project: "blog-desk", runId: "run-s", flow: "send", at: 0, agent: "sender", question: "big-send: goes to 240 people", asked: false, startedAt: run.startedAt, waitingSince: run.startedAt, gate: HG, hooks: [{ hook: "big-send", reason: "goes to 240 people" }] }] }) });
    try {
      const list = await at(s.url, "approvals");
      assert.equal(list.code, 0, list.out);
      assert.match(list.out, new RegExp(`not started, held by a hook · gate ${HG}`));
      assert.match(list.out, /big-send: goes to 240 people/);
      const unsure = await at(s.url, "approve", "run-s", "--to", "blog-desk", "--gate", HG);
      assert.notEqual(unsure.code, 0, "no terminal and no --yes sends nothing");
      assert.equal(s.seen.filter((x) => x.method === "POST").length, 0);
      for (const more of [["--gate", HG], []]) {
        const ok = await at(s.url, "approve", "run-s", "--to", "blog-desk", "--yes", "--note", "test list", ...more);
        assert.equal(ok.code, 0, ok.out);
        assert.match(ok.out, /held by hook big-send: goes to 240 people/);
        assert.deepEqual(JSON.parse(s.seen.at(-1)!.body), { decision: "approve", note: "test list", gate: HG, step: 0 });
      }
      const no = await at(s.url, "reject", "run-s", "--to", "blog-desk", "--gate", HG);
      assert.equal(no.code, 0, no.out);
      assert.equal(JSON.parse(s.seen.at(-1)!.body).gate, HG);
      const event = await at(s.url, "approve", "run-s", "--to", "blog-desk", "--yes", "--payload", "{}");
      assert.notEqual(event.code, 0, "no payload releases it");
    } finally {
      s.close();
    }
  }
});

test("foldrun run here: only typing approve starts it; no terminal, or approvers:, refuses it", async () => {
  const { answerStartGate } = await import("../src/commands.mjs");
  const go = async (io: { tty: boolean; ask?: (q: string) => Promise<string> }, approvers: string[] = [], fails = false) => {
    const sent: any[] = [];
    const lib = { loadFlow: () => ({ approvers }), decideApproval: async (...a: any[]) => { if (fails) throw new Error("already answered"); sent.push(a); } };
    return { said: await answerStartGate(startHeld(), lib, io), sent };
  };
  const typed = (text: string) => ({ tty: true, ask: async () => text });
  const yes = await go(typed(" Approve "));
  assert.equal(yes.said, "approved");
  assert.equal(yes.sent[0][2], "run-s");
  assert.equal(yes.sent[0][3].gate, HG);
  assert.equal(yes.sent[0][3].local, true);
  for (const word of ["", "y", "yes", "a"]) assert.equal((await go(typed(word))).sent[0][3].decision, "reject", word);
  assert.equal((await go({ tty: false })).sent[0][3].decision, "reject");
  assert.equal((await go(typed("approve"), ["ana@example.com"])).sent[0][3].decision, "reject");
  assert.equal((await go(typed("approve"), [], true)).said, "stuck");
});
