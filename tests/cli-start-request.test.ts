// A cloud start whose answer is lost must never start a second billable run (FOL-482). Every start carries a
// `request` id made before the first send; a lost answer is looked up by it (GET …/runs?request=), the same
// start is sent again with the same id, and what still cannot be known is said to be UNKNOWN — never "not started".
//
//   node --test tests/cli-start-request.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { at, serve, failing, raw } from "./fake-platform.ts";

process.env.FOLDRUN_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-start-"));
process.env.FOLDRUN_START_BACKOFF_MS = "0";
// A short budget unless a test asks for another (FOL-563): every resend and every lookup retry is inside it.
process.env.FOLDRUN_START_BUDGET_MS = "300";
const { startRun, StartUnknownError, runOfRequest, REQUEST_ID_SHAPE, HttpError, startCloudJobs, resolvePending, pendingStarts: rawStarts, pendingAdd: rawAdd, pendingDrop: rawDrop, lookupRequest, runCloudSub, accountKey } = await import("../src/commands.mjs");
const { credentialsDir } = await import("../src/credentials.mjs");
const { cloudStartedText } = await import("../src/code-cloud-jobs.mjs");

const RUN = "/v1/workspaces/desk/agents/coder/run";
const LIST = "/v1/workspaces/desk/runs";
const flags = { token: "k" };
// A pending record belongs to the account that made it (here: the key `flags` sends).
const mine = accountKey("", flags);
const pendingStarts = (dir: string, url: string, ws: string) => rawStarts(dir, url, ws, mine);
const pendingAdd = (dir: string, rec: any) => rawAdd(dir, { account: mine, ...rec });
const pendingDrop = (dir: string, id: string) => rawDrop(dir, id, mine);

type Act = "cut" | { status: number; body: unknown; headers?: Record<string, string>; delay?: number };
/** A platform that can cut a connection without answering: what a laptop going to sleep does to a start. */
async function platform(post: (n: number, body: any) => Act, list: (q: URLSearchParams) => Act = () => ({ status: 200, body: { runs: [{ id: "run-seen", request: "someone-elses-1" }] } })) {
  const posts: any[] = [];
  const heads: any[] = [];
  const lists: string[] = [];
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", () => {
      const [url, search] = (req.url ?? "").split("?");
      let act: Act;
      if (req.method === "POST" && url === RUN) {
        const body = JSON.parse(raw || "{}");
        posts.push(body);
        heads.push(req.headers);
        act = post(posts.length, body);
      } else if (req.method === "GET" && url === LIST) {
        lists.push(search ?? "");
        act = list(new URLSearchParams(search ?? ""));
      } else act = { status: 404, body: { error: "not found" } };
      if (act === "cut") return void req.socket.destroy();
      const answer = act;
      const send = () => {
        res.writeHead(answer.status, { "content-type": "application/json", ...(answer.headers ?? {}) });
        res.end(JSON.stringify(answer.body));
      };
      // `delay`: an answer that is slow to come (a lookup that uses up the budget, FOL-563).
      if (answer.delay) setTimeout(send, answer.delay);
      else send();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const url = `http://127.0.0.1:${(server.address() as any).port}`;
  return { url, posts, heads, lists, close: () => { server.closeAllConnections(); server.close(); } };
}

const ok = (runId: string, extra: object = {}): Act => ({ status: 200, body: { ok: true, runId, ...extra } });
const request = () => crypto.randomUUID();

test("a start sends its request id, and a retry after a cut answer sends the same one", async () => {
  const p = await platform((n) => (n === 1 ? "cut" : ok("run-1")));
  const id = request();
  const got = await startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id });
  p.close();
  assert.equal(got.runId, "run-1");
  assert.equal(p.posts.length, 2, "cut once, sent again");
  assert.equal(p.posts[0].request, id);
  assert.equal(p.posts[1].request, id, "the same id on the retry — the platform answers a repeat with the first run");
  assert.match(p.posts[0].request, REQUEST_ID_SHAPE);
  assert.equal(p.posts[0].task, "x");
  assert.equal(p.lists.length, 1, "it asked for the run by its id before sending again");
  assert.equal(new URLSearchParams(p.lists[0]).get("request"), id);
});

test("a cut answer followed by a lookup that finds the run goes on with that run — no second POST", async () => {
  const id = request();
  const p = await platform(() => "cut", (q) => ({ status: 200, body: { runs: q.get("request") === id ? [{ id: "run-found", request: id, status: "running" }] : [] } }));
  const got = await startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id });
  p.close();
  assert.equal(got.runId, "run-found");
  assert.equal(got.recovered, true);
  assert.equal(p.posts.length, 1, "nothing that could start a second run was sent");
});

test("a lookup on a platform that ignores the filter never picks another request's run", async () => {
  const id = request();
  const rows = { runs: [{ id: "run-other", request: "someone-elses-1" }, { id: "run-other-2" }] };
  assert.equal(await runOfRequest("http://127.0.0.1:1", flags, "desk", id), null, "unreachable is null, not a throw");
  const p = await platform(() => "cut", () => ({ status: 200, body: rows }));
  assert.equal(await runOfRequest(p.url, flags, "desk", id), null);
  p.close();
  // A platform too old to know ?request= lists every run, with no `request` on its rows: a project with one run
  // must not have that run mistaken for this start (prod before the API ships there).
  const old = await platform(() => "cut", () => ({ status: 200, body: { runs: [{ id: "run-lone", status: "succeeded" }] } }));
  assert.equal(await runOfRequest(old.url, flags, "desk", id), null, "a lone row without a request is not this start");
  old.close();
});

test("a lost answer that nothing can look up ends UNKNOWN, with the command that finds the run — not 'not started'", async () => {
  const p = await platform(() => "cut", () => ({ status: 500, body: { error: "down" } }));
  const id = request();
  await assert.rejects(startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id }), (err: any) => {
    assert.ok(err instanceof StartUnknownError);
    assert.match(err.message, /UNKNOWN/);
    assert.ok(err.message.includes(`foldrun runs --request ${id} --to desk`), err.message);
    assert.doesNotMatch(err.message, /not started/i);
    return true;
  });
  p.close();
  // A platform that has not shown it keeps request ids (its list could not be read) is never sent the start
  // again: its own key record may already be gone (FOL-482 round 4).
  assert.equal(p.posts.length, 1, "one send, no resend to a platform that may have forgotten it");
  assert.ok(p.posts.every((b) => b.request === id));
});

