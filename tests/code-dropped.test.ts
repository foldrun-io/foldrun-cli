// A screenshot dropped from macOS's thumbnail is kept the moment its path arrives (FOL-500).
//   node --test tests/code-dropped.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { execFileSync, spawn } from "node:child_process";
import { serve, raw, signIn } from "./fake-platform.ts";
import { hasPty } from "./pty-support.ts";

const { keepDropped, keptCopyOf, filesIn, watchDrops, pruneDropped, goneIn, withKeptCopies, filesAndGone } = await import("../src/code-files.mjs");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "koder-drop-"));
const keep = path.join(root, "kept");
const shotDir = path.join(root, "var/folders/ab/T/TemporaryItems/NSIRD_screencaptureui_XyZ");
fs.mkdirSync(shotDir, { recursive: true });
const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082", "hex");
const shot = path.join(shotDir, "Screenshot 2026-12-01 at 5.54.40 PM.png");

test("a path with escaped spaces is copied at once, and the message is read from the copy after the original is gone", () => {
  fs.writeFileSync(shot, png);
  const made = keepDropped(`${shot.replace(/ /g, "\\ ")} `, keep);
  assert.equal(made.length, 1);
  assert.ok(made[0].startsWith(keep));
  fs.rmSync(shot);
  const found = filesIn(shot.replace(/ /g, "\\ "), root);
  assert.equal(found.length, 1);
  assert.equal(found[0].kind, "image");
  assert.equal(found[0].real, fs.realpathSync(made[0]));
  assert.ok(keptCopyOf(shot));
});

test("a quoted path is kept too, and an ordinary file is left alone", () => {
  const other = path.join(shotDir, "b b.png");
  fs.writeFileSync(other, png);
  assert.equal(keepDropped(`'${other}'`, keep).length, 1);
  const plain = path.join(root, "plain.png");
  fs.writeFileSync(plain, png);
  assert.equal(keepDropped(plain, keep).length, 0);
});

test("watching stdin copies a drop without taking the data from the reader", async () => {
  const other = path.join(shotDir, "c.png");
  fs.writeFileSync(other, png);
  const input = new PassThrough();
  process.env.XDG_STATE_HOME = path.join(root, "state");
  watchDrops(input as never);
  const got: string[] = [];
  input.on("data", (d) => got.push(String(d)));
  input.write(`${other} `);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(got.join(""), `${other} `);
  fs.rmSync(other);
  assert.ok(keptCopyOf(other));
});

test("old copies are pruned", () => {
  const f = path.join(keep, "old.png");
  fs.writeFileSync(f, png);
  pruneDropped(keep, Date.now() + 4 * 24 * 3600_000);
  assert.ok(!fs.existsSync(f));
});

test("a file the message names that is gone, with no kept copy, is found to be said; a kept one, a present one and prose are not (FOL-500)", () => {
  const gone = path.join(shotDir, "Screenshot gone.png");
  const kept = path.join(shotDir, "kept.png");
  fs.writeFileSync(kept, png);
  keepDropped(kept, keep);
  fs.rmSync(kept);
  const here = path.join(root, "here.png");
  fs.writeFileSync(here, png);
  const missingPlain = path.join(root, "nope.pdf");
  const r = goneIn(`look at ${gone.replace(/ /g, "\\ ")} and '${kept}' and ${here} and ${missingPlain} and notes.png and /usr/bin`, root);
  assert.deepEqual(r.map((g: { file: string; shot: boolean }) => [g.file, g.shot]), [[gone, true], [missingPlain, false]]);
});

