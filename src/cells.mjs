// Cells a text takes on a terminal: no imports, so bin/foldrun.mjs can load it (through terminal.mjs) before a
// staged version takes over, even from a copy with no node_modules (FOL-608 moved it out of code-session.mjs).

/**
 * The cells the mark takes before a sent row, from the cells a row may use (one short of the width, so the last
 * column is never written): "  ❯ " is 4, a compact "❯ " is 2, and on a terminal too narrow for either, 0 — the
 * words alone. sentRows wraps and bandRows draws by this same budget, so no word is cut after being wrapped.
 * @param {number} columns
 * @returns {0 | 2 | 4}
 */
export function bandLead(columns) {
  const avail = Math.max(1, Math.floor(columns) || 80) - 1;
  return avail >= 14 ? 4 : avail >= 6 ? 2 : 0;
}

/** Every range Unicode marks East Asian Width W or F (Unicode 16.0.0), as start,end pairs: what terminals
 *  draw two cells wide. Generated from the Unicode database (FOL-568, Codex: a hand list missed ⌚ and ︙). */
const WIDE = [0x1100,0x115f,0x231a,0x231b,0x2329,0x232a,0x23e9,0x23ec,0x23f0,0x23f0,0x23f3,0x23f3,0x25fd,0x25fe,0x2614,0x2615,0x2630,0x2637,0x2648,0x2653,0x267f,0x267f,0x268a,0x268f,0x2693,0x2693,0x26a1,0x26a1,0x26aa,0x26ab,0x26bd,0x26be,0x26c4,0x26c5,0x26ce,0x26ce,0x26d4,0x26d4,0x26ea,0x26ea,0x26f2,0x26f3,0x26f5,0x26f5,0x26fa,0x26fa,0x26fd,0x26fd,0x2705,0x2705,0x270a,0x270b,0x2728,0x2728,0x274c,0x274c,0x274e,0x274e,0x2753,0x2755,0x2757,0x2757,0x2795,0x2797,0x27b0,0x27b0,0x27bf,0x27bf,0x2b1b,0x2b1c,0x2b50,0x2b50,0x2b55,0x2b55,0x2e80,0x2e99,0x2e9b,0x2ef3,0x2f00,0x2fd5,0x2ff0,0x303e,0x3041,0x3096,0x3099,0x30ff,0x3105,0x312f,0x3131,0x318e,0x3190,0x31e5,0x31ef,0x321e,0x3220,0x3247,0x3250,0xa48c,0xa490,0xa4c6,0xa960,0xa97c,0xac00,0xd7a3,0xf900,0xfaff,0xfe10,0xfe19,0xfe30,0xfe52,0xfe54,0xfe66,0xfe68,0xfe6b,0xff01,0xff60,0xffe0,0xffe6,0x16fe0,0x16fe4,0x16ff0,0x16ff1,0x17000,0x187f7,0x18800,0x18cd5,0x18cff,0x18d08,0x1aff0,0x1aff3,0x1aff5,0x1affb,0x1affd,0x1affe,0x1b000,0x1b122,0x1b132,0x1b132,0x1b150,0x1b152,0x1b155,0x1b155,0x1b164,0x1b167,0x1b170,0x1b2fb,0x1d300,0x1d356,0x1d360,0x1d376,0x1f004,0x1f004,0x1f0cf,0x1f0cf,0x1f18e,0x1f18e,0x1f191,0x1f19a,0x1f200,0x1f202,0x1f210,0x1f23b,0x1f240,0x1f248,0x1f250,0x1f251,0x1f260,0x1f265,0x1f300,0x1f320,0x1f32d,0x1f335,0x1f337,0x1f37c,0x1f37e,0x1f393,0x1f3a0,0x1f3ca,0x1f3cf,0x1f3d3,0x1f3e0,0x1f3f0,0x1f3f4,0x1f3f4,0x1f3f8,0x1f43e,0x1f440,0x1f440,0x1f442,0x1f4fc,0x1f4ff,0x1f53d,0x1f54b,0x1f54e,0x1f550,0x1f567,0x1f57a,0x1f57a,0x1f595,0x1f596,0x1f5a4,0x1f5a4,0x1f5fb,0x1f64f,0x1f680,0x1f6c5,0x1f6cc,0x1f6cc,0x1f6d0,0x1f6d2,0x1f6d5,0x1f6d7,0x1f6dc,0x1f6df,0x1f6eb,0x1f6ec,0x1f6f4,0x1f6fc,0x1f7e0,0x1f7eb,0x1f7f0,0x1f7f0,0x1f90c,0x1f93a,0x1f93c,0x1f945,0x1f947,0x1f9ff,0x1fa70,0x1fa7c,0x1fa80,0x1fa89,0x1fa8f,0x1fac6,0x1face,0x1fadc,0x1fadf,0x1fae9,0x1faf0,0x1faf8,0x20000,0x2fffd,0x30000,0x3fffd];
/** Whether a code point is in WIDE, by binary search over its pairs. */
export function wide(/** @type {number} */ cp) {
  let lo = 0;
  let hi = WIDE.length / 2 - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cp < /** @type {number} */ (WIDE[2 * mid])) hi = mid - 1;
    else if (cp > /** @type {number} */ (WIDE[2 * mid + 1])) lo = mid + 1;
    else return true;
  }
  return false;
}

