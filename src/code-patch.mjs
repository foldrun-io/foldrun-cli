// A cloud patch taken file by file (FOL-251): the patch cut into one piece
// for each file, so the person can keep some and refuse others, and the
// pieces they kept joined again into a patch git checks and applies.
//
// Parts of one file are not offered: a file goes in whole or not at all.

/**
 * A git patch as its files' own pieces, in order. A piece begins at a
 * `diff --git` line and runs to the next; such a line is always a header —
 * inside a hunk every line begins with a space, "+", "-" or "\", and a
 * binary patch's lines hold no space. Anything before the first header
 * (a mail's preamble) belongs to no file and is left out.
 * @param {string} patch
 * @returns {string[]}
 */
export function patchSections(patch) {
  const text = String(patch ?? "");
  /** @type {number[]} */
  const starts = [];
  let at = text.startsWith("diff --git ") ? 0 : text.indexOf("\ndiff --git ");
  if (at > 0 || (at === 0 && !text.startsWith("diff --git "))) at += 1;
  while (at >= 0) {
    starts.push(at);
    const next = text.indexOf("\ndiff --git ", at);
    at = next < 0 ? -1 : next + 1;
  }
  return starts.map((s, i) => text.slice(s, starts[i + 1] ?? text.length)).map((piece) => (piece.endsWith("\n") ? piece : `${piece}\n`));
}

/**
 * A patch's bytes as text that holds every byte (one character each), so
 * cutting and joining never changes a file that is not UTF-8 — and back.
 */
export const patchText = (/** @type {Buffer | string} */ patch) => (typeof patch === "string" ? Buffer.from(patch, "utf8") : Buffer.from(patch)).toString("latin1");
export const patchBytes = (/** @type {string} */ text) => Buffer.from(text, "latin1");

/** The pieces kept, as one patch again. */
export const joinSections = (/** @type {string[]} */ pieces) => pieces.join("");

/** Whether text (one character a byte) has lines and every one ends in CRLF. A NUL: not text. */
export const allCrlf = (/** @type {string} */ t) => t.includes("\r\n") && !/(?:^|[^\r])\n/.test(t) && !t.includes("\0");

/** A section's lines with what each is: " ", "+" or "-" in a hunk, "" outside one; `at`, its line in the new file;
 *  `open`, the last line of a file that ends without a line break. */
function hunkLines(/** @type {string} */ piece) {
  const lines = piece.split("\n");
  let was = 0, now = 0, at = 0;
  return lines.map((text, i) => {
    const h = was <= 0 && now <= 0 ? /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(text) : null;
    if (h) { was = Number(h[1] ?? 1); at = Number(h[2]); now = Number(h[3] ?? 1); return { text, kind: "", at: 0, open: false }; }
    const kind = (was > 0 || now > 0) && /^[ +-]/.test(text) ? text[0] : "";
    const line = { text, kind, at, open: !!lines[i + 1]?.startsWith("\\") };
    if (kind && kind !== "+") was--;
    if (kind && kind !== "-") { now--; at++; }
    return line;
  });
}

/** A file's section with every line it holds ending in CRLF. As it came when line endings are all it changes: then
 *  they are what was asked for. */
export function crlfSection(/** @type {string} */ piece) {
  const lines = hunkLines(piece);
  const of = (/** @type {string} */ kind) => lines.filter((l) => l.kind === kind).map((l) => l.text.slice(1));
  const bare = (/** @type {string[]} */ l) => l.join("\n").replaceAll("\r", "");
  const [gone, come] = [of("-"), of("+")];
  if (gone.length && bare(gone) === bare(come) && gone.join("\n") !== come.join("\n")) return piece;
  return lines.map((l) => (l.kind && !l.open && !l.text.endsWith("\r") ? `${l.text}\r` : l.text)).join("\n");
}

/** What a file whose lines all end in CRLF may have been before crlfSection's change to `piece`: all LF, as it was
 *  sent, or only the lines the change brought in. */
export function asWritten(/** @type {string} */ text, /** @type {string} */ piece) {
  const lines = text.split("\n");
  for (const l of hunkLines(piece)) if (l.kind === "+" && !l.open && !l.text.endsWith("\r")) lines[l.at - 1] = (lines[l.at - 1] ?? "").replace(/\r$/, "");
  return [text.replaceAll("\r\n", "\n"), lines.join("\n")];
}

/**
 * What the agent is told when only some files' changes went in. It says
 * whose CHANGES were applied and whose were declined — not which files
 * exist: a deletion taken leaves no file, a change declined leaves the file
 * as it was.
 * @param {string[]} taken
 * @param {string[]} refused
 */
export function partNote(taken, refused) {
  const list = (/** @type {string[]} */ l) => l.slice(0, 40).join(", ") + (l.length > 40 ? ` and ${l.length - 40} more` : "");
  return `The person put only part of that change into the folder. Changes applied, to: ${list(taken)}. Changes declined by the person, to: ${list(refused)} — for these the folder is as it was before (a new file was not made, an edit was not made, a deletion did not happen). Do not assume a declined change is there; do not make it again unless they ask, and say so if what went in depends on it.`;
}

