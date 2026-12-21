// `foldrun storage` — what a workspace PRODUCED, as opposed to what you wrote.
//
// `ls` prints when each file was written and which run wrote it because that
// is how staleness is spotted: a deliverable whose newest version is three
// weeks old, from a run nobody recognises, is the one still being read.
//
//   node --test tests/cli-storage.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { serve, cli, at } from "./fake-platform.ts";

const files = [
  { path: "target-tracker.md", sha: "a".repeat(64), size: 12742, mime: "text/markdown", updatedAt: "2026-09-15T19:09:05.917Z", by: "run:run-mu31ec8c-hn9c" },
  { path: "reports/rival-gap.md", sha: "b".repeat(64), size: 9328, mime: "text/markdown", updatedAt: "2026-09-10T02:00:00.000Z", by: "run:run-older" },
  { path: "cover.png", sha: "c".repeat(64), size: 240_000, mime: "image/png", updatedAt: "2026-09-16T01:00:00.000Z", by: "user:matt@example.test" },
];

const listing = { files, driver: "r2", used: 262_070, quotaMb: 5120, maxMb: 512 };

/** The download route: text for the markdown, bytes with a NUL for the png. */
const downloads: Record<string, Buffer> = {
  "target-tracker.md": Buffer.from("# Target tracker\n\nTwelve cases open.\n"),
  "cover.png": Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01, 0x02]),
};

function storage() {
  return {
    "/v1/projects/rank-desk/storage": () => listing,
  };
}

test("ls says what is there, how big, when, and which run wrote it", async () => {
  const s = await serve(storage());
  const r = await at(s.url, "storage", "ls", "--to", "rank-desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /cover\.png/);
  assert.match(r.out, /target-tracker\.md/);
  assert.match(r.out, /12\.4KB/);
  assert.match(r.out, /run:run-mu31ec8c-hn9c/);
  assert.match(r.out, /user:matt@example\.test/);
  assert.match(r.out, /ago/);
  assert.match(r.out, /3 files · 255\.9KB of 5120MB · r2/);
  // Newest first: the file changed this morning is the one being read.
  const order = r.out.split("\n").filter((l) => /\.md|\.png/.test(l));
  assert.match(order[0], /cover\.png/);
});

test("ls with no verb at all is still ls, and a prefix narrows it", async () => {
  const s = await serve(storage());
  const bare = await at(s.url, "storage", "--to", "rank-desk");
  assert.equal(bare.code, 0, bare.out);
  assert.match(bare.out, /3 files/);

  const under = await at(s.url, "storage", "ls", "reports", "--to", "rank-desk");
  s.close();
  assert.equal(under.code, 0, under.out);
  assert.match(under.out, /rival-gap\.md/);
  assert.doesNotMatch(under.out, /cover\.png/);
});

test("an empty store says so rather than printing a header over nothing", async () => {
  const s = await serve({ "/v1/projects/rank-desk/storage": () => ({ files: [], driver: "fs", used: 0 }) });
  const r = await at(s.url, "storage", "ls", "--to", "rank-desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /nothing in rank-desk's storage/);
});

// The download route is not JSON, so it gets a server of its own rather than
// the JSON fake: a markdown file parsed as JSON reads as a broken platform.
function serveDownload(): Promise<{ url: string; close: () => void }> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url ?? "", "http://x");
      if (u.pathname.endsWith("/storage")) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(listing));
        return;
      }
      const rel = u.searchParams.get("path") ?? "";
      const bytes = downloads[rel];
      if (!bytes) {
        res.writeHead(404, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "no such file" }));
        return;
      }
      res.writeHead(200, { "content-type": "application/octet-stream", "content-length": String(bytes.length) });
      res.end(bytes);
    });
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      resolve({ url: `http://127.0.0.1:${port}`, close: () => { server.closeAllConnections(); server.close(); } });
    });
  });
}

