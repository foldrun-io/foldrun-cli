// Session messages from the CLI (19 Nov 2026): `foldrun sessions send` and
// `foldrun sessions messages`, and `foldrun code` showing what waits for
// its conversation and including it in a turn only when asked.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { serve, at, raw, failing } from "./fake-platform.ts";

const WS = "/v1/projects/desk";
const ID = "c".repeat(64);
const RUN_ID = "run-sm-1";
const MSG = `${WS}/sessions/code-me/messages`;

const waitingNote = {
  id: "sm-abc123",
  workspace: "desk",
  context: "code-me",
  from: "ana@example.com",
  sender: "user:u1",
  fromContext: "code-api",
  text: "the API now answers on /v2 — \u001b[31mred\u001b[0m \u202Eevil",
  at: "2026-11-19T01:00:00.000Z",
};

function repo(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-cli-sm-"));
  const git = (...a: string[]) => execFileSync("git", ["-C", d, "-c", "user.email=t@t", "-c", "user.name=t", ...a]);
  git("init", "-q");
  fs.writeFileSync(path.join(d, "a.txt"), "a\n");
  git("add", "-A");
  git("commit", "-qm", "base");
  return d;
}

function platform(waiting: unknown[]) {
  return serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`POST ${WS}/snapshots`]: () => ({ snapshotId: ID, files: 1, bytes: 2, compressedBytes: 90, expiresAt: "x", reused: true }),
    [`POST ${WS}/agents/coder/run`]: (body) => ({ ok: true, runId: RUN_ID, snapshot: ID, context: "code-me", ...(JSON.parse(body).messages ? { messages: ["sm-abc123"], left: ["sm-x"] } : {}) }),
    [`GET ${WS}/runs/${RUN_ID}`]: () => ({
      id: RUN_ID,
      flow: "adhoc:coder",
      status: "completed",
      snapshot: { id: ID },
      startedAt: "2026-11-19T01:00:00.000Z",
      finishedAt: "2026-11-19T01:00:05.000Z",
      steps: [{ agent: "coder", group: 1, status: "completed", attempts: 1, costUsd: 0.01, events: [{ type: "text", text: "Done." }], result: "Done." }],
    }),
    [`GET ${WS}/runs/${RUN_ID}/archive`]: (_b, q) => (q.get("path") === "snapshot.json" ? raw(JSON.stringify({ status: "unchanged" }), "application/json") : raw("", "text/x-diff")),
    [`GET ${MSG}`]: (_b, q) => ({ context: "code-me", messages: q.get("waiting") === "1" ? waiting : [...waiting, { ...waitingNote, id: "sm-old", run: "run-0" }] }),
    [`POST ${WS}/sessions/code-other/messages`]: (body) => ({ ok: true, message: { ...waitingNote, id: "sm-new", context: "code-other", text: JSON.parse(body).text } }),
  });
}

