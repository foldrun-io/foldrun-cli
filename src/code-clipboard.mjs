// An image on the clipboard, pasted into a koder message (Hosein, 14 Dec 2026: "a screenshot goes to the clipboard,
// but pasting it into koder does nothing"). A terminal pastes text only — bracketed paste carries no image — so koder
// reads the clipboard itself when the person presses Ctrl+V or Alt+V (Windows Terminal keeps Ctrl+V for its own text
// paste; Alt+V reaches the program, as in Claude Code). The image is written to a private file beside the dropped
// copies and its path put at the cursor; the message then goes through the same choice as a dropped file.
//
// One small helper per system, run with fixed arguments and no shell: macOS osascript (JavaScript for Automation,
// AppKit's pasteboard, PNG or TIFF made PNG), Wayland wl-paste, X11 xclip, Windows and WSL PowerShell (-STA, WinForms
// Clipboard.GetImage, PNG to stdout as bytes). Bounded in time and size; nothing of the clipboard is logged.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { droppedDir, imageType, isWsl, FILE_BYTES_MAX } from "./code-files.mjs";

/** How long one read of the clipboard may take. */
export const CLIP_TIMEOUT_MS = 10_000;

/** Whether a read of the keys is the paste-an-image key: Ctrl+V (\x16) or Alt+V (Esc v), on its own. */
export const isImagePasteKey = (/** @type {Buffer | string} */ d) => {
  const t = Buffer.isBuffer(d) ? d.toString("latin1") : String(d);
  return t === "\x16" || t === "\x1bv" || t === "\x1bV";
};

/** The key to name in a hint on this system: Alt+V where the terminal keeps Ctrl+V for itself. */
export function imagePasteKeyName(platform = process.platform, wsl = isWsl()) {
  return platform === "win32" || wsl ? "Alt+V" : "Ctrl+V";
}

const MAC_SCRIPT = `ObjC.import("AppKit");
function run() {
  const pb = $.NSPasteboard.generalPasteboard;
  let d = pb.dataForType($.NSPasteboardTypePNG);
  if (!d || d.isNil()) {
    const t = pb.dataForType($.NSPasteboardTypeTIFF);
    if (t && !t.isNil()) {
      const rep = $.NSBitmapImageRep.imageRepWithData(t);
      if (rep && !rep.isNil()) d = rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $());
    }
  }
  if (!d || d.isNil()) return "";
  return d.base64EncodedStringWithOptions(0).js;
}`;

const WIN_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -AssemblyName System.Windows.Forms, System.Drawing",
  "$i = [System.Windows.Forms.Clipboard]::GetImage()",
  "if ($i -eq $null) { exit 3 }",
  "$m = New-Object System.IO.MemoryStream",
  "$i.Save($m, [System.Drawing.Imaging.ImageFormat]::Png)",
  "$o = [Console]::OpenStandardOutput()",
  "$o.Write($m.ToArray(), 0, [int]$m.Length)",
  "$o.Flush()",
].join("; ");

/** Whether a program is on the PATH. @param {string} bin */
function has(bin) {
  return spawnSync(process.platform === "win32" ? "where" : "which", [bin], { stdio: "ignore", timeout: 2_000 }).status === 0;
}

/**
 * The way to read the clipboard's image here, or why there is none. `decode` says the helper writes base64 text.
 * @returns {{ cmd: string, args: string[], decode?: boolean, list?: { cmd: string, args: string[], pick: (types: string) => string | null } } | { none: string }}
 */
export function clipboardReader(platform = process.platform, env = process.env, wsl = isWsl(), found = has) {
  // A test's own helper, writing the image's bytes to stdout: JSON ["program", "arg", …].
  if (env.FOLDRUN_CLIPBOARD_CMD) {
    try {
      const [cmd, ...args] = JSON.parse(env.FOLDRUN_CLIPBOARD_CMD);
      if (typeof cmd === "string" && args.every((x) => typeof x === "string")) return { cmd, args };
    } catch { /* not one: the system's own */ }
  }
  if (platform === "darwin") return { cmd: "osascript", args: ["-l", "JavaScript", "-e", MAC_SCRIPT], decode: true };
  const ps = ["-NoProfile", "-NonInteractive", "-STA", "-Command", WIN_SCRIPT];
  // Windows' own PowerShell by its full path: a powershell.exe in the project's folder is never the one run (Codex).
  if (platform === "win32") return { cmd: path.win32.join(env.SystemRoot || env.windir || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), args: ps };
  if (wsl) {
    const mounted = "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe";
    if (fs.existsSync(mounted)) return { cmd: mounted, args: ps };
  }
  // Of what the clipboard offers, PNG first, else another image type a model or the reader takes.
  const pick = (/** @type {string} */ types) => {
    const list = types.split(/\r?\n/).map((t) => t.trim());
    return list.find((t) => t === "image/png") ?? list.find((t) => /^image\/(jpeg|gif|webp)$/.test(t)) ?? null;
  };
  if (env.WAYLAND_DISPLAY && found("wl-paste")) return { cmd: "wl-paste", args: ["--no-newline", "--type"], list: { cmd: "wl-paste", args: ["--list-types"], pick } };
  if (env.DISPLAY && found("xclip")) return { cmd: "xclip", args: ["-selection", "clipboard", "-o", "-t"], list: { cmd: "xclip", args: ["-selection", "clipboard", "-o", "-t", "TARGETS"], pick } };
  if (env.WAYLAND_DISPLAY) return { none: "install wl-clipboard (wl-paste) so koder can read an image from the clipboard" };
  if (env.DISPLAY) return { none: "install xclip so koder can read an image from the clipboard" };
  return { none: "no clipboard here (no desktop session): save the image and drop or paste its path instead" };
}

