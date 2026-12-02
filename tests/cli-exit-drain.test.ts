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
        env: { ...process.env, NODE: process.execPath, CLI, URL: s.url, FOLDRUN_HOME: "/nonexistent/foldrun-home", FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1" },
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