test("sessions send: posts the text (and --from) to the conversation; says it waits", async () => {
  const s = await platform([]);
  const r = await at(s.url, "sessions", "send", "code-other", "the", "build", "is", "green", "--from", "code-me", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  const post = s.seen.find((x) => x.method === "POST" && x.url === `${WS}/sessions/code-other/messages`)!;
  assert.deepEqual(JSON.parse(post.body), { text: "the build is green", from: "code-me" });
  assert.match(r.out, /left for code-other/);
  assert.match(r.out, /not read yet: it waits there until that session's person includes it/, "an older platform says nothing of who");
});

test("sessions send: says whose yes it waits for and until when; a refusal says nothing was sent (FOL-611)", async () => {
  const s = await serve({
    [`POST ${WS}/sessions/code-other/messages`]: () => ({ ok: true, message: { ...waitingNote, id: "sm-new", context: "code-other" }, delivery: { state: "waiting", for: { name: "Bo\u001b[31m", you: false }, until: "2027-01-23T10:00:00.000Z" } }),
  });
  const r = await at(s.url, "sessions", "send", "code-other", "hi", "--to", "desk");
  const j = await at(s.url, "sessions", "send", "code-other", "hi", "--to", "desk", "--json");
  const no = await at(s.url, "sessions", "send", "code-nowhere1", "hi", "--to", "desk");
  s.close();
  assert.match(r.out, /not read yet: it waits for Bo.* to include it in a turn there, until 2027-01-23/);
  assert.doesNotMatch(r.out, /Bo\u001b/);
  assert.equal(JSON.parse(j.out.slice(j.out.indexOf("{"), j.out.lastIndexOf("}") + 1)).delivery.state, "waiting");
  assert.notEqual(no.code, 0);
  assert.doesNotMatch(no.out, /left for|✓/);
});

test("sessions: one registered by another member is listed with whose it is, and found by the start of its id (FOL-437)", async () => {
  const s = await serve({
    [`GET ${WS}/sessions`]: () => ({ sessions: [], registered: [{ context: "code-far12345", name: null, by: "Bo", mine: false, lastSeenAt: "2026-12-20T10:00:00.000Z" }] }),
    [`POST ${WS}/sessions/code-far12345/messages`]: () => ({ ok: true, message: { ...waitingNote, id: "sm-far" } }),
  });
  const r = await at(s.url, "sessions", "--to", "desk");
  const j = await at(s.url, "sessions", "--to", "desk", "--json");
  const sent = await at(s.url, "sessions", "send", "code-far", "hi", "--to", "desk");
  s.close();
  assert.match(r.out, /code-far12345 .*Bo .*2026-12-20 10:00/);
  // It may be a cloud session, or one in another folder here: no place is claimed for it.
  assert.equal(JSON.parse(j.out.slice(j.out.indexOf("["), j.out.lastIndexOf("]") + 1))[0].where, "elsewhere");
  assert.doesNotMatch(r.out + j.out, /another computer/);
  assert.equal(sent.code, 0, sent.out);
  assert.match(sent.out, /left for code-far12345/);
});

test("sessions messages: lists who sent what, waiting or used; --waiting asks for waiting only; no terminal control from a sender", async () => {
  const s = await platform([waitingNote]);
  const all = await at(s.url, "sessions", "messages", "code-me", "--to", "desk");
  const waiting = await at(s.url, "sessions", "messages", "code-me", "--waiting", "--to", "desk");
  s.close();
  assert.equal(all.code, 0, all.out);
  assert.match(all.out, /ana@example\.com/);
  assert.match(all.out, /in run-0/);
  assert.match(all.out, /waiting/);
  assert.doesNotMatch(all.out, /\u001b\[31m/, "a sender's escape codes are not passed to the terminal");
  assert.doesNotMatch(all.out, /\u202E/, "nor direction controls that would make the preview read differently");
  const reads = s.seen.filter((x) => x.method === "GET" && x.url === MSG);
  assert.equal(reads[0]!.query.get("waiting"), null);
  assert.equal(reads[1]!.query.get("waiting"), "1");
  assert.doesNotMatch(waiting.out, /run-0/);
});

test("sessions messages --with: the thread with another conversation, both ways, oldest first; --sent: what it sent (FOL-307)", async () => {
  const thread = [
    { id: "sm-1", workspace: "desk", context: "code-api", from: "ana", sender: "user:u1", fromContext: "code-me", text: "what changed in the API?", at: "2026-11-25T01:00:00.000Z", usedLocally: true, direction: "out" },
    { id: "sm-2", workspace: "desk", context: "code-me", from: "bo", sender: "user:u2", fromContext: "code-api", text: "the routes moved to /v2.\n\nTests are green. \u001b[31mred\u001b[0m", at: "2026-11-25T01:05:00.000Z", direction: "in" },
  ];
  const s = await serve({
    [MSG]: (_b, q) => (q.get("with") ? { context: "code-me", with: q.get("with"), messages: q.get("with") === "code-api" ? thread : [] } : q.get("sent") === "1" ? { context: "code-me", sent: true, messages: [{ ...thread[0], direction: undefined }] } : { context: "code-me", messages: [] }),
  });
  const r = await at(s.url, "sessions", "messages", "code-me", "--with", "code-api", "--to", "desk");
  const sent = await at(s.url, "sessions", "messages", "code-me", "--sent", "--to", "desk");
  const none = await at(s.url, "sessions", "messages", "code-me", "--with", "code-x", "--to", "desk");
  // An older platform answers the inbox to both: refused, never shown as a thread (Codex).
  const old = await serve({ [MSG]: () => ({ context: "code-me", messages: thread }) });
  const oldWith = await at(old.url, "sessions", "messages", "code-me", "--with", "code-api", "--to", "desk");
  const oldSent = await at(old.url, "sessions", "messages", "code-me", "--sent", "--to", "desk");
  old.close();
  assert.notEqual(oldWith.code, 0);
  assert.match(oldWith.out, /does not answer --with yet/);
  assert.match(oldSent.out, /does not answer --sent yet/);
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /code-me and code-api · 2 messages, oldest first/);
  assert.match(r.out, /→ you to code-api · 01:00 · code-api read it in a turn\n\s+what changed in the API\?/);
  assert.match(r.out, /← code-api \(bo\) · 01:05 · waiting for you\n\s+the routes moved to \/v2\.\n\n\s+Tests are green\./);
  assert.ok(r.out.indexOf("what changed") < r.out.indexOf("routes moved"), "oldest first");
  assert.doesNotMatch(r.out, /\u001b\[31m/);
  assert.match(sent.out, /→ you to code-api/);
  assert.match(none.out, /nothing between code-me and code-x yet/);
  const q = s.seen.filter((x) => x.url === MSG).map((x) => x.query.toString());
  assert.deepEqual(q, ["with=code-api", "sent=1", "with=code-x"]);
});

test("sessions: a wrong call says how to use it", async () => {
  const s = await platform([]);
  const r = await at(s.url, "sessions", "send", "--to", "desk");
  s.close();
  assert.notEqual(r.code, 0);
  assert.match(r.out, /foldrun sessions send <conversation>/);
});

/** An organization with two projects: `desk` holds code-me, `shop` holds code-shop. */
function twoProjects() {
  const of = (context: string) => ({ sessions: [{ context, turns: 1, agent: "coder", lastAt: "2026-12-29T10:00:00.000Z", lastStatus: "completed", lastRun: "r1", startedBy: null, lastSummary: `about ${context}` }], registered: [] });
  return serve({
    "GET /v1/projects": () => ({ projects: [{ name: "desk" }, { name: "shop" }] }),
    "GET /v1/projects/desk/sessions": () => of("code-me"),
    "GET /v1/projects/shop/sessions": () => of("code-shop"),
    "GET /v1/projects/shop/sessions/code-shop/messages": () => ({ context: "code-shop", messages: [{ ...waitingNote, workspace: "shop", context: "code-shop", text: "for the shop" }] }),
    "GET /v1/projects/desk/sessions/code-shop/messages": () => ({ context: "code-shop", messages: [] }),
    "GET /v1/projects/desk/sessions/code-me/messages": () => ({ context: "code-me", messages: [] }),
    "GET /v1/projects/desk/sessions/code-nobody1/messages": () => ({ context: "code-nobody1", messages: [] }),
    "POST /v1/projects/shop/sessions/code-shop/messages": (body) => ({ ok: true, message: { ...waitingNote, id: "sm-new", context: "code-shop", text: JSON.parse(body).text } }),
  });
}

test("sessions with no --to: every project's, under its name; --json says which project (FOL-528)", async () => {
  const s = await twoProjects();
  const r = await at(s.url, "sessions");
  const j = await at(s.url, "sessions", "--json");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /desk\n\s+code-me[^\n]*about code-me[\s\S]*shop\n\s+code-shop/);
  assert.match(j.out, /"project": "shop",\s+"context": "code-shop"/);
});

test("sessions messages and send with no --to find the project that holds the session (FOL-528)", async () => {
  const s = await twoProjects();
  const m = await at(s.url, "sessions", "messages", "code-shop");
  const w = await at(s.url, "sessions", "send", "code-shop", "hello");
  s.close();
  assert.equal(m.code, 0, m.out);
  assert.match(m.out, /for the shop/);
  assert.equal(w.code, 0, w.out);
  assert.equal(s.seen.filter((x) => x.method === "POST").map((x) => x.url).join(), "/v1/projects/shop/sessions/code-shop/messages");
});

test("sessions: a project that cannot be read is never guessed past; --json says the list is short (FOL-528, Codex)", async () => {
  const s = await serve({
    "GET /v1/projects": () => ({ projects: [{ name: "desk" }, { name: "shop" }] }),
    "GET /v1/projects/desk/sessions": () => failing(500, { error: "down" }),
    "GET /v1/projects/shop/sessions": () => ({ sessions: [{ context: "code-shop" }], registered: [] }),
  });
  const send = await at(s.url, "sessions", "send", "code-sh", "hello");
  const j = await at(s.url, "sessions", "--json");
  s.close();
  assert.notEqual(send.code, 0);
  assert.match(send.out, /could not read desk, so which project holds code-sh is not certain/);
  assert.equal(s.seen.some((x) => x.method === "POST"), false);
  assert.equal(j.code, 1);
  assert.match(j.out, /could not read desk/);
});

test("sessions with no --to: a project listing only its newest, or answering no list, stops a guess; the project that holds the id may itself be long (FOL-528, Codex)", async () => {
  const whole = "code-0123456789abcdef";
  const lists = (desk: unknown, posts: string[]) => serve({
    "GET /v1/projects": () => ({ projects: [{ name: "desk" }, { name: "shop" }] }),
    "GET /v1/projects/desk/sessions": () => desk,
    "GET /v1/projects/shop/sessions": () => ({ sessions: [{ context: whole }], registered: [] }),
    [`POST /v1/projects/shop/sessions/${whole}/messages`]: (body) => (posts.push(body), { ok: true, message: { ...waitingNote, context: whole } }),
  });
  for (const [desk, why] of [[{ sessions: Array.from({ length: 200 }, (_, i) => ({ context: `code-n${i}` })) }, /desk lists only the newest sessions/], [{}, /could not read desk/]] as const) {
    const posts: string[] = [];
    const s = await lists(desk, posts);
    const full = await at(s.url, "sessions", "send", whole, "hello");
    s.close();
    assert.notEqual(full.code, 0);
    assert.match(full.out, why);
    assert.equal(posts.length, 0);
  }
  const long = await serve({
    "GET /v1/projects": () => ({ projects: [{ name: "desk" }, { name: "shop" }] }),
    "GET /v1/projects/desk/sessions": () => ({ sessions: [], registered: [] }),
    "GET /v1/projects/shop/sessions": () => ({ sessions: [{ context: whole }, ...Array.from({ length: 199 }, (_, i) => ({ context: `code-n${i}` }))], registered: [] }),
    [`GET /v1/projects/shop/sessions/${whole}/messages`]: () => ({ context: whole, messages: [] }),
  });
  const r = await at(long.url, "sessions", "messages", whole);
  long.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, new RegExp(`nothing sent to ${whole}`));
});

test("sessions with no --to: a part of an id or a Claude session picks no project, so no inbox is read or claimed (FOL-528, Codex)", async () => {
  const s = await twoProjects();
  const part = await at(s.url, "sessions", "messages", "code-sh", "--take");
  const peer = await at(s.url, "sessions", "messages", "claude:abcdef", "--take");
  s.close();
  assert.notEqual(part.code, 0);
  assert.match(part.out, /give its whole id, or add --to <project>/);
  assert.notEqual(peer.code, 0);
  assert.match(peer.out, /which project\?/);
  assert.equal(s.seen.some((x) => x.url.includes("/messages")), false);
});

test("sessions: --to with nothing in it is refused, never any project; an id found whole is used as it is (FOL-528, Codex)", async () => {
  const one = await serve({ "GET /v1/projects": () => ({ projects: [{ name: "shop" }] }) });
  const r = await at(one.url, "sessions", "share", "someone@example.com", "--to", "");
  one.close();
  assert.notEqual(r.code, 0);
  assert.match(r.out, /which project\?/);
  assert.equal(one.seen.length, 0);
  let asked = 0;
  const s = await serve({
    "GET /v1/projects": () => ({ projects: [{ name: "desk" }, { name: "shop" }] }),
    "GET /v1/projects/desk/sessions": () => ({ sessions: [], registered: [] }),
    "GET /v1/projects/shop/sessions": () => (asked++ ? { sessions: [{ context: "code-shop-extra" }], registered: [] } : { sessions: [{ context: "code-shop" }], registered: [] }),
    "GET /v1/projects/shop/sessions/code-shop/messages": () => ({ context: "code-shop", messages: [waitingNote] }),
  });
  const m = await at(s.url, "sessions", "messages", "code-shop");
  s.close();
  assert.equal(m.code, 0, m.out);
  assert.equal(s.seen.some((x) => x.url.includes("code-shop-extra")), false);
});

test("sessions: a long list does not prove an older session is gone (FOL-528, Codex)", async () => {
  const s = await serve({
    "GET /v1/projects/desk/sessions": () => ({ sessions: Array.from({ length: 200 }, (_, i) => ({ context: `code-n${i}` })), registered: [] }),
    "GET /v1/projects/desk/sessions/code-old12345/messages": () => ({ context: "code-old12345", messages: [] }),
  });
  const r = await at(s.url, "sessions", "messages", "code-old12345", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /nothing sent to code-old12345/);
});

test("sessions: an id no project holds, or one of another project, is said (FOL-528)", async () => {
  const s = await twoProjects();
  const none = await at(s.url, "sessions", "messages", "code-nobody1");
  const sent = await at(s.url, "sessions", "send", "code-nobody1", "hello");
  const wrong = await at(s.url, "sessions", "messages", "code-shop", "--to", "desk");
  const noneIn = await at(s.url, "sessions", "messages", "code-nobody1", "--to", "desk");
  const empty = await at(s.url, "sessions", "messages", "code-me", "--to", "desk");
  s.close();
  assert.notEqual(none.code, 0);
  assert.match(none.out, /no session code-nobody1 is listed in this organization's projects \(desk, shop\)/);
  assert.notEqual(sent.code, 0);
  assert.equal(wrong.code, 0, wrong.out);
  assert.match(wrong.out, /nothing sent to code-shop · desk lists no session by that id; shop does: --to <project>/);
  assert.equal(noneIn.code, 0, noneIn.out); // an outside agent's inbox is in no list
  assert.match(noneIn.out, /nothing sent to code-nobody1 · desk lists no session by that id/);
  assert.equal(empty.code, 0, empty.out);
  assert.match(empty.out, /nothing sent to code-me/);
  assert.equal(s.seen.some((x) => x.method === "POST"), false);
});

test("code --task: waiting messages are shown and NOT included unless --include-messages (--yes is not consent to read them)", async () => {
  const d = repo();
  const s = await platform([waitingNote]);
  const r = await at(s.url, "code", d, "--to", "desk", "--context", "code-me", "--task", "go on", "--yes");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /1 message from other sessions/);
  assert.match(r.out, /--include-messages includes them/);
  const run = s.seen.find((x) => x.method === "POST" && x.url.endsWith("/agents/coder/run"))!;
  assert.equal(JSON.parse(run.body).messages, undefined);
});

test("code --task --include-messages: the waiting ones go in the turn by id", async () => {
  const d = repo();
  const s = await platform([waitingNote]);
  const r = await at(s.url, "code", d, "--to", "desk", "--context", "code-me", "--task", "go on", "--yes", "--include-messages");
  s.close();
  assert.equal(r.code, 0, r.out);
  const run = s.seen.find((x) => x.method === "POST" && x.url.endsWith("/agents/coder/run"))!;
  assert.deepEqual(JSON.parse(run.body).messages, ["sm-abc123"]);
  assert.equal(JSON.parse(run.body).context, "code-me");
  assert.match(r.out, /1 message did not fit in this turn — it waits for the next/);
});

test("code --task: nothing waiting, nothing said, no messages field", async () => {
  const d = repo();
  const s = await platform([]);
  const r = await at(s.url, "code", d, "--to", "desk", "--context", "code-me", "--task", "go on", "--yes", "--include-messages");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /from other sessions/);
  const run = s.seen.find((x) => x.method === "POST" && x.url.endsWith("/agents/coder/run"))!;
  assert.equal(JSON.parse(run.body).messages, undefined);
});


