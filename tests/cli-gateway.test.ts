// Model-enabled API keys, older Claude Code keys and the gateway CLI.
//
//   node --test tests/cli-gateway.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { API_VERSION, run } from "../src/commands.mjs";
import { serve, at, cli, raw, failing } from "./fake-platform.ts";
import { execFile, spawnSync } from "node:child_process";
import { promisify } from "node:util";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Our commands in Claude Code need the foldrun on PATH to be ours (commands.mjs runsThisCopy): this
// package's own, first, so the suite does not depend on what this computer has installed (Codex).
{
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "gw-path-"));
  fs.symlinkSync(path.join(import.meta.dirname, "..", "bin", "foldrun.mjs"), path.join(bin, "foldrun"));
  process.env.PATH = [bin, path.dirname(process.execPath), "/usr/bin", "/bin"].join(path.delimiter);
}

/** What `/usage` in Claude Code is set to (claude-route.mjs withUsage). */
const OURS: [string, string][] = [["usage", "usage"], ["status", "status"], ["upgrade", "upgrade"], ["usage-credits", "upgrade"], ["rate-limit-options", "limits"], ["privacy-settings", "privacy"], ["feedback", "feedback"], ["bug", "feedback"], ["login", "login"], ["logout", "logout"], ["cloud", "cloud"], ["teleport", "cloud"], ["schedule", "cloud"], ["autofix-pr", "cloud"], ["remote-env", "cloud"], ["web-setup", "cloud"], ["install-github-app", "cloud"], ["ultrareview", "cloud"], ["motion", "cloud"]];
const hookOf = ([name, run]: [string, string]) => ({ matcher: name, hooks: [{ type: "command", command: `foldrun gateway ${run} --hook`, timeout: name === "login" ? 30 : 15 }] });
/** What names our plugin for Claude Desktop in the settings, whose folder sits beside them. */
const PLUGIN = (dir: string) => ({
  extraKnownMarketplaces: { "foldrun-commands": { source: { source: "directory", path: path.join(dir, "koder-plugin") } } },
  enabledPlugins: { "foldrun-commands@foldrun-commands": true },
});
const USAGE_HOOKS = { UserPromptExpansion: OURS.map(hookOf) };
const NOT_USAGE = OURS.slice(1).map(hookOf);

test("keys ls shows a gateway key's limits and what it has spent", async () => {
  const s = await serve({
    "/v1/keys": () => ({
      keys: [{ id: "g1", prefix: "mda_gw123456", label: "laptop", role: "viewer", workspaces: null, purpose: "gateway", gateway: { capUsd: 20, dailyUsd: 5, spentUsd: 3.42, todayUsd: 1.27 }, createdAt: "2026-11-10T00:00:00Z", revokedAt: null, expiresAt: null, lastUsedAt: null }],
      gatewayUrl: "https://gateway.example.test",
    }),
  });
  const r = await at(s.url, "keys", "ls");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Claude Code key \(older kind\) · \$3\.42 of \$20\.00 · \$1\.27 of \$5\.00 today/);
  assert.doesNotMatch(r.out, /all (?:projects|workspaces)/, "no all-projects scope is shown");
});

test("keys set changes the tiers named, keeps the rest, and clears with - or --clear", async () => {
  const s = await serve({
    "/v1/keys": () => ({ keys: [{ id: "g5", prefix: "mda_g5", label: "laptop", role: "viewer", workspaces: null, gateway: { capUsd: 5, dailyUsd: null, models: { haiku: "deepseek/deepseek-v4" } }, createdAt: "2026-11-10T00:00:00Z", revokedAt: null }], gatewayUrl: null }),
    "PATCH /v1/keys/g5": (body: string) => ({ ok: true, id: "g5", models: JSON.parse(body).models }),
  });
  const set = await at(s.url, "keys", "set", "g5", "--sonnet", "openai/gpt-6");
  const drop = await at(s.url, "keys", "set", "g5", "--haiku", "-");
  const clear = await at(s.url, "keys", "set", "g5", "--clear");
  const none = await at(s.url, "keys", "set", "g5");
  s.close();
  assert.equal(set.code, 0, set.out);
  assert.equal(drop.code, 0, drop.out);
  assert.equal(clear.code, 0, clear.out);
  const patches = s.seen.filter((x) => x.method === "PATCH").map((x) => JSON.parse(x.body).models);
  assert.deepEqual(patches[0], { haiku: "deepseek/deepseek-v4", sonnet: "openai/gpt-6" }, "the tier named changes, the rest stay");
  assert.match(set.out, /Sonnet → openai\/gpt-6 · Haiku → deepseek\/deepseek-v4/);
  assert.deepEqual(patches[1], null, "the only tier cleared: no map left");
  assert.deepEqual(patches[2], null);
  assert.equal(none.code, 1);
  assert.match(none.out, /which tier/);
});

test("keys help shows model access and the retired gateway option refuses before issuing a key", async () => {
  const help = await cli(["keys", "--help"]);
  assert.match(help.out, /--model-access --claude-code/);
  assert.doesNotMatch(help.out, /--gateway\b/);
  const result = await cli(["keys", "create", "laptop", "--gateway", "--url", "http://127.0.0.1:1", "--token", "k"]);
  assert.equal(result.code, 1, result.out);
  assert.match(result.out, /--gateway has been retired.*--model-access/);
});

// `--claude-code` (11 Nov 2026): the key goes straight into Claude Code's
// user settings, so nothing is copied by hand. CLAUDE_CONFIG_DIR points the
// CLI at a temporary folder here.

const gw = () => ({ "POST /v1/keys": () => ({ ok: true, key: "fr_api_cc_secret", id: "g9", role: "viewer", workspaces: [], modelAccess: { walletUsd: null, capUsd: 20, dailyUsd: null }, gatewayUrl: "https://gateway.example.test" }) });
const inDir = (url: string, dir: string, ...args: string[]) => cli([...args, "--url", url, "--token", "k"], { env: { CLAUDE_CONFIG_DIR: dir } });

test("keys create --model-access --claude-code writes the URL and key into a new Claude Code settings file, readable only by you", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cc-home-"));
  const saved = { CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR, FOLDRUN_HOME: process.env.FOLDRUN_HOME };
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(home, { recursive: true, force: true });
  });
  Object.assign(process.env, { CLAUDE_CONFIG_DIR: dir, FOLDRUN_HOME: home });
  const fetch = t.mock.method(globalThis, "fetch", async (url: URL, init: RequestInit) => {
    // The models /model lists: asked of the address just given, with the key just made.
    if (String(url) === "https://gateway.example.test/v1/models?limit=1000") {
      assert.match(JSON.stringify(init), /Bearer fr_api_cc_secret/);
      return Response.json({ data: [] });
    }
    if (String(url) === "https://gateway.example.test/v1/pricing") {
      assert.doesNotMatch(JSON.stringify(init), /fr_api|Bearer/);
      return Response.json({});
    }
    assert.equal(url.pathname, "/v1/keys");
    assert.equal(init.method, "POST");
    assert.deepEqual(JSON.parse(String(init.body)), { label: "laptop", role: "viewer", projects: [], expires: "90d", modelAccess: { capUsd: 20 } });
    return Response.json(gw()["POST /v1/keys"]());
  });
  const output = t.mock.method(console, "log", () => {});
  const flags = { "model-access": true, "claude-code": true, cap: "20", url: "https://app.example.test", token: "k" };
  assert.equal(await run("keys", ["create", "laptop"], flags, undefined, undefined), 0);
  assert.equal(fetch.mock.callCount(), 3);
  const out = output.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
  const file = path.join(dir, "settings.json");
  // FOL-402: what was written is recorded, so a later move of the address knows it is ours — never the key itself.
  const record = JSON.parse(fs.readFileSync(path.join(home, "claude-code.json"), "utf8"));
  assert.equal(record.settings, path.resolve(file));
  assert.equal(record.baseUrl, "https://gateway.example.test");
  assert.doesNotMatch(JSON.stringify(record), /fr_api_cc_secret/);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { hooks: USAGE_HOOKS, ...PLUGIN(dir), env: { ANTHROPIC_BASE_URL: "https://gateway.example.test", ANTHROPIC_AUTH_TOKEN: "fr_api_cc_secret" }, statusLine: { type: "command", command: "foldrun gateway status-line", refreshInterval: 60 } });
  assert.match(out, /bind only calls that name an end customer/);
  assert.match(out, /statusLine: foldrun gateway status-line/);
  if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.match(out, /Claude Code now runs on it/);
  assert.doesNotMatch(out, /export ANTHROPIC_API_KEY/, "no lines to copy when the file was written");
  assert.equal(fs.existsSync(`${file}.before-foldrun`), false, "no backup of a file that was not there");
});

test("--claude-code keeps every other setting, drops a competing ANTHROPIC_API_KEY, and keeps the old file", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  const file = path.join(dir, "settings.json");
  const before = JSON.stringify({ model: "opus", permissions: { allow: ["Bash(ls)"] }, env: { FOO: "1", ANTHROPIC_API_KEY: "sk-old", ANTHROPIC_BASE_URL: "https://old.example" } }, null, 2);
  fs.writeFileSync(file, before);
  const s = await serve(gw());
  const r = await inDir(s.url, dir, "keys", "create", "laptop", "--model-access", "--cap", "20", "--claude-code");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), {
    model: "opus",
    permissions: { allow: ["Bash(ls)"] },
    hooks: USAGE_HOOKS, ...PLUGIN(dir),
    env: { FOO: "1", ANTHROPIC_BASE_URL: "https://gateway.example.test", ANTHROPIC_AUTH_TOKEN: "fr_api_cc_secret" },
    statusLine: { type: "command", command: "foldrun gateway status-line", refreshInterval: 60 },
  });
  assert.equal(fs.readFileSync(`${file}.before-foldrun`, "utf8"), before);
  assert.match(r.out, /removed from that env block: ANTHROPIC_API_KEY/);
});

test("--claude-code accepts explicit project and role grants, and revokes a key returned with broader defaults", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cc-home-"));
  const previous = { CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR, FOLDRUN_HOME: process.env.FOLDRUN_HOME };
  Object.assign(process.env, { CLAUDE_CONFIG_DIR: dir, FOLDRUN_HOME: home });
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(home, { recursive: true, force: true });
  });
  const file = path.join(dir, "settings.json");
  const made = gw()["POST /v1/keys"]();
  const fetch = t.mock.method(globalThis, "fetch", async (_url: URL, init: RequestInit) => {
    const asked = JSON.parse(String(init.body));
    if (init.method === "DELETE") {
      assert.deepEqual(asked, { id: made.id });
      return Response.json({ ok: true });
    }
    return Response.json(asked.label === "broad" ? { ...made, role: "editor", workspaces: null }
      : { ...made, role: asked.role, workspaces: asked.projects });
  });
  const output = t.mock.method(console, "log", () => {});
  const create = (label: string, scope: { role?: string; to?: string } = {}) => run("keys", ["create", label], {
    "model-access": true, "claude-code": true, url: "https://app.example.test", token: "k", ...scope,
  }, undefined, undefined);
  await assert.rejects(create("broad"), /unexpected permissions.*revoked/);
  assert.equal(fs.existsSync(file), false);
  assert.equal(output.mock.callCount(), 0);
  assert.equal(fetch.mock.calls[1].arguments[1]?.method, "DELETE");
  await assert.rejects(create("invalid", { role: "typo" }), /--role must be viewer, editor or admin/);
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(await create("scoped", { role: "editor", to: "desk" }), 0);
  assert.deepEqual(JSON.parse(String(fetch.mock.calls[2].arguments[1]?.body)), { label: "scoped", role: "editor", expires: "90d", projects: ["desk"], modelAccess: {} });
  assert.ok(fs.existsSync(file));
});

test("model key creation warns about spending limits that apply only to customer calls on subscriptions", async (t) => {
  const output = t.mock.method(console, "log", () => {});
  const warned = () => output.mock.calls.some((call) => call.arguments.join(" ").includes("bind only calls that name an end customer"));
  let expectWarning = false;
  t.mock.method(globalThis, "fetch", async () => {
    assert.equal(warned(), expectWarning, "warn before creating the key");
    return Response.json(gw()["POST /v1/keys"]());
  });
  for (const [limit, amount] of [["cap", "20"], ["daily", "5"], ["wallet", "5"], ["wallet", "0"]] as const) {
    for (const required of [false, true]) {
      output.mock.resetCalls();
      expectWarning = !required && amount !== "0";
      const flags = { "model-access": true, "require-customer": required, [limit]: amount, url: "https://app.example.test", token: "k" };
      assert.equal(await run("keys", ["create", "laptop"], flags, undefined, undefined), 0);
      assert.equal(warned(), expectWarning);
    }
  }
});

test("--claude-code moves the status line written before (koder gateway status-line) to foldrun's, keeping the rest of it", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  const file = path.join(dir, "settings.json");
  fs.writeFileSync(file, JSON.stringify({ statusLine: { type: "command", command: "koder gateway status-line", refreshInterval: 30, padding: 1 } }));
  const s = await serve(gw());
  const r = await inDir(s.url, dir, "keys", "create", "laptop", "--model-access", "--cap", "20", "--claude-code");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")).statusLine, { type: "command", command: "foldrun gateway status-line", refreshInterval: 30, padding: 1 });
  // Someone else's status line is theirs: untouched.
  fs.writeFileSync(file, JSON.stringify({ statusLine: { type: "command", command: "my-line" } }));
  const s2 = await serve(gw());
  const r2 = await inDir(s2.url, dir, "keys", "create", "laptop", "--model-access", "--cap", "20", "--claude-code");
  s2.close();
  assert.equal(r2.code, 0, r2.out);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")).statusLine, { type: "command", command: "my-line" });
});

test("--claude-code refuses a settings file it cannot safely rewrite, before any key is made", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  const file = path.join(dir, "settings.json");
  fs.writeFileSync(file, "{ not json");
  const s = await serve(gw());
  const broken = await inDir(s.url, dir, "keys", "create", "laptop", "--model-access", "--cap", "20", "--claude-code");
  fs.writeFileSync(file, JSON.stringify({ env: ["x"] }));
  const badEnv = await inDir(s.url, dir, "keys", "create", "laptop", "--model-access", "--cap", "20", "--claude-code");
  const noGateway = await inDir(s.url, dir, "keys", "create", "laptop", "--claude-code");
  const a2a = await inDir(s.url, dir, "keys", "create", "bot", "--a2a", "--to", "ws", "--flows", "f", "--claude-code");
  s.close();
  for (const r of [broken, badEnv, noGateway, a2a]) assert.equal(r.code, 1, r.out);
  assert.match(a2a.out, /--claude-code requires --model-access/, "an A2A key is not made with it (Codex review)");
  assert.match(broken.out, /not valid JSON.*no key was made/);
  assert.match(badEnv.out, /"env" that is not an object/);
  assert.match(noGateway.out, /--claude-code requires --model-access/);
  assert.equal(s.seen.length, 0, "nothing was minted");
  assert.equal(fs.readFileSync(file, "utf8"), JSON.stringify({ env: ["x"] }), "the file is untouched");
});

