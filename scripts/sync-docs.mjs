#!/usr/bin/env node
// Copy the customer-facing docs into this package, the way Next.js ships its
// docs in node_modules/next/dist/docs: a coding agent reads the version of
// the docs that matches the CLI it is driving, from disk, offline.
//
//   node scripts/sync-docs.mjs            write docs/ from ../foldrun-docs
//   node scripts/sync-docs.mjs --check    exit 1 when docs/ is stale
//
// Two sets, one per package (28 Dec 2026): docs/ in foldrun's words, and packages/cloudagent/docs in
// CloudAgent's, which scripts/brand-package.mjs puts into the cloudagent package. Both come from the same pages
// by foldrun-docs' own rules (customer-docs.mjs, src/lib/brand.ts); neither is edited here.
//
// Not everything in foldrun-docs is for a customer. Which pages ship, and
// which sections of them, is foldrun-docs/customer-docs.mjs — the same rule
// the dashboard's assistant answers from — so this script only copies.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = path.resolve(process.env.FOLDRUN_DOCS_DIR || path.resolve(here, "../../foldrun-docs"));
/** @type {{ dir: string, name: string, pages: () => Promise<Record<string, string>> }[]} */
const SETS = [
  { dir: path.resolve(here, "../docs"), name: "docs/", pages: () => bundle() },
  { dir: path.resolve(here, "../packages/cloudagent/docs"), name: "packages/cloudagent/docs/", pages: () => cloudagentBundle() },
];

// The skills Claude Code gets from the setup (/slides, /design, /whiteboard) are the platform gallery's own files,
// the same an agent gets by name: shipped here as they are, so the setup needs no sign-in and no second text exists.
const GALLERY = path.resolve(here, "../../foldrun-platform/gallery/skills");
const SKILLS = path.resolve(here, "../src/skills");
const SHIPPED_SKILLS = ["slides", "design", "whiteboard"];

function syncSkills(/** @type {boolean} */ check) {
  if (!fs.existsSync(GALLERY)) return console.log("no ../foldrun-platform beside this checkout — src/skills/ ships as committed");
  const read = (/** @type {string} */ f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null);
  const stale = SHIPPED_SKILLS.filter((n) => read(path.join(SKILLS, `${n}.md`)) !== read(path.join(GALLERY, n, "SKILL.md")));
  if (check && stale.length) {
    console.error(`src/skills/ is stale against ../foldrun-platform/gallery/skills: ${stale.join(", ")} — run node scripts/sync-docs.mjs`);
    process.exit(1);
  }
  if (check) return console.log(`src/skills/ is current (${SHIPPED_SKILLS.length} skills)`);
  fs.mkdirSync(SKILLS, { recursive: true });
  for (const n of stale) fs.copyFileSync(path.join(GALLERY, n, "SKILL.md"), path.join(SKILLS, `${n}.md`));
  console.log(`wrote ${stale.length} changed of ${SHIPPED_SKILLS.length} skills to src/skills/`);
}

/** The customer docs, by the docs repo's own rule. Imported only when the
 *  sibling is there: the release job checks out this repository alone. */
export async function bundle() {
  const { customerDocs } = await import(pathToFileURL(path.join(SOURCE, "customer-docs.mjs")).href);
  return customerDocs(SOURCE);
}

/** The same pages as CloudAgent's docs site words them. */
export async function cloudagentBundle() {
  const { cloudagentDocs } = await import(pathToFileURL(path.join(SOURCE, "cloudagent-docs.mjs")).href);
  return cloudagentDocs(SOURCE);
}

// The release job checks out this repository alone, and foldrun-docs is
// private, so there is nothing to compare docs/ against there. What ships is
// docs/ as committed — which the pre-push hook has already checked against
// the sibling. A check with no source passes on a docs/ that has pages and
// fails on an empty one; a sync with no source is an error.
async function main() {
  const check = process.argv.includes("--check");
  syncSkills(check);
  const have = (/** @type {string} */ dir) => (fs.existsSync(dir) ? Object.fromEntries(fs.readdirSync(dir).filter((n) => n.endsWith(".md")).map((n) => [n, fs.readFileSync(path.join(dir, n), "utf8")])) : {});
  let bad = false;
  for (const { dir, name, pages } of SETS) {
    const now = have(dir);
    if (!fs.existsSync(SOURCE)) {
      const n = Object.keys(now).length;
      if (check && n > 0) {
        console.log(`no ../foldrun-docs beside this checkout — ${name} ships as committed (${n} pages)`);
        continue;
      }
      console.error(`no ../foldrun-docs beside this checkout${n ? "" : `, and ${name} is empty`} — nothing to sync from`);
      process.exit(1);
    }
    const want = await pages();
    const stale = [...new Set([...Object.keys(want), ...Object.keys(now)])].filter((n) => want[n] !== now[n]);
    if (check) {
      if (stale.length) {
        console.error(`${name} is stale against ../foldrun-docs: ${stale.join(", ")} — run node scripts/sync-docs.mjs`);
        bad = true;
      } else console.log(`${name} is current (${Object.keys(want).length} pages)`);
      continue;
    }
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    for (const [n, text] of Object.entries(want)) fs.writeFileSync(path.join(dir, n), text);
    console.log(`wrote ${Object.keys(want).length} pages to ${name}${stale.length ? ` (${stale.length} changed)` : ""}`);
  }
  if (bad) process.exit(1);
}

// Run only as a program. Importing this file for bundle() — a test, an
// audit — used to run a whole sync and rewrite docs/ as a side effect.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
