// The project's shared session from a terminal (FOL-550): `foldrun sessions share <email>` invites the person
// as an editor of this project and prints the line to paste; `join` takes the waiting invite and shows the
// session; `shared send` takes a turn and waits for its answer; `shared publish` refuses without a base.
//   node --test tests/cli-shared-session.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, at, cli, failing } from "./fake-platform.ts";
import { run as runCommand } from "../src/commands.mjs";
import { parseJoinCode } from "../src/shared-session.mjs";

const ME = { account: "acme", actor: { id: "u1", kind: "user" } };
const STATE = (turns: unknown[] = [], busy: unknown = null) => ({ ok: true, workspace: "desk", revision: 1, snapshot: "a".repeat(64), busy, turns });

test("join codes: the pasted line or the code alone; nothing else", () => {
  assert.deepEqual(parseJoinCode("acme/desk"), { account: "acme", project: "desk" });
  assert.deepEqual(parseJoinCode("foldrun sessions join acme/desk"), { account: "acme", project: "desk" });
  assert.equal(parseJoinCode("acme"), null);
  assert.equal(parseJoinCode("acme/desk; rm -rf /"), null);
  assert.equal(parseJoinCode("../x/desk"), null);
});

test("share: a person not in the account is invited as an editor of this project, and the join line is printed", async () => {
  const s = await serve({
    "/v1/me": () => ME,
    "GET /v1/organization": () => ({ members: [{ id: "u1", email: "me@x.io", role: "admin", workspaces: null }] }),
    "POST /v1/organization": () => ({ id: "inv1", email: "ben@x.io", role: "editor", workspaces: ["desk"], sent: true }),
  });
  const r = await at(s.url, "sessions", "share", "ben@x.io", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  const post = s.seen.find((x) => x.method === "POST" && x.url === "/v1/organization")!;
  assert.deepEqual(JSON.parse(post.body), { email: "ben@x.io", role: "editor", projects: ["desk"] });
  assert.match(r.out, /foldrun sessions join acme\/desk/);
});

test("share: a member without this project is given it, nobody is re-invited", async () => {
  const s = await serve({
    "/v1/me": () => ME,
    "GET /v1/organization": () => ({ members: [{ id: "u2", email: "ben@x.io", role: "editor", workspaces: ["other"] }] }),
    "PATCH /v1/organization/members/u2": () => ({ ok: true }),
  });
  const r = await at(s.url, "sessions", "share", "ben@x.io", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.ok(!s.seen.some((x) => x.method === "POST" && x.url === "/v1/organization"));
  assert.deepEqual(JSON.parse(s.seen.find((x) => x.method === "PATCH")!.body), { projects: ["other", "desk"] });
});

test("share: a viewer already in the project is told the command that lets them take turns", async () => {
  const s = await serve({
    "/v1/me": () => ME,
    "GET /v1/organization": () => ({ members: [{ id: "u2", email: "ben@x.io", role: "viewer", workspaces: ["desk"] }] }),
  });
  const r = await at(s.url, "sessions", "share", "ben@x.io", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /as a viewer \(reads only\) — `foldrun organization role ben@x\.io editor`/);
  assert.match(r.out, /foldrun sessions join /);
});

test("share: a bad address is refused before anything is sent", async () => {
  const s = await serve({});
  const r = await at(s.url, "sessions", "share", "not-an-email", "--to", "desk");
  s.close();
  assert.notEqual(r.code, 0);
  assert.equal(s.seen.length, 0);
});

test("join: the waiting invite to that account is taken, then the shared session is shown", async () => {
  const s = await serve({
    "/v1/me/invites": () => ({ invites: [{ id: "i9", account: "acme", role: "editor" }, { id: "i8", account: "other", role: "viewer" }] }),
    "POST /v1/me/invites/i9": () => ({ account: "acme", role: "editor" }),
    "/v1/me": () => ME,
    "/v1/projects/desk/shared-agent": () => STATE([{ id: "t1", kind: "turn", by: "Ana", mine: false, prompt: "add a login page", status: "done", answer: "added it", revision: 1, at: "2026-12-02T10:00:00Z" }]),
  });
  const r = await cli(["sessions", "join", "acme/desk", "--url", s.url, "--token", "k"], { cwd: fs.mkdtempSync(path.join(os.tmpdir(), "join-")) });
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.ok(s.seen.some((x) => x.method === "POST" && x.url === "/v1/me/invites/i9"));
  assert.ok(!s.seen.some((x) => x.url === "/v1/me/invites/i8"));
  assert.match(r.out, /Ana/);
  assert.match(r.out, /add a login page/);
});

test("join: signed in to another account, it says how to switch and does not read the session", async () => {
  const s = await serve({ "/v1/me/invites": () => ({ invites: [] }), "/v1/me": () => ({ ...ME, account: "mine" }) });
  const r = await cli(["sessions", "join", "acme/desk", "--url", s.url, "--token", "k"], { cwd: fs.mkdtempSync(path.join(os.tmpdir(), "join-")) });
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /foldrun login/);
  assert.ok(!s.seen.some((x) => x.url.includes("shared-agent")));
});

test("shared send: one start with a request id, then the answer when the turn ends", async () => {
  let reads = 0;
  const s = await serve({
    "/v1/projects/desk/agents": () => ({ agents: [{ name: "coder" }] }),
    "/v1/projects/desk/source": () => ({ content: "mine", sha256: "x" }),
    "POST /v1/projects/desk/shared-agent": () => ({ ok: true, turn: "t2", runId: "run-x", revision: 1 }),
    "GET /v1/projects/desk/shared-agent": () =>
      ++reads < 2 ? STATE([{ id: "t2", kind: "turn", by: "Me", mine: true, prompt: "fix it", status: "running", at: "2026-12-02T10:00:00Z" }]) : STATE([{ id: "t2", kind: "turn", by: "Me", mine: true, prompt: "fix it", status: "done", answer: "fixed the bug", revision: 2, at: "2026-12-02T10:00:00Z" }]),
  });
  const r = await at(s.url, "sessions", "shared", "send", "fix", "it", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  const posts = s.seen.filter((x) => x.method === "POST");
  assert.equal(posts.length, 1);
  const body = JSON.parse(posts[0]!.body);
  assert.equal(body.prompt, "fix it");
  assert.equal(body.request, posts[0]!.headers["idempotency-key"]);
  assert.match(r.out, /fixed the bug/);
});

test("shared send: busy is said with who holds it", async () => {
  const s = await serve({ "/v1/projects/desk/agents": () => ({ agents: [{ name: "coder" }] }), "/v1/projects/desk/source": () => ({ content: "mine" }), "POST /v1/projects/desk/shared-agent": () => failing(409, { error: "Ana is running a turn of the shared agent — wait for it to finish, then send again", code: "busy" }) });
  const r = await at(s.url, "sessions", "shared", "send", "go", "--to", "desk");
  s.close();
  assert.notEqual(r.code, 0);
  assert.match(r.out, /Ana is running a turn/);
});

test("shared publish: a folder never pulled, and no --base, is refused before anything is uploaded", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pub-"));
  fs.writeFileSync(path.join(dir, "a.txt"), "x");
  const s = await serve({});
  const r = await cli(["sessions", "shared", "publish", dir, "--to", "desk", "--url", s.url, "--token", "k"], { env: { FOLDRUN_CONFIG_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "cfg-")) } });
  s.close();
  assert.notEqual(r.code, 0);
  assert.match(r.out, /pull it first|--base/);
  assert.equal(s.seen.length, 0);
});

