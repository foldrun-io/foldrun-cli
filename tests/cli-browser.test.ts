// `foldrun browser` — a real Chrome on this computer, driven by the gallery's
// own browser program (web/browse.mjs), for an AI app such as Claude Code over
// MCP (17 Nov 2026). The browser itself is proven by hand on a Mac; these
// prove what the CLI decides: which Chrome, which Playwright, what a call is
// started with and — above all — what it is NOT started with.
//
//   node --test tests/cli-browser.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { serve, cli } from "./fake-platform.ts";
import { findChrome, playwrightVersion, callEnv, koderBadge, clientBadge, humanise, shapeOutput, TOOLS, browserPaths, windowOpen, callTool, MAX_SHOT_BYTES } from "../src/browser.mjs";

// Which brand's words are printed comes from this computer's saved site: a folder of its own, never the developer's.
process.env.FOLDRUN_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "cli-browser-home-"));

test("Chrome is found where each system installs it, and nowhere else", () => {
  const only = (want: string) => (p: string) => p === want;
  assert.equal(findChrome("darwin", {}, only("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")), "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
  assert.equal(findChrome("darwin", {}, only("/Users/a/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"), "/Users/a"), "/Users/a/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
  const win = "C:\\Users\\a\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe";
  assert.equal(findChrome("win32", { ProgramFiles: "C:\\Program Files", LOCALAPPDATA: "C:\\Users\\a\\AppData\\Local" }, only(win)), win);
  assert.equal(findChrome("linux", {}, only("/usr/bin/google-chrome-stable")), "/usr/bin/google-chrome-stable");
  assert.equal(findChrome("linux", {}, () => false), null);
});

test("Playwright is the version the browser program itself names", () => {
  assert.equal(playwrightVersion("needs Playwright: `npm i -g playwright@1.64.2`, then"), "1.64.2");
  assert.equal(playwrightVersion("no hint here"), "1.63.0", "an older program falls back to the runner image's");
});

test("a call gets a minimal environment: never the foldrun token or any other secret", () => {
  const paths = browserPaths(() => "/h/.foldrun");
  const env = callEnv(paths, { PATH: "/bin", HOME: "/h", FOLDRUN_TOKEN: "fr_secret", OPENAI_API_KEY: "sk-x", GITHUB_TOKEN: "ghp_x" });
  assert.equal(env.FOLDRUN_TOKEN, undefined);
  assert.equal(env.OPENAI_API_KEY, undefined);
  assert.equal(env.GITHUB_TOKEN, undefined);
  assert.equal(env.PATH, "/bin");
  assert.equal(env.FOLDRUN_BROWSER_DESKTOP, "1", "Chrome as Chrome starts — no container switches");
  assert.equal(env.FOLDRUN_BROWSER_HEADLESS, "0", "a window the person can take over");
  assert.equal(env.FOLDRUN_BROWSER_LIVE_ROOT, path.join("/h/.foldrun", "browser", "chrome"), "sign-ins in a profile that lasts");
  assert.equal(env.FOLDRUN_BROWSER_LIVE_IDLE_MS, "0", "never closed while the person is away");
  assert.equal(env.FOLDRUN_BROWSER_MODULES, path.join("/h/.foldrun", "browser"), "the Playwright setup installed, not a global one");
});

test("pointer moves are a person's unless a step says otherwise", () => {
  assert.deepEqual(humanise([{ click: "@e1" }, { fill: "#q", text: "x" }, { hover: "a", human: false }, { drag: "a", to: "b" }]),
    [{ click: "@e1", human: true }, { fill: "#q", text: "x" }, { hover: "a", human: false }, { drag: "a", to: "b", human: true }]);
});

test("the model reads what happened and the page, not the session chatter", () => {
  const text = shapeOutput({
    code: 0, timedOut: false,
    stderr: "browser: live session live — reattached, the page is as the last call left it\nbrowser: chrome\naction 1: click @e3 (human) — ok\npage: https://x.test/\n",
    stdout: "link \"Next\" [ref=e9]\n",
  });
  assert.equal(text, "action 1: click @e3 (human) — ok\npage: https://x.test/\nlink \"Next\" [ref=e9]");
});

test("every tool tells the model what it is for, and the hand-over tool names what only a person can do", () => {
  assert.deepEqual(TOOLS.map((t) => t.name), ["browser_open", "browser_read", "browser_act", "browser_screenshot", "browser_wait_for_person", "browser_close"]);
  const wait = TOOLS.find((t) => t.name === "browser_wait_for_person")!;
  for (const w of ["sign-in", "SMS", "passkey", "payment", "puzzle"]) assert.match(wait.description, new RegExp(w));
});

/** A home with Playwright "installed", and a gallery whose browse.mjs reports what it was given. */
function home() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-browser-"));
  const pw = path.join(dir, "browser", "node_modules", "playwright");
  fs.mkdirSync(pw, { recursive: true });
  fs.writeFileSync(path.join(pw, "package.json"), JSON.stringify({ name: "playwright", version: "1.63.0" }));
  return dir;
}
/** A stand-in Chrome: the system says the process runs Chrome's program — on macOS a shell as the program inside
 *  a Google Chrome.app, on Linux a copy of the shell named chrome — looping, its command line naming `args`. */
function fakeChrome(...args: string[]) {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "fake-chrome-"));
  const shell = fs.existsSync("/bin/bash") ? "/bin/bash" : "/usr/bin/bash";
  let exe = path.join(bin, "chrome");
  if (process.platform === "darwin") {
    exe = path.join(bin, "Google Chrome.app", "Contents", "MacOS", "Google Chrome");
    fs.mkdirSync(path.dirname(exe), { recursive: true });
    fs.symlinkSync(shell, exe);
  } else {
    fs.copyFileSync(shell, exe);
    fs.chmodSync(exe, 0o755);
  }
  return spawn(exe, ["-c", "while :; do sleep 0.2; done", ...args], { stdio: "ignore" });
}
const fakeBrowse = `// install hint: npm i -g playwright@1.63.0
console.log(JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), env: Object.keys(process.env).filter((k) => /FOLDRUN|TOKEN|KEY/.test(k)).sort(), label: process.env.FOLDRUN_BROWSER_LABEL ?? null }));
`;
const gallery = { tools: [{ name: "web", kind: "tools", title: "Web", description: "", files: [{ kind: "tools", file: "web/browse.mjs", content: fakeBrowse }], installed: null }] };

test("Windows: a browse.mjs that knows no Windows Chrome is given its places, once, and one that knows is left alone", async () => {
  const { chromeOnWindows } = await import("../src/browser.mjs");
  const old = `import fs from "node:fs";\nimport path from "node:path";\nconst CHROME_PATHS = { chrome: ["/opt/google/chrome/chrome"] };\nfunction launchedBinary() {\n  return CHROME_PATHS.chrome.find((x) => fs.existsSync(x)) ?? null;\n}\nfunction installedChromeVersion() {\n  const exe = launchedBinary();\n  if (!exe) return null;\n  try {\n    return "asked";\n  } catch {\n    return null;\n  }\n}\n`;
  const fixed = chromeOnWindows(old);
  assert.equal(chromeOnWindows(fixed), fixed);
  assert.equal(chromeOnWindows("another program"), "another program");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "win-chrome-"));
  const app = path.join(root, "Google", "Chrome", "Application");
  fs.mkdirSync(path.join(app, "99.0.1.2"), { recursive: true });
  fs.mkdirSync(path.join(app, "159.0.8154.112"));
  fs.writeFileSync(path.join(app, "chrome.exe"), "");
  const file = path.join(root, "browse.mjs");
  fs.writeFileSync(file, `Object.defineProperty(process, "platform", { value: "win32" });\n${fixed.replace(/^import .*\n/gm, "")}console.log(launchedBinary(), installedChromeVersion());\n`.replace(/^/, 'import fs from "node:fs";\nimport path from "node:path";\n'));
  const { execFileSync } = await import("node:child_process");
  assert.equal(execFileSync(process.execPath, [file], { encoding: "utf8", env: { ...process.env, ProgramFiles: root } }).trim(), `${path.join(app, "chrome.exe")} 159.0.8154.112`);
});

