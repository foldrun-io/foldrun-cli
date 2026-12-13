// `agent link <agent> --model <name>` (14 Dec 2026): the model field of the
// flow page's "Edit agent definition" sheet — the agent's own model: line and
// nothing else, the name checked by core's modelWordProblem as the agents
// route checks it; on the platform the route's PATCH { set: { key: "model" } }.
//
//   node --test tests/cli-agent-link-model.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { setFrontmatterScalar } from "@foldrun/core/flow-patterns";
import { serve, at } from "./fake-platform.ts";

const ROOT = path.join(import.meta.dirname, "..");
const CLI = path.join(ROOT, "bin/foldrun.mjs");
const ENV = { ...process.env, FOLDRUN_DATA: undefined, FOLDRUN_URL: undefined, FOLDRUN_TOKEN: undefined, FOLDRUN_HOME: "/nonexistent/foldrun-home", NO_COLOR: "1" };

const WRITER = `---\nname: writer\ndescription: The writer.\n# what it runs on\nmodel: haiku\ntools: [write]\n---\n\nYou write.\n`;
const BARE = `---\nname: bare\ndescription: No model of its own.\n---\n\nYou help.\n`;

function desk() {
  const root = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-link-model-")), "acme");
  spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, "init", root, "--workspace", "main"], { encoding: "utf8", env: ENV });
  const ws = path.join(root, "workspaces/main");
  for (const d of ["flows", "agents", "evals"]) fs.rmSync(path.join(ws, d), { recursive: true, force: true });
  const file = (a: string) => path.join(ws, "agents", a, "agent.md");
  for (const [a, text] of [["writer", WRITER], ["bare", BARE]]) {
    fs.mkdirSync(path.dirname(file(a)), { recursive: true });
    fs.writeFileSync(file(a), text);
  }
  return { root, file };
}

const cli = (cwd: string, args: string[]) => spawnSync((process.env.KODER_RUNTIME || process.execPath), [CLI, ...args], { cwd, encoding: "utf8", env: ENV });

test("--model rewrites the agent's own model: line where it is, as the agents route does; comments and prose stay", () => {
  const { root, file } = desk();
  const r = cli(root, ["agent", "link", "writer", "--model", "opus-5.5"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(fs.readFileSync(file("writer"), "utf8"), setFrontmatterScalar(WRITER, "model", "opus-5.5"));
  assert.match(fs.readFileSync(file("writer"), "utf8"), /# what it runs on\nmodel: opus-5\.5\ntools: \[write\]/);
  const again = cli(root, ["agent", "link", "writer", "--model", "opus-5.5"]);
  assert.equal(again.status, 0, again.stdout + again.stderr);
  assert.match(again.stdout, /already runs on opus-5\.5 — nothing to change/);
  const added = cli(root, ["agent", "link", "bare", "--model", "openai/gpt-5.5"]);
  assert.equal(added.status, 0, added.stdout + added.stderr);
  assert.equal(fs.readFileSync(file("bare"), "utf8"), setFrontmatterScalar(BARE, "model", "openai/gpt-5.5"));
});

test("--model refuses a retired word, a sentence and company, writing nothing; --dry-run writes nothing", () => {
  const { root, file } = desk();
  const retired = cli(root, ["agent", "link", "writer", "--model", "fast"]);
  assert.equal(retired.status, 1);
  assert.match(retired.stderr, /"fast" is no longer a model name — name the model: `haiku`/);
  const words = cli(root, ["agent", "link", "writer", "--model", "opus please"]);
  assert.equal(words.status, 1);
  assert.match(words.stderr, /is not a model name/);
  const empty = cli(root, ["agent", "link", "writer", "--model", ""]);
  assert.equal(empty.status, 1);
  const both = cli(root, ["agent", "link", "writer", "--model", "opus", "--consult", "bare"]);
  assert.equal(both.status, 1);
  assert.match(both.stderr, /--model goes alone/);
  const unlink = cli(root, ["agent", "unlink", "writer", "--model", "opus"]);
  assert.equal(unlink.status, 1);
  assert.match(unlink.stderr, /--model goes with `agent link/);
  const dry = cli(root, ["agent", "link", "writer", "--model", "sonnet", "--dry-run"]);
  assert.equal(dry.status, 0, dry.stdout + dry.stderr);
  assert.match(dry.stdout, /\+ model: sonnet/);
  assert.equal(fs.readFileSync(file("writer"), "utf8"), WRITER);
});

test("--model --to sends the sheet's PATCH { set: { key: model } }", async () => {
  const files: Record<string, string> = { "AGENTS.md": "---\nname: desk\n---\n", "agents/writer/agent.md": WRITER };
  const s = await serve({
    "/v1/workspaces/desk/source": (_b: string, q: URLSearchParams) => (q.get("path") ? { path: q.get("path"), content: files[q.get("path")!] } : { files: Object.keys(files) }),
    "PATCH /v1/workspaces/desk/agents/writer": () => ({ ok: true, changed: true }),
  } as Record<string, (b: string, q: URLSearchParams) => unknown>);
  const r = await at(s.url, "agent", "link", "writer", "--model", "fable", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  const sent = s.seen.filter((x: { method: string }) => x.method === "PATCH");
  assert.deepEqual(sent.map((x: { url: string; body: string }) => ({ url: x.url, body: JSON.parse(x.body) })), [{ url: "/v1/workspaces/desk/agents/writer", body: { set: { key: "model", value: "fable" } } }]);
});

test("--model refuses an edit that would lose a comment indented under model:", () => {
  const { root, file } = desk();
  const raw = WRITER.replace("model: haiku\n", "model: haiku\n  # cheap on purpose\n");
  fs.writeFileSync(file("writer"), raw);
  const r = cli(root, ["agent", "link", "writer", "--model", "opus"]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /a comment under model: would be lost/);
  assert.equal(fs.readFileSync(file("writer"), "utf8"), raw);
});
