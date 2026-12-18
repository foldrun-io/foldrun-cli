// `foldrun keys create --gateway` and `keys ls` for a gateway key (10 Nov
// 2026): a coding agent's key (Claude Code), against a fake platform.
//
//   node --test tests/cli-gateway.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { API_VERSION } from "../src/commands.mjs";
import { serve, at, cli, raw, failing } from "./fake-platform.ts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// The status line's command depends on which koder is on PATH (commands.mjs statusLineCommand): this
// package's own, first, so the suite does not depend on what this computer has installed (Codex).
{
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "gw-path-"));
  fs.symlinkSync(path.join(import.meta.dirname, "..", "bin", "koder.mjs"), path.join(bin, "koder"));
  process.env.PATH = [bin, path.dirname(process.execPath), "/usr/bin", "/bin"].join(path.delimiter);
}

test("keys create --gateway posts { purpose: gateway, credential: account, capUsd, dailyUsd } and prints the key once, with the Claude Code lines", async () => {
  const s = await serve({
    "POST /v1/keys": () => ({ ok: true, key: "mda_gwsecret", id: "g1", prefix: "mda_gwsecre", purpose: "gateway", credential: "account", walletUsd: null, capUsd: 20, dailyUsd: 5, expiresAt: "2027-02-08T00:00:00Z", gatewayUrl: "https://gateway.example.test" }),
  });
  const r = await at(s.url, "keys", "create", "laptop", "--gateway", "--cap", "20", "--daily", "5");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(s.seen[0].body), { label: "laptop", purpose: "gateway", credential: "account", capUsd: 20, dailyUsd: 5, expires: "90d" });
  assert.match(r.out, /✓ laptop\s+g1\s+gateway · Claude Code · your plan, then your organization's terms · \$0\.00 of \$20\.00 · \$0\.00 of \$5\.00 today/);
  assert.equal(r.out.split("mda_gwsecret").length - 1, 1, "the key is printed once");
  assert.match(r.out, /export ANTHROPIC_BASE_URL=https:\/\/gateway\.example\.test/);
  assert.match(r.out, /export ANTHROPIC_AUTH_TOKEN=<key>/, "the auth token: an API key makes Claude Code ask, with No preselected");
  assert.doesNotMatch(r.out, /ANTHROPIC_API_KEY/);
  assert.match(r.out, /"statusLine": \{ "type": "command", "command": "koder gateway status-line" \}/);
  assert.match(r.out, /opens the gateway only/);
});

test("keys create --gateway refuses, before any request, a bad limit or a role; no limit is the plan's key", async () => {
  const s = await serve({ "POST /v1/keys": () => ({ ok: true }) });
  const bad = await at(s.url, "keys", "create", "x", "--gateway", "--cap", "-3");
  const role = await at(s.url, "keys", "create", "x", "--gateway", "--cap", "5", "--role", "admin");
  const both = await at(s.url, "keys", "create", "x", "--gateway", "--a2a", "--cap", "5");
  const bare = await at(s.url, "keys", "create", "x", "--gateway", "--daily", "5", "--expires");
  s.close();
  for (const r of [bad, role, both, bare]) assert.equal(r.code, 1, r.out);
  assert.match(bare.out, /--expires needs a span/, "a bare --expires is not read as 90 days (Codex review)");
  assert.match(bad.out, /--cap takes a number of dollars/);
  assert.equal(s.seen.length, 0, "refused before any request");
  // No limit (28 Nov 2026): a plan-first key, no amounts sent — the platform's billing decides.
  const p = await serve({ "POST /v1/keys": () => ({ ok: true, key: "fr_gw_plan", id: "g1", purpose: "gateway", credential: "account", walletUsd: null, capUsd: null, dailyUsd: null, gatewayUrl: "https://gw.example.test" }) });
  const plain = await at(p.url, "keys", "create", "x", "--gateway");
  p.close();
  assert.equal(plain.code, 0, plain.out);
  assert.deepEqual(JSON.parse(p.seen[0].body), { label: "x", purpose: "gateway", credential: "account", expires: "90d" });
  assert.match(plain.out, /your plan, then your organization's terms/);
  assert.match(role.out, /not --role/);
  assert.match(both.out, /--a2a or --gateway, not both/);
  assert.equal(s.seen.length, 0);
});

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
  assert.match(r.out, /gateway · Claude Code · \$3\.42 of \$20\.00 · \$1\.27 of \$5\.00 today/);
  assert.doesNotMatch(r.out, /all (?:projects|workspaces)/, "no all-projects scope is shown");
});