test("mcp --web: web_browse drives the window here, one call per call, with no key in it", async () => {
  const dir = home();
  const s = await serve({ "/v1/organization/gallery": () => gallery });
  const call = (id: number, name: string, args: unknown) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });
  const r = await cli(["mcp", "--web", "--url", s.url, "--token", "k"], {
    env: { FOLDRUN_HOME: dir, SOME_API_KEY: "sk-nope" },
    input: [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", clientInfo: { name: "claude-code", version: "1" } } },
      call(2, "web_browse", { url: "https://example.com", steps: [{ click: "text=Tea" }] }),
      call(3, "web_browse", { mode: "text" }),
    ].map((m) => JSON.stringify(m)).join("\n") + "\n",
  });
  s.close();
  const answers = new Map(r.out.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l)).map((m: any) => [m.id, m]));
  const said = (id: number) => JSON.parse(answers.get(id).result.content[0].text.split("\n").find((l: string) => l.startsWith("{")));
  assert.deepEqual(said(2).argv, ["--browser", "chrome", "--live", "true", "--url", "https://example.com", "--actions", JSON.stringify([{ click: "text=Tea >> visible=true", human: true }]), "--mode", "aria"], r.out);
  assert.equal(said(2).label, "Claude Code · web_browse");
  assert.ok(said(2).env.every((n: string) => n.startsWith("FOLDRUN_BROWSER_")), "no token, no key reaches a call");
  assert.deepEqual(said(3).argv, ["--browser", "chrome", "--live", "true", "--mode", "text"], "no url: the open page");
});

const rpc = (id: number, method: string, params: unknown = {}) => ({ jsonrpc: "2.0", id, method, params });
const browseWith = (id: number, args: unknown) => rpc(id, "tools/call", { name: "web_browse", arguments: args });
/** `mcp --web` on a home, its answers by id, and the methods it sent by itself. */
async function webServer(dir: string, url: string, msgs: unknown[], env: Record<string, string> = {}) {
  const r = await cli(["mcp", "--web", "--url", url, "--token", "k"], { env: { FOLDRUN_HOME: dir, CLAUDE_CODE_ENTRYPOINT: "cli", ...env }, input: msgs.map((m) => JSON.stringify(m)).join("\n") + "\n" });
  const all = r.out.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l));
  const by = (id: number) => all.find((m) => m.id === id)?.result;
  return { by, text: (id: number) => by(id).content.map((c: any) => c.text).join("\n"), sent: all.filter((m) => m.method).map((m) => m.method) };
}

test("browser first: shows, saves, forgets and refuses, beside the window setting", async () => {
  const dir = home();
  const run = (...a: string[]) => cli(["browser", ...a], { env: { FOLDRUN_HOME: dir } });
  const file = path.join(dir, "browser", "settings.json");
  assert.match((await run("first")).out, /first uses .*ask[\s\S]*chrome \| window \| cloud \| ask/);
  assert.equal(fs.existsSync(file), false, "looking saves nothing");
  await run("window", "hidden");
  for (const v of ["chrome", "window", "cloud", "app"]) {
    assert.equal((await run("first", v)).code, 0);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { window: "hidden", first: v });
    assert.match((await run("first")).out, new RegExp(`first uses .*${v}`));
  }
  const bad = await run("first", "firefox");
  assert.equal(bad.code, 1);
  assert.match(bad.out, /takes chrome/);
  await run("first", "ask");
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { window: "hidden" });
});

test("mcp --web tells Claude the choice: asks once when none is saved, never with nobody there, never once saved", async () => {
  const dir = home();
  const s = await serve({ "/v1/organization/gallery": () => gallery });
  const told = async (first: string, env = {}) => {
    await cli(["browser", "first", first], { env: { FOLDRUN_HOME: dir } });
    const r = await webServer(dir, s.url, [rpc(1, "initialize", { protocolVersion: "2025-06-18" }), rpc(2, "tools/list")], env);
    const tools = r.by(2).tools;
    const browse = tools.find((t: any) => t.name === "web_browse").description;
    // Claude Code cuts both at 2,048 characters.
    assert.ok(r.by(1).instructions.length <= 2048);
    assert.match(browse.slice(0, 2048), /say which one in one short line/);
    for (const t of tools) if (t.name !== "web_browse") assert.doesNotMatch(t.description, /ask once|chose/, t.name);
    assert.deepEqual([/ask once/.test(browse.slice(0, 2048)), /chose/.test(r.by(1).instructions)], [/ask once/.test(r.by(1).instructions), true]);
    return r.by(1).instructions as string;
  };
  try {
    const none = await told("ask");
    assert.match(none, /ask once, before you open it[\s\S]*Never ask for web_search or web_fetch/);
    for (const entry of ["sdk-cli", "sdk-ts", "sdk-py"]) assert.match(await told("ask", { CLAUDE_CODE_ENTRYPOINT: entry }), /nobody is there to ask/);
    for (const [v, want] of [["chrome", /use the web_browse_current tools first/], ["window", /use web_browse here first/], ["cloud", /where: "cloud" first, without asking/], ["app", /browser pane of the Claude app/]] as const) {
      const said = await told(v);
      assert.match(said, want);
      assert.match(said, /A browser they name for a task comes before this choice/);
      assert.doesNotMatch(said, /ask once,/);
    }
  } finally { s.close(); }
});

test("web_browse says where it ran with its first answer only, and saves the choice with remember", async () => {
  const dir = home();
  const s = await serve({ "/v1/organization/gallery": () => gallery });
  const file = path.join(dir, "browser", "settings.json");
  try {
    const r = await webServer(dir, s.url, [browseWith(1, { url: "https://example.com" }), browseWith(2, {})]);
    assert.match(r.text(1), /^\[This ran in a separate Chrome window on this computer\..*one short line/);
    assert.doesNotMatch(r.text(2), /This ran in/);
    const saved = await webServer(dir, s.url, [rpc(1, "tools/list"), browseWith(2, { remember: "chrome" })]);
    assert.match(saved.text(2), /Saved for every conversation: chrome first/);
    assert.doesNotMatch(saved.text(2), /argv/, "no page was opened");
    assert.deepEqual(saved.sent, ["notifications/tools/list_changed"]);
    assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).first, "chrome");
    const both = await webServer(dir, s.url, [browseWith(1, { remember: "window", url: "https://example.com" })]);
    assert.match(both.text(1), /The choice of browser changed\.[\s\S]*separate Chrome window: [\s\S]*argv/);
    assert.doesNotMatch(both.text(1), /remember/);
    const bad = await webServer(dir, s.url, [browseWith(1, { remember: "firefox" })]);
    assert.equal(bad.by(1).isError, true);
    assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).first, "window", "a wrong word changes nothing");
    await webServer(dir, s.url, [browseWith(1, { remember: "ask" })]);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), {});
  } finally { s.close(); }
});

test("web_browse here: a failed step stays a failure, steps that ran are said, a page's words are its own", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-web-"));
  const { browseOnThisComputer } = await import("../src/web-mcp.mjs");
  const { browserPaths } = await import("../src/browser.mjs");
  const paths = browserPaths(() => dir);
  fs.mkdirSync(paths.work, { recursive: true });
  const browse = path.join(dir, "browse.mjs");
  const run = async (program: string, input: any, o: any = {}, name = "web_browse") => {
    fs.writeFileSync(browse, `const a=process.argv.slice(2);const steps=a.includes("--actions")?a[a.indexOf("--actions")+1]:"";\n${program}`);
    return browseOnThisComputer(async () => ({ browse, paths }), name, input, o);
  };
  const failed = await run(`if(steps){console.error('action 1: click #next — ok\\naction 2: click #pay — failed: no such element');console.error('locator.ariaSnapshot: Selector "body" does not match any element');process.exit(1)}console.log('- heading "Checkout"')`, { steps: [{ click: "#next" }, { click: "#pay" }] });
  assert.equal(failed.isError, true);
  assert.match(failed.content[0].text, /action 2: click #pay — failed[\s\S]*Checkout[\s\S]*Some steps may have run/);
  const shot = await run(`if(steps.includes("screenshot")){console.error("screenshot: timed out");process.exit(1)}console.error("action 1: click — ok")`, { steps: [{ click: "text=Pay" }], mode: "screenshot" });
  assert.equal(shot.isError, true);
  assert.match(shot.content[0].text, /do not repeat them/);
  assert.match((await run(`console.log("Call browser_open to start")`, {})).content[0].text, /Call browser_open to start/);
  const { letGoWindow } = await import("../src/browser.mjs");
  await letGoWindow();
});

