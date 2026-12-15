// Files named in a foldrun code message (FOL-268): an image, a recording, a
// video or a document — `@path`, or a path dropped or pasted into the line —
// read into text on foldrun's servers, so the model is sent words, not the
// file. Text files are left alone: the agent reads those itself.

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** @typedef {"image" | "audio" | "video" | "document"} FileKind */

/** @type {Record<string, FileKind>} */
const KIND_BY_EXT = {
  png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", heic: "image", tif: "image", tiff: "image", bmp: "image",
  mp3: "audio", wav: "audio", m4a: "audio", ogg: "audio", oga: "audio", opus: "audio", flac: "audio", aac: "audio",
  mp4: "video", mov: "video", mkv: "video", webm: "video", avi: "video", m4v: "video",
  pdf: "document", docx: "document", doc: "document", pptx: "document", xlsx: "document", odt: "document", odp: "document", ods: "document", rtf: "document", epub: "document",
};

/** Which file this is and as it was: device, inode, size and change times — an inode number freed and reused at
 *  once (CI's filesystem did) is not taken for the same file. @param {fs.Stats} st */
function fileIdentity(st) {
  return `${st.dev}:${st.ino}:${st.size}:${st.mtimeMs}:${st.ctimeMs}`;
}

// A file dropped on the terminal that macOS removes within seconds — the floating screenshot thumbnail lives in
// /var/folders/…/TemporaryItems/NSIRD_screencaptureui_*/ and is gone before Enter (owner, 1 Dec 2026; FOL-500). The
// moment its path reaches the line it is copied, and the message is read from the copy.

/** Where kept copies were first put: inside foldrun's state folder in the XDG layout, which the agent may not read. */
function droppedDirBefore(env = process.env, home = os.homedir()) {
  const base = typeof env.XDG_STATE_HOME === "string" && path.isAbsolute(env.XDG_STATE_HOME) ? env.XDG_STATE_HOME : path.join(home, ".local", "state");
  return path.join(base, "foldrun", "dropped");
}

/**
 * Where kept copies go: beside foldrun's state folder, never inside it — in the XDG layout that folder holds the
 * sign-in, and the agent is refused every path in it, so a copy there could not be opened by the agent a message
 * sent into a running turn names it to (Codex).
 */
export function droppedDir(env = process.env, home = os.homedir()) {
  const base = typeof env.XDG_STATE_HOME === "string" && path.isAbsolute(env.XDG_STATE_HOME) ? env.XDG_STATE_HOME : path.join(home, ".local", "state");
  return path.join(base, "foldrun-dropped");
}
const DROP_KEEP_MS = 3 * 24 * 3600_000;
const DROP_BYTES_MAX = 100 * 1024 * 1024;
/** Paths inside a volatile temp folder, with "\ " or whole quotes for spaces; macOS's narrow no-break space before
 *  AM/PM in a screenshot's name is part of the path, though \s counts it as a space (Codex). */