test("--gateway is a switch: a word after it is not swallowed as its value", async () => {
  const s = await serve({ "POST /v1/keys": () => ({ ok: true, key: "mda_x", id: "g2", purpose: "gateway", credential: "account", walletUsd: null, capUsd: 5, dailyUsd: null, gatewayUrl: null }) });
  const r = await at(s.url, "keys", "create", "--gateway", "laptop", "--cap", "5");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.equal(JSON.parse(s.seen[0].body).label, "laptop");
  assert.match(r.out, /not set on this platform yet/, "no gateway URL yet: said so");
});

test("one kind of key (2 Dec 2026): --login and --plan are deprecated, change nothing and say so; a key with limits is the one kind too; keys ls still names an older login key", async () => {
  const s = await serve({
    "POST /v1/keys": (body: string) => {
      const b = JSON.parse(body);
      return { ok: true, key: "fr_gw_one", id: "g3", purpose: "gateway", credential: "account", walletUsd: null, capUsd: b.capUsd ?? null, dailyUsd: null, gatewayUrl: "https://gateway.example.test" };
    },
    "/v1/keys": () => ({ keys: [{ id: "g9", prefix: "mda_login123", label: "old", role: "viewer", workspaces: null, purpose: "gateway", gateway: { capUsd: null, dailyUsd: null, credential: "login" }, createdAt: "2026-11-10T00:00:00Z", revokedAt: null, expiresAt: null, lastUsedAt: null }], gatewayUrl: null }),
  });
  const r = await at(s.url, "keys", "create", "mine", "--gateway", "--login", "--plan", "max");
  const capped = await at(s.url, "keys", "create", "partner", "--gateway", "--cap", "5");
  const odd = await at(s.url, "keys", "create", "big", "--gateway", "--login", "--plan", "ultra");
  const planAlone = await at(s.url, "keys", "create", "p", "--gateway", "--plan", "max");
  const loginCap = await at(s.url, "keys", "create", "lc", "--gateway", "--login", "--cap", "5");
  const held = await at(s.url, "keys", "create", "cust", "--gateway", "--require-customer", "--cap", "5");
  const ls = await at(s.url, "keys", "ls");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(s.seen[0].body), { label: "mine", purpose: "gateway", credential: "account", expires: "90d" }, "no login credential, no plan sent");
  assert.match(r.out, /--login and --plan are deprecated and changed nothing/);
  assert.match(r.out, /your plan, then your organization's terms/);
  assert.equal(capped.code, 0, capped.out);
  assert.deepEqual(JSON.parse(s.seen[1].body), { label: "partner", purpose: "gateway", credential: "account", capUsd: 5, expires: "90d" });
  assert.equal(odd.code, 1);
  assert.match(odd.out, /--plan is pro or max/);
  assert.match(capped.out, /bind only calls that name an end customer/, "a subscriber's own key does not hold a cap: said before it is made");
  assert.equal(planAlone.code, 0, planAlone.out);
  assert.deepEqual(JSON.parse(s.seen[2].body), { label: "p", purpose: "gateway", credential: "account", expires: "90d" });
  assert.match(planAlone.out, /--plan is deprecated and changed nothing/);
  assert.equal(loginCap.code, 0, loginCap.out);
  assert.deepEqual(JSON.parse(s.seen[3].body), { label: "lc", purpose: "gateway", credential: "account", capUsd: 5, expires: "90d" }, "the cap is kept, --login dropped");
  assert.match(loginCap.out, /--login is deprecated and changed nothing/);
  assert.equal(held.code, 0, held.out);
  assert.deepEqual(JSON.parse(s.seen[4].body), { label: "cust", purpose: "gateway", credential: "account", requireCustomer: true, capUsd: 5, expires: "90d" });
  assert.doesNotMatch(held.out, /bind only calls that name an end customer/);
  assert.equal(s.seen.filter((x) => x.method === "POST").length, 5, "the odd --plan was refused before any request");
  assert.match(ls.out, /gateway · Claude Code · pro plan · not billed per call/, "an older login key is still described");
});