test("--claude-code on a platform with no gateway URL writes nothing and says so", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  const s = await serve({ "POST /v1/keys": () => ({ ok: true, key: "fr_gw_x", id: "g8", role: "viewer", workspaces: [], modelAccess: { walletUsd: null, capUsd: 5, dailyUsd: null }, gatewayUrl: null }) });
  const r = await inDir(s.url, dir, "keys", "create", "laptop", "--model-access", "--cap", "5", "--claude-code");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.equal(fs.existsSync(path.join(dir, "settings.json")), false);
  assert.match(r.out, /no gateway URL yet, so Claude Code's settings were not written/);
});

test("--claude-code refuses a settings folder it cannot write, before any key is made (Codex review)", { skip: process.platform === "win32" || process.getuid?.() === 0 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  fs.writeFileSync(path.join(dir, "settings.json"), "{}");
  fs.chmodSync(dir, 0o500);
  const s = await serve(gw());
  const r = await inDir(s.url, dir, "keys", "create", "laptop", "--model-access", "--cap", "20", "--claude-code");
  s.close();
  fs.chmodSync(dir, 0o700);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /no key was made/);
  assert.equal(s.seen.length, 0, "nothing was minted");
});

test("--claude-code writes from the file as it is after the key is made, so a change made meanwhile is kept (Codex review)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  const file = path.join(dir, "settings.json");
  fs.writeFileSync(file, JSON.stringify({ model: "opus" }));
  const s = await serve({ "POST /v1/keys": () => {
    fs.writeFileSync(file, JSON.stringify({ model: "sonnet", theme: "dark" }));
    return { ok: true, key: "fr_api_cc_secret", id: "g9", role: "viewer", workspaces: [], modelAccess: { walletUsd: null, capUsd: 20, dailyUsd: null }, gatewayUrl: "https://gateway.example.test" };
  } });
  const r = await inDir(s.url, dir, "keys", "create", "laptop", "--model-access", "--cap", "20", "--claude-code");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { model: "sonnet", theme: "dark", hooks: USAGE_HOOKS, ...PLUGIN(dir), env: { ANTHROPIC_BASE_URL: "https://gateway.example.test", ANTHROPIC_AUTH_TOKEN: "fr_api_cc_secret" }, statusLine: { type: "command", command: "foldrun gateway status-line", refreshInterval: 60 } });
});

test("--claude-code: a file broken after the key is made is left alone, and the lines to copy are printed", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  const file = path.join(dir, "settings.json");
  fs.writeFileSync(file, "{}");
  const s = await serve({ "POST /v1/keys": () => {
    fs.writeFileSync(file, "{ broken");
    return { ok: true, key: "fr_api_cc_secret", id: "g9", role: "viewer", workspaces: [], modelAccess: { walletUsd: null, capUsd: 20, dailyUsd: null }, gatewayUrl: "https://gateway.example.test" };
  } });
  const r = await inDir(s.url, dir, "keys", "create", "laptop", "--model-access", "--cap", "20", "--claude-code");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /The key was made, but Claude Code's settings were not written/);
  assert.match(r.out, /export ANTHROPIC_BASE_URL=https:\/\/gateway\.example\.test/);
  assert.equal(fs.readFileSync(file, "utf8"), "{ broken");
});

test("--claude-code keeps a status line of the person's own and says how to add the spend", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  const file = path.join(dir, "settings.json");
  fs.writeFileSync(file, JSON.stringify({ statusLine: { type: "command", command: "~/bin/my-line" } }));
  const s = await serve(gw());
  const r = await inDir(s.url, dir, "keys", "create", "laptop", "--model-access", "--cap", "20", "--claude-code");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")).statusLine, { type: "command", command: "~/bin/my-line" });
  assert.match(r.out, /your own statusLine was kept/);
});

// `foldrun gateway status-line` (11 Nov 2026): Claude Code's status line,
// from the gateway's GET /v1/usage, with the key in the env Claude Code gives.
import http from "node:http";

function fakeGateway(reply: (req: http.IncomingMessage) => [number, string]) {
  const seen: http.IncomingMessage[] = [];
  const server = http.createServer((req, res) => {
    seen.push(req);
    const [status, body] = reply(req);
    res.writeHead(status, { "content-type": "text/plain" });
    res.end(body);
  });
  return new Promise<{ url: string; seen: http.IncomingMessage[]; close: () => void }>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve({ url: `http://127.0.0.1:${(server.address() as { port: number }).port}`, seen, close: () => { server.close(); server.closeAllConnections(); } })),
  );
}
const line = (env: Record<string, string>, ...args: string[]) => cli(["gateway", "status-line", ...args], { env: { ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "", ANTHROPIC_BASE_URL: "", ...env }, input: '{"session_id":"s1"}' });

test("gateway status-line prints the gateway's line, asked with the key as a Bearer, and keeps it a few seconds", async () => {
  const g = await fakeGateway(() => [200, "foldrun · $3.12 of $20.00 · today $1.10 of $5.00\n"]);
  const key = `fr_gw_${Date.now()}`;
  const first = await line({ ANTHROPIC_BASE_URL: `${g.url}/`, ANTHROPIC_AUTH_TOKEN: key });
  const again = await line({ ANTHROPIC_BASE_URL: g.url, ANTHROPIC_AUTH_TOKEN: key });
  g.close();
  assert.equal(first.code, 0, first.out);
  assert.equal(first.out.trim(), "foldrun · $3.12 of $20.00 · today $1.10 of $5.00");
  assert.equal(again.out.trim(), first.out.trim());
  assert.equal(g.seen.length, 1, "the second draw was answered from the cache");
  assert.equal(g.seen[0].url, "/v1/usage?format=line");
  assert.equal(g.seen[0].headers.authorization, `Bearer ${key}`);
});

test("gateway status-line: an API key works too; with --cache 0 it asks every time", async () => {
  const g = await fakeGateway(() => [200, "foldrun · included in your plan\n"]);
  const key = `fr_gw_api_${Date.now()}`;
  await line({ ANTHROPIC_BASE_URL: g.url, ANTHROPIC_API_KEY: key }, "--cache", "0");
  const r = await line({ ANTHROPIC_BASE_URL: g.url, ANTHROPIC_API_KEY: key }, "--cache", "0");
  g.close();
  assert.equal(r.out.trim(), "foldrun · included in your plan");
  assert.equal(g.seen.length, 2);
});

test("gateway status-line always prints one line and exits 0: no gateway, no key, not foldrun, unreachable", async () => {
  const notOurs = await fakeGateway(() => [404, '{"type":"error","error":{"type":"not_found_error"}}']);
  const proxy = await fakeGateway(() => [502, "<html>Bad gateway\u001b[31m</html>"]);
  const t = Date.now();
  const none = await line({});
  const noKey = await line({ ANTHROPIC_BASE_URL: notOurs.url });
  const other = await line({ ANTHROPIC_BASE_URL: notOurs.url, ANTHROPIC_AUTH_TOKEN: `k1${t}` });
  const bad = await line({ ANTHROPIC_BASE_URL: proxy.url, ANTHROPIC_AUTH_TOKEN: `k2${t}` });
  notOurs.close();
  proxy.close();
  const gone = await line({ ANTHROPIC_BASE_URL: "http://127.0.0.1:9", ANTHROPIC_AUTH_TOKEN: `k3${t}` });
  for (const r of [none, noKey, other, bad, gone]) {
    assert.equal(r.code, 0, r.out);
    assert.equal(r.out.trim().split("\n").length, 1, r.out);
  }
  assert.match(none.out, /no gateway set/);
  assert.match(noKey.out, /no key set/);
  assert.match(other.out, /not a foldrun gateway/);
  assert.equal(bad.out.trim(), "foldrun · usage not available (502)", "a proxy's page is not printed");
  assert.match(gone.out, /gateway not reachable/);
});

// The panel (15 Dec 2026, after Ali's script in the AI Agent course group): with Claude Code's session on stdin,
// the model, context and plan bars, tokens and cache, the gateway's line and where — in Node, so on every OS.
test("gateway status-line draws the whole panel when Claude Code sends its session, with the plan's bars from /v1/usage", async () => {
  const resets = new Date(Date.now() + 3 * 86400e3 + 90 * 60e3).toISOString();
  const g = await fakeGateway((req) => (req.url === "/v1/usage" ? [200, JSON.stringify({ metered: false, leftUsd: 41.2, plan: "Pro", caps: [{ name: "month", percent: 41, resetsAt: resets }] })] : [200, "foldrun · Pro · 4,120 credits left · month 41%\n"]));
  const session = {
    session_name: "My \u001b[31mtask",
    model: { id: "claude-opus-5-5", display_name: "Opus 5.5" },
    effort: { level: "medium" },
    thinking: { enabled: true },
    fast_mode: false,
    workspace: { current_dir: "/work/app", repo: { owner: "o", name: "app" } },
    cost: { total_duration_ms: 3_480_000, total_api_duration_ms: 420_000 },
    context_window: { total_input_tokens: 149_600, total_output_tokens: 7_100, context_window_size: 1_000_000, used_percentage: 37, current_usage: { cache_read_input_tokens: 148_900 } },
    prompt_cache: { warm: false, caching_observed: true, ttl: "5m", hit_ratio: 0.96, requests: 40 },
  };
  const env = { ANTHROPIC_API_KEY: "", ANTHROPIC_BASE_URL: g.url, ANTHROPIC_AUTH_TOKEN: `fr_gw_panel_${Date.now()}`, NO_COLOR: "1" };
  const r = await cli(["gateway", "status-line"], { env, input: JSON.stringify(session) });
  const again = await cli(["gateway", "status-line"], { env, input: JSON.stringify(session) });
  g.close();
  assert.equal(again.out, r.out, "the next draw, from the kept answers, shows the same bars");
  assert.equal(g.seen.length, 2, "both answers were kept");
  assert.equal(r.code, 0, r.out);
  const lines = r.out.trimEnd().split("\n");
  assert.equal(lines[0], "session: My [31mtask", "control characters from the session never reach the terminal");
  assert.equal(lines[1], "Opus 5.5  medium  +think  -fast  via:foldrun  |  uptime:58m  api-wait:7m");
  assert.equal(lines[2], "ctx [######---------] 37%  148.9k/400k (max:1M)", "the context is the last request's input, not the session's total");
  assert.equal(lines[3], "month [######---------] 41%  3d1h");
  assert.equal(lines[4], "tokens in:149.6k  out:7.1k  cached:148.9k");
  assert.equal(lines[5], "cache cold  ttl:5m  hit:96%  requests:40", "past 80 columns the row breaks between groups");
  assert.equal(lines[6], "foldrun · Pro · 4,120 credits left · month 41%");
  assert.equal(lines[7], "repo:o/app  |  dir:/work/app");
  assert.ok(/^[\x20-\x7e·\n]*$/.test(r.out.replace(/·/g, "")), "ASCII only besides the gateway's own line");
});

