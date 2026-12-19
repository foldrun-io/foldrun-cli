import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";

const cli = path.join(import.meta.dirname, "../bin/foldrun.mjs");

test("source links reads the local project offline and the deployed project through its API", t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "source-links-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  fs.mkdirSync(path.join(cwd, "agents/writer"), { recursive: true });
  fs.writeFileSync(path.join(cwd, "agents/writer/agent.md"), "See [[missing]].");
  const file = "agents/writer/agent.md";
  const args = ["source", "links", file, "--json"];
  const env = { ...process.env, FOLDRUN_HOME: cwd, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", FOLDRUN_NO_AGENT_FILES: "1" };
  const run = (extra: string[], preload: string[] = []) => spawnSync(process.execPath, [...preload, cli, ...args, ...extra], { cwd, env, encoding: "utf8" });
  const local = run([]);
  assert.equal(local.status, 0, local.stderr);
  assert.equal(JSON.parse(local.stdout).links[0].path, null);
  const response = { path: file, links: [], backlinks: [] };
  const mock = path.join(cwd, "mock-fetch.mjs");
  fs.writeFileSync(mock, `globalThis.fetch = async input => {
    const url = new URL(input);
    if (url.pathname !== "/v1/projects/desk/links" || url.searchParams.get("path") !== ${JSON.stringify(file)}) throw Error("unexpected request: " + url);
    return Response.json(${JSON.stringify(response)});
  };`);
  const remote = run(["--to", "desk", "--url", "https://example.test", "--token", "test"], ["--import", mock]);
  assert.equal(remote.status, 0, remote.stderr);
  assert.deepEqual(JSON.parse(remote.stdout), response);
});