test("shared pull then publish: the revision lands in a folder, and the changed folder goes back on that revision", async () => {
  const { packSnapshot } = await import("@foldrun/core/snapshot-archive");
  const archive = packSnapshot([{ path: "src/app.js", mode: 0o644, content: Buffer.from("console.log(1)\n") }]).archive;
  const { raw } = await import("./fake-platform.ts");
  const cfg = fs.mkdtempSync(path.join(os.tmpdir(), "cfg-"));
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pull-")), "code");
  const s = await serve({
    "GET /v1/projects/desk/shared-agent/revision": () => raw(archive, "application/gzip", { "x-foldrun-revision": "4" }),
    "POST /v1/projects/desk/snapshots": () => ({ snapshotId: "b".repeat(64), files: 2, bytes: 10 }),
    "POST /v1/projects/desk/shared-agent/revision": () => ({ ok: true, published: true, revision: 5 }),
  });
  const env = { FOLDRUN_CONFIG_DIR: cfg };
  const p = await cli(["sessions", "shared", "pull", dir, "--to", "desk", "--url", s.url, "--token", "k"], { env });
  assert.equal(p.code, 0, p.out);
  assert.equal(fs.readFileSync(path.join(dir, "src/app.js"), "utf8"), "console.log(1)\n");
  fs.writeFileSync(path.join(dir, "src/app.js"), "console.log(2)\n");
  const q = await cli(["sessions", "shared", "publish", dir, "--to", "desk", "--url", s.url, "--token", "k", "--yes"], { env });
  s.close();
  assert.equal(q.code, 0, q.out);
  const pub = s.seen.find((x) => x.method === "POST" && x.url.endsWith("/shared-agent/revision"))!;
  assert.deepEqual(JSON.parse(pub.body), { snapshot: "b".repeat(64), base: 4 });
  assert.match(q.out, /revision 5/);
});

test("shared pull again: a file changed here is not written over; a file that became a folder, and one gone, are handled", async () => {
  const { packSnapshot } = await import("@foldrun/core/snapshot-archive");
  const { raw } = await import("./fake-platform.ts");
  const f = (p: string, t: string) => ({ path: p, mode: 0o644, content: Buffer.from(t) });
  let rev = [f("a", "file a\n"), f("keep.txt", "1\n"), f("old.txt", "bye\n")];
  let n = 1;
  const s = await serve({ "GET /v1/projects/desk/shared-agent/revision": () => raw(packSnapshot(rev).archive, "application/gzip", { "x-foldrun-revision": String(n) }) });
  const env = { FOLDRUN_CONFIG_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "cfg-")) };
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pull2-")), "code");
  const pull = (...extra: string[]) => cli(["sessions", "shared", "pull", dir, "--to", "desk", "--url", s.url, "--token", "k", ...extra], { env });
  assert.equal((await pull()).code, 0);
  fs.writeFileSync(path.join(dir, "keep.txt"), "my edit\n");
  rev = [f("a/b", "now a folder\n"), f("keep.txt", "2\n")];
  n = 2;
  const refused = await pull();
  assert.notEqual(refused.code, 0);
  assert.match(refused.out, /changed here since the last pull: keep\.txt/);
  assert.equal(fs.readFileSync(path.join(dir, "keep.txt"), "utf8"), "my edit\n", "the edit is kept");
  const forced = await pull("--force");
  s.close();
  assert.equal(forced.code, 0, forced.out);
  assert.equal(fs.readFileSync(path.join(dir, "a/b"), "utf8"), "now a folder\n");
  assert.equal(fs.readFileSync(path.join(dir, "keep.txt"), "utf8"), "2\n");
  assert.equal(fs.existsSync(path.join(dir, "old.txt")), false);
});