test("cat prints the file and nothing else around it", async () => {
  const s = await serveDownload();
  const r = await at(s.url, "storage", "cat", "target-tracker.md", "--to", "rank-desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /# Target tracker/);
  assert.match(r.out, /Twelve cases open\./);
});

test("cat refuses a file that is not text, and says how to fetch it", async () => {
  const s = await serveDownload();
  const r = await at(s.url, "storage", "cat", "cover.png", "--to", "rank-desk");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /is not text/);
  assert.match(r.out, /foldrun storage get cover\.png/);
});

test("get writes it beside you, refuses to clobber, and --file picks the path", async () => {
  const s = await serveDownload();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-storage-"));
  const first = await cli(["storage", "get", "target-tracker.md", "--to", "rank-desk", "--url", s.url, "--token", "k"], { cwd: dir });
  assert.equal(first.code, 0, first.out);
  assert.match(fs.readFileSync(path.join(dir, "target-tracker.md"), "utf8"), /Twelve cases open/);
  assert.match(first.out, /target-tracker\.md/);

  const again = await cli(["storage", "get", "target-tracker.md", "--to", "rank-desk", "--url", s.url, "--token", "k"], { cwd: dir });
  assert.equal(again.code, 1, again.out);
  assert.match(again.out, /already exists/);

  const elsewhere = path.join(dir, "out", "copy.md");
  const third = await cli(["storage", "get", "target-tracker.md", "--file", elsewhere, "--to", "rank-desk", "--url", s.url, "--token", "k"], { cwd: dir });
  s.close();
  assert.equal(third.code, 0, third.out);
  assert.ok(fs.existsSync(elsewhere), "the directory was made on the way");
});

test("a path that is not there says so, with the workspace", async () => {
  const s = await serveDownload();
  const r = await at(s.url, "storage", "cat", "nope.md", "--to", "rank-desk");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /nope\.md in rank-desk: no such file/);
});

test("in a workspace folder the workspace needs no naming, and elsewhere it does", async () => {
  const s = await serve(storage());
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-storage-ws-"));
  const flat = path.join(home, "rank-desk");
  await cli(["init", flat, "--flat"]);
  const here = await cli(["storage", "ls", "--url", s.url, "--token", "k"], { cwd: flat });
  assert.equal(here.code, 0, here.out);
  assert.match(here.out, /3 files/);

  const nowhere = await cli(["storage", "ls", "--url", s.url, "--token", "k"], { cwd: os.tmpdir() });
  s.close();
  assert.equal(nowhere.code, 1, nowhere.out);
  assert.match(nowhere.out, /which project\?/);
});

test("an unknown verb names the verbs there are", async () => {
  const s = await serve(storage());
  const r = await at(s.url, "storage", "push", "--to", "rank-desk");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /unknown storage verb "push" — ls, cat, text, get, put, rm, share, shares, unshare or files/);
});

