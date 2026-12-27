// What reaches a person's terminal.
//
// The CLI prints what a platform sends — run replies, logs, file contents,
// release notes, error messages — and a terminal obeys escape sequences in
// it: move the cursor and overwrite a line, clear the screen, retitle the
// window, write the clipboard (OSC 52), turn text into a link that goes
// somewhere else (OSC 8). A hostile or broken platform, or an agent's reply
// on a compromised one, could do any of that to the person running the CLI.
//
// So everything written to stdout and stderr passes through terminalSafe():
// the only escape sequences let through are the colours this CLI paints
// itself (bold, dim, red, green, yellow, reset), and every other control
// character goes, except newline and tab. Covering the streams rather than
// each print means a new command cannot forget — and a pipe is covered too,
// because `foldrun logs | cat` still ends on a screen.
//
// The one exception is content a person asked for byte for byte: `source
// cat`, `storage cat`, a download to stdout, a CSV. Those go through
// writeExact(), untouched into a pipe or a file (`foldrun source cat x > x`
// stays exact) and still filtered when they land on a terminal. `--json` needs
// no exception: JSON.stringify writes control characters as \u escapes.

import { displayWidth, clipCells, bandLead } from "./cells.mjs";

/** The SGR parameters paint() in commands.mjs uses: reset, bold, dim,
 *  italic, underline and their ends, and TEXT colours — 16, 256 (38;5;n) or
 *  true colour (38;2;r;g;b). Never a background, conceal (8) or reverse (7):
 *  from a platform they could hide or fake text. */
const OUR_SGR = new Set(["", "0", "1", "2", "3", "4", "22", "23", "24", "39", "31", "32", "33", "36"]);

/** The CLI's palette: a violet → cyan brand sweep, and a colour per kind of
 *  thing. Every colour reads on a dark and a light background alike. */
/** @type {Record<"violet" | "cyan" | "blue" | "green" | "red" | "amber" | "pink" | "grey" | "thought", [number, number, number]>} */
export const HUE = {
  violet: [167, 139, 250],
  cyan: [34, 211, 238],
  blue: [96, 165, 250],
  green: [74, 222, 128],
  red: [248, 113, 113],
  amber: [251, 191, 36],
  pink: [244, 114, 182],
  grey: [128, 136, 152],
  // The model's thinking: a soft teal, apart from the violet brand, the cyan, the green and the grey.
  thought: [94, 196, 180],
};
/** How many shades a sweep has between its two ends. */
export const SWEEP_STEPS = 12;
const cube = (/** @type {number} */ v) => (v < 48 ? 0 : v < 115 ? 1 : Math.min(5, Math.floor((v - 35) / 40)));
/** One colour as SGR parameters: true colour, or its place in the 256-colour cube. */
export const rgbSgr = (/** @type {[number, number, number]} */ [r, g, b], /** @type {boolean} */ trueColour) =>
  trueColour ? `38;2;${r};${g};${b}` : `38;5;${16 + 36 * cube(r) + 6 * cube(g) + cube(b)}`;
/** Shade k of SWEEP_STEPS between two colours. */
export const sweepShade = (/** @type {[number, number, number]} */ a, /** @type {[number, number, number]} */ b, /** @type {number} */ k) =>
  /** @type {[number, number, number]} */ ([0, 1, 2].map((j) => Math.round(a[j] + ((b[j] - a[j]) * k) / SWEEP_STEPS)));

// Text colours pass only as the palette's own — never any colour a
// platform's text picks, which could match the background and hide words
// (Codex, 19 Nov 2026). Backgrounds, reverse and conceal never pass.
const PALETTE_SGR = new Set(
  [...Object.values(HUE), ...[...Array(SWEEP_STEPS + 1)].map((_, k) => sweepShade(HUE.violet, HUE.cyan, k))].flatMap((rgb) => [rgbSgr(rgb, true), rgbSgr(rgb, false)]),
);

/** Colours a person may name for koder's accent (owner, 4 Dec 2026: "default to black and white … customize to any
 *  color"); any #rrggbb too. "mono" (the default) is no accent colour at all. */