test("inside koder's sandbox, a foldrun command with no sign-in says the sandbox hid it, not \"foldrun login\" (FOL-550)", async () => {
  const { spawnSync } = await import("node:child_process");
  const os = await import("node:os");
  const home = (await import("node:fs")).mkdtempSync((await import("node:path")).join(os.tmpdir(), "fr-sbx-"));
  const run = (extra: Record<string, string>) => spawnSync((process.env.KODER_RUNTIME || process.execPath), [new URL("../bin/foldrun.mjs", import.meta.url).pathname, "sessions", "shared", "--to", "w"], { env: { PATH: process.env.PATH ?? "", HOME: home, FOLDRUN_CONFIG_DIR: home, ...extra }, encoding: "utf8" });
  const inside = run({ FOLDRUN_IN_SANDBOX: "1" });
  assert.match(inside.stderr + inside.stdout, /foldrun code's sandbox hides[\s\S]*outside the sandbox/);
  const plain = run({});
  assert.match(plain.stderr + plain.stdout, /reads a running platform — `foldrun login`/);
});

// ---- FOL-690: the shared session followed live (server-sent events) ----

const plain = (t: unknown) => String(t ?? "").replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "");
const noColour = new Proxy({}, { get: () => (t: string) => t }) as any;
const ev = (event: string, data: unknown, id?: string) => `${id ? `id: ${id}\n` : ""}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

test("SSE parser: chunks cut anywhere, CRLF, comments, several data lines, the last id kept", async () => {
  const { createSseParser } = await import("../src/shared-session.mjs");
  const got: any[] = [];
  const p = createSseParser((e: any) => got.push(e));
  const text = ": keepalive\r\nid: t1:1\r\nevent: live\r\ndata: {\"a\":\r\ndata: 1}\r\n\r\nevent: state\ndata: {}\n\n";
  for (const ch of text) p.feed(ch);
  assert.deepEqual(got, [{ event: "live", data: "{\"a\":\n1}", id: "t1:1" }, { event: "state", data: "{}", id: "t1:1" }]);
});

test("send keeps no surrounding quotes", async () => {
  const { stripQuotes } = await import("../src/shared-session.mjs");
  assert.equal(stripQuotes('"hi there"'), "hi there");
  assert.equal(stripQuotes("“hi”"), "hi");
  assert.equal(stripQuotes('say "hi"'), 'say "hi"');
  assert.equal(stripQuotes("'x"), "'x");
});

test("followShared: reconnects after the server ends the stream, sending Last-Event-ID; 404 is unsupported", async () => {
  const { followShared } = await import("../src/shared-session.mjs");
  const { stream } = await import("./fake-platform.ts");
  const ids: (string | undefined)[] = [];
  let n = 0;
  const s = await serve({
    "/v1/projects/desk/shared-agent/stream": () => stream((write, end, headers) => {
      ids.push(headers["last-event-id"] as string | undefined);
      n++;
      if (n === 1) {
        write(ev("state", STATE()));
        write(ev("live", { turn: "t1", seq: 1, kind: "text", text: "hello" }, "t1:1"));
        end();
      } else write(ev("live", { turn: "t1", seq: 2, kind: "text", text: "again" }, "t1:2"));
    }),
  });
  const ac = new AbortController();
  const lives: string[] = [];
  const states: unknown[] = [];
  const r = await followShared({
    open: (last: string | undefined) => fetch(`${s.url}/v1/projects/desk/shared-agent/stream`, { headers: last ? { "last-event-id": last } : {}, signal: ac.signal }),
    onState: (st: unknown) => states.push(st),
    onLive: (e: any) => { lives.push(e.text); if (lives.length === 2) ac.abort(); },
    signal: ac.signal,
    sleep: () => new Promise((r) => setTimeout(r, 10)),
  });
  s.close();
  assert.equal(r, "stopped");
  assert.deepEqual(lives, ["hello", "again"]);
  assert.equal(states.length, 1);
  assert.deepEqual(ids, [undefined, "t1:1"]);
  const old = await serve({});
  let said = 0;
  const u = await followShared({ open: () => fetch(`${old.url}/v1/projects/desk/shared-agent/stream`), onUnsupported: () => said++, signal: new AbortController().signal });
  old.close();
  assert.equal(u, "unsupported");
  assert.equal(said, 1);
});

test("followShared: a refused stream (403) is said, never retried", async () => {
  const { followShared } = await import("../src/shared-session.mjs");
  const s = await serve({ "/v1/projects/desk/shared-agent/stream": () => failing(403, { error: "no" }) });
  await assert.rejects(followShared({ open: () => fetch(`${s.url}/v1/projects/desk/shared-agent/stream`), signal: new AbortController().signal }), /403/);
  s.close();
  assert.equal(s.seen.length, 1);
});

test("sharedView: history once, then a turn's start, its words and tools, one end line; a waiting turn waits", async () => {
  const { sharedView } = await import("../src/shared-session.mjs");
  const out: string[] = [];
  const v = sharedView({ c: noColour, plainText: plain, print: (l: string) => out.push(l) });
  const t1 = { id: "t1", kind: "turn", by: "Ana", mine: false, prompt: "add a login page", status: "done", answer: "added it", revision: 1, at: "x" };
  v.history({ ...STATE([t1]), revision: 1 }, 10);
  assert.deepEqual(out.splice(0), ["  Ana: add a login page", "    added it", "  → revision 1"]);
  // Nothing printed twice.
  v.state({ ...STATE([t1]), revision: 1 });
  assert.deepEqual(out.splice(0), []);
  const t2 = { id: "t2", kind: "turn", by: "Bijan", mine: false, prompt: "fix the header", status: "running", revision: null, at: "x" };
  v.state({ ...STATE([t1, t2], { by: "Bijan" }), revision: 1 });
  v.live({ turn: "t2", seq: 1, kind: "text", text: "Looking at it." });
  v.live({ turn: "t2", seq: 2, kind: "tool", tool: "Read", title: "Read src/header.tsx" });
  v.live({ turn: "t2", seq: 3, kind: "tool_end", tool: "Read", title: "Read src/header.tsx", ok: true });
  // Mine, typed during Bijan's turn: waits, then starts with its own line.
  v.queued({ ok: true, turn: "t3", queued: true, position: 1 }, STATE([t1, t2], { by: "Bijan" }));
  const t3w = { id: "t3", kind: "turn", by: "Me", mine: true, prompt: "then add tests", status: "waiting", revision: null, at: "x" };
  v.state({ ...STATE([t1, { ...t2, status: "done", answer: "Looking at it.", revision: 1 }, t3w]), revision: 1 });
  v.state({ ...STATE([t1, { ...t2, status: "done", answer: "Looking at it.", revision: 1 }, { ...t3w, status: "running" }]), revision: 1 });
  assert.deepEqual(out, [
    "  Bijan: fix the header",
    "    Looking at it.",
    "    ⏺ Read src/header.tsx",
    "  waits for Bijan's turn",
    "  no code changed",
    "  you: then add tests",
  ]);
});

test("shared send: follows the stream — a queued turn waits, then its words, then it ends (no polling)", async () => {
  const { stream } = await import("./fake-platform.ts");
  const run = { id: "t9", kind: "turn", by: "Ana", mine: false, prompt: "big job", status: "running", revision: null, at: "x" };
  const mine = { id: "t10", kind: "turn", by: "Me", mine: true, prompt: "fix it", status: "waiting", revision: null, at: "x" };
  const s = await serve({
    "/v1/projects/desk/agents": () => ({ agents: [{ name: "coder" }] }),
    "/v1/projects/desk/source": () => ({ content: "mine", sha256: "x" }),
    "POST /v1/projects/desk/shared-agent": () => ({ __status: 202, body: { ok: true, turn: "t10", queued: true, position: 1, runId: null } }),
    "GET /v1/projects/desk/shared-agent": () => STATE([run, mine], { by: "Ana" }),
    "/v1/projects/desk/shared-agent/stream": () => stream((write, end) => {
      write(ev("state", STATE([run, mine], { by: "Ana" })));
      setTimeout(() => {
        write(ev("state", STATE([{ ...run, status: "done", answer: "ok", revision: 2 }, { ...mine, status: "running" }], { by: "Me" })));
        write(ev("live", { turn: "t10", seq: 1, kind: "text", text: "Fixed the bug." }, "t10:1"));
        write(ev("state", { ...STATE([{ ...run, status: "done", answer: "ok", revision: 2 }, { ...mine, status: "done", answer: "Fixed the bug.", revision: 3 }]), revision: 3 }));
        end();
      }, 50);
    }),
  });
  const r = await at(s.url, "sessions", "shared", "send", '"fix it"', "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  const post = s.seen.find((x) => x.method === "POST")!;
  assert.equal(JSON.parse(post.body).prompt, "fix it");
  assert.match(r.out, /waits for Ana's turn/);
  assert.match(r.out, /you: fix it[\s\S]*Fixed the bug\.[\s\S]*→ revision 3/);
  // One read before the POST (the baseline) and one after a waiting answer (who holds the turn now): no polling.
  assert.ok(s.seen.filter((x) => x.method === "GET" && x.url === "/v1/projects/desk/shared-agent").length <= 2, "no polling while the stream is there");
});

test("shared send: an older platform (no stream route) is followed by reading the history", async () => {
  let reads = 0;
  const s = await serve({
    "/v1/projects/desk/agents": () => ({ agents: [{ name: "coder" }] }),
    "/v1/projects/desk/source": () => ({ content: "mine", sha256: "x" }),
    "POST /v1/projects/desk/shared-agent": () => ({ ok: true, turn: "t2", runId: "run-x", revision: 1 }),
    "GET /v1/projects/desk/shared-agent": () => (++reads < 2 ? STATE([{ id: "t2", kind: "turn", by: "Me", mine: true, prompt: "go", status: "running", at: "x" }]) : STATE([{ id: "t2", kind: "turn", by: "Me", mine: true, prompt: "go", status: "failed", note: "boom", revision: null, at: "x" }])),
  });
  const r = await at(s.url, "sessions", "shared", "send", "go", "--to", "desk");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.ok(s.seen.some((x) => x.url.endsWith("/shared-agent/stream")));
  assert.match(r.out, /boom/);
});

test("shared watch: the history, then live lines, until the person stops it", async () => {
  const { stream } = await import("./fake-platform.ts");
  const { spawn } = await import("node:child_process");
  const s = await serve({
    "/v1/projects/desk/shared-agent/stream": () => stream((write) => {
      write(ev("state", STATE([{ id: "t1", kind: "turn", by: "Ana", mine: false, prompt: "add a page", status: "done", answer: "added", revision: 1, at: "x" }])));
      write(ev("state", STATE([{ id: "t1", kind: "turn", by: "Ana", mine: false, prompt: "add a page", status: "done", answer: "added", revision: 1, at: "x" }, { id: "t2", kind: "turn", by: "Bijan", mine: false, prompt: "style it", status: "running", at: "x" }], { by: "Bijan" })));
      write(ev("live", { turn: "t2", seq: 1, kind: "tool", tool: "Edit", title: "Edit app.css" }, "t2:1"));
    }),
  });
  const child = spawn((process.env.KODER_RUNTIME || process.execPath), [new URL("../bin/foldrun.mjs", import.meta.url).pathname, "sessions", "shared", "watch", "--to", "desk", "--url", s.url, "--token", "k"], { env: { ...process.env, FOLDRUN_HOME: "/nonexistent/foldrun-home", FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1" } });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (out += d));
  const end = Date.now() + 10_000;
  while (!/Edit app\.css/.test(out) && Date.now() < end) await new Promise((r) => setTimeout(r, 25));
  child.kill("SIGINT");
  const code = await new Promise<number>((r) => child.on("close", (c) => r(c ?? 1)));
  s.close();
  assert.match(out, /Ana: add a page[\s\S]*Bijan: style it[\s\S]*⏺ Edit app\.css/, out);
  assert.equal(code, 0, out);
});

test("shared stop <turn>: takes back that waiting turn", async () => {
  const s = await serve({ "POST /v1/projects/desk/shared-agent/stop": () => ({ ok: true, revision: 1 }) });
  const r = await at(s.url, "sessions", "shared", "stop", "t7", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(s.seen[0]!.body), { turn: "t7" });
  assert.match(r.out, /took back turn t7/);
});

// ---- FOL-690, Codex r1 ----

test("SSE parser: lone CR line endings, and a CR that ends one chunk with LF starting the next", async () => {
  const { createSseParser } = await import("../src/shared-session.mjs");
  const got: any[] = [];
  const p = createSseParser((e: any) => got.push(e.data));
  p.feed("event: state\rdata: a\r\r");
  p.feed("data: b\r");
  p.feed("\n\r\n");
  assert.deepEqual(got, ["a", "b"]);
});

test("followShared: connections that die right after the first state back off more each time", async () => {
  const { followShared } = await import("../src/shared-session.mjs");
  const { stream } = await import("./fake-platform.ts");
  const s = await serve({ "/v1/projects/desk/shared-agent/stream": () => stream((write, end) => { write(ev("state", STATE())); end(); }) });
  const ac = new AbortController();
  const waits: number[] = [];
  await followShared({
    open: () => fetch(`${s.url}/v1/projects/desk/shared-agent/stream`, { signal: ac.signal }),
    signal: ac.signal,
    sleep: async (ms: number) => { waits.push(ms); if (waits.length === 4) ac.abort(); },
  });
  s.close();
  assert.deepEqual(waits, [1000, 2000, 4000, 8000]);
});

test("sharedView: the end prints the answer unless the live words already held all of it", async () => {
  const { sharedView } = await import("../src/shared-session.mjs");
  const out: string[] = [];
  const v = sharedView({ c: noColour, plainText: plain, print: (l: string) => out.push(l) });
  const t = (id: string, status: string, answer?: string) => ({ id, kind: "turn", by: "Ana", mine: false, prompt: "go", status, answer, revision: null, at: "x" });
  v.history(STATE([]), 10);
  v.state(STATE([t("a", "running"), t("b", "running")]));
  v.live({ turn: "a", seq: 1, kind: "text", text: "Starting" });
  v.live({ turn: "b", seq: 1, kind: "text", text: "All of it." });
  out.length = 0;
  v.state(STATE([t("a", "done", "Starting\nThen the rest."), t("b", "done", "All of it.")]));
  assert.deepEqual(out, ["    Starting", "    Then the rest.", "  no code changed", "  no code changed"]);
});

test("shared send: a fast turn that changed the code says so (the baseline is read before the POST)", async () => {
  const { stream } = await import("./fake-platform.ts");
  const t = { id: "t5", kind: "turn", by: "Me", mine: true, prompt: "go", status: "done", answer: "changed it", revision: 2, at: "x" };
  const s = await serve({
    "/v1/projects/desk/agents": () => ({ agents: [{ name: "coder" }] }),
    "/v1/projects/desk/source": () => ({ content: "mine", sha256: "x" }),
    "GET /v1/projects/desk/shared-agent": () => STATE([]),
    "POST /v1/projects/desk/shared-agent": () => ({ ok: true, turn: "t5", queued: false, runId: "r", revision: 1 }),
    "/v1/projects/desk/shared-agent/stream": () => stream((write, end) => { write(ev("state", { ...STATE([t]), revision: 2 })); end(); }),
  });
  const r = await at(s.url, "sessions", "shared", "send", "go", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /→ revision 2/);
  const order = s.seen.filter((x) => x.url === "/v1/projects/desk/shared-agent").map((x) => x.method);
  assert.deepEqual(order.slice(0, 2), ["GET", "POST"]);
});

test("shared watch: the reconnect sends the id of the last whole frame (a frame cut mid-way is not counted)", async () => {
  const { stream } = await import("./fake-platform.ts");
  const { spawn } = await import("node:child_process");
  const ids: (string | undefined)[] = [];
  const s = await serve({
    "/v1/projects/desk/shared-agent/stream": () => stream((write, end, headers) => {
      ids.push(headers["last-event-id"] as string | undefined);
      if (ids.length === 1) {
        write(ev("state", STATE()));
        write(ev("live", { turn: "t1", seq: 1, kind: "text", text: "one" }, "t1:1"));
        write('id: t1:2\nevent: live\ndata: {"turn":"t1","se');
        end();
      }
    }),
  });
  const child = spawn((process.env.KODER_RUNTIME || process.execPath), [new URL("../bin/foldrun.mjs", import.meta.url).pathname, "sessions", "shared", "watch", "--to", "desk", "--url", s.url, "--token", "k"], { env: { ...process.env, FOLDRUN_HOME: "/nonexistent/foldrun-home", FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1" } });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (out += d));
  const end = Date.now() + 10_000;
  while (ids.length < 2 && Date.now() < end) await new Promise((r) => setTimeout(r, 25));
  child.kill("SIGINT");
  const code = await new Promise<number>((r) => child.on("close", (c) => r(c ?? 1)));
  s.close();
  assert.deepEqual(ids.slice(0, 2), [undefined, "t1:1"], out);
  assert.equal(code, 0, out);
});

test("shared watch: Ctrl-C while the stream has not answered yet ends at once (the fetch is aborted)", async () => {
  const { spawn } = await import("node:child_process");
  const s = await serve({ "/v1/projects/desk/shared-agent/stream": () => new Promise(() => {}) });
  const child = spawn((process.env.KODER_RUNTIME || process.execPath), [new URL("../bin/foldrun.mjs", import.meta.url).pathname, "sessions", "shared", "watch", "--to", "desk", "--url", s.url, "--token", "k"], { env: { ...process.env, FOLDRUN_HOME: "/nonexistent/foldrun-home", FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1" } });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (out += d));
  const end = Date.now() + 10_000;
  while (!s.seen.some((x) => x.url.endsWith("/stream")) && Date.now() < end) await new Promise((r) => setTimeout(r, 25));
  const at0 = Date.now();
  child.kill("SIGINT");
  const code = await new Promise<number>((r) => { const t = setTimeout(() => { child.kill("SIGKILL"); r(-1); }, 5_000); child.on("close", (c) => { clearTimeout(t); r(c ?? 1); }); });
  s.close();
  assert.equal(code, 0, out);
  assert.ok(Date.now() - at0 < 4_000, out);
});

// ---- FOL-690, Codex r2 ----

test("the shared window's commands are one decided list: every koder command is allowed or refused, nothing in between", async () => {
  const { CODE_COMMANDS, SHARED_WINDOW_ALLOWED, SHARED_WINDOW_REFUSED, sharedWindowAllows } = await import("../src/code-session.mjs");
  const names = [...new Set(CODE_COMMANDS.map(([n]: any) => String(n).split(/\s/)[0]))];
  for (const n of names) {
    const inAllowed = SHARED_WINDOW_ALLOWED.includes(n);
    const inRefused = SHARED_WINDOW_REFUSED.includes(n);
    assert.ok(inAllowed !== inRefused, `${n}: decide whether it runs in a shared window (SHARED_WINDOW_ALLOWED or SHARED_WINDOW_REFUSED in src/code-session.mjs)`);
  }
  for (const n of [...SHARED_WINDOW_ALLOWED, ...SHARED_WINDOW_REFUSED]) assert.ok(names.includes(n), `${n} is not a command any more`);
  // The private conversation's own forms are refused even under an allowed command.
  for (const [n, r] of [["#send", "code-x hi"], ["#messages", ""], ["#trust", "trust code-x"], ["#thread", "code-x"], ["#jobs", ""], ["#cost", ""], ["#context", ""], ["/export", "x.md"], ["/rename", "x"], ["/where", "cloud"], ["/sessions", "jobs"], ["/status", "line off"], ["#theme", "dark"], ["#theme", ""], ["#theme", "bell off"], ["#theme", "accent teal"]]) assert.equal(sharedWindowAllows(n, r), false, `${n} ${r}`);
  for (const [n, r] of [["/sessions", ""], ["#shared", "shared pull"], ["/resume", "1"], ["#new", ""], ["#search", "x"], ["/help", ""], ["/quit", ""], ["/status", ""], ["#theme", "line off"], ["#theme", "box on"], ["#theme", "jobs"], ["#usage", ""]]) assert.equal(sharedWindowAllows(n, r), true, `${n} ${r}`);
});

test("SSE parser: a frame ending in CR at the end of a chunk is dispatched at once; the LF that follows is not a second line", async () => {
  const { createSseParser } = await import("../src/shared-session.mjs");
  const got: string[] = [];
  const p = createSseParser((e: any) => got.push(e.data));
  p.feed("event: state\rdata: a\r\r");
  assert.deepEqual(got, ["a"]);
  p.feed("data: b\r");
  p.feed("\ndata: c\r\n\r\n");
  assert.deepEqual(got, ["a", "b\nc"]);
});

test("sharedView: an answer the live words did not hold prints in full", async () => {
  const { sharedView } = await import("../src/shared-session.mjs");
  const out: string[] = [];
  const v = sharedView({ c: noColour, plainText: plain, print: (l: string) => out.push(l) });
  const lines = Array.from({ length: 14 }, (_, i) => `line ${i + 1}`);
  v.history(STATE([]), 10);
  v.state(STATE([{ id: "a", kind: "turn", by: "Ana", mine: false, prompt: "go", status: "running", revision: null, at: "x" }]));
  v.live({ turn: "a", seq: 1, kind: "text", text: "Starting" });
  out.length = 0;
  v.state(STATE([{ id: "a", kind: "turn", by: "Ana", mine: false, prompt: "go", status: "done", answer: lines.join("\n"), revision: null, at: "x" }]));
  assert.deepEqual(out, [...lines.map((l) => `    ${l}`), "  no code changed"]);
});

test("followShared: a stream that goes quiet (not even a keepalive) is dropped and reopened, told it follows a drop", async () => {
  const { followShared } = await import("../src/shared-session.mjs");
  const { stream } = await import("./fake-platform.ts");
  const s = await serve({ "/v1/projects/desk/shared-agent/stream": () => stream((write) => write(ev("state", STATE()))) });
  const ac = new AbortController();
  const drops: unknown[] = [];
  await followShared({
    open: (_last: string | undefined, afterDrop?: boolean) => {
      drops.push(afterDrop);
      if (drops.length === 3) ac.abort();
      return fetch(`${s.url}/v1/projects/desk/shared-agent/stream`, { signal: ac.signal });
    },
    signal: ac.signal,
    idleMs: 150,
    sleep: () => new Promise((r) => setTimeout(r, 5)),
  });
  s.close();
  assert.deepEqual(drops.slice(0, 2), [false, true]);
});

test("shared send: the waiting line names who holds the turn now (a fresh read), not who held it before the POST", async () => {
  const { stream } = await import("./fake-platform.ts");
  let reads = 0;
  const mine = { id: "t10", kind: "turn", by: "Me", mine: true, prompt: "go", status: "done", answer: "ok", revision: null, at: "x" };
  const s = await serve({
    "/v1/projects/desk/agents": () => ({ agents: [{ name: "coder" }] }),
    "/v1/projects/desk/source": () => ({ content: "mine", sha256: "x" }),
    "GET /v1/projects/desk/shared-agent": () => (++reads === 1 ? STATE([], { by: "Ana" }) : STATE([], { by: "Bijan" })),
    "POST /v1/projects/desk/shared-agent": () => ({ __status: 202, body: { ok: true, turn: "t10", queued: true, position: 1, runId: null } }),
    "/v1/projects/desk/shared-agent/stream": () => stream((write, end) => { write(ev("state", STATE([mine]))); end(); }),
  });
  const r = await at(s.url, "sessions", "shared", "send", "go", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /waits for Bijan's turn/);
  assert.doesNotMatch(r.out, /Ana's turn/);
});

test("followShared: `end` with reason access stops for good — no reconnect; shared watch says so and exits 1", async () => {
  const { followShared } = await import("../src/shared-session.mjs");
  const { stream } = await import("./fake-platform.ts");
  const s = await serve({ "/v1/projects/desk/shared-agent/stream": () => stream((write, end) => { write(ev("state", STATE())); write(ev("end", { reason: "access" })); end(); }) });
  let opens = 0;
  await assert.rejects(followShared({ open: () => { opens++; return fetch(`${s.url}/v1/projects/desk/shared-agent/stream`); }, signal: new AbortController().signal, sleep: async () => {} }), (e: any) => e.access === true);
  assert.equal(opens, 1);
  const r = await at(s.url, "sessions", "shared", "watch", "--to", "desk");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /you no longer have access to the shared session of desk/);
  assert.equal(s.seen.filter((x) => x.url.endsWith("/stream")).length, 2);
});

test("shared send: a turn whose claim was lost (409 not_started) says to send it again", async () => {
  const s = await serve({
    "/v1/projects/desk/agents": () => ({ agents: [{ name: "coder" }] }),
    "/v1/projects/desk/source": () => ({ content: "mine", sha256: "x" }),
    "GET /v1/projects/desk/shared-agent": () => STATE([]),
    "POST /v1/projects/desk/shared-agent": () => failing(409, { error: "lost", code: "not_started" }),
  });
  const r = await at(s.url, "sessions", "shared", "send", "go", "--to", "desk");
  s.close();
  assert.notEqual(r.code, 0);
  assert.match(r.out, /the turn could not start — send it again/);
});

test("shared send: a start the account cannot take now waits with its reason, and is followed to its end (not an error)", async () => {
  const { stream } = await import("./fake-platform.ts");
  const mine = { id: "t11", kind: "turn", by: "Me", mine: true, prompt: "go", status: "done", answer: "ok", revision: null, at: "x" };
  const s = await serve({
    "/v1/projects/desk/agents": () => ({ agents: [{ name: "coder" }] }),
    "/v1/projects/desk/source": () => ({ content: "mine", sha256: "x" }),
    "GET /v1/projects/desk/shared-agent": () => STATE([]),
    "POST /v1/projects/desk/shared-agent": () => ({ __status: 202, body: { ok: true, turn: "t11", queued: true, position: 1, runId: null, held: "runs are paused for this account" } }),
    "/v1/projects/desk/shared-agent/stream": () => stream((write, end) => { write(ev("state", STATE([mine]))); end(); }),
  });
  const r = await at(s.url, "sessions", "shared", "send", "go", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /waits — runs are paused for this account/);
  assert.match(r.out, /ok/);
  assert.equal(s.seen.filter((x) => x.method === "GET" && x.url === "/v1/projects/desk/shared-agent").length, 1, "no fresh read for a held start");
});

test("shared send: a replayed request of a start that never ran (409 not_started, replayed) says to send it again", async () => {
  const s = await serve({
    "/v1/projects/desk/agents": () => ({ agents: [{ name: "coder" }] }),
    "/v1/projects/desk/source": () => ({ content: "mine", sha256: "x" }),
    "GET /v1/projects/desk/shared-agent": () => STATE([]),
    "POST /v1/projects/desk/shared-agent": () => failing(409, { error: "did not start", code: "not_started", replayed: true }),
  });
  const r = await at(s.url, "sessions", "shared", "send", "go", "--to", "desk");
  s.close();
  assert.notEqual(r.code, 0);
  assert.match(r.out, /the turn could not start — send it again/);
});

test("sharedView: a waiting turn stopped before its run existed shows as stopped", async () => {
  const { sharedView } = await import("../src/shared-session.mjs");
  const out: string[] = [];
  const v = sharedView({ c: noColour, plainText: plain, print: (l: string) => out.push(l) });
  const w = { id: "w", kind: "turn", by: "Ana", mine: false, prompt: "later", status: "waiting", revision: null, at: "x" };
  v.history(STATE([]), 10);
  v.state(STATE([w]));
  out.length = 0;
  v.state(STATE([{ ...w, status: "stopped" }]));
  assert.deepEqual(out, ["  Ana: later", "  stopped"]);
});

test("followShared: an open that never answers (no headers) is a drop after idleMs: aborted, and the next open follows a drop", async () => {
  const { followShared } = await import("../src/shared-session.mjs");
  const http = await import("node:http");
  const hung = http.createServer(() => {});
  await new Promise<void>((r) => hung.listen(0, "127.0.0.1", () => r()));
  const port = (hung.address() as any).port;
  const ac = new AbortController();
  const seen: { afterDrop: unknown; aborted: () => boolean }[] = [];
  await followShared({
    open: (_last: string | undefined, afterDrop?: boolean, sig?: AbortSignal) => {
      seen.push({ afterDrop, aborted: () => Boolean(sig?.aborted) });
      if (seen.length === 2) ac.abort();
      return fetch(`http://127.0.0.1:${port}/stream`, { signal: sig });
    },
    signal: ac.signal,
    idleMs: 150,
    sleep: () => new Promise((r) => setTimeout(r, 5)),
  });
  hung.closeAllConnections?.();
  hung.close();
  assert.equal(seen.length, 2);
  assert.equal(seen[0].afterDrop, false);
  assert.equal(seen[0].aborted(), true, "the silent open was aborted");
  assert.equal(seen[1].afterDrop, true);
});