test("409 request_reused and 410 request_run_gone are shown clearly, and nothing is sent again", async () => {
  const id = request();
  const reused = await platform(() => ({ status: 409, body: { type: "error", error: { type: "conflict", message: "request id used", code: "request_reused", runId: "run-old" } } }));
  await assert.rejects(startRun(reused.url, flags, "desk", "coder", { task: "x" }, { request: id }), (err: any) => {
    assert.ok(err instanceof HttpError);
    assert.equal(err.status, 409);
    assert.match(err.message, /already used for a different agent, conversation, test mode or customer \(it started run run-old\) — nothing was started/);
    return true;
  });
  assert.equal(reused.posts.length, 1);
  reused.close();
  // The code and runId at the top level are accepted too.
  const top = await platform(() => ({ status: 409, body: { error: "x", code: "request_reused", runId: "run-top" } }));
  await assert.rejects(startRun(top.url, flags, "desk", "coder", { task: "x" }, { request: id }), /run-top\) — nothing was started/);
  top.close();
  const gone = await platform(() => ({ status: 410, body: { type: "error", error: { type: "gone", message: "gone", code: "request_run_gone", runId: "run-del" } } }));
  await assert.rejects(startRun(gone.url, flags, "desk", "coder", { task: "x" }, { request: id }), /the run this request started \(run-del\) was started and has since been deleted/);
  assert.equal(gone.posts.length, 1);
  gone.close();
});

test("409 request_pending waits for Retry-After and sends the same request again", async () => {
  const p = await platform((n) => (n === 1 ? { status: 409, headers: { "retry-after": "0" }, body: { type: "error", error: { type: "conflict", message: "still being taken", code: "request_pending" } } } : ok("run-p", { replayed: true })));
  const id = request();
  const got = await startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id });
  p.close();
  assert.equal(got.runId, "run-p");
  assert.deepEqual(p.posts.map((b) => b.request), [id, id]);
});

test("a refusal (4xx) is final: one send, no lookup, no retry", async () => {
  const p = await platform(() => ({ status: 402, body: { error: "no credit" } }));
  await assert.rejects(startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: request() }), /no credit/);
  assert.equal(p.posts.length, 1);
  assert.equal(p.lists.length, 0);
  p.close();
});