test("goneIn leaves out examples in backquotes and scheme-less links, counts a dangling link, names every one, and calls only the thumbnail's folder a screenshot (FOL-500, Codex)", () => {
  const block = "```\ncp ./example.png ./output.png\n```";
  assert.deepEqual(goneIn(`${block} and \`./x.png\` and //cdn.example.com/logo.png`, root), []);
  const link = path.join(root, "dangling.png");
  fs.symlinkSync(path.join(root, "no-target.png"), link);
  const temp = path.join(root, "TemporaryItems/report.pdf");
  const many = Array.from({ length: 7 }, (_, i) => path.join(root, `m${i}.png`));
  const r = goneIn(`${link} ${temp} ${many.join(" ")}`, root);
  assert.equal(r.length, 9, "every one, past the five a message reads");
  assert.deepEqual(r.slice(0, 2).map((g: { file: string; shot: boolean }) => [g.file, g.shot]), [[link, false], [temp, false]]);
});

function sse(content: Array<{ type: "text"; text: string }>) {
  const ev = (e: Record<string, unknown>) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
  let out = ev({ type: "message_start", message: { id: "m", model: "claude-sonnet-test", usage: { input_tokens: 100, output_tokens: 1 } } });
  content.forEach((b, index) => {
    out += ev({ type: "content_block_start", index, content_block: { type: "text", text: "" } });
    out += ev({ type: "content_block_delta", index, delta: { type: "text_delta", text: b.text } });
    out += ev({ type: "content_block_stop", index });
  });
  out += ev({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 5 } });
  out += ev({ type: "message_stop" });
  return raw(out, "text/event-stream");
}

test("on a terminal: a screenshot path that macOS already removed is said when the message is sent, not passed over (FOL-500)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "koder-drop-pty-"));
  execFileSync("git", ["-C", d, "init", "-q"]);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const gone = path.join(root, "var/folders/zz/T/TemporaryItems/NSIRD_screencaptureui_Q/Screenshot 2026-12-03 at 9.00.00 AM.png");
  const WS = "/v1/projects/desk";
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-dp/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": () => sse([{ type: "text", text: "Seen." }]),
  });
  const env = { ...process.env };
  delete env.BASH_ENV;
  delete env.ENV;
  const cli = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");
  const child = spawn("python3", ["-c", "import pty,sys; sys.exit(pty.spawn(sys.argv[1:]) >> 8)", (process.env.KODER_RUNTIME || process.execPath), cli, "code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-dp", "--url", s.url, "--token", "k"], {
    env: { ...env, FOLDRUN_CODE_SANDBOX: "off", FOLDRUN_CODE_CLOUD_AT_MEMORY: "0", FOLDRUN_CODE_RESOURCES: "off", FOLDRUN_HOME: home, XDG_STATE_HOME: path.join(home, "state"), FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", SHELL: "/bin/sh", TERM: "dumb", COLUMNS: "200" },
  });
  let out = "";
  child.stdout.on("data", (x) => (out += x));
  child.stderr.on("data", (x) => (out += x));
  const until = async (re: RegExp, from = 0, ms = 20_000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const m = re.exec(out.slice(from));
      if (m) return from + m.index + m[0].length;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`waited for ${re} — the screen:\n${out}`);
  };
  try {
    let at = await until(/\w ❯ /);
    child.stdin.write(`what is in ${gone.replace(/ /g, "\\ ")}`);
    await new Promise((r) => setTimeout(r, 100));
    child.stdin.write("\r");
    at = await until(/Screenshot 2026-12-03 at 9\.00\.00 AM\.png was deleted before it was sent — macOS removes a screenshot's file soon after its thumbnail goes; only its path goes with this message: drop or paste it again/, at, 20_000);
    at = await until(/Seen\./, at, 30_000);
    child.stdin.write("/quit\r");
  } finally {
    setTimeout(() => child.kill(), 3000).unref();
    await new Promise((r) => child.on("close", r));
    s.close();
  }
});

