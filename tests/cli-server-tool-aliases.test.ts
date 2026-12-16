import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { localServerTools } from "../src/commands.mjs";

function gateway(t: TestContext, types: string[]) {
  const url = "https://gateway.test";
  let project = "";
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const target = new URL(input);
    if (target.pathname === "/v1/models") {
      return Response.json({}, { headers: { "foldrun-server-tools": types.join(",") } });
    }
    return Response.json({ content: target.searchParams.get("path") === "AGENTS.md" ? project : "" });
  });
  return (rule = "") => {
    project = rule ? `---\n${rule}\n---\n` : "";
    return localServerTools({ url, ws: "desk", agent: "coder", flags: { token: "test" } }, { url, key: "test" });
  };
}

for (const name of ["file_extract", "foldrun_extract"]) {
  test(`${name} keeps the advertised spelling and obeys fetch and extraction restrictions`, async (t) => {
    const type = `${name}_20261129`;
    const browse = name === "file_extract" ? "web_browse_20251125" : "foldrun_web_browse_20251125";
    const offers = gateway(t, ["web_search_20250305", browse, type]);
    const search = { type: "web_search_20250305", name: "web_search" };
    assert.deepEqual(await offers(), [search, { type, name }]);
    assert.deepEqual(await offers("web:\n  actions: [fetch]"), [{ type, name }]);
    assert.deepEqual(await offers("web:\n  actions: [search]"), [search]);
    for (const denied of ["web_fetch", "extract", "foldrun_extract", "file_extract", "file"]) {
      assert.deepEqual(await offers(`disallowedTools: [${denied}]`), [search], denied);
    }
  });
}

test("a gateway advertising both extraction types gets one declaration", async (t) => {
  const offers = gateway(t, ["file_extract_20261129", "foldrun_extract_20261129"]);
  assert.deepEqual(await offers(), [{ type: "file_extract_20261129", name: "file_extract" }]);
});