test("the batch path: a start that cannot be known says UNKNOWN, never 'Not started'; a refusal still says not started", async () => {
  const tasks: string[] = [];
  const p = await platform((_n, b) => { tasks.push(b.task); return b.task === "refused" ? { status: 402, body: { error: "no credit" } } : "cut"; }, () => ({ status: 500, body: { error: "down" } }));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-batch-"));
  const s = { url: p.url, flags, ws: "desk", dir, agent: "coder" };
  const pool: any = { jobs: [], results: [], next: 1, nudged: false, wake: new Set(), stopped: new Set(), unsure: false, unsureSaid: false };
  const said: string[] = [];
  const h: any = { pool, asked: false, at: { turn: 1, tid: null, context: "c" }, say: (f: () => void) => f(), approveApply: async () => false, changed: () => {}, approveUpload: async () => false };
  const log = console.log;
  console.log = (...a: unknown[]) => void said.push(a.join(" "));
  let answer: any;
  try {
    answer = await startCloudJobs(s, { folder: false, tasks: ["lost one", "refused"], agent: "coder", description: "" }, new AbortController().signal, h);
  } finally {
    console.log = log;
    p.close();
  }
  assert.match(answer.text, /Whether these started is UNKNOWN \(1\)[\s\S]*#1 — lost one: whether the run started is UNKNOWN[\s\S]*foldrun runs --request /);
  assert.match(answer.text, /Not started \(1\):\n#2 — refused: no credit/);
  assert.doesNotMatch(answer.text, /Not started[^\n]*\n#1 /, "the lost one is not listed as not started");
  assert.ok(said.some((l) => /cloud run #1/.test(l) && /start UNKNOWN/.test(l)), said.join("\n"));
  assert.ok(said.some((l) => /cloud run #2/.test(l) && /not started: no credit/.test(l)));
  assert.equal(pool.unsure, true);
  // One id per job, the same on every send of it.
  const ids = new Map<string, Set<string>>();
  for (const b of p.posts) ids.set(b.task, (ids.get(b.task) ?? new Set()).add(b.request));
  assert.equal(ids.get("lost one")!.size, 1, "the same id on every retry");
  assert.notEqual([...ids.get("lost one")!][0], [...ids.get("refused")!][0], "each job has its own id");
});

test("cloudStartedText keeps an unknown start apart from one that was not started", () => {
  const text = cloudStartedText({
    started: [],
    refused: [{ n: 1, task: "a", why: "no credit" }, { n: 2, task: "b", why: "whether the run started is UNKNOWN (cut)", unknown: true }],
    unsure: true, room: "", folder: false, running: 0, ws: "desk",
  });
  assert.match(text, /Not started \(1\):\n#1 — a: no credit/);
  assert.match(text, /Whether these started is UNKNOWN \(1\) — do not start them again[^\n]*\n#2 — b/);
});

test("foldrun runs --request <id> asks the platform for exactly that id, and says so in --help", async () => {
  const id = request();
  const s = await serve({
    "/v1/workspaces/desk/runs": (_b, q) => ({ runs: q.get("request") === id ? [{ id: "run-r1", flow: "adhoc:coder", status: "completed", request: id, startedAt: "2026-11-29T01:00:00.000Z", steps: [] }] : [] }),
  });
  const r = await at(s.url, "runs", "--request", id, "--to", "desk", "--json");
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(r.out.slice(r.out.indexOf("{"))).runs.map((x: any) => x.id), ["run-r1"]);
  const asked = s.seen.filter((x) => x.url.endsWith("/runs"));
  assert.equal(asked[0].query.get("request"), id, "passed as ?request=");
  const none = await at(s.url, "runs", "--request", "no-such-start-1", "--to", "desk", "--json");
  assert.deepEqual(JSON.parse(none.out.slice(none.out.indexOf("{"))).runs, []);
  const bad = await at(s.url, "runs", "--request", "x", "--to", "desk");
  assert.notEqual(bad.code, 0);
  assert.match(bad.out, /--request takes the request id/);
  s.close();
  const help = await at(s.url, "help");
  assert.match(help.out, /--request <id>/);
});


// ---------------------------------------------------------------- round 2 (Codex review)

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-pend-"));
const noisy = async <T>(f: () => Promise<T>): Promise<[T | undefined, string[], unknown]> => {
  const said: string[] = [];
  const log = console.log;
  console.log = (...a: unknown[]) => void said.push(a.join(" "));
  try {
    return [await f(), said, undefined];
  } catch (e) {
    return [undefined, said, e];
  } finally {
    console.log = log;
  }
};

test("1. every send of one start carries the request id as its idempotency-key (a platform older than FOL-482 dedups by that alone)", async () => {
  const p = await platform((n) => (n === 1 ? "cut" : ok("run-1")));
  const id = request();
  await startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id });
  p.close();
  assert.equal(p.heads.length, 2);
  assert.equal(p.heads[0]["idempotency-key"], id);
  assert.equal(p.heads[1]["idempotency-key"], id);
});

test("2. a refusal after a send whose answer was lost ends UNKNOWN, and keeps the id", async () => {
  for (const status of [401, 402, 403]) {
    const dir = folder();
    const p = await platform((n) => (n === 1 ? "cut" : { status, body: { error: "refused" } }));
    const id = request();
    await assert.rejects(startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id, keep: { dir } }), (err: any) => {
      assert.ok(err instanceof StartUnknownError, `${status}: ${err}`);
      assert.ok(err.message.includes(`foldrun runs --request ${id} --to desk`));
      return true;
    });
    assert.deepEqual(pendingStarts(dir, p.url, "desk").map((x) => x.request), [id], "the pending id is kept");
    p.close();
  }
  // Without an earlier lost answer the same refusal is final and clears the record.
  const dir = folder();
  const q = await platform(() => ({ status: 402, body: { error: "no credit" } }));
  await assert.rejects(startRun(q.url, flags, "desk", "coder", { task: "x" }, { request: request(), keep: { dir } }), (err: any) => err instanceof HttpError);
  assert.deepEqual(pendingStarts(dir, q.url, "desk"), []);
  q.close();
});

test("2. 410 request_run_gone says the run was started and deleted — never 'not started'; in a batch it is not under 'Not started'", async () => {
  const gone = { status: 410, body: { type: "error", error: { type: "gone", message: "gone", code: "request_run_gone", runId: "run-del" } } } as const;
  const p = await platform(() => gone);
  await assert.rejects(startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: request() }), (err: any) => {
    assert.equal(err.startedThenDeleted, true);
    assert.match(err.message, /was started and has since been deleted/);
    assert.doesNotMatch(err.message, /nothing was started/);
    return true;
  });
  p.close();
  const text = cloudStartedText({ started: [], refused: [{ n: 1, task: "a", why: "run-del was started and has since been deleted", gone: true }], unsure: false, room: "", folder: false, running: 0, ws: "desk" });
  assert.doesNotMatch(text, /Not started/);
  assert.match(text, /Started, and since deleted \(1\)/);
  // the batch path
  const b = await platform(() => gone);
  const dir = folder();
  const pool: any = { jobs: [], results: [], next: 1, nudged: false, wake: new Set(), stopped: new Set(), unsure: false, unsureSaid: false };
  const h: any = { pool, asked: false, at: { turn: 1, tid: null, context: "c" }, say: (f: () => void) => f(), approveApply: async () => false, changed: () => {}, approveUpload: async () => false };
  const [answer] = await noisy(() => startCloudJobs({ url: b.url, flags, ws: "desk", dir, agent: "coder" }, { folder: false, tasks: ["t"], agent: "coder", description: "" }, new AbortController().signal, h));
  b.close();
  assert.doesNotMatch(answer!.text, /Not started/);
  assert.match(answer!.text, /since deleted/);
});

test("3. a pending id survives a lookup that cannot be answered, and is cleared only when its run is found", async () => {
  const dir = folder();
  const id = request();
  const down = await platform(() => "cut", () => ({ status: 500, body: { error: "down" } }));
  await assert.rejects(startRun(down.url, flags, "desk", "coder", { task: "x" }, { request: id, keep: { dir } }), StartUnknownError);
  const s: any = { url: down.url, flags, ws: "desk", dir, agent: "coder" };
  const [r1, said1] = await noisy(() => resolvePending(s, "follow"));
  assert.deepEqual(r1!.unresolved, [id]);
  assert.deepEqual(pendingStarts(dir, down.url, "desk").map((x) => x.request), [id], "unreachable lookup keeps it");
  assert.ok(said1.some((l) => l.includes(`--request ${id}`)), said1.join("\n"));
  down.close();
  // "none" for a recent start also keeps it: the start is not known not to have happened.
  const none = await platform(() => "cut", () => ({ status: 200, body: { runs: [] } }));
  const s2 = { ...s, url: none.url };
  pendingAdd(dir, { request: id, ws: "desk", url: none.url, agent: "coder", at: new Date().toISOString() });
  const [r2] = await noisy(() => resolvePending(s2, "note"));
  assert.deepEqual(r2!.unresolved, [id]);
  assert.equal(pendingStarts(dir, none.url, "desk").length, 1);
  none.close();
  // Found, and finished: reported, then cleared.
  const hit = await platform(() => "cut", () => ({ status: 200, body: { runs: [{ id: "run-f", request: id, status: "completed" }] } }));
  pendingAdd(dir, { request: id, ws: "desk", url: hit.url, agent: "coder", at: new Date().toISOString() });
  const s3 = { ...s, url: hit.url };
  const [r3] = await noisy(() => resolvePending(s3, "note"));
  hit.close();
  assert.equal(r3!.found.length + r3!.unresolved.length, 1);
  // The run itself cannot be read on this fake (404): the id is still cleared, the run was found.
  assert.deepEqual(r3!.found, ["run-f"]);
  assert.equal(pendingStarts(dir, hit.url, "desk").length, 0);
});

test("3. a recovered start of this conversation marks it as having read outside content, found or not (FOL-461)", async () => {
  const dir = folder();
  const down = await platform(() => "cut", () => ({ status: 500, body: { error: "down" } }));
  try {
    pendingAdd(dir, { request: request(), ws: "desk", url: down.url, agent: "coder", at: new Date().toISOString(), context: "code-other" });
    const other: any = { url: down.url, flags, ws: "desk", dir, agent: "coder", context: "code-this" };
    await noisy(() => resolvePending(other, "note"));
    assert.notEqual(other.outsideSeen, true, "another conversation's start says nothing of this one");
    pendingAdd(dir, { request: request(), ws: "desk", url: down.url, agent: "coder", at: new Date().toISOString(), context: "code-this" });
    const mine: any = { ...other, outsideSeen: undefined };
    const [r] = await noisy(() => resolvePending(mine, "note"));
    assert.equal(r!.unresolved.length, 2, "neither could be looked up");
    assert.equal(mine.outsideSeen, true, "its own may have run: marked");
  } finally {
    down.close();
  }
});

test("3. a found start marks its own conversation's saved state before its record goes, whichever is open; a failed save keeps the record (FOL-461)", async () => {
  const dir = folder();
  const file = path.join(credentialsDir(), "code-sessions.json");
  const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  const id = request();
  const hit = await platform(() => "cut", () => ({ status: 200, body: { runs: [{ id: "run-x", request: id, status: "completed" }] } }));
  try {
    // The folder's saved conversation is code-saved, clean; another conversation is open now.
    fs.mkdirSync(credentialsDir(), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ [path.resolve(dir)]: { context: "code-saved", ws: "desk", outsideSeen: false, at: new Date().toISOString() } }));
    pendingAdd(dir, { request: id, ws: "desk", url: hit.url, agent: "coder", at: new Date().toISOString(), context: "code-saved" });
    const open: any = { url: hit.url, flags, ws: "desk", dir, agent: "coder", context: "code-open" };
    const [r] = await noisy(() => resolvePending(open, "note"));
    assert.deepEqual(r!.found, ["run-x"]);
    assert.notEqual(open.outsideSeen, true, "the open conversation is not the one that ran");
    assert.equal(pendingStarts(dir, hit.url, "desk").length, 0, "found: the record goes");
    // A second restart: the record is gone, the saved conversation still says it read outside content.
    assert.equal(JSON.parse(fs.readFileSync(file, "utf8"))[path.resolve(dir)].outsideSeen, true);

    // The mark cannot be written: the record stays, so the next start finds it again.
    const id2 = request();
    const hit2 = await platform(() => "cut", () => ({ status: 200, body: { runs: [{ id: "run-y", request: id2, status: "completed" }] } }));
    fs.writeFileSync(file, JSON.stringify({ [path.resolve(dir)]: { context: "code-saved2", ws: "desk", outsideSeen: false, at: new Date().toISOString() } }));
    pendingAdd(dir, { request: id2, ws: "desk", url: hit2.url, agent: "coder", at: new Date().toISOString(), context: "code-saved2" });
    fs.chmodSync(credentialsDir(), 0o500);
    try {
      await noisy(() => resolvePending({ ...open, url: hit2.url }, "note"));
    } finally {
      fs.chmodSync(credentialsDir(), 0o700);
      hit2.close();
    }
    assert.deepEqual(pendingStarts(dir, hit2.url, "desk").map((x) => x.request), [id2], "not marked: not dropped");
  } finally {
    hit.close();
    if (before === null) fs.rmSync(file, { force: true });
    else fs.writeFileSync(file, before);
  }
});