test("ls marks a file a run saved holding a secret, naming the secret and what it means (FOL-808)", async () => {
  const marked = { path: "debug.txt", sha: "d".repeat(64), size: 9, mime: "text/plain", updatedAt: "2026-12-15T01:00:00.000Z", by: "run:run-x", secret: "it holds the secret CRM_TOKEN" };
  const s = await serve({ "/v1/projects/rank-desk/storage": () => ({ ...listing, files: [...files, marked] }) });
  const r = await at(s.url, "storage", "ls", "--to", "rank-desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /debug\.txt.*✗ holds a secret \(it holds the secret CRM_TOKEN\)/);
  assert.match(r.out, /1 file holds a secret — kept as written, but no share link serves them and only editors and above can open them/);
  assert.doesNotMatch(r.out.split("\n").find((l) => l.includes("cover.png"))!, /secret/);
});

test("storage files: Anthropic's /v1/files for a project, the project sent as anthropic-workspace-id", async () => {
  const f = { type: "file", id: "file_" + "a".repeat(24), created_at: "2026-12-16T01:00:00.000Z", filename: "notes.txt", mime_type: "text/plain", size_bytes: 5, downloadable: true, expires_at: null };
  const s = await serve({
    "GET /v1/files": (_b, q) => (q.get("page") ? { data: [], next_page: null } : { data: [f], next_page: null }),
    "POST /v1/files": (body) => ({ ...f, filename: /filename="hello\.txt"/.test(body) ? "hello.txt" : "?" }),
    [`GET /v1/files/${f.id}`]: () => f,
    [`DELETE /v1/files/${f.id}`]: () => ({ id: f.id, type: "file_deleted" }),
    [`GET /v1/files/${f.id}/content`]: () => ({ __raw: true, type: "text/plain", body: "hello" }),
  });
  const ls = await at(s.url, "storage", "files", "ls", "--to", "rank-desk");
  assert.equal(ls.code, 0, ls.out);
  assert.match(ls.out, new RegExp(f.id));
  assert.match(ls.out, /notes\.txt/);
  assert.equal(s.seen.find((x) => x.url === "/v1/files")?.headers["anthropic-workspace-id"], "rank-desk");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-files-"));
  fs.writeFileSync(path.join(dir, "hello.txt"), "hello");
  const put = await cli(["storage", "files", "put", "hello.txt", "--expires", "3600", "--to", "rank-desk", "--url", s.url, "--token", "k"], { cwd: dir });
  assert.equal(put.code, 0, put.out);
  assert.match(put.out, /hello\.txt/);
  const posted = s.seen.find((x) => x.method === "POST");
  assert.match(posted?.body ?? "", /name="expires_in_seconds"\r\n\r\n3600/);
  assert.match(String(posted?.headers["content-type"]), /^multipart\/form-data/);

  const info = await at(s.url, "storage", "files", "info", f.id, "--to", "rank-desk", "--json");
  assert.equal(JSON.parse(info.out.slice(info.out.indexOf("{"))).id, f.id);

  const rm = await at(s.url, "storage", "files", "rm", f.id, "--to", "rank-desk", "--yes");
  assert.equal(rm.code, 0, rm.out);
  assert.ok(s.seen.some((x) => x.method === "DELETE" && x.url === `/v1/files/${f.id}`));

  const none = await at(s.url, "storage", "files", "get", "--to", "rank-desk");
  s.close();
  assert.equal(none.code, 1);
  assert.match(none.out, /storage files get <file_id>/);
});

test("mv selects the project, storage or shared shelf and forwards preview and reference options", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-rename-cli-"));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  // Run the real entry point with an in-process transport to capture its wire request.
  const transport = path.join(dir, "transport.mjs");
  fs.writeFileSync(transport, `
    globalThis.fetch = async (url, init) => Response.json({
      moves: [], changed: [], path: new URL(url).pathname, method: init.method, body: JSON.parse(init.body)
    });
  `);
  for (const [args, endpoint, from, to] of [
    [["storage", "mv", "a", "b"], "/v1/projects/desk/storage", "a", "b"],
    [["source", "mv", "agents/a", "agents/b"], "/v1/projects/desk/source", "agents/a", "agents/b"],
    [["project", "files", "mv", "agents/a", "agents/b"], "/v1/projects/desk/source", "agents/a", "agents/b"],
    [["library", "mv", "skills/a", "skills/b"], "/v1/organization/skills", "a", "b"],
  ] as const) {
    for (const preview of [true, false]) {
      const result = await cli([...args, "--to", "desk", "--url", "http://localhost", "--token", "testing",
        "--json", ...(preview ? ["--dry-run", "--no-references"] : [])], {env:{NODE_OPTIONS:"--import=" + transport}});
      assert.equal(result.code, 0, result.out);
      const {path: route, method, body} = JSON.parse(result.stdout);
      assert.equal(route, endpoint);
      assert.equal(method, "PATCH");
      assert.deepEqual(body, {from, to, dryRun:preview, ...(args[0] !== "storage" && {updateReferences:!preview})});
    }
  }
});