test("shared watch (standalone): the profile signed in as another account mid-stream stops it with one line, no request as the new account", async () => {
  const { stream } = await import("./fake-platform.ts");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const ends: (() => void)[] = [];
  const s = await serve({
    "GET /v1/projects/desk/shared-agent/stream": () => stream((write, end) => { ends.push(end); write(ev("state", STATE())); }),
  });
  const creds = (account: string, email: string, token: string) => fs.writeFileSync(path.join(home, "credentials.json"), JSON.stringify({ current: "acme", profiles: { acme: { url: s.url, token, account, email } } }), { mode: 0o600 });
  creds("acme", "ana@example.com", "fr_api_acme");
  const run = cli(["sessions", "shared", "watch", "--to", "desk", "--profile", "acme"], { env: { FOLDRUN_HOME: home } });
  for (let i = 0; i < 200 && !ends.length; i++) await new Promise((r) => setTimeout(r, 25));
  assert.equal(ends.length, 1, "the watch opened its stream");
  creds("other-co", "bo@example.com", "fr_api_other");
  ends[0]();
  const r = await run;
  const opened = s.seen.filter((x) => x.url.endsWith("/shared-agent/stream")).length;
  const auths = s.seen.map((x: any) => String(x.headers?.authorization ?? ""));
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /now signs in as bo@example\.com[\s\S]*stopped following the shared session \(it was opened as acme · ana@example\.com · acme\)/);
  assert.equal(opened, 1, "no stream opened as the other account");
  assert.ok(auths.some((a) => a.includes("fr_api_acme")), "opened as acme");
  assert.ok(!auths.some((a) => a.includes("fr_api_other")), "nothing sent as the other account");
});