test("3. a saved-conversations file that cannot be read is no answer: the record stays; the live start's own answer marks before it drops (FOL-461, Codex round 31 #5)", async () => {
  const dir = folder();
  const file = path.join(credentialsDir(), "code-sessions.json");
  const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  fs.mkdirSync(credentialsDir(), { recursive: true });
  try {
    // Recovery, the file damaged: {} would have read as "nothing to mark".
    const id = request();
    const hit = await platform(() => "cut", () => ({ status: 200, body: { runs: [{ id: "run-z", request: id, status: "completed" }] } }));
    fs.writeFileSync(file, "{ not json");
    pendingAdd(dir, { request: id, ws: "desk", url: hit.url, agent: "coder", at: new Date().toISOString(), context: "code-dmg" });
    try {
      await noisy(() => resolvePending({ url: hit.url, flags, ws: "desk", dir, agent: "coder", context: "code-open" }, "note"));
    } finally {
      hit.close();
    }
    assert.deepEqual(pendingStarts(dir, hit.url, "desk").map((x) => x.request), [id], "unreadable: not dropped");
    assert.equal(fs.readFileSync(file, "utf8"), "{ not json", "and not overwritten");
    // The start itself: the platform names its run, so the conversation's saved state is marked before the record goes.
    fs.writeFileSync(file, JSON.stringify({ [path.resolve(dir)]: { context: "code-live", ws: "desk", outsideSeen: false, at: new Date().toISOString() } }));
    const p = await platform(() => ok("run-2"));
    const id2 = request();
    await startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id2, keep: { dir, context: "code-live" } });
    assert.deepEqual(pendingStarts(dir, p.url, "desk"), [], "answered: dropped");
    assert.equal(JSON.parse(fs.readFileSync(file, "utf8"))[path.resolve(dir)].outsideSeen, true, "after it was marked");
    // Answered, but the mark cannot be written: the record stays for the next start to find.
    fs.writeFileSync(file, "[]");
    const id3 = request();
    await startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id3, keep: { dir, context: "code-live" } });
    p.close();
    assert.deepEqual(pendingStarts(dir, p.url, "desk").map((x) => x.request), [id3], "not marked: kept");
  } finally {
    if (before === null) fs.rmSync(file, { force: true });
    else fs.writeFileSync(file, before);
  }
});

test("a 410 request_run_gone marks the live conversation as having read outside content; a refusal does not (FOL-461, Codex round 32 #5)", async () => {
  const { startMayHaveRun } = await import("../src/commands.mjs");
  const p = await platform(() => ({ status: 410, body: { error: { code: "request_run_gone", message: "gone", runId: "run-9" } } }));
  let thrown: unknown;
  try {
    await startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: request() });
  } catch (err) {
    thrown = err;
  }
  p.close();
  assert.equal((thrown as any)?.startedThenDeleted, true);
  assert.equal(startMayHaveRun(thrown), true, "it ran: the live session is marked");
  assert.equal(startMayHaveRun(new HttpError("refused", 403, {})), false, "a refusal: nothing ran");
  assert.equal(startMayHaveRun(new HttpError("down", 503, {})), true, "a 5xx may have started it");
  assert.equal(startMayHaveRun(new Error("socket hang up")), true);
});

test("3. several pending starts are kept side by side; a second start never overwrites the first", async () => {
  const dir = folder();
  const p = await platform(() => "cut", () => ({ status: 500, body: { error: "down" } }));
  const a = request();
  const b = request();
  await assert.rejects(startRun(p.url, flags, "desk", "coder", { task: "1" }, { request: a, keep: { dir } }), StartUnknownError);
  await assert.rejects(startRun(p.url, flags, "desk", "coder", { task: "2" }, { request: b, keep: { dir } }), StartUnknownError);
  p.close();
  assert.deepEqual(pendingStarts(dir, p.url, "desk").map((x) => x.request).sort(), [a, b].sort());
});

test("4. the id is on disk BEFORE the first send, and cleared on a validated run id", async () => {
  const dir = folder();
  let atSend: string[] = [];
  let url = "";
  const p = await platform(() => {
    atSend = pendingStarts(dir, url, "desk").map((x) => x.request);
    return ok("run-1");
  });
  url = p.url;
  const id = request();
  await startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id, keep: { dir } });
  p.close();
  assert.deepEqual(atSend, [id], "written before the POST was answered");
  assert.deepEqual(pendingStarts(dir, p.url, "desk"), [], "cleared once the run id is known");
});

test("4. a batch job and a cloud sub-agent are recorded before sending, and kept when their start is UNKNOWN", async () => {
  const dir = folder();
  let url = "";
  let during: string[] = [];
  const p = await platform(() => {
    during = pendingStarts(dir, url, "desk").map((x) => x.request);
    return "cut";
  }, () => ({ status: 500, body: { error: "down" } }));
  url = p.url;
  const pool: any = { jobs: [], results: [], next: 1, nudged: false, wake: new Set(), stopped: new Set(), unsure: false, unsureSaid: false };
  const h: any = { pool, asked: false, at: { turn: 1, tid: null, context: "c" }, say: (f: () => void) => f(), approveApply: async () => false, changed: () => {}, approveUpload: async () => false };
  const [answer] = await noisy(() => startCloudJobs({ url: p.url, flags, ws: "desk", dir, agent: "coder" }, { folder: false, tasks: ["a", "b"], agent: "coder", description: "" }, new AbortController().signal, h));
  p.close();
  assert.ok(during.length >= 1, "a record existed while the first send was in flight");
  const kept = pendingStarts(dir, p.url, "desk").map((x) => x.request);
  assert.equal(kept.length, 2, "both unknown starts keep their ids");
  for (const r of kept) assert.ok(answer!.text.includes(r));
});

test("4. when the pending record cannot be written, the start still goes once, with a warning naming the find command", async () => {
  const dir = folder();
  const file = path.join(credentialsDir(), "code-pending-starts");
  fs.rmSync(file, { recursive: true, force: true });
  fs.writeFileSync(file, "x"); // a file where the directory must go: the write fails
  const p = await platform(() => ok("run-1"));
  const id = request();
  const said: string[] = [];
  const err = console.error;
  console.error = (...a: unknown[]) => void said.push(a.join(" "));
  try {
    const got = await startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id, keep: { dir } });
    assert.equal(got.runId, "run-1");
  } finally {
    console.error = err;
    fs.rmSync(file, { recursive: true, force: true });
    p.close();
  }
  assert.equal(p.posts.length, 1, "one send: a read-only home must not stop koder working");
  assert.ok(said.join("\n").includes(`foldrun runs --request ${id} --to desk`), said.join("\n"));
});