test("a screenshot name with macOS's narrow no-break space before AM is one path: kept when dropped, said when gone (FOL-500, Codex)", () => {
  const name = "Screenshot 2026-12-03 at 9.00.00\u202fAM.png";
  const shot = path.join(shotDir, name);
  fs.writeFileSync(shot, png);
  const typed = shot.replace(/ /g, "\\ ");
  keepDropped(typed, keep);
  assert.ok(keptCopyOf(shot), "copied whole");
  fs.rmSync(shot);
  const gone = path.join(shotDir, "Other 9.01.00\u202fPM.png");
  assert.deepEqual(goneIn(`see ${gone.replace(/ /g, "\\ ")}`, root).map((g: { file: string }) => g.file), [gone]);
});

/** The default copy folder, under a scratch XDG_STATE_HOME, for what copies with no folder given. */
function inStateHome<T>(fn: (state: string) => T): T {
  const was = process.env.XDG_STATE_HOME;
  const state = fs.mkdtempSync(path.join(os.tmpdir(), "koder-state-"));
  process.env.XDG_STATE_HOME = state;
  try {
    return fn(state);
  } finally {
    if (was === undefined) delete process.env.XDG_STATE_HOME;
    else process.env.XDG_STATE_HOME = was;
  }
}

test("a message sent into a running turn names the kept copy, not the path macOS empties; backquoted code is left as written (FOL-500)", () => {
  inStateHome((state) => {
    const f = path.join(shotDir, "Screenshot mid turn\u202fPM.png");
    fs.writeFileSync(f, png);
    const typed = f.replace(/ /g, "\\ ");
    const sent = withKeptCopies(`look at ${typed} — not \`${f}\``, root);
    fs.rmSync(f);
    const copy = keptCopyOf(f);
    assert.ok(copy && copy.startsWith(path.join(state, "foldrun-dropped")), "copied when sent, into koder's folder");
    assert.ok(sent.startsWith(`look at '${copy}'`), sent);
    assert.ok(sent.endsWith(`— not \`${f}\``), "the example in backquotes is as written");
    assert.equal(fs.readFileSync(copy).equals(png), true, "the copy holds the screenshot after the original went");
    assert.equal(withKeptCopies("nothing dropped here", root), "nothing dropped here");
  });
});

test("at the prompt a dropped file still there is copied when the message is checked, and read from that copy (FOL-500, Codex)", () => {
  inStateHome((state) => {
    const f = path.join(shotDir, "Screenshot at the prompt.png");
    fs.writeFileSync(f, png);
    const { found, gone } = filesAndGone(f.replace(/ /g, "\\ "), root);
    // macOS empties the folder now, after the check: what is attached is the copy taken at it.
    fs.rmSync(f);
    assert.equal(gone.length, 0);
    assert.equal(found.length, 1);
    assert.ok(found[0].file.startsWith(path.join(state, "foldrun-dropped")), found[0].file);
    assert.ok(fs.existsSync(found[0].real));
    // And one gone before the lookup is said, never skipped.
    const g = path.join(shotDir, "never here.png");
    const r = filesAndGone(g.replace(/ /g, "\\ "), root);
    assert.deepEqual([r.found.length, r.gone.map((x: { file: string }) => x.file)], [0, [g]]);
  });
});