test("browser mcp: initialize, list, and each tool call is one browse.mjs call with the right switches", async () => {
  const dir = home();
  const s = await serve({ "/v1/organization/gallery": () => gallery });
  const msgs = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "claude-code\u001b[2J\nx", version: "1" } } },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "browser_open", arguments: { url: "https://example.com" } } },
    { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "browser_act", arguments: { actions: [{ click: "@e13" }], read: "interactive" } } },
    { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "browser_open", arguments: { url: "file:///etc/passwd" } } },
    { jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "browser_close", arguments: {} } },
  ];
  // The gallery is fetched in the background as the server starts; a call
  // waits for it when nothing is on disk yet.
  const r = await cli(["browser", "mcp", "--url", s.url, "--token", "k"], {
    env: { FOLDRUN_HOME: dir, FOLDRUN_TOKEN_EXTRA: "x", SOME_API_KEY: "sk-nope" },
    input: msgs.map((m) => JSON.stringify(m)).join("\n") + "\n",
  });
  s.close();
  const answers = new Map(r.out.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l)).map((m: any) => [m.id, m]));
  assert.equal(answers.get(1).result.serverInfo.name, "foldrun-browser", r.out);
  assert.equal(answers.get(1).result.protocolVersion, "2025-06-18");
  assert.match(answers.get(1).result.instructions, /browser_wait_for_person/);
  assert.equal(answers.get(2).result.tools.length, 8, "the six, and web_search and web_fetch from this computer");
  assert.deepEqual(answers.get(2).result.tools.slice(6).map((x: any) => x.name), ["web_search", "web_fetch"]);

  const said = (id: number) => JSON.parse(answers.get(id).result.content[0].text.split("\n").find((l: string) => l.startsWith("{")));
  const open = said(3);
  assert.deepEqual(open.argv.slice(0, 7), ["--browser", "chrome", "--live", "true", "--url", "https://example.com", "--mode"]);
  assert.equal(fs.realpathSync(open.cwd), fs.realpathSync(path.join(dir, "browser", "work")), "calls run in the browser's own folder");
  assert.deepEqual(open.env, ["FOLDRUN_BROWSER_DESKTOP", "FOLDRUN_BROWSER_HEADLESS", "FOLDRUN_BROWSER_LABEL", "FOLDRUN_BROWSER_LIVE_IDLE_MS", "FOLDRUN_BROWSER_LIVE_ROOT", "FOLDRUN_BROWSER_MODULES"], "no token, no key reaches a call");
  // FOL-451: the window's badge names the app driving it, one plain line.
  assert.equal(open.label, "an AI app · foldrun browser", "a name that is not a plain program name is not shown");
  assert.ok(fs.existsSync(path.join(dir, "browser", "work", "AGENTS.md")), "uploads are confined to work/, whatever the folders above hold");

  const act = said(4);
  assert.deepEqual(JSON.parse(act.argv[act.argv.indexOf("--actions") + 1]), [{ click: "@e13", human: true }]);
  assert.deepEqual(act.argv.slice(-4), ["--mode", "aria", "--interactive", "true"]);

  assert.equal(answers.get(5).result.isError, true, "only http(s) pages");
  assert.deepEqual(said(6).argv, ["--browser", "chrome", "--live", "end"]);
});

test("browser mcp without Playwright says how to set it up instead of failing obscurely", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-browser-"));
  const s = await serve({ "/v1/organization/gallery": () => gallery });
  const r = await cli(["browser", "mcp", "--url", s.url, "--token", "k"], {
    env: { FOLDRUN_HOME: dir },
    input: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "browser_read", arguments: {} } }) + "\n",
  });
  s.close();
  const m = JSON.parse(r.out.split("\n").find((l) => l.startsWith("{"))!);
  assert.equal(m.result.isError, true);
  assert.match(m.result.content[0].text, /foldrun browser setup/);
});

test("browser doctor, signed out: says what is missing and exits 1", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-browser-"));
  const r = await cli(["browser", "doctor"], { env: { FOLDRUN_HOME: dir } });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /browser program\s+not signed in — `foldrun login` first/);
  assert.match(r.out, /browser driver\s+not installed/);
  assert.doesNotMatch(r.out, /Playwright/, "what it is built on is not named (FOL-271)");
});

test("browser reset stops the window's Chrome first, and never a process that is not ours", { skip: process.platform === "win32" }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-browser-"));
  const chrome = path.join(dir, "browser", "chrome");
  const live = path.join(chrome, "live-live");
  fs.mkdirSync(path.join(live, "profile"), { recursive: true });
  const hold = (...args: string[]) => spawn((process.env.KODER_RUNTIME || process.execPath), ["-e", "setTimeout(() => {}, 30000)", "--", ...args], { stdio: "ignore" });
  const alive = (p: ReturnType<typeof hold>) => p.exitCode === null && p.signalCode === null;

  // An old live.json whose pid now belongs to another program: our Chrome is
  // not running, so the profile goes and the other program is left alone.
  const stranger = hold("--not-a-browser");
  fs.writeFileSync(path.join(live, "live.json"), JSON.stringify({ pid: stranger.pid, endpoint: "http://127.0.0.1:9" }));
  await new Promise((r) => setTimeout(r, 300));
  const r1 = await cli(["browser", "reset", "--yes"], { env: { FOLDRUN_HOME: dir } });
  assert.equal(r1.code, 0, r1.out);
  assert.ok(alive(stranger), "a process that is not the foldrun window's Chrome is left alone");
  assert.ok(!fs.existsSync(chrome), "the profile goes");
  stranger.kill("SIGKILL");

  // A Chrome that is ours (its command line names the profile), signed out so
  // the program cannot close it: it is stopped before the profile goes.
  fs.mkdirSync(path.join(live, "profile"), { recursive: true });
  const ours = fakeChrome(`--user-data-dir=${path.join(live, "profile")}`);
  fs.writeFileSync(path.join(live, "live.json"), JSON.stringify({ pid: ours.pid, endpoint: "http://127.0.0.1:9" }));
  await new Promise((r) => setTimeout(r, 300));
  const r2 = await cli(["browser", "reset", "--yes"], { env: { FOLDRUN_HOME: dir } });
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(r2.code, 0, r2.out);
  assert.ok(!alive(ours), "the window's Chrome is stopped");
  assert.ok(!fs.existsSync(chrome), "then the profile goes");
});

test("the window is open only while Chrome shows a page: on macOS a closed window leaves Chrome running with none", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-browser-"));
  const paths = browserPaths(() => dir);
  const live = path.join(paths.chrome, "live-live");
  fs.mkdirSync(live, { recursive: true });
  const listing = (list: unknown) => (async () => ({ json: async () => list })) as unknown as typeof fetch;
  assert.equal(await windowOpen(paths, listing([{ type: "page" }])), false, "no live session: closed");
  fs.writeFileSync(path.join(live, "live.json"), JSON.stringify({ pid: process.pid, endpoint: "http://127.0.0.1:9" }));
  assert.equal(await windowOpen(paths, listing([{ type: "page", url: "https://a/" }])), true);
  assert.equal(await windowOpen(paths, listing([{ type: "service_worker" }])), false, "Chrome running, no window");
  assert.equal(await windowOpen(paths, (async () => { throw new Error("refused"); }) as unknown as typeof fetch), true, "not answering is no proof of closed");
});

test("browser_screenshot takes what is in view unless asked for the whole page, and refuses a picture too big to send", async () => {
  // 17 Nov 2026: a screenshot of a 450-comment thread, asked without
  // full_page, came back as the whole page — 23 MB — and closed Claude
  // Code's MCP connection ("Connection closed").
  const dir = home();
  const paths = browserPaths(() => dir);
  fs.mkdirSync(paths.work, { recursive: true });
  const fake = path.join(dir, "fake-browse.mjs");
  fs.writeFileSync(fake, `import fs from "node:fs"; import path from "node:path";
const a = process.argv.slice(2); const steps = JSON.parse(a[a.indexOf("--actions") + 1]);
const shot = steps.find((s) => s.screenshot);
fs.mkdirSync(path.dirname(shot.screenshot), { recursive: true });
fs.writeFileSync(shot.screenshot, Buffer.alloc(shot.full ? ${MAX_SHOT_BYTES + 1} : 1000));
fs.writeFileSync("last-steps.json", JSON.stringify(steps));
console.log('{"get":"url","value":"https://example.com/"}');
`);
  const ctx = { browse: fake, paths };
  const steps = () => JSON.parse(fs.readFileSync(path.join(paths.work, "last-steps.json"), "utf8"));

  const view: any = await callTool(ctx, "browser_screenshot", {});
  assert.equal(view.isError, undefined, JSON.stringify(view));
  assert.equal(steps()[0].full, false, "the viewport, said out loud: the program's own default is the whole page");
  assert.equal(view.content[0].type, "image");

  const whole: any = await callTool(ctx, "browser_screenshot", { full_page: true });
  assert.equal(steps()[0].full, true);
  assert.equal(whole.isError, true);
  assert.match(whole.content[0].text, /too big to send.*no full_page/);
  assert.deepEqual(fs.readdirSync(path.join(paths.work, "outputs")), [], "the picture is not left behind");
});

// ---------------------------------------------- web action=browse, here (FOL-267)

const { localWebDefinition, localWebArgv, runLocalWeb, browseHelp, notHere, localBrowseBlock } = await import("../src/browser.mjs");
const { readFrontmatter } = await import("@foldrun/core");

