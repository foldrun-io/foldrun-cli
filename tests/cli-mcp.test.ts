// `foldrun mcp` (1 Nov 2026): an MCP server on stdio that forwards each
// JSON-RPC line to the platform's POST /v1/mcp with this machine's sign-in.
// Against a fake platform: what is sent (path, key, revision header,
// read-only), what comes back on stdout (protocol only, one line each, the
// request's id on a refusal), and what is never forwarded.
//
//   node --test tests/cli-mcp.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { spawn } from "node:child_process";
import { serve, failing, raw, at } from "./fake-platform.ts";

const CLI = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");

/** The binary as an AI app runs it: lines in on stdin, then stdin closed. */
function mcp(url: string, lines: string[], extra: string[] = [], token: string | null = "k", env: Record<string, string> = {}): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve) => {
    const child = spawn((process.env.KODER_RUNTIME || process.execPath), [CLI, "mcp", "--url", url, ...(token ? ["--token", token] : []), ...extra], {
      env: { ...process.env, FOLDRUN_HOME: "/nonexistent/foldrun-home", FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", ...env },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("close", (code) => resolve({ stdout, stderr, code: code ?? 1 }));
    child.stdin.end(lines.map((l) => `${l}\n`).join(""));
  });
}
const out = (s: string) => s.trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));

/** A platform that answers like /v1/mcp: the method echoed back as the result. */
function platform() {
  return serve({
    "POST /v1/mcp": (body) => {
      const m = JSON.parse(body);
      if (m.id === undefined) return failing(202, {});
      if (m.method === "initialize") return { jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "foldrun", version: "test" } } };
      return { jsonrpc: "2.0", id: m.id, result: { echoed: m.method, params: m.params ?? null } };
    },
  });
}

test("each line goes to POST /v1/mcp with the key, and each answer comes back as one line", async () => {
  const s = await platform();
  try {
    const r = await mcp(s.url, [
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }),
      JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
      JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "project_check", arguments: { project: "desk" } } }),
    ]);
    assert.equal(r.code, 0, r.stderr);
    const answers = out(r.stdout);
    assert.equal(answers.length, 2, "the notification is answered with nothing");
    assert.deepEqual(answers.map((a) => a.id).sort(), [1, 2]);
    assert.equal(answers.find((a) => a.id === 2).result.echoed, "tools/call");
    assert.deepEqual(answers.find((a) => a.id === 2).result.params, { name: "project_check", arguments: { project: "desk" } });
    assert.match(r.stderr, /acting with --token/, "notes go to stderr, never stdout");

    assert.equal(s.seen.length, 3);
    for (const seen of s.seen) {
      assert.equal(seen.url, "/v1/mcp");
      assert.equal(seen.method, "POST");
      assert.equal(seen.headers.authorization, "Bearer k");
      assert.ok(seen.headers["foldrun-version"], "the API version this CLI was written against");
    }
    assert.equal(s.seen[0].headers["mcp-protocol-version"], undefined, "initialize goes before a revision is agreed");
    assert.equal(s.seen[2].headers["mcp-protocol-version"], "2025-06-18", "later calls carry the revision initialize agreed");
    assert.equal(s.seen[0].query.get("readonly"), null);
  } finally {
    s.close();
  }
});

test("--read-only asks the platform for the read tools only", async () => {
  const s = await platform();
  try {
    await mcp(s.url, [JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })], ["--read-only"]);
    assert.equal(s.seen[0].query.get("readonly"), "1");
  } finally {
    s.close();
  }
});

test("--fixed-tools asks for the fixed tools only, beside --read-only (FOL-684)", async () => {
  const s = await platform();
  try {
    await mcp(s.url, [JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })], ["--fixed-tools", "--read-only"]);
    assert.equal(s.seen[0].query.get("targets"), "0");
    assert.equal(s.seen[0].query.get("readonly"), "1");
  } finally {
    s.close();
  }
});

test("a line that is not JSON is answered -32700 and never sent", async () => {
  const s = await platform();
  try {
    const r = await mcp(s.url, ["{nope", JSON.stringify({ jsonrpc: "2.0", id: 7, method: "ping" })]);
    const answers = out(r.stdout);
    assert.equal(answers.find((a) => a.id === null).error.code, -32700);
    assert.equal(answers.find((a) => a.id === 7).result.echoed, "ping");
    assert.equal(s.seen.length, 1);
  } finally {
    s.close();
  }
});

test("a refusal before the message was read comes back with the request's id", async () => {
  const s = await serve({ "POST /v1/mcp": () => failing(401, { jsonrpc: "2.0", id: null, error: { code: -32603, message: "invalid API key" } }) });
  try {
    const r = await mcp(s.url, [JSON.stringify({ jsonrpc: "2.0", id: "a", method: "tools/list" })]);
    const [answer] = out(r.stdout);
    assert.equal(answer.id, "a");
    assert.match(answer.error.message, /^invalid API key — /, "with how to sign in again");
  } finally {
    s.close();
  }
});

