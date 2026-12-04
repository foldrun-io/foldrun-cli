// FOL-497: a long answer on a pipe is whole. `foldrun report --json | jq` was cut at 64 KiB: the CLI called
// process.exit() before Node had written the rest of stdout, which on a pipe is written asynchronously.
import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { serve, WORKSPACES } from "./fake-platform.ts";

const CLI = path.join(import.meta.dirname, "..", "bin", "foldrun.mjs");

test("report --json past 64 KiB, into a shell pipe whose reader starts late, arrives whole and parses", { skip: process.platform === "win32" ? "a POSIX shell pipe" : false }, async () => {
  // About 400 KB of run record: six times a pipe's buffer.
  const big = "x".repeat(400_000);
  const run = { id: "run-big", workspace: "blog-desk", flow: "daily", status: "completed", startedAt: "2026-12-02T01:00:00Z", endedAt: "2026-12-02T01:01:00Z", steps: [{ id: "s1", agent: "writer", status: "completed", result: big }] };
  const s = await serve({
    "/v1/workspaces": () => WORKSPACES,
    "/v1/workspaces/blog-desk/runs/run-big": () => run,
  } as any);
  try {
    // As a person runs it: `foldrun report … --json | jq`, here a reader that starts two seconds late. Before the
    // fix exactly 65,536 bytes arrived (the pipe's buffer) and the rest was lost.
    const got = await new Promise<{ out: string; code: number | null }>((resolve) => {
      const child = spawn("/bin/sh", ["-c", `"$NODE" "$CLI" report run-big --to blog-desk --json --url "$URL" --token k 2>/dev/null | (sleep 2; cat)`], {
        cwd: os.tmpdir(),
        env: { ...process.env, NODE: (process.env.KODER_RUNTIME || process.execPath), CLI, URL: s.url, FOLDRUN_HOME: "/nonexistent/foldrun-home", FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1" },
        stdio: ["ignore", "pipe", "ignore"],
      });
      const chunks: Buffer[] = [];
      child.stdout.on("data", (d: Buffer) => chunks.push(d));
      child.on("close", (code) => resolve({ out: Buffer.concat(chunks).toString("utf8"), code }));
    });
    assert.equal(got.code, 0);
    assert.ok(got.out.length > 400_000, `all of it: ${got.out.length} bytes`);
    assert.equal(JSON.parse(got.out).steps[0].result.length, big.length);
  } finally {
    s.close();
  }
});

// Codex: the limit cut a slow reader that was still reading, and the exit said 0. It counts time with no progress now,
// and an exit it cuts short is 1.
const TERMINAL = path.join(import.meta.dirname, "..", "src", "terminal.mjs");
const writer = (limitMs: number) => `import(${JSON.stringify(TERMINAL)}).then(({ exitDrained }) => { process.stdout.write("y".repeat(1_000_000)); exitDrained(0, ${limitMs}); });`;

test("exitDrained waits for a slow reader that keeps reading, past its limit in all", { skip: process.platform === "win32" ? "a POSIX shell pipe" : false }, async () => {
  // About 1 MB through a reader that takes 64 KiB every 100 ms: ~1.6 s in all, against a 400 ms limit.
  const got = await new Promise<{ n: number; code: number | null }>((resolve) => {
    const child = spawn("/bin/sh", ["-c", `"$NODE" -e "$JS"; echo "exit=$?" >&2`], { env: { ...process.env, NODE: (process.env.KODER_RUNTIME || process.execPath), JS: writer(400) }, stdio: ["ignore", "pipe", "pipe"] });
    let n = 0;
    let err = "";
    child.stdout.pause();
    const tick = setInterval(() => {
      let c;
      while ((c = child.stdout.read(65_536)) !== null) n += c.length;
    }, 100);
    child.stdout.on("readable", () => {});
    child.stderr.on("data", (d: Buffer) => (err += d));
    child.on("close", () => {
      clearInterval(tick);
      let c;
      while ((c = child.stdout.read()) !== null) n += c.length;
      resolve({ n, code: Number(/exit=(\d+)/.exec(err)?.[1] ?? -1) });
    });
  });
  assert.equal(got.n, 1_000_000);
  assert.equal(got.code, 0);
});

test("exitDrained gives up on a reader that stops reading, and the exit is 1, not 0", async () => {
  const started = Date.now();
  const code = await new Promise<number>((resolve) => {
    // Its stdout is never read: the pipe fills and stays full.
    const child = spawn((process.env.KODER_RUNTIME || process.execPath), ["-e", writer(300)], { stdio: ["ignore", "pipe", "ignore"] });
    child.stdout.pause();
    child.on("exit", (c) => resolve(c ?? -1));
  });
  assert.equal(code, 1);
  assert.ok(Date.now() - started < 4000, "it did not wait on in all");
});

/** Run `js` on the CLI's runtime into a shell pipe whose reader waits `startS` seconds, then takes `take` bytes every
 *  `everyS` seconds: how many bytes arrived, and the exit code. */
function slowRead(js: string, take: number, everyS: number, startS = 0) {
  return new Promise<{ n: number; code: number | null }>((resolve) => {
    const reader = `sleep ${startS}; t=0; while :; do n=$(dd bs=${take} count=1 2>/dev/null | wc -c); [ "$n" -eq 0 ] && break; t=$((t + n)); sleep ${everyS}; done; echo "$t"`;
    const child = spawn("/bin/sh", ["-c", `{ "$NODE" -e "$JS"; echo "exit=$?" >&2; } | (${reader})`], { env: { ...process.env, NODE: (process.env.KODER_RUNTIME || process.execPath), JS: js }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d: Buffer) => (out += d));
    child.stderr.on("data", (d: Buffer) => (err += d));
    child.on("close", () => resolve({ n: Number(out.trim()), code: Number(/exit=(\d+)/.exec(err)?.[1] ?? -1) }));
  });
}

test("exitDrained: thousands of small writes behind a full pipe all arrive (Codex: a deep pump lost the tail on Bun)", { skip: process.platform === "win32" ? "a POSIX shell pipe" : false }, async () => {
  const js = `import(${JSON.stringify(TERMINAL)}).then(({ exitDrained }) => { process.stdout.write("y".repeat(131_072)); for (let i = 0; i < 40_000; i++) process.stdout.write("z"); exitDrained(0, 5_000); });`;
  const got = await slowRead(js, 65_536, 0.05, 0.5);
  assert.equal(got.n, 131_072 + 40_000);
  assert.equal(got.code, 0);
});

test("exitDrained: a reader that takes less than a pipe's buffer per limit, but keeps taking, is waited for (Codex)", { skip: process.platform === "win32" ? "a POSIX shell pipe" : false }, async () => {
  // 1 KiB every 20 ms against a 300 ms limit: ~15 KiB per limit, well under one 64 KiB pipe buffer.
  const got = await slowRead(writer(300).replace("1_000_000", "200_000"), 1024, 0.02);
  assert.equal(got.n, 200_000);
  assert.equal(got.code, 0);
});
