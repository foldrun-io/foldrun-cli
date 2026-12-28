// The name koder, retired 28 Dec 2026 (owner: "we can retire koder and use cloudagent"): what the CLI wrote under it
// into Claude Code's and Claude Desktop's settings gets the new command, and nothing else there moves.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { cloudagentManifest } from "../scripts/brand-package.mjs";

const ROOT = path.join(import.meta.dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const WIN = process.platform === "win32";
const unix = { skip: WIN };
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "old-name-")));

/** A prefix with the cloudagent package and a foldrun one from before the split, their commands on PATH. */
function computer(o: { command?: boolean } = {}) {
  const home = tmp(), modules = path.join(home, "p", "lib", "node_modules"), bin = path.join(home, "p", "bin");
  for (const name of ["cloudagent", "foldrun"]) {
    const dir = path.join(modules, name);
    for (const d of ["bin", "src"]) fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
    fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(dir, "node_modules"));
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(name === "cloudagent" ? cloudagentManifest(pkg) : { ...pkg, version: "87.0.1" }));
  }
  fs.mkdirSync(bin, { recursive: true });
  if (o.command !== false) fs.symlinkSync("../lib/node_modules/cloudagent/bin/cloudagent.mjs", path.join(bin, "cloudagent"));
  fs.symlinkSync("../lib/node_modules/cloudagent/bin/koder.mjs", path.join(bin, "koder"));
  const root = path.join(modules, "cloudagent");
  const env = { PATH: [bin, path.dirname(process.execPath), "/usr/bin", "/bin"].join(path.delimiter), HOME: home, TMPDIR: os.tmpdir(), FOLDRUN_HOME: path.join(home, ".foldrun"), FOLDRUN_NO_AUTO_UPDATE: "1", NO_COLOR: "1" };
  const at = (p: string) => path.join(home, p);
  const put = (p: string, j: unknown, indent: string | number = 2) => {
    fs.mkdirSync(path.dirname(at(p)), { recursive: true });
    fs.writeFileSync(at(p), typeof j === "string" ? j : JSON.stringify(j, null, indent) + "\n", { mode: 0o600 });
  };
  const get = (p: string) => JSON.parse(fs.readFileSync(at(p), "utf8"));
  const rename = (more: Record<string, string> = {}) => {
    const r = spawnSync(process.execPath, ["--input-type=module", "-e", `const m = await import(${JSON.stringify(path.join(root, "src/old-name.mjs"))}); console.log(JSON.stringify(m.renameOldEntries({ root: ${JSON.stringify(root)} })))`], { encoding: "utf8", env: { ...env, ...more } });
    assert.equal(r.status, 0, r.stderr);
    return (JSON.parse(r.stdout) as string[]).map((f) => path.relative(home, f)).sort();
  };
  const start = (cmd: string, args: string[], more: Record<string, string> = {}) => spawnSync(path.join(bin, cmd), args, { encoding: "utf8", input: "", cwd: home, env: { ...env, ...more } });
  return { home, bin, modules, root, env, at, put, get, rename, start, gone: () => fs.rmSync(home, { recursive: true, force: true }) };
}
const backups = (dir: string) => fs.readdirSync(dir).filter((f) => f.includes(".before-cloudagent"));
const DESKTOP = process.platform === "darwin" ? "Library/Application Support" : ".config";