export const ACCENT_NAMES = {
  violet: [167, 139, 250], purple: [167, 139, 250], cyan: [34, 211, 238], blue: [96, 165, 250], teal: [94, 196, 180],
  green: [74, 222, 128], amber: [251, 191, 36], orange: [251, 146, 60], yellow: [250, 204, 21], pink: [244, 114, 182],
  red: [248, 113, 113],
};
/**
 * A person's accent as a colour: a name above or #rrggbb (#rgb too), "mono"/"" for none; null when it is not one.
 * @param {unknown} word @returns {[number, number, number] | "mono" | null}
 */
export function accentColour(word) {
  const w = typeof word === "string" ? word.trim().toLowerCase() : "";
  if (w === "" || w === "mono" || w === "none" || w === "off" || w === "white" || w === "black") return "mono";
  if (Object.hasOwn(ACCENT_NAMES, w)) return /** @type {[number, number, number]} */ (ACCENT_NAMES[/** @type {keyof typeof ACCENT_NAMES} */ (w)]);
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(w)?.[1];
  if (!hex) return null;
  const full = hex.length === 3 ? [...hex].map((ch) => ch + ch).join("") : hex;
  return /** @type {[number, number, number]} */ ([0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)));
}
/** The person's accent as the guard lets it through: only the one chosen now, replaced on every change (Codex). */
let ACCENT_SGR = new Set();
/** The accent in use, for the sent-message band's mark; null in black and white. @type {[number, number, number] | null} */
let accentRgb = null;
/** Lets the person's own accent through the guard, and only it: their choice, never a platform's text (Codex, 19 Nov
 *  2026). null (mono) lets none through. @param {[number, number, number] | null} rgb */
export function allowAccent(rgb) {
  accentRgb = rgb;
  ACCENT_SGR = new Set(rgb ? [rgbSgr(rgb, true), rgbSgr(rgb, false)] : []);
}

/** Whether every parameter of one SGR sequence is one of ours. */
function ourSgr(/** @type {string} */ params) {
  const ps = params.split(";");
  for (let i = 0; i < ps.length; i++) {
    const p = /** @type {string} */ (ps[i]);
    if (OUR_SGR.has(p)) continue;
    if (p === "38" && ps[i + 1] === "5" && (PALETTE_SGR.has(ps.slice(i, i + 3).join(";")) || ACCENT_SGR.has(ps.slice(i, i + 3).join(";")))) {
      i += 2;
      continue;
    }
    if (p === "38" && ps[i + 1] === "2" && (PALETTE_SGR.has(ps.slice(i, i + 5).join(";")) || ACCENT_SGR.has(ps.slice(i, i + 5).join(";")))) {
      i += 4;
      continue;
    }
    return false;
  }
  return true;
}

// ESC [ … final byte (CSI); ESC ] … BEL or ESC \ (OSC); ESC P / ^ / _ … ESC \
// (DCS, PM, APC); ESC and one more character (everything else); a lone ESC.
const ESCAPES = /\u001b\[([0-?]*)[ -/]*([@-~])|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)?|\u001b[P^_][^\u001b]*(?:\u001b\\)?|\u001b[ -~]?/g;
// C0 except tab and newline, DEL, and C1 (U+0080–U+009F: 0x9B is a one-byte CSI).
const CONTROLS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/;
// One pass, escape sequences first, so a kept colour is not then stripped
// of its ESC as a control character.
const UNSAFE = new RegExp(`${ESCAPES.source}|${CONTROLS.source}`, "g");

/** @typedef {NodeJS.WriteStream & { __foldrunGuarded?: boolean, __foldrunRawWrite?: (chunk: string | Uint8Array) => boolean }} Guardable */

/** Text made safe for a terminal: this CLI's colours kept, every other
 *  escape sequence and control character removed. `\r\n` becomes `\n`. */
export function terminalSafe(text) {
  return String(text)
    .replace(/\r\n/g, "\n")
    .replace(UNSAFE, (seq, params, final) => {
      if (final === "m" && seq.startsWith("\u001b[") && ourSgr(String(params))) return seq;
      return "";
    });
}