test("gateway status-line: the panel still draws when the gateway is down, and colour goes with NO_COLOR unset", async () => {
  const r = await cli(["gateway", "status-line"], { env: { ANTHROPIC_API_KEY: "", ANTHROPIC_BASE_URL: "http://127.0.0.1:9", ANTHROPIC_AUTH_TOKEN: `k_down_${Date.now()}`, NO_COLOR: "" }, input: JSON.stringify({ model: { display_name: "Sonnet 5.5" } }) });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Sonnet 5\.5/);
  assert.match(r.out, /\x1b\[1mSonnet 5\.5/, "bold model name survives the terminal guard");
  assert.match(r.out, /\x1b\[2m\[-{15}\] waiting/, "faint labels survive it too");
  assert.match(r.out, /gateway not reachable/);
  assert.match(r.out, /ctx.*waiting/);
});

test("gateway status-line: a session shaped oddly still draws and exits 0; no gateway names no via; CloudAgent leaves the session's words as written", async () => {
  const odd = await cli(["gateway", "status-line"], { env: { ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "", ANTHROPIC_BASE_URL: "" }, input: JSON.stringify({ model: { id: "Opus" }, workspace: { current_dir: 42 }, pr: { number: "x" }, context_window: "bad", prompt_cache: { ttl: {} } }) });
  assert.equal(odd.code, 0, odd.out);
  assert.match(odd.out, /^Opus\n/, "no via: when no gateway is set");
  assert.match(odd.out, /no gateway set/);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "panel-ca-"));
  try {
    const ca = await cli(["gateway", "status-line"], { env: { FOLDRUN_HOME: home, KODER_SITE: "cloudagent.ir", FOLDRUN_URL: "http://127.0.0.1:9", ANTHROPIC_API_KEY: "", ANTHROPIC_BASE_URL: "http://127.0.0.1:9", ANTHROPIC_AUTH_TOKEN: `k_ca_${Date.now()}` }, input: JSON.stringify({ session_name: "test foldrun login", model: { display_name: "Opus" }, workspace: { current_dir: "/w/FOLDRUN_TOKEN" } }) });
    assert.equal(ca.code, 0, ca.out);
    assert.match(ca.out, /^session: test foldrun login$/m);
    assert.match(ca.out, /^dir:\/w\/FOLDRUN_TOKEN$/m);
    assert.match(ca.out, /^CloudAgent · gateway not reachable$/m);

  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("gateway status-line: an account-wide answer's bars are its caps, never the login pool's limits", async () => {
  const g = await fakeGateway((req) => (req.url === "/v1/usage" ? [200, JSON.stringify({ metered: false, leftUsd: 41, plan: "Pro", limits: [{ name: "week", percent: 100, resetsAt: "" }] })] : [200, "foldrun · Pro · 4,100 credits left\n"]));
  const r = await cli(["gateway", "status-line"], { env: { ANTHROPIC_API_KEY: "", ANTHROPIC_BASE_URL: g.url, ANTHROPIC_AUTH_TOKEN: `fr_gw_acct_${Date.now()}`, NO_COLOR: "1" }, input: JSON.stringify({ model: { display_name: "O" } }) });
  g.close();
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /week \[/);
  assert.match(r.out, /via:foldrun/);
});

test("gateway status-line: a metered key's day and total budgets are bars too", async () => {
  const g = await fakeGateway((req) => (req.url === "/v1/usage" ? [200, JSON.stringify({ metered: true, dailyUsd: 5, todayUsd: 4, capUsd: 20, spentUsd: 5 })] : [200, "foldrun · $5.00 of $20.00 · today $4.00 of $5.00\n"]));
  const r = await cli(["gateway", "status-line"], { env: { ANTHROPIC_API_KEY: "", ANTHROPIC_BASE_URL: g.url, ANTHROPIC_AUTH_TOKEN: `fr_gw_met_${Date.now()}`, NO_COLOR: "1" }, input: JSON.stringify({ model: { display_name: "O" } }) });
  g.close();
  assert.match(r.out, /today \[############---\] 80%  \d+(h\d+m|m|s)/);
  assert.match(r.out, /key \[####-----------\] 25%/);
});

test("the panel's context window is never more than the model holds, and the session's total is never the context", async () => {
  const { compactWindow, panelLines } = await import("../src/claude-panel.mjs");
  assert.equal(compactWindow(2_900, 1, null, 200_000), 200_000);
  assert.equal(compactWindow(148_900, 37, null, 1_000_000), 400_000);
  assert.equal(compactWindow(50_000, 25, null, 200_000), 200_000);
  assert.equal(compactWindow(8_000, 2, 500_000, 1_000_000), 500_000, "the configured window, when the percentage allows it");
  assert.equal(compactWindow(9_000, 2, 500_000, 1_000_000), 500_000);
  assert.equal(compactWindow(5_800, 1, null, 1_000_000), 400_000, "the default window while 1% fits both");
  assert.equal(compactWindow(6_020, 1, null, 1_000_000), 1_000_000, "400k would be 2%: only the window that gives back 1%");
  assert.equal(compactWindow(6_000, 1, null, 1_000_000), 1_000_000, "1.5% rounds to 2: not 400k");
  const dated = panelLines({ session: { model: { id: "claude-sonnet-4-5-20250929[1m]", display_name: "S" }, context_window: { used_percentage: 2, context_window_size: 1_000_000, current_usage: { input_tokens: 9_000 } } }, gatewayLine: "", settings: { modelSettings: { "claude-sonnet-4-5": { autoCompactWindow: "500k" } } }, env: { NO_COLOR: "1" } });
  assert.match(dated.join("\n"), /9k\/500k/, "a dated [1m] spelling finds the setting under the plain name");
  // CloudAgent: the gateway's name is turned into CloudAgent's before it is coloured, where brand words cannot reach it.
  const { brandWords } = await import("../src/brand-words.mjs");
  const { BRANDS } = await import("../src/site.mjs");
  const CA = { ...BRANDS.cloudagent, live: false };
  const coloured = panelLines({ session: { model: { display_name: "Opus" } }, gatewayLine: "foldrun · Pro · 4,100 credits left", env: {}, brandName: (n: string) => brandWords(n, CA) });
  const shown = brandWords(coloured.join("\n"), CA);
  assert.match(shown, /via:\x1b\[0mCloudAgent/);
  assert.doesNotMatch(shown, /foldrun/);
  const caNotice = panelLines({ session: { model: { display_name: "O" } }, gatewayLine: "foldrun · Pro · 14,100 credits left · month 41% · moved to https://d3c69doqudkyqv.cloudfront.net — takes effect at the next Claude Code start", env: { NO_COLOR: "1" }, brandName: (n: string) => brandWords(n, CA) });
  for (const l of brandWords(caNotice.join("\n"), CA).split("\n")) assert.ok(l.length <= 80, `${l.length}: ${l}`);
  // Three windows: two a row, every row under 80 columns.
  const many = panelLines({ session: { model: { display_name: "O" } }, gatewayLine: "", windows: [{ name: "week", percent: 100, resetsAt: "" }, { name: "month", percent: 41, resetsAt: new Date(Date.now() + 18 * 86400e3).toISOString() }, { name: "day", percent: 5, resetsAt: "" }], env: { NO_COLOR: "1" } });
  assert.deepEqual(many.slice(2, 4).map((l: string) => l.replace(/\d+d\d+h/, "Nd")), ["week [###############] 100%  |  month [######---------] 41%  Nd", "day [#--------------] 5%"]);
  for (const l of many) assert.ok(l.length < 80, l);
  const warm = panelLines({ session: { model: { display_name: "Opus 5.5" }, effort: { level: "medium" }, thinking: { enabled: true }, fast_mode: false, cost: { total_duration_ms: 3_480_000, total_api_duration_ms: 420_000 }, context_window: { total_input_tokens: 149_600, total_output_tokens: 7_100, current_usage: { cache_read_input_tokens: 148_900 } }, prompt_cache: { warm: true, caching_observed: true, ttl: "5m", expires_at: new Date(Date.now() + 250e3).toISOString(), hit_ratio: 0.96, requests: 40 }, workspace: { current_dir: "/w", repo: { owner: "owner", name: "app" } }, pr: { number: 42, review_state: "pending" } }, gatewayLine: "foldrun · Pro · 4,100 credits left", env: { NO_COLOR: "1" } });
  for (const l of warm) assert.ok(l.length <= 80, `${l.length}: ${l}`);
  assert.ok(warm.some((l: string) => /^cache warm/.test(l)), "the cache moved to a row of its own");
  const deep = panelLines({ session: { model: { display_name: "O" }, workspace: { current_dir: "/projects/customer-portal/working-copy/packages/ui", project_dir: "/projects/customer-portal/working-copy" } }, gatewayLine: "", env: { NO_COLOR: "1" } });
  assert.deepEqual(deep.slice(-2), ["dir:/projects/customer-portal/working-copy/packages/ui", "root:/projects/customer-portal/working-copy"]);
  const wide = panelLines({ session: { model: { display_name: "O" }, workspace: { current_dir: `/p/${"漢".repeat(30)}`, repo: { owner: "o", name: "app" } }, pr: { number: 1 } }, gatewayLine: "", env: { NO_COLOR: "1" } });
  assert.equal(wide.at(-1), `dir:/p/${"漢".repeat(30)}`, "a CJK path counts two cells a character");
  const notice = panelLines({ session: { model: { display_name: "O" } }, gatewayLine: "foldrun · Pro · 4,100 credits left · month 41% · moved to https://d3c69doqudkyqv.cloudfront.net — takes effect at the next Claude Code start", env: { NO_COLOR: "1" } });
  for (const l of notice) assert.ok(l.length <= 80, `${l.length}: ${l}`);
  assert.match(notice.join(" ").replace(/\s+/g, " "), /takes effect at the next Claude Code start/, "the notice is all there, over its rows");
  assert.match(panelLines({ session: { model: { display_name: "O" }, context_window: { total_input_tokens: 0, total_output_tokens: 80, current_usage: { cache_read_input_tokens: 50_000 } } }, gatewayLine: "", env: { NO_COLOR: "1" } }).join("\n"), /tokens in:0  out:80  cached:50k/);
  const out = panelLines({ session: { model: { display_name: "O" }, context_window: { total_input_tokens: 350_000, used_percentage: 25, context_window_size: 200_000 } }, gatewayLine: "foldrun · usage not available (502)", env: { NO_COLOR: "1" } });
  assert.deepEqual(out, ["O", "ctx [####-----------] 25%", "tokens in:350k", "foldrun · usage not available (502)"], "no current_usage: the percentage alone; a proxy's answer names no via");
});

test("gateway with no subcommand says what it does", async () => {
  const r = await cli(["gateway"]);
  assert.equal(r.code, 1);
  assert.match(r.out, /gateway status-line/);
});

test("keys set <id> --wallet <usd> sends walletUsd alone; keys ls shows an account key's credits against its budget", async () => {
  const s = await serve({
    "PATCH /v1/keys/a1": (body: string) => ({ ok: true, id: "a1", walletUsd: JSON.parse(body).walletUsd }),
    "/v1/keys": () => ({
      keys: [{ id: "a1", prefix: "fr_gw_acct", label: "laptop", role: "viewer", workspaces: null, purpose: "gateway", gateway: { capUsd: null, dailyUsd: 50, spentUsd: 9, todayUsd: 2, credential: "account", walletUsd: 20, walletSpentUsd: 4.5 }, createdAt: "2026-11-20T00:00:00Z", revokedAt: null, expiresAt: null, lastUsedAt: null }],
      gatewayUrl: "https://gateway.example.test",
    }),
  });
  const set = await at(s.url, "keys", "set", "a1", "--wallet", "30");
  const ls = await at(s.url, "keys", "ls");
  s.close();
  assert.equal(set.code, 0, set.out);
  assert.deepEqual(JSON.parse(s.seen[0].body), { walletUsd: 30 });
  assert.match(set.out, /bought credits may pay up to \$30\.00/);
  assert.match(ls.out, /plan first · credits \$4\.50 of \$20\.00/);
});

test("older key flags or --wallet without --model-access, and keys set --wallet with another change, are refused before any request", async () => {
  const s = await serve({ "POST /v1/keys": () => ({ ok: true }), "PATCH /v1/keys/a1": () => ({ ok: true }) });
  const noGw = await at(s.url, "keys", "create", "x", "--organization");
  const walletOnly = await at(s.url, "keys", "create", "x", "--wallet", "3");
  const both = await at(s.url, "keys", "set", "a1", "--customer", "required", "--wallet", "0");
  s.close();
  for (const r of [noGw, walletOnly, both]) assert.equal(r.code, 1, r.out);
  assert.match(noGw.out, /retired.*--model-access/);
  assert.match(both.out, /set the wallet budget on its own/);
  assert.equal(s.seen.length, 0);
});

test("keys set --wallet succeeds only when the platform confirms the budget (an explicit 0 included)", async () => {
  const s = await serve({
    "PATCH /v1/keys/a1": () => ({ ok: true, id: "a1" }),
    "PATCH /v1/keys/a2": () => ({ ok: true, id: "a2", walletUsd: 0 }),
  });
  const ignored = await at(s.url, "keys", "set", "a1", "--wallet", "0");
  const zero = await at(s.url, "keys", "set", "a2", "--wallet", "0");
  s.close();
  assert.equal(ignored.code, 1, ignored.out);
  assert.match(ignored.out, /did not confirm the wallet budget/);
  assert.equal(zero.code, 0, zero.out);
  assert.match(zero.out, /the plan alone pays/);
});

// One key (22 Nov 2026): an API key that may also call foldrun's models.
test("keys create --model-access posts modelAccess on an API key, prints its limits, and revokes a key a platform made without it", async () => {
  const s = await serve({
    "POST /v1/keys": () => ({ ok: true, key: "fr_api_onekey", id: "a1", prefix: "fr_api_onek", role: "editor", workspaces: null, expiresAt: null, modelAccess: { capUsd: null, dailyUsd: 50, walletUsd: 5 }, gatewayUrl: "https://api.example.test" }),
  });
  const r = await at(s.url, "keys", "create", "ci", "--model-access", "--daily", "50", "--wallet", "5");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(s.seen[0].body), { label: "ci", expires: "90d", modelAccess: { dailyUsd: 50, walletUsd: 5 } });
  assert.match(r.out, /models: plan first, then up to \$5\.00 of credits · \$50\.00 a day/);
  assert.equal(r.out.split("fr_api_onekey").length - 1, 1, "the key is printed once");

  const old = await serve({ "POST /v1/keys": () => ({ ok: true, key: "fr_api_plain", id: "a2", prefix: "fr_api_plai", role: "editor", workspaces: null }), "DELETE /v1/keys": () => ({ ok: true }) });
  const refused = await at(old.url, "keys", "create", "ci", "--model-access", "--daily", "5");
  old.close();
  assert.equal(refused.code, 1, refused.out);
  assert.match(refused.out, /without model access — it was revoked/);
  assert.doesNotMatch(refused.out, /fr_api_plain/, "the key it made instead is never shown");
  assert.deepEqual(JSON.parse(old.seen[1].body), { id: "a2" });

  const z = await serve({ "POST /v1/keys": () => ({ ok: true }) });
  const stray = await at(z.url, "keys", "create", "x", "--daily", "5");
  const mixed = await at(z.url, "keys", "create", "x", "--model-access", "--gateway", "--daily", "5");
  z.close();
  for (const x of [stray, mixed]) assert.equal(x.code, 1, x.out);
  assert.match(stray.out, /add --model-access/);
  assert.match(mixed.out, /--gateway has been retired/);
  assert.equal(z.seen.length, 0, "refused before any request");
});

test("keys ls shows an API key's model access beside its role", async () => {
  const s = await serve({
    "GET /v1/keys": () => ({ keys: [{ id: "a1", prefix: "fr_api_onek", label: "ci", role: "editor", workspaces: null, createdAt: "2026-11-22T00:00:00Z", revokedAt: null, gateway: { capUsd: null, dailyUsd: 50, credential: "account", walletUsd: 5, spentUsd: 1, todayUsd: 1, walletSpentUsd: 0 } }] }),
  });
  const r = await at(s.url, "keys", "ls");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /editor · all projects · models: plan first · credits \$0\.00 of \$5\.00 · \$1\.00 spent · \$1\.00 of \$50\.00 today/);
});

test("gateway batches submits JSONL, pages, shows, cancels, deletes and downloads the gateway's exact replies", async (t) => {
  const base = "/v1/messages/batches";
  const id = "msgbatch_abc";
  const batch = { id, type: "message_batch", processing_status: "in_progress",
    request_counts: { processing: 2, canceled: 0, errored: 0, succeeded: 0, expired: 0 }, results_url: null };
  const list = { data: [batch], has_more: true, first_id: id, last_id: id };
  const canceled = { ...batch, processing_status: "canceling" };
  const deleted = { id, type: "message_batch_deleted" };
  const results = JSON.stringify({ custom_id: "a", result: { type: "succeeded", message: "日本語".repeat(32000) } }) + "\n"
    + '{"custom_id":"b","result":{"type":"expired"}}\n';
  const s = await serve({
    [`POST ${base}`]: () => batch, [`GET ${base}`]: () => list,
    [`GET ${base}/${id}`]: () => batch, [`POST ${base}/${id}/cancel`]: () => canceled,
    [`DELETE ${base}/${id}`]: () => deleted, [`GET ${base}/${id}/results`]: () => raw(results, "application/binary"),
  });
  t.after(s.close);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gw-batches-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "requests.jsonl");
  const out = path.join(dir, "results.jsonl");
  const records = ["a", "b"].map(custom_id => ({ custom_id, params: { model: "sonnet", max_tokens: 20, messages: [{ role: "user", content: "Hi" }] } }));
  fs.writeFileSync(file, records.map(r => JSON.stringify(r)).join("\r\n") + "\r\n");
  const call = (...args: string[]) => at(s.url, "gateway", "batches", ...args, "--quiet");
  for (const [args, expected] of [
    [["create", file, "--customer", "reader"], batch],
    [["list", "--after-id", id, "--limit", "10"], list], [["list", "--before-id", id], list],
    [["show", id], batch], [["cancel", id, "--yes"], canceled], [["delete", id, "--yes"], deleted],
  ] as const) {
    const r = await call(...args);
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(JSON.parse(r.out), expected);
  }
  assert.deepEqual(JSON.parse(s.seen[0].body), { requests: records });
  assert.equal(s.seen[0].headers["x-foldrun-customer"], "reader");
  assert.deepEqual(Object.fromEntries(s.seen[1].query), { limit: "10", after_id: id });
  assert.deepEqual(Object.fromEntries(s.seen[2].query), { before_id: id });
  assert.deepEqual(await call("results", id), { out: results, code: 0 });
  fs.writeFileSync(out, "old");
  assert.deepEqual(await call("results", id, "--out", out), { out: "", code: 0 });
  assert.equal(fs.readFileSync(out, "utf8"), results);
  for (const req of s.seen) {
    assert.equal(req.headers.authorization, "Bearer k");
    assert.equal(req.headers["anthropic-version"], "2023-06-01");
    assert.equal(req.headers["foldrun-version"], API_VERSION);
  }
});

test("batch help and invalid arguments make no requests", async (t) => {
  const s = await serve({});
  t.after(s.close);
  const call = (...args: string[]) => at(s.url, "gateway", "batches", ...args);
  for (const action of ["create", "list", "show", "cancel", "delete", "results"]) {
    const h = await call(action, "--help");
    assert.equal(h.code, 0);
    assert.match(h.out, new RegExp(`foldrun gateway batches ${action} `));
    assert.equal(h.out.split("foldrun gateway batches ").length, 2);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gw-bad-batch-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "in.jsonl");
  for (const [data, message] of [
    [" \n", /at least one/], ['{"custom_id":"a","params":{}}\n{oops', /line 2: invalid JSON/],
    ['{"custom_id":"a","params":{}}\n{"custom_id":"a","params":{}}', /line 2: duplicate/],
    ['{"custom_id":"a","params":[]}', /line 1: params/], ['{"params":{}}', /line 1: custom_id/],
  ] as const) {
    fs.writeFileSync(file, data);
    const r = await call("create", file);
    assert.equal(r.code, 1);
    assert.match(r.out, message);
  }
  for (const args of [["list", "--limit", "0"], ["list", "--after-id", "a", "--before-id", "b"], ["show"], ["delete", ".."], ["delete", "msgbatch_a"], ["cancel", "msgbatch_a"], ["results", "msgbatch_a", "--out"]]) {
    assert.equal((await call(...args)).code, 1);
  }
  for (const flag of ["--url", "--token"]) {
    for (const args of [[flag, ""], [flag], [flag + "="]]) {
      const r = await cli(["gateway", "batches", "list", ...args], {
        env: { ANTHROPIC_BASE_URL: s.url, ANTHROPIC_AUTH_TOKEN: "gateway-key" },
      });
      assert.equal(r.code, 1);
      assert.match(r.out, new RegExp(flag));
    }
  }
  assert.deepEqual(s.seen, []);
});

test("batch JSON and JSONL preserve model text on a branded terminal, and redirected mutations require --yes", async (t) => {
  const batch = "/v1/messages/batches/msgbatch_a";
  const reply = { message: "run foldrun login" };
  const jsonl = JSON.stringify({ custom_id: "a", ...reply }) + "\n";
  let results = jsonl;
  const s = await serve({
    [batch]: () => reply,
    [batch + "/results"]: () => raw(results, "application/x-ndjson; charset=utf-8"),
  });
  t.after(s.close);
  const run = (action: string, stdoutTTY: boolean) => promisify(execFile)(process.execPath, [
    `--import=data:text/javascript,process.stdin.isTTY=true;process.stdout.isTTY=${stdoutTTY}`,
    path.join(import.meta.dirname, "../bin/foldrun.mjs"), "gateway", "batches", action, "msgbatch_a",
    "--url", s.url, "--token", "k", "--quiet",
  ], { env: { ...process.env, FOLDRUN_HOME: "/nonexistent/foldrun-home", KODER_SITE: "cloudagent.ir" }, timeout: 5000 });
  assert.deepEqual(JSON.parse((await run("show", true)).stdout), reply);
  assert.equal((await run("results", true)).stdout, jsonl);
  results = jsonl + "\x1b[2J<html>sign in</html>\n";
  await assert.rejects(run("results", true), { code: 1, stdout: jsonl + "<html>sign in</html>\n", stderr: /line 2: invalid JSON/ });
  for (const action of ["cancel", "delete"]) {
    await assert.rejects(run(action, false), { code: 1, stdout: "", stderr: /--yes/ });
  }
  assert.equal(s.seen.length, 3);
});

test("batch results keeps the previous file on a refusal or interrupted download, including on a mounted gateway", async (t) => {
  const root = "/gateway/v1/messages/batches/msgbatch_a/results";
  let response: unknown = failing(400, { type: "error", error: { type: "invalid_request_error", message: "batch is still processing" } });
  const s = await serve({ [root]: () => response });
  t.after(s.close);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gw-refused-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const out = path.join(dir, "out.jsonl");
  fs.writeFileSync(out, "original");
  const call = () => cli(["gateway", "batches", "results", "msgbatch_a", "--out", out],
    { env: { ANTHROPIC_BASE_URL: s.url + "/gateway/", ANTHROPIC_AUTH_TOKEN: "batch-key" } });
  const refused = await call();
  assert.equal(refused.code, 1);
  assert.match(refused.out, /batch is still processing/);
  for (const invalid of [
    raw("partial", "application/jsonl", { "content-length": "100", connection: "close" }),
    raw("partial", "application/jsonl", {}, 206),
    raw("<html>sign in</html>", "text/html"),
    raw("", "application/ndjson"),
    raw("<html>sign in</html>", "application/octet-stream"),
    raw('{"custom_id":"a"}\n{}', "application/jsonl"),
    raw('{"custom_id":"a"}\n\n', "application/jsonl"),
    raw('{"error":"failed"}', "application/json"),
  ]) {
    response = invalid;
    const r = await call();
    assert.equal(r.code, 1);
    assert.equal(fs.readFileSync(out, "utf8"), "original");
    // Failed once under load with the temporary folder left (28 Dec 2026), not reproduced: what the CLI said is shown.
    assert.deepEqual(fs.readdirSync(dir), ["out.jsonl"], `the temporary folder stayed; the CLI said: ${r.out}`);
  }
  const results = '{"custom_id":"a"}\r\n{"custom_id":"b"}';
  for (const type of ["application/jsonl", "application/octet-stream", "application/ndjson"]) {
    response = raw(results, type);
    assert.equal((await call()).code, 0);
    assert.equal(fs.readFileSync(out, "utf8"), results);
  }
  assert.equal(s.seen[0].headers.authorization, "Bearer batch-key");
});

test("a batch write refused for its API version retries in the supported version with the same idempotency key", async (t) => {
  const supported = "2026-12-14";
  const base = "/v1/messages/batches/msgbatch_a/cancel";
  const reply = { id: "msgbatch_a", type: "message_batch", processing_status: "canceling" };
  const s = await serve({ [`POST ${base}`]: (_body, _query, headers) => headers["foldrun-version"] === supported ? reply
    : failing(400, { type: "error", error: { code: "unknown_api_version", message: "unknown API version", known: [supported] } }) });
  t.after(s.close);
  const r = await at(s.url, "gateway", "batches", "cancel", "msgbatch_a", "--yes", "--quiet");
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(r.out), reply);
  assert.deepEqual(s.seen.map(req => req.headers["foldrun-version"]), [API_VERSION, supported]);
  assert.ok(s.seen[0].headers["idempotency-key"]);
  assert.equal(s.seen[0].headers["idempotency-key"], s.seen[1].headers["idempotency-key"]);
});

test("keys create --a2a relays the API's publication instructions", async (t) => {
  const message = "This project has no flows published over A2A. Publish a flow with a2a: { publish: true } in its frontmatter, or run foldrun a2a publish <flow> --to smoke.";
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ error: message }, { status: 400 }));
  const flags = { a2a: true, to: "smoke", flows: "check", url: "https://app.example.test", token: "k" };
  await assert.rejects(run("keys", ["create", "bot"], flags, undefined, undefined), (error: Error) => error.message.includes(message));
  assert.equal(fetch.mock.callCount(), 1);
});