test("Claude Code: our status line, hooks and tool servers say cloudagent; a person's own stay; the file is kept beside it", unix, () => {
  const c = computer();
  try {
    const settings = {
      env: { ANTHROPIC_BASE_URL: "https://api.cloudagent.ir", MINE: "koder" },
      statusLine: { type: "command", command: "koder gateway status-line", padding: 0 },
      hooks: {
        SessionStart: [{ hooks: [{ type: "command", command: "koder gateway usage --hook", timeout: 5 }, { type: "command", command: "koder gateway usage --hook | tee /tmp/x" }] }],
        Stop: [{ matcher: "", hooks: [{ type: "command", command: "~/bin/koder-notify" }, { type: "command", command: "npm test && koder deploy" }] }],
      },
      permissions: { deny: ["mcp__koder__*"] },
    };
    c.put(".claude/settings.json", settings, "\t");
    const servers = {
      koder: { type: "stdio", command: "koder", args: ["mcp", "--url", "https://api.cloudagent.ir"], env: {} },
      "cloud-browser": { type: "stdio", command: path.join(c.bin, "koder"), args: ["mcp", "--web"] },
      "koder-browser": { command: "node", args: [path.join(c.modules, "foldrun/bin/koder.mjs"), "browser", "mcp"] },
      web: { command: "cmd", args: ["/c", "koder", "mcp", "--web", "--url", "https://api.cloudagent.ir"] },
      // A person's: another name, another word, a variable, a program of theirs.
      mine: { command: "koder", args: ["mcp"] },
      cloudagent: { command: "koder", args: ["mcp", "--profile", "work"] },
    };
    const own = { koder: { command: "koder", args: ["mcp"], env: { KODER_TOKEN: "x" } } };
    c.put(".claude.json", { numStartups: 3, mcpServers: servers, projects: { "/work/a": { mcpServers: { koder: { command: "koder", args: ["mcp"] } }, history: ["koder"] }, "/work/b": { mcpServers: own } } });
    const was = fs.readFileSync(c.at(".claude/settings.json"), "utf8");
    assert.deepEqual(c.rename(), [".claude.json", ".claude/settings.json"]);
    const s = c.get(".claude/settings.json");
    assert.equal(s.statusLine.command, "cloudagent gateway status-line");
    assert.equal(s.hooks.SessionStart[0].hooks[0].command, "cloudagent gateway usage --hook");
    assert.equal(s.hooks.SessionStart[0].hooks[0].timeout, 5);
    assert.equal(s.hooks.SessionStart[0].hooks[1].command, "koder gateway usage --hook | tee /tmp/x");
    assert.deepEqual([s.hooks.Stop, s.permissions, s.env], [settings.hooks.Stop, settings.permissions, settings.env]);
    assert.match(fs.readFileSync(c.at(".claude/settings.json"), "utf8"), /^\{\n\t"env"/, "its own indent");
    assert.equal(fs.readFileSync(c.at(".claude/settings.json.before-cloudagent"), "utf8"), was);
    assert.equal(fs.statSync(c.at(".claude/settings.json.before-cloudagent")).mode & 0o777, 0o600);
    const j = c.get(".claude.json");
    assert.deepEqual(j.mcpServers.koder, { ...servers.koder, command: "cloudagent" }, "its name stays: permissions hold it");
    assert.equal(j.mcpServers["cloud-browser"].command, path.join(c.bin, "cloudagent"));
    assert.equal(j.mcpServers["koder-browser"].args[0], path.join(c.modules, "cloudagent/bin/cloudagent.mjs"));
    assert.deepEqual(j.mcpServers.web.args, ["/c", "cloudagent", "mcp", "--web", "--url", "https://api.cloudagent.ir"]);
    assert.deepEqual([j.mcpServers.mine, j.mcpServers.cloudagent, j.projects["/work/b"].mcpServers], [servers.mine, servers.cloudagent, own]);
    assert.deepEqual(j.projects["/work/a"], { mcpServers: { koder: { command: "cloudagent", args: ["mcp"] } }, history: ["koder"] });
    // Again: nothing to do, no second copy.
    assert.deepEqual(c.rename(), []);
    assert.deepEqual(backups(c.at(".claude")).length + backups(c.home).length, 2);
    assert.ok(!fs.existsSync(c.at(".claude.json.lock")));
  } finally {
    c.gone();
  }
});

test("Claude Desktop: the servers a person added and an imported configuration, as a list or as text", unix, () => {
  const c = computer();
  try {
    const old = path.join(c.modules, "foldrun/bin/koder.mjs"), now = path.join(c.modules, "cloudagent/bin/cloudagent.mjs");
    const list = [
      { name: "cloudagent", transport: "stdio", command: process.execPath, args: [old, "mcp", "--url", "https://api.cloudagent.ir"], toolPolicy: { file_read: "allow" } },
      { name: "web", transport: "stdio", command: process.execPath, args: [old, "mcp", "--web", "--url", "https://api.cloudagent.ir"] },
      { name: "cloudagent", transport: "stdio", command: process.execPath, args: ["/elsewhere/node_modules/foldrun/bin/koder.mjs", "mcp"] },
      { name: "cloudhost", transport: "http", url: "https://mcp.cloudhost.ir" },
    ];
    c.put(`${DESKTOP}/Claude/claude_desktop_config.json`, { mcpServers: { koder: { command: "koder", args: ["mcp"] } }, preferences: { a: 1 } });
    c.put(`${DESKTOP}/Claude-3p/configLibrary/a.json`, { inferenceProvider: "gateway", managedMcpServers: list });
    c.put(`${DESKTOP}/Claude-3p/configLibrary/b.json`, { managedMcpServers: JSON.stringify(list) });
    c.put(`${DESKTOP}/Claude-3p/configLibrary/c.json`, { managedMcpServers: "koder, not JSON" });
    assert.equal(c.rename().length, 3);
    assert.deepEqual(c.get(`${DESKTOP}/Claude/claude_desktop_config.json`), { mcpServers: { koder: { command: "cloudagent", args: ["mcp"] } }, preferences: { a: 1 } });
    const want = [{ ...list[0], args: [now, ...list[0]!.args!.slice(1)] }, { ...list[1], args: [now, ...list[1]!.args!.slice(1)] }, list[2], list[3]];
    assert.deepEqual(c.get(`${DESKTOP}/Claude-3p/configLibrary/a.json`).managedMcpServers, want);
    assert.deepEqual(JSON.parse(c.get(`${DESKTOP}/Claude-3p/configLibrary/b.json`).managedMcpServers), want);
    assert.equal(backups(c.at(`${DESKTOP}/Claude-3p/configLibrary`)).length, 2);
  } finally {
    c.gone();
  }
});

test("what is in doubt stays: not JSON, being written, no cloudagent command, agent files turned off", unix, () => {
  const line = { statusLine: { type: "command", command: "koder gateway status-line" } };
  const servers = { mcpServers: { koder: { command: "koder", args: ["mcp"] } } };
  const c = computer();
  try {
    c.put(".claude/settings.json", "{ // koder gateway status-line\n");
    c.put(".claude.json", servers);
    fs.mkdirSync(c.at(".claude.json.lock"));
    assert.deepEqual(c.rename(), []);
    assert.equal(fs.readFileSync(c.at(".claude/settings.json"), "utf8"), "{ // koder gateway status-line\n");
    assert.deepEqual([c.get(".claude.json"), backups(c.home), backups(c.at(".claude"))], [servers, [], []]);
    assert.ok(fs.existsSync(c.at(".claude.json.lock")), "Claude Code's own");
    fs.rmdirSync(c.at(".claude.json.lock"));
    c.put(".claude/settings.json", line);
    assert.deepEqual(c.rename({ FOLDRUN_NO_AGENT_FILES: "1" }), []);
    // Another program called cloudagent comes first on PATH.
    fs.mkdirSync(c.at("first"));
    fs.writeFileSync(c.at("first/cloudagent"), "#!/bin/sh\n", { mode: 0o755 });
    assert.deepEqual(c.rename({ PATH: [c.at("first"), c.env.PATH].join(path.delimiter) }), []);
    assert.deepEqual(c.get(".claude/settings.json"), line);
  } finally {
    c.gone();
  }
  const none = computer({ command: false });
  try {
    none.put(".claude/settings.json", line);
    none.put(".claude.json", { mcpServers: { koder: { command: path.join(none.bin, "koder"), args: ["mcp"] } } });
    assert.deepEqual(none.rename(), []);
  } finally {
    none.gone();
  }
});

test("a start does it once a version and once a day, never in CI; an old koder command is silent to programs", unix, () => {
  const c = computer();
  try {
    const old = () => c.put(".claude.json", { mcpServers: { koder: { command: "koder", args: ["mcp"] } } });
    const now = () => c.get(".claude.json").mcpServers.koder.command;
    old();
    c.start("cloudagent", ["whoami"], { CI: "1" });
    assert.equal(now(), "koder");
    // The old command itself, as Claude Code's status line and an MCP entry start it.
    const r = c.start("koder", ["whoami"], { CI: "" });
    assert.equal(now(), "cloudagent");
    assert.doesNotMatch(r.stdout + r.stderr, /koder/);
    old();
    c.start("cloudagent", ["whoami"], { CI: "" });
    assert.equal(now(), "koder", "not at every start");
    const file = c.at(".foldrun/old-name.cloudagent.json");
    assert.ok(fs.existsSync(file));
    fs.writeFileSync(file, JSON.stringify({ version: "1.0.0", at: Date.now() }));
    c.start("cloudagent", ["whoami"], { CI: "" });
    assert.equal(now(), "cloudagent", "a new version looks again");
  } finally {
    c.gone();
  }
});

test("koder typed by a person says the new name once a day, on stderr; mcp, hooks, status lines, pipes and CI hear nothing", unix, () => {
  const c = computer();
  try {
    const say = (args: string[], o: { tty?: boolean; env?: Record<string, string>; now?: number; entry?: string } = {}) => {
      const r = spawnSync(process.execPath, ["--input-type=module", "-e", `${o.entry === "cloudagent" ? 'globalThis[Symbol.for("cloudagent.typed")] = true;' : ""} globalThis[Symbol.for("foldrun.entry")] = "koder"; const m = await import(${JSON.stringify(path.join(c.root, "src/move.mjs"))}); console.log(m.sayRenamed(${JSON.stringify(args)}, { ...process.env, CI: "", ...${JSON.stringify(o.env ?? {})} }, ${o.tty !== false}, ${o.now ?? 1e12}))`], { encoding: "utf8", env: c.env });
      return [r.stdout.trim(), r.stderr];
    };
    for (const args of [["mcp"], ["mcp", "--web"], ["browser", "mcp"], ["gateway", "status-line"], ["gateway", "usage", "--hook"], ["runs", "--json"]]) assert.deepEqual(say(args), ["false", ""], args.join(" "));
    assert.deepEqual(say([], { tty: false }), ["false", ""]);
    assert.deepEqual(say([], { env: { CI: "true" } }), ["false", ""]);
    assert.deepEqual(say([], { entry: "cloudagent" }), ["false", ""]);
    const [did, text] = say(["whoami"]);
    assert.equal(did, "true");
    assert.match(text!, /the command is now cloudagent/);
    assert.deepEqual(say([], { now: 1e12 + 3600_000 }), ["false", ""]);
    assert.equal(say([], { now: 1e12 + 25 * 3600_000 })[0], "true");
    // The MCP server under the old command answers with its protocol and nothing else.
    const ask = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } }) + "\n";
    const r = spawnSync(path.join(c.bin, "koder"), ["mcp", "--url", "http://127.0.0.1:9"], { encoding: "utf8", input: ask, cwd: c.home, env: { ...c.env, CLOUDAGENT_TOKEN: "fr_api_" + "0".repeat(48) }, timeout: 60_000 });
    for (const line of r.stdout.split("\n").filter(Boolean)) assert.equal(JSON.parse(line).jsonrpc, "2.0");
    assert.doesNotMatch(r.stderr, /command is now/);
  } finally {
    c.gone();
  }
});

