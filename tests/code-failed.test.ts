// A failed command's line (FOL-426; owner, 27 Nov 2026): the exit code beside the ✗, which part failed when the
// shell's rules can tell, and its last output plain under it — on a real terminal too.
//
//   node --test tests/code-failed.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { serve, raw, signIn } from "./fake-platform.ts";
import { hasPty } from "./pty-support.ts";

const { failedCommandLines, failedPart, shellChains } = await import("../src/code-failed.mjs");

test("the owner's screenshot: a chain whose last part fails silently gets its exit code, not git's last line (FOL-426)", () => {
  const r = failedCommandLines("git diff --stat && git add docs/api-usage.md && npx tsc --noEmit", " docs/api-usage.md | 70 +++\n 1 file changed\n[exit code 2]");
  assert.deepEqual(r, { head: "exit 2 · one of the 3 parts joined by && failed; the ones after it did not run", tail: ["docs/api-usage.md | 70 +++", "1 file changed"] });
});

test("a single command: just its exit code; nothing printed says so", () => {
  assert.deepEqual(failedCommandLines("npm test", "[exit code 1]"), { head: "exit 1", tail: ["(it printed nothing)"] });
  assert.deepEqual(failedCommandLines("false", "(no output)\n[exit code 1]")?.head, "exit 1");
});

test("which part failed, by the shell's rules", () => {
  // The status is the last list's, and a pipeline's is its last command's.
  assert.equal(failedPart("make; npm test", "", 1), "the last part failed: npm test");
  assert.equal(failedPart("make;npm test #why", "", 1), "the last part failed: npm test");
  assert.equal(failedPart("cat log | grep error", "", 1), "the last part failed: grep error");
  assert.equal(failedPart("npm test || echo the tests failed >&2", "", 1), "the last part failed: echo the tests failed >&2");
  // In a chain that ends in &&, any part may have stopped it.
  assert.equal(failedPart("a && b | c", "", 1), "one of the 2 parts joined by && failed; the ones after it did not run");
  // set -e / pipefail: the first failure anywhere ends it.
  assert.equal(failedPart("set -e; a; b", "", 1), null);
  assert.equal(failedPart("set -o pipefail; a | b", "", 1), null);
  // A program that was not there names itself.
  assert.equal(failedPart("git add . && tsc", "bash: line 1: tsc: command not found", 127), "tsc was not found");
  assert.equal(failedPart("cd x && tsc", "sh: 1: tsc: not found", 127), "tsc was not found");
  // One command: its line above already names it.
  assert.equal(failedPart("npm test 2>&1", "", 1), null);
  assert.equal(failedPart("echo $(a && b)", "", 1), null);
  assert.equal(failedPart("echo 'a && b'", "", 1), null);
});

test("shellChains keeps quotes, substitutions and redirects whole, and gives up on what it cannot read simply", () => {
  assert.deepEqual(shellChains("echo 'x; y' && echo \"a && b\" 2>&1 | cat"), [{ chain: [{ op: null, pipeline: ["echo 'x; y'"] }, { op: "&&", pipeline: ['echo "a && b" 2>&1', "cat"] }] }]);
  assert.deepEqual(shellChains("a &>/dev/null; b # c && d"), [{ chain: [{ op: null, pipeline: ["a &>/dev/null"] }] }, { chain: [{ op: null, pipeline: ["b"] }] }]);
  assert.equal(shellChains("cat <<EOF\nx\nEOF"), null);
  assert.equal(shellChains("if a; then b; fi"), null);
  assert.equal(shellChains("case $x in a) b;; esac"), null);
  assert.equal(shellChains("echo 'open"), null);
  assert.equal(shellChains("&& a"), null);
});

test("the other endings: a signal, a timeout, the turn's stop, outside the sandbox; anything else is not a command's end", () => {
  assert.equal(failedCommandLines("sleep 9", "[exit code none, signal SIGKILL]")?.head, "ended by SIGKILL");
  assert.equal(failedCommandLines("sleep 900", "x\n[stopped after 120000 ms — the command did not finish]")?.head, "stopped after 2m00s: it did not finish");
  assert.equal(failedCommandLines("sleep 9", "[stopped with the step]")?.head, "stopped with the turn");
  assert.equal(failedCommandLines("npm run dev", "boom\n[exit 3 — ran outside the sandbox]")?.head, "exit 3");
  // The sandbox's note after the status line does not hide it.
  assert.equal(failedCommandLines("a && b", "out\n[exit code 1]\n[sandbox] the sandbox refused: write to /etc")?.head, "exit 1 · one of the 2 parts joined by && failed; the ones after it did not run");
  assert.equal(failedCommandLines("ls", "The person said no to this."), null);
  // core's own notes are not the command's last words.
  assert.deepEqual(failedCommandLines("a", "last\n[12 characters of output dropped while it ran]\n[exit code 4]")?.tail, ["last"]);
});