test("5. Ctrl-C during recovery sends no new POST, but the lookup still runs", async () => {
  const stop = new AbortController();
  const p = await platform(() => {
    stop.abort();
    return "cut";
  });
  const id = request();
  await assert.rejects(startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id, stopBefore: stop.signal }), StartUnknownError);
  p.close();
  assert.equal(p.posts.length, 1, "no send after the stop");
  assert.ok(p.lists.length >= 1, "a start that may have gone through is still looked up");
});

test("5. a batch cancelled with an UNKNOWN sibling lists its request id and the command", async () => {
  const stop = new AbortController();
  const dir = folder();
  const p = await platform(() => {
    stop.abort();
    return "cut";
  }, () => ({ status: 500, body: { error: "down" } }));
  const pool: any = { jobs: [], results: [], next: 1, nudged: false, wake: new Set(), stopped: new Set(), unsure: false, unsureSaid: false };
  const h: any = { pool, asked: false, at: { turn: 1, tid: null, context: "c" }, say: (f: () => void) => f(), approveApply: async () => false, changed: () => {}, approveUpload: async () => false };
  const [answer] = await noisy(() => startCloudJobs({ url: p.url, flags, ws: "desk", dir, agent: "coder" }, { folder: false, tasks: ["a"], agent: "coder", description: "" }, stop.signal, h));
  p.close();
  const id = p.posts[0].request;
  assert.match(answer!.text, /Stopped by the person/);
  assert.ok(answer!.text.includes(`foldrun runs --request ${id} --to desk`), answer!.text);
});

test("6. a 2xx that names no valid run id is a lost answer: looked up, sent again with the same id, else UNKNOWN — and the id is kept", async () => {
  for (const bad of [{ status: 200, body: {} }, { status: 200, body: { ok: true, runId: 42 } }, { status: 200, body: { runId: "bad id!" } }] as const) {
    const dir = folder();
    const p = await platform((n) => (n === 1 ? bad : ok("run-2")));
    const id = request();
    const got = await startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id, keep: { dir } });
    assert.equal(got.runId, "run-2");
    assert.deepEqual(p.posts.map((b) => b.request), [id, id]);
    assert.ok(p.lists.length >= 1, "looked up before the resend");
    assert.deepEqual(pendingStarts(dir, p.url, "desk"), []);
    p.close();
  }
  const dir = folder();
  const html = http.createServer((_q, res) => { res.writeHead(200, { "content-type": "text/html" }); res.end("<html>hi</html>"); });
  await new Promise<void>((r) => html.listen(0, "127.0.0.1", () => r()));
  const url = `http://127.0.0.1:${(html.address() as any).port}`;
  const id = request();
  await assert.rejects(startRun(url, flags, "desk", "coder", { task: "x" }, { request: id, keep: { dir } }), StartUnknownError);
  assert.deepEqual(pendingStarts(dir, url, "desk").map((x) => x.request), [id], "an invalid 2xx never clears the id");
  html.closeAllConnections();
  html.close();
});

test("7. the platform's API-version refusal is final: one send, no lookup, not UNKNOWN", async () => {
  const dir = folder();
  const p = await platform(() => ({ status: 400, body: { error: "unknown API version 2099-01-01; this server knows 2026-01-01, 2026-06-01", code: "unknown_api_version" } }));
  await assert.rejects(startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: request(), keep: { dir } }), (err: any) => {
    assert.ok(!(err instanceof StartUnknownError), err.message);
    assert.match(err.message, /API|update/);
    return true;
  });
  assert.equal(p.posts.length, 1);
  assert.equal(p.lists.length, 0);
  assert.deepEqual(pendingStarts(dir, p.url, "desk"), [], "nothing started, nothing to find");
  p.close();
});


// ---------------------------------------------------------------- round 3 (Codex review)

/** Date.now moved forward for the duration of f, from a handler that runs during the first send. */
const realNow = Date.now;
const skip = (ms: number) => { const base = realNow(); Date.now = () => realNow() + ms; return base; };

test("R4-1. a platform that has not shown it knows `request` is never sent the same start again: UNKNOWN at once, whatever the time", async () => {
  const id = request();
  const p = await platform(() => "cut", () => ({ status: 200, body: { runs: [] } }));
  try {
    await assert.rejects(startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id }), (err: any) => {
      assert.ok(err instanceof StartUnknownError);
      assert.ok(err.message.includes(`foldrun runs --request ${id} --to desk`));
      return true;
    });
  } finally {
    p.close();
  }
  assert.equal(p.posts.length, 1, "no resend: its header-key record may be gone in 120 s");
  assert.ok(p.lists.length >= 1, "it still looked the start up");
  // A platform that has shown it knows `request` (a list row carrying one) may be sent to again.
  const q = await platform((n) => (n === 1 ? "cut" : ok("run-2")), () => ({ status: 200, body: { runs: [{ id: "run-z", request: "someone-elses-1" }] } }));
  const got = await startRun(q.url, flags, "desk", "coder", { task: "x" }, { request: request() });
  q.close();
  assert.equal(got.runId, "run-2");
  assert.equal(q.posts.length, 2);
});

test("R4-2. proof of support is not proof of retention: a request-aware platform is not sent the same id after 20 hours", async () => {
  const id = request();
  const p = await platform(() => { skip(21 * 3_600_000); return "cut"; });
  try {
    await assert.rejects(startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id }), (err: any) => {
      assert.ok(err instanceof StartUnknownError);
      assert.ok(err.message.includes(`foldrun runs --request ${id} --to desk`));
      return true;
    });
  } finally {
    Date.now = realNow;
    p.close();
  }
  assert.equal(p.posts.length, 1, "no POST after 20 hours: a one-day retention may have pruned the record");
  // Within the 20 hours it is resent (with a budget that has not run out either — FOL-563).
  const q = await platform((n) => { if (n === 1) skip(19 * 3_600_000); return n === 1 ? "cut" : ok("run-2"); });
  try {
    assert.equal((await withEnv({ FOLDRUN_START_BUDGET_MS: String(21 * 3_600_000) }, () => startRun(q.url, flags, "desk", "coder", { task: "x" }, { request: request() }))).runId, "run-2");
  } finally {
    Date.now = realNow;
    q.close();
  }
});