test("keys set changes the tiers named, keeps the rest, and clears with - or --clear", async () => {
  const s = await serve({
    "/v1/keys": () => ({ keys: [{ id: "g5", prefix: "mda_g5", label: "laptop", role: "viewer", workspaces: null, purpose: "gateway", gateway: { capUsd: 5, dailyUsd: null, models: { haiku: "deepseek/deepseek-v4" } }, createdAt: "2026-11-10T00:00:00Z", revokedAt: null }], gatewayUrl: null }),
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

test("keys --help names --gateway", async () => {
  const k = await cli(["keys", "--help"]);
  assert.match(k.out, /--gateway/);
});

// `--claude-code` (11 Nov 2026): the key goes straight into Claude Code's
// user settings, so nothing is copied by hand. CLAUDE_CONFIG_DIR points the
// CLI at a temporary folder here.

const gw = () => ({ "POST /v1/keys": () => ({ ok: true, key: "fr_gw_cc_secret", id: "g9", purpose: "gateway", credential: "account", walletUsd: null, capUsd: 20, dailyUsd: null, gatewayUrl: "https://gateway.example.test" }) });
const inDir = (url: string, dir: string, ...args: string[]) => cli([...args, "--url", url, "--token", "k"], { env: { CLAUDE_CONFIG_DIR: dir } });

test("keys create --gateway --claude-code writes the URL and key into a new Claude Code settings file, readable only by you", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  const s = await serve(gw());
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cc-home-"));
  const r = await cli(["keys", "create", "laptop", "--gateway", "--cap", "20", "--claude-code", "--url", s.url, "--token", "k"], { env: { CLAUDE_CONFIG_DIR: dir, FOLDRUN_HOME: home } });
  s.close();
  assert.equal(r.code, 0, r.out);
  const file = path.join(dir, "settings.json");
  // FOL-402: what was written is recorded, so a later move of the address knows it is ours — never the key itself.
  const record = JSON.parse(fs.readFileSync(path.join(home, "claude-code.json"), "utf8"));
  assert.equal(record.settings, path.resolve(file));
  assert.equal(record.baseUrl, "https://gateway.example.test");
  assert.doesNotMatch(JSON.stringify(record), /fr_gw_cc_secret/);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { env: { ANTHROPIC_BASE_URL: "https://gateway.example.test", ANTHROPIC_AUTH_TOKEN: "fr_gw_cc_secret" }, statusLine: { type: "command", command: "koder gateway status-line", refreshInterval: 60 } });
  assert.match(r.out, /statusLine: koder gateway status-line/);
  if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.match(r.out, /Claude Code now runs on it/);
  assert.doesNotMatch(r.out, /export ANTHROPIC_API_KEY/, "no lines to copy when the file was written");
  assert.equal(fs.existsSync(`${file}.before-foldrun`), false, "no backup of a file that was not there");
});

test("--claude-code keeps every other setting, drops a competing ANTHROPIC_API_KEY, and keeps the old file", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  const file = path.join(dir, "settings.json");
  const before = JSON.stringify({ model: "opus", permissions: { allow: ["Bash(ls)"] }, env: { FOO: "1", ANTHROPIC_API_KEY: "sk-old", ANTHROPIC_BASE_URL: "https://old.example" } }, null, 2);
  fs.writeFileSync(file, before);
  const s = await serve(gw());
  const r = await inDir(s.url, dir, "keys", "create", "laptop", "--gateway", "--cap", "20", "--claude-code");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), {
    model: "opus",
    permissions: { allow: ["Bash(ls)"] },
    env: { FOO: "1", ANTHROPIC_BASE_URL: "https://gateway.example.test", ANTHROPIC_AUTH_TOKEN: "fr_gw_cc_secret" },
    statusLine: { type: "command", command: "koder gateway status-line", refreshInterval: 60 },
  });
  assert.equal(fs.readFileSync(`${file}.before-foldrun`, "utf8"), before);
  assert.match(r.out, /removed from that env block: ANTHROPIC_API_KEY/);
});