test("a platform with no MCP endpoint, or a proxy's page, is a JSON-RPC error — never a stray line", async () => {
  const old = await serve({}); // every path: 404 { error: "run not found" }
  try {
    const r = await mcp(old.url, [JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} })]);
    const [answer] = out(r.stdout);
    assert.equal(answer.id, 1);
    assert.match(answer.error.message, /has no MCP endpoint/);
  } finally {
    old.close();
  }
  const proxy = await serve({ "POST /v1/mcp": () => raw("<html><title>Bad gateway</title></html>", "text/html", {}, 502) });
  try {
    const r = await mcp(proxy.url, [JSON.stringify({ jsonrpc: "2.0", id: 2, method: "ping" })]);
    const [answer] = out(r.stdout);
    assert.equal(answer.error.code, -32603);
    assert.match(r.stderr, /HTTP 502/);
  } finally {
    proxy.close();
  }
});

test("what went wrong is said in the person's brand: Claude repeats it to them", async () => {
  const line = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" });
  const says = async (env: Record<string, string>) => out((await mcp("http://127.0.0.1:1", [line], [], "k", env)).stdout)[0].error.message;
  assert.match(await says({ KODER_SITE: "cloudagent.ir" }), /^CloudAgent could not reach|^koder could not reach/);
  assert.match(await says({}), /^foldrun could not reach/);
});

test("a stray argument is refused, and nothing reaches stdout", async () => {
  const s = await platform();
  try {
    const r = await mcp(s.url, [], ["extra"]);
    assert.notEqual(r.code, 0);
    assert.match(r.stderr, /its verbs are connections \[<id>\], disconnect/);
    assert.equal(r.stdout, "");
  } finally {
    s.close();
  }
});