test("R4-3. a pending record belongs to the account that made it: another account neither sees, resolves, drops nor clears it", async () => {
  const dir = folder();
  const id = request();
  const modern = await platform(() => "cut", () => ({ status: 200, body: { runs: [] } }));
  const old = new Date(Date.now() - 30 * 86_400_000).toISOString();
  rawAdd(dir, { request: id, ws: "desk", url: modern.url, agent: "coder", at: old, account: "account:someone-else" });
  assert.equal(rawStarts(dir, modern.url, "desk", mine).length, 0, "not listed for me");
  assert.equal(rawStarts(dir, modern.url, "desk", "account:someone-else").length, 1);
  const [r, said] = await noisy(() => resolvePending({ url: modern.url, flags, ws: "desk", dir, agent: "coder" }, "ask"));
  assert.deepEqual(r, { found: [], unresolved: [] }, "nothing of theirs is mine to resolve");
  assert.equal(said.length, 0, said.join("\n"));
  assert.equal(modern.lists.length, 0, "never looked up");
  rawDrop(dir, id, mine);
  assert.equal(rawStarts(dir, modern.url, "desk", "account:someone-else").length, 1, "my drop does not clear theirs");
  // and a start of mine that is cleared leaves theirs alone
  const ok1 = await platform(() => ok("run-1"));
  rawAdd(dir, { request: id + "-b", ws: "desk", url: ok1.url, agent: "coder", at: old, account: "account:someone-else" });
  await startRun(ok1.url, flags, "desk", "coder", { task: "x" }, { request: request(), keep: { dir } });
  ok1.close();
  assert.equal(rawStarts(dir, ok1.url, "desk", "account:someone-else").length, 1);
  modern.close();
  // two keys are two accounts
  assert.notEqual(accountKey("", { token: "a" }), accountKey("", { token: "b" }));
});

test("R4-4. foldrun runs --request: rows without `request`, or a failed lookup, is UNKNOWN and non-zero — never 'no runs'", async () => {
  const id = request();
  const blind = await serve({ "/v1/workspaces/desk/runs": () => ({ runs: [{ id: "run-lone", flow: "adhoc:coder", status: "completed", startedAt: "2026-11-29T01:00:00.000Z", steps: [] }] }) });
  const t = await at(blind.url, "runs", "--request", id, "--to", "desk");
  assert.notEqual(t.code, 0, t.out);
  assert.match(t.out, /cannot answer by request id/);
  assert.match(t.out, /foldrun runs --to desk/);
  assert.doesNotMatch(t.out, /no runs/);
  const j = await at(blind.url, "runs", "--request", id, "--to", "desk", "--json");
  assert.notEqual(j.code, 0);
  const o = JSON.parse(j.out.slice(j.out.indexOf("{"), j.out.lastIndexOf("}") + 1));
  assert.deepEqual([o.runs, o.request, o.known], [[], id, false]);
  blind.close();
  const down = await serve({ "/v1/workspaces/desk/runs": () => failing(500, { error: "down" }) });
  const d = await at(down.url, "runs", "--request", id, "--to", "desk");
  assert.notEqual(d.code, 0, d.out);
  const dj = await at(down.url, "runs", "--request", id, "--to", "desk", "--json");
  assert.notEqual(dj.code, 0);
  assert.equal(JSON.parse(dj.out.slice(dj.out.indexOf("{"), dj.out.lastIndexOf("}") + 1)).known, false);
  down.close();
  // an empty list, or rows that carry `request`, is definite
  const sure = await serve({ "/v1/workspaces/desk/runs": () => ({ runs: [{ id: "run-o", request: "other-request-1", flow: "adhoc:coder", status: "completed", startedAt: "2026-11-29T01:00:00.000Z", steps: [] }] }) });
  assert.equal((await at(sure.url, "runs", "--request", id, "--to", "desk")).code, 0);
  sure.close();
});