test("--claude-code moves the status line written before (foldrun gateway status-line) to koder's, keeping the rest of it", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  const file = path.join(dir, "settings.json");
  fs.writeFileSync(file, JSON.stringify({ statusLine: { type: "command", command: "foldrun gateway status-line", refreshInterval: 30, padding: 1 } }));
  const s = await serve(gw());
  const r = await inDir(s.url, dir, "keys", "create", "laptop", "--gateway", "--cap", "20", "--claude-code");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")).statusLine, { type: "command", command: "koder gateway status-line", refreshInterval: 30, padding: 1 });
  // Someone else's status line is theirs: untouched.
  fs.writeFileSync(file, JSON.stringify({ statusLine: { type: "command", command: "my-line" } }));
  const s2 = await serve(gw());
  const r2 = await inDir(s2.url, dir, "keys", "create", "laptop", "--gateway", "--cap", "20", "--claude-code");
  s2.close();
  assert.equal(r2.code, 0, r2.out);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")).statusLine, { type: "command", command: "my-line" });
});

test("--claude-code refuses a settings file it cannot safely rewrite, before any key is made", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  const file = path.join(dir, "settings.json");
  fs.writeFileSync(file, "{ not json");
  const s = await serve(gw());
  const broken = await inDir(s.url, dir, "keys", "create", "laptop", "--gateway", "--cap", "20", "--claude-code");
  fs.writeFileSync(file, JSON.stringify({ env: ["x"] }));
  const badEnv = await inDir(s.url, dir, "keys", "create", "laptop", "--gateway", "--cap", "20", "--claude-code");
  const noGateway = await inDir(s.url, dir, "keys", "create", "laptop", "--claude-code");
  const a2a = await inDir(s.url, dir, "keys", "create", "bot", "--a2a", "--to", "ws", "--flows", "f", "--claude-code");
  s.close();
  for (const r of [broken, badEnv, noGateway, a2a]) assert.equal(r.code, 1, r.out);
  assert.match(a2a.out, /--claude-code goes with --gateway/, "an A2A key is not made with it (Codex review)");
  assert.match(broken.out, /not valid JSON.*no key was made/);
  assert.match(badEnv.out, /"env" that is not an object/);
  assert.match(noGateway.out, /--claude-code goes with --gateway/);
  assert.equal(s.seen.length, 0, "nothing was minted");
  assert.equal(fs.readFileSync(file, "utf8"), JSON.stringify({ env: ["x"] }), "the file is untouched");
});

test("--claude-code on a platform with no gateway URL writes nothing and says so", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  const s = await serve({ "POST /v1/keys": () => ({ ok: true, key: "fr_gw_x", id: "g8", purpose: "gateway", credential: "account", walletUsd: null, capUsd: 5, dailyUsd: null, gatewayUrl: null }) });
  const r = await inDir(s.url, dir, "keys", "create", "laptop", "--gateway", "--cap", "5", "--claude-code");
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
  const r = await inDir(s.url, dir, "keys", "create", "laptop", "--gateway", "--cap", "20", "--claude-code");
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
    return { ok: true, key: "fr_gw_cc_secret", id: "g9", purpose: "gateway", credential: "account", walletUsd: null, capUsd: 20, dailyUsd: null, gatewayUrl: "https://gateway.example.test" };
  } });
  const r = await inDir(s.url, dir, "keys", "create", "laptop", "--gateway", "--cap", "20", "--claude-code");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { model: "sonnet", theme: "dark", env: { ANTHROPIC_BASE_URL: "https://gateway.example.test", ANTHROPIC_AUTH_TOKEN: "fr_gw_cc_secret" }, statusLine: { type: "command", command: "koder gateway status-line", refreshInterval: 60 } });
});