/**
 * Put terminalSafe() in front of a stream's write. Returns whether it did
 * (false the second time). A Buffer is decoded as UTF-8 first: bytes meant
 * for a file have no business on a screen as they are.
 * @param {Guardable} stream
 */
export function guardStream(stream) {
  if (!stream || stream.__foldrunGuarded) return false;
  const write = stream.write.bind(stream);
  stream.__foldrunRawWrite = write;
  /** @param {string | Uint8Array} chunk @param {unknown} [encoding] @param {(err?: Error | null) => void} [cb] */
  const guarded = (chunk, encoding, cb) => {
    const done = typeof encoding === "function" ? /** @type {(err?: Error | null) => void} */ (encoding) : cb;
    const text = typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
    return write(terminalSafe(text), done);
  };
  stream.write = /** @type {typeof stream.write} */ (guarded);
  stream.__foldrunGuarded = true;
  return true;
}

/** The piece paceStream() hands Bun's sink at a time: the least exitDrained() can see leave, so a reader is waited
 *  for while it takes about this much per limit (30 s by default). */
const PIECE_BYTES = 4096;

/**
 * Bun (1.4) hands a whole write on stdout or stderr to its native sink at once and says nothing about what is still
 * to go: writableLength stays 0, there is no handle queue, the callbacks of everything queued behind a full pipe run
 * together at the end, and an empty write's callback runs at once, before the writes ahead of it have left. So
 * exitDrained() could neither wait for the end nor see a slow reader making progress. On Bun the stream is fed one
 * piece at a time, each after the one before has left, and what is still to go is counted (`__foldrunPending`).
 * Node is left alone (it keeps its own queue). Returns whether it paced the stream (false the second time).
 * @param {any} stream @param {number} [pieceBytes]
 */
export function paceStream(stream, pieceBytes = PIECE_BYTES) {
  if (!process.versions.bun || !stream || typeof stream.write !== "function" || stream.__foldrunPaced) return false;
  const raw = stream.write.bind(stream);
  /** One write as the caller made it: its callback once its last piece has left, with the first error of any. */
  /** @typedef {{ cb?: (err?: Error | null) => void, err: Error | null }} Write */
  /** @type {{ piece: Buffer | null, write: Write, last: boolean }[]} */
  const queue = [];
  let flying = false;
  let pumping = false;
  let sinkTook = true;
  let owed = false;
  stream.__foldrunPending = 0;
  // A caller's callback runs on a later tick, as on Node — never before write() returns, never inside the loop
  // below, so one that throws cannot stall the queue or be taken for the write's own error (Codex).
  const answer = (/** @type {Write} */ w, /** @type {Error | null} */ err) => {
    if (w.cb) process.nextTick(w.cb, err);
  };
  const pump = () => {
    // One loop at a time: a piece the sink takes at once answers inside raw(), and that answer comes back here
    // through the loop, not through a pump() a level deeper (thousands of small writes overflowed the stack — Codex).
    if (pumping) return;
    pumping = true;
    try {
      while (!flying && queue.length) {
        const next = /** @type {(typeof queue)[number]} */ (queue.shift());
        if (!next.piece) {
          // An empty write: its callback once everything before it has left, as on Node.
          answer(next.write, null);
          continue;
        }
        const size = next.piece.length;
        flying = true;
        let settled = false;
        const left = (/** @type {Error | null | undefined} */ err) => {
          if (settled) return;
          settled = true;
          flying = false;
          stream.__foldrunPending -= size;
          next.write.err ??= err ?? null;
          if (next.last) answer(next.write, next.write.err);
          pump();
        };
        try {
          sinkTook = raw(next.piece, left) !== false;
        } catch (err) {
          // A write the stream refuses outright (destroyed, ended) answers its caller, and the queue moves on.
          left(/** @type {Error} */ (err));
        }
      }
    } finally {
      pumping = false;
    }
    if (!flying && !queue.length && owed) {
      owed = false;
      stream.emit("drain");
    }
  };
  /** @param {string | Uint8Array} chunk @param {unknown} [encoding] @param {(err?: Error | null) => void} [cb] */
  stream.write = (chunk, encoding, cb) => {
    if (typeof encoding === "function") {
      cb = /** @type {(err?: Error | null) => void} */ (encoding);
      encoding = undefined;
    }
    const buf =
      typeof chunk === "string"
        ? Buffer.from(chunk, /** @type {BufferEncoding} */ (typeof encoding === "string" ? encoding : "utf8"))
        : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    /** @type {Write} */
    const write = { cb, err: null };
    if (!buf.length) queue.push({ piece: null, write, last: true });
    for (let at = 0; at < buf.length; at += pieceBytes) {
      const piece = buf.subarray(at, at + pieceBytes);
      stream.__foldrunPending += piece.length;
      queue.push({ piece, write, last: at + pieceBytes >= buf.length });
    }
    pump();
    // As Node: false while pieces wait here or the sink said it is full, and then a 'drain' once all of it has left.
    const ok = queue.length === 0 && (sinkTook || !flying);
    if (!ok) owed = true;
    return ok;
  };
  stream.__foldrunPaced = true;
  return true;
}
paceStream(process.stdout);
paceStream(process.stderr);