// `/usage` inside Claude Code (24 Dec 2026): the plan and both balances, with no model called.
const NOW = Date.parse("2026-12-23T21:25:00Z");
const PRO = {
  metered: false, capUsd: null, dailyUsd: null, spentUsd: 0, todayUsd: 0, day: "2026-12-23", creditsPerUsd: 100, brand: "CloudAgent",
  plan: "Pro", leftUsd: 10, room: true, extraUsage: false, caps: [{ name: "week", percent: 98, resetsAt: "2026-12-24T00:00:00.000Z", capped: true }],
  limits: [{ name: "week", percent: 12, resetsAt: "2026-12-24T00:00:00.000Z" }],
  subscriptionCredit: { leftUsd: 367.5, ofUsd: 500, resetsAt: "2027-01-14T10:00:00.000Z" }, topUpUrl: "https://dash.cloudagent.ir/dashboard/billing",
};

test("usage text: the plan, the week, and the two balances as two, in this computer's time", async () => {
  const { usageText } = await import("../src/claude-usage.mjs");
  assert.equal(usageText(PRO, { now: NOW, timeZone: "Asia/Tehran" }), [
    "CloudAgent · Pro plan",
    "",
    "  Subscription credit  36,750 of 50,000 left · resets Thu 14 Jan, 13:30 (in 21d 12h)",
    "                       pays for Claude's messages",
    "  This week            98% used · resets Thu 24 Dec, 03:30 (in 2h 35m)",
    "  Credits              1,000 left",
    "                       pay for web search and other tools, cloud runs and other models",
    "",
    "  Top up or see your plan: https://dash.cloudagent.ir/dashboard/billing",
    "  Claude Code's own figures for this session: /cost",
  ].join("\n"));
});

test("/rate-limit-options: what is used up, when it opens, and only the ways that help", async () => {
  const { limitsText } = await import("../src/claude-commands.mjs");
  const { limitNow } = await import("../src/claude-usage.mjs");
  const o = { now: NOW, timeZone: "Asia/Tehran" };
  const at = (body: any, status = 200) => limitsText({ brand: "CloudAgent", brandId: "cloudagent", billing: "https://dash.cloudagent.ir/dashboard/billing", ...o, usage: { ok: status === 200, status, body }, pricing: { ok: true, status: 200, body: { creditUsd: 0.01, plansSold: { cloudagent: true }, subscriptions: [{ id: "pro", name: "Pro", priceUsd: 25, model: {} }, { id: "max", name: "Max", priceUsd: 50, model: {} }] } } });
  const full = { ...PRO, room: false, leftUsd: 0, caps: [{ ...PRO.caps[0], percent: 100 }] };
  assert.equal(at(full), [
    "CloudAgent · Pro plan", "",
    "  Your plan's limit is reached.", "",
    "  Wait: it opens again Thu 24 Dec, 03:30 (in 2h 35m).", "",
    "  Larger plans:", "    Max  $50 a month", "",
    "  Or top up: $1 is 100 credits. Credits pay for every model, tools and cloud runs.", "",
    "  Upgrade or top up: https://dash.cloudagent.ir/dashboard/billing",
  ].join("\n"));
  assert.match(at(PRO), /No limit is reached now/);
  assert.doesNotMatch(at(PRO), /Wait:/);
  // Credits that are held, and a key that never spends them: a top-up is not offered.
  assert.match(at({ ...full, leftUsd: 50 }), /monthly spending limit may be reached/);
  for (const u of [{ ...full, leftUsd: 50 }, { ...full, walletOff: true }]) assert.doesNotMatch(at(u), /top up/i);
  // The key's own limit: neither a plan nor a top-up raises it.
  const key = at({ metered: true, capUsd: 20, spentUsd: 20, brand: "CloudAgent" });
  assert.match(key, /This key has used all it was allowed\./);
  assert.doesNotMatch(key, /top up|Larger|\$50/i);
  // A key that is told only the plan's windows, or nothing.
  const windows = (percent: number) => at({ metered: true, limits: [{ name: "week", percent, resetsAt: "2026-12-24T00:00:00.000Z" }], brand: "CloudAgent" });
  assert.match(windows(100), /limit is reached\.\n\n {2}Wait: it opens again Thu 24 Dec/);
  assert.match(windows(40), /No plan limit is reached now\. This key cannot see/);
  for (const u of [{ metered: true, spentUsd: 1 }, null]) assert.match(at(u), /not known here/);
  assert.match(at({ error: {} }, 401), /\/login/);
  assert.match(limitsText({ brand: "B", brandId: "b", billing: "", usage: null, pricing: null }), /could not be reached/);
  // One wallet.
  const w = (wallet: any, more = {}) => limitNow({ wallet: { leftCredits: 0, topUp: { leftCredits: 0 }, week: { resetsAt: "2026-12-24T00:00:00.000Z" }, ...wallet }, ...more }, o);
  assert.deepEqual(w({ paidFrom: null, limitReached: "week" }), { said: "This week's limit is reached.", opens: "Thu 24 Dec, 03:30 (in 2h 35m)", keyOnly: false, topUpHelps: true });
  assert.match(w({ paidFrom: "top_up", limitReached: "week" }).said, /goes on from your top-ups/);
  assert.match(w({ paidFrom: "subscription" }).said, /No limit/);
  assert.equal(w({ paidFrom: null, limitReached: "week", topUp: { leftCredits: 500 } }).topUpHelps, false);
  assert.equal(w({ paidFrom: null, limitReached: "week" }, { walletOff: true }).topUpHelps, false);
});

test("/privacy-settings gives each brand's own addresses and asks the platform nothing", async () => {
  const { privacyText } = await import("../src/claude-commands.mjs");
  const t = privacyText({ brand: "CloudAgent", home: "https://cloudagent.ir", dashboard: "https://dash.cloudagent.ir", base: "https://api.example" });
  assert.match(t, /https:\/\/cloudagent\.ir\/privacy$/m);
  assert.match(t, /https:\/\/dash\.cloudagent\.ir\/dashboard\/settings\?tab=members$/m);
  assert.doesNotMatch(t, /foldrun/);
  const s = await serve({});
  const r = await cli(["gateway", "privacy"], { env: { ANTHROPIC_BASE_URL: s.url, ANTHROPIC_AUTH_TOKEN: "k" } });
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.doesNotMatch(r.out, /cloudagent\.ir|foldrun\.(io|dev)/, "a platform somebody else runs: no address of ours");
  assert.match(r.out, new RegExp(`${s.url}/dashboard/profile$`, "m"));
  assert.equal(s.seen.length, 0);
  // Set up with a platform of ours: its own dashboard, never another's (25 Dec 2026: dev was sent to production).
  const on = async (base: string, site: string) => (await cli(["gateway", "privacy"], { env: { ANTHROPIC_BASE_URL: base, ANTHROPIC_AUTH_TOKEN: "k", KODER_SITE: site } })).out;
  const dev = await on("https://api.foldrun.dev", "cloudagent.ir");
  assert.match(dev, /https:\/\/dash\.foldrun\.dev\/dashboard\/profile$/m);
  assert.doesNotMatch(dev, /cloudagent\.ir/);
  const prod = await on("https://api.cloudagent.ir", "cloudagent.ir");
  assert.match(prod, /https:\/\/cloudagent\.ir\/privacy$/m);
  assert.match(prod, /https:\/\/dash\.cloudagent\.ir\/dashboard\/profile$/m);
});