test("foldrun's own computer: what koder wrote becomes foldrun, by foldrun, at its start; a CloudAgent one is left to cloudagent", unix, () => {
  const c = computer();
  try {
    const line = { statusLine: { type: "command", command: "koder gateway status-line" }, hooks: { SessionStart: [{ hooks: [{ type: "command", command: "koder gateway usage --hook" }] }] } };
    const servers = { mcpServers: { koder: { command: "koder", args: ["mcp"] }, web: { command: "node", args: [path.join(c.modules, "foldrun/bin/koder.mjs"), "mcp", "--web"] } } };
    const fresh = () => { c.put(".claude/settings.json", line); c.put(".claude.json", servers); fs.rmSync(c.at(".foldrun"), { recursive: true, force: true }); };
    fs.symlinkSync("../lib/node_modules/foldrun/bin/foldrun.mjs", path.join(c.bin, "foldrun"));
    fs.chmodSync(path.join(c.modules, "foldrun/bin/foldrun.mjs"), 0o755);
    const start = () => c.start("foldrun", ["whoami"], { CI: "" });
    // The cloudagent package is beside it: its entries, not foldrun's.
    fresh();
    start();
    assert.deepEqual([c.get(".claude/settings.json"), c.get(".claude.json")], [line, servers]);
    // Alone, on a computer whose site is CloudAgent's (its koder is still there): left alone too.
    fs.rmSync(path.join(c.modules, "cloudagent"), { recursive: true });
    fs.rmSync(path.join(c.bin, "cloudagent"));
    fresh();
    c.put(".foldrun/site.json", { site: "cloudagent.ir", by: "installer" });
    start();
    assert.deepEqual(c.get(".claude/settings.json"), line);
    fresh();
    start();
    const s = c.get(".claude/settings.json"), m = c.get(".claude.json").mcpServers;
    assert.deepEqual([s.statusLine.command, s.hooks.SessionStart[0].hooks[0].command, m.koder.command], ["foldrun gateway status-line", "foldrun gateway usage --hook", "foldrun"]);
    assert.equal(m.web.args[0], path.join(c.modules, "foldrun/bin/foldrun.mjs"));
    assert.ok(fs.existsSync(c.at(".claude/settings.json.before-foldrun")));
  } finally {
    c.gone();
  }
});

test("started from a checkout or a project's own copy, nothing of a person's is written", unix, () => {
  const c = computer();
  try {
    const servers = { mcpServers: { koder: { command: "koder", args: ["mcp"] } } };
    c.put(".claude.json", servers);
    const own = path.join(c.home, "app", "node_modules", "cloudagent");
    fs.cpSync(c.root, own, { recursive: true, verbatimSymlinks: true });
    spawnSync(process.execPath, [path.join(own, "bin/cloudagent.mjs"), "whoami"], { encoding: "utf8", input: "", cwd: c.home, env: { ...c.env, CI: "" } });
    assert.deepEqual(c.get(".claude.json"), servers);
  } finally {
    c.gone();
  }
});