/** The cells a character takes on screen: wide (CJK, emoji) 2, combining marks 0. */
export function cells(/** @type {string} */ ch) {
  const cp = /** @type {number} */ (ch.codePointAt(0));
  if ((cp >= 0x300 && cp <= 0x36f) || (cp >= 0x200b && cp <= 0x200f) || (cp >= 0xfe00 && cp <= 0xfe0f)) return 0;
  if (cp >= 0x1100 && wide(cp)) return 2;
  return 1;
}

export const clusters = new Intl.Segmenter(undefined, { granularity: "grapheme" });
/** How many cells a text takes on screen: each grapheme as wide as its widest character, so 👍🏽 or 👩‍💻 is two, not four (FOL-348, Codex). */
export const graphemeCells = (/** @type {string} */ g) => {
  let w = 0;
  for (const ch of g) w = Math.max(w, cells(ch));
  // A flag (two regional indicators) and an emoji asked for as one (VS16) are drawn two wide (Codex).
  return w < 2 && (/\p{Regional_Indicator}{2}/u.test(g) || (g.includes("\ufe0f") && w > 0)) ? 2 : w;
};
/** Anything but printable ASCII may join the character before it (a ZWJ, a skin tone, a vowel sign, a combining
 *  mark): such text is cut by grapheme. Printable ASCII is counted by character, as fast as before (Codex). */
const JOINS = /[^\x20-\x7e]/;
/** The text's graphemes, each with its cells. */
/** @type {(t: string) => Array<[string, number]>} */
export const cellsOf = (t) => (JOINS.test(t) ? [...clusters.segment(t)].map(({ segment }) => [segment, graphemeCells(segment)]) : [...t].map((ch) => [ch, cells(ch)]));
export const displayWidth = (/** @type {string} */ t) => {
  if (!JOINS.test(t)) return [...t].reduce((n, ch) => n + cells(ch), 0);
  let n = 0;
  for (const { segment } of clusters.segment(t)) n += graphemeCells(segment);
  return n;
};

/** At most n cells of a text, its start kept, … where cut. */
export function clipCells(/** @type {string} */ t, /** @type {number} */ n) {
  if (n <= 0) return "";
  if (displayWidth(t) <= n) return t;
  let out = "";
  let used = 0;
  // By grapheme, never inside one: 👍🏽 is kept or cut whole (Codex).
  for (const [g, w] of cellsOf(t)) {
    if (used + /** @type {number} */ (w) > n - 1) break;
    out += g;
    used += /** @type {number} */ (w);
  }
  return `${out}…`;
}

/** At most n cells of a text, its END kept (what is being typed), … where cut. */
export function clipCellsEnd(/** @type {string} */ t, /** @type {number} */ n) {
  if (n <= 0) return "";
  if (displayWidth(t) <= n) return t;
  const gs = cellsOf(t);
  let out = "";
  let used = 0;
  for (let i = gs.length - 1; i >= 0; i--) {
    const [g, w] = /** @type {[string, number]} */ (gs[i]);
    if (used + w > n - 1) break;
    out = g + out;
    used += w;
  }
  return `…${out}`;
}

/** The prompt's mark. The old Windows console (what "Windows PowerShell" opens in without Windows Terminal) has no ❯
 *  in its font and draws an empty box: › there, one cell wide as well. koder's own mark only, never a file's text. */
export const promptMark = (/** @type {string} */ platform = process.platform, /** @type {Record<string, string | undefined>} */ env = process.env) =>
  platform === "win32" && !env.WT_SESSION && !env.TERM_PROGRAM && !env.ConEmuANSI ? "›" : "❯";
export const PROMPT_MARK = promptMark();