test("--claude-code: a file broken after the key is made is left alone, and the lines to copy are printed", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
  const file = path.join(dir, "settings.json");
  fs.writeFileSync(file, "{}");
  const s = await serve({ "POST /v1/keys": () => {
    fs.writeFileSync(file, "{ broken");
    return { ok: true, key: "fr_gw_cc_secret", id: "g9", purpose: "gateway", credential: "account", walletUsd: null, capUsd: 20, dailyUsd: null, gatewayUrl: "https://gateway.example.test" };
  } });
  const r = await inDir(s.url, dir, "keys", "create", "laptop", "--gateway", "--cap", "20", "--claude-code");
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
  const r = await inDir(s.url, dir, "keys", "create", "laptop", "--gateway", "--cap", "20", "--claude-code");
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

test("keys create --gateway --organization posts credential account with its wallet budget and says plan first", async () => {
  const s = await serve({
    "POST /v1/keys": (body: string) => {
      const b = JSON.parse(body);
      return { ok: true, key: "fr_gw_acct", id: "a1", purpose: "gateway", credential: "account", walletUsd: b.walletUsd, capUsd: null, dailyUsd: 50, gatewayUrl: "https://gateway.example.test" };
    },
  });
  const withWallet = await at(s.url, "keys", "create", "laptop", "--gateway", "--organization", "--daily", "50", "--wallet", "15");
  const planOnly = await at(s.url, "keys", "create", "desk", "--gateway", "--organization", "--daily", "50");
  s.close();
  assert.equal(withWallet.code, 0, withWallet.out);
  assert.deepEqual(JSON.parse(s.seen[0].body), { label: "laptop", purpose: "gateway", credential: "account", walletUsd: 15, dailyUsd: 50, expires: "90d" });
  assert.match(withWallet.out, /plan first · credits \$0\.00 of \$15\.00/);
  assert.equal(JSON.parse(s.seen[1].body).walletUsd, undefined, "no --wallet: no amount sent — the platform's billing decides (28 Nov 2026)");
  assert.match(planOnly.out, /your plan, then your organization's terms/);
});

test("--wallet needs no --account any more (one kind of key); a bad --wallet is refused before any request", async () => {
  const s = await serve({ "POST /v1/keys": (body: string) => ({ ok: true, key: "fr_gw_w", id: "w1", purpose: "gateway", credential: "account", walletUsd: JSON.parse(body).walletUsd, capUsd: null, dailyUsd: 5, gatewayUrl: "https://gateway.example.test" }) });
  const bad = await at(s.url, "keys", "create", "x", "--gateway", "--organization", "--daily", "5", "--wallet", "-1");
  assert.equal(bad.code, 1, bad.out);
  assert.match(bad.out, /--wallet is a number of dollars from 0/);
  assert.equal(s.seen.length, 0);
  const lone = await at(s.url, "keys", "create", "x", "--gateway", "--daily", "5", "--wallet", "3");
  s.close();
  assert.equal(lone.code, 0, lone.out);
  assert.deepEqual(JSON.parse(s.seen[0].body), { label: "x", purpose: "gateway", credential: "account", walletUsd: 3, dailyUsd: 5, expires: "90d" });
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

test("--account or --wallet without --gateway, and keys set --wallet with another change, are refused before any request", async () => {
  const s = await serve({ "POST /v1/keys": () => ({ ok: true }), "PATCH /v1/keys/a1": () => ({ ok: true }) });
  const noGw = await at(s.url, "keys", "create", "x", "--organization");
  const walletOnly = await at(s.url, "keys", "create", "x", "--wallet", "3");
  const both = await at(s.url, "keys", "set", "a1", "--customer", "required", "--wallet", "0");
  s.close();
  for (const r of [noGw, walletOnly, both]) assert.equal(r.code, 1, r.out);
  assert.match(noGw.out, /add --gateway/);
  assert.match(both.out, /set the wallet budget on its own/);
  assert.equal(s.seen.length, 0);
});

test("keys create --gateway --account on a platform that ignores the kind: the key it made is revoked and never shown", async () => {
  const s = await serve({
    "POST /v1/keys": () => ({ ok: true, key: "fr_gw_plain", id: "p1", purpose: "gateway", capUsd: null, dailyUsd: 50, gatewayUrl: "https://gateway.example.test" }),
    "DELETE /v1/keys": () => ({ ok: true }),
  });
  const r = await at(s.url, "keys", "create", "x", "--gateway", "--organization", "--daily", "50", "--wallet", "5");
  s.close();
  assert.equal(r.code, 1, r.out);
  assert.doesNotMatch(r.out, /fr_gw_plain/, "the key is never printed");
  assert.match(r.out, /does not make plan-first keys at those limits/);
  const del = s.seen.find((x) => x.method === "DELETE");
  assert.deepEqual(JSON.parse(del!.body), { id: "p1" });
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
  assert.match(mixed.out, /goes on an API key/);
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
    assert.equal((await call()).code, 1);
    assert.equal(fs.readFileSync(out, "utf8"), "original");
    assert.deepEqual(fs.readdirSync(dir), ["out.jsonl"]);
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
