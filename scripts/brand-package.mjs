#!/usr/bin/env node
// The cloudagent npm package, made from this source (owner, 28 Dec 2026: two CLIs, one per brand;
// foldrun-infra/docs/cloudagent-koder-plan.md §2). Never a second copy of the code: the foldrun package exactly
// as npm would publish it, with what names it changed:
//
//   package.json   name, description, homepage, keywords, bin (cloudagent)
//   README.md      packages/cloudagent/README.md
//   docs/          packages/cloudagent/docs (scripts/sync-docs.mjs writes both from ../foldrun-docs)
//   bin/           with bin/cloudagent.mjs, which foldrun's package leaves out
//
// Same version, dependencies, engines and `repository` (npm's provenance checks that one against this repo).
//
//   node scripts/brand-package.mjs --out <dir> [--from <checkout>] [--npm-name @scope/name] [--pack]
//
// Writes the package folder to <dir>/package; with --pack also <dir>/cloudagent-<version>.tgz.
// scripts/bundle.mjs puts the dependencies inside for cloudagent.ir, where people install it from. npm refuses the
// name `cloudagent` ("too similar to cloud-agent", 28 Dec 2026): --npm-name is the name of the copy release.yml puts on
// npm, once there is one (the repository variable CLOUDAGENT_NPM_NAME). Its commands and words are the same.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** npm, failing loudly. @param {string[]} a @param {string} cwd */
function npm(a, cwd) {
  const r = spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], shell: process.platform === "win32" });
  if (r.status !== 0) throw new Error(`npm ${a.join(" ")} failed (${r.status})`);
}

/** What the cloudagent package's package.json says, given foldrun's. @param {any} pkg @param {string} [npmName] npm's copy's name */
export function cloudagentManifest(pkg, npmName) {
  if (npmName !== undefined && !/^@[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/.test(npmName)) throw new Error(`--npm-name is a scoped name, @scope/name: ${npmName}`);
  return {
    ...pkg,
    name: npmName ?? "cloudagent",
    // How such a copy knows whose it is (src/package.mjs).
    ...(npmName ? { foldrunPackage: "cloudagent" } : {}),
    description: "CloudAgent's command line: a coding agent in your terminal, and your agents and flows on the platform.",
    bin: { cloudagent: "bin/cloudagent.mjs" },
    homepage: "https://cloudagent.ir",
    bugs: { url: "https://cloudagent.ir/contact/" },
    keywords: ["cloudagent", ...pkg.keywords],
    files: pkg.files.filter((/** @type {string} */ f) => f !== "!bin/cloudagent.mjs"),
    scripts: undefined,
    devDependencies: undefined,
  };
}

/** Turn an unpacked foldrun package (`dir`), from the checkout `root`, into cloudagent's, in place. */
export function toCloudagent(/** @type {string} */ dir, /** @type {string} */ root, /** @type {string | undefined} */ npmName = undefined) {
  const file = path.join(dir, "package.json");
  const own = path.join(root, "packages", "cloudagent");
  fs.writeFileSync(file, JSON.stringify(cloudagentManifest(JSON.parse(fs.readFileSync(file, "utf8")), npmName), null, 2) + "\n");
  fs.copyFileSync(path.join(own, "README.md"), path.join(dir, "README.md"));
  fs.copyFileSync(path.join(root, "bin", "cloudagent.mjs"), path.join(dir, "bin", "cloudagent.mjs"));
  fs.chmodSync(path.join(dir, "bin", "cloudagent.mjs"), 0o755);
  fs.rmSync(path.join(dir, "docs"), { recursive: true, force: true });
  fs.cpSync(path.join(own, "docs"), path.join(dir, "docs"), { recursive: true });
}

/** The package npm would publish from `root`, unpacked into `work`/package. */
export function unpacked(/** @type {string} */ root, /** @type {string} */ work) {
  npm(["pack", "--pack-destination", work], root);
  const tgz = fs.readdirSync(work).filter((f) => f.endsWith(".tgz"));
  if (tgz.length !== 1) throw new Error(`expected one package in ${work}, found ${tgz.length}`);
  if (spawnSync("tar", ["-xzf", tgz[0]], { cwd: work, stdio: "inherit" }).status !== 0) throw new Error("could not unpack the package");
  fs.rmSync(path.join(work, tgz[0]));
  return path.join(work, "package");
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const value = (/** @type {string} */ f) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);
  const root = path.resolve(value("--from") ?? path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
  if (!value("--out")) throw new Error("--out <dir> is needed");
  const out = path.resolve(String(value("--out")));
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "cloudagent-package-"));
  try {
    const dir = unpacked(root, work);
    toCloudagent(dir, root, value("--npm-name"));
    fs.rmSync(path.join(out, "package"), { recursive: true, force: true });
    fs.mkdirSync(out, { recursive: true });
    fs.cpSync(dir, path.join(out, "package"), { recursive: true });
    if (args.includes("--pack")) npm(["pack", "--ignore-scripts", "--pack-destination", out], path.join(out, "package"));
    console.log(path.join(out, "package"));
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}