/**
 * A program's output as bytes, at most `max`, within `ms`; null when it failed, ran out of time or gave too much.
 * @param {string} cmd @param {string[]} args @param {number} max @param {number} ms @param {AbortSignal} [signal]
 * @returns {Promise<{ out: Buffer, code: number | null } | { error: string }>}
 */
function run(cmd, args, max, ms, signal) {
  return new Promise((resolve) => {
    // Already stopped: no helper is started (an abort fires its event once, Codex).
    if (signal?.aborted) return resolve({ error: "stopped" });
    /** @type {Buffer[]} */
    const chunks = [];
    let size = 0;
    let done = false;
    /** @type {NodeJS.Timeout | undefined} */
    let timer;
    /** @type {import("node:child_process").ChildProcess | undefined} */
    let child;
    const stop = () => {
      try { child?.kill(); } catch { /* gone */ }
      end({ error: "stopped" });
    };
    const end = (/** @type {any} */ v) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", stop);
      resolve(v);
    };
    /** @type {import("node:child_process").ChildProcessByStdio<null, import("node:stream").Readable, null>} */
    let proc;
    try {
      proc = spawn(cmd, args, { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
      child = proc;
    } catch (err) {
      return end({ error: `the clipboard helper could not start (${String(/** @type {any} */ (err)?.code ?? "error")})` });
    }
    timer = setTimeout(() => {
      try { proc.kill(); } catch { /* gone */ }
      end({ error: "the clipboard did not answer in time" });
    }, ms);
    signal?.addEventListener("abort", stop, { once: true });
    proc.on("error", (err) => end({ error: /** @type {any} */ (err)?.code === "ENOENT" ? `${cmd} was not found` : String(err.message) }));
    proc.stdout.on("data", (/** @type {Buffer} */ d) => {
      size += d.length;
      if (done) return;
      if (size > max) {
        chunks.length = 0;
        try { proc.kill(); } catch { /* gone */ }
        return end({ error: "the image on the clipboard is larger than koder reads" });
      }
      chunks.push(d);
    });
    // After a failure nothing more is gathered or joined: an image past the limit is let go at once (Codex).
    proc.on("close", (code) => {
      if (!done) end({ out: Buffer.concat(chunks), code });
    });
  });
}

/**
 * The clipboard's image, written to a new private file; or why not. Never throws.
 * @param {{ dir?: string, signal?: AbortSignal, reader?: ReturnType<typeof clipboardReader>, max?: number, ms?: number }} [o]
 * @returns {Promise<{ file: string, bytes: number } | { error: string }>}
 */
export async function pasteClipboardImage(o = {}) {
  const reader = o.reader ?? clipboardReader();
  if ("none" in reader) return { error: reader.none };
  const max = o.max ?? FILE_BYTES_MAX;
  const ms = o.ms ?? CLIP_TIMEOUT_MS;
  let args = reader.args;
  if (reader.list) {
    const types = await run(reader.list.cmd, reader.list.args, 64 * 1024, ms, o.signal);
    if ("error" in types) return types;
    if (types.code !== 0) return { error: "the clipboard could not be read" };
    const type = reader.list.pick(types.out.toString("utf8"));
    if (!type) return { error: "there is no image on the clipboard" };
    args = [...args, type];
  }
  // base64 text is 4/3 of the bytes it carries.
  const got = await run(reader.cmd, args, reader.decode ? Math.ceil(max / 3) * 4 + 16 : max, ms, o.signal);
  if ("error" in got) return got;
  const bytes = reader.decode ? Buffer.from(got.out.toString("latin1").trim(), "base64") : got.out;
  if (bytes.length > max) return { error: "the image on the clipboard is larger than koder reads" };
  // Exit 0 only: a helper ended by a signal may have written half an image (Codex).
  if (!bytes.length || got.code !== 0) return { error: got.code === 0 || got.code === 3 || got.code === 1 ? "there is no image on the clipboard" : "the clipboard could not be read" };
  const type = imageType(bytes);
  if (!type) return { error: "what is on the clipboard is not an image koder reads (PNG, JPEG, GIF, WebP)" };
  const ext = type.split("/")[1] === "jpeg" ? "jpg" : type.split("/")[1];
  const dir = o.dir ?? droppedDir();
  const file = path.join(dir, `clipboard-${new Date().toISOString().replace(/[:.]/g, "-")}-${crypto.randomBytes(4).toString("hex")}.${ext}`);
  let made = false;
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    // A new file, never one already there; readable by the person alone.
    const fd = fs.openSync(file, "wx", 0o600);
    made = true;
    try {
      fs.writeFileSync(fd, bytes);
    } finally {
      fs.closeSync(fd);
    }
  } catch (err) {
    // Only a file this read made is taken away again: never one that was there (Codex).
    if (made) {
      try { fs.rmSync(file, { force: true }); } catch { /* left for the three-day clean-up */ }
    }
    return { error: `the image could not be saved (${String(/** @type {any} */ (err)?.code ?? err)})` };
  }
  return { file, bytes: bytes.length };
}

/**
 * The path as it goes on the line: quoted so its spaces and backslashes stay one path; as a file: link when neither
 * quote can hold it or it has a control character (a line break would be a key to the line reader) (Codex).
 * @param {string} file
 */
export function quotedPath(file) {
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(file) || (file.includes('"') && file.includes("'"))) return pathToFileURL(file).href;
  return file.includes('"') ? `'${file}'` : `"${file}"`;
}