/** A repository's path inside the session's folder that a job may carry beside others (FOL-566): only characters
 *  git never quotes or escapes in a patch header, so its prefix reads one way in every header; never a "." or ".." step. */
export const SIDE_BY_SIDE_PATH = /^(?!\.\.?(\/|$))[A-Za-z0-9._-]+(\/(?!\.\.?(\/|$))[A-Za-z0-9._-]+)*$/;

/**
 * A patch made of a folder that held several repositories side by side (FOL-566) as one patch per repository:
 * each file's piece goes to the repository whose path (`rels`, relative to the folder) its header names, and loses
 * that prefix, so each part reads from its own repository's top as any other patch does. It is split only when
 * every piece reads exactly as git writes it under `--no-renames` (the platform's patch: snapshot-patch.ts) and
 * belongs to exactly one repository; anything else is a `problem`, and the patch is then not split at all.
 * Text in and out is patchText's (one character per byte).
 * @param {string} patch
 * @param {string[]} rels
 * @returns {{ parts: Array<{ rel: string, text: string, files: string[] }> } | { problem: string }}
 */
export function splitPatchByRepo(patch, rels) {
  const whole = String(patch ?? "");
  if (!rels.length || rels.some((r) => !SIDE_BY_SIDE_PATH.test(r))) return { problem: "the repositories' paths are not ones a patch can be split by" };
  const pieces = patchSections(whole);
  if (!pieces.length) return { problem: "it holds no file's change" };
  // Every byte belongs to a piece: no preamble, nothing cut off.
  if (joinSections(pieces) !== (whole.endsWith("\n") ? whole : `${whole}\n`)) return { problem: "it holds text before its first file" };
  /** @type {Map<string, { text: string[], files: string[] }>} */
  const by = new Map();
  for (const piece of pieces) {
    const lines = piece.split("\n");
    const first = lines[0] ?? "";
    const hits = rels.filter((r) => first.startsWith(`diff --git a/${r}/`) || first.startsWith(`diff --git "a/${r}/`));
    if (hits.length !== 1) return { problem: `a file in it is in ${hits.length ? "more than one" : "none"} of the job's repositories: ${first.slice(0, 200)}` };
    const rel = /** @type {string} */ (hits[0]);
    const quoted = first.startsWith(`diff --git "a/`);
    const head = quoted ? `diff --git "a/${rel}/` : `diff --git a/${rel}/`;
    const mid = quoted ? `" "b/${rel}/` : ` b/${rel}/`;
    const rest = first.slice(head.length);
    const tail = quoted ? `"` : "";
    // a/<rel>/P and b/<rel>/P name the same P (no renames): its length is fixed by the line's.
    const n = (rest.length - mid.length - tail.length) / 2;
    const name = Number.isInteger(n) && n > 0 ? rest.slice(0, n) : "";
    if (!name || rest !== `${name}${mid}${name}${tail}`) return { problem: `a file's header does not read as git writes one: ${first.slice(0, 200)}` };
    const out = [quoted ? `diff --git "a/${name}" "b/${name}"` : `diff --git a/${name} b/${name}`];
    let i = 1;
    for (; i < lines.length; i++) {
      const l = /** @type {string} */ (lines[i]);
      if (l.startsWith("@@ ") || l === "GIT binary patch" || (i === lines.length - 1 && l === "")) break;
      if (/^(old mode|new mode|deleted file mode|new file mode) 100(644|755)$/.test(l) || /^index [0-9a-f]+\.\.[0-9a-f]+( 100(644|755))?$/.test(l) || l === "--- /dev/null" || l === "+++ /dev/null") {
        out.push(l);
        continue;
      }
      // "--- a/<rel>/P", "+++ b/<rel>/P" (git adds a tab when P holds a space), or quoted as the first line is.
      const side = l.startsWith("--- ") ? "a" : l.startsWith("+++ ") ? "b" : "";
      const was = quoted ? `${l.slice(0, 4)}"${side}/${rel}/${name}"` : `${l.slice(0, 4)}${side}/${rel}/${name}`;
      if (!side || (l !== was && l !== `${was}\t`)) return { problem: `a file's header holds a line a split cannot read: ${l.slice(0, 200)}` };
      out.push(`${l.slice(0, 4)}${quoted ? `"${side}/${name}"` : `${side}/${name}`}${l.endsWith("\t") ? "\t" : ""}`);
    }
    const part = by.get(rel) ?? { text: [], files: [] };
    part.text.push([...out, ...lines.slice(i)].join("\n"));
    part.files.push(name);
    by.set(rel, part);
  }
  return { parts: rels.filter((r) => by.has(r)).map((rel) => ({ rel, text: joinSections(/** @type {any} */ (by.get(rel)).text), files: /** @type {any} */ (by.get(rel)).files })) };
}
