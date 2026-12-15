// A file dropped or pasted on any terminal is found (Hosein, 14 Dec 2026: Windows paths were taken as text).
//   node --test tests/code-path-words.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const { pathOfWord, pathWords, filesIn, keepDropped } = await import("../src/code-files.mjs");
const win = { platform: "win32" as const, wsl: false };
const mac = { platform: "darwin" as const, wsl: false };
const wsl = { platform: "linux" as const, wsl: true, toWsl: (w: string) => w.replace(/^([A-Za-z]):[\\/]/, (_m, d: string) => `/mnt/${d.toLowerCase()}/`).replace(/\\/g, "/") };

test("Windows: drive paths, quoted or bare, a share, a file: URL, Git Bash's /c/ (when the drive is there)", () => {
  assert.equal(pathOfWord("C:\\Users\\a\\shot.png", false, "C:\\work", win), "C:\\Users\\a\\shot.png");
  assert.equal(pathOfWord("C:/Users/a/shot.png", false, "C:\\work", win), "C:\\Users\\a\\shot.png");
  assert.equal(pathOfWord("\\\\server\\share\\x.png", false, "C:\\work", win), null, "a share only with @: it connects to another computer");
  assert.equal(pathOfWord("\\\\server\\share\\x.png", true, "C:\\work", win), "\\\\server\\share\\x.png");
  assert.equal(pathOfWord("file://server/share/x.png", false, "C:\\work", win), null);
  assert.doesNotMatch(String(pathOfWord("~\\\\server\\share\\x.png", false, "C:\\work", win)), /^[\\/]{2}/, "nor one reached through ~\\");
  assert.equal(pathWords("C:/Users/Jane\\ Doe/shot.png", "C:\\work", win)[0]?.file, "C:\\Users\\Jane Doe\\shot.png", "C:/… unescapes \\ ");
  let asked = 0;
  pathWords("C:\\a\\b.js C:\\a\\c.obj C:\\a\\d.png", "/home/a", { ...wsl, toWsl: (w: string) => (asked++, wsl.toWsl(w)) });
  assert.equal(asked, 1, "only a kind foldrun reads is converted");
  asked = 0;
  pathWords(Array.from({ length: 30 }, (_, i) => `C:\\s\\${i}.png`).join(" "), "/home/a", { ...wsl, toWsl: (w: string) => (asked++, wsl.toWsl(w)) });
  assert.equal(asked, 10, "at most ten conversions a message");
  asked = 0;
  pathWords([...Array.from({ length: 12 }, () => "C:\\s\\same.png"), "C:\\s\\other.png"].join(" "), "/home/a", { ...wsl, toWsl: (w: string) => (asked++, wsl.toWsl(w)) });
  assert.equal(asked, 13, "the same path again is not counted against the ten");
  assert.equal(pathWords("/tmp/issue#42/shot.png", "/w", mac)[0]?.file, "/tmp/issue#42/shot.png", "a # in a file's name");
  if (process.platform !== "win32") assert.equal(pathWords("~//photos/shot.png", "/w", mac)[0]?.file, path.join(os.homedir(), "photos/shot.png"), "~// stays at home");
  assert.equal(pathWords("file:///tmp/a.p%6Eg", "/w", mac)[0]?.file, "/tmp/a.png", "an encoded extension");
  assert.equal(pathOfWord("file:///C:/Users/a%20b/x.png", false, "C:\\work", win), "C:\\Users\\a b\\x.png");
  assert.equal(pathOfWord(".\\shots\\x.png", false, "C:\\work", win), "C:\\work\\shots\\x.png");
  assert.equal(pathWords("C:\\work\\My\\ Photo.png", "C:\\w", win)[0]?.file, "C:\\work\\My Photo.png", "\\ is a space in a bare Windows path too");
  assert.equal(pathOfWord("C:foo.png", false, "C:\\work", win), null, "relative to a drive's folder: not taken");
  assert.equal(pathOfWord("x.png", false, "C:\\work", win), null, "a bare name is prose");
  assert.equal(pathOfWord("x.png", true, "C:\\work", win), "C:\\work\\x.png", "with @ it is a path");
  const [w] = pathWords('look "C:\\Users\\a b\\Screenshot 1.png" please', "C:\\work", win);
  assert.equal(w.file, "C:\\Users\\a b\\Screenshot 1.png");
});

test("WSL: a Windows path the terminal dropped is read where WSL has it", () => {
  assert.equal(pathOfWord("C:\\Users\\a\\shot.png", false, "/home/a", wsl), "/mnt/c/Users/a/shot.png");
  assert.equal(pathOfWord("file:///C:/Users/a/shot.png", false, "/home/a", wsl), "/mnt/c/Users/a/shot.png");
  assert.equal(pathOfWord("/mnt/c/x.png", false, "/home/a", wsl), "/mnt/c/x.png");
});

test("macOS and Linux: POSIX paths as before, file: URLs, never a Windows path or a link without its scheme", () => {
  assert.equal(pathOfWord("/Users/a/x.png", false, "/w", mac), "/Users/a/x.png");
  assert.equal(pathOfWord("file:///home/a/a%20b.png", false, "/w", mac), "/home/a/a b.png");
  assert.equal(pathOfWord("file://otherhost/x.png", false, "/w", mac), null, "another computer's file");
  assert.equal(pathOfWord("file:///x.png?x=1", false, "/w", mac), null);
  assert.equal(pathOfWord("file:///a%2fb.png", false, "/w", mac), null, "an encoded separator");
  assert.equal(pathOfWord("file://%zz", false, "/w", mac), null, "malformed");
  assert.equal(pathOfWord("C:\\x.png", false, "/w", mac), null);
  assert.equal(pathOfWord("file:///C:/x.png", false, "/w", mac), null, "a Windows file, off WSL");
  assert.equal(pathOfWord("//host/x.png", false, "/w", mac), null);
  assert.equal(pathWords("see `/tmp/x.png` here", "/w", mac).length, 0, "code in backquotes is an example");
  assert.equal(pathWords("/a/My\\ File.png", "/w", mac)[0].file, "/a/My File.png");
});

test("filesIn finds a file: URL and the copy of a drop keeps its own bytes", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "koder-pw-"));
  const f = path.join(root, "a b.png");
  fs.writeFileSync(f, "x");
  const found = filesIn(`what is this ${pathToFileURL(f).href}`, root);
  assert.equal(found.length, 1);
  assert.equal(found[0].real, fs.realpathSync(f));
  // Two drops of the same name at once are two copies, never one written over the other (macOS's folder).
  if (process.platform === "win32") return;
  const shots = path.join(root, "T/TemporaryItems/NSIRD_screencaptureui_1");
  const shots2 = path.join(root, "T/TemporaryItems/NSIRD_screencaptureui_2");
  fs.mkdirSync(shots, { recursive: true });
  fs.mkdirSync(shots2, { recursive: true });
  fs.writeFileSync(path.join(shots, "s.png"), "one");
  fs.writeFileSync(path.join(shots2, "s.png"), "two");
  const kept = path.join(root, "kept");
  const made = keepDropped(`${path.join(shots, "s.png")} ${path.join(shots2, "s.png")}`, kept);
  assert.equal(made.length, 2);
  assert.deepEqual(made.map((m: string) => fs.readFileSync(m, "utf8")).sort(), ["one", "two"]);
});
