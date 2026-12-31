#!/usr/bin/env node
// A self-contained package, for sites that cannot rely on npm's registry (cloudagent.ir: npm is
// unreliable from Iran, and the registry's package name is foldrun's). Owner, 6 Dec 2026;
// foldrun-infra/docs/cloudagent-koder-plan.md §4, slice D.
//
//   node scripts/bundle.mjs [--out <dir>] [--from <checkout>] [--brand cloudagent]
//
// Two of them since the split (28 Dec 2026): `--brand cloudagent` is the cloudagent package
// (cloudagent-<version>.tgz, cloudagent.json), what cloudagent.ir's installers and that package's updates take,
// served at /cli/. Without it, koder-<version>.tgz: the foldrun package under koder's name with the `koder`
// command it had, for installs from before the split, whose updater knows only that name (/koder/).
//
// Writes, into <dir> (default: dist-koder/):
//   koder-<version>.tgz  the npm package with every runtime dependency inside it (bundleDependencies),
//                        so `npm install -g ./koder-<version>.tgz --offline` needs no registry at all
//   koder.json           { version, file, sha256, size, node } — what an installer and koder's
//                        self-update read first, and check the download against
//   koder.json.sig       its signature, with KODER_SIGNING_KEY (scripts/RELEASE-SIGNING.md); required
//                        when the release pins a key (src/self-update.mjs RELEASE_KEYS), or its koder would refuse it
//
// What it leaves out: devDependencies, and optional dependencies (the Claude Agent SDK's per-platform
// program, one per OS and CPU: a bundle built on one machine would carry the wrong one, and koder itself
// never starts it — only `koder run` with the claude engine does, which then says what to install).
// release.yml runs this after the tests and attaches both files to the GitHub release; cloudagent.ir's
// Worker serves them under its own name (/koder/koder.json, /koder/koder-<v>.tgz).

import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { toCloudagent, unpacked } from "./brand-package.mjs";
import { pinnedAt, signFile } from "./release-key.mjs";

const args = process.argv.slice(2);
// --from <dir>: pack that checkout (the commit a tag names), not this one (release.yml, Codex).
const fromAt = args.indexOf("--from");
const ROOT = path.resolve(fromAt >= 0 && args[fromAt + 1] ? args[fromAt + 1] : path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
const outAt = args.indexOf("--out");
const CLOUDAGENT = args[args.indexOf("--brand") + 1] === "cloudagent" && args.includes("--brand");
/** What the files are called: src/self-update.mjs bundleName. */
const NAME = CLOUDAGENT ? "cloudagent" : "koder";
const OUT = path.resolve(outAt >= 0 && args[outAt + 1] ? args[outAt + 1] : path.join(ROOT, "dist-koder"));

/** npm, failing loudly; its stdout. @param {string[]} a @param {string} cwd */
function npm(a, cwd) {
  const r = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], shell: process.platform === "win32" });
  if (r.status !== 0) throw new Error(`npm ${a.join(" ")} failed (${r.status})`);
  return r.stdout;
}

/** The one .tgz npm pack wrote into `dir` (its stdout also carries the scripts' output). @param {string} dir */
function onlyTgz(dir) {
  const all = fs.readdirSync(dir).filter((f) => f.endsWith(".tgz"));
  if (all.length !== 1) throw new Error(`expected one package in ${dir}, found ${all.length}`);
  return all[0];
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), "koder-bundle-"));
try {
  // 1. The package exactly as npm publishes it (its `files`, its prepack check).
  const pkgDir = unpacked(ROOT, work);
  if (CLOUDAGENT) toCloudagent(pkgDir, ROOT);
  const pkgFile = path.join(pkgDir, "package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgFile, "utf8"));

  if (!CLOUDAGENT) pkg.bin = { ...pkg.bin, koder: "bin/koder.mjs" };

  // 2. Every runtime dependency goes inside, at the versions the checkout's lockfile pins (what the release's
  //    tests ran on, Codex); nothing runs at install (no scripts here or in them).
  const lock = path.join(ROOT, "package-lock.json");
  if (!fs.existsSync(lock)) throw new Error(`no package-lock.json in ${ROOT}: the bundle is built from the lockfile`);
  fs.copyFileSync(lock, path.join(pkgDir, "package-lock.json"));
  npm(["ci", "--omit=dev", "--omit=optional", "--omit=peer", "--ignore-scripts", "--no-audit", "--no-fund"], pkgDir);
  fs.rmSync(path.join(pkgDir, "package-lock.json"));
  delete pkg.devDependencies;
  delete pkg.scripts;
  // `overrides` already shaped the tree npm ci just installed (the lockfile holds it); left in, npm 11 refuses to
  // pack a bundled package it touches (EBUNDLEOVERRIDE, zod), which failed the 53.1.0 release.
  delete pkg.overrides;
  pkg.bundleDependencies = Object.keys(pkg.dependencies ?? {});
  // The mark of this package (src/self-update.mjs bundleInstall): an npm install of the same version over it
  // has none, so its updates go back to npm (Codex).
  fs.writeFileSync(path.join(pkgDir, `${NAME}-bundle.json`), JSON.stringify({ bundle: true, version: pkg.version }) + "\n");
  if (Array.isArray(pkg.files)) pkg.files.push(`${NAME}-bundle.json`);
  fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + "\n");

  // 3. Packed again, now with node_modules inside, under koder's name.
  const bundled = path.join(work, "bundled");
  fs.mkdirSync(bundled);
  npm(["pack", "--ignore-scripts", "--pack-destination", bundled], pkgDir);
  const again = path.join("bundled", onlyTgz(bundled));
  fs.mkdirSync(OUT, { recursive: true });
  const file = `${NAME}-${pkg.version}.tgz`;
  fs.copyFileSync(path.join(work, again), path.join(OUT, file));
  const bytes = fs.readFileSync(path.join(OUT, file));
  const manifest = { version: pkg.version, file, sha256: crypto.createHash("sha256").update(bytes).digest("hex"), size: bytes.length, node: pkg.engines?.node ?? ">=26" };
  fs.writeFileSync(path.join(OUT, `${NAME}.json`), JSON.stringify(manifest, null, 2) + "\n");
  console.log(`${path.join(OUT, file)} (${(bytes.length / 1e6).toFixed(1)} MB) sha256 ${manifest.sha256}`);
  // The keys the packed tree pins, not this checkout's: those are the ones its koder checks.
  const signed = signFile(path.join(OUT, `${NAME}.json`), { key: process.env.KODER_SIGNING_KEY, pinned: pinnedAt(ROOT) });
  console.log(signed ? `${signed} written` : `${NAME}.json is not signed (no KODER_SIGNING_KEY, and this release pins no key)`);
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
