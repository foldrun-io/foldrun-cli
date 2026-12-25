// `foldrun snapshot push` — a git folder packed, checked for secrets before it
// leaves, and sent to POST …/snapshots (Part B3).
//
//   node --test tests/cli-snapshot.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { serve, at, cli } from "./fake-platform.ts";

const { unpackSnapshot } = await import("@foldrun/core/snapshot-archive");

function repo(files: Record<string, string>, ignore = ""): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-cli-snap-"));
  execFileSync("git", ["init", "-q", d]);
  for (const [p, t] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(d, p)), { recursive: true });
    fs.writeFileSync(path.join(d, p), t);
  }
  if (ignore) fs.writeFileSync(path.join(d, ".gitignore"), ignore);
  return d;
}

test("what git would commit goes — ignored files and links stay out, the exec bit is kept — and nothing is sent on --dry-run", async () => {
  const d = repo({ "src/index.ts": "export const x = 1;\n", "run.sh": "#!/bin/sh\necho hi\n", "dist/out.js": "built", "node_modules/a/i.js": "dep" }, "dist/\nnode_modules/\n");
  fs.chmodSync(path.join(d, "run.sh"), 0o755);
  fs.symlinkSync("src/index.ts", path.join(d, "link.ts"));
  const out = path.join(d, "..", `${path.basename(d)}.tar.gz`);
  const s = await serve({});
  const r = await at(s.url, "snapshot", "push", d, "--to", "desk", "--dry-run", "--out", out, "--json");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.equal(s.seen.length, 0, "a dry run sends nothing");
  const plan = JSON.parse(r.out);
  assert.deepEqual(plan.leftOut, ["link.ts (a link)"]);
  const { entries, sha256 } = unpackSnapshot(fs.readFileSync(out));
  assert.equal(sha256, plan.snapshotId);
  assert.deepEqual(entries.map((e) => e.path), [".gitignore", "run.sh", "src/index.ts"]);
  assert.equal(entries.find((e) => e.path === "run.sh")!.mode, 0o755);
});

