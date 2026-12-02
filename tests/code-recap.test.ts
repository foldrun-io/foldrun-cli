// The recap on coming back to a conversation (FOL-576): made from what the session keeps, no model call.

import test from "node:test";
import assert from "node:assert/strict";
import { recapLines, fromConversation, compactedFiles, replyGist, recapText, goalLeftOf } from "../src/code-recap.mjs";

test("recapLines: the last exchange, the goal and what is left, the open todos, the jobs, the files — and nothing when there is nothing", () => {
  assert.deepEqual(recapLines({}), []);
  const lines = recapLines({
    you: "build the parser",
    agent: "Wrote the parser in src/p.ts. Tests come next.\n\nGOAL NOT MET: the tests",
    turns: 4,
    goal: "ship the parser",
    todos: [{ content: "write the parser", status: "completed" }, { content: "add tests", status: "in_progress" }, { content: "update docs", status: "pending" }],
    jobs: [{ agent: "reviewer", task: "review the parser", status: "running" }, { agent: "coder", task: "port it", status: "succeeded", summary: "ported to Go" }],
    files: { read: ["README.md"], changed: ["src/p.ts"] },
  });
  const by = Object.fromEntries(lines);
  assert.equal(by["you asked"], "build the parser");
  assert.equal(by["the agent"], "Wrote the parser in src/p.ts.");
  assert.equal(by["so far"], "4 messages in this conversation");
  assert.equal(by.goal, "ship the parser — not met yet: the tests");
  assert.equal(by.next, "▸ add tests · update docs (1 of 3 done)");
  assert.equal(by["still running"], "reviewer: review the parser");
  assert.equal(by["finished while away"], "coder: port it — succeeded: ported to Go");
  assert.equal(by["changed before compacting"], "src/p.ts");
  assert.equal(by["read before compacting"], "README.md");
  assert.deepEqual(recapLines({ todos: [{ content: "a", status: "completed" }] }), [["todos", "all 1 done"]]);
});

test("recap text is one plain line: control characters and bidi marks out, long text clipped", () => {
  assert.equal(recapText("a\u001b[31mred\u001b[0m\nb‮c"), "a [31mred [0m b c");
  assert.equal([...recapText("x".repeat(500))].length, 140);
  assert.equal(replyGist("**Done.** The rest is fine."), "Done. The rest is fine.");
  assert.equal(replyGist("GOAL MET"), "");
  assert.equal(goalLeftOf("did it\nGOAL NOT MET: two tests fail"), "two tests fail");
});

test("fromConversation: the person's last words (never a tool result or a session note), the agent's last, its latest todo list, the last compaction's files", () => {
  const summary = "The conversation history before this point was compacted into the following summary:\n\n<summary>\nworked on it\n\n<read-files>\nREADME.md\n</read-files>\n\n<modified-files>\nsrc/a.ts\nsrc/b.ts\n</modified-files>\n</summary>";
  const got = fromConversation([
    { role: "user", content: [{ type: "text", text: summary }, { type: "text", text: "fix the bug" }] },
    { role: "assistant", content: [{ type: "tool_use", id: "t", name: "todo_write", input: { todos: [{ content: "find it", status: "completed" }, { content: "fix it", status: "pending" }] } }] },
    { role: "user", content: [{ type: "tool_result", tool_use_id: "t", content: "ok" }, { type: "text", text: "[a note the session added]" }] },
    { role: "assistant", content: [{ type: "text", text: "Found it in src/a.ts." }] },
  ]);
  assert.equal(got.you, "fix the bug");
  assert.equal(got.agent, "Found it in src/a.ts.");
  assert.deepEqual(got.todos, [{ content: "find it", status: "completed" }, { content: "fix it", status: "pending" }]);
  assert.deepEqual(got.files, { read: ["README.md"], changed: ["src/a.ts", "src/b.ts"] });
  assert.deepEqual(fromConversation("not a list"), { you: "", agent: "", todos: null, files: { read: [], changed: [] } });
  assert.deepEqual(compactedFiles("nothing here"), { read: [], changed: [] });
});
