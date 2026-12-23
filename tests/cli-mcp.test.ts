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
import { spawn } from "node:child_process";
import { serve, failing, raw, at } from "./fake-platform.ts";

const CLI = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");

/** The binary as an AI app runs it: lines in on stdin, then stdin closed. */
function mcp(url: string, lines: string[], extra: string[] = []): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve) => {
    const child = spawn((process.env.KODER_RUNTIME || process.execPath), [CLI, "mcp", "--url", url, "--token", "k", ...extra], {
      env: { ...process.env, FOLDRUN_HOME: "/nonexistent/foldrun-home", FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1" },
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

test("--cloud-browser serves the cloud browser alone, and `mcp` without it is as it was", async () => {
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
    const rs = out((await mcp(s.url, lines, ["--cloud-browser"])).stdout);
    const by = (id: number) => rs.find((r) => r.id === id);
    assert.equal(rs.length, 5);
    assert.equal(rs.find((r) => r.id === null).error.code, -32600, "a batch is refused, never left unanswered");
    assert.equal(by(1).result.protocolVersion, "2025-06-18");
    assert.equal(by(1).result.serverInfo.name, "cloud-browser");
    assert.deepEqual(by(2).result.tools.map((x: any) => x.name), ["web_browse"]);
    assert.equal(by(3).error.code, -32601);
    assert.equal(by(4).error.code, -32602);
    assert.equal(s.seen.some((x) => x.url === "/v1/mcp"), false);
    assert.deepEqual(out((await mcp(s.url, [lines[2]])).stdout)[0].result.tools.map((x: any) => x.name), ["run_list"]);
    assert.equal((await mcp(s.url, [lines[2]], ["--cloud-browser", "--read-only"])).code, 1);
  } finally {
    s.close();
  }
});

test("web_browse goes to /v1/browse with the sign-in, once, and never to /v1/mcp", async () => {
  const s = await withBrowser();
  try {
    const r = out((await mcp(s.url, [browseCall({ url: "https://example.com", steps: [{ click: "text=Tea" }, { fill: "#q", text: "text=a" }] })], ["--cloud-browser"])).stdout)[0];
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

test("web_browse gives a screenshot as an image", async () => {
  const s = await withBrowser((b) => ({ url: b.url, screenshot: { data: PNG } }));
  try {
    const r = out((await mcp(s.url, [browseCall({ url: "https://example.com", mode: "screenshot" })], ["--cloud-browser"])).stdout)[0];
    assert.deepEqual(r.result.content[1], { type: "image", data: PNG, mimeType: "image/png" });
  } finally {
    s.close();
  }
});

test("web_browse says why when it cannot run: no credits, this computer, a wrong step", async () => {
  const s = await withBrowser(() => failing(402, { type: "error", error: { type: "credits_empty", code: "credits_empty", message: "You're out of credits." } }));
  try {
    const rs = out((await mcp(s.url, [browseCall({ url: "https://example.com" }, 1), browseCall({ url: "http://localhost:3000" }, 2), browseCall({ url: "https://example.com", steps: [{ dance: "x" }] }, 3)], ["--cloud-browser"])).stdout);
    const text = (id: number) => rs.find((r) => r.id === id).result.content[0].text;
    for (const r of rs) assert.equal(r.result.isError, true);
    assert.match(text(1), /out of credits/);
    assert.match(text(2), /on this computer/);
    assert.match(text(3), /each step is one of/);
    assert.equal(s.seen.filter((x) => x.url === "/v1/browse").length, 1);
  } finally {
    s.close();
  }
});