test("shared watch (standalone, no --profile): `current` switched to another profile mid-stream — the reconnect still sends the first profile's key", async () => {
  const { stream } = await import("./fake-platform.ts");
  const { spawn } = await import("node:child_process");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const ends: (() => void)[] = [];
  const s = await serve({
    "GET /v1/projects/desk/shared-agent/stream": () => stream((write, end) => { ends.push(end); write(ev("state", STATE())); }),
  });
  const creds = (current: string) => fs.writeFileSync(path.join(home, "credentials.json"), JSON.stringify({ current, profiles: { a: { url: s.url, token: "fr_api_aaa", account: "acme", email: "ana@example.com" }, b: { url: s.url, token: "fr_api_bbb", account: "other-co", email: "bo@example.com" } } }), { mode: 0o600 });
  creds("a");
  const child = spawn((process.env.KODER_RUNTIME || process.execPath), [path.join(import.meta.dirname, "..", "bin", "foldrun.mjs"), "sessions", "shared", "watch", "--to", "desk"], { env: { ...process.env, FOLDRUN_HOME: home, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1" } });
  let out = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (out += d));
  try {
    for (let i = 0; i < 200 && !ends.length; i++) await new Promise((r) => setTimeout(r, 25));
    assert.equal(ends.length, 1, out);
    creds("b");
    ends[0]();
    for (let i = 0; i < 200 && ends.length < 2 && child.exitCode === null; i++) await new Promise((r) => setTimeout(r, 25));
  } finally {
    child.kill("SIGKILL");
  }
  const auths = s.seen.filter((x: any) => x.url.endsWith("/shared-agent/stream")).map((x: any) => String(x.headers?.authorization ?? ""));
  s.close();
  assert.equal(auths.length, 2, `reconnected as the same profile: ${out}`);
  assert.deepEqual(auths, ["Bearer fr_api_aaa", "Bearer fr_api_aaa"]);
});

test("shared send: the profile switched during the baseline read — the POST still goes as the profile the command started with, or the command stops; never as the other", async () => {
  const { stream } = await import("./fake-platform.ts");
  for (const how of ["current", "same-name"] as const) {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
    let s: any;
    const write = (current: string, aAccount = "acme", aEmail = "ana@example.com", aToken = "fr_api_aaa") => fs.writeFileSync(path.join(home, "credentials.json"), JSON.stringify({ current, profiles: { a: { url: s.url, token: aToken, account: aAccount, email: aEmail }, b: { url: s.url, token: "fr_api_bbb", account: "other-co", email: "bo@example.com" } } }), { mode: 0o600 });
    const mine = { id: "t20", kind: "turn", by: "Me", mine: true, prompt: "go", status: "done", answer: "ok", revision: null, at: "x" };
    s = await serve({
      "/v1/projects/desk/agents": () => ({ agents: [{ name: "coder" }] }),
      "/v1/projects/desk/source": () => ({ content: "mine", sha256: "x" }),
      "GET /v1/projects/desk/shared-agent": () => {
        // Another terminal signs in meanwhile: `current` moves to b, or a itself becomes another person.
        if (how === "current") write("b");
        else write("a", "other-co", "bo@example.com", "fr_api_ccc");
        return STATE([]);
      },
      "POST /v1/projects/desk/shared-agent": () => ({ __status: 202, body: { ok: true, turn: "t20", queued: false, runId: "r", revision: 1 } }),
      "/v1/projects/desk/shared-agent/stream": () => stream((w, end) => { w(ev("state", STATE([mine]))); end(); }),
    });
    write("a");
    const r = await cli(["sessions", "shared", "send", "go", "--to", "desk"], { env: { FOLDRUN_HOME: home } });
    const posts = s.seen.filter((x: any) => x.method === "POST" && x.url === "/v1/projects/desk/shared-agent");
    const auths = s.seen.map((x: any) => String(x.headers?.authorization ?? ""));
    s.close();
    assert.ok(!auths.some((a: string) => a.includes("fr_api_bbb") || a.includes("fr_api_ccc")), `${how}: nothing sent as another identity: ${auths.join(", ")}`);
    if (how === "current") {
      assert.equal(r.code, 0, r.out);
      assert.equal(posts.length, 1);
      assert.equal(posts[0].headers.authorization, "Bearer fr_api_aaa");
    } else {
      assert.notEqual(r.code, 0, r.out);
      assert.equal(posts.length, 0, "no turn started as the other person");
      assert.match(r.out, /now signs in as bo@example\.com/);
    }
  }
});

// FOL-689: joining another team's shared session with the person's own sign-in — no second login.
const teamPlatform = async (opts: { secondKeyAnswers?: boolean } = {}) => {
  const who = (h: any) => String(h?.authorization ?? "");
  return serve({
    "/v1/me/invites": () => ({ invites: [{ id: "i9", account: "acme", role: "editor" }] }),
    "POST /v1/me/invites/i9": () => ({ account: "acme", role: "editor" }),
    "/v1/me": (_b, _q, h) =>
      who(h).includes("fr_api_acme") ? (opts.secondKeyAnswers === false ? failing(401, { error: "invalid API key" }) : { account: "acme", actor: { id: "k2", kind: "key" } }) : { account: "mine", actor: { id: "k1", kind: "key" } },
    "POST /v1/cli/organization": (b) => ({ key: "fr_api_acme_new", organization: JSON.parse(b).organization, email: "bijan@example.com", role: "editor", workspaces: ["desk"], expiresAt: null }),
    "/v1/projects/desk/shared-agent": () => STATE([{ id: "t1", kind: "turn", by: "Ana", mine: false, prompt: "add a login page", status: "done", answer: "added it", revision: 1, at: "2026-12-02T10:00:00Z" }]),
    "DELETE /v1/keys": () => ({ ok: true }),
  });
};
const homeWith = (url: string, extra: Record<string, unknown> = {}) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  fs.writeFileSync(path.join(home, "credentials.json"), JSON.stringify({ current: "mine", profiles: { mine: { url, token: "fr_api_mine", account: "mine", email: "bijan@example.com", minted: true }, ...extra } }), { mode: 0o600 });
  return home;
};
const readCreds = (home: string) => JSON.parse(fs.readFileSync(path.join(home, "credentials.json"), "utf8"));

test("join another team (FOL-689): a sign-in there is made from this one, kept beside it, and the session read with it", async () => {
  const s = await teamPlatform();
  const home = homeWith(s.url);
  const cfg = fs.mkdtempSync(path.join(os.tmpdir(), "cfg-"));
  const r = await cli(["sessions", "join", "acme/desk"], { cwd: fs.mkdtempSync(path.join(os.tmpdir(), "join-")), env: { FOLDRUN_HOME: home, FOLDRUN_CONFIG_DIR: cfg } });
  s.close();
  assert.equal(r.code, 0, r.out);
  const mint = s.seen.find((x) => x.method === "POST" && x.url === "/v1/cli/organization");
  assert.ok(mint, "asked for a sign-in in acme");
  assert.equal(JSON.parse(mint.body).organization, "acme");
  assert.match(String(mint.headers.authorization), /fr_api_mine/, "asked with this machine's own sign-in");
  const read = s.seen.find((x) => x.url === "/v1/projects/desk/shared-agent");
  assert.match(String(read?.headers.authorization), /fr_api_acme_new/, "the session is read as acme, never as the own team");
  const creds = readCreds(home);
  assert.equal(creds.current, "mine", "the person's own team stays the current one");
  const kept = Object.values(creds.profiles).find((p: any) => p.account === "acme") as any;
  assert.equal(kept.token, "fr_api_acme_new");
  assert.equal(kept.from, "mine");
  assert.match(r.out, /signed in to acme with your own sign-in/);
  assert.match(r.out, /shared session of acme\/desk/, "the session is named with its team");
  assert.match(r.out, /add a login page/);
  const joined = JSON.parse(fs.readFileSync(path.join(cfg, "shared-joined.json"), "utf8"));
  assert.deepEqual(Object.values(joined).map((j: any) => `${j.account}/${j.project}:${j.profile}`), [`acme/desk:${Object.keys(creds.profiles).find((n) => creds.profiles[n].account === "acme")}`]);
});

test("join another organization on a legacy platform sends and reads the team field", async (t) => {
  const url = "https://old-session.example.test";
  const home = homeWith(url);
  const vars = { FOLDRUN_HOME: home, FOLDRUN_CONFIG_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "cfg-")) };
  for (const [name, value] of Object.entries(vars)) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
  const requests: { path: string; headers: Headers }[] = [];
  t.mock.method(globalThis, "fetch", async (input: URL | string, init?: RequestInit) => {
    const { pathname } = new URL(input);
    const headers = new Headers(init?.headers);
    const inAcme = headers.get("authorization") === "Bearer fr_api_acme_new";
    switch (pathname) {
      case "/v1/me/invites": return Response.json({ invites: [] });
      case "/v1/me": return Response.json({ account: inAcme ? "acme" : "mine", actor: { id: "key", kind: "key" } });
      case "/v1/version": return Response.json({ api: "2026-12-23" });
      case "/v1/cli/organization":
        requests.push({ path: pathname, headers });
        assert.equal(JSON.parse(String(init?.body)).organization, "acme");
        return Response.json({ error: "no route" }, { status: 404 });
      case "/v1/cli/team": {
        requests.push({ path: pathname, headers });
        const { hostname, ...body } = JSON.parse(String(init?.body));
        assert.equal(typeof hostname, "string");
        assert.deepEqual(body, { team: "acme" });
        return Response.json({ key: "fr_api_acme_new", team: "acme", email: "bijan@example.com", role: "editor" });
      }
      case "/v1/projects/desk/shared-agent":
        assert.ok(inAcme, "reads the session with the minted sign-in");
        return Response.json(STATE());
      default: assert.fail(`unexpected request to ${input}`);
    }
  });
  assert.equal(await runCommand("sessions", ["join", "acme/desk"], { url }, process.cwd(), null), 0);
  assert.equal(readCreds(home).profiles.acme.account, "acme");
  assert.equal(readCreds(home).profiles.acme.token, "fr_api_acme_new");
  assert.equal(readCreds(home).current, "mine");
  assert.deepEqual(requests.map((x) => x.path), ["/v1/cli/organization", "/v1/cli/team"]);
  assert.ok(requests[0].headers.has("idempotency-key"));
  assert.equal(requests[0].headers.get("idempotency-key"), requests[1].headers.get("idempotency-key"));
});