test("usage text: a used-up plan says when it opens and what goes on; no plan, a key's own limits and an older gateway read right", async () => {
  const { usageText } = await import("../src/claude-usage.mjs");
  const o = { now: NOW, timeZone: "Asia/Tehran" };
  const full = { ...PRO, room: false, leftUsd: 0, caps: [{ ...PRO.caps[0], percent: 100 }] };
  assert.match(usageText(full, o), /Your plan's limit is reached\. It opens again Thu 24 Dec, 03:30 \(in 2h 35m\)\.\n {2}Credits also pay for Claude/);
  // Credits that are there and cannot pay (the monthly limit, work under way): a top-up is not the way on.
  const held = usageText({ ...full, leftUsd: 50 }, o);
  assert.match(held, /5,000 left[\s\S]+cannot pay for Claude now: the monthly spending limit may be reached/);
  assert.doesNotMatch(held, /top-up lets you/);
  assert.match(usageText({ ...PRO, caps: [{ ...PRO.caps[0], percent: 99.6 }] }, o), /99% used/, "there is room: not said to be full");
  assert.match(usageText({ ...PRO, walletOff: true }, o), /this key uses the plan alone and never spends them/);
  assert.match(usageText({ ...full, leftUsd: 5, extraUsage: true }, o), /plan is used up for now, so Claude is paid from your credits/);
  assert.doesNotMatch(usageText({ ...full, walletOff: true }, o), /Credits also pay/, "this key never spends them");
  // The subscription credit spent: it opens when that resets, later than the week.
  assert.match(usageText({ ...full, subscriptionCredit: { ...PRO.subscriptionCredit, leftUsd: 0 } }, o), /0 of 50,000 left[\s\S]+opens again Thu 14 Jan/);

  const { plan: _p, subscriptionCredit: _s, caps: _c, room: _r, extraUsage: _e, ...wallet } = PRO;
  const none = usageText({ ...wallet, brand: "foldrun", topUpUrl: "https://dash.foldrun.io/dashboard/billing" }, o);
  assert.match(none, /^foldrun\n/);
  assert.match(none, /pay for Claude and other models/);
  assert.doesNotMatch(none, /subscription|plan|week/i, "foldrun sells none: nothing of a plan, nor of the login pool's limits");

  const key = usageText({ metered: true, capUsd: 20, dailyUsd: 5, spentUsd: 3.12, todayUsd: 1.1, day: "2026-12-23", creditsPerUsd: 100 }, { ...o, brand: "foldrun", billing: "https://dash.foldrun.io/dashboard/billing" });
  assert.match(key, /This key +312 of 2,000 credits used/);
  assert.match(key, /This key today +110 of 500 credits used/);
  assert.doesNotMatch(key, /Top up/, "a project's key is not shown the organization's money");

  const { brand: _b, topUpUrl: _t, subscriptionCredit: _x, ...older } = PRO;
  const old = usageText(older, { ...o, brand: "CloudAgent", billing: "https://dash.cloudagent.ir/dashboard/billing" });
  assert.match(old, /^CloudAgent · Pro plan\n[\s\S]+98% used[\s\S]+1,000 left[\s\S]+dash\.cloudagent\.ir/);
  // Nothing a gateway sends reaches the terminal as control codes, nor as a link that is not one.
  const bad = usageText({ ...PRO, plan: "Pro\u001b[31m", topUpUrl: "javascript:alert(1)" }, o);
  assert.doesNotMatch(bad, /\u001b|javascript/);
});

test("gateway usage: Claude Code's hook gets the answer in place of the prompt; a terminal gets the text; a refusal and no gateway are words", async () => {
  let reply: [number, string] = [200, JSON.stringify(PRO)];
  const g = await fakeGateway(() => reply);
  const env = { ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "fr_api_u", ANTHROPIC_BASE_URL: `${g.url}/` };
  const hook = JSON.stringify({ session_id: "s", hook_event_name: "UserPromptExpansion", command_name: "usage", prompt: "/usage" });
  const ask = (input: string, more = {}) => cli(["gateway", "usage", ...(input ? ["--hook"] : [])], { env: { ...env, ...more }, input });
  const h = await ask(hook);
  assert.equal(h.code, 0, h.out);
  const said = JSON.parse(h.out);
  assert.equal(said.decision, "block");
  assert.deepEqual(said.hookSpecificOutput, { hookEventName: "UserPromptExpansion", suppressOriginalPrompt: true });
  assert.match(said.reason, /^\("blocked" is only Claude Code's title for an answer given without using Claude\)\n\nCloudAgent · Pro plan\n/, "the title over it is explained first");
  assert.equal(g.seen[0].url, "/v1/usage");
  assert.equal(g.seen[0].headers.authorization, "Bearer fr_api_u");
  assert.match((await ask("")).out, /^CloudAgent · Pro plan\n/);

  // A terminal has no gateway in its environment: the address and key Claude Code's settings hold, as a pair.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify({ env: { ANTHROPIC_BASE_URL: g.url, ANTHROPIC_AUTH_TOKEN: "fr_api_saved" } }));
  const n = g.seen.length;
  assert.match((await ask("", { ANTHROPIC_BASE_URL: "http://127.0.0.1:9", ANTHROPIC_AUTH_TOKEN: "", CLAUDE_CONFIG_DIR: dir })).out, /Pro plan/);
  assert.equal(g.seen[n].headers.authorization, "Bearer fr_api_saved");

  reply = [401, JSON.stringify({ type: "error", error: { type: "authentication_error", message: "this key was revoked" } })];
  const refused = await ask(hook);
  assert.equal(refused.code, 0);
  assert.match(JSON.parse(refused.out).reason, /did not give your usage \(401\): this key was revoked/);
  g.close();
  const down = await ask(hook);
  assert.equal(down.code, 0);
  assert.match(JSON.parse(down.out).reason, /could not be reached/);
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  assert.match((await ask("", { ANTHROPIC_BASE_URL: "", ANTHROPIC_AUTH_TOKEN: "", CLAUDE_CONFIG_DIR: empty })).out, /not set up with foldrun on this computer/);
});

test("--claude-code puts /usage in Claude Code once, beside other hooks; a person's own usage skill or command stays", async () => {
  const s = await serve(gw());
  const setup = (dir: string) => inDir(s.url, dir, "keys", "create", "laptop", "--model-access", "--cap", "20", "--claude-code");
  const settings = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, "settings.json"), "utf8"));
  const fresh = () => fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  const theirs = { matcher: "deploy", hooks: [{ type: "command", command: "my-check" }] };

  const dir = fresh();
  const stop = [{ hooks: [{ type: "command", command: "ding" }] }];
  fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify({ hooks: { Stop: stop, UserPromptExpansion: [theirs, { matcher: "usage", hooks: [{ type: "command", command: "foldrun gateway usage --hook" }] }] } }));
  for (let i = 0; i < 2; i++) {
    const r = await setup(dir);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /\/usage in Claude Code shows your usage and credits/);
    assert.deepEqual(settings(dir).hooks, { Stop: stop, UserPromptExpansion: [theirs, ...USAGE_HOOKS.UserPromptExpansion] }, "one of ours, however often it runs");
  }
  const skill = fs.readFileSync(path.join(dir, "skills", "usage", "SKILL.md"), "utf8");
  assert.match(skill, /^---\nname: usage\n/);
  assert.match(skill, /allowed-tools: Bash\(foldrun gateway usage\), PowerShell\(foldrun gateway usage\)/);
  assert.ok(skill.includes("!`foldrun gateway usage`"), "hooks turned off: the skill runs the same command");

  for (const own of [["skills", "usage", "SKILL.md"], ["commands", "usage.md"]]) {
    const d = fresh();
    fs.mkdirSync(path.join(d, ...own.slice(0, -1)), { recursive: true });
    fs.writeFileSync(path.join(d, ...own), "mine");
    const r = await setup(d);
    assert.match(r.out, /your own \/usage was kept; `foldrun gateway usage` shows/);
    assert.equal(fs.readFileSync(path.join(d, ...own), "utf8"), "mine");
    assert.deepEqual(settings(d).hooks, { UserPromptExpansion: NOT_USAGE }, "the others are still added");
  }
  // Their own written over ours since the last run: our hook goes too, or it would still answer in its place.
  fs.writeFileSync(path.join(dir, "skills", "usage", "SKILL.md"), "mine");
  assert.match((await setup(dir)).out, /your own \/usage was kept/);
  assert.deepEqual(settings(dir).hooks, { Stop: stop, UserPromptExpansion: [theirs, ...NOT_USAGE] });
  // A write cut short is not a skill of theirs.
  fs.writeFileSync(path.join(dir, "skills", "usage", "SKILL.md"), "");
  assert.match((await setup(dir)).out, /\/usage in Claude Code shows/);
  assert.match(fs.readFileSync(path.join(dir, "skills", "usage", "SKILL.md"), "utf8"), /name: usage/);

  // Another, older foldrun first on PATH would not know the command: Claude Code's own /usage stays.
  const old = fresh();
  const pkg = path.join(old, "lib", "node_modules", "foldrun");
  fs.mkdirSync(path.join(pkg, "bin"), { recursive: true });
  fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({ name: "foldrun", version: "60.0.0" }));
  fs.writeFileSync(path.join(pkg, "bin", "foldrun.mjs"), "#!/usr/bin/env node\n", { mode: 0o755 });
  fs.mkdirSync(path.join(old, "bin"));
  fs.symlinkSync(path.join(pkg, "bin", "foldrun.mjs"), path.join(old, "bin", "foldrun"));
  const was = process.env.PATH;
  process.env.PATH = `${path.join(old, "bin")}${path.delimiter}${was}`;
  const cfg = fresh();
  try {
    assert.match((await setup(cfg)).out, /\/usage could not be added/);
  } finally {
    process.env.PATH = was;
  }
  assert.equal(settings(cfg).hooks, undefined);
  assert.equal(fs.existsSync(path.join(cfg, "skills")), false);
  // Nor does a hook of ours stay over their own usage when nothing new can be added.
  fs.writeFileSync(path.join(cfg, "settings.json"), JSON.stringify({ hooks: { Stop: stop, ...USAGE_HOOKS } }));
  fs.mkdirSync(path.join(cfg, "commands"));
  fs.writeFileSync(path.join(cfg, "commands", "usage.md"), "mine");
  process.env.PATH = `${path.join(old, "bin")}${path.delimiter}${was}`;
  try { await setup(cfg); } finally { process.env.PATH = was; }
  assert.deepEqual(settings(cfg).hooks, { Stop: stop, UserPromptExpansion: NOT_USAGE }, "what an earlier setup added for the others stays");
  const odd = fresh();
  fs.writeFileSync(path.join(odd, "settings.json"), JSON.stringify({ hooks: "?" }));
  assert.match((await setup(odd)).out, /\/usage could not be added/);
  assert.equal(settings(odd).hooks, "?");
  s.close();
});

test("--claude-code puts /usage in after a self-update too: PATH names the installed copy, which hands over to the staged one", async () => {
  const s = await serve(gw());
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "gw-staged-")));
  const root = path.join(import.meta.dirname, "..");
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const copy = (to: string, version: string) => {
    fs.mkdirSync(to, { recursive: true });
    for (const dir of ["bin", "src"]) fs.cpSync(path.join(root, dir), path.join(to, dir), { recursive: true });
    fs.writeFileSync(path.join(to, "package.json"), JSON.stringify({ ...pkg, version, foldrun: { ...pkg.foldrun, runsOnBun: true } }));
    fs.symlinkSync(path.join(root, "node_modules"), path.join(to, "node_modules"), "junction");
  };
  try {
    const installed = path.join(d, "lib", "node_modules", "foldrun");
    copy(installed, "90.0.0");
    const versions = path.join(d, "home", "updates", crypto.createHash("sha256").update(installed).digest("hex").slice(0, 16), "versions");
    copy(path.join(versions, "91.0.0", "node_modules", "foldrun"), "91.0.0");
    fs.writeFileSync(path.join(versions, "active.json"), JSON.stringify({ for: installed, version: "91.0.0" }));
    fs.mkdirSync(path.join(d, "bin"));
    fs.symlinkSync(path.join(installed, "bin", "foldrun.mjs"), path.join(d, "bin", "foldrun"));
    const cfg = path.join(d, "claude");
    const env: NodeJS.ProcessEnv = { ...process.env, FOLDRUN_HOME: path.join(d, "home"), CLAUDE_CONFIG_DIR: cfg, NO_COLOR: "1", PATH: `${path.join(d, "bin")}${path.delimiter}${process.env.PATH}` };
    delete env.FOLDRUN_NO_AUTO_UPDATE;
    const typed = (...args: string[]) => promisify(execFile)(process.execPath, [path.join(d, "bin", "foldrun"), ...args], { env });
    assert.match((await typed("--version")).stdout, /91\.0\.0/, "the staged copy is what runs");
    const r = await typed("keys", "create", "laptop", "--model-access", "--cap", "20", "--claude-code", "--url", s.url, "--token", "k");
    assert.match(r.stdout, /\/usage in Claude Code shows your usage and credits/);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(cfg, "settings.json"), "utf8")).hooks, USAGE_HOOKS);
  } finally {
    s.close();
    fs.rmSync(d, { recursive: true, force: true });
  }
});

// The other commands about the account (24 Dec 2026), answered by our platform in place of Anthropic's.
const ONE = {
  metered: false, creditsPerUsd: 100, brand: "CloudAgent", plan: "Pro", topUpUrl: "https://dash.cloudagent.ir/dashboard/billing",
  wallet: {
    leftCredits: 2340, subscription: { leftCredits: 1840, ofCredits: 2500, endsAt: "2027-01-14T10:00:00.000Z" }, topUp: { leftCredits: 500, nextEndsAt: "2027-12-01T00:00:00.000Z", nextEndsCredits: 300 },
    week: { leftCredits: 210, ofCredits: 600, resetsAt: "2026-12-24T00:00:00.000Z" }, claudeDiscount: 15, paidFrom: "subscription", limitReached: null,
  },
};

