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
    "GET /v1/team": () => ({ members: [{ id: "u1", email: "me@x.io", role: "admin", workspaces: null }] }),
    "POST /v1/team": () => ({ id: "inv1", email: "ben@x.io", role: "editor", workspaces: ["desk"], sent: true }),
  });
  const r = await at(s.url, "sessions", "share", "ben@x.io", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  const post = s.seen.find((x) => x.method === "POST" && x.url === "/v1/team")!;
  assert.deepEqual(JSON.parse(post.body), { email: "ben@x.io", role: "editor", workspaces: ["desk"] });
  assert.match(r.out, /foldrun sessions join acme\/desk/);
});

test("share: a member without this project is given it, nobody is re-invited", async () => {
  const s = await serve({
    "/v1/me": () => ME,
    "GET /v1/team": () => ({ members: [{ id: "u2", email: "ben@x.io", role: "editor", workspaces: ["other"] }] }),
    "PATCH /v1/team/members/u2": () => ({ ok: true }),
  });
  const r = await at(s.url, "sessions", "share", "ben@x.io", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.ok(!s.seen.some((x) => x.method === "POST" && x.url === "/v1/team"));
  assert.deepEqual(JSON.parse(s.seen.find((x) => x.method === "PATCH")!.body), { workspaces: ["other", "desk"] });
});

test("share: a viewer already in the project is told the command that lets them take turns", async () => {
  const s = await serve({
    "/v1/me": () => ME,
    "GET /v1/team": () => ({ members: [{ id: "u2", email: "ben@x.io", role: "viewer", workspaces: ["desk"] }] }),
  });
  const r = await at(s.url, "sessions", "share", "ben@x.io", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /as a viewer \(reads only\) — `foldrun team role ben@x\.io editor`/);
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
    "/v1/workspaces/desk/shared-agent": () => STATE([{ id: "t1", kind: "turn", by: "Ana", mine: false, prompt: "add a login page", status: "done", answer: "added it", revision: 1, at: "2026-12-02T10:00:00Z" }]),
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
    "/v1/workspaces/desk/agents": () => ({ agents: [{ name: "coder" }] }),
    "/v1/workspaces/desk/source": () => ({ content: "mine", sha256: "x" }),
    "POST /v1/workspaces/desk/shared-agent": () => ({ ok: true, turn: "t2", runId: "run-x", revision: 1 }),
    "GET /v1/workspaces/desk/shared-agent": () =>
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
  const s = await serve({ "/v1/workspaces/desk/agents": () => ({ agents: [{ name: "coder" }] }), "/v1/workspaces/desk/source": () => ({ content: "mine" }), "POST /v1/workspaces/desk/shared-agent": () => failing(409, { error: "Ana is running a turn of the shared agent — wait for it to finish, then send again", code: "busy" }) });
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
    "GET /v1/workspaces/desk/shared-agent/revision": () => raw(archive, "application/gzip", { "x-foldrun-revision": "4" }),
    "POST /v1/workspaces/desk/snapshots": () => ({ snapshotId: "b".repeat(64), files: 2, bytes: 10 }),
    "POST /v1/workspaces/desk/shared-agent/revision": () => ({ ok: true, published: true, revision: 5 }),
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
  const s = await serve({ "GET /v1/workspaces/desk/shared-agent/revision": () => raw(packSnapshot(rev).archive, "application/gzip", { "x-foldrun-revision": String(n) }) });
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
  const run = (extra: Record<string, string>) => spawnSync(process.execPath, [new URL("../bin/foldrun.mjs", import.meta.url).pathname, "sessions", "shared", "--to", "w"], { env: { PATH: process.env.PATH ?? "", HOME: home, FOLDRUN_CONFIG_DIR: home, ...extra }, encoding: "utf8" });
  const inside = run({ FOLDRUN_IN_SANDBOX: "1" });
  assert.match(inside.stderr + inside.stdout, /koder's sandbox hides[\s\S]*outside the sandbox/);
  const plain = run({});
  assert.match(plain.stderr + plain.stdout, /reads a running platform — `foldrun login`/);
});