test("join again: the sign-in already kept for that team is used, no new one made; a dead one is replaced", async () => {
  for (const alive of [true, false]) {
    const s = await teamPlatform({ secondKeyAnswers: alive });
    const home = homeWith(s.url, { acme: { url: s.url, token: "fr_api_acme_old", account: "acme", email: "bijan@example.com", minted: true, from: "mine" } });
    const r = await cli(["sessions", "join", "acme/desk"], { env: { FOLDRUN_HOME: home, FOLDRUN_CONFIG_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "cfg-")) } });
    s.close();
    assert.equal(r.code, 0, r.out);
    const minted = s.seen.some((x) => x.url === "/v1/cli/organization");
    assert.equal(minted, !alive, alive ? "the live one is reused" : "a dead one is replaced");
    assert.equal(readCreds(home).profiles.acme.token, alive ? "fr_api_acme_old" : "fr_api_acme_new", "the same profile, not a second one");
    assert.equal(Object.keys(readCreds(home).profiles).length, 2);
  }
});

test("logout of the own sign-in signs out of the teams joined from it, and forgets their sessions", async () => {
  const s = await teamPlatform();
  const cfg = fs.mkdtempSync(path.join(os.tmpdir(), "cfg-"));
  const home = homeWith(s.url, { acme: { url: s.url, token: "fr_api_acme_old", account: "acme", email: "bijan@example.com", minted: true, from: "mine" }, other: { url: s.url, token: "fr_api_other", account: "other", email: "bijan@example.com" } });
  fs.writeFileSync(path.join(cfg, "shared-joined.json"), JSON.stringify({ [`${s.url}|acme/desk`]: { url: s.url, account: "acme", project: "desk", profile: "acme", at: "x" } }));
  const r = await cli(["logout"], { env: { FOLDRUN_HOME: home, FOLDRUN_CONFIG_DIR: cfg } });
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(Object.keys(readCreds(home).profiles), ["other"], "a profile not made from it stays");
  assert.equal(s.seen.filter((x) => x.method === "DELETE" && x.url === "/v1/keys").length, 2, "both keys revoked");
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(cfg, "shared-joined.json"), "utf8")), {});
});