test("R3-2. a deleted run is 'started, since deleted' on every path, also when the turn was cancelled", async () => {
  const gone = { status: 410, body: { type: "error", error: { type: "gone", message: "gone", code: "request_run_gone", runId: "run-del" } } } as const;
  // the batch's terminal line
  const a = await platform(() => gone);
  const pool: any = { jobs: [], results: [], next: 1, nudged: false, wake: new Set(), stopped: new Set(), unsure: false, unsureSaid: false };
  const h: any = { pool, asked: false, at: { turn: 1, tid: null, context: "c" }, say: (f: () => void) => f(), approveApply: async () => false, changed: () => {}, approveUpload: async () => false };
  const [, said] = await noisy(() => startCloudJobs({ url: a.url, flags, ws: "desk", dir: folder(), agent: "coder" }, { folder: false, tasks: ["t"], agent: "coder", description: "" }, new AbortController().signal, h));
  a.close();
  assert.ok(said.some((l) => /cloud run #1/.test(l) && /started, since deleted/.test(l)), said.join("\n"));
  assert.ok(!said.some((l) => /not started/.test(l)), said.join("\n"));
  // a cancelled batch whose only result was the 410
  const stop = new AbortController();
  const b = await platform(() => { stop.abort(); return gone; });
  const pool2: any = { ...pool, jobs: [], results: [], wake: new Set(), stopped: new Set() };
  const [answer] = await noisy(() => startCloudJobs({ url: b.url, flags, ws: "desk", dir: folder(), agent: "coder" }, { folder: false, tasks: ["t"], agent: "coder", description: "" }, stop.signal, { ...h, pool: pool2 }));
  b.close();
  assert.match(answer!.text, /Stopped by the person/);
  assert.doesNotMatch(answer!.text, /Nothing was started/);
  assert.match(answer!.text, /WAS started and its run has since been deleted/);
  // the cloud sub-agent, cancelled while its start was answered 410
  const stop2 = new AbortController();
  const c2 = await platform(() => { stop2.abort(); return gone; });
  const s: any = { url: c2.url, flags, ws: "desk", dir: folder(), agent: "coder", context: "c", here: {} };
  const [res] = await noisy(() => runCloudSub(s, { agent: "coder", prompt: "x", description: "d" }, stop2.signal, { say: () => {} }));
  c2.close();
  assert.doesNotMatch(res!.text, /Nothing was started/);
  assert.match(res!.text, /WAS started and its run has since been deleted/);
});

test("R3-3. a list of untagged rows (a platform that ignores ?request=) is 'unknown', not 'none'; an old record is then not dropped", async () => {
  const id = request();
  const lookup = async (rows: unknown[]) => { const p = await platform(() => "cut", () => ({ status: 200, body: { runs: rows } })); try { return (await lookupRequest(p.url, flags, "desk", id)).state; } finally { p.close(); } };
  assert.equal(await lookup([]), "none");
  assert.equal(await lookup([{ id: "run-a", request: "other-request-1" }]), "none", "every row carries `request`, none is ours");
  assert.equal(await lookup([{ id: "run-a" }]), "unknown");
  assert.equal(await lookup([{ id: "run-a", request: "other-request-1" }, { id: "run-b" }]), "unknown");
  assert.equal(await lookup([{ id: "run-c", request: id }]), "found");
  // an old record against a legacy platform is kept
  const dir = folder();
  const legacy = await platform(() => "cut", () => ({ status: 200, body: { runs: [{ id: "run-q", status: "succeeded" }] } }));
  pendingAdd(dir, { request: id, ws: "desk", url: legacy.url, agent: "coder", at: new Date(Date.now() - 30 * 86_400_000).toISOString() });
  const [r] = await noisy(() => resolvePending({ url: legacy.url, flags, ws: "desk", dir, agent: "coder" }, "note"));
  legacy.close();
  assert.deepEqual(r!.unresolved, [id]);
  assert.equal(pendingStarts(dir, legacy.url, "desk").length, 1, "unknown never drops");
  // while a definite "none" older than 7 days does
  const modern = await platform(() => "cut", () => ({ status: 200, body: { runs: [] } }));
  const dir2 = folder();
  pendingAdd(dir2, { request: id, ws: "desk", url: modern.url, agent: "coder", at: new Date(Date.now() - 30 * 86_400_000).toISOString() });
  await noisy(() => resolvePending({ url: modern.url, flags, ws: "desk", dir: dir2, agent: "coder" }, "note"));
  modern.close();
  assert.equal(pendingStarts(dir2, modern.url, "desk").length, 0);
});

test("R3-3b. --continue -p follow: a stream that ends clean with the run still live does not say the run ended — it is followed again (FOL-563)", async () => {
  const id = request();
  const dir = folder();
  const live = { id: "run-live", status: "running", steps: [], request: id };
  const done = { ...live, status: "completed" };
  let streams = 0;
  const server = http.createServer((req, res) => {
    const u = (req.url ?? "").split("?")[0];
    if (u === LIST) { res.writeHead(200, { "content-type": "application/json" }); return void res.end(JSON.stringify({ runs: [live] })); }
    if (u === "/v1/workspaces/desk/runs/run-live/stream") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      // The first connection ends in good order with the run live and no `done`; the second sees it finish.
      if (++streams === 1) { res.write(`event: run\ndata: ${JSON.stringify(live)}\n\n`); return void res.end(); }
      res.write(`event: run\ndata: ${JSON.stringify(done)}\n\n`);
      return void res.end("event: done\ndata: {}\n\n");
    }
    if (u === "/v1/workspaces/desk/runs/run-live") { res.writeHead(200, { "content-type": "application/json" }); return void res.end(JSON.stringify(live)); }
    res.writeHead(404); res.end("{}");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const url = `http://127.0.0.1:${(server.address() as any).port}`;
  pendingAdd(dir, { request: id, ws: "desk", url, agent: "coder", at: new Date().toISOString() });
  const [, said] = await withEnv({ FOLDRUN_FOLLOW_BACKOFF_MS: "0" }, () => noisy(() => resolvePending({ url, flags, ws: "desk", dir, agent: "coder" }, "follow")));
  server.closeAllConnections();
  server.close();
  const text = said.join("\n");
  assert.doesNotMatch(text, /ended running/, text);
  assert.equal(streams, 2, "the early end was reconnected");
  assert.match(text, /run run-live ended completed/, text);
});

test("R3-4. one file per pending start: no shared read-modify-write, no eviction of unresolved ids", async () => {
  const dir = folder();
  const url = "http://127.0.0.1:9";
  const ids = Array.from({ length: 60 }, () => request());
  for (const r of ids) pendingAdd(dir, { request: r, ws: "desk", url, agent: "coder", at: new Date().toISOString() });
  assert.equal(pendingStarts(dir, url, "desk").length, 60, "none of the first ten was pushed out");
  const root = path.join(credentialsDir(), "code-pending-starts");
  assert.ok(fs.existsSync(path.join(root, `${ids[0]}.json`)), "a record is its own file, named by the request id");
  assert.ok(!fs.readdirSync(root).some((n) => n.endsWith(".tmp")), "written by temp file and rename: none left behind");
  // dropping deletes only that file
  pendingDrop(dir, ids[0]);
  assert.ok(!fs.existsSync(path.join(root, `${ids[0]}.json`)));
  assert.equal(pendingStarts(dir, url, "desk").length, 59);
  // another folder's, project's or platform's records are not this one's
  assert.equal(pendingStarts(folder(), url, "desk").length, 0);
  assert.equal(pendingStarts(dir, url, "other").length, 0);
});

test("R3-5. a 429 is seen by startRun (no hidden transport retry): a Ctrl-C during its wait ends UNKNOWN and keeps the id", async () => {
  const stop = new AbortController();
  const dir = folder();
  const p = await platform(() => { stop.abort(); return { status: 429, headers: { "retry-after": "0" }, body: { error: "slow down" } }; }, () => ({ status: 500, body: { error: "down" } }));
  const id = request();
  await assert.rejects(startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id, stopBefore: stop.signal, keep: { dir } }), (err: any) => {
    assert.ok(err instanceof StartUnknownError, String(err));
    return true;
  });
  p.close();
  assert.equal(p.posts.length, 1);
  assert.deepEqual(pendingStarts(dir, p.url, "desk").map((x) => x.request), [id], "the id is kept: the 429 may have been a send");
  // and without a stop the 429 is retried by startRun, with the same id
  const q = await platform((n) => (n === 1 ? { status: 429, headers: { "retry-after": "0" }, body: { error: "slow" } } : ok("run-9")));
  const id2 = request();
  const got = await startRun(q.url, flags, "desk", "coder", { task: "x" }, { request: id2 });
  q.close();
  assert.equal(got.runId, "run-9");
  assert.deepEqual(q.posts.map((b) => b.request), [id2, id2]);
});

test("R5-1. the find command names the account the start used, so it is not asked of another signed-in account", () => {
  const e = new StartUnknownError("abcdefgh-1234", "desk", "lost", "work");
  assert.ok(e.message.includes("`foldrun runs --request abcdefgh-1234 --to desk --profile work`"), e.message);
  assert.ok(!new StartUnknownError("abcdefgh-1234", "desk", "lost").message.includes("--profile"));
});

test("R5-2. runs --request: a 200 that is not a list of runs (an HTML error page) is UNKNOWN and non-zero, never an empty answer", async () => {
  const id = request();
  const html = await serve({ "/v1/workspaces/desk/runs": () => raw("<html>proxy error</html>", "text/html") });
  const j = await at(html.url, "runs", "--request", id, "--to", "desk", "--json");
  html.close();
  assert.notEqual(j.code, 0, j.out);
  assert.equal(JSON.parse(j.out.slice(j.out.indexOf("{"), j.out.lastIndexOf("}") + 1)).known, false);
});

test("R5-3. a start made with its own key (--token) names no saved profile in the find command, and says to use the same key", async () => {
  const p = await platform(() => "cut", () => ({ status: 500, body: { error: "down" } }));
  const id = request();
  await assert.rejects(startRun(p.url, { token: "k", profile: undefined }, "desk", "coder", { task: "x" }, { request: id }), (err: any) => {
    assert.ok(err instanceof StartUnknownError);
    assert.doesNotMatch(err.message, /--profile/);
    assert.match(err.message, /same key this start used/);
    assert.ok(err.message.includes(`--url ${p.url}`), err.message);
    return true;
  });
  p.close();
});

// ---------------------------------------------------------------- FOL-563: riding out a network blip

/** Runs `f` with these env values set, and puts the old ones back. */
async function withEnv<T>(set: Record<string, string>, f: () => Promise<T>): Promise<T> {
  const old = Object.fromEntries(Object.keys(set).map((k) => [k, process.env[k]]));
  Object.assign(process.env, set);
  try {
    return await f();
  } finally {
    for (const [k, v] of Object.entries(old)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  }
}

test("FOL-563. a start keeps trying through six 503s inside its budget: one run, one key, a lookup before every resend", async () => {
  const order: string[] = [];
  const p = await platform(
    (n) => { order.push("POST"); return n <= 6 ? { status: 503, body: { error: "unavailable" } } : ok("run-blip"); },
    () => { order.push("LOOKUP"); return { status: 200, body: { runs: [{ id: "run-seen", request: "someone-elses-1" }] } }; },
  );
  const id = request();
  const retries: { attempt: number; why: string }[] = [];
  const got = await withEnv({ FOLDRUN_START_BUDGET_MS: "60000" }, () => startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id, onRetry: (r: any) => void retries.push(r) }));
  p.close();
  assert.equal(got.runId, "run-blip");
  assert.equal(p.posts.length, 7, "six failed sends, then the one that answered");
  assert.ok(p.posts.every((b) => b.request === id));
  assert.ok(p.heads.every((h) => h["idempotency-key"] === id), "the same Idempotency-Key on every send");
  assert.deepEqual(order, ["POST", ...Array.from({ length: 6 }, () => ["LOOKUP", "POST"]).flat()], "a lookup by request before each resend");
  assert.deepEqual(retries.map((r) => r.attempt), [1, 2, 3, 4, 5, 6]);
  assert.ok(retries.every((r) => r.why === "HTTP 503"), JSON.stringify(retries));
});

