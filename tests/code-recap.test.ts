// The recap on coming back to a conversation (FOL-576): made from what the session keeps, no model call.

import test from "node:test";
import assert from "node:assert/strict";
import { recapLines, fromConversation, compactedFiles, replyGist, recapText, goalLeftOf, personText, isSessionNote } from "../src/code-recap.mjs";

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
    { role: "user", content: [{ type: "tool_result", tool_use_id: "t", content: "ok" }, { type: "text", text: "[The person dropped the session's goal: do not end replies with a GOAL line any more.]" }] },
    { role: "assistant", content: [{ type: "text", text: "Found it in src/a.ts." }] },
  ]);
  assert.equal(got.you, "fix the bug");
  assert.equal(got.agent, "Found it in src/a.ts.");
  assert.deepEqual(got.todos, [{ content: "find it", status: "completed" }, { content: "fix it", status: "pending" }]);
  assert.deepEqual(got.files, { read: ["README.md"], changed: ["src/a.ts", "src/b.ts"] });
  assert.deepEqual(fromConversation("not a list"), { you: "", agent: "", todos: null, files: { read: [], changed: [] } });
  assert.deepEqual(compactedFiles("nothing here"), { read: [], changed: [] });
});

test("the person's words: a message of theirs that starts with a bracket stays; the notes and the carried part before it go (Codex)", () => {
  assert.equal(fromConversation([{ role: "user", content: [{ type: "text", text: "[release] check the build" }] }]).you, "[release] check the build");
  assert.equal(fromConversation([{ role: "user", content: "[WIP] tidy src/a.ts" }]).you, "[WIP] tidy src/a.ts");
  const goal = "[The person set a goal for this session: ship it\nWork toward it. End your reply with one last line, exactly \"GOAL MET\" or \"GOAL NOT MET: <what is left>\".]";
  const carry = "Earlier in this same session the person worked with foldrun code in foldrun's cloud. What was said:\n\nyou: hi\n\n(end of the earlier part — the person's message follows)";
  const sent = [carry, goal, "[Sent with this message as an image: a.png]", "The person ran `ls` in the folder (exit 0):\n```\na\n```", "now fix the tests\n\nand the docs"].join("\n\n");
  assert.equal(personText(sent), "now fix the tests\n\nand the docs");
  assert.equal(fromConversation([{ role: "user", content: sent }]).you, "now fix the tests\n\nand the docs");
  assert.equal(isSessionNote("[A cloud job finished while no turn was waiting for it — run r1, done.]\nit passed"), true);
  assert.equal(isSessionNote("[The plan] do x"), false);
});

test("recapLines: a job waiting for an approval is not finished; the goal a conversation had when it was left (Codex)", () => {
  const by = Object.fromEntries(recapLines({ jobs: [{ agent: "deployer", task: "ship", status: "awaiting-approval" }] }));
  assert.equal(by["still running"], "deployer: ship — waiting for an approval");
  assert.equal(by["finished while away"], undefined);
  const then = Object.fromEntries(recapLines({ goalThen: "ship the parser" }));
  assert.equal(then["goal then"], "ship the parser — not set now: /goal sets it again");
  assert.equal(Object.fromEntries(recapLines({ goal: "a", goalThen: "b" }))["goal then"], undefined);
});

test("the person's words: cloud jobs' results are never theirs — a steered results block, a carried results note over many paragraphs; a bracketed title stays (Codex r2)", () => {
  // As cloudSteer sends it into a turn: a block of its own, lowercase header, one paragraph or many.
  const news = "[cloud jobs: 1 results available, none still being watched]\n#1 run r1: completed, $0.02\n\n--- #1 (run r1): completed\nTask: fix it\nReport:\nAll green.\n\nSecond paragraph of the report.";
  assert.equal(personText(news), "");
  assert.equal(fromConversation([{ role: "user", content: [{ type: "text", text: "fix the tests" }] }, { role: "assistant", content: [{ type: "text", text: "on it" }] }, { role: "user", content: [{ type: "tool_result", tool_use_id: "x", content: "ok" }, { type: "text", text: "[cloud jobs: 1 results available, none still being watched]\n#1 run r1: completed" }] }]).you, "fix the tests");
  // Carried before the person's words (withNotes: notes, then what was typed): the report's paragraphs are not theirs.
  const carried = `[Cloud jobs that finished after your last words this turn — the person has not seen you say anything about them yet.]\n${news}\n\nnow ship it`;
  assert.equal(personText(carried), "now ship it");
  assert.equal(personText(`[Cloud job results given to you as the turn stopped, which may not have reached you:]\n${news}\n\nand the docs`), "and the docs");
  assert.equal(personText("[The Hobbit] is the book to summarise"), "[The Hobbit] is the book to summarise");
  assert.equal(personText("[The Hobbit]"), "[The Hobbit]");
});