test("join another team: another person's sign-in of that team on this computer is never touched; a failure other than a refusal makes nothing", async () => {
  const s = await teamPlatform();
  const home = homeWith(s.url, { acme: { url: s.url, token: "fr_api_acme_ana", account: "acme", email: "ana@example.com", minted: true } });
  const r = await cli(["sessions", "join", "acme/desk"], { env: { FOLDRUN_HOME: home, FOLDRUN_CONFIG_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "cfg-")) } });
  s.close();
  assert.equal(r.code, 0, r.out);
  const creds = readCreds(home);
  assert.equal(creds.profiles.acme.token, "fr_api_acme_ana", "Ana's sign-in is left as it was");
  assert.equal(creds.profiles.acme.from, undefined);
  const mine = Object.entries(creds.profiles).find(([n, p]: any) => n !== "acme" && p.account === "acme") as any;
  assert.ok(mine, "Bijan's own is a profile of its own");
  assert.equal(mine[1].token, "fr_api_acme_new");

  // Bijan's own acme sign-in exists, and the platform fails (500) asking about it: nothing is minted or replaced.
  const t = await serve({
    "/v1/me/invites": () => ({ invites: [] }),
    "/v1/me": (_b, _q, h) => (String(h?.authorization ?? "").includes("fr_api_acme_old") ? failing(500, { error: "boom" }) : { account: "mine", actor: { id: "k1", kind: "key" } }),
    "POST /v1/cli/organization": () => ({ key: "fr_api_acme_new", organization: "acme", email: "bijan@example.com", role: "editor" }),
  });
  const home2 = homeWith(t.url, { acme: { url: t.url, token: "fr_api_acme_old", account: "acme", email: "bijan@example.com", minted: true, from: "mine" } });
  const r2 = await cli(["sessions", "join", "acme/desk"], { env: { FOLDRUN_HOME: home2, FOLDRUN_CONFIG_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "cfg-")), FOLDRUN_RETRIES: "0" } });
  t.close();
  assert.notEqual(r2.code, 0, r2.out);
  assert.ok(!t.seen.some((x) => x.url === "/v1/cli/organization"), "no sign-in made on a failure that is not a refusal");
  assert.equal(readCreds(home2).profiles.acme.token, "fr_api_acme_old");
});