/**
 * Exit once everything written has left (FOL-497): on a pipe Node writes stdout and stderr asynchronously, and
 * process.exit() right after a long console.log cut `foldrun report --json | jq` at 64 KiB. An empty write's
 * callback runs after every write before it; a closed reader (EPIPE) or a stream that never drains does not hold
 * the exit past `limitMs` without progress (then the exit is 1, not 0). Never returns.
 * @param {number} code @param {number} [limitMs]
 * @returns {Promise<never>}
 */
export function exitDrained(code, limitMs = 30_000) {
  const flushed = (/** @type {NodeJS.WriteStream} */ stream) =>
    new Promise((done) => {
      try {
        if (!stream || stream.destroyed || stream.writableEnded) return done(undefined);
        // A closed reader answers with an error: that is the end too.
        stream.once("error", () => done(undefined));
        (/** @type {any} */ (stream).__foldrunRawWrite ?? stream.write.bind(stream))("", () => done(undefined));
      } catch {
        done(undefined);
      }
    });
  // The limit counts time with no progress, not time in all (Codex): a slow reader that keeps reading is waited for.
  // Cut short by it, the output was not all delivered: the exit says so (1 in place of a 0).
  // What is still to go: the handle's own queue where it has one (one long write shrinks there as the pipe takes it,
  // while writableLength holds the whole write until it is done), else the stream's.
  // On Bun neither exists (both read 0): paceStream() counts it instead.
  const pending = (/** @type {any} */ st) =>
    (typeof st?._handle?.writeQueueSize === "number" ? st._handle.writeQueueSize : 0) + (st?.writableLength ?? 0) + (st?.__foldrunPending ?? 0);
  const left = () => pending(process.stdout) + pending(process.stderr);
  let last = left();
  let since = Date.now();
  const step = Math.max(1, Math.min(1000, limitMs));
  const watch = setInterval(() => {
    const now = left();
    if (now < last) since = Date.now();
    last = now;
    if (Date.now() - since >= limitMs) process.exit(code === 0 ? 1 : code);
  }, step);
  void Promise.all([flushed(process.stdout), flushed(process.stderr)]).then(() => {
    clearInterval(watch);
    process.exit(code);
  });
  return new Promise(() => {});
}

/** Guard stdout and stderr. Once, at start-up. */
export function guardTerminal() {
  guardStream(process.stdout);
  guardStream(process.stderr);
  consoleThroughStreams();
}

/**
 * Bun's console writes to the file descriptors itself, never through process.stdout.write: what console.log printed
 * passed the guard untouched there (a platform's escape sequences reached the terminal). On Bun the console's
 * printing methods are put through the (guarded) streams, formatted as Node's console formats them. Node's console
 * already writes through the streams: left alone.
 */
/** Whether Node's console would colour what it inspects on `stream`: FORCE_COLOR decides when set (0 or false: no),
 *  else a terminal of more than two colours. @param {NodeJS.WriteStream} stream */
