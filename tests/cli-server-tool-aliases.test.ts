import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { localServerTools, updateGatewayTools } from "../src/commands.mjs";

function gateway(t: TestContext, types: string[], agent = "") {
  const url = "https://gateway.test";
  let project = "";
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const target = new URL(input);
    if (target.pathname === "/v1/models") {
      return Response.json({}, { headers: { "foldrun-server-tools": types.join(",") } });
    }
    return Response.json({ content: target.searchParams.get("path") === "AGENTS.md" ? project : target.searchParams.get("path") === "agents/coder/agent.md" ? agent : "" });
  });
  return (rule = "") => {
    project = rule ? `---\n${rule}\n---\n` : "";
    return localServerTools({ url, ws: "desk", agent: "coder", flags: { token: "test" } }, { url, key: "test" });
  };
}

test("file_extract obeys fetch and extraction restrictions", async (t) => {
  const extract = { type: "file_extract_20261129", name: "file_extract" };
  const offers = gateway(t, ["web_search_20250305", "web_browse_20251125", extract.type]);
  const search = { type: "web_search_20250305", name: "web_search" };
  assert.deepEqual(await offers(), [search, extract]);
  assert.deepEqual(await offers("web:\n  actions: [fetch]"), [extract]);
  assert.deepEqual(await offers("web:\n  actions: [search]"), [search]);
  for (const denied of ["web_fetch", "extract", "foldrun_extract", "file_extract", "file"]) {
    assert.deepEqual(await offers(`disallowedTools: [${denied}]`), [search], denied);
  }
});

test("discovery ignores retired names and ungranted second opinions, selecting one newest version", async (t) => {
  const offers = gateway(t, [
    "foldrun_extract_20261129", "foldrun_web_browse_20251125", "foldrun_docs_20261201", "foldrun_code_20261201",
    "foldrun_debate_20261127", "foldrun_review_20261127", "model_debate_20261127", "code_review_20261127",
    "web_search_20250305", "web_search_20260318", "web_fetch_20260318", "web_fetch_20250910",
    "code_execution_20250825", "code_execution_20260521", "code_execution_20260120", "docs_read_20261130", "docs_read_20261201",
  ]);
  assert.deepEqual(await offers(), [
    { type: "web_search_20260318", name: "web_search" },
    { type: "web_fetch_20260318", name: "web_fetch" },
    { type: "code_execution_20260521", name: "code_execution" },
    { type: "docs_read_20261201", name: "docs_read" },
  ]);
  for (const deny of ["foldrun_code", "code_run", "code_execution", "code"]) assert.deepEqual((await offers(`disallowedTools: [foldrun_docs, ${deny}]`)).map(x => x.name), ["web_search", "web_fetch"], deny);
});

test("a streamed announcement offers only the newest tool versions on the next turn", async (t) => {
  gateway(t, ["web_search_20250305"]);
  const url = "https://gateway.test";
  const s = { url, ws: "desk", agent: "coder", flags: { token: "test" } };
  const g = { url, key: "test" };
  await localServerTools(s, g);
  updateGatewayTools(s, url, ["web_search_20250305", "web_search_20260318", "file_extract_20261201", "file_extract_20261129"]);
  assert.deepEqual(await localServerTools(s, g), [
    { type: "web_search_20260318", name: "web_search" },
    { type: "file_extract_20261201", name: "file_extract" },
  ]);
});

test("second opinions require their own grant and respect both current and retired denials", async (t) => {
  const offers = gateway(t, ["model_debate_20261127", "code_review_20261127", "model_debate_20261126", "code_review_20261127"],
    "---\ntools: [debate, review]\nsecond_model: openai/gpt-x\n---\n");
  const debate = { type: "model_debate_20261127", name: "model_debate", model: "openai/gpt-x" };
  const review = { type: "code_review_20261127", name: "code_review", model: "openai/gpt-x" };
  assert.deepEqual(await offers(), [debate, review]);
  for (const deny of ["debate", "model_debate", "foldrun_debate"]) assert.deepEqual(await offers(`disallowedTools: [${deny}]`), [review]);
  for (const deny of ["review", "code_review", "foldrun_review"]) assert.deepEqual(await offers(`disallowedTools: [${deny}]`), [debate]);
});