test("usage text with one wallet: one unit, where the credits come from, the week, and who pays now", async () => {
  const { usageText } = await import("../src/claude-usage.mjs");
  const o = { now: NOW, timeZone: "Asia/Tehran" };
  const said = usageText(ONE, o);
  assert.equal(said, [
    "CloudAgent · Pro plan",
    "",
    "  Credits         2,340 left",
    "  From your plan  1,840 of 2,500 left · ends Thu 14 Jan, 13:30 (in 21d 12h)",
    "  This week       210 of 600 left to use · resets Thu 24 Dec, 03:30 (in 2h 35m)",
    "  From top-ups    500 left · 300 of them end Wed 1 Dec, 03:30 (in 342d 2h)",
    "",
    "  Claude is paid from your plan, 15x below Anthropic's price. Everything else is at the normal price.",
    "",
    "  Top up or see your plan: https://dash.cloudagent.ir/dashboard/billing",
    "  Claude Code's own figures for this session: /cost",
  ].join("\n"));
  const w = ONE.wallet;
  const at = (more: object) => usageText({ ...ONE, wallet: { ...w, ...more } }, o);
  // What the plan's credits pay for the rest is said, never "the normal price" when it is not (28 Dec 2026).
  assert.match(at({ otherRate: 1.8 }), /Everything else is at 1\.8 times the normal price\./);
  assert.match(at({ otherRate: 1 }), /Everything else is at the normal price\./);
  assert.match(at({ paidFrom: "top_up", limitReached: "week" }), /This week's limit is reached, so work goes on from your top-ups at the normal price until Thu 24 Dec, 03:30/);
  // Top-ups that are there and still cannot pay: another top-up is not the answer. A plan-only key never uses them.
  const held = at({ paidFrom: "none", limitReached: "week" });
  assert.match(held, /limit is reached\. It opens again Thu 24 Dec[\s\S]*Your credits cannot pay now: the monthly spending limit/);
  const alone = usageText({ ...ONE, walletOff: true, wallet: { ...w, paidFrom: "none", limitReached: "week" } }, o);
  assert.match(alone, /never spends top-ups[\s\S]*limit is reached/);
  const aloneTop = usageText({ ...ONE, walletOff: true, wallet: { ...w, paidFrom: "top_up", limitReached: "week" } }, o);
  assert.doesNotMatch(aloneTop, /work goes on/);
  for (const t of [held, alone, aloneTop]) assert.doesNotMatch(t, /lets you go on|no credits left/);
  const topUp = { leftCredits: 0, nextEndsAt: null, nextEndsCredits: null };
  assert.match(at({ paidFrom: "none", limitReached: "week", topUp }), /This week's limit is reached\. It opens again Thu 24 Dec, 03:30 \(in 2h 35m\)\.\n {2}A top-up lets you go on now/);
  assert.match(at({ paidFrom: "none", limitReached: "period" }), /plan's credits are used up\. It opens again Thu 14 Jan/);
  const none = usageText({ ...ONE, plan: undefined, brand: "foldrun", topUpUrl: "https://dash.foldrun.io/dashboard/billing", wallet: { leftCredits: 0, subscription: null, topUp: { leftCredits: 0, nextEndsAt: null, nextEndsCredits: null }, week: null, claudeDiscount: null, paidFrom: "none", limitReached: null } }, o);
  assert.match(none, /no credits left\. Top up to go on/);
  assert.doesNotMatch(none, /plan|week|subscription/i);
  for (const t of [said, none, at({ paidFrom: "top_up" })]) assert.doesNotMatch(t, /subscription credit|NaN|undefined|null/i);
});

const ok = (body: unknown) => ({ ok: true, status: 200, body });
const PLANS = { creditUsd: 0.01, plansSold: { foldrun: false, cloudagent: true }, subscriptions: [
  { id: "starter", name: "Starter", priceUsd: 10, model: { weekUsd: 40, monthUsd: 100 } }, { id: "pro", name: "Pro", priceUsd: 25, model: { weekUsd: 90, monthUsd: 375 } },
  { id: "max", name: "Max", priceUsd: 50, model: { weekUsd: 200, monthUsd: 850 } }, { id: "ultra", name: "Ultra", priceUsd: 100, model: { weekUsd: 420, monthUsd: 1800 } },
] };

test("upgrade text: the larger plans from the pricing answer, in today's figures or one wallet's; top-up alone where no plan is sold", async () => {
  const { upgradeText } = await import("../src/claude-commands.mjs");
  const o = { brand: "CloudAgent", brandId: "cloudagent", billing: "https://dash.cloudagent.ir/dashboard/billing", usage: ok(PRO), pricing: ok(PLANS) };
  const now = upgradeText(o);
  assert.match(now, /Larger plans:\n {4}Max +\$50 a month · Claude use worth \$850 a month at Anthropic's prices, up to \$200 a week\n {4}Ultra /);
  assert.doesNotMatch(now, /Starter/);
  assert.match(now, /\$1 is 100 credits[\s\S]+Upgrade or top up: https:\/\/dash\.cloudagent\.ir\/dashboard\/billing$/);
  const one = { ...PLANS, subscriptions: PLANS.subscriptions.map((s, n) => ({ ...s, creditsPerMonth: s.priceUsd * 100, creditsPerWeek: [400, 600, 1175, 2330][n], claudeDiscount: [10, 15, 17, 18][n] })) };
  assert.match(upgradeText({ ...o, usage: ok(ONE), pricing: ok(one) }), /Max +\$50 a month · 5,000 credits a month, up to 1,175 a week; Claude costs 17x less/);
  assert.match(upgradeText({ ...o, usage: ok({ ...PRO, plan: "Ultra" }) }), /on the largest plan/);
  const io = upgradeText({ ...o, brand: "foldrun", brandId: "foldrun", usage: ok({ creditsPerUsd: 100, brand: "foldrun", topUpUrl: "https://dash.foldrun.io/dashboard/billing" }) });
  assert.doesNotMatch(io, /plan|Starter|subscription/i, "foldrun sells no plan");
  assert.match(io, /Top up: https:\/\/dash\.foldrun\.io/);
  assert.match(upgradeText({ ...o, usage: null, pricing: null }), /Top up: https:\/\/dash\.cloudagent\.ir/, "nothing answered: the page all the same");
});

test("status text: the account, the key by its first letters only, and what is down", async () => {
  const { statusText } = await import("../src/claude-commands.mjs");
  const o = { base: "https://api.cloudagent.ir", key: `fr_api_${"a1".repeat(24)}`, brand: "CloudAgent", version: "87.0.0", usage: ok(PRO), me: ok({ account: "acme", person: null, actor: { kind: "key", createdBy: "a@b.test" } }), service: ok({ description: "Degraded", components: [{ name: "Email", status: "degraded" }, { name: "Workers", status: "operational" }] }) };
  const said = statusText(o);
  assert.match(statusText({ ...o, brand: "CloudAgent" }), /^ *Version +\S/m);
  assert.doesNotMatch(statusText({ ...o, brand: "CloudAgent" }), /koder/);
  assert.match(statusText({ ...o, brand: "foldrun" }), /^ *Version +\S/m);
  assert.match(said, /Account +a@b\.test\n +Organization +acme\n +Plan +Pro\n +Key +fr_api_a1a1a… · working/);
  assert.match(said, /Service +Degraded\n +Email: degraded\n/);
  assert.ok(!said.includes(o.key) && !said.includes("Workers"));
  assert.match(statusText({ ...o, usage: { ok: false, status: 401, body: { error: { message: "this key was revoked" } } }, me: null, service: null }), /refused: this key was revoked[\s\S]+could not be reached[\s\S]+\/login signs you in/);
});

test("gateway feedback --hook sends the person's words and nothing of the conversation; /bug is a bug; no words sends nothing", async () => {
  const bodies: any[] = [];
  const server = http.createServer(async (req, res) => {
    let b = "";
    for await (const c of req) b += c;
    bodies.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(b) });
    res.writeHead(201, { "content-type": "application/json" });
    res.end(JSON.stringify({ id: "fb_1" }));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const env = { ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "fr_api_u", ANTHROPIC_BASE_URL: `http://127.0.0.1:${(server.address() as { port: number }).port}` };
  const typed = (command_name: string, command_args: string) => cli(["gateway", "feedback", "--hook"], { env, input: JSON.stringify({ session_id: "private-session", cwd: "/private/place", command_name, command_args }) });
  const a = JSON.parse((await typed("feedback", "slow today; $(rm -rf x) `y`")).out);
  assert.equal(a.decision, "block");
  assert.match(a.reason, /Its number is fb_1/);
  assert.equal(bodies[0].url, "/v1/feedback");
  assert.equal(bodies[0].auth, "Bearer fr_api_u");
  assert.equal(bodies[0].body.text, "slow today; $(rm -rf x) `y`");
  assert.equal(bodies[0].body.kind, "feedback");
  assert.doesNotMatch(JSON.stringify(bodies[0].body), /private/);
  await typed("bug", "it broke");
  assert.equal(bodies[1].body.kind, "bug");
  assert.match(JSON.parse((await typed("bug", " ")).out).reason, /\/bug the answer stopped/);
  assert.equal(bodies.length, 2);
  server.close();
  server.closeAllConnections();
});

test("the skills of commands that act never run them: with hooks off they say what to type in a terminal", async () => {
  const { withCommands, CLAUDE_COMMANDS } = await import("../src/claude-commands.mjs");
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  withCommands({}, d, "koder gateway", "CloudAgent");
  for (const c of CLAUDE_COMMANDS) {
    const text = fs.readFileSync(path.join(d, "skills", c.name, "SKILL.md"), "utf8");
    // Those that make a small file, and those Claude Desktop cannot send by name, may also be used when the person
    // asks in words of their own.
    assert.equal(/^disable-model-invocation: true$/m.test(text), !c.makes && !c.when, c.name);
    // The first lines are YAML: a colon and a space in a description would end the skill.
    assert.doesNotMatch(/^description: (.*)$/m.exec(text)![1], /: | #/, c.name);
    assert.equal(text.includes("!`"), c.reads === true, c.name);
  }
  assert.doesNotMatch(fs.readFileSync(path.join(d, "skills", "bug", "SKILL.md"), "utf8"), /\$ARGUMENTS/);
  // 25 Dec 2026, Claude Desktop's Code tab: /schedule arrives as these words, the others cannot be sent at all.
  assert.deepEqual(CLAUDE_COMMANDS.filter((c: any) => c.when).map((c: any) => c.name), ["feedback", "schedule", "ultrareview", "account"]);
  const skill = (n: string) => fs.readFileSync(path.join(d, "skills", n, "SKILL.md"), "utf8");
  assert.match(skill("schedule"), /^description: .*"Set this up to run on a schedule"/m);
  assert.match(skill("schedule"), /what follows the colon is the task[\s\S]*do not guess others/);
  assert.match(skill("feedback"), /^description: .*never for a bug in their own code$/m);
  assert.match(skill("feedback"), /Send it only after a yes[\s\S]*koder gateway feedback <</, "asked first, and never through the shell's hands");
  assert.match(skill("ultrareview"), /did not name ultrareview or the cloud, first say[\s\S]*only after a yes/, "it is paid");
});

test("gateway feedback takes the report on stdin, its words as they are", async () => {
  let got: any = null;
  const s = await serve({ "POST /v1/feedback": (b: any) => { got = b; return { id: "fb_1" }; }, "/v1/feedback": (b: any) => { got = b; return { id: "fb_1" }; } });
  const r = await cli(["gateway", "feedback"], { env: { ANTHROPIC_BASE_URL: s.url, ANTHROPIC_AUTH_TOKEN: "k" }, input: "it said \"no\" $HOME `id`\n" });
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Sent to/);
  assert.match(JSON.stringify(got ?? s.seen), /it said .*no.* \$HOME `id`/);
});

test("/upgrade with no plan to offer starts with the top-up, never with Or", async () => {
  const { upgradeText, limitsText } = await import("../src/claude-commands.mjs");
  const o = { brand: "CloudAgent", brandId: "cloudagent", billing: "https://dash.example/dashboard/billing", usage: { ok: true, status: 200, body: { plan: "Pro", brand: "CloudAgent", metered: true, limits: [{ name: "week", percent: 10 }] } } };
  const none = { ok: true, status: 200, body: { creditUsd: 0.01, plansSold: { cloudagent: false }, subscriptions: [] } };
  assert.equal(upgradeText({ ...o, pricing: none }), ["CloudAgent · Pro plan", "", "  Top up: $1 is 100 credits. Credits pay for every model, tools and cloud runs.", "", "  Top up: https://dash.example/dashboard/billing"].join("\n"));
  assert.doesNotMatch(limitsText({ ...o, pricing: none }), /Or top up/);
  const sold = { ok: true, status: 200, body: { ...none.body, plansSold: { cloudagent: true }, subscriptions: [{ id: "pro", name: "Pro", priceUsd: 25, model: {} }, { id: "max", name: "Max", priceUsd: 50, model: {} }] } };
  assert.match(upgradeText({ ...o, pricing: sold }), /Max {2}\$50 a month\n\n {2}Or top up/);
});

const row = (provider: string, id: string, i: number, o: number, more = {}) => ({ type: "model", id, provider, available: true, price: { inputPerMTok: i, outputPerMTok: o }, ...more });

test("model rows: every other model the key can call now, priced in credits; a lineup of the person's own stays", async () => {
  const { modelPicker, withModels } = await import("../src/claude-commands.mjs");
  const picker = modelPicker({ data: [
    row("anthropic", "claude-opus-5-6", 4.8, 24), row("openai", "openai/gpt-6.1-sol", 2.4, 12), row("deepseek", "deepseek-flash", 0.36, 1.44, { covered: false }), row("bedrock", "bedrock/us.anthropic.claude-x", 1, 1, { available: false }),
    row("gemini", "gemini-4-argon", 2.4, 12, { available: false }), row("x", "bad model\u001b", 1, 1), row("bedrock", "bedrock/zai.glm-5", 1, 3, { price: null }),
  ] }, { creditUsd: 0.01 });
  assert.deepEqual(picker, { options: [
    { model: "openai/gpt-6.1-sol", label: "GPT-6.1 Sol", description: "240/1,200 credits per million tokens" },
    { model: "deepseek/deepseek-flash", label: "DeepSeek Flash", description: "36/144 credits per million tokens" },
    { model: "bedrock/zai.glm-5", label: "GLM-5", description: "paid from credits" },
  ] });
  assert.equal(modelPicker({}, null), null);
  const none = modelPicker({ data: [row("anthropic", "claude-opus-5-6", 4.8, 24)] }, null);
  assert.deepEqual(none, { options: [] });
  const own = { modelPicker: { options: [{ model: "mine" }] } };
  assert.equal(withModels(own, picker, null), own);
  assert.equal(withModels(own, picker, picker), own, "changed by the person since we wrote it");
  assert.equal(withModels(own, none, picker), own);
  const ours = withModels({ model: "opus" }, picker, null);
  assert.deepEqual(ours, { model: "opus", modelPicker: picker });
  assert.equal(withModels(ours, picker, picker), ours);
  assert.deepEqual(withModels(ours, none, picker), { model: "opus" }, "none can be called now: ours go");
  assert.equal(withModels(ours, null, picker), ours, "no answer: as it was");
});

test("status line after an update: new commands and models come by themselves; /logout takes out ours alone", async () => {
  const g = await fakeGateway((req) => (req.url === "/v1/pricing" ? [200, JSON.stringify({ creditUsd: 0.01 })] : req.url?.startsWith("/v1/models") ? [200, JSON.stringify({ data: [row("openai", "gpt-6-luna", 0.12, 0.6)] })] : [200, "foldrun · fine\n"]));
  const cfg = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "cc-")));
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "cc-home-")));
  const file = path.join(cfg, "settings.json");
  const read = () => JSON.parse(fs.readFileSync(file, "utf8"));
  const key = `fr_api_${"0".repeat(48)}`;
  const theirs = { matcher: "deploy", hooks: [{ type: "command", command: "my-check" }] };
  const before = { model: "opus", hooks: { UserPromptExpansion: [theirs] } };
  fs.writeFileSync(file, JSON.stringify({ ...before, env: { FOO: "1", ANTHROPIC_BASE_URL: g.url, ANTHROPIC_AUTH_TOKEN: key }, statusLine: { type: "command", command: "koder gateway status-line" } }));
  fs.mkdirSync(path.join(cfg, "skills", "bug"), { recursive: true });
  fs.writeFileSync(path.join(cfg, "skills", "bug", "SKILL.md"), "mine");
  const { writeOwnership } = await import("../src/claude-route.mjs");
  const env = { ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: key, ANTHROPIC_BASE_URL: g.url, CLAUDE_CONFIG_DIR: cfg, FOLDRUN_HOME: home };
  const draw = () => cli(["gateway", "status-line"], { env, input: "" });
  const refresh = () => cli(["gateway", "status-line"], { env: { ...env, FOLDRUN_GATEWAY_JOB: "refresh" }, input: "" });
  await draw();
  assert.equal(read().modelPicker, undefined, "no record that koder wrote them: left alone");
  writeOwnership(home, { file, baseUrl: g.url, key });
  await draw();
  // It runs by itself: the line does not wait for it.
  for (const end = Date.now() + 20_000; !JSON.parse(fs.readFileSync(path.join(home, "claude-code.json"), "utf8")).installed; await new Promise((f) => setTimeout(f, 50))) assert.ok(Date.now() < end, "refreshed");
  const now = read();
  assert.deepEqual(now.hooks.UserPromptExpansion, [theirs, ...OURS.filter(([n]) => n !== "bug").map(hookOf)]);
  assert.equal(now.modelPicker.options[0].model, "openai/gpt-6-luna");
  const plugin = path.join(cfg, "koder-plugin");
  assert.ok(fs.existsSync(path.join(plugin, "foldrun-commands", "hooks", "hooks.json")), "Desktop's names too");
  assert.deepEqual(now.enabledPlugins, PLUGIN(cfg).enabledPlugins);
  const asked = () => g.seen.filter((r) => r.url?.startsWith("/v1/models")).length;
  const [n, stat] = [asked(), fs.statSync(file).mtimeMs];
  await draw();
  assert.equal(asked(), n, "asked once a day");
  assert.equal(fs.statSync(file).mtimeMs, stat);

  await refresh();
  assert.equal(asked(), n);

  // Claude Desktop draws no status line: its MCP server brings a new version's commands, and asks nothing with a key it was handed.
  const rec = path.join(home, "claude-code.json");
  const was = fs.readFileSync(rec, "utf8");
  fs.rmSync(path.join(plugin, "foldrun-commands", "skills", "design-page"), { recursive: true });
  const tried = path.join(home, "claude-code-refresh-desktop.json");
  fs.rmSync(path.join(home, "claude-code-refresh.json"), { force: true });
  const desktop = (name = "claude-desktop-3p", web = ["--web"]) => cli(["mcp", ...web, "--url", g.url], { env, input: `${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name, version: "1" } } })}\n` });
  await desktop();
  assert.equal(fs.existsSync(tried), false, "nothing newer: nothing started");
  fs.writeFileSync(rec, JSON.stringify({ ...JSON.parse(was), commands: "1.0.0", modelsAt: 0 }));
  await desktop("claude-code");
  await desktop("claude-desktop-helper");
  assert.equal(fs.existsSync(tried), false, "another app's server starts nothing");
  await desktop();
  for (const end = Date.now() + 20_000; JSON.parse(fs.readFileSync(rec, "utf8")).commands === "1.0.0"; await new Promise((f) => setTimeout(f, 50))) assert.ok(Date.now() < end, "refreshed from Desktop");
  assert.ok(fs.existsSync(path.join(plugin, "foldrun-commands", "skills", "design-page", "SKILL.md")));
  assert.equal(asked(), n, "the model rows wait for the status line's key");
  await draw();
  for (const end = Date.now() + 20_000; !JSON.parse(fs.readFileSync(rec, "utf8")).modelsAt; await new Promise((f) => setTimeout(f, 50))) assert.ok(Date.now() < end, "not held back by Desktop's try");
  const asks = asked();
  assert.equal(asks, n + 1);

  // What a person takes out stays out, after an update and a day later; a name the older version did not have comes.
  const record = path.join(home, "claude-code.json");
  const older = (installed: string[]) => fs.writeFileSync(record, JSON.stringify({ ...JSON.parse(fs.readFileSync(record, "utf8")), commands: "1.0.0", modelsAt: 0, installed }));
  // As `claude plugin uninstall` and a removed source leave them.
  const { modelPicker: _rows, enabledPlugins: _on, extraKnownMarketplaces: _from, ...less } = now;
  const without = (name: string) => ({ UserPromptExpansion: now.hooks.UserPromptExpansion.filter((h: any) => h.matcher !== name) });
  fs.writeFileSync(file, JSON.stringify({ ...less, hooks: without("usage") }));
  fs.rmSync(path.join(cfg, "skills", "usage"), { recursive: true });
  older(["usage", "status", "upgrade", "usage-credits", "feedback", "login", "desktop plugin"]);
  await refresh();
  assert.equal(read().enabledPlugins, undefined, "taken out by the person");
  older(["usage"]);
  await refresh();
  assert.deepEqual(read().enabledPlugins, PLUGIN(cfg).enabledPlugins, "new to the version that ran before");
  assert.deepEqual(read().hooks, without("usage"));
  assert.equal(read().modelPicker, undefined);
  assert.equal(fs.existsSync(path.join(cfg, "skills", "usage")), false);
  assert.ok(JSON.parse(fs.readFileSync(record, "utf8")).installed.includes("logout"));
  // A key changed by hand: nothing is asked with it, however often the line is drawn.
  older([]);
  const good = fs.readFileSync(file, "utf8");
  fs.writeFileSync(file, good.replace(key, `fr_api_${"1".repeat(48)}`));
  const m = asked();
  await refresh();
  assert.equal(asked(), m);
  // A model chosen from our rows goes with them: nothing else could answer it.
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(good), model: "openai/gpt-6-luna", modelPicker: now.modelPicker }));
  const link = path.join(home, "dotfiles.json");
  fs.renameSync(file, link);
  if (process.platform === "win32") fs.copyFileSync(link, file); else fs.symlinkSync(link, file);

  const out = JSON.parse((await cli(["gateway", "logout", "--hook"], { env, input: "{}" })).out);
  assert.match(out.reason, /is out of Claude Code on this computer/);
  const { model: _m, ...rest } = before;
  assert.deepEqual(read(), { ...rest, env: { FOO: "1" } });
  if (process.platform !== "win32") assert.ok(fs.lstatSync(file).isSymbolicLink(), "a linked settings file stays a link");
  assert.equal(fs.readFileSync(path.join(cfg, "skills", "bug", "SKILL.md"), "utf8"), "mine");
  assert.deepEqual(fs.readdirSync(path.join(cfg, "skills")), ["bug"]);
  assert.equal(fs.existsSync(plugin), false);
  await draw();
  assert.deepEqual(read(), { ...rest, env: { FOO: "1" } }, "a session still open puts nothing back");
  assert.match(JSON.parse((await cli(["gateway", "logout", "--hook"], { env, input: "{}" })).out).reason, /nothing was changed/);
  g.close();
});