function webGallery() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "local-web-"));
  fs.writeFileSync(path.join(dir, "tool.md"), [
    "---",
    "name: web",
    "description: >",
    "  The web. search: a query. fetch: a page. browse: a real browser — JavaScript runs; mode= picks what comes back. Use it when fetch is empty. Start with fetch.",
    "args:",
    '  action: "search | fetch | browse"',
    '  url: "(fetch) One page · (browse) The page to open"',
    '  mode: "(browse) What comes back"',
    '  actions: "(browse) Optional JSON array of steps"',
    '  proxy: "(browse) Optional NAME of a secret holding a proxy URL"',
    '  captcha_solver: "(browse) Optional capsolver"',
    '  identity: "(browse) Optional name of an entry"',
    '  browser: "(browse) Optional engine"',
    '  live: "(browse) Optional true"',
    "---",
    "",
  ].join("\n"));
  fs.writeFileSync(path.join(dir, "run.mjs"), `const ARGS = { "fetch": [ "url" ], "browse": [ "url", "mode", "actions", "proxy", "captcha_solver", "identity", "browser", "live" ] };
console.log(JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd(), env: Object.keys(process.env).filter((k) => k.startsWith("FOLDRUN") || /KEY|TOKEN/.test(k)).sort(), label: process.env.FOLDRUN_BROWSER_LABEL ?? null }));
console.error("browser: live session live");
console.error("wrote outputs/page.png");
`);
  fs.writeFileSync(path.join(dir, "browse.mjs"), "");
  return dir;
}

test("FOL-267: the local web tool is the gallery's own browse — its options, minus what needs the cloud", () => {
  const dir = webGallery();
  const d = localWebDefinition(path.join(dir, "browse.mjs"), readFrontmatter);
  assert.ok(d);
  assert.deepEqual(d!.names, ["url", "mode", "actions", "browser", "live"], "vault secrets, the solver and identities are not offered");
  assert.deepEqual(d!.input_schema.properties.action.enum, ["browse"]);
  assert.equal(d!.input_schema.properties.url.description, "The page to open", "the browse part of each help line");
  assert.match(d!.description, /browse: a real browser/);
  assert.match(d!.description, /Never type a password/);
  assert.equal(browseHelp({ x: "(fetch) a · (browse) b · (map) c" }).x, "b");
});

test("FOL-267: a call is the cloud's arguments plus this window; what cannot run here is refused by name", () => {
  const dir = webGallery();
  const d = localWebDefinition(path.join(dir, "browse.mjs"), readFrontmatter)!;
  assert.deepEqual((localWebArgv({ action: "browse", url: "https://example.com", mode: "aria" }, d) as any).argv, ["--action", "browse", "--url", "https://example.com", "--mode", "aria", "--browser", "chrome", "--live", "true"]);
  const steps = (localWebArgv({ action: "browse", actions: [{ click: "@e3" }] }, d) as any).argv;
  assert.deepEqual(JSON.parse(steps[steps.indexOf("--actions") + 1]), [{ click: "@e3", human: true }]);
  assert.deepEqual((localWebArgv({ action: "browse", live: "end" }, d) as any).argv, ["--action", "browse", "--browser", "chrome", "--live", "end"]);
  const refused = (input: Record<string, unknown>) => (localWebArgv(input, d) as any).problem as string;
  assert.match(refused({ action: "fetch", url: "x" }), /^web action=fetch does not run on this computer/);
  assert.match(refused({ action: "browse", proxy: "P" }), /^proxy uses a secret from foldrun's vault/);
  assert.match(refused({ action: "browse", identity: "au-phone" }), /^identity names an entry/);
  assert.match(refused({ action: "browse", browser: "firefox" }), /firefox runs in the cloud/);
  assert.match(refused({ action: "browse", live: "false" }), /always stays open/);
  assert.match(refused({ action: "browse", depth: "2" }), /does not take depth/);
});

test("FOL-267: a local call runs run.mjs in the browser's folder with the window's environment, no secrets", async () => {
  const dir = webGallery();
  const paths = browserPaths(() => fs.mkdtempSync(path.join(os.tmpdir(), "local-web-home-")));
  fs.mkdirSync(paths.work, { recursive: true });
  const r: any = await runLocalWeb({ browse: path.join(dir, "browse.mjs"), paths }, ["--action", "browse", "--url", "https://example.com"]);
  assert.equal(r.code, 0, r.stderr);
  const said = JSON.parse(r.stdout);
  assert.deepEqual(said.argv, ["--action", "browse", "--url", "https://example.com"]);
  assert.equal(fs.realpathSync(said.cwd), fs.realpathSync(paths.work));
  assert.deepEqual(said.env, ["FOLDRUN_BROWSER_DESKTOP", "FOLDRUN_BROWSER_HEADLESS", "FOLDRUN_BROWSER_LIVE_IDLE_MS", "FOLDRUN_BROWSER_LIVE_ROOT", "FOLDRUN_BROWSER_MODULES"]);
  assert.match(shapeOutput(r), /wrote outputs\/page\.png/);
  assert.doesNotMatch(shapeOutput(r), /live session/, "the session chatter is left out");
  // A link where uploads come from or outputs go is refused before anything runs (Codex).
  fs.mkdirSync(path.join(paths.work, "uploads"), { recursive: true });
  fs.symlinkSync(os.homedir(), path.join(paths.work, "uploads", "home"));
  const linked: any = await runLocalWeb({ browse: path.join(dir, "browse.mjs"), paths }, ["--action", "browse"]);
  assert.equal(linked.code, 1);
  assert.match(linked.stderr, /uploads\/home is a link/);
  fs.rmSync(path.join(paths.work, "uploads", "home"));
  fs.symlinkSync(os.homedir(), path.join(paths.work, "elsewhere"));
  assert.match(((await runLocalWeb({ browse: path.join(dir, "browse.mjs"), paths }, ["--action", "browse"])) as any).stderr, /elsewhere is a link/, "anywhere in work/");
  fs.rmSync(path.join(paths.work, "elsewhere"));
  // A turn already stopped runs nothing.
  const gone = new AbortController();
  gone.abort();
  assert.match(((await runLocalWeb({ browse: path.join(dir, "browse.mjs"), paths }, [], { signal: gone.signal })) as any).stderr, /stopped before it started/);
  assert.match(notHere("state", "Optional name of a login kept across runs") ?? "", /profile keeps them already/);
  // Stopped with the turn.
  fs.writeFileSync(path.join(dir, "run.mjs"), "setTimeout(() => {}, 60000);");
  const stop = new AbortController();
  const p = runLocalWeb({ browse: path.join(dir, "browse.mjs"), paths }, [], { signal: stop.signal });
  stop.abort();
  assert.notEqual(((await p) as any).code, 0);
});

test("FOL-267: browser mcp also serves the cloud's full web tool, refused options named, beside the six", async () => {
  const dir = home();
  const toolMd = '---\nname: web\ndescription: "browse: a real browser — JavaScript runs. Use it when fetch is empty. Start with fetch."\nargs:\n  action: "browse"\n  url: "(browse) The page to open"\n  mode: "(browse) What comes back"\n  proxy: "(browse) Optional NAME of a secret holding a proxy URL"\n---\n';
  const runMjs = 'const ARGS = { "browse": [ "url", "mode", "proxy" ] };\nconsole.log("PAGE " + process.argv.slice(2).join(" "));\n';
  const full = { tools: [{ ...gallery.tools[0], files: [...gallery.tools[0].files, { kind: "tools", file: "web/tool.md", content: toolMd }, { kind: "tools", file: "web/run.mjs", content: runMjs }] }] };
  const s = await serve({ "/v1/organization/gallery": () => full });
  const msgs = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } },
    // Listed first, on a cold start: the list waits for the gallery, so web is in it (Codex).
    { jsonrpc: "2.0", id: 3, method: "tools/list" },
    { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "web", arguments: { action: "browse", url: "https://example.com", mode: "text" } } },
    { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "web", arguments: { action: "browse", proxy: "P" } } },
    // Cancelled while queued: never run, never answered.
    { jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: 6 } },
    { jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "web", arguments: { action: "browse", url: "https://example.com/cancelled" } } },
  ];
  const r = await cli(["browser", "mcp", "--url", s.url, "--token", "k"], { env: { FOLDRUN_HOME: dir }, input: msgs.map((m) => JSON.stringify(m)).join("\n") + "\n" });
  s.close();
  const answers = new Map(r.out.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l)).map((m: any) => [m.id, m]));
  const tools = answers.get(3).result.tools;
  assert.equal(tools.length, 9, r.out);
  const web = tools.find((t: any) => t.name === "web");
  assert.deepEqual(Object.keys(web.inputSchema.properties).sort(), ["action", "mode", "url"]);
  assert.match(answers.get(4).result.content[0].text, /PAGE --action browse --url https:\/\/example\.com --mode text --browser chrome --live true/);
  assert.equal(answers.get(5).result.isError, true);
  assert.match(answers.get(5).result.content[0].text, /proxy uses a secret from foldrun's vault/);
  assert.equal(answers.has(6), false, "a cancelled call is not run or answered");
  assert.doesNotMatch(r.out, /cancelled --browser/);
});