const VOLATILE = /(?:'(\/[^'\n]*\/TemporaryItems\/[^'\n]+)'|"(\/[^"\n]*\/TemporaryItems\/[^"\n]+)"|(\/(?:\\ |\u202f|[^\s'"\\])*\/TemporaryItems\/(?:\\ |\u202f|[^\s'"\\])+))/g;
/** @type {Map<string, string>} original path -> kept copy */
const keptCopies = new Map();

/** Copy what the text names in a volatile folder, now. Returns the copies made. @param {string} text */
export function keepDropped(text, dir = droppedDir()) {
  /** @type {string[]} */
  const made = [];
  if (!text.includes("/TemporaryItems/")) return made;
  for (const m of text.matchAll(VOLATILE)) {
    const orig = (m[1] ?? m[2] ?? (m[3] ?? "").replace(/\\ /g, " ")).trim();
    if (!orig || keptCopies.has(orig) || !fileKindOf(orig)) continue;
    try {
      const st = fs.statSync(orig);
      if (!st.isFile() || st.size > DROP_BYTES_MAX) continue;
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      // A name no other drop can have, and never written over: two drops in the same millisecond keep their own bytes.
      const to = path.join(dir, `${Date.now()}-${crypto.randomBytes(4).toString("hex")}-${path.basename(orig).replace(/[^\w.\- ]/g, "_")}`);
      fs.copyFileSync(orig, to, fs.constants.COPYFILE_EXCL);
      keptCopies.set(orig, to);
      made.push(to);
    } catch {
      /* already gone, or unreadable: the line is read as before */
    }
  }
  return made;
}

/** The kept copy of a path that was dropped, when there is one. @param {string} file */
export function keptCopyOf(file) {
  const to = keptCopies.get(file);
  return to && fs.existsSync(to) ? to : undefined;
}

/** Copies older than three days go, so the folder never grows. */
export function pruneDropped(dir = droppedDir(), now = Date.now()) {
  try {
    for (const f of fs.readdirSync(dir)) {
      const full = path.join(dir, f);
      try { if (now - fs.statSync(full).mtimeMs > DROP_KEEP_MS) fs.rmSync(full, { force: true }); } catch { /* next */ }
    }
  } catch { /* none yet */ }
}

let watching = false;
/**
 * Look at every chunk the terminal sends, before the line reads it, and keep what it drops at once. The chunk is only
 * looked at — the stream is not paused, read or changed. A path cut across two chunks is joined from the last 1 KB.
 * @param {NodeJS.ReadStream} stdin
 */
export function watchDrops(stdin = process.stdin) {
  if (watching) return;
  watching = true;
  pruneDropped();
  // The copies left where they were first put go the same way.
  pruneDropped(droppedDirBefore());
  const emit = stdin.emit;
  let tail = "";
  stdin.emit = function (/** @type {any} */ ev, /** @type {any} */ ...a) {
    if (ev === "data") {
      try {
        const text = typeof a[0] === "string" ? a[0] : Buffer.isBuffer(a[0]) ? a[0].toString("utf8") : "";
        if (text) {
          keepDropped(tail + text);
          tail = (tail + text).slice(-1024);
        }
      } catch { /* never in the way of a key */ }
    }
    return emit.call(this, ev, ...a);
  };
}

/**
 * The files a message names (as filesIn reads them) that are not there and have no kept copy (FOL-500): said to the
 * person when the message is sent, never passed over without a word. `shot` when it was a screenshot's thumbnail
 * file (macOS's screencaptureui folder), which is the usual reason. Code in backquotes is an example, not a file to
 * send: left out (Codex). A link that points at nothing counts as gone.
 * @param {string} line @param {string} dir
 * @returns {Array<{ raw: string, file: string, shot: boolean }>}
 */
export function goneIn(line, dir) {
  /** @type {Array<{ raw: string, file: string, shot: boolean }>} */
  const out = [];
  const seen = new Set();
  for (const w of pathWords(line, dir)) {
    if (!fileKindOf(w.file)) continue;
    if (seen.has(w.file) || keptCopyOf(w.file)) continue;
    seen.add(w.file);
    try {
      fs.statSync(w.file);
    } catch (err) {
      if (/** @type {any} */ (err)?.code === "ENOENT") out.push({ raw: w.word, file: w.file, shot: /\/TemporaryItems\/NSIRD_screencaptureui_/.test(w.file) });
    }
  }
  return out;
}

/**
 * A message sent into a running turn, with each dropped path that has a kept copy written as the copy's path (FOL-500,
 * owner 29 Nov 2026): such a message is never read for files, so the agent gets the text — and the original is
 * already gone by the time it reads it. Dropped files still there are copied now first. Code in backquotes is left
 * as it is.
 * @param {string} line @param {string} dir
 * @returns {string}
 */
export function withKeptCopies(line, dir) {
  if (!String(line).includes("/TemporaryItems/")) return line;
  keepDropped(line);
  const re = /(^|\s)(@?)(?:"([^"\n]+)"|'([^'\n]+)'|((?:\\ |\u202f|[^\s])+))/g;
  // Where backquoted code runs, so a path inside it is left as written.
  /** @type {Array<[number, number]>} */
  const code = [...String(line).matchAll(/```[\s\S]*?(?:```|$)|`[^`\n]*`/g)].map((m) => [m.index ?? 0, (m.index ?? 0) + m[0].length]);
  let out = "";
  let from = 0;
  for (const m of String(line).matchAll(re)) {
    const start = (m.index ?? 0) + m[1].length + m[2].length;
    const end = (m.index ?? 0) + m[0].length;
    if (code.some(([a, b]) => start < b && end > a)) continue;
    const word = m[3] ?? m[4] ?? (m[5] ?? "").replace(/\\ /g, " ");
    if (!word || !word.includes("/TemporaryItems/")) continue;
    const copy = keptCopyOf(path.resolve(dir, word));
    if (!copy) continue;
    out += line.slice(from, start) + (/[\s'"\\]/.test(copy) ? `'${copy.replace(/'/g, "'\\''")}'` : copy);
    from = end;
  }
  return out + line.slice(from);
}