test("sharedView (FOL-688): joins since the oldest turn shown go among the turns in time order; a new join is said once", async () => {
  const { sharedView } = await import("../src/shared-session.mjs");
  const out: string[] = [];
  const view = sharedView({ c: noColour, plainText: plain, print: (l: string) => out.push(l) });
  const t1 = { id: "t1", kind: "turn", by: "Ana", mine: false, prompt: "first", status: "done", answer: "ok", revision: 1, at: "2026-12-08T10:00:00Z" };
  const t2 = { id: "t2", kind: "turn", by: "Ana", mine: false, prompt: "second", status: "done", answer: "ok", revision: 2, at: "2026-12-08T10:10:00Z" };
  const old = { by: "Old", mine: false, at: "2026-12-01T00:00:00Z" };
  const bijan = { by: "Bijan", mine: false, at: "2026-12-08T10:05:00Z" };
  view.history({ ...STATE([t1, t2]), members: [old, bijan] }, 10);
  const text = out.join("\n");
  assert.ok(!/Old joined/.test(text), "a join before the oldest turn shown is not listed");
  assert.ok(text.indexOf("first") < text.indexOf("Bijan joined") && text.indexOf("Bijan joined") < text.indexOf("second"), text);
  out.length = 0;
  const sara = { by: "Sara", mine: false, at: "2026-12-08T10:20:00Z" };
  view.state({ ...STATE([t1, t2]), members: [old, bijan, sara] });
  view.state({ ...STATE([t1, t2]), members: [old, bijan, sara] });
  assert.deepEqual(out, ["  Sara joined"]);
  out.length = 0;
  view.state({ ...STATE([t1, t2]), members: [old, bijan, { ...sara, by: "Sara Karimi" }] });
  assert.deepEqual(out, [], "a member who renamed is not joined again");
  view.state({ ...STATE([t1, t2]), members: [old, bijan, sara, { by: "me@x.io", mine: true, at: "2026-12-08T10:30:00Z" }] });
  assert.deepEqual(out, ["  you joined"]);
});

test("sharedNotices (FOL-688): one line for what others did — joined, started, ended with its revision, published; never the reader's own", async () => {
  const { sharedNotices } = await import("../src/shared-session.mjs");
  const before = {
    members: [{ by: "Ana", mine: false, at: "a" }],
    turns: [
      { id: "t1", kind: "turn", by: "Ana", mine: false, prompt: "x", status: "running" },
      { id: "t2", kind: "turn", by: "Bijan", mine: false, prompt: "y", status: "waiting" },
      { id: "t3", kind: "turn", by: "me", mine: true, prompt: "z", status: "waiting" },
    ],
  };
  const after = {
    members: [{ by: "Ana", mine: false, at: "a" }, { by: "Sara", mine: false, at: "b" }, { by: "me", mine: true, at: "c" }],
    turns: [
      { id: "t1", kind: "turn", by: "Ana", mine: false, prompt: "x", status: "done", revision: 4 },
      { id: "t2", kind: "turn", by: "Bijan", mine: false, prompt: "style the header\nmore", status: "running" },
      { id: "t3", kind: "turn", by: "me", mine: true, prompt: "z", status: "running" },
      { id: "p1", kind: "publish", by: "Sara", mine: false, status: "done", revision: 5 },
    ],
  };
  assert.deepEqual(sharedNotices(before, after, plain), [
    "Sara joined",
    "Ana's turn ended → revision 4",
    "Bijan started a turn: style the header",
    "Sara published code → revision 5",
  ]);
  assert.deepEqual(sharedNotices(after, after, plain), [], "nothing new, nothing said");
});

test("shared all (FOL-688): every shared session the person can reach, in every organization, with what is new — no project needed", async () => {
  const sessions = [
    { team: "acme", project: "web", current: false, revision: 3, busy: null, lastAt: "2026-12-08T10:00:00Z", joinedAt: "x", seenAt: "y", unseen: 3, unseenBy: ["Bijan", "Ana"] },
    { team: "mine", project: "desk", current: true, revision: 0, busy: { by: "Sara", mine: false }, lastAt: null, joinedAt: null, seenAt: null, unseen: 0, unseenBy: [] },
  ];
  const s = await serve({ "GET /v1/me/shared": () => ({ sessions }) });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "shared-all-"));
  const r = await cli(["sessions", "shared", "all", "--url", s.url, "--token", "k"], { cwd: home });
  const j = await cli(["sessions", "shared", "all", "--json", "--url", s.url, "--token", "k"], { cwd: home });
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /acme\/web — 3 new since you last looked from Bijan, Ana · revision 3/);
  assert.match(r.out, /mine\/desk \(this organization\) — Sara's turn is running/);
  assert.deepEqual(JSON.parse(j.out.slice(j.out.indexOf("[\n"), j.out.lastIndexOf("]") + 1)), sessions);
});

test("shared (FOL-688): reading the history is a look, and who joined is listed", async () => {
  const s = await serve({
    "/v1/me": () => ME,
    "GET /v1/projects/desk/shared-agent": () => ({ ...STATE([]), members: [{ by: "Ana", mine: false, at: "a" }, { by: "me@x.io", mine: true, at: "b" }] }),
    "POST /v1/projects/desk/shared-agent/seen": () => ({ ok: true, joined: false, joinedAt: null, seenBefore: null }),
  });
  const r = await at(s.url, "sessions", "shared", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /joined: Ana, you/);
  const look = s.seen.find((x) => x.method === "POST" && x.url === "/v1/projects/desk/shared-agent/seen");
  assert.ok(look, "a look was marked");
  assert.deepEqual(JSON.parse(look!.body), {}, "reading is a look, not a join");
});