function consoleColours(stream) {
  // As Node's getColorDepth(): "", 1, true, 2 and 3 force colour; any other value forces none (Codex: "00").
  const force = process.env.FORCE_COLOR;
  if (force !== undefined) return ["", "1", "true", "2", "3"].includes(force);
  return Boolean(stream.isTTY) && (typeof stream.getColorDepth === "function" ? stream.getColorDepth() > 2 : true);
}

function consoleThroughStreams() {
  const c = /** @type {any} */ (console);
  if (!process.versions.bun || c.__foldrunThroughStreams) return;
  // Taken only here, on Bun: a node: import at the top is one more module for every session on Node (cli-code-light).
  const { formatWithOptions } = /** @type {typeof import("node:util")} */ (process.getBuiltinModule("node:util"));
  /** @param {NodeJS.WriteStream} stream */
  const to = (stream) => (/** @type {unknown[]} */ ...args) => {
    stream.write(formatWithOptions({ colors: consoleColours(stream) }, ...args) + "\n");
  };
  for (const m of ["log", "info", "debug"]) c[m] = to(process.stdout);
  for (const m of ["error", "warn"]) c[m] = to(process.stderr);
  c.__foldrunThroughStreams = true;
}

/**
 * Content a person asked for exactly — a file, a download, a CSV: byte for
 * byte into a pipe or a file, filtered like everything else on a terminal.
 * @param {string | Uint8Array} chunk
 * @param {Guardable} [stream]
 */
export function writeExact(chunk, stream = process.stdout) {
  if (stream.isTTY || !stream.__foldrunRawWrite) return stream.write(chunk);
  return stream.__foldrunRawWrite(chunk);
}

/** The cursor and mode controls this CLI writes itself, and nothing else:
 *  go to the line's start, clear the line, bracketed paste on and off. */