test("on a terminal: a screenshot path sent into a running turn reaches the agent as the kept copy, after macOS removed it (FOL-500)", { skip: hasPty ? false : "needs python3's pty", timeout: 120_000 }, async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "koder-drop-mid-"));
  execFileSync("git", ["-C", d, "init", "-q"]);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const state = path.join(home, "state");
  const tmpShots = path.join(root, "var/folders/mid/T/TemporaryItems/NSIRD_screencaptureui_M");
  fs.mkdirSync(tmpShots, { recursive: true });
  const f = path.join(tmpShots, "Screenshot 2026-12-03 at 9.05.00 AM.png");
  fs.writeFileSync(f, png);
  const bodies: string[] = [];
  let release = () => {};
  const firstHeld = new Promise<void>((r) => (release = r));
  const WS = "/v1/projects/desk";
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-dm/messages`]: () => ({ messages: [] }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    // The first reply waits until the screenshot was sent in and removed: the turn is running meanwhile.
    "POST /v1/messages": async (body: string) => {
      bodies.push(body);
      if (bodies.length === 1) await firstHeld;
      return sse([{ type: "text", text: bodies.length === 1 ? "Working." : "Seen it." }]);
    },
  });
  const env = { ...process.env };
  delete env.BASH_ENV;
  delete env.ENV;
  const cli = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");
  const child = spawn("python3", ["-c", "import pty,sys; sys.exit(pty.spawn(sys.argv[1:]) >> 8)", (process.env.KODER_RUNTIME || process.execPath), cli, "code", d, "--local", "--no-sandbox", "--to", "desk", "--context", "code-dm", "--url", s.url, "--token", "k"], {
    env: { ...env, FOLDRUN_CODE_SANDBOX: "off", FOLDRUN_CODE_CLOUD_AT_MEMORY: "0", FOLDRUN_CODE_RESOURCES: "off", FOLDRUN_HOME: home, XDG_STATE_HOME: state, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", SHELL: "/bin/sh", TERM: "dumb", COLUMNS: "200" },
  });
  let out = "";
  child.stdout.on("data", (x) => (out += x));
  child.stderr.on("data", (x) => (out += x));
  const until = async (re: RegExp, from = 0, ms = 20_000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const m = re.exec(out.slice(from));
      if (m) return from + m.index + m[0].length;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`waited for ${re} — the screen:\n${out}`);
  };
  try {
    let at = await until(/\w ❯ /);
    child.stdin.write("start\r");
    at = await until(/Enter: tell the agent now/, at, 20_000);
    child.stdin.write(f.replace(/ /g, "\\ "));
    await new Promise((r) => setTimeout(r, 300));
    child.stdin.write("\r");
    at = await until(/the agent reads it after what it is doing now/, at, 20_000);
    // macOS empties its folder before the agent gets to the message.
    fs.rmSync(f);
    release();
    at = await until(/Seen it\./, at, 30_000);
    const second = bodies[1] ?? "";
    assert.ok(second.includes(path.join(state, "foldrun-dropped")), `the agent gets the copy's path: ${second.slice(-600)}`);
    assert.ok(!second.includes(JSON.stringify(f).slice(1, -1)), "and not the path macOS emptied");
    child.stdin.write("/quit\r");
  } finally {
    setTimeout(() => child.kill(), 3000).unref();
    await new Promise((r) => child.on("close", r));
    s.close();
  }
});

test("the copy is a path the agent may open: never inside foldrun's own folders, in the XDG layout too (FOL-500, Codex)", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "koder-xdg-home-"));
  const state = path.join(home, "state");
  const f = path.join(shotDir, "Screenshot for the agent.png");
  fs.writeFileSync(f, png);
  const script = `
    const files = await import(${JSON.stringify(new URL("../src/code-files.mjs", import.meta.url).href)});
    const cmds = await import(${JSON.stringify(new URL("../src/commands.mjs", import.meta.url).href)});
    const sent = files.withKeptCopies(${JSON.stringify(f.replace(/ /g, "\\ "))}, ${JSON.stringify(home)});
    const copy = sent.replace(/^'|'$/g, "");
    process.stdout.write(JSON.stringify({ copy, why: cmds.ownFolderCall({ dir: ${JSON.stringify(home)}, sandboxOff: true }, "Read", { file_path: copy }) }));`;
  const env: Record<string, string | undefined> = { ...process.env, HOME: home, XDG_STATE_HOME: state };
  delete env.FOLDRUN_HOME;
  const r = JSON.parse(execFileSync((process.env.KODER_RUNTIME || process.execPath), ["--input-type=module", "-e", script], { env: env as NodeJS.ProcessEnv, encoding: "utf8" }));
  assert.ok(r.copy.startsWith(path.join(state, "foldrun-dropped")), r.copy);
  assert.equal(r.why, "", "Read of the copy is not refused as foldrun's own");
});