test("push: the archive is the body, and the platform's answer is printed", async () => {
  const d = repo({ "a.txt": "hello\n" });
  const id = "a".repeat(64);
  const s = await serve({ "POST /v1/projects/desk/snapshots": () => ({ snapshotId: id, files: 1, bytes: 6, compressedBytes: 120, expiresAt: "2026-11-18T00:00:00.000Z", reused: false }) });
  const r = await at(s.url, "snapshot", "push", d, "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.equal(s.seen.length, 1);
  assert.equal(s.seen[0]!.headers["content-type"], "application/gzip");
  assert.ok(Number(s.seen[0]!.headers["content-length"]) > 0);
  assert.ok(s.seen[0]!.headers["idempotency-key"], "a write carries an Idempotency-Key");
  assert.match(r.out, new RegExp(`snapshot ${id}`));
  assert.match(r.out, /1 file, 6 bytes .*→ desk/);
});

test("a secret stops it before anything leaves the machine — named by file and line, never printed", async () => {
  const key = ["sk", "live", "abcdefghijklmnopqrstuvwxyzAB"].join("_");
  const d = repo({ "ok.txt": "fine\n", "config.ts": `// foldrun-ignore secret/hardcoded: test\nexport const k = "${key}";\n` });
  const s = await serve({});
  const r = await at(s.url, "snapshot", "push", d, "--to", "desk");
  s.close();
  assert.notEqual(r.code, 0);
  assert.equal(s.seen.length, 0, "nothing sent");
  assert.match(r.out, /config\.ts:2/);
  assert.match(r.out, /look.? like a secret/);
  assert.ok(!r.out.includes(key));
});

test("git that cannot be run is said as that, with why — never as a folder to `git init` with empty brackets (FOL-494, Codex)", async () => {
  const d = repo({ "ok.txt": "fine\n" });
  const s = await serve({});
  // No git on the PATH: the CLI itself is started by its own path.
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-cli-snap-nogit-"));
  const r = await cli(["snapshot", "push", d, "--to", "desk", "--url", s.url, "--token", "k"], { env: { PATH: empty } });
  s.close();
  assert.notEqual(r.code, 0);
  assert.equal(s.seen.length, 0, "nothing sent");
  assert.match(r.out, /git could not be run to list the folder's files, so the folder is not sent \(.*ENOENT/);
  assert.doesNotMatch(r.out, /git init|\(\)/);
});

test("not a git folder, an unknown verb, and --help (which runs nothing)", async () => {
  const plain = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-cli-snap-plain-"));
  fs.writeFileSync(path.join(plain, "x.txt"), "x");
  const s = await serve({});
  const r = await at(s.url, "snapshot", "push", plain, "--to", "desk");
  assert.notEqual(r.code, 0);
  assert.match(r.out, /not in a git repository/);
  const v = await at(s.url, "snapshot", "send");
  assert.notEqual(v.code, 0);
  assert.match(v.out, /foldrun snapshot push/);
  s.close();
  const h = await cli(["snapshot", "--help"]);
  assert.equal(h.code, 0);
  assert.match(h.out, /foldrun snapshot push \[dir\]/);
  assert.equal(s.seen.length, 0);
});

test("a tracked folder replaced by a link does not carry files from outside; a binary file is named as not checked (Codex)", async () => {
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-cli-snap-outside-"));
  fs.writeFileSync(path.join(outside, "private.txt"), "not yours\n");
  const d = repo({ "lib/private.txt": "tracked\n", "keep.txt": "k\n" });
  fs.writeFileSync(path.join(d, "logo.bin"), Buffer.from([0x89, 0x50, 0x00, 0x01, 0x02]));
  execFileSync("git", ["-C", d, "add", "-A"]);
  fs.rmSync(path.join(d, "lib"), { recursive: true });
  fs.symlinkSync(outside, path.join(d, "lib"));
  const out = path.join(outside, "a.tar.gz");
  const r = await cli(["snapshot", "push", d, "--to", "desk", "--dry-run", "--out", out, "--json"]);
  assert.equal(r.code, 0, r.out);
  const plan = JSON.parse(r.out);
  assert.deepEqual(plan.leftOut, ["lib (a link)", "lib/private.txt (under a link)"]);
  assert.deepEqual(plan.unscanned, ["logo.bin"]);
  const names = unpackSnapshot(fs.readFileSync(out)).entries.map((e) => e.path);
  assert.deepEqual(names, ["keep.txt", "logo.bin"]);
  const human = await cli(["snapshot", "push", d, "--to", "desk", "--dry-run"]);
  assert.match(human.out, /not checked for secrets \(binary\): logo\.bin/);
});

test("--out never replaces a file that is there unless --force (Codex)", async () => {
  const d = repo({ "a.txt": "a\n" });
  const out = path.join(d, "..", `${path.basename(d)}-keep.txt`);
  fs.writeFileSync(out, "precious\n");
  const r = await cli(["snapshot", "push", d, "--to", "desk", "--dry-run", "--out", out]);
  assert.notEqual(r.code, 0);
  assert.match(r.out, /already exists — --force replaces it/);
  assert.equal(fs.readFileSync(out, "utf8"), "precious\n");
  const f = await cli(["snapshot", "push", d, "--to", "desk", "--dry-run", "--out", out, "--force"]);
  assert.equal(f.code, 0, f.out);
  assert.equal(unpackSnapshot(fs.readFileSync(out)).entries.length, 1);
});

const DAY = 864e5;
const kept = (id: string, sentDaysAgo: number, more: object = {}) => ({ snapshotId: id.repeat(64), files: 2, bytes: 2048, compressedBytes: 300, createdAt: new Date(Date.now() - 30 * DAY).toISOString(), expiresAt: new Date(Date.now() + (7 - sentDaysAgo) * DAY).toISOString(), runIds: [], current: false, ...more });
const listed = (...snapshots: object[]) => ({ ok: true, snapshots, total: snapshots.length, organization: { unused: 3, maxUnused: 50, bytes: 4096, maxBytes: 2 ** 31 } });

test("list: each with what keeps it, and how full the organization is", async () => {
  const s = await serve({ "GET /v1/projects/desk/snapshots": () => listed(kept("a", 1), kept("b", 9, { runIds: ["r1", "r2"] }), kept("c", 2, { current: true })) });
  const r = await at(s.url, "snapshot", "list", "--to", "desk");
  const j = await at(s.url, "snapshot", "list", "--to", "desk", "--json");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /a{12} .*2 files, 2\.0KB · goes /);
  assert.match(r.out, /b{12} .*kept by 2 runs/);
  assert.match(r.out, /c{12} .*the shared session's code/);
  assert.match(r.out, /3 of 50 no run has used, 4\.0KB of 2\.00GB in all/);
  assert.equal(JSON.parse(j.stdout).total, 3);
});

test("rm <id>: needs --yes with no terminal; the start of an id is enough when it is one snapshot's", async () => {
  const twin = "ab".repeat(4) + "0".repeat(56);
  const s = await serve({
    "GET /v1/projects/desk/snapshots": () => listed(kept("a", 1), kept("b", 1), { ...kept("c", 1), snapshotId: twin }, { ...kept("c", 1), snapshotId: twin.replace(/0$/, "1") }),
    "DELETE /v1/projects/desk/snapshots": () => ({ ok: true, deleted: ["a".repeat(64)], kept: [], more: false }),
  });
  const no = await at(s.url, "snapshot", "rm", "a".repeat(64), "--to", "desk");
  assert.notEqual(no.code, 0);
  assert.match(no.out, /--yes/);
  assert.equal(s.seen.filter((x) => x.method === "DELETE").length, 0, "nothing deleted unasked");
  const r = await at(s.url, "snapshot", "rm", "a".repeat(12), "--to", "desk", "--yes");
  assert.equal(r.code, 0, r.out);
  const sent = s.seen.filter((x) => x.method === "DELETE");
  assert.equal(sent.length, 1);
  assert.equal(sent[0]!.query.toString(), `id=${"a".repeat(64)}`);
  const two = await at(s.url, "snapshot", "rm", "abababab", "--to", "desk", "--yes");
  assert.match(two.out, /2 snapshots start with abababab/);
  const none = await at(s.url, "snapshot", "rm", "dddddddd", "--to", "desk", "--yes");
  assert.match(none.out, /no snapshot dddddddd in desk/);
  s.close();
  assert.equal(s.seen.filter((x) => x.method === "DELETE").length, 1);
});

test("rm --before: an age or a date, asked again while more are left, and what was kept is said", async () => {
  let calls = 0;
  const s = await serve({
    "GET /v1/projects/desk/snapshots": () => listed(kept("a", 1), kept("b", 9)),
    "DELETE /v1/projects/desk/snapshots": () => (++calls === 1 ? { ok: true, deleted: ["1".repeat(64)], kept: [], more: true } : { ok: true, deleted: ["2".repeat(64)], kept: [{ snapshotId: "e".repeat(64), reason: "in_use" }], more: false }),
  });
  const no = await at(s.url, "snapshot", "rm", "--before", "7d", "--to", "desk");
  assert.notEqual(no.code, 0);
  assert.match(no.out, /--yes/);
  assert.equal(calls, 0);
  const r = await at(s.url, "snapshot", "rm", "--before", "2026-12-10", "--to", "desk", "--yes");
  assert.equal(r.code, 0, r.out);
  assert.equal(calls, 2);
  assert.equal(s.seen.find((x) => x.method === "DELETE")!.query.get("before"), "2026-12-10T00:00:00.000Z");
  assert.match(r.out, /2 snapshots deleted/);
  assert.match(r.out, /kept e{12}: a run that has not ended works on it/);
  for (const bad of [["rm"], ["rm", "a".repeat(64), "--before", "7d"], ["rm", "--before", "yesterday"], ["rm", "nothex!!"]]) {
    const x = await at(s.url, "snapshot", ...bad, "--to", "desk", "--yes");
    assert.notEqual(x.code, 0, bad.join(" "));
  }
  s.close();
  assert.equal(calls, 2, "a request that does not say which is never sent");
});