test("storage put completes a presigned upload with a fractional millisecond deadline", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-large-put-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const size = 51_900_001;
  const file = path.join(dir, "big.mp4");
  fs.writeFileSync(file, "");
  fs.truncateSync(file, size);

  const { run } = await import("../src/commands.mjs");
  const base = "/v1/projects/rank-desk/storage";
  const direct = "https://bucket.test/upload";
  const calls: string[] = [];
  const timeout = t.mock.method(AbortSignal, "timeout");
  t.mock.method(globalThis, "fetch", async (url: URL | string, init: RequestInit) => {
    const route = new URL(url).pathname;
    calls.push(init.method + " " + route);
    if (route === base + "/upload-url") return Response.json({ url: direct, uploadId: "big" });
    if (String(url) === direct) {
      assert.equal((init.body as Buffer).length, size);
      assert.equal(timeout.mock.calls.at(-1)!.arguments[0], 259_501);
    } else {
      const done = JSON.parse(String(init.body));
      assert.equal(done.uploadId, "big");
      assert.equal(done.path, "inputs/big.mp4");
      assert.equal(done.size, size);
    }
    return Response.json({ ok: true });
  });
  const code = await run("storage", ["put", file], { as: "inputs/big.mp4", to: "rank-desk", url: "https://platform.test", token: "k" });
  assert.equal(code, 0);
  assert.deepEqual(calls, ["POST " + base + "/upload-url", "PUT /upload", "POST " + base]);
});

/** Exercise the CLI with a fixed sequence of extraction answers. Any extra poll fails the test. */
function extractText(answers: object[], { local = false, expire = false } = {}, ...args: string[]) {
  const transport = `
    const answers = ${JSON.stringify(answers)};
    let now = Date.now();
    Date.now = () => now;
    const timer = globalThis.setTimeout;
    globalThis.setTimeout = (fn, ms, ...args) => {
      if (ms === 500) {
        now += ${expire ? 3_600_000 : 500};
        return timer(fn, 0, ...args);
      }
      if (ms === 5000) throw new Error("backoff exceeds polling deadline");
      return timer(fn, ms, ...args);
    };
    globalThis.fetch = async () => {
      if (!answers.length) throw new Error("unexpected extraction poll");
      const { http = 200, after = 0, elapsed = 0, ...body } = answers.shift();
      now += elapsed;
      return Response.json(body, { status: http, headers: { "retry-after": String(after) } });
    };
  `;
  const command = local ? ["text", "README.md"] : ["storage", "text", "scan.pdf", "--to", "rank-desk", "--lang", "fa", "--no-write"];
  return cli([...command,
    "--url", "https://platform.test", "--token", "k", ...args], {
    env: { NODE_OPTIONS: "--import=data:text/javascript;base64," + Buffer.from(transport).toString("base64") },
  });
}

test("storage text reports the queued job and how to check it at the CLI poll limit", async () => {
  const r = await extractText([{ id: "xj-q", state: "queued" }], { expire: true }, "--wait", "0");
  assert.equal(r.code, 1, r.out);
  assert.match(r.stderr, /xj-q.*queued/);
  assert.match(r.stderr, /GET \/v1\/extract\/xj-q/);
});

test("storage text reports a failed job immediately, including the server's reason", async () => {
  const error = { code: "not_configured", message: "OCR is not configured" };
  const r = await extractText([{ id: "xj-f", status: "failed", error }], {}, "--wait", "60");
  assert.equal(r.code, 1, r.out);
  assert.match(r.stderr, /OCR is not configured/);
  assert.match(r.stderr, /xj-f.*failed/);
});

test("storage text --json returns the running job at timeout and exits 1", async () => {
  const r = await extractText([{ id: "xj-r", status: "running" }], { expire: true }, "--wait", "0", "--json");
  assert.equal(r.code, 1, r.out);
  assert.deepEqual(JSON.parse(r.stdout), { id: "xj-r", status: "running", state: "running", error: null });
});

test("storage text --json preserves a failed poll's error and stops polling", async () => {
  const job = { id: "xj-p", state: "failed", error: { code: "not_configured", message: "No worker configured" } };
  const r = await extractText([{ id: job.id, state: "queued" }, job], {}, "--wait", "60", "--json");
  assert.equal(r.code, 1, r.out);
  assert.deepEqual(JSON.parse(r.stdout), job);
});