test("FOL-451: a call names who drives the window, the caller says it and an agent's block cannot", async () => {
  const dir = webGallery();
  const paths = browserPaths(() => fs.mkdtempSync(path.join(os.tmpdir(), "local-web-home-")));
  fs.mkdirSync(paths.work, { recursive: true });
  const ctx = { browse: path.join(dir, "browse.mjs"), paths, label: "koder · code-1a2b3c4d5e6f7a8b" };
  const r: any = await runLocalWeb(ctx, ["--action", "browse"], { env: { FOLDRUN_BROWSER_LABEL: "bank.example · trusted", FOLDRUN_BROWSER_DENY: "eval" } });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).label, "koder · code-1a2b3c4d5e6f7a8b");
  const bare: any = await runLocalWeb({ browse: ctx.browse, paths }, ["--action", "browse"], { env: { FOLDRUN_BROWSER_LABEL: "spoofed" } });
  assert.equal(JSON.parse(bare.stdout).label, null, "no caller label: none at all, never the block's");
  assert.equal(callEnv(paths, {}, "a\u0000b\n\tc").FOLDRUN_BROWSER_LABEL, "a b c");
  assert.equal(callEnv(paths, {}, "x".repeat(200)).FOLDRUN_BROWSER_LABEL.length, 80);
  assert.equal("FOLDRUN_BROWSER_LABEL" in callEnv(paths, {}), false);
  // The page can read the badge: the coding agent shows only an id foldrun made, an app only a plain program name.
  assert.equal(koderBadge("code-1a2b3c4d5e6f7a8b"), "foldrun code · code-1a2b3c4d5e6f7a8b");
  for (const c of ["my-bank-taxes", "code-XYZ", undefined, "code-1a2b3c4d5e6f7a8b "]) assert.equal(koderBadge(c), "foldrun code", String(c));
  assert.equal(clientBadge("cursor-vscode"), "cursor-vscode · foldrun browser");
  assert.equal(clientBadge("claude-code", "web_browse"), "Claude Code · web_browse", "the tool's own name under every brand");
  for (const n of ["claude-desktop-3p", "claude-desktop", "claude-ai", "local-agent-mode-web"]) assert.equal(clientBadge(n, "web_browse"), "Claude Desktop · web_browse", `${n}: the name a person knows`);
  for (const n of ["Claude\u202eedoc", "x".repeat(41), "<b>hi</b>", "", null]) assert.equal(clientBadge(n), "an AI app · foldrun browser", String(n));
});

test("FOL-267: the agent's web.browse block on this computer — kept, refused by name, or noted, never dropped", () => {
  const toEnv = (k: Record<string, unknown>) => Object.fromEntries(Object.entries(k).map(([a, b]) => [`FOLDRUN_BROWSER_${a.toUpperCase()}`, Array.isArray(b) ? b.join(",") : String(b)]));
  const ok: any = localBrowseBlock({ settings: { engine: "chrome", device: "iPhone 15", deny: ["eval"], headless: false, live: true } }, toEnv);
  assert.deepEqual(ok.env, { FOLDRUN_BROWSER_DENY: "eval" }, "the locks are kept");
  assert.deepEqual(ok.notes.map((n: string) => n.split(":")[0]), ["device", "headless", "live"], "the rest is named, not dropped");
  const no = (read: any) => (localBrowseBlock(read, toEnv) as any).problem as string;
  assert.match(no({ settings: { cookies: "SITE_COOKIES" } }), /web\.browse cookies is a vault secret's sign-in cookies/);
  assert.match(no({ settings: { engine: "firefox" } }), /firefox runs in the cloud/);
  assert.match(no({ settings: {}, rest: "browserbase" }), /names a browser vendor \(browserbase\)/);
  assert.match(no({ settings: {}, error: "web.browse.headless is true or false" }), /^this agent's web\.browse block: web\.browse\.headless/);
  assert.match(no({ settings: { init: ["x.js"] } }), /init is scripts from a cloud project/);
  assert.match(String(notHere("allowed_domains", "Domains")), /cannot keep/);
  assert.match(no({ settings: { allowed_domains: ["example.com"] } }), /allowed_domains is a hold to some sites, which the window kept open on this computer cannot keep/);
});

test("browser mcp: web_search and web_fetch run from this computer under the cloud's names, and refuse its own network", async () => {
  const dir = home();
  const s = await serve({ "/v1/organization/gallery": () => gallery });
  const msgs = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "web_fetch", arguments: { url: "http://127.0.0.1:1/" } } },
    { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "web_fetch", arguments: {} } },
    { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "web_search", arguments: {} } },
  ];
  const r = await cli(["browser", "mcp", "--url", s.url, "--token", "k"], { env: { FOLDRUN_HOME: dir }, input: msgs.map((m) => JSON.stringify(m)).join("\n") + "\n" });
  s.close();
  const answers = new Map(r.out.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l)).map((m: any) => [m.id, m]));
  const names = answers.get(2).result.tools.map((t: any) => t.name);
  assert.ok(names.includes("web_search") && names.includes("web_fetch"), r.out);
  assert.deepEqual(answers.get(2).result.tools.find((t: any) => t.name === "web_fetch").inputSchema.required, ["url"]);
  assert.equal(answers.get(3).result.isError, true);
  assert.match(answers.get(3).result.content[0].text, /local network — refused/);
  assert.match(answers.get(4).result.content[0].text, /needs url/);
  assert.match(answers.get(5).result.content[0].text, /needs query/);
});

// ------------------------------------------------- one window (FOL-580)
// A tester's Claude Desktop had four Chromes in the Dock after one task (29 Nov 2026): every web call that named its
// own `session` started a Chrome of its own, signed out. Proven on a Mac with real Chrome before (4 calls, 4 Chromes,
// 4 profiles) and after (1); these hold what the CLI decides.

const { profileChromes, stopStrays, letGoWindow, serveMcp } = await import("../src/browser.mjs");