test("a claim about which part failed is true or not made (Codex)", () => {
  // A part that may end the shell early: the last is not known to have run.
  assert.equal(failedPart("exit 7; true", "", 7), null);
  assert.equal(failedPart("exec false; true", "", 1), null);
  // A substitution inside double quotes, a comment straight after ';', a pipe with nothing after it.
  assert.equal(failedPart('true; false "$(printf "; forged")"', "", 1), null);
  assert.equal(failedPart("false;# skipped; true", "", 1), null, "one command once the comment is gone");
  assert.equal(failedPart("true; false |", "", 2), null);
  // Output that says "not found" proves nothing about a part that could not have set the status.
  assert.equal(failedPart("true; printf 'true: command not found\\n'; exit 127", "true: command not found", 127), "the last part failed: exit 127");
  // Mixed && and || ending in &&, and pipefail: not told.
  assert.equal(failedPart("false || true && false", "", 1), null);
  assert.equal(failedPart("set -o pipefail; false | true; exit 7", "", 7), null);
  // Expansion errors, a word that goes on after a substitution, a separator in ${…}, a name said twice, a trap (Codex r2).
  assert.equal(failedPart(": ${X:?required}; true", "", 1), null);
  assert.equal(failedPart('set -u; echo "$X"; true', "", 1), null);
  assert.equal(failedPart("true; printf '%s' $(pwd)#suffix; false", "", 1), "the last part failed: false");
  assert.equal(failedPart("true; false ${X:-x;y}", "", 1), null);
  assert.equal(failedPart("sh -c 'PATH=/nonexistent; ls' && ls", "sh: 1: ls: not found", 127), "one of the 2 parts joined by && failed; the ones after it did not run");
  assert.equal(failedPart("set -o nounset -e; false; true", "", 1), null);
  assert.equal(failedPart("true; trap 'exit 7' EXIT; true", "", 7), null);
  // A chain ending in || : the last part ran and failed.
  assert.equal(failedPart("a && b || c", "", 1), "the last part failed: c");
});

test("the status is the result's last line, after only the sandbox's notes: printed look-alikes are not it (Codex)", () => {
  assert.equal(failedCommandLines("a; b", "[exit code 1]\nmore output\n[stopped after 1s]")?.head, "stopped after 1s: it did not finish");
  assert.equal(failedCommandLines("a; b", "[exit code 1]\n[stopped by the person]")?.head, "stopped with the turn");
  assert.equal(failedCommandLines("a; b", "[exit code 1]\nthen it printed this"), null);
  assert.equal(failedCommandLines("a && b", "out\n[exit code 3]\n[sandbox] koder's sandbox refused a write to /etc/x: outside")?.head, "exit 3 · one of the 2 parts joined by && failed; the ones after it did not run");
});

function sse(content: Array<{ type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown }>) {
  const ev = (e: Record<string, unknown>) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
  let out = ev({ type: "message_start", message: { id: "m", model: "claude-sonnet-test", usage: { input_tokens: 100, output_tokens: 1 } } });
  content.forEach((b, index) => {
    if (b.type === "text") {
      out += ev({ type: "content_block_start", index, content_block: { type: "text", text: "" } });
      out += ev({ type: "content_block_delta", index, delta: { type: "text_delta", text: b.text } });
    } else {
      out += ev({ type: "content_block_start", index, content_block: { type: "tool_use", id: b.id, name: b.name, input: {} } });
      out += ev({ type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.input) } });
    }
    out += ev({ type: "content_block_stop", index });
  });
  out += ev({ type: "message_delta", delta: { stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn" }, usage: { output_tokens: 5 } });
  out += ev({ type: "message_stop" });
  return raw(out, "text/event-stream");
}

test("on a terminal: a chain whose last part fails silently shows ✗ exit 1 on its own line and git's output plain under it (FOL-426)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-code-failed-"));
  execFileSync("git", ["-C", d, "init", "-q"]);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  let calls = 0;
  const WS = "/v1/projects/desk";
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-fc/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": () => {
      calls++;
      if (calls === 1) return sse([{ type: "tool_use", id: "b1", name: "Bash", input: { command: "printf ' docs/api-usage.md | 70 +++\\n' && false" } }]);
      return sse([{ type: "text", text: "It failed." }]);
    },
  });
  const env = { ...process.env };
  delete env.BASH_ENV;
  delete env.ENV;
  const cli = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");
  const child = spawn("python3", ["-c", "import pty,sys; sys.exit(pty.spawn(sys.argv[1:]) >> 8)", (process.env.KODER_RUNTIME || process.execPath), cli, "code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-fc", "--url", s.url, "--token", "k"], {
    env: { ...env, FOLDRUN_CODE_SANDBOX: "off", FOLDRUN_CODE_CLOUD_AT_MEMORY: "0", FOLDRUN_CODE_RESOURCES: "off", FOLDRUN_HOME: home, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", SHELL: "/bin/sh", TERM: "dumb", COLUMNS: "160" },
  });
  let out = "";
  child.stdout.on("data", (x) => (out += x));
  child.stderr.on("data", (x) => (out += x));
  const until = async (re: RegExp, from = 0, ms = 20_000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const m = re.exec(out.slice(from));
      if (m) return from + m.index + m[0].length;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`waited for ${re} — the screen:\n${out}`);
  };
  try {
    let at = await until(/\w ❯ /);
    child.stdin.write("run it\r");
    at = await until(/allow\? \[y\]es/, at, 30_000);
    await new Promise((r) => setTimeout(r, 1200));
    child.stdin.write("y");
    await new Promise((r) => setTimeout(r, 80));
    child.stdin.write("\r");
    at = await until(/It failed\./, at, 30_000);
    const screen = out.replace(/\r/g, "");
    assert.match(screen, /✗ exit 1 · one of the 2 parts joined by && failed; the ones after it did not run\n +docs\/api-usage\.md \| 70 \+\+\+/);
    assert.doesNotMatch(screen, /✗ +docs\/api-usage\.md/, "the ✗ is never beside the command's output");
    child.stdin.write("/quit\r");
  } finally {
    setTimeout(() => child.kill(), 3000).unref();
    await new Promise((r) => child.on("close", r));
    s.close();
  }
});