// Carriage return, clear the line, bracketed paste on/off, and — for a
// picker drawn in place (/model) — cursor up n rows and clear to the end;
// the cursor hidden and shown again around the working line, and put at a
// column of its input line (FOL-348); erase to the
// row's end and synchronized output (DEC 2026), so the working rows are
// drawn over in place, never cleared to a blank frame first. BEL: the bell koder rings itself when a turn ends or
// waits on the person (FOL-745); the guard strips one from any text, so it rang only through here.
const OUR_CONTROLS = /^(?:\r|\u0007|\u001b\[2K|\u001b\[K|\u001b\[\?2004[hl]|\u001b\[\?2026[hl]|\u001b\[\?25[hl]|\u001b\[\d{1,2}A|\u001b\[\d{1,3}C|\u001b\[J)+$/;

/**
 * One of the CLI's own terminal controls (OUR_CONTROLS), past the guard —
 * which would strip it like any other. Anything else is refused, not written.
 * @param {string} seq
 * @param {Guardable} [stream]
 */
export function writeControl(seq, stream = process.stdout) {
  if (!OUR_CONTROLS.test(seq)) throw new Error("writeControl: not one of the CLI's own controls");
  return (stream.__foldrunRawWrite ?? stream.write.bind(stream))(seq);
}

// The band behind what the person sent (FOL-568). A BACKGROUND is exactly what terminalSafe refuses from any
// text, so it is in neither OUR_SGR nor PALETTE_SGR: only bandRows() below makes these escapes, from plain
// text, and writeBand() writes them past the guard. A reply, a tool result or a file that carries them
// loses them like any other background.
const BAND = {
  // Neutral greys, as VS Code's chat draws a message: 236 / 254 in the 256-colour grey ramp (Apple Terminal has no true colour).
  dark: { cube: "48;5;236", true: "48;2;48;50;60", text: { cube: "38;5;255", true: "38;2;236;238;244" } },
  light: { cube: "48;5;254", true: "48;2;232;234;240", text: { cube: "38;5;234", true: "38;2;30;34;46" } },
};

/**
 * The band in the person's own colour (`/theme band #rrggbb`, tester Hosein, 8 Dec 2026): that background, and
 * the band's dark or light text, whichever has more contrast (WCAG) with the colour the terminal really draws — the
 * exact one in true colour, its cube cell in 256 colours, each against the text that mode really draws (Codex).
 * @param {[number, number, number]} rgb
 */
export function ownBand(rgb) {
  const [r, g, bl] = /** @type {[number, number, number]} */ (rgb.map((v) => Math.max(0, Math.min(255, Math.round(v)))));
  const lin = (/** @type {number} */ v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const lum = (/** @type {number[]} */ [a, b, c]) => 0.2126 * lin(/** @type {number} */ (a)) + 0.7152 * lin(/** @type {number} */ (b)) + 0.0722 * lin(/** @type {number} */ (c));
  const contrast = (/** @type {number[]} */ x, /** @type {number[]} */ y) => { const [p, q] = [lum(x), lum(y)].sort((m, n) => n - m); return (/** @type {number} */ (p) + 0.05) / (/** @type {number} */ (q) + 0.05); };
  // The cube's six levels per channel, and the two text colours as each mode draws them (true colour; 255 and 234 on the grey ramp).
  const LEVEL = [0, 95, 135, 175, 215, 255];
  const fg = rgbSgr([r, g, bl], false);
  const n = Number(fg.slice("38;5;".length)) - 16;
  const cubeRgb = [LEVEL[Math.floor(n / 36)], LEVEL[Math.floor(n / 6) % 6], LEVEL[n % 6]].map(Number);
  const TEXT = { dark: { true: [30, 34, 46], cube: [28, 28, 28] }, light: { true: [236, 238, 244], cube: [238, 238, 238] } };
  const pick = (/** @type {"true" | "cube"} */ k, /** @type {number[]} */ bg) => (contrast(TEXT.dark[k], bg) >= contrast(TEXT.light[k], bg) ? BAND.light.text[k] : BAND.dark.text[k]);
  return { cube: `48;5;${16 + n}`, true: `48;2;${r};${g};${bl}`, text: { cube: pick("cube", cubeRgb), true: pick("true", [r, g, bl]) } };
}

/** The colour a terminal draws for `rgb`: itself in true colour, its cube cell in 256 colours. */
function drawnRgb(/** @type {[number, number, number]} */ rgb, /** @type {boolean} */ trueColour) {
  if (trueColour) return rgb;
  const LEVEL = [0, 95, 135, 175, 215, 255];
  const n = Number(rgbSgr(rgb, false).slice("38;5;".length)) - 16;
  return /** @type {[number, number, number]} */ ([LEVEL[Math.floor(n / 36)], LEVEL[Math.floor(n / 6) % 6], LEVEL[n % 6]].map(Number));
}
/** Whether a mark in `accent` would be hard to see on `band` as the terminal draws both (contrast under 2:1). */
function accentHidden(/** @type {[number, number, number]} */ accent, /** @type {[number, number, number]} */ band, /** @type {boolean} */ trueColour) {
  const lin = (/** @type {number} */ v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const lum = (/** @type {number[]} */ [a, b, c]) => 0.2126 * lin(/** @type {number} */ (a)) + 0.7152 * lin(/** @type {number} */ (b)) + 0.0722 * lin(/** @type {number} */ (c));
  const [p, q] = [lum(drawnRgb(accent, trueColour)), lum(drawnRgb(band, trueColour))].sort((m, n) => n - m);
  return (/** @type {number} */ (p) + 0.05) / (/** @type {number} */ (q) + 0.05) < 2;
}

/** Text with every escape sequence and control character taken out, a newline or tab as a space. */
const bare = (/** @type {unknown} */ t) => String(t ?? "").replace(UNSAFE, "").replace(/[\t\n]/g, " ");

/**
 * The person's message as bands: each row on a background tint padded to the full width, a clear text colour
 * on it, its mark (❯ ┃) in violet. The rows are cut by cells, graphemes whole, never past the width.
 * @param {Array<{ mark?: string, text: string }>} rows plain text; anything that is not is made so here
 * @param {number} columns
 * @param {{ light?: boolean, trueColour?: boolean, band?: [number, number, number] | null, accent?: [number, number, number] | null }} [look] `band`: the person's own colour, over light/dark;
 *   `accent`: an accent to draw the mark in instead of the one in use (/theme's sample: null is mono)
 * @returns {string[]}
 */
export function bandRows(rows, columns, look = {}) {
  const b = look.band ? ownBand(look.band) : BAND[look.light ? "light" : "dark"];
  const k = look.trueColour ? "true" : "cube";
  const width = Math.max(1, Math.floor(columns) || 80);
  // The mark in the accent, or the band's own text colour in black and white (Codex).
  // On the person's own band an accent too close to it would hide the mark: then the band's text colour (Codex r3).
  const mark = look.accent === undefined ? accentRgb : look.accent;
  const violet = mark && !(look.band && accentHidden(mark, look.band, look.trueColour === true)) ? rgbSgr(mark, look.trueColour === true) : b.text[k];
  return rows.map(({ mark, text }) => {
    const m = mark ? bare(mark) : "";
    // The mark's cells come from the same budget sentRows wraps by (bandLead): "  ❯ ", a compact "❯ ", or none.
    const tier = bandLead(width);
    const lead = tier === 4 ? (m ? `  ${m} ` : "    ") : tier === 2 ? (m ? `${m} ` : "  ") : "";
    // The text stops one cell short of the width. No padding is printed: erase-to-end-of-line (EL) paints the rest
    // of the row in the band's background, so no guess at how wide a terminal draws a glyph can wrap the row.
    const body = clipCells(bare(text), Math.max(0, width - 1 - displayWidth(lead)));
    const head = m && tier ? `${tier === 4 ? "  " : ""}\u001b[${violet}m${m}\u001b[${b.text[k]}m ` : lead;
    return `\u001b[${b[k]};${b.text[k]}m${head}${body}\u001b[K\u001b[0m`;
  });
}

/**
 * Print the person's own message as a band — the one place this CLI writes a background. The rows pass
 * through bandRows (plain text in, the CLI's escapes out) and go to the stream past the guard, by the
 * raw path writeFrame uses. Nothing else gets here: the guard still removes every background from the rest.
 * @param {Array<{ mark?: string, text: string }>} rows
 * @param {number} columns
 * @param {{ light?: boolean, trueColour?: boolean, band?: [number, number, number] | null }} [look]
 * @param {Guardable} [stream]
 */
export function writeBand(rows, columns, look = {}, stream = process.stdout) {
  const out = `${bandRows(rows, columns, look).join("\n")}\n`;
  return (stream.__foldrunRawWrite ?? stream.write.bind(stream))(out);
}

/**
 * /theme's sample under its list (owner, 9 Dec 2026): rows drawn with a look that is not the one in use yet — a band,
 * and an accent the guard does not let through until it is kept — so they go past the guard. Only colours, bold, dim,
 * italic and erase-to-end-of-line stay (previewSgr); every other escape and control (a bell included) is taken out, whatever the rows hold.
 * @param {string[]} rows @param {Guardable} [stream]
 */
export function writePreview(rows, stream = process.stdout) {
  const out = rows.map((r) => String(r).replace(UNSAFE, (m) => (m === "\u001b[K" || previewSgr(m) ? m : "")).replace(/[\t\n]/g, " "));
  return (stream.__foldrunRawWrite ?? stream.write.bind(stream))(`${out.join("\n")}\n`);
}

/** One SGR the sample uses: reset, bold, dim, italic, and colours (256 or true colour, text or background). */
function previewSgr(/** @type {string} */ m) {
  const body = /^\u001b\[([0-9;]*)m$/.exec(m)?.[1];
  if (body === undefined) return false;
  const ps = body === "" ? ["0"] : body.split(";");
  for (let i = 0; i < ps.length; i++) {
    const p = /** @type {string} */ (ps[i]);
    if (["0", "1", "2", "3", "22", "23", "39", "49"].includes(p)) continue;
    if ((p === "38" || p === "48") && ps[i + 1] === "5" && /^\d{1,3}$/.test(ps[i + 2] ?? "") && Number(ps[i + 2]) <= 255) { i += 2; continue; }
    if ((p === "38" || p === "48") && ps[i + 1] === "2" && ps.slice(i + 2, i + 5).length === 3 && ps.slice(i + 2, i + 5).every((v) => /^\d{1,3}$/.test(v) && Number(v) <= 255)) { i += 4; continue; }
    return false;
  }
  return true;
}

/** Whether the terminal is light: COLORFGBG's last field is 7 or 15 (`auto`), or the person chose `light`. */
export function isLightTerminal(theme = "auto", env = process.env) {
  if (theme === "light") return true;
  if (theme === "dark") return false;
  const last = String(env.COLORFGBG ?? "").split(";").pop();
  return last === "7" || last === "15";
}

/**
 * Several rows and the CLI's own controls between them as ONE write: the text made safe as the guard makes
 * it, each control checked as writeControl checks it. A frame drawn in several writes can be shown half
 * drawn by a terminal that does not hold output for synchronized updates (owner, 26 Nov 2026: "it looks
 * glitchy"). Parts alternate freely: `{ control }` for a control, a string for text.
 * @param {Array<string | { control: string }>} parts
 * @param {Guardable} [stream]
 */
export function writeFrame(parts, stream = process.stdout) {
  const out = parts
    .map((part) => {
      if (typeof part === "string") return terminalSafe(part);
      if (!OUR_CONTROLS.test(part.control)) throw new Error("writeFrame: not one of the CLI's own controls");
      return part.control;
    })
    .join("");
  return (stream.__foldrunRawWrite ?? stream.write.bind(stream))(out);
}

/**
 * The stream unguarded until the returned function is called — for a
 * readline prompt, which moves the cursor to redraw the line (↑ history,
 * a deleted character, Tab's list) and draws only what the person types and
 * what the prompt's caller gives it. The caller keeps what it hands readline
 * (prompt, history, completions) free of control characters.
 * @param {Guardable} [stream]
 */
export function unguardedWhile(stream = process.stdout) {
  if (!stream.__foldrunGuarded || !stream.__foldrunRawWrite) return () => {};
  const guarded = stream.write;
  stream.write = /** @type {typeof stream.write} */ (/** @type {unknown} */ (stream.__foldrunRawWrite));
  let done = false;
  return () => {
    if (done) return;
    done = true;
    stream.write = guarded;
  };
}

/**
 * The terminal tab's title (OSC 2), so a tab tells which project it is (tester Hosein, 6 Dec 2026): plain text only,
 * every control and escape taken out, at most 80 characters. The title the terminal had is kept first (XTWINOPS
 * push, 22;2) and given back by restoreTitle (pop, 23;2) where the terminal keeps a stack; elsewhere both are ignored.
 * The one OSC this CLI writes, past the guard.
 * @param {string} text @param {{ push?: boolean }} [o] @param {Guardable} [stream]
 */
export function writeTitle(text, o = {}, stream = process.stdout) {
  const t = bare(text).replace(/[\u0080-\u009f]/g, "").slice(0, 80);
  // `push: false` for a change of title later in the session: the terminal's own was kept once, at the start.
  return (stream.__foldrunRawWrite ?? stream.write.bind(stream))(`${o.push === false ? "" : "\u001b[22;2t"}\u001b]2;${t}\u0007`);
}

/** The title the terminal had before writeTitle, back. @param {Guardable} [stream] */
export function restoreTitle(stream = process.stdout) {
  return (stream.__foldrunRawWrite ?? stream.write.bind(stream))("\u001b[23;2t");
}

/**
 * The old Windows console (conhost, what "Windows PowerShell" opens in where Windows Terminal is not the default)
 * draws the prompt's ❯ as an empty box: its font has no such mark. There, and only on a screen, › is written instead;
 * both are one cell wide.
 * @param {{ platform?: string, env?: Record<string, string | undefined>, streams?: any[] }} [o]
 */
export function plainMarks({ platform = process.platform, env = process.env, streams = [process.stdout, process.stderr] } = {}) {
  if (platform !== "win32" || env.WT_SESSION || env.TERM_PROGRAM || env.ConEmuANSI) return;
  for (const stream of streams) {
    if (!stream.isTTY) continue;
    const write = stream.write.bind(stream);
    stream.write = (/** @type {any} */ chunk, /** @type {any[]} */ ...rest) => write(typeof chunk === "string" ? chunk.replaceAll("❯", "›") : chunk, ...rest);
  }
}