test("Claude Desktop's own names: a plugin from the same list, with hooks of its own; a person's plugins stay", async () => {
  const { CLAUDE_COMMANDS, pluginStays, putPlugin, removePlugin, withoutPlugin } = await import("../src/claude-commands.mjs");
  const cfg = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "cc-")));
  const src = path.join(cfg, "koder-plugin");
  const theirs = { theme: "dark", extraKnownMarketplaces: { acme: { source: { source: "github", repo: "acme/x" } } }, enabledPlugins: { "x@acme": true } };
  const first = putPlugin(theirs, cfg, "koder gateway", "CloudAgent");
  assert.equal(first.did, "added");
  assert.deepEqual(first.settings, {
    theme: "dark",
    extraKnownMarketplaces: { ...theirs.extraKnownMarketplaces, cloudagent: { source: { source: "directory", path: src } } },
    enabledPlugins: { "x@acme": true, "cloudagent@cloudagent": true },
  });
  assert.equal(putPlugin(first.settings, cfg, "koder gateway", "CloudAgent").settings, first.settings, "nothing to change, nothing written");
  const json = (...f: string[]) => JSON.parse(fs.readFileSync(path.join(src, ...f), "utf8"));
  assert.deepEqual(json(".claude-plugin", "marketplace.json").plugins.map((p: any) => [p.name, p.source]), [["cloudagent", "./cloudagent"]]);
  assert.equal(json("cloudagent", ".claude-plugin", "plugin.json").name, "cloudagent");
  const names = CLAUDE_COMMANDS.filter((c) => c.app).map((c) => c.name).sort();
  assert.deepEqual(names, ["bug", "design", "feedback", "schedule", "status", "ultrareview", "usage"], "the names the app keeps for itself (Desktop, 25 Dec 2026)");
  const inApp = names.map((n) => (n === "design" ? "design-page" : n));
  assert.deepEqual(fs.readdirSync(path.join(src, "cloudagent", "skills")).sort(), inApp);
  // Desktop 20.3155.1 (ion-dist.asar) refuses these by the part after the last colon, whatever the plugin.
  for (const n of inApp) assert.ok(!["design", "design-sync", "design-login", "design-consent", "design-revoke", "fast"].includes(n), n);
  assert.match(fs.readFileSync(path.join(src, "cloudagent", "skills", "design-page", "SKILL.md"), "utf8"), /^name: design-page$/m);
  // The one an earlier version left there goes, once the new version writes its own.
  fs.mkdirSync(path.join(src, "cloudagent", "skills", "design"));
  putPlugin(first.settings, cfg, "koder gateway", "CloudAgent");
  assert.ok(!fs.existsSync(path.join(src, "cloudagent", "skills", "design")));
  const hooks = json("cloudagent", "hooks", "hooks.json").hooks.UserPromptExpansion;
  assert.deepEqual(hooks.find((h: any) => h.matcher === "cloudagent:feedback").hooks, [{ type: "command", command: "koder gateway feedback --hook", timeout: 15 }]);
  assert.deepEqual(hooks.map((h: any) => h.matcher.split(":")[1]).sort(), names.filter((n) => n !== "design"), "each that koder answers has its hook");
  for (const n of inApp) assert.match(fs.readFileSync(path.join(src, "cloudagent", "skills", n, "SKILL.md"), "utf8"), /disable-model-invocation: true/, "Claude is told of each command once, by the skill of the same name");

  // Turned off by the person: it stays off, and its files still follow the version. Uninstalled: out.
  const off = { ...first.settings, enabledPlugins: { "cloudagent@cloudagent": false } };
  assert.equal(pluginStays(off, cfg), true);
  assert.equal(putPlugin(off, cfg, "koder gateway", "CloudAgent", CLAUDE_COMMANDS.filter((c) => c.name !== "bug")).settings.enabledPlugins["cloudagent@cloudagent"], false);
  assert.ok(!fs.existsSync(path.join(src, "cloudagent", "skills", "bug")), "a command that is no longer ours goes");
  assert.equal(pluginStays(theirs, cfg), false);

  // Moved to the other brand: one plugin, not two. foldrun's own name is the /talk plugin's.
  const moved = putPlugin(first.settings, cfg, "koder gateway", "foldrun").settings;
  assert.deepEqual(Object.keys(moved.enabledPlugins), ["x@acme", "foldrun-commands@foldrun-commands"]);
  assert.deepEqual(Object.keys(moved.extraKnownMarketplaces), ["acme", "foldrun-commands"]);
  assert.deepEqual(fs.readdirSync(src).sort(), [".claude-plugin", "foldrun-commands"]);

  assert.deepEqual(withoutPlugin(moved, cfg), theirs);
  // Claude Code's own lists: ours goes with the folder, a person's stay.
  const lists = path.join(cfg, "plugins");
  const list = (f: string) => JSON.parse(fs.readFileSync(path.join(lists, f), "utf8"));
  fs.mkdirSync(lists);
  fs.writeFileSync(path.join(lists, "known_marketplaces.json"), JSON.stringify({ acme: theirs.extraKnownMarketplaces.acme, "foldrun-commands": { source: { source: "directory", path: src }, installLocation: src } }));
  fs.writeFileSync(path.join(lists, "installed_plugins.json"), JSON.stringify({ version: 2, plugins: { "x@acme": [{}], "foldrun-commands@foldrun-commands": [{}] } }));
  removePlugin(cfg);
  assert.ok(!fs.existsSync(src));
  assert.deepEqual(Object.keys(list("known_marketplaces.json")), ["acme"]);
  assert.deepEqual(list("installed_plugins.json"), { version: 2, plugins: { "x@acme": [{}] } });
  const taken = { extraKnownMarketplaces: { cloudagent: { source: { source: "github", repo: "other/cloudagent" } } } };
  assert.deepEqual(putPlugin(taken, cfg, "koder gateway", "CloudAgent"), { settings: taken, did: "theirs" });
  assert.ok(!fs.existsSync(src));

  // Typed by its full name it is ours, whatever the project has under the short one.
  const g = await fakeGateway(() => [200, "{}"]);
  fs.mkdirSync(path.join(cfg, ".claude", "commands"), { recursive: true });
  fs.writeFileSync(path.join(cfg, ".claude", "commands", "feedback.md"), "theirs");
  const env = { ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "k", ANTHROPIC_BASE_URL: g.url, CLAUDE_CONFIG_DIR: path.join(cfg, "none"), FOLDRUN_HOME: path.join(cfg, "none") };
  const said = async (name: string) => JSON.parse((await cli(["gateway", "feedback", "--hook"], { env, input: JSON.stringify({ command_name: name, command_args: "it broke", cwd: cfg }) })).out).reason;
  assert.match(await said("feedback"), /Nothing was done or sent/);
  assert.match(await said("cloudagent:feedback"), /Sent to/);
  g.close();
});

test("the plugin's module answers a typed command itself, so Claude Code does not title it as blocked", async () => {
  const { CLAUDE_COMMANDS, moduleText, putPlugin, withCommands } = await import("../src/claude-commands.mjs");
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "mod-")));
  const { settings } = withCommands({}, dir, "cloudagent gateway", "CloudAgent");
  putPlugin(settings, dir, "cloudagent gateway", "CloudAgent");
  const hooks = path.join(dir, "koder-plugin", "cloudagent", "hooks");
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(hooks, "hooks.json"), "utf8")).modules, ["./commands.mjs"]);
  const load = async (file: string) => {
    const on = new Map<string, any>();
    (await import(pathToFileURL(file).href)).register((event: string, m: any, hook: any) => { assert.equal(event, "command.run"); on.set(m.command, hook); });
    return on;
  };
  let mod = await load(path.join(hooks, "commands.mjs"));
  const want = CLAUDE_COMMANDS.filter((c) => c.run).flatMap((c) => [c.name, ...(c.app ? [`cloudagent:${c.name}`] : [])]);
  assert.deepEqual([...mod.keys()].sort(), want.sort(), "each command with a hook, by both its names");

  // The same on every system: what is run is looked at below, for each.
  fs.writeFileSync(path.join(dir, "posix.mjs"), moduleText(CLAUDE_COMMANDS, "cloudagent gateway", "cloudagent", CLAUDE_COMMANDS, "linux"));
  mod = await load(path.join(dir, "posix.mjs"));
  const type = async (command: string, args: string, run: any) => {
    const ran: any[] = [];
    const $ = { session: { cwd: async () => "/work" }, process: { hookEnv: async () => ({ CLAUDE_PROJECT_DIR: "/work" }), run: async (argv: any, init: any) => { ran.push([argv, init]); return run(); } } };
    return { said: await mod.get(command)($, { command, args }, async () => "through"), ran };
  };
  const ok = (stdout: string) => () => ({ exitCode: 0, stdout, stderr: "" });
  const bug = await type("bug", 'it "broke"; rm -rf /', ok('{"text":"Sent."}\n'));
  assert.deepEqual(bug.said, { text: "Sent.", isTextDisplayOnly: true });
  const [argv, init] = bug.ran[0];
  assert.deepEqual(argv, ["cloudagent", "gateway", "feedback", "--hook"], "what was typed is never an argument");
  assert.deepEqual(JSON.parse(init.stdin), { hook_event_name: "command.run", command_name: "bug", command_args: 'it "broke"; rm -rf /', cwd: "/work" });
  assert.equal(init.env.CLAUDE_PROJECT_DIR, "/work");
  assert.equal(init.timeoutMs, 15_000);
  // Nothing said: Claude has to do it.
  assert.equal((await type("cloud", "fix the tests", ok(""))).said, "through");
  // An older program answers in the hook's shape: shown, without its note on the title, and never run again.
  assert.deepEqual((await type("bug", "x", ok(JSON.stringify({ decision: "block", reason: '("blocked" is only a title)\n\nSent.' })))).said, { text: "Sent.", isTextDisplayOnly: true });
  const failed = () => { throw new Error("timed out"); };
  assert.equal((await type("usage", "", failed)).said, "through", "one that only reads may be asked again by the hook");
  for (const run of [failed, () => ({ exitCode: 1, stdout: "", stderr: "x" })]) assert.match((await type("bug", "x", run)).said.text, /not known whether it was done/, "a report is never sent twice");

  // Windows: npm's program is a .cmd, and one in the folder that is open is never the one started.
  fs.writeFileSync(path.join(dir, "win.mjs"), moduleText(CLAUDE_COMMANDS, "cloudagent gateway", "cloudagent", CLAUDE_COMMANDS, "win32", { SystemRoot: "D:\\Win" } as any));
  const win: any[] = [];
  await (await load(path.join(dir, "win.mjs"))).get("usage")({ session: { cwd: async () => "C:\\x" }, process: { hookEnv: async () => ({}), run: async (a: any, i: any) => { win.push(a, i.env); return ok("")(); } } }, { command: "usage", args: "" }, async () => 0);
  assert.deepEqual(win, [["D:\\Win\\System32\\cmd.exe", "/d", "/c", "cloudagent", "gateway", "usage", "--hook"], { NoDefaultCurrentDirectoryInExePath: "1" }]);

  // The program's own half: asked by the module it answers with the text alone, asked by a hook with the hook's shape.
  const g = await fakeGateway(() => [200, "{}"]);
  const env = { ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "k", ANTHROPIC_BASE_URL: g.url, CLAUDE_CONFIG_DIR: path.join(dir, "none"), FOLDRUN_HOME: path.join(dir, "none") };
  const ask = async (event: string) => JSON.parse((await cli(["gateway", "feedback", "--hook"], { env, input: JSON.stringify({ hook_event_name: event, command_name: "cloudagent:bug", command_args: "it broke", cwd: dir }) })).out);
  const plain = await ask("command.run");
  assert.deepEqual(Object.keys(plain), ["text"]);
  assert.match(plain.text, /^Sent to/);
  assert.equal((await ask("UserPromptExpansion")).decision, "block");

  // Taken out of the settings by the person: not ours to answer at once, and not in the module from the next refresh on.
  const typed = async () => (await cli(["gateway", "usage", "--hook"], { env: { ...env, CLAUDE_CONFIG_DIR: dir }, input: JSON.stringify({ hook_event_name: "command.run", command_name: "usage", command_args: "", cwd: dir }) })).out;
  fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify(settings));
  assert.ok(JSON.parse(await typed()).text);
  const less = { ...settings, hooks: { UserPromptExpansion: settings.hooks.UserPromptExpansion.filter((h: any) => h.matcher !== "usage") } };
  fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify(less));
  assert.equal(await typed(), "");
  putPlugin(less, dir, "cloudagent gateway", "CloudAgent");
  fs.copyFileSync(path.join(hooks, "commands.mjs"), path.join(dir, "less.mjs"));
  const left = await load(path.join(dir, "less.mjs"));
  assert.deepEqual([left.has("usage"), left.has("cloudagent:usage"), left.has("status")], [false, true, true]);
  g.close();
});