test("FOL-563. past a small budget a start that never answers ends UNKNOWN — after more than the four old tries, never 'not started'", async () => {
  const p = await platform(() => ({ status: 503, body: { error: "unavailable" } }));
  const id = request();
  const t0 = Date.now();
  await withEnv({ FOLDRUN_START_BUDGET_MS: "300", FOLDRUN_START_BACKOFF_MS: "5" }, () =>
    assert.rejects(startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id, onRetry: () => {} }), (err: any) => {
      assert.ok(err instanceof StartUnknownError, String(err));
      assert.doesNotMatch(err.message, /not started/i);
      return true;
    }),
  );
  p.close();
  assert.ok(p.posts.length > 4, `kept trying inside the budget: ${p.posts.length} sends`);
  assert.ok(p.heads.every((h) => h["idempotency-key"] === id));
  assert.ok(Date.now() - t0 < 10_000, "the budget ended it");
});

test("FOL-563. the batch path shows each start retry as one short line for its job", async () => {
  const p = await platform((n) => (n <= 2 ? { status: 503, body: { error: "unavailable" } } : ok("run-b1")));
  const pool: any = { jobs: [], results: [], next: 1, nudged: false, wake: new Set(), stopped: new Set(), unsure: false, unsureSaid: false };
  const h: any = { pool, asked: false, at: { turn: 1, tid: null, context: "c" }, say: (f: () => void) => f(), approveApply: async () => false, changed: () => {}, approveUpload: async () => false };
  const stop = new AbortController();
  const [answer, said] = await noisy(() => startCloudJobs({ url: p.url, flags, ws: "desk", dir: folder(), agent: "coder" }, { folder: false, tasks: ["t"], agent: "coder", description: "" }, stop.signal, h));
  stop.abort();
  p.close();
  assert.match(answer!.text, /run-b1/);
  assert.ok(said.some((l) => /↻ cloud run #1 · retrying \(network\) · attempt 1/.test(l)), said.join("\n"));
  assert.ok(said.some((l) => /↻ cloud run #1 · retrying \(network\) · attempt 2/.test(l)), said.join("\n"));
});

// ---------------------------------------------------------------- FOL-563 second pass (Codex review)

test("R6-1. no resend once the budget is spent, inside the first four tries too: the wait is cut to what is left, then UNKNOWN", async () => {
  const p = await platform(() => ({ status: 503, body: { error: "unavailable" } }));
  const id = request();
  const t0 = Date.now();
  await withEnv({ FOLDRUN_START_BUDGET_MS: "200", FOLDRUN_START_BACKOFF_MS: "5000" }, () =>
    assert.rejects(startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id, onRetry: () => {} }), (err: any) => {
      assert.ok(err instanceof StartUnknownError, String(err));
      assert.doesNotMatch(err.message, /not started/i);
      return true;
    }),
  );
  p.close();
  assert.ok(Date.now() - t0 < 2_000, `never waited past the budget: ${Date.now() - t0}ms`);
  assert.equal(p.posts.length, 1, "the 5 s backoff would have ended past the 200 ms budget: no resend");
  assert.ok(p.lists.length >= 1, "it still looked the start up");
});

test("R6-1. a lookup that ends past the budget is not followed by a resend", async () => {
  const p = await platform(
    (n) => (n === 1 ? { status: 503, body: { error: "unavailable" } } : ok("run-late")),
    () => ({ status: 200, body: { runs: [{ id: "run-seen", request: "someone-elses-1" }] }, delay: 400 }),
  );
  const id = request();
  await withEnv({ FOLDRUN_START_BUDGET_MS: "200" }, () =>
    assert.rejects(startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id, onRetry: () => {} }), (err: any) => {
      assert.ok(err instanceof StartUnknownError, String(err));
      assert.match(err.message, /ran out/);
      return true;
    }),
  );
  p.close();
  assert.equal(p.posts.length, 1, "the lookup used up the budget: the same start is not sent again");
  assert.equal(p.lists.length, 1);
});

test("R6-2. a fresh process whose first answer was lost keeps asking the lookup inside the budget, and finds the run — no resend", async () => {
  const id = request();
  let asked = 0;
  const p = await platform(
    () => "cut",
    (q) => (++asked <= 2 ? { status: 500, body: { error: "down" } } : { status: 200, body: { runs: [{ id: "run-later", request: q.get("request"), status: "running" }] } }),
  );
  const got = await withEnv({ FOLDRUN_START_BUDGET_MS: "5000" }, () => startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id, onRetry: () => {} }));
  p.close();
  assert.equal(got.runId, "run-later");
  assert.equal(got.recovered, true);
  assert.equal(p.posts.length, 1, "the resend guard stayed closed: never sent again");
  assert.equal(p.lists.length, 3, "two failed lookups, then the one that found it");
  assert.ok(p.lists.every((s) => new URLSearchParams(s).get("request") === id));
});

test("R6-2. a lookup that never answers is asked again with backoff until the budget is spent, then UNKNOWN", async () => {
  const p = await platform(() => "cut", () => ({ status: 500, body: { error: "down" } }));
  const id = request();
  const t0 = Date.now();
  await withEnv({ FOLDRUN_START_BUDGET_MS: "300", FOLDRUN_START_BACKOFF_MS: "10" }, () =>
    assert.rejects(startRun(p.url, flags, "desk", "coder", { task: "x" }, { request: id, onRetry: () => {} }), (err: any) => {
      assert.ok(err instanceof StartUnknownError, String(err));
      assert.match(err.message, /has not shown it knows request ids/);
      return true;
    }),
  );
  p.close();
  assert.equal(p.posts.length, 1);
  assert.ok(p.lists.length > 1, `looked up more than once: ${p.lists.length}`);
  assert.ok(Date.now() - t0 < 5_000);
});