test("sessions with no verb: the project's conversations, newest first; --json; nothing from a summary reaches the terminal as control (FOL-236)", async () => {
  const list = [
    { context: "code-b", turns: 3, agent: "coder", lastAt: "2026-11-24T10:00:00.000Z", lastStatus: "completed", lastRun: "r3", startedBy: "user:u1", lastSummary: "fixed \u001b[31mthe\u001b[0m test" },
    { context: "code-a", turns: 1, agent: "coder", lastAt: "2026-11-23T10:00:00.000Z", lastStatus: "failed", lastRun: "r1", startedBy: null, lastSummary: null },
  ];
  const s = await serve({ [`GET ${WS}/sessions`]: () => ({ sessions: list }) });
  const r = await at(s.url, "sessions", "--to", "desk", "--limit", "5");
  const j = await at(s.url, "sessions", "--to", "desk", "--json");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.ok(r.out.indexOf("code-b") < r.out.indexOf("code-a"));
  assert.match(r.out, /3 turns · coder · completed · 2026-11-24 10:00/);
  assert.match(r.out, /foldrun code --context <id>/);
  assert.doesNotMatch(r.out, /\u001b\[31m/);
  assert.equal(s.seen.find((x) => x.url === `${WS}/sessions`)!.query.get("limit"), "5");
  assert.deepEqual(JSON.parse(j.out.slice(j.out.indexOf("["))).map((x: any) => x.context), ["code-b", "code-a"]);
});

test("a message a turn on a computer used reads so in the list, not as waiting (FOL-236)", async () => {
  const s = await platform([]);
  s.close();
  const s2 = await serve({ [`GET ${MSG}`]: () => ({ context: "code-me", messages: [{ ...waitingNote, id: "sm-l", usedLocally: true, usedAt: "2026-11-24T00:00:00.000Z" }] }) });
  const r = await at(s2.url, "sessions", "messages", "code-me", "--to", "desk");
  s2.close();
  assert.match(r.out, /used in a turn on a computer/);
  assert.doesNotMatch(r.out, /waiting/);
});

// An outside coding agent's inbox (FOL-495): --take claims what waits, prints it, and only then settles it used.
test("sessions messages --take: claims the waiting ones, prints them, then settles the hold as used", async () => {
  const s = await serve({
    [`GET ${WS}/sessions/claude-shop-k3x9/messages`]: (_b, q) => ({ context: "claude-shop-k3x9", messages: q.get("waiting") === "1" ? [{ ...waitingNote, id: "sm-1", context: "claude-shop-k3x9" }, { ...waitingNote, id: "sm-2", context: "claude-shop-k3x9", text: "taken meanwhile" }] : [] }),
    [`POST ${WS}/sessions/claude-shop-k3x9/messages/take`]: (body) => (JSON.parse(body).ids ? { taken: [{ id: "sm-1" }], hold: "h-1" } : { ok: true }),
  });
  const r = await at(s.url, "sessions", "messages", "claude-shop-k3x9", "--take", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  const takes = s.seen.filter((x) => x.method === "POST" && x.url === `${WS}/sessions/claude-shop-k3x9/messages/take`);
  assert.deepEqual(JSON.parse(takes[0].body), { ids: ["sm-1", "sm-2"] });
  assert.deepEqual(JSON.parse(takes[1].body), { hold: "h-1", outcome: "used" });
  assert.match(r.out, /the API now answers on \/v2/);
  assert.doesNotMatch(r.out, /taken meanwhile/, "only what this look claimed is shown");
  assert.match(r.out, /taken: the next look shows only new ones/);
});

test("sessions messages --take: nothing waiting claims nothing; --take with --with or --sent is refused", async () => {
  const s = await serve({ [`GET ${WS}/sessions/claude-x/messages`]: () => ({ context: "claude-x", messages: [] }) });
  const r = await at(s.url, "sessions", "messages", "claude-x", "--take", "--to", "desk");
  const bad = await at(s.url, "sessions", "messages", "claude-x", "--take", "--with", "code-a", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /nothing waiting for claude-x/);
  assert.equal(s.seen.filter((x) => x.method === "POST").length, 0);
  assert.notEqual(bad.code, 0);
  assert.match(bad.out, /--take reads what waits/);
});

test("sessions messages --take: a hold that lapsed before it was settled is said, and exits 1", async () => {
  const s = await serve({
    [`GET ${WS}/sessions/claude-y/messages`]: () => ({ context: "claude-y", messages: [{ ...waitingNote, id: "sm-9", context: "claude-y" }] }),
    [`POST ${WS}/sessions/claude-y/messages/take`]: (body) => (JSON.parse(body).ids ? { taken: [{ id: "sm-9" }], hold: "h-9" } : { used: 0 }),
  });
  const r = await at(s.url, "sessions", "messages", "claude-y", "--take", "--to", "desk");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /waited again before they were marked read/);
});

test("sessions messages --take --wait: looks again until a message comes, then takes it; a bad time is refused", async () => {
  let looks = 0;
  const s = await serve({
    [`GET ${WS}/sessions/claude-w/messages`]: () => ({ context: "claude-w", messages: ++looks < 2 ? [] : [{ ...waitingNote, id: "sm-w", context: "claude-w", text: "the answer" }] }),
    [`POST ${WS}/sessions/claude-w/messages/take`]: (body) => (JSON.parse(body).ids ? { taken: [{ id: "sm-w" }], hold: "h-w" } : { used: 1 }),
  });
  const r = await at(s.url, "sessions", "messages", "claude-w", "--take", "--wait", "30s", "--to", "desk");
  const bad = await at(s.url, "sessions", "messages", "claude-w", "--take", "--wait", "2h", "--to", "desk");
  const typo = await at(s.url, "sessions", "messages", "claude-w", "--take", "--wait", "5min", "--to", "desk");
  s.close();
  assert.notEqual(typo.code, 0, "a time the flag reader left aside is refused, not the 10-minute default");
  assert.match(typo.out, /--wait takes a time like 90s/);
  assert.equal(r.code, 0, r.out);
  assert.ok(looks >= 2, "it looked again");
  assert.match(r.out, /waiting for a message to claude-w/);
  assert.match(r.out, /the answer/);
  assert.notEqual(bad.code, 0);
  assert.match(bad.out, /at most an hour/);
});

test("sessions messages --take --wait: another reader won the claim, so it waits on for the next one", async () => {
  let looks = 0;
  const s = await serve({
    [`GET ${WS}/sessions/claude-r/messages`]: () => (++looks, { context: "claude-r", messages: [{ ...waitingNote, id: looks < 2 ? "sm-lost" : "sm-mine", context: "claude-r", text: looks < 2 ? "theirs" : "mine" }] }),
    [`POST ${WS}/sessions/claude-r/messages/take`]: (body) => { const b = JSON.parse(body); return b.ids ? (b.ids[0] === "sm-lost" ? { taken: [], refused: ["sm-lost"], hold: "h-0" } : { taken: [{ id: "sm-mine" }], hold: "h-1" }) : { used: 1 }; },
  });
  const r = await at(s.url, "sessions", "messages", "claude-r", "--take", "--wait", "30s", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /mine/);
  assert.doesNotMatch(r.out, /nothing waiting/);
});