/**
 * The files a message at the prompt names, and those it names that are gone (FOL-500): dropped files still there are
 * copied first and read from the copy; the gone check comes after the lookup, so a file that went in between is said,
 * never skipped without a word (Codex).
 * @param {string} line @param {string} dir
 */
export function filesAndGone(line, dir) {
  keepDropped(line);
  const found = filesIn(line, dir);
  return { found, gone: goneIn(line, dir) };
}

/** Whether this is Linux under WSL, where a Windows path dropped in the terminal names a file under /mnt. */
export function isWsl(env = process.env, release = os.release()) {
  return process.platform === "linux" && (Boolean(env.WSL_DISTRO_NAME) || /microsoft/i.test(release));
}

/** @type {Map<string, string | null>} */
const wslPaths = new Map();
/** A Windows path as WSL names it (`wslpath -u`), or null. @param {string} win */
function wslPathOf(win) {
  if (!wslPaths.has(win)) {
    const r = spawnSync("wslpath", ["-u", win], { encoding: "utf8", timeout: 2_000, stdio: ["ignore", "pipe", "ignore"] });
    const got = r.status === 0 ? String(r.stdout).trim() : "";
    wslPaths.set(win, got.startsWith("/") ? got : null);
  }
  return wslPaths.get(win) ?? null;
}

/** A file: link's path, decoded ("" when it is not one). @param {string} word */
function urlPathOf(word) {
  try {
    return decodeURIComponent(new URL(word).pathname);
  } catch {
    return "";
  }
}

/** A Windows drive path, C:\… or C:/… (never C:foo, which is relative to that drive's folder). */
const DRIVE = /^[A-Za-z]:[\\/]/;
/** A Windows share, \\server\share\… (a server and a share both). */
const UNC = /^\\\\[^\\/\s]+\\[^\\/\s]+/;

/**
 * Where a word of a message points, as this computer names it, or null when it is not a path here. Bare words count
 * only when they look like a path (dropped or pasted, not prose); `@` takes any. Forms: POSIX (/…, ~/…, ./…, ../…),
 * Windows (C:\…, C:/…, \\server\share\…, .\…, ~\…), file: URLs, Git Bash's /c/… on Windows, and a Windows path
 * under WSL (wslpath). Every terminal drops one of these: Terminal and iTerm a POSIX path with \ before spaces, GNOME
 * a quoted one or a file: URL, Windows Terminal and conhost a Windows path, quoted when it has a space.
 * @param {string} word @param {boolean} at @param {string} dir
 * @param {{ platform?: NodeJS.Platform, wsl?: boolean, toWsl?: (w: string) => string | null }} [o]
 */