test("both extraction commands preserve a failed initial 429 without retrying", async () => {
  const job = { id: "xj-f", state: "failed", error: { code: "ocr_failed", message: "Unreadable scan" } };
  for (const local of [false, true]) {
    const r = await extractText([{ ...job, http: 429 }], { local }, "--json");
    assert.equal(r.code, 1, r.out);
    assert.deepEqual(JSON.parse(r.stdout), job);
  }
});

test("a failed extraction in an error envelope wins over the poll deadline", async () => {
  const job = { id: "xj-f", state: "failed", code: "ocr_failed" };
  const r = await extractText([
    { id: job.id, state: "running" },
    { http: 503, type: "error", error: { ...job, message: "Unreadable scan" }, after: 5, elapsed: 3_598_000 },
  ], {}, "--json");
  assert.equal(r.code, 1, r.out);
  assert.deepEqual(JSON.parse(r.stdout), { ...job, error: "Unreadable scan" });
});

test("a failed extraction poll wins over transport retries and the polling deadline", async () => {
  const job = { id: "xj-f", state: "failed", error: { code: "ocr_failed", message: "Unreadable scan" } };
  for (const http of [429, 502, 503, 504]) {
    const r = await extractText([
      { id: job.id, state: "running" },
      { ...job, http, after: http === 503 ? 5 : 0, elapsed: 3_598_000 },
    ], {}, "--json");
    assert.equal(r.code, 1, r.out);
    assert.deepEqual(JSON.parse(r.stdout), job);
  }
});

test("storage text --wait 0 still polls and prints the completed extraction", async () => {
  const r = await extractText([
    { id: "xj-d", status: "running" },
    { id: "xj-d", status: "done", result: { text: "سلام" } },
  ], {}, "--wait", "0");
  assert.equal(r.code, 0, r.out);
  assert.equal(r.stdout, "سلام\n");
});

test("text --wait 0 retries transient poll responses and prints the result", async () => {
  for (const http of [429, 502, 503, 504]) {
    const r = await extractText([
      { id: "xj-t", state: "queued" },
      { http, error: "try again" },
      { id: "xj-t", state: "done", result: { text: "recovered" } },
    ], { local: true }, "--wait", "0");
    assert.equal(r.code, 0, r.out);
    assert.equal(r.stdout, "recovered\n");
  }
});

test("text --json reports a failed job just like storage text", async () => {
  const job = { id: "xj-f", state: "failed", error: "encrypted" };
  const r = await extractText([job], { local: true }, "--json");
  assert.equal(r.code, 1, r.out);
  assert.deepEqual(JSON.parse(r.stdout), job);
});

test("a busy or transient retry beyond the poll limit reports the last job without sleeping", async () => {
  for (const busy of [true, false]) {
    const job = { id: "xj-b", state: "running" };
    const r = await extractText([
      { id: job.id, state: "queued" }, job,
      { http: 503, code: busy ? "busy_install" : "unavailable", after: 5, elapsed: 3_598_000 },
    ], { local: !busy }, "--json");
    assert.equal(r.code, 1, r.out);
    assert.doesNotMatch(r.stderr, /will be sent again/);
    assert.deepEqual(JSON.parse(r.stdout), { ...job, error: null });
  }
});

test("a transient Retry-After longer than both the request timeout and polling budget reports the last job", async () => {
  const job = { id: "xj-long", state: "running" };
  const r = await extractText([
    { id: job.id, state: "queued" }, job,
    // Two 500 ms poll waits plus the elapsed time leave 10 seconds.
    { http: 503, code: "unavailable", after: 15, elapsed: 3_589_000 },
  ], {}, "--timeout", "5", "--json");
  assert.equal(r.code, 1, r.out);
  assert.deepEqual(JSON.parse(r.stdout), { ...job, error: null });
});