test("a sign-in renewed while the app keeps the server running is used from the next message on", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const s = await platform();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-mcp-home-"));
  const write = (token: string) =>
    fs.writeFileSync(path.join(home, "credentials.json"), JSON.stringify({ current: "acme", profiles: { acme: { url: s.url, token, account: "acme" } } }));
  write("old-key");
  try {
    const child = spawn((process.env.KODER_RUNTIME || process.execPath), [CLI, "mcp"], { env: { ...process.env, FOLDRUN_HOME: home, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1" } });
    let stdout = "";
    const answered = (n: number) =>
      new Promise<void>((resolve) => {
        const check = () => (stdout.trim().split("\n").filter(Boolean).length >= n ? resolve() : setTimeout(check, 20));
        check();
      });
    child.stdout.on("data", (d) => (stdout += d));
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" })}\n`);
    await answered(1);
    write("renewed-key"); // what another command's renewal leaves behind
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "ping" })}\n`);
    await answered(2);
    child.stdin.end();
    await new Promise((r) => child.on("close", r));
    assert.deepEqual(s.seen.map((x) => x.headers.authorization), ["Bearer old-key", "Bearer renewed-key"]);
  } finally {
    s.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the account is pinned at start: switching profiles elsewhere does not move a running session", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const a = await platform();
  const b = await platform();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-mcp-pin-"));
  const write = (current: string) =>
    fs.writeFileSync(
      path.join(home, "credentials.json"),
      JSON.stringify({ current, profiles: { acme: { url: a.url, token: "acme-key", account: "acme" }, beta: { url: b.url, token: "beta-key", account: "beta" } } }),
    );
  write("acme");
  try {
    const child = spawn((process.env.KODER_RUNTIME || process.execPath), [CLI, "mcp"], { env: { ...process.env, FOLDRUN_HOME: home, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1" } });
    let stdout = "";
    const answered = (n: number) =>
      new Promise<void>((resolve) => {
        const check = () => (stdout.trim().split("\n").filter(Boolean).length >= n ? resolve() : setTimeout(check, 20));
        check();
      });
    child.stdout.on("data", (d) => (stdout += d));
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" })}\n`);
    await answered(1);
    write("beta"); // `foldrun use beta` in another terminal
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "ping" })}\n`);
    await answered(2);
    child.stdin.end();
    await new Promise((r) => child.on("close", r));
    assert.deepEqual(a.seen.map((x) => x.headers.authorization), ["Bearer acme-key", "Bearer acme-key"]);
    assert.equal(b.seen.length, 0, "beta's platform never hears from it, and never gets acme's key");
  } finally {
    a.close();
    b.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("mcp connections lists the AI apps connected over OAuth; mcp disconnect ends one, and asks first", async () => {
  const { at } = await import("./fake-platform.ts");
  const row = { id: "g1", client: "Claude", clientId: "fmcp_c_x", redirectHost: "claude.ai", person: "ana@acme.test", role: "admin", workspaces: null, access: "write", createdAt: "2026-11-01T04:00:00Z", lastUsedAt: null, revokedAt: null };
  const s = await serve({
    "GET /v1/mcp/connections": () => ({ connections: [row], everyone: true }),
    "DELETE /v1/mcp/connections/g1": () => ({ ok: true, id: "g1", revoked: true }),
  });
  try {
    const ls = await at(s.url, "mcp", "connections");
    assert.equal(ls.code, 0, ls.out);
    assert.match(ls.out, /Claude .*claude\.ai .*read and act .*all projects/);
    assert.match(ls.out, /g1 · ana@acme\.test/);
    const all = await at(s.url, "mcp", "connections", "--all", "--json");
    assert.equal(JSON.parse(all.out.slice(all.out.indexOf("{"))).connections[0].id, "g1");
    assert.equal(s.seen.at(-1)!.query.get("all"), "1");

    const unasked = await at(s.url, "mcp", "disconnect", "g1");
    assert.notEqual(unasked.code, 0, "no terminal to ask, no --yes: nothing is sent");
    assert.ok(!s.seen.some((x) => x.method === "DELETE"));
    const done = await at(s.url, "mcp", "disconnect", "g1", "--yes");
    assert.equal(done.code, 0, done.out);
    assert.match(done.out, /disconnected g1/);
    assert.ok(s.seen.some((x) => x.method === "DELETE" && x.url === "/v1/mcp/connections/g1"));

    const wrong = await at(s.url, "mcp", "frobnicate");
    assert.notEqual(wrong.code, 0);
    assert.match(wrong.out, /its verbs are connections \[<id>\], disconnect/);
  } finally {
    s.close();
  }
});

test("mcp connections shows a REST API app's scopes; mcp connections <id> inspects one", async () => {
  const { at } = await import("./fake-platform.ts");
  const row = { id: "g2", client: "Reports Inc", clientId: "fmcp_c_y", redirectHost: "reports.example", person: "vic@acme.test", role: "viewer", workspaces: ["desk"], access: "read", resource: "api", scopes: ["project:read", "runs:read"], createdAt: "2026-12-01T04:00:00Z", lastUsedAt: "2026-12-02T05:30:00Z", revokedAt: null };
  const s = await serve({
    "GET /v1/mcp/connections": () => ({ connections: [row], everyone: false }),
    "GET /v1/mcp/connections/g2": () => ({ connection: { ...row, machine: false, revokedBy: null } }),
  });
  try {
    const ls = await at(s.url, "mcp", "connections");
    assert.equal(ls.code, 0, ls.out);
    assert.match(ls.out, /Reports Inc .*REST API: project:read runs:read .*desk/);
    const one = await at(s.url, "mcp", "connections", "g2");
    assert.equal(one.code, 0, one.out);
    assert.match(one.out, /signed in to\s+the REST API/);
    assert.match(one.out, /scopes\s+project:read runs:read/);
    assert.match(one.out, /approved by\s+vic@acme\.test/);
    assert.match(one.out, /acts as\s+viewer at most/);
    assert.match(one.out, /foldrun mcp disconnect g2/);
    assert.ok(s.seen.some((x) => x.method === "GET" && x.url === "/v1/mcp/connections/g2"));
    const json = await at(s.url, "mcp", "connections", "g2", "--json");
    assert.deepEqual(JSON.parse(json.out.slice(json.out.indexOf("{"))).scopes, ["project:read", "runs:read"]);
    const two = await at(s.url, "mcp", "connections", "g2", "g3");
    assert.notEqual(two.code, 0);
  } finally {
    s.close();
  }
});

test("mcp clients add: registers a machine client with the role, workspaces and access asked, prints the secret once", async () => {
  const sent: unknown[] = [];
  const s = await serve({
    "/v1/mcp/clients": (body) => { sent.push(JSON.parse(body)); return { client_id: "fmcp_c_x", client_secret: "fmcp_cs_y", grant: "g1", token_endpoint: "https://app.test/v1/mcp/oauth/token", token_endpoint_auth_method: "client_secret_basic" }; },
  });
  const r = await at(s.url, "mcp", "clients", "add", "Nightly bot", "--role", "editor", "--projects", "desk,ops", "--write");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(sent[0], { name: "Nightly bot", role: "editor", projects: ["desk", "ops"], access: "write", token_auth: "client_secret_basic" });
  assert.match(r.out, /client_secret\s+fmcp_cs_y/);
  assert.match(r.out, /mcp disconnect g1/);
});

const PNG = Buffer.from("png").toString("base64");
/** A platform with the cloud browser, at the address /v1/me names. */
async function withBrowser(answer: (body: any) => any = (b) => ({ url: b.url, text: "# Tea" })) {
  let at = "";
  const s = await serve({
    "GET /v1/me": () => ({ organization: "desk", modelsUrl: at }),
    "POST /v1/browse": (body) => answer(JSON.parse(body)),
    "POST /v1/mcp": (body) => {
      const m = JSON.parse(body);
      return m.method === "tools/list" ? { jsonrpc: "2.0", id: m.id, result: { tools: [{ name: "run_list" }] } } : { jsonrpc: "2.0", id: m.id, result: { echoed: m.method } };
    },
  });
  at = s.url;
  return s;
}
const browseCall = (args: unknown, id = 7) => JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name: "web_browse", arguments: args } });

test("--web serves the web tools alone, and `mcp` without it is as it was", async () => {
  const s = await withBrowser();
  try {
    const lines = [
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }),
      JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
      JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
      JSON.stringify({ jsonrpc: "2.0", id: 3, method: "resources/list" }),
      JSON.stringify({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "run_list", arguments: {} } }),
      JSON.stringify([{ jsonrpc: "2.0", id: 5, method: "ping" }]),
    ];
    const rs = out((await mcp(s.url, lines, ["--web"])).stdout);
    const by = (id: number) => rs.find((r) => r.id === id);
    assert.equal(rs.length, 5);
    assert.equal(rs.find((r) => r.id === null).error.code, -32600, "a batch is refused, never left unanswered");
    assert.equal(by(1).result.protocolVersion, "2025-06-18");
    assert.equal(by(1).result.serverInfo.name, "web");
    assert.deepEqual(by(2).result.tools.map((x: any) => x.name), ["web_search", "web_fetch", "web_browse", "browser_wait_for_person", "code_execution", "generate", "extract", "docs"]);
    assert.equal(out((await mcp(s.url, [lines[2]], ["--cloud-browser"])).stdout)[0].result.tools.map((x: any) => x.name).join(), "web_browse", "what 86.1.0 setups start: the cloud browser alone");
    assert.match(out((await mcp(s.url, [browseCall({ url: "https://example.com" })], ["--cloud-browser"])).stdout)[0].result.content[0].text, /# Tea/);
    assert.equal(by(3).error.code, -32601);
    assert.equal(by(4).error.code, -32602);
    assert.equal(s.seen.some((x) => x.url === "/v1/mcp"), false);
    assert.deepEqual(out((await mcp(s.url, [lines[2]])).stdout)[0].result.tools.map((x: any) => x.name), ["run_list"]);
    assert.equal((await mcp(s.url, [lines[2]], ["--web", "--read-only"])).code, 1);
  } finally {
    s.close();
  }
});

test("web_browse goes to /v1/browse with the sign-in, once, and never to /v1/mcp", async () => {
  const s = await withBrowser();
  try {
    const r = out((await mcp(s.url, [browseCall({ where: "cloud", url: "https://example.com", steps: [{ click: "text=Tea" }, { fill: "#q", text: "text=a" }] })], ["--web"])).stdout)[0];
    assert.equal(r.id, 7);
    assert.equal(r.result.isError, false);
    assert.match(r.result.content[0].text, /https:\/\/example\.com[\s\S]*# Tea/);
    const sent = s.seen.filter((x) => x.url === "/v1/browse");
    assert.equal(sent.length, 1);
    assert.equal(sent[0].headers["x-api-key"], "k");
    assert.deepEqual(JSON.parse(sent[0].body).steps, [{ click: "text=Tea >> visible=true" }, { fill: "#q", text: "text=a" }], "the visible match, and typed text left alone");
    assert.match(r.result.content[0].text, /may have changed/);
    assert.equal(s.seen.some((x) => x.url === "/v1/mcp"), false);
  } finally {
    s.close();
  }
});

test("web_search and web_fetch go to their own doors, a slow one is read at its address, a failure says why", async () => {
  let at = "";
  const s = await serve({
    "GET /v1/me": () => ({ organization: "desk", modelsUrl: at }),
    "POST /v1/search": () => ({ id: "search_1", status: "succeeded", result: { query: "tea", results: [{ url: "https://t.example", title: "Tea", snippet: "Leaves", page_age: null }] } }),
    "POST /v1/fetch": (body) => JSON.parse(body).input.url.endsWith("/no")
      ? { id: "fetch_2", status: "failed", error: { type: "url_not_accessible", message: "no page there" } }
      : {},
  });
  at = s.url;
  const call = (id: number, name: string, args: unknown) => JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
  try {
    const rs = out((await mcp(s.url, [
      call(1, "web_search", { query: "tea", blocked_domains: ["x.example"] }),
      call(3, "web_fetch", { where: "cloud", url: "https://t.example/no" }),
      call(4, "web_fetch", { where: "cloud", url: "http://localhost:3000" }),
      call(5, "web_search", { q: "tea" }),
    ], ["--web"])).stdout);
    const by = (id: number) => rs.find((r) => r.id === id).result;
    assert.match(by(1).content[0].text, /1\. Tea\n {3}https:\/\/t\.example\n {3}Leaves/);
    assert.equal(by(1).isError, false);
    assert.match(by(3).content[0].text, /url_not_accessible.*no page there/);
    assert.equal(by(3).isError, true);
    assert.equal(by(4).isError, true);
    assert.doesNotMatch(by(4).content[0].text, /where: "cloud"/, "a page of this computer is never offered to the cloud");
    assert.match(by(5).content[0].text, /does not take q/);
    const sent = s.seen.filter((x) => x.url.startsWith("/v1/search"));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].headers["x-api-key"], "k");
    assert.deepEqual(JSON.parse(sent[0].body), { input: { query: "tea" }, options: { blocked_domains: ["x.example"] } });
    assert.equal(s.seen.some((x) => x.url === "/v1/mcp"), false);
  } finally {
    s.close();
  }
  const { cloudWeb } = await import("../src/browse-cloud.mjs");
  const seen: string[] = [];
  const r = await cloudWeb({ gatewayUrl: "https://g.example", key: "k", fetchImpl: (async (u: string) => { seen.push(u); return seen.length < 3 ? Response.json({ id: "fetch_1", status: "running" }, { status: 202 }) : Response.json({ id: "fetch_1", status: "succeeded", result: { url: "u", title: "T", text: "body", truncated: true } }); }) as any }, "fetch", { input: { url: "https://t.example" } });
  assert.deepEqual(seen, ["https://g.example/v1/fetch?wait=50", "https://g.example/v1/fetch/fetch_1?wait=50", "https://g.example/v1/fetch/fetch_1?wait=50"]);
  assert.match(r.text, /T\n\nbody\n\n\(cut here/);
  const { cloudBrowse } = await import("../src/browse-cloud.mjs");
  const gone = { gatewayUrl: "https://g.example", key: "k", fetchImpl: (async () => new Response("<html>timeout</html>", { status: 504 })) as any };
  assert.match((await cloudWeb(gone, "fetch", {})).text, /may have run, and was not repeated/, "a proxy's page says nothing of the outcome");
  assert.match((await cloudBrowse(gone, { steps: [{ click: "text=Pay" }] })).text, /outcome is unknown/);
  assert.equal(r.isError, false);
});

test("code_execution runs a bash command in a cloud sandbox: POST /v1/code_execution with the sign-in, output back; 202 is polled, no credits is named", async () => {
  let at = "";
  const s = await serve({
    "GET /v1/me": () => ({ organization: "desk", modelsUrl: at }),
    "POST /v1/code_execution": () => ({ id: "cj_1", tool: "code_execution", status: "succeeded", result: { stdout: "4\n", stderr: "", exit_code: 0, seconds: 1, stdout_truncated: false, stderr_truncated: false }, usage: { seconds: 1, cost_usd: 0 } }),
  });
  at = s.url;
  const call = (id: number, name: string, args: unknown) => JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
  try {
    const rs = out((await mcp(s.url, [call(1, "code_execution", { command: "python3 -c 'print(2+2)'", timeout_s: 30 })], ["--web"])).stdout);
    const r2 = rs.find((x) => x.id === 1).result;
    assert.equal(r2.isError, false);
    assert.match(r2.content[0].text, /Exit code: 0/);
    assert.match(r2.content[0].text, /stdout:\n4/);
    const sent = s.seen.filter((x) => x.url.startsWith("/v1/code_execution"));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].headers["x-api-key"], "k");
    assert.deepEqual(JSON.parse(sent[0].body), { input: { command: "python3 -c 'print(2+2)'" }, options: { timeout_s: 30 } });
    assert.equal(s.seen.some((x) => x.url === "/v1/mcp"), false);
  } finally {
    s.close();
  }
  const { cloudCode, placeOf } = await import("../src/browse-cloud.mjs").then(async (m) => ({ cloudCode: m.cloudCode, placeOf: (await import("../src/web-mcp.mjs")).placeOf }));
  assert.equal(placeOf("code_execution", {}), "cloud", "code_execution always runs in the cloud");
  const seen: string[] = [];
  const okr = await cloudCode({ gatewayUrl: "https://g.example", key: "k", fetchImpl: (async (u: string) => { seen.push(String(u)); return seen.length < 2 ? Response.json({ id: "cj_9", status: "running" }, { status: 202 }) : Response.json({ id: "cj_9", status: "succeeded", result: { stdout: "hi", stderr: "oops", exit_code: 0, seconds: 2, stdout_truncated: false, stderr_truncated: false } }); }) as any }, { command: "echo hi" });
  assert.deepEqual(seen, ["https://g.example/v1/code_execution?wait=50", "https://g.example/v1/code_execution/cj_9?wait=50"]);
  assert.equal(okr.isError, false);
  assert.match(okr.text, /stdout:\nhi[\s\S]*stderr:\noops/);
  const withFiles = await cloudCode({ gatewayUrl: "https://g.example", key: "k", fetchImpl: (async () => Response.json({ id: "cj_f", status: "succeeded", result: { stdout: "done", stderr: "", exit_code: 0, seconds: 1, stdout_truncated: false, stderr_truncated: false, content: [{ type: "bash_code_execution_output", file_id: "file_abc" }] } })) as any }, { command: "echo hi > $OUTPUT_DIR/a" });
  assert.match(withFiles.text, /saved files[\s\S]*file_abc/, "persisted $OUTPUT_DIR file ids are surfaced, not dropped");
  const broke = await cloudCode({ gatewayUrl: "https://g.example", key: "k", fetchImpl: (async () => Response.json({ error: { code: "credits_empty", message: "out of credits" } }, { status: 402 })) as any }, { command: "echo hi" });
  assert.equal(broke.noCredits, true);
  assert.match(broke.text, /out of credits/);
});

test("platform tools generate, extract and docs run in the cloud through the gateway", async () => {
  // docs end-to-end through the MCP server, to prove the runPlatform dispatch and the request body.
  let at = "";
  const s = await serve({
    "GET /v1/me": () => ({ organization: "desk", modelsUrl: at }),
    "POST /v1/docs": () => ({ id: "docs_1", tool: "docs", status: "succeeded", result: { text: "# Next.js\nuse the app router" }, usage: { requests: 1 } }),
  });
  at = s.url;
  const call = (id: number, name: string, args: unknown) => JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
  try {
    const rs = out((await mcp(s.url, [call(1, "docs", { library: "next.js", topic: "routing" })], ["--web"])).stdout);
    const r = rs.find((x) => x.id === 1).result;
    assert.equal(r.isError, false);
    assert.match(r.content[0].text, /app router/);
    const sent = s.seen.filter((x) => x.url.startsWith("/v1/docs"));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].headers["x-api-key"], "k");
    assert.deepEqual(JSON.parse(sent[0].body), { input: { library: "next.js", topic: "routing" } });
  } finally {
    s.close();
  }

  const { cloudGenerate, cloudExtract, cloudDocs, EXTRACT_MAX_BYTES } = await import("../src/browse-cloud.mjs");
  const { placeOf } = await import("../src/web-mcp.mjs");
  for (const n of ["generate", "extract", "docs"]) assert.equal(placeOf(n, {}), "cloud", `${n} always runs in the cloud`);

  // generate: the base64 the cloud returns is decoded and written on this computer; the path comes back.
  let wrote: { name: string; bytes: Buffer } | null = null;
  const gen = await cloudGenerate(
    { gatewayUrl: "https://g.example", key: "k", writeFile: (name, bytes) => { wrote = { name, bytes }; return `/out/${name}`; },
      fetchImpl: (async (u: string, init: any) => { assert.equal(JSON.parse(init.body).input.format, "pptx"); return Response.json({ id: "generate_1", tool: "generate", status: "succeeded", result: { name: "deck.pptx", usd: 0.5, size: 4, base64: Buffer.from("PPTX").toString("base64") }, usage: { requests: 1 } }); }) as any },
    { format: "pptx", markdown: "# Title" },
  );
  assert.equal(gen.isError, false);
  assert.match(gen.text, /deck\.pptx[\s\S]*\/out\/deck\.pptx/);
  assert.equal(wrote!.name, "deck.pptx");
  assert.equal(wrote!.bytes.toString(), "PPTX");
  const quote = await cloudGenerate({ gatewayUrl: "https://g.example", key: "k", fetchImpl: (async () => Response.json({ id: "generate_q", status: "succeeded", result: { name: "deck.pptx", usd: 0.5 } })) as any }, { format: "pptx", quote: true });
  assert.match(quote.text, /Quote for deck\.pptx/);

  // extract: the local file is sent whole, polled, and read back as text; the size limit is enforced.
  const seen: string[] = [];
  const ext = await cloudExtract(
    { gatewayUrl: "https://g.example", key: "k", statFile: () => ({ isFile: () => true, size: 14 }) as any, readFile: () => Buffer.from("%PDF-1.7 bytes"),
      fetchImpl: (async (u: string, init: any) => { seen.push(String(u)); if (seen.length < 2) { assert.equal(Buffer.from(init.body).toString(), "%PDF-1.7 bytes"); return Response.json({ id: "ex_1", status: "running" }, { status: 202 }); } return Response.json({ text: "the file's words", status: "done" }); }) as any },
    { path: "/tmp/report.pdf", lang: "en" },
  );
  assert.equal(ext.isError, false);
  assert.match(ext.text, /report\.pdf[\s\S]*the file's words/);
  assert.match(seen[0], /\/v1\/extract\?.*name=report\.pdf/);
  assert.match(seen[0], /lang=en/);
  // The size is checked from stat, before the bytes are read: a huge file or a device never gets read whole.
  let read = false;
  const tooBig = await cloudExtract({ gatewayUrl: "https://g.example", key: "k", statFile: () => ({ isFile: () => true, size: EXTRACT_MAX_BYTES + 1 }) as any, readFile: () => { read = true; return Buffer.alloc(0); }, fetchImpl: (async () => { throw new Error("should not be called"); }) as any }, { path: "/tmp/huge.pdf" });
  assert.equal(tooBig.isError, true);
  assert.match(tooBig.text, /over the .* limit/);
  assert.equal(read, false, "the file is never read when stat already says it is too big");
  const notFile = await cloudExtract({ gatewayUrl: "https://g.example", key: "k", statFile: () => ({ isFile: () => false, size: 1 }) as any, fetchImpl: (async () => { throw new Error("should not be called"); }) as any }, { path: "/dev/zero" });
  assert.match(notFile.text, /not a regular file/);

  // docs unit: a result string is rendered; no credits names it.
  const d = await cloudDocs({ gatewayUrl: "https://g.example", key: "k", fetchImpl: (async () => Response.json({ id: "docs_2", status: "succeeded", result: { text: "api docs here" } })) as any }, { library: "stripe" });
  assert.match(d.text, /api docs here/);
  const noCred = await cloudGenerate({ gatewayUrl: "https://g.example", key: "k", fetchImpl: (async () => Response.json({ error: { code: "credits_empty", message: "out of credits" } }, { status: 402 })) as any }, { format: "pdf", markdown: "x" });
  assert.equal(noCred.noCredits, true);
});

test("generate speaks the real route: no Idempotency-Key, kept alive, waits when asked, priced in credits", async () => {
  const { cloudGenerate } = await import("../src/browse-cloud.mjs");
  const posts: string[] = [];
  const got = await cloudGenerate(
    { gatewayUrl: "https://g.example", key: "k", writeFile: (name) => `/out/${name}`,
      // The platform's own rules (gateway-door generateRoute): the header is refused, and a busy engine says how long.
      fetchImpl: (async (u: string, init: any) => {
        if (String(u).endsWith("/v1/pricing")) return Response.json({ creditUsd: 0.01 });
        posts.push(String(u));
        const h = new Headers(init.headers);
        if (h.has("idempotency-key")) return Response.json({ error: { code: "invalid_tool_input", message: "this route takes no Idempotency-Key" } }, { status: 400 });
        assert.equal(h.get("foldrun-keepalive"), "json");
        if (posts.length === 1) return Response.json({ error: { code: "unavailable", message: "starting up" } }, { status: 503, headers: { "retry-after": "1" } });
        return Response.json({ id: "generate_1", status: "succeeded", result: { name: "a.pdf", usd: 0.024, size: 1, base64: "QQ==" } });
      }) as any },
    { format: "pdf", markdown: "x" },
  );
  assert.equal(got.isError, false, got.text);
  assert.deepEqual(posts, ["https://g.example/v1/generate", "https://g.example/v1/generate"]);
  assert.match(got.text, /2\.4 credits/);
});

test("generate saves safely: a person's folder, no overwrite, Persian names kept", async () => {
  const { cloudGenerate, safeName, saveDirs } = await import("../src/browse-cloud.mjs");
  // Persian letters and digits survive; path separators, control and Windows-illegal characters do not; a reserved
  // device name and a trailing dot/space are refused.
  assert.match(safeName("گزارش.pptx", "pptx"), /^گزارش\.pptx$/);
  assert.equal(safeName("a/b<>:*.docx", "docx").includes("/"), false);
  assert.match(safeName("CON", "pdf"), /^file\.pdf$/);
  assert.equal(safeName("report. ", "pdf"), "report");
  // The working directory comes first only when it is under the person's home; Downloads then home always follow.
  const home = path.join(os.tmpdir(), "h" + Date.now());
  assert.deepEqual(saveDirs(home, path.join(home, "proj")), [path.join(home, "proj"), path.join(home, "Downloads"), home]);
  assert.deepEqual(saveDirs(home, "/elsewhere"), [path.join(home, "Downloads"), home]);
  // The real writer, under a temp home: it never writes over a file that is there.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gen-"));
  const origHome = process.env.HOME; const origCwd = process.cwd();
  process.env.HOME = dir; process.chdir(dir);
  try {
    const once = () => cloudGenerate({ gatewayUrl: "https://g.example", key: "k", fetchImpl: (async () => Response.json({ id: "generate_1", status: "succeeded", result: { name: "گزارش.pptx", usd: 0.5, size: 1, base64: Buffer.from("A").toString("base64") } })) as any }, { format: "pptx" });
    const a = await once(); const b = await once();
    assert.match(a.text, /گزارش\.pptx/);
    assert.match(b.text, /گزارش \(2\)\.pptx/, "the second file does not overwrite the first");
    assert.ok(fs.existsSync(path.join(dir, "گزارش.pptx")) && fs.existsSync(path.join(dir, "گزارش (2).pptx")));
  } finally {
    process.chdir(origCwd); if (origHome === undefined) delete process.env.HOME; else process.env.HOME = origHome;
  }
});

test("--web starts signed out: this computer's tools work, the cloud's say to sign in", async () => {
  const s = await serve({});
  try {
    const rs = out((await mcp(s.url, [
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "web_fetch", arguments: { url: "http://localhost:1/" } } }),
      JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "web_search", arguments: { query: "tea" } } }),
    ], ["--web"], null)).stdout);
    const by = (id: number) => rs.find((r) => r.id === id).result;
    assert.equal(by(1).tools.length, 8);
    assert.match(by(2).content[0].text, /from this computer/);
    assert.match(by(3).content[0].text, /login|signed in/);
    assert.equal(by(3).isError, true);
  } finally {
    s.close();
  }
});

test("a CloudAgent person is told koder's commands, never foldrun's", async () => {
  const s = await serve({});
  const site = process.env.KODER_SITE;
  process.env.KODER_SITE = "cloudagent.ir";
  try {
    const rs = out((await mcp(s.url, [
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "web_browse", arguments: { url: "https://example.com" } } }),
      JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "web_search", arguments: { query: "tea" } } }),
    ], ["--web"])).stdout);
    for (const r of rs) {
      assert.equal(r.result.isError, true);
      assert.doesNotMatch(r.result.content[0].text, /foldrun/i);
    }
    assert.match(rs.find((r) => r.id === 1).result.content[0].text, /koder browser setup/);
  } finally {
    if (site === undefined) delete process.env.KODER_SITE; else process.env.KODER_SITE = site;
    s.close();
  }
});

test("web_browse gives a screenshot as an image", async () => {
  const s = await withBrowser((b) => ({ url: b.url, screenshot: { data: PNG } }));
  try {
    const r = out((await mcp(s.url, [browseCall({ where: "cloud", url: "https://example.com", mode: "screenshot" })], ["--web"])).stdout)[0];
    assert.deepEqual(r.result.content[1], { type: "image", data: PNG, mimeType: "image/png" });
    assert.match(r.result.content[0].text, /^\[This ran in a browser in the cloud, on the person's credits\./);
  } finally {
    s.close();
  }
});

test("web_browse says why when it cannot run: no credits, this computer, a wrong step", async () => {
  const s = await withBrowser(() => failing(402, { type: "error", error: { type: "credits_empty", code: "credits_empty", message: "You're out of credits." } }));
  try {
    const rs = out((await mcp(s.url, [browseCall({ where: "cloud", url: "https://example.com" }, 1), browseCall({ where: "cloud", url: "https://example.com", steps: [{ dance: "x" }] }, 3)], ["--web"])).stdout);
    const text = (id: number) => rs.find((r) => r.id === id).result.content[0].text;
    for (const r of rs) assert.equal(r.result.isError, true);
    assert.match(text(1), /out of credits/);
    assert.match(text(3), /each step is one of/);
    assert.equal(s.seen.filter((x) => x.url === "/v1/browse").length, 1);
  } finally {
    s.close();
  }
});

test("no credits: the platform's words whole, the top-up page once, what is still free, and no offer of the cloud", async () => {
  const message = "Web search was not run: it is paid from CloudAgent credits, and you have none left. This is separate from your Claude plan, which still works.";
  const top = "https://dash.example/billing";
  let at = "";
  const body = (m: string) => failing(402, { type: "error", error: { type: "credits_empty", message: m, top_up_url: top } });
  const s = await serve({
    "GET /v1/me": () => ({ organization: "desk", modelsUrl: at }),
    "POST /v1/search": () => body(message),
    "POST /v1/fetch": () => body(`${message} Top up: ${top}`),
    "POST /v1/browse": () => body(message),
  });
  at = s.url;
  const call = (id: number, name: string, args: any) => JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
  try {
    const rs = out((await mcp(s.url, [
      call(1, "web_search", { query: "tea" }),
      call(2, "web_fetch", { url: "https://example.com", where: "cloud" }),
      call(3, "web_browse", { url: "https://example.com", where: "cloud" }),
    ], ["--web"])).stdout);
    assert.equal(rs.length, 3);
    for (const r of rs) {
      const text = r.result.content[0].text;
      assert.equal(r.result.isError, true);
      assert.ok(text.includes(message), text);
      assert.equal(text.split(top).length, 2, "the top-up page, once");
      assert.match(text, /do not say the plan or its weekly limit is used up unless it does/);
      assert.match(text, /Still free, on this computer: web_fetch and web_browse/);
      assert.doesNotMatch(text, /The cloud may manage it/);
    }
  } finally {
    s.close();
  }
});

test("a spending limit is not an empty balance: its own words, and no word of topping up", async () => {
  const s = await withBrowser(() => failing(402, { type: "error", error: { type: "tool_refused", code: "extra_usage_cap", message: "Your organization reached its monthly limit." } }));
  try {
    const r = out((await mcp(s.url, [browseCall({ where: "cloud", url: "https://example.com" })], ["--web"])).stdout)[0].result;
    assert.equal(r.isError, true);
    assert.match(r.content[0].text, /monthly limit/);
    assert.doesNotMatch(r.content[0].text, /top.?up|Still free/i);
  } finally {
    s.close();
  }
});

test("web_fetch and web_browse run here unless told otherwise, and the cloud is offered only where it could help", async () => {
  const w = await import("../src/web-mcp.mjs");
  assert.equal(w.placeOf("web_search", {}), "cloud");
  assert.equal(w.placeOf("web_browse", { url: "https://a.example" }), "here");
  assert.equal(w.placeOf("web_browse", { url: "https://a.example", where: "cloud" }), "cloud");
  assert.equal(w.placeOf("web_browse", { url: "http://localhost:3000", where: "cloud" }), "here", "the cloud cannot reach it");
  assert.deepEqual(w.forCloud("web_browse", { url: "u", mode: "page", where: "cloud" }), { url: "u" });
  assert.equal(w.placeOf("web_fetch", { url: "http://192.168.1.1/", where: "cloud" }), "here");
  assert.equal(w.placeOf("browser_wait_for_person", { where: "cloud" }), "here", "it has no cloud");
  assert.match(w.cloudProblem("web_browse", { steps: [{ goto: "http://localhost:3000" }] })!, /cannot reach/);
  assert.match(w.cloudProblem("web_browse", { steps: [{ click: "@e13" }] })!, /ref/);
  assert.match(w.cloudProblem("web_browse", { steps: [{ fill: "@f1e5", text: "Sara" }] })!, /ref/);
  assert.match(w.cloudProblem("web_browse", { steps: [{ get: "title" }] })!, /no get or extract/);
  assert.equal(w.cloudProblem("web_browse", { steps: [{ click: "text=Tea" }, { goto: "https://a.example" }] }), null);
  const fetched = async (r: any, url = "https://a.example") => (await w.fetchOnThisComputer({ url, where: "here" }, { fetchHere: async (i: any) => { assert.deepEqual(i, { url }); return { text: "404 private", isError: true, ...r }; } })).content[0].text;
  assert.match(await fetched({ elsewhere: true }), /ask them first/, "decided by the outcome, never the page's words");
  assert.doesNotMatch(await fetched({}), /cloud/);
  assert.match(await fetched({}, "http://192.168.1.1/"), /opens with web_browse/);
  const { fetchHere } = await import("../src/web-here.mjs");
  for (const url of ["https://u:p@example.com/", "ftp://example.com/", "nope", "http://10.0.0.1/"]) assert.equal((await fetchHere({ url })).elsewhere, false, url);
  assert.equal((await fetchHere({ url: "https://no-such-host.invalid/" })).elsewhere, true);
  const down = async () => ({ error: "no driver" });
  const text = async (input: any) => (await w.browseOnThisComputer(down, "web_browse", input, {})).content[0].text;
  assert.match(await text({ url: "https://a.example" }), /not ready: no driver[\s\S]*ask them first/);
  assert.doesNotMatch(await text({ url: "http://localhost:3000" }), /cloud/);
  assert.doesNotMatch(await text({ steps: [{ click: "a" }] }), /cloud/, "the open page has no address to send");
  assert.doesNotMatch((await w.browseOnThisComputer(down, "browser_wait_for_person", { reason: "x" }, {})).content[0].text, /cloud/);
  assert.match(await text({ url: "file:///etc/passwd" }), /http\(s\)/);
  assert.match(await text({ url: "https://a.example", full: true }), /does not take full/);
});