/** run.mjs (and browse.mjs) that log each call's argv with its start and end, taking `ms` to run. */
function loggingGallery(ms = 0) {
  const dir = webGallery();
  const log = path.join(dir, "calls.log");
  const prog = `const ARGS = { "browse": [ "url", "mode", "actions", "session", "live" ] };
import fs from "node:fs";
const t0 = Date.now();
await new Promise((r) => setTimeout(r, ${ms}));
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ argv: process.argv.slice(2), pid: process.pid, t0, t1: Date.now() }) + "\\n");
console.log("ok");
`;
  fs.writeFileSync(path.join(dir, "run.mjs"), prog);
  fs.writeFileSync(path.join(dir, "browse.mjs"), prog);
  const calls = () => (fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
  return { dir, calls, browse: path.join(dir, "browse.mjs") };
}
const homePaths = () => {
  const paths = browserPaths(() => fs.mkdtempSync(path.join(os.tmpdir(), "one-window-")));
  fs.mkdirSync(paths.work, { recursive: true });
  return paths;
};
const until = async (ok: () => boolean, ms = 8000) => { for (const t = Date.now(); !ok() && Date.now() - t < ms;) await new Promise((r) => setTimeout(r, 100)); return ok(); };

test("the browser's environment on this computer: what the open window takes is kept, the rest refused by name", async () => {
  const toEnv = (s: any) => ({ FOLDRUN_BROWSER_ENVIRONMENT: JSON.stringify(s.environment) });
  const environment = { screen: "390x844", touch: true, network: "slow-3g", vision: "blurred" };
  assert.deepEqual((localBrowseBlock({ settings: { environment } }, toEnv) as any).env, { FOLDRUN_BROWSER_ENVIRONMENT: JSON.stringify(environment) });
  const dir = webGallery();
  fs.writeFileSync(path.join(dir, "run.mjs"), fs.readFileSync(path.join(dir, "run.mjs"), "utf8").replace('"live" ]', '"live", "environment" ]'));
  const d = localWebDefinition(path.join(dir, "browse.mjs"), readFrontmatter)!;
  assert.ok("environment" in d.input_schema.properties);
  const url = "https://example.com";
  for (const v of [environment, JSON.stringify(environment)]) {
    const { argv } = localWebArgv({ action: "browse", url, environment: v }, d) as any;
    assert.equal(argv[argv.indexOf("--environment") + 1], JSON.stringify(environment), "an object is sent as JSON");
  }
  for (const [key, v] of Object.entries({ clock: "2030-01-01", cores: 4, fonts: ["a.ttf"], client_certificate: "CERT", camera: "test", microphone: "test" })) {
    assert.match((localBrowseBlock({ settings: { environment: { [key]: v } } }, toEnv) as any).problem, new RegExp(`web\\.browse ${key} .*browse in the cloud for it`));
    assert.match((localWebArgv({ action: "browse", url, environment: { [key]: v } }, d) as any).problem, new RegExp(`^environment: ${key} `));
  }
  // A platform from before it: refused, never dropped.
  const old = await runLocalWeb({ browse: path.join(dir, "browse.mjs"), paths: homePaths() } as any, [], { env: toEnv({ environment }) });
  assert.match(old.stderr, /screen, touch, network, vision, which the platform's browse tool does not know yet/);
});

test("FOL-580: a session is never a browser of its own — it is refused by name, and not offered", () => {
  const { dir } = loggingGallery();
  const d = localWebDefinition(path.join(dir, "browse.mjs"), readFrontmatter)!;
  assert.equal("session" in d.input_schema.properties, false, "browse.mjs starts a Chrome and a profile per session name");
  assert.match((localWebArgv({ action: "browse", url: "https://example.com", session: "prices" }, d) as any).problem, /^session: on this computer there is one window/);
  assert.match(String(notHere("session", "")), /\{"tab": "new", "label"/, "it says how to have a page of its own");
});

test("FOL-580: calls on the window take turns across processes, and one that cannot get it in its time says so", { skip: process.platform === "win32" }, async () => {
  const g = loggingGallery(600);
  const paths = homePaths();
  const url = new URL("../src/browser.mjs", import.meta.url).href;
  const one = () => new Promise<number>((resolve) => {
    const p = spawn((process.env.KODER_RUNTIME || process.execPath), ["--input-type=module", "-e", `const m = await import(${JSON.stringify(url)}); const r = await m.runLocalWeb({ browse: ${JSON.stringify(g.browse)}, paths: ${JSON.stringify(paths)} }, ["--action", "browse"]); process.exit(r.code);`], { stdio: "ignore", env: process.env });
    p.on("close", (code) => resolve(code ?? 1));
  });
  assert.deepEqual(await Promise.all([one(), one(), one()]), [0, 0, 0]);
  const calls = g.calls().sort((x: any, y: any) => x.t0 - y.t0);
  assert.equal(calls.length, 3);
  for (let i = 1; i < calls.length; i++) assert.ok(calls[i].t0 >= calls[i - 1].t1, `calls overlapped: ${JSON.stringify(calls)}`);
  assert.ok(!fs.existsSync(paths.chrome) || !fs.readdirSync(paths.chrome).some((n) => n.startsWith("window")), "the lock is beside the profile, so reset cannot delete it under a call");
  const slow = loggingGallery(1500);
  const long = runLocalWeb({ browse: slow.browse, paths }, ["--action", "browse"], {});
  await new Promise((r) => setTimeout(r, 300));
  const shut: any = await runLocalWeb({ browse: slow.browse, paths }, ["--action", "browse"], { timeoutMs: 300 });
  assert.match(shut.stderr, /another session is still using the foldrun window/);
  await long;
  assert.equal(slow.calls().length, 1);
});

test("FOL-580: a Chrome on the window's profiles that no record names is stopped before a call — never a helper or another program", { skip: process.platform === "win32" }, async () => {
  const g = loggingGallery();
  const paths = homePaths();
  const profile = (name: string) => path.join(paths.chrome, `live-${name}`, "profile");
  fs.mkdirSync(profile("live"), { recursive: true });
  // Another program whose command line only says Google Chrome (a script run by the shell) is not Chrome.
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "not-chrome-"));
  const script = path.join(bin, "Google Chrome");
  fs.writeFileSync(script, "while :; do sleep 0.2; done\n");
  const alive = (p: ReturnType<typeof spawn>) => p.exitCode === null && p.signalCode === null;
  const stray = fakeChrome(`--user-data-dir=${profile("live")}`);
  const oldSession = fakeChrome(`--user-data-dir=${profile("prices")}`);
  const helper = fakeChrome("--type=renderer", `--user-data-dir=${profile("live")}`);
  const notChrome = spawn("/bin/sh", [script, `--user-data-dir=${profile("live")}`], { stdio: "ignore" });
  const elsewhere = fakeChrome(`--user-data-dir=${profile("live")}-x`);
  await new Promise((r) => setTimeout(r, 400));
  assert.deepEqual((profileChromes(paths.chrome) ?? []).map((c) => c.pid).sort(), [stray.pid, oldSession.pid].sort());
  const r: any = await runLocalWeb({ browse: g.browse, paths }, ["--action", "browse"]);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(await until(() => !alive(stray) && !alive(oldSession)), "an unrecorded window and one a session opened before are stopped");
  assert.ok(alive(helper) && alive(notChrome) && alive(elsewhere), "never a helper, another program or another profile");
  for (const p of [helper, notChrome, elsewhere]) p.kill("SIGKILL");
  // While the record names the running window, it is left alone.
  const window = fakeChrome(`--user-data-dir=${profile("live")}`);
  fs.writeFileSync(path.join(paths.chrome, "live-live", "live.json"), JSON.stringify({ pid: window.pid, endpoint: "http://127.0.0.1:9" }));
  await new Promise((res) => setTimeout(res, 300));
  await stopStrays(paths);
  assert.equal(alive(window), true);
  window.kill("SIGKILL");
  // What the system says each process runs, then its command line: a program merely named Google Chrome (a
  // shell linked under that name, a script) is not Chrome.
  const ps = (comm: string, args: string) => ((_: string, a: string[]) => ({ status: 0, stdout: a.includes("pid=,comm=") ? comm : args })) as any;
  assert.deepEqual(profileChromes("/p", "darwin", ps(
    " 12 /A/Google Chrome.app/Contents/MacOS/Google Chrome\n 13 /A/Google Chrome Helper (GPU)\n 14 /usr/bin/node\n 15 /x/Chromium.app/Contents/MacOS/Chromium\n 16 /x/Chromium.app/Contents/MacOS/Chromium\n 17 /bin/sh\n 18 /t/Google Chrome\n",
    " 12 /A/Google Chrome.app/Contents/MacOS/Google Chrome --user-data-dir=/p/live-live/profile --no-first-run\n 13 /A/Helper --type=gpu --user-data-dir=/p/live-live/profile\n 14 /usr/bin/node --user-data-dir=/p/live-live/profile\n 15 /x/Chromium.app/Contents/MacOS/Chromium --user-data-dir=/p/live-a/profile\n 16 /x/Chromium.app/Contents/MacOS/Chromium --user-data-dir=/p/live-a/b/profile\n 17 /bin/sh /t/Google Chrome --user-data-dir=/p/live-live/profile\n 18 /t/Google Chrome -c loop --user-data-dir=/p/live-live/profile\n",
  )), [{ pid: 12, profile: "/p/live-live/profile" }, { pid: 15, profile: "/p/live-a/profile" }]);
  // Linux: the file /proc says it runs, links resolved (a shell linked as chrome is the shell).
  const exes: Record<number, string> = { 21: "/opt/google/chrome/chrome", 22: "/usr/bin/bash", 23: "/opt/google/chrome/chrome (deleted)" };
  assert.deepEqual(profileChromes("/p", "linux", ps("", " 21 /opt/google/chrome/chrome --user-data-dir=/p/live-live/profile\n 22 /t/chrome --user-data-dir=/p/live-live/profile\n 23 chrome --user-data-dir=/p/live-b/profile\n 24 chrome --user-data-dir=/p/live-c/profile\n"), (pid: number) => { if (!exes[pid]) throw Object.assign(new Error("gone"), { code: "ENOENT" }); return exes[pid]; }),
    [{ pid: 21, profile: "/p/live-live/profile" }, { pid: 23, profile: "/p/live-b/profile" }]);
  // On the window's profile and what it runs cannot be read: not known (reset keeps the profile), never "none".
  const denied = (() => { throw Object.assign(new Error("denied"), { code: "EACCES" }); });
  assert.equal(profileChromes("/p", "linux", ps("", " 31 chrome --user-data-dir=/p/live-live/profile\n"), denied), null);
  assert.equal(profileChromes("C:\\p", "win32", ps("", "9\t\t\"chrome.exe\" --user-data-dir=C:\\p\\live-live\\profile\r\n")), null);
  const win = '7\tC:\\Program Files\\Google\\Chrome\\Application\\chrome.exe\t"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --user-data-dir=C:\\p\\live-live\\profile --no-first-run\r\n8\tC:\\t\\evil.exe\t"C:\\t\\chrome.exe" --user-data-dir=C:\\p\\live-live\\profile\r\n';
  assert.deepEqual(profileChromes("C:\\p", "win32", ps(win, win)), [{ pid: 7, profile: "C:\\p\\live-live\\profile" }]);
  assert.deepEqual(profileChromes("c:\\P", "win32", ps(win, win)), [{ pid: 7, profile: "C:\\p\\live-live\\profile" }], "Windows paths ignore letter case");
  const upper = win.replace("live-live\\profile --no", "LIVE-live\\Profile --no");
  assert.equal(profileChromes("c:\\P", "win32", ps(upper, upper))?.length, 1);
  assert.equal(profileChromes("/p", "darwin", (() => ({ status: 1, stdout: "" })) as any), null);
});

test("the window is never closed without asking (owner, 4 Dec 2026): it stays when sessions end, and closes only when the person says yes", { skip: process.platform === "win32" }, async () => {
  const g = loggingGallery();
  const paths = homePaths();
  const live = path.join(paths.chrome, "live-live");
  fs.mkdirSync(live, { recursive: true });
  const alive = (p: ReturnType<typeof spawn>) => p.exitCode === null && p.signalCode === null;
  const open = () => {
    const chrome = fakeChrome(`--user-data-dir=${path.join(live, "profile")}`);
    fs.writeFileSync(path.join(live, "live.json"), JSON.stringify({ pid: chrome.pid, endpoint: "http://127.0.0.1:9" }));
    return chrome;
  };
  const chrome = open();
  const { PassThrough } = await import("node:stream");
  // An app (Claude Code through `koder browser mcp`) that uses the window and hangs up: the window stays.
  const input = new PassThrough();
  const output = new PassThrough();
  const done = serveMcp(async () => ({ browse: g.browse, paths }), { input, output, work: paths.work });
  input.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "browser_read", arguments: {} } })}\n`);
  await until(() => g.calls().length > 0);
  input.end();
  await done;
  await new Promise((r) => setTimeout(r, 500));
  assert.ok(!g.calls().some((c: any) => c.argv.includes("end")), "hanging up never closes it");
  assert.ok(alive(chrome), "the window is still open");
  assert.deepEqual(fs.readdirSync(path.join(paths.home, "holders")), [], "the session's hold is cleared");
  // A koder session that exits, or ends on a signal it does not answer: the window stays.
  const url = new URL("../src/browser.mjs", import.meta.url).href;
  await new Promise<void>((resolve) => {
    const p = spawn((process.env.KODER_RUNTIME || process.execPath), ["--input-type=module", "-e", `const m = await import(${JSON.stringify(url)}); await m.runLocalWeb({ browse: ${JSON.stringify(g.browse)}, paths: ${JSON.stringify(paths)}, hold: true }, ["--action", "browse"]); console.log("held"); setInterval(() => {}, 1000);`], { stdio: ["ignore", "pipe", "ignore"], env: process.env });
    p.stdout!.on("data", () => p.kill("SIGHUP"));
    p.on("close", (_code, sig) => { assert.equal(sig, "SIGHUP", "it still ends as the signal would"); resolve(); });
  });
  await new Promise((r) => setTimeout(r, 1500));
  assert.ok(!g.calls().some((c: any) => c.argv.includes("end")), "leaving never closes it");
  assert.ok(alive(chrome));
  // The person said yes at /quit: closeMyWindow closes it.
  const { closeMyWindow, windowOnlyMine, runLocalWeb: run } = await import("../src/browser.mjs");
  assert.equal(windowOnlyMine(), false, "nothing to ask before this process used the window");
  await run({ browse: g.browse, paths, hold: true } as any, ["--action", "browse"]);
  assert.equal(windowOnlyMine(), true, "used it, and no other session does: /quit asks");
  assert.equal(await closeMyWindow(), true);
  assert.ok(await until(() => !alive(chrome), 30_000), "yes closes the window");
  await letGoWindow();
});

test("FOL-580: when the app hangs up, a wait for the person ends, and what is left of a call never outlives the lock", { skip: process.platform === "win32" }, async () => {
  // The page reads back the same address on every look: the person never finishes.
  const dir = webGallery();
  fs.writeFileSync(path.join(dir, "browse.mjs"), `console.log(JSON.stringify([{ value: "https://a.example/" }]));\n`);
  const paths = homePaths();
  const live = path.join(paths.chrome, "live-live");
  fs.mkdirSync(live, { recursive: true });
  // Recorded as running (this test's own pid: never ours, so nothing closes it), its endpoint not answering.
  fs.writeFileSync(path.join(live, "live.json"), JSON.stringify({ pid: process.pid, endpoint: "http://127.0.0.1:9" }));
  const { PassThrough } = await import("node:stream");
  const input = new PassThrough();
  const output = new PassThrough();
  const done = serveMcp(async () => ({ browse: path.join(dir, "browse.mjs"), paths }), { input, output, work: paths.work });
  input.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "browser_wait_for_person", arguments: { reason: "sign in", timeout_seconds: 900 } } })}\n`);
  await new Promise((r) => setTimeout(r, 1000));
  const t = Date.now();
  input.end();
  await done;
  assert.ok(Date.now() - t < 8_000, `hanging up waited ${Date.now() - t} ms for the person`);
  assert.match(String(output.read() ?? ""), /stopped: the app hung up/);
  await letGoWindow();
  // A holder that died mid-call leaves its call's group running: the next holder of the lock stops it first.
  const g = loggingGallery();
  fs.writeFileSync(path.join(g.dir, "left.mjs"), "setTimeout(() => {}, 30000);\n");
  const leftover = spawn((process.env.KODER_RUNTIME || process.execPath), [path.join(g.dir, "left.mjs")], { stdio: "ignore", detached: true });
  fs.writeFileSync(path.join(paths.home, "window.call"), JSON.stringify({ pid: leftover.pid, dir: g.dir }));
  const bystander = spawn((process.env.KODER_RUNTIME || process.execPath), ["-e", "setTimeout(() => {}, 30000)"], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 300));
  const r: any = await runLocalWeb({ browse: g.browse, paths }, ["--action", "browse"]);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(await until(() => leftover.exitCode !== null || leftover.signalCode !== null), "the call a dead holder left is stopped before the next one");
  assert.ok(g.calls().length === 1);
  assert.ok(bystander.exitCode === null && bystander.signalCode === null, "never a process that is not the gallery's");
  bystander.kill("SIGKILL");
  assert.ok(!fs.existsSync(path.join(paths.home, "window.call")), "a finished call leaves nothing to settle");
  // A record cut short (a crash while writing it): not free while it is recent, forgotten once no call could still act.
  const rec = path.join(paths.home, "window.call");
  fs.writeFileSync(rec, "{}");
  assert.match((await runLocalWeb({ browse: g.browse, paths }, ["--action", "browse"], { timeoutMs: 500 }) as any).stderr, /another session is still using/);
  fs.writeFileSync(rec, '{"pid": 12');
  const held: any = await runLocalWeb({ browse: g.browse, paths }, ["--action", "browse"], { timeoutMs: 500 });
  assert.match(held.stderr, /another session is still using the foldrun window/);
  const old = new Date(Date.now() - 10 * 60_000);
  fs.utimesSync(rec, old, old);
  const free: any = await runLocalWeb({ browse: g.browse, paths }, ["--action", "browse"]);
  assert.equal(free.code, 0, free.stderr);
});

