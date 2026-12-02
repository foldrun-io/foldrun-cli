// `foldrun code`'s words on the command line: which one is the folder and which the prompt (FOL-691).
//
// Met building FOL-690 (2 Dec 2026): `foldrun code -p --yes --local "<long brief>"` took `--yes` as -p's
// prompt and the brief as the folder, and quit with "… is not a folder" in 0.18 s. Two rules:
//   - `-p` followed by a flag (or nothing) takes no value; the prompt is then the word that is not a folder.
//   - Text that reads as a prompt (more than one line, or longer than any file name) is never a folder.

import fs from "node:fs";
import path from "node:path";

/** A file name is at most 255 bytes on every common file system: a longer word is not one folder's name. */
const NAME_MAX = 255;

/** Whether a word on the command line reads as a prompt rather than a path: more than one line, or too long for a name. */
export function promptLike(/** @type {unknown} */ word) {
  if (typeof word !== "string") return false;
  if (/[\r\n]/.test(word)) return true;
  return word.split(/[\\/]/).some((part) => Buffer.byteLength(part) > NAME_MAX);
}

/** Whether a word names a folder that is there. */
export function isFolder(/** @type {string} */ word) {
  try {
    return fs.statSync(path.resolve(word)).isDirectory();
  } catch {
    return false;
  }
}

/** The start of a long text, on one line, for a message. */
export function shortText(/** @type {string} */ word, max = 60) {
  const one = word.replace(/\s+/g, " ").trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
}

/**
 * `-p` given with no prompt right after it (`-p --yes … "<prompt>"`): the prompt is the last word that is not a
 * folder that is there; a folder stays the folder. A word that reads as a prompt is the prompt even when nothing
 * else is said.
 * @param {string[]} positional @param {(w: string) => boolean} [folder]
 * @returns {{ task: string, positional: string[] } | { problem: string }}
 */
export function promptFromWords(positional, folder = isFolder) {
  for (let i = positional.length - 1; i >= 0; i--) {
    const w = /** @type {string} */ (positional[i]);
    if (promptLike(w) || !folder(w)) return { task: w, positional: positional.filter((_, k) => k !== i) };
  }
  return { problem: positional.length ? `-p has no prompt: ${positional.map((w) => `"${shortText(w)}"`).join(", ")} ${positional.length === 1 ? "is a folder" : "are folders"} — foldrun code [dir] -p "<what to do>"` : '-p has no prompt — foldrun code [dir] -p "<what to do>"' };
}

/** The message when the folder word reads as a prompt (no -p): never "<the whole brief> is not a folder". */
export function promptNotFolder(/** @type {string} */ word) {
  return `"${shortText(word)}" reads as a prompt, not a folder — give it with -p: foldrun code [dir] -p "<what to do>"`;
}
