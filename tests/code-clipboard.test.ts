// An image on the clipboard pasted into koder (Hosein, 14 Dec 2026), and a paste that never acts as keys (Codex).
//   node --test tests/code-clipboard.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { serve, signIn } from "./fake-platform.ts";
import { hasPty } from "./pty-support.ts";
import { WS, repo, onTerminal, modelSse } from "./shared-pty-support.ts";

const { pasteClipboardImage, clipboardReader, isImagePasteKey, imagePasteKeyName, quotedPath } = await import("../src/code-clipboard.mjs");
const { withoutPasteControls } = await import("../src/code-session.mjs");
const PNG = "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082";
const node = (code: string) => ({ cmd: process.execPath, args: ["-e", code] });
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), "koder-clip-"));

test("the keys: Ctrl+V and Alt+V on their own; the hint names Alt+V where the terminal keeps Ctrl+V", async () => {
  for (const k of ["\x16", "\x1bv", "\x1bV"]) assert.equal(isImagePasteKey(k), true);
  for (const k of ["v", "\x16a", "\x1b", "\x1b[200~\x16\x1b[201~"]) assert.equal(isImagePasteKey(k), false);
  assert.equal(imagePasteKeyName("win32", false), "Alt+V");
  assert.equal(imagePasteKeyName("linux", true), "Alt+V");
  assert.equal(imagePasteKeyName("darwin", false), "Ctrl+V");
  assert.equal(quotedPath("C:\\Users\\a b\\x.png"), '"C:\\Users\\a b\\x.png"');
  assert.equal(quotedPath('/a/"b".png'), `'/a/"b".png'`);
  assert.match(quotedPath(`/a/"b'\nc.png`), /^file:\/\//, "neither quote holds it: a file: link");
  const { pathWords } = await import("../src/code-files.mjs");
  if (process.platform !== "win32") assert.equal(pathWords(quotedPath(`/a/"b'\nc.png`), "/")[0]?.file, `/a/"b'\nc.png`, "read back whole");
});

test("each system's reader, and why there is none", () => {
  const yes = () => true;
  const no = () => false;
  assert.equal((clipboardReader("darwin", {}, false, yes) as any).cmd, "osascript");
  assert.equal((clipboardReader("win32", { SystemRoot: "C:\\Windows" }, false, yes) as any).cmd, "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe", "by its full path");
  assert.ok((clipboardReader("win32", {}, false, yes) as any).args.includes("-STA"));

  assert.equal((clipboardReader("linux", { WAYLAND_DISPLAY: "w" }, false, yes) as any).cmd, "wl-paste");
  assert.equal((clipboardReader("linux", { DISPLAY: ":0" }, false, yes) as any).cmd, "xclip");
  assert.match((clipboardReader("linux", { DISPLAY: ":0" }, false, no) as any).none, /install xclip/);
  assert.match((clipboardReader("linux", {}, false, no) as any).none, /no clipboard here/);
  const r = clipboardReader("linux", { WAYLAND_DISPLAY: "w" }, false, yes) as any;
  assert.equal(r.list.pick("text/plain\nimage/jpeg\nimage/png"), "image/png");
  assert.equal(r.list.pick("text/plain\nimage/jpeg"), "image/jpeg");
  assert.equal(r.list.pick("text/plain"), null);
});

test("an image is saved to a new private file; text, nothing, too much, too slow and a missing helper are said", async () => {
  const d = dir();
  const ok = await pasteClipboardImage({ dir: d, reader: node(`process.stdout.write(Buffer.from("${PNG}","hex"))`) });
  assert.ok("file" in ok, JSON.stringify(ok));
  const file = (ok as any).file;
  assert.equal(fs.readFileSync(file).toString("hex"), PNG);
  assert.match(path.basename(file), /^clipboard-.*\.png$/);
  if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  const b64 = await pasteClipboardImage({ dir: d, reader: { ...node(`process.stdout.write(Buffer.from("${PNG}","hex").toString("base64"))`), decode: true } });
  assert.ok("file" in b64, "base64 from osascript decoded");
  assert.match((await pasteClipboardImage({ dir: d, reader: node(`process.stdout.write("hello")`) }) as any).error, /not an image/);
  assert.match((await pasteClipboardImage({ dir: d, reader: node(`process.exit(3)`) }) as any).error, /no image/);
  assert.match((await pasteClipboardImage({ dir: d, reader: node(`process.stdout.write(Buffer.from("${PNG}","hex").subarray(0, 20), () => process.kill(process.pid, "SIGKILL"))`) }) as any).error, /could not be read/, "half an image from a killed helper");
  assert.match((await pasteClipboardImage({ dir: d, max: 10, reader: node(`process.stdout.write(Buffer.from("${PNG}","hex"))`) }) as any).error, /larger/);
  assert.match((await pasteClipboardImage({ dir: d, ms: 200, reader: node(`setTimeout(()=>{},5000)`) }) as any).error, /in time/);
  assert.match((await pasteClipboardImage({ dir: d, reader: { cmd: "koder-no-such-helper", args: [] } }) as any).error, /not found/);
  assert.match((await pasteClipboardImage({ dir: d, signal: new AbortController().signal, reader: { cmd: "", args: [] } }) as any).error, /could not start|not found/, "a helper that cannot start is an answer, not a throw");
  assert.match((await pasteClipboardImage({ dir: d, reader: { ...node("process.exit(1)"), list: { ...node("process.exit(1)"), pick: () => "image/png" } } as any }) as any).error, /could not be read/);
  const stopped = new AbortController();
  stopped.abort();
  assert.match((await pasteClipboardImage({ dir: d, signal: stopped.signal, reader: node(`process.stdout.write(Buffer.from("${PNG}","hex"))`) }) as any).error, /stopped/);
  assert.match((await pasteClipboardImage({ dir: d, max: 50, reader: { ...node(`process.stdout.write(Buffer.from("${PNG}","hex").toString("base64"))`), decode: true } }) as any).error, /larger/, "decoded size checked");
  assert.match((await pasteClipboardImage({ dir: d, reader: { none: "install xclip" } as any }) as any).error, /install xclip/);
  // Only the one good file and the base64 one: a failure leaves nothing behind.
  assert.equal(fs.readdirSync(d).length, 2);
});

test("withoutPasteControls: a paste keeps its text, marks, tabs, line ends and UTF-8; drops every key", () => {
  const f = (s: string) => withoutPasteControls(Buffer.from(s, "utf8")).toString("utf8");
  assert.equal(f("\x1b[200~a\x04b\x03c\x16d\x7fe\tf\ng\rسلام\x1b[201~"), "\x1b[200~abcde\tf\ng\rسلام\x1b[201~");
  const same = Buffer.from("plain");
  assert.equal(withoutPasteControls(same), same, "nothing dropped: the same buffer");
  assert.equal(f("\x1b[Ax"), "[Ax", "an escape inside a paste is not a key");
});

// --- at a real terminal

async function platform() {
  const bodies: any[] = [];
  const s = await serve({
    "GET /v1/projects": () => ({ workspaces: [{ name: "desk" }] }),
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/source`]: () => ({ path: "agents/coder/agent.md", content: "---\nname: coder\nmodel: sonnet\n---\nYou code.\n", sha256: "x" }),
    "GET /v1/me": () => signIn(s.url, {}),
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "POST /v1/messages": (b) => {
      bodies.push(JSON.parse(String(b)));
      return modelSse([{ type: "text", text: "Done here." }]);
    },
  });
  return { s, bodies };
}
const userText = (body: any) => body.messages.at(-1).content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("a paste with Ctrl+D and Ctrl+C in it neither closes nor stops the prompt; its text is kept", { timeout: 60_000, skip: hasPty ? false : "no pty" }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const { s, bodies } = await platform();
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--url", s.url, "--token", "k"], home, { TERM: "xterm-256color" });
  try {
    await t.until(/❯ /, 0, 30_000);
    t.send("\x1b[200~\x04\x03pasted\x04 words\x1b[201~");
    await pause(600);
    assert.equal(bodies.length, 0);
    t.send("\r");
    await t.until(/Done here\./, 0, 20_000);
    assert.equal(userText(bodies[0]), "pasted words");
    await t.leave();
  } finally {
    t.child.kill("SIGKILL");
    s.close();
  }
});

for (const [label, key] of [["Ctrl+V", "\x16"], ["Alt+V", "\x1bv"]] as const) {
  test(`${label} puts the clipboard's image on the line as a path, and Enter asks what to do with it`, { timeout: 60_000, skip: hasPty ? false : "no pty" }, async () => {
    const d = repo();
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
    const { s, bodies } = await platform();
    const helper = JSON.stringify([process.execPath, "-e", `process.stdout.write(Buffer.from("${PNG}","hex"))`]);
    const t = onTerminal(["code", d, "--local", "--to", "desk", "--url", s.url, "--token", "k"], home, { TERM: "xterm-256color", FOLDRUN_CLIPBOARD_CMD: helper, XDG_STATE_HOME: path.join(home, "state") });
    try {
      await t.until(/❯ /, 0, 30_000);
      t.send("what is in");
      await pause(150);
      t.send(key);
      const at = await t.until(/clipboard-[^"]+\.png"/, 0, 15_000);
      await pause(300);
      t.send("\r");
      await t.until(/Send it to the model as it is/, at, 15_000);
      await pause(200);
      t.send("\x1b[B\x1b[B\r");
      await t.until(/Done here\./, at, 20_000);
      const last = bodies[0].messages.at(-1);
      assert.match(userText(bodies[0]), /^what is in "/);
      assert.equal(last.content.filter((b: any) => b.type === "image").length, 1, "the image went as it is");
      await t.leave();
    } finally {
      t.child.kill("SIGKILL");
      s.close();
    }
  });
}

test("words and Enter typed while the clipboard is read wait for the image: the message goes with it (Codex)", { timeout: 60_000, skip: hasPty ? false : "no pty" }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const { s, bodies } = await platform();
  const helper = JSON.stringify([process.execPath, "-e", `setTimeout(() => process.stdout.write(Buffer.from("${PNG}","hex")), 1200)`]);
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--url", s.url, "--token", "k"], home, { TERM: "xterm-256color", FOLDRUN_CLIPBOARD_CMD: helper, XDG_STATE_HOME: path.join(home, "state") });
  try {
    await t.until(/❯ /, 0, 30_000);
    t.send("\x16");
    await pause(100);
    t.send(" what is it");
    await pause(100);
    t.send("\r");
    await pause(500);
    assert.equal(bodies.length, 0, "nothing sent before the image is on the line");
    const at = await t.until(/Send it to the model as it is/, 0, 15_000);
    t.send("\x1b[B\x1b[B\r");
    await t.until(/Done here\./, at, 20_000);
    assert.match(userText(bodies[0]), /^"[^"]*clipboard-[^"]+\.png" what is it/);
    await t.leave();
  } finally {
    t.child.kill("SIGKILL");
    s.close();
  }
});

test("a key in one read with Enter, and a clipboard with no image: the Enter is not sent on, the words stay (Codex)", { timeout: 60_000, skip: hasPty ? false : "no pty" }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const { s, bodies } = await platform();
  const helper = JSON.stringify([process.execPath, "-e", `setTimeout(() => process.exit(3), 600)`]);
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--url", s.url, "--token", "k"], home, { TERM: "xterm-256color", FOLDRUN_CLIPBOARD_CMD: helper, XDG_STATE_HOME: path.join(home, "state") });
  try {
    await t.until(/❯ /, 0, 30_000);
    t.send("look\x16 here\r");
    await t.until(/no image on the clipboard/, 0, 15_000);
    await pause(800);
    assert.equal(bodies.length, 0, "the Enter typed meanwhile was not sent on");
    t.send("\r");
    await t.until(/Done here\./, 0, 20_000);
    assert.equal(userText(bodies[0]), "look here");
    await t.leave();
  } finally {
    t.child.kill("SIGKILL");
    s.close();
  }
});

test("a paste whose end mark never comes is over after a second: Enter sends again (Codex)", { timeout: 60_000, skip: hasPty ? false : "no pty" }, async () => {
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const { s, bodies } = await platform();
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--url", s.url, "--token", "k"], home, { TERM: "xterm-256color" });
  try {
    await t.until(/❯ /, 0, 30_000);
    t.send("\x1b[200~half a paste");
    await pause(1_800);
    t.send("\r");
    await t.until(/Done here\./, 0, 20_000);
    assert.match(userText(bodies[0]), /half a paste/);
    await t.leave();
  } finally {
    t.child.kill("SIGKILL");
    s.close();
  }
});