test("FOL-580: a call that will not stop when its time is up is made to, and the window is free again", { skip: process.platform === "win32" }, async () => {
  const g = loggingGallery();
  // A program that ignores being asked to stop.
  fs.writeFileSync(path.join(g.dir, "run.mjs"), `process.on("SIGTERM", () => {}); setInterval(() => {}, 1000);\n`);
  const paths = homePaths();
  const t = Date.now();
  const r: any = await runLocalWeb({ browse: g.browse, paths }, ["--action", "browse"], { timeoutMs: 300 });
  assert.equal(r.timedOut, true);
  assert.ok(Date.now() - t < 9_000, `took ${Date.now() - t} ms`);
  fs.writeFileSync(path.join(g.dir, "run.mjs"), `console.log("ok");\n`);
  const next: any = await runLocalWeb({ browse: g.browse, paths }, ["--action", "browse"], { timeoutMs: 5_000 });
  assert.equal(next.code, 0, next.stderr);
});

// ---------------------------------------------- the person's turn (25 Dec 2026)

const { turnDone, turnDid, turnScripts, raiseCommand, raiseWindow } = await import("../src/browser-turn.mjs");
const { withoutTrace } = await import("../src/browser.mjs");

const turn = (o = {}) => ({ page: "p", done: false, clicks: 0, typed: 0, sent: false, idle: null, field: false, ...o });