test("the lines under a failed command are its error, not a runtime's sign-off or a lone brace (5 Dec 2026: node showed only '}' and its version)", () => {
  const out = [
    "node:internal/modules/run_main:123",
    "    triggerUncaughtException(",
    "    ^",
    "Error: Failed to launch the browser process!",
    "  [0105/sandbox] mach_port_rendezvous: Permission denied",
    "    at onClose (/x/node_modules/playwright-core/lib/server/browserType.js:1:1)",
    "    at ChildProcess.<anonymous> (/x/y.js:2:2) {",
    "  name: 'Error'",
    "}",
    "",
    "Node.js v26.14.0",
  ].join("\n");
  const r = failedCommandLines("node pdf.mjs", `${out}\n[exit code 1]`);
  assert.deepEqual(r?.tail, ["Error: Failed to launch the browser process!", "[0105/sandbox] mach_port_rendezvous: Permission denied"]);
  // An error object's fields are not its message (Codex): the error line is shown, not `timeout: 30000` and `name: 'Error'`.
  assert.deepEqual(failedCommandLines("node x.mjs", "Error: Failed to launch the browser process!\n  timeout: 30000,\n  name: 'Error'\n[exit code 1]")?.tail, ["Error: Failed to launch the browser process!"]);
  // A Python traceback keeps its exception, which looks like a field but is not indented (Codex).
  assert.deepEqual(failedCommandLines("python3 x.py", "Traceback (most recent call last):\n  File \"x.py\", line 1, in <module>\n    d['missing']\nKeyError: 'missing'\n[exit code 1]")?.tail, ["d['missing']", "KeyError: 'missing'"]);
  // A test's expected / actual lines are the point, not a trailer (Codex).
  assert.deepEqual(failedCommandLines("npm test", "comparison failed\n  expected: 42\n  actual: 41\n[exit code 1]")?.tail, ["expected: 42", "actual: 41"]);
  // npm's "ERR!" is an error marker, ending in "!" (Codex).
  assert.deepEqual(failedCommandLines("npm i", "npm ERR! code ERESOLVE\nnpm notice a\nnpm notice b\n[exit code 1]")?.tail, ["npm ERR! code ERESOLVE", "npm notice b"]);
  // Two plain lines are shown as they were.
  assert.deepEqual(failedCommandLines("npm test", "a\nb\nc\n[exit code 1]")?.tail, ["b", "c"]);
});

test("a Node footer is dropped only as a line of its own; stderr and reason fields stay (Codex)", () => {
  const a = failedCommandLines("node x.mjs", "Checking runtime\nNode.js v18 is not supported; install v22\n[exit code 1]")!;
  assert.ok(a.tail.join("\n").includes("install v22"), JSON.stringify(a.tail));
  const b = failedCommandLines("node x.mjs", "Error: command failed\n  stderr: 'configuration file is unreadable'\n  pid: 4242\n[exit code 1]")!;
  assert.ok(b.tail.join("\n").includes("configuration file is unreadable"), JSON.stringify(b.tail));
  assert.ok(!b.tail.join("\n").includes("pid"), JSON.stringify(b.tail));
});

test("a [cause] value that says why stays (Codex)", () => {
  const r = failedCommandLines("node x.mjs", "Error: request failed\n  [cause]: 'certificate expired'\n[exit code 1]")!;
  assert.ok(r.tail.join("\n").includes("certificate expired"), JSON.stringify(r.tail));
});