export function pathOfWord(word, at, dir, o = {}) {
  const got = pathOf(word, at, dir, o);
  // A share is checked where the word leads, not how it begins (~\\… or .\\… can lead to one too): only with @ (Codex).
  if (got && !at && (o.platform ?? process.platform) === "win32" && /^[\\/]{2}/.test(got)) return null;
  return got;
}

/** @param {string} word @param {boolean} at @param {string} dir @param {{ platform?: NodeJS.Platform, wsl?: boolean, toWsl?: (w: string) => string | null }} o */
function pathOf(word, at, dir, o) {
  const platform = o.platform ?? process.platform;
  const win = platform === "win32";
  const wsl = o.wsl ?? isWsl();
  const p = win ? path.win32 : path.posix;
  if (/^file:/i.test(word)) {
    let u;
    try {
      u = new URL(word);
    } catch {
      return null;
    }
    // A file on this computer, or a share on Windows; never a query or fragment, never an encoded separator.
    if (u.protocol !== "file:" || u.search || u.hash || /%2f|%5c|%00/i.test(u.pathname)) return null;
    // Another computer's file (a share): only when named with @ — reading it connects to that computer, with this
    // person's Windows sign-in, and a share that does not answer holds the prompt (Codex).
    if (u.hostname && u.hostname !== "localhost" && (!win || !at)) return null;
    try {
      const local = fileURLToPath(u, { windows: win });
      if (win) return p.resolve(local);
      // file:///C:/… read the POSIX way is /C:/…: a Windows file, which only WSL can reach.
      if (/^\/[A-Za-z]:\//.test(local)) return wsl ? (o.toWsl ?? wslPathOf)(local.slice(1)) : null;
      return p.resolve(local);
    } catch {
      return null;
    }
  }
  // A share likewise only with @ (Codex): a path in text is never a reason to reach another computer.
  if (UNC.test(word) && !at) return null;
  if (DRIVE.test(word) || UNC.test(word)) {
    if (win) return p.resolve(word);
    return wsl ? (o.toWsl ?? wslPathOf)(word) : null;
  }
  // Git Bash (mintty) names C:\Users as /c/Users; Node on Windows does not.
  if (win && /^\/[A-Za-z]\//.test(word)) {
    const drive = `${word[1].toUpperCase()}:\\`;
    if (fs.existsSync(drive)) return p.resolve(drive, word.slice(3));
  }
  if (/^~[/\\]/.test(word) && (word[1] === "/" || win)) return p.resolve(os.homedir(), word.slice(2).replace(/^[\\/]+/, ""));
  // `//host/x.png` is a link without its scheme, not a file.
  if (word.startsWith("//")) return null;
  const looks = /^(\/|\.{1,2}\/)/.test(word) || (win && /^\.{1,2}\\/.test(word));
  if (!at && !looks) return null;
  return p.resolve(dir, word);
}

/**
 * Every word of a message that names a path here, in order (FOL-268), with where it is in the line. Code in
 * backquotes is an example, not a file to send: left out (Codex). `@` before a word takes it as a path whatever it
 * looks like. Quoted ('…', "…") or bare, where "\ " is a space — except in a Windows path, whose \ is its own.
 * @param {string} line @param {string} dir
 * @returns {Array<{ raw: string, word: string, at: boolean, file: string, start: number, end: number }>}
 */
export function pathWords(line, dir, o = {}) {
  const text = String(line);
  const out = [];
  /** @type {Array<[number, number]>} */
  const code = [...text.matchAll(/```[\s\S]*?(?:```|$)|`[^`\n]*`/g)].map((m) => [m.index ?? 0, (m.index ?? 0) + m[0].length]);
  // @"…", @'…', '…', "…", or a run of non-space characters where "\ " is a space.
  const re = /(^|\s)(@?)(?:"([^"\n]+)"|'([^'\n]+)'|((?:\\ |\u202f|[^\s])+))/g;
  // Spans and words both come in order: one pass over the spans (a long paste stays linear, Codex).
  let span = 0;
  /** @type {Set<string>} */
  const converted = new Set();
  for (const m of text.matchAll(re)) {
    const start = (m.index ?? 0) + m[1].length;
    const end = (m.index ?? 0) + m[0].length;
    while (span < code.length && code[span][1] <= start) span++;
    if (span < code.length && code[span][0] < end) continue;
    const at = m[2] === "@";
    const bare = m[5];
    // A native Windows path keeps its \ as separators; C:/… written with "\ " for a space is unescaped as on POSIX (Codex).
    const windowsLike = bare !== undefined && (/^[A-Za-z]:\\/.test(bare) || UNC.test(bare) || /^\.{1,2}\\|^~\\/.test(bare));
    const word = m[3] ?? m[4] ?? (windowsLike ? bare : (bare ?? "").replace(/\\ /g, " "));
    // Only a kind foldrun reads is looked up at all: a log full of .js and .obj paths starts no wslpath (Codex). A
    // file: link by its decoded path; any other word as written (a # or ? is part of a file's name there).
    if (!word || !fileKindOf(/^file:/i.test(word) ? urlPathOf(word) : word)) continue;
    // At most ten Windows paths converted through wslpath for one message: each is a program run (Codex).
    const file = pathOfWord(word, at, dir, { ...o, toWsl: (w) => {
      // The same path again costs nothing: ten distinct ones a message.
      if (!converted.has(w)) {
        if (converted.size >= 10) return null;
        converted.add(w);
      }
      return (o.toWsl ?? wslPathOf)(w);
    } });
    if (!file) continue;
    out.push({ raw: `${m[2]}${m[3] !== undefined ? `"${m[3]}"` : m[4] !== undefined ? `'${m[4]}'` : m[5]}`, word, at, file, start, end });
  }
  return out;
}

/** @typedef {{ raw: string, file: string, real: string, link: boolean, inside: boolean, id: string, kind: FileKind, bytes: number, typed: boolean }} FoundFile */

/** At most this many files are taken from one message. */
export const FILES_MAX = 5;
/** The largest file sent to be read: the platform's own upload limit is the real one. */
export const FILE_BYTES_MAX = 200 * 1024 * 1024;

/** @param {string} file @returns {FileKind | null} */
export function fileKindOf(file) {
  const ext = path.extname(file).slice(1).toLowerCase();
  return KIND_BY_EXT[ext] ?? null;
}

/**
 * The files a message names: `@path` (quoted, or with `\ ` for a space), or a
 * whole word that is a path to a file — what a terminal pastes when a file is
 * dropped on it ('/Users/a/My File.png', /Users/a/My\ File.png, ~/x.pdf).
 * Only existing files of a kind foldrun reads; each once, in order.
 * @param {string} line @param {string} dir the session's folder, for a relative @path
 * `real` is where its bytes are (a link followed); `typed` is true for an `@path` inside the folder — the only
 * kind a choice kept "every time" may answer for, so a path in pasted text is always asked about (Codex).
 * `link` is true when the named file is itself a link; `inside` when its bytes are inside the folder; `id` is
 * the file's identity as found, so what is read after the person chose is the file they chose (Codex).
 * @returns {Array<FoundFile>}
 */
export function filesIn(line, dir) {
  /** @type {Array<FoundFile>} */
  const out = [];
  const seen = new Set();
  for (const w of pathWords(line, dir)) {
    const at = w.at;
    const kind = fileKindOf(w.file);
    if (!kind) continue;
    let file = w.file;
    // Dropped from a folder macOS empties at once: the copy made when it arrived.
    file = keptCopyOf(file) ?? file;
    let st;
    let real;
    let link = false;
    try {
      link = fs.lstatSync(file).isSymbolicLink();
      real = fs.realpathSync(file);
      st = fs.statSync(real);
    } catch {
      continue;
    }
    if (!st.isFile() || seen.has(real)) continue;
    seen.add(real);
    let root = dir;
    try {
      root = fs.realpathSync(dir);
    } catch {
      /* the folder as given */
    }
    const rel = path.relative(root, real);
    const inside = rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
    // A hidden file or folder (.env.pdf, .secrets/x.pdf) is always asked about, whatever was kept (Codex).
    const hidden = rel.split(path.sep).some((part) => part.startsWith("."));
    out.push({ raw: w.raw, file, real, link, inside, id: fileIdentity(st), kind, bytes: st.size, typed: at && inside && !link && !hidden });
    if (out.length >= FILES_MAX) break;
  }
  return out;
}

/** Each kind, said of several: "every time for recordings". */
export const KIND_PLURAL = /** @type {const} */ ({ image: "images", audio: "recordings", video: "videos", document: "documents" });

/** What each choice is called, for the list and for /permissions. */
export const FILE_CHOICES = /** @type {const} */ ({
  text: "turn it into text for the agent",
  only: "just give me the text",
  show: "send it to the model as it is",
});

/** The largest image sent as it is: what the providers take (the same as Read's, FOL-295). */
export const IMAGE_BYTES_MAX = Math.floor(3.75 * 1024 * 1024);

/** An image a model can be shown, by its first bytes. @param {Buffer} buf */
export function imageType(buf) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.subarray(0, 6).toString("latin1"))) return "image/gif";
  if (buf.length >= 12 && buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

/**
 * Width and height from an image's header (PNG, GIF, JPEG, WebP), or null.
 * @param {Buffer} b @returns {{ w: number, h: number } | null}
 */
export function imageSize(b) {
  const t = imageType(b);
  if (t === "image/png" && b.length >= 24) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (t === "image/gif" && b.length >= 10) return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (t === "image/webp" && b.length >= 30) {
    const kind = b.subarray(12, 16).toString("latin1");
    if (kind === "VP8X") return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (kind === "VP8 ") return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (kind === "VP8L") {
      const v = b.readUInt32LE(21);
      return { w: 1 + (v & 0x3fff), h: 1 + ((v >> 14) & 0x3fff) };
    }
    return null;
  }
  if (t === "image/jpeg") {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1];
      const len = b.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      i += 2 + len;
    }
  }
  return null;
}

/**
 * About how many input tokens a model spends on an image: width × height / 750, after the provider scales
 * the long side down to 1568 px (Anthropic's published rule; others are near it). Null when the size is unknown.
 * @param {Buffer} b
 */
export function imageTokens(b) {
  const size = imageSize(b);
  if (!size || !size.w || !size.h) return null;
  const scale = Math.min(1, 1568 / Math.max(size.w, size.h));
  return Math.max(1, Math.round((size.w * scale * (size.h * scale)) / 750));
}

/**
 * The words the model is sent for one file read into text: said plainly that
 * it is a reading of the file, not the file, and where it ends.
 * @param {string} name @param {FileKind} kind @param {string} text @param {{ truncated?: boolean }} [o]
 */
export function fileTextBlock(name, kind, text, o = {}) {
  const how = kind === "audio" || kind === "video" ? "transcribed" : kind === "image" ? "read by OCR" : "read into text";
  const body = text.trim() || "(no text was found in it)";
  return `[The ${kind} ${name}, ${how} on foldrun's servers — you are given its text, not the file${o.truncated ? "; the text was cut at the platform's limit" : ""}:]\n${body}\n[end of ${name}]`;
}

/**
 * The bytes of the file the person chose, read without following a link at its last step and checked to be
 * the same file (device and inode) — a file swapped while the list was open is refused (Codex).
 * @param {FoundFile} f @returns {Buffer}
 */
export function chosenBytes(f) {
  // Non-blocking: a pipe put in its place is not waited on, and fails the check below (Codex).
  const fd = fs.openSync(f.real, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0));
  try {
    const st = fs.fstatSync(fd);
    if (fileIdentity(st) !== f.id || !st.isFile()) throw new Error("the file changed after you chose — not sent; name it again");
    if (st.size > FILE_BYTES_MAX) throw new Error("the file grew larger than foldrun reads (200 MB) — not sent");
    return fs.readFileSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}