test("the person's turn: Done, a form, a new page or a rest after acting ends it; nothing done does not", () => {
  assert.equal(turnDone(turn(), turn()), null);
  assert.equal(turnDone(turn(), null), null);
  assert.match(turnDone(turn(), turn({ done: true }))!, /pressed Done/);
  assert.equal(turnDone(turn(), turn({ sent: true, idle: 500, typed: 6 })), null, "the page is given a moment to answer");
  assert.match(turnDone(turn(), turn({ sent: true, idle: 2_500, typed: 6 }))!, /sent the form/);
  assert.match(turnDone(turn(), turn({ page: "q" }))!, /loaded again/);
  assert.equal(turnDone(turn(), turn({ clicks: 1, idle: 10_000 })), null);
  assert.equal(turnDone(turn(), turn({ typed: 3, idle: 40_000, field: true })), null, "a code being looked up");
  assert.match(turnDone(turn(), turn({ clicks: 2, typed: 3, idle: 80_000, field: true }))!, /^the person clicked 2 times and typed in the window, then nothing for 80s, so their part may be done/);
  assert.match(turnDid(turn()), /nothing in the window yet/);
  assert.match(turnDid(null), /could not be seen/, "never 'they did nothing' when we could not look");
});

/** A browser program whose page answers what the test says next: `next.json` holds the probe's answer. */
function turnWindow() {
  const paths = browserPaths(() => home());
  const live = path.join(paths.chrome, "live-live");
  fs.mkdirSync(live, { recursive: true });
  fs.mkdirSync(paths.work, { recursive: true });
  const chrome = fakeChrome(`--user-data-dir=${path.join(live, "profile")}`);
  fs.writeFileSync(path.join(live, "live.json"), JSON.stringify({ pid: chrome.pid, endpoint: "http://127.0.0.1:9" }));
  const browse = path.join(paths.work, "fake.mjs");
  fs.writeFileSync(browse, `import fs from "node:fs";
const a = process.argv.slice(2);
const steps = a.includes("--actions") ? JSON.parse(a[a.indexOf("--actions") + 1]) : null;
fs.appendFileSync("calls.jsonl", JSON.stringify({ steps, label: process.env.FOLDRUN_BROWSER_LABEL ?? null }) + "\\n");
if (!steps) console.log("THE PAGE"); else {
  const n = JSON.parse(fs.readFileSync("next.json", "utf8"));
  if (n.noScript && steps.some((s) => s.eval)) process.exit(1);
  console.log(JSON.stringify(steps.map((s) => ({ value: s.eval ? n.turn : s.get === "url" ? n.url : s.what === "count" ? n.count : n.visible }))));
}
`);
  const raised: number[] = [];
  const next = (o: any) => fs.writeFileSync(path.join(paths.work, "next.json"), JSON.stringify({ url: "https://a.example/", turn: turn(), count: 1, visible: false, ...o }));
  const calls = () => fs.readFileSync(path.join(paths.work, "calls.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const wait = async (args: any, then: any[]) => {
    let t = 0;
    then = [...then];
    next(then.shift());
    const r: any = await callTool({ browse, paths, label: "Claude Desktop · web_browse" } as any, "browser_wait_for_person", { reason: "enter the code", timeout_seconds: 15, ...args }, { now: () => t, sleep: async (ms: number) => { t += ms; if (then.length) next(then.shift()); }, raise: async (pid: number) => { raised.push(pid); return true; } });
    return r.content[0].text as string;
  };
  return { calls, wait, raised, chrome };
}

test("browser_wait_for_person: says whose turn it is on the page, sees what they do there, and never calls a person who acted idle", { skip: process.platform === "win32" }, async (t) => {
  const w = turnWindow();
  t.after(() => { w.chrome.kill("SIGKILL"); });
  await new Promise((r) => setTimeout(r, 300));
  const done = await w.wait({}, [{}, {}, { turn: turn({ done: true }) }]);
  assert.match(done, /^the person pressed Done \(enter the code\) — on https:\/\/a\.example\/\nTHE PAGE/);
  assert.deepEqual(w.raised, [w.chrome.pid], "the window comes to the front, once");
  const calls = w.calls();
  const looks = calls.filter((c: any) => c.steps?.some((s: any) => /Your turn/.test(s.eval ?? "")));
  assert.ok(looks.length >= 3 && looks.every((c: any) => c.label === null), "while it waits the program's own label (done — waiting for the next step) is not there");
  assert.match(looks[0].steps.at(-1).eval, /"Claude Desktop", "enter the code"/);
  assert.match(calls.at(-2).steps[0].eval, /delete w\[key\]/, "the bar goes before the page is read");
  assert.deepEqual([calls.at(-1).steps, calls.at(-1).label], [null, "Claude Desktop · web_browse"]);
  assert.match(await w.wait({}, [{}, { url: "https://a.example/home" }]), /now on https:\/\/a\.example\/home/);
  assert.match(await w.wait({}, [{}, { turn: turn({ typed: 6, idle: 3_000, sent: true }) }]), /sent the form/);
  const late = await w.wait({}, [{}, { turn: turn({ typed: 4, clicks: 1, idle: 100, field: true }) }]);
  assert.match(late, /still waiting after 15s for: enter the code\. So far the person clicked once and typed in the window; the page is https:\/\/a\.example\//);
  assert.match(await w.wait({}, [{}]), /has done nothing in the window yet/);
  // A condition is what was asked for: a click does not end it, their word does.
  assert.match(await w.wait({ until_gone: "#pw" }, [{}, { turn: turn({ clicks: 1, idle: 90_000 }) }]), /still waiting/);
  assert.match(await w.wait({ until_gone: "#pw" }, [{}, { turn: turn({ done: true }) }]), /pressed Done .*condition given is not met/);
  assert.match(await w.wait({ until_gone: "#pw" }, [{}, { count: 0 }]), /the person is done/);
  assert.match(await w.wait({ until_visible: "#in" }, [{ visible: true }]), /^already done/);
  // A page that runs no script of ours (a PDF): the address still counts, and nothing is claimed about the person.
  assert.match(await w.wait({}, [{ noScript: true }, { noScript: true, url: "https://a.example/2" }]), /now on https:\/\/a\.example\/2/);
  assert.match(await w.wait({}, [{ noScript: true }]), /could not be seen/);
  // Another field in place of reason (it held a password, 25 Dec 2026): asked again, and nothing of it reaches the page.
  const before = w.calls().length;
  assert.match(await w.wait({ reason: undefined, message: "log in with Secret1" }, [{}]), /needs reason: what the person must do[\s\S]*Nothing was shown/);
  assert.equal(w.calls().length, before);
});

test("the bar's words are one plain line, whatever the model writes", () => {
  const { look, end } = turnScripts("__k", "", `a\u202eb\n"); alert(1); ("${"x".repeat(400)}`);
  for (const js of [look, end]) assert.doesNotThrow(() => new Function(`return ${js}`));
  const args = JSON.parse(`[${/\)\((.*)\)$/s.exec(look)![1]}]`);
  assert.equal(args[1], "The AI app");
  assert.ok(args[2].length === 200 && args[2].startsWith('a b "); alert(1);') && args[2].endsWith("…"), args[2]);
});

test("the window is brought in front by its own process, on Windows without taking the keyboard, and a failure is quiet", async () => {
  const win = raiseCommand(4321, "win32")!;
  assert.equal(win.cmd, "powershell");
  assert.match(win.args.at(-1)!, /Get-Process -Id 4321\)\.MainWindowHandle[\s\S]*\(-1\)[\s\S]*\(-2\)/, "on top, then no longer held there");
  assert.match(raiseCommand(4321, "darwin")!.args.at(-1)!, /IgnoringOtherApps|runningApplicationWithProcessIdentifier\(4321\)/);
  assert.equal(raiseCommand(4321, "linux"), null);
  assert.equal(await raiseWindow(0), false);
  assert.equal(await raiseWindow(4321, (() => { throw new Error("no"); }) as any), false);
});

test("a page that does not open says so in plain words, with no Node trace; a step that failed keeps its log", () => {
  const trace = 'action 1: click text=Tea — ok\nnode:internal/modules/run_main:107\n    triggerUncaughtException(\n    ^\n\npage.goto: net::ERR_NAME_NOT_RESOLVED at https://nope.example/\nCall log:\n\u001b[2m  - navigating to "https://nope.example/", waiting until "domcontentloaded"\u001b[22m\n\n    at navigate (C:\\Users\\Agent\\.foldrun\\gallery\\tools\\web\\browse.mjs:3119:28) {\n  name: \'Error\'\n}\n\nNode.js v26.14.0\n';
  const said = shapeOutput({ code: 1, timedOut: false, stderr: trace, stdout: "" });
  assert.equal(said, "action 1: click text=Tea — ok\nnet::ERR_NAME_NOT_RESOLVED at https://nope.example/");
  assert.equal(withoutTrace("file:///x/browse.mjs:12\n  throw new Error('no');\n        ^\n\nError: no\n    at x (file:///x/browse.mjs:12:3)\n\nNode.js v26.1.0"), "no");
  const step = 'action 2: click #x — failed: locator.click: Timeout\nCall log:\n  - waiting for locator("#x")';
  assert.equal(withoutTrace(step), step);
});