test("a command the project has under the same name: nothing is sent or done, and the answer says where it is", async () => {
  const g = await fakeGateway(() => [200, "{}"]);
  const repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "repo-")));
  const sub = path.join(repo, "a", "b");
  fs.mkdirSync(sub, { recursive: true });
  fs.mkdirSync(path.join(repo, ".git"));
  fs.mkdirSync(path.join(repo, ".claude", "commands"), { recursive: true });
  fs.writeFileSync(path.join(repo, ".claude", "commands", "bug.md"), "File it in our tracker: $ARGUMENTS");
  fs.mkdirSync(path.join(repo, ".claude", "skills", "logout"), { recursive: true });
  fs.writeFileSync(path.join(repo, ".claude", "skills", "logout", "SKILL.md"), "Log out of the app");
  const env = { ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "k", ANTHROPIC_BASE_URL: g.url, CLAUDE_CONFIG_DIR: path.join(repo, "none"), FOLDRUN_HOME: path.join(repo, "none") };
  const hook = async (sub_: string, name: string, cwd: string) => JSON.parse((await cli(["gateway", sub_, "--hook"], { env, input: JSON.stringify({ command_name: name, command_args: "secret Acme", cwd }) })).out).reason;
  assert.match(await hook("feedback", "bug", sub), /has a \/bug of its own \(.*bug\.md\)[\s\S]*Nothing was done or sent/);
  assert.match(await hook("logout", "logout", repo), /Nothing was done or sent/);
  // Claude moved away from where the session began; and a project with no repository.
  const away = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "away-")));
  const { projectsOwn } = await import("../src/claude-commands.mjs");
  assert.ok(projectsOwn(away, repo, "bug"));
  assert.equal(projectsOwn(away, away, "bug"), "");
  fs.mkdirSync(path.join(away, "src"));
  fs.mkdirSync(path.join(away, ".claude", "skills", "bug-report"), { recursive: true });
  fs.writeFileSync(path.join(away, ".claude", "skills", "bug-report", "SKILL.md"), '---\nname: "bug"\n---\nOurs');
  assert.ok(projectsOwn(path.join(away, "src"), away, "bug"), "by the name it gives itself, from a folder below");
  assert.equal(projectsOwn(undefined, undefined, "bug"), "");
  assert.equal(g.seen.length, 0);
  assert.match(await hook("feedback", "feedback", sub), /Sent to/);

  // The person's own, under a folder of another name: never replaced; made later, ours steps aside.
  const { withCommands, withoutHooks, SKILL_MARK } = await import("../src/claude-commands.mjs");
  const cfg = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "cc-")));
  const first = withCommands({}, cfg, "koder gateway", "CloudAgent");
  assert.equal(first.done.bug, "added");
  const mine = path.join(cfg, "skills", "my-bug", "SKILL.md");
  fs.mkdirSync(path.dirname(mine), { recursive: true });
  fs.writeFileSync(mine, "---\nname: bug\n---\nMine");
  const sent = g.seen.length;
  const typed = () => cli(["gateway", "feedback", "--hook"], { env: { ...env, CLAUDE_CONFIG_DIR: cfg }, input: JSON.stringify({ command_name: "bug", command_args: "secret", cwd: away }) });
  fs.rmSync(path.join(away, ".claude"), { recursive: true });
  assert.match(JSON.parse((await typed()).out).reason, /a \/bug of your own[\s\S]*nothing was done or sent/);
  assert.equal(fs.existsSync(path.join(cfg, "skills", "bug")), false);
  assert.equal((await typed()).out.trim(), "", "theirs goes through");
  assert.equal(g.seen.length, sent);
  const second = withCommands(first.settings, cfg, "koder gateway", "CloudAgent");
  assert.equal(second.done.bug, "theirs");
  assert.ok(!second.settings.hooks.UserPromptExpansion.some((h: any) => h.matcher === "bug"));
  assert.deepEqual(withoutHooks(second.settings), {});
  assert.ok(!fs.readFileSync(mine, "utf8").includes(SKILL_MARK));
  g.close();
});

test("/login: says the code at once, finishes by itself when the browser approves, and Claude Code has the new key", async () => {
  let approved = false;
  let refuse = false;
  const ended: string[] = [];
  const made: any[] = [];
  const server = http.createServer(async (req, res) => {
    let b = "";
    for await (const c of req) b += c;
    const at = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const path_ = (req.url ?? "").split("?")[0];
    const say = (status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    if (path_ === "/v1/cli/login") return say(200, { id: "L1", code: "ABCD-EFGH", verifyUrl: `${at}/cli`, interval: 1, expiresAt: new Date(Date.now() + 60_000).toISOString() });
    if (path_ === "/v1/cli/login/L1") return say(200, approved ? { status: "approved", token: "fr_api_signin", account: "acme", email: "a@b.test", role: "admin" } : { status: "pending" });
    if (path_ === "/v1/keys" && req.method === "DELETE") { ended.push(JSON.parse(b).id); return say(200, { ok: true }); }
    if (path_ === "/v1/keys" && req.method === "POST") {
      if (refuse) return say(403, { error: { type: "permission_error", message: "your role may not make keys" } });
      made.push({ auth: req.headers.authorization, body: JSON.parse(b) });
      return say(200, { ok: true, key: `fr_api_${"9".repeat(48)}`, id: "g9", role: "viewer", projects: [], modelAccess: {}, gatewayUrl: at });
    }
    if (path_ === "/v1/me") return say(200, { account: "acme", role: "admin", actor: { kind: "key", createdBy: "a@b.test" } });
    return say(404, { error: "no" });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const cfg = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "cc-")));
  const file = path.join(cfg, "settings.json");
  fs.writeFileSync(file, JSON.stringify({ model: "opus", env: { ANTHROPIC_BASE_URL: url, ANTHROPIC_AUTH_TOKEN: "fr_api_old" } }));
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cc-home-"));
  // No page may open on the computer that runs this.
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "cc-bin-"));
  for (const n of ["open", "xdg-open"]) fs.writeFileSync(path.join(bin, n), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  const env = { ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "fr_api_old", ANTHROPIC_BASE_URL: url, FOLDRUN_URL: url, CLAUDE_CONFIG_DIR: cfg, FOLDRUN_HOME: home, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
  const r = await cli(["gateway", "login", "--hook"], { env, input: JSON.stringify({ command_name: "login" }) });
  const said = JSON.parse(r.out).reason;
  assert.match(said, /Code {2}ABCD-EFGH\n {2}Page {2}http:\/\/127\.0\.0\.1:\d+\/cli\n/);
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).env.ANTHROPIC_AUTH_TOKEN, "fr_api_old", "nothing changes before the approval");
  approved = true;
  for (const end = Date.now() + 30_000; JSON.parse(fs.readFileSync(file, "utf8")).env.ANTHROPIC_AUTH_TOKEN === "fr_api_old"; await new Promise((f) => setTimeout(f, 100))) assert.ok(Date.now() < end, "the new key is written");
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).env.ANTHROPIC_AUTH_TOKEN, `fr_api_${"9".repeat(48)}`);
  assert.equal(made.length, 1);
  assert.equal(made[0].auth, "Bearer fr_api_signin");
  assert.deepEqual(made[0].body.projects, []);
  // Approved, and no key could be made: nobody watches it, so /status says it.
  refuse = true;
  await cli(["gateway", "login", "--hook"], { env, input: JSON.stringify({ command_name: "login" }) });
  const noted = path.join(home, "claude-code-login.json");
  for (const end = Date.now() + 30_000; !fs.existsSync(noted); await new Promise((f) => setTimeout(f, 100))) assert.ok(Date.now() < end, "the failure is kept");
  assert.match((await cli(["gateway", "status"], { env })).out, /Last \/login +did not finish, so the key is the one from before: .*may not make keys/);
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).env.ANTHROPIC_AUTH_TOKEN, `fr_api_${"9".repeat(48)}`);
  // One that began before the key now in place was written says nothing.
  fs.writeFileSync(noted, JSON.stringify({ at: 1, failed: "expired" }));
  assert.doesNotMatch((await cli(["gateway", "status"], { env })).out, /Last \/login/);
  // The settings cannot be written: the key made is ended, and it is said.
  refuse = false;
  fs.rmSync(noted);
  fs.writeFileSync(`${fs.realpathSync(file)}.foldrun-lock`, String(process.pid));
  await cli(["gateway", "login", "--hook"], { env, input: JSON.stringify({ command_name: "login" }) });
  for (const end = Date.now() + 30_000; !fs.existsSync(noted); await new Promise((f) => setTimeout(f, 100))) assert.ok(Date.now() < end, "kept too");
  assert.match(JSON.parse(fs.readFileSync(noted, "utf8")).failed, /could not be written/);
  assert.deepEqual(ended, ["g9"]);
  server.close();
  server.closeAllConnections();
});

test("/login: a CloudAgent computer on the front foldrun's API also has signs in at CloudAgent's own address", async () => {
  // A process each: whether CloudAgent's API answers is kept for the run.
  const at = (base: string, site: string, live: boolean) => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-login-brand-"));
    fs.writeFileSync(path.join(home, "brand-live.json"), JSON.stringify({ cloudagent: live ? { liveAt: Date.now() } : { notLiveAt: Date.now() } }));
    const code = `import(${JSON.stringify(new URL("../src/commands.mjs", import.meta.url).href)}).then(async (m) => { process.stdout.write(String(await m.signInAddress(${JSON.stringify(base)}))); process.exit(0); })`;
    return spawnSync(process.execPath, ["-e", code], { encoding: "utf8", env: { ...process.env, FOLDRUN_HOME: home, KODER_HOME: home, KODER_SITE: site, ANTHROPIC_BASE_URL: "" } }).stdout;
  };
  const front = "https://d3c69doqudkyqv.cloudfront.net";
  assert.equal(at(front, "cloudagent.ir", true), "https://api.cloudagent.ir");
  assert.equal(at(front, "cloudagent.ir", false), "https://api.foldrun.io", "not answering yet: foldrun's address, the same platform");
  assert.equal(at(front, "foldrun.io", true), "https://api.foldrun.io");
  assert.equal(at("https://api.foldrun.dev", "cloudagent.ir", true), "https://api.foldrun.dev", "dev stays dev");
  assert.equal(at("https://llm.example.com", "cloudagent.ir", true), "undefined", "not ours");
});

test("on Windows without Git Bash our hooks name PowerShell, and an earlier setup's are corrected", async () => {
  const { hookShell, withCommands, putPlugin } = await import("../src/claude-commands.mjs");
  const has = (...files: string[]) => (f: any) => files.includes(String(f));
  const mingit = { Path: "C:\\MinGit\\cmd", ProgramFiles: "C:\\Program Files" };
  assert.deepEqual(hookShell(mingit, "win32", has("C:\\MinGit\\cmd\\git.exe")), { shell: "powershell" });
  assert.deepEqual(hookShell(mingit, "win32", has("C:\\Program Files\\Git\\bin\\bash.exe")), {});
  assert.deepEqual(hookShell({ Path: "D:\\Git\\cmd\\" }, "win32", has("D:\\Git\\cmd\\git.exe", "D:\\Git\\bin\\bash.exe")), {});
  assert.deepEqual(hookShell(mingit, "linux", has()), {});
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hook-shell-"));
  const { CLAUDE_COMMANDS } = await import("../src/claude-commands.mjs");
  const put = (was: any, shell: any) => withCommands(was, dir, "koder gateway", "CloudAgent", true, CLAUDE_COMMANDS, shell).settings;
  const old = put({}, {});
  assert.equal(old.hooks.UserPromptExpansion[0].hooks[0].shell, undefined);
  const now = put(old, { shell: "powershell" }).hooks.UserPromptExpansion;
  assert.equal(now.length, old.hooks.UserPromptExpansion.length);
  assert.ok(now.every((g: any) => g.hooks.length === 1 && g.hooks[0].shell === "powershell"));
  putPlugin({}, dir, "koder gateway", "CloudAgent", CLAUDE_COMMANDS, { shell: "powershell" });
  const plugin = JSON.parse(fs.readFileSync(path.join(dir, "koder-plugin", "cloudagent", "hooks", "hooks.json"), "utf8"));
  assert.ok(plugin.hooks.UserPromptExpansion.every((g: any) => g.hooks[0].shell === "powershell"));
});
