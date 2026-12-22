#!/usr/bin/env node
// The key that signs koder's site releases (src/self-update.mjs RELEASE_KEYS; scripts/RELEASE-SIGNING.md).
//
//   node scripts/release-key.mjs new <dir>            a P-256 key pair: <dir>/koder-release.key (0600, never
//                                                     committed) and koder-release.pub; prints the line to pin
//   node scripts/release-key.mjs sign <file>          <file>.sig with KODER_SIGNING_KEY (a PEM private key)
//   node scripts/release-key.mjs verify <file> [key…] <file>.sig against the given key lines, else the pinned ones

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { RELEASE_KEYS, keyLine, signRelease, verifyRelease } from "../src/self-update.mjs";

/** Signs `file` into `file`.sig with `key` (PEM). `pinned`: the keys the release itself pins — with any,
 *  no key or another key is an error, since every koder of that release would refuse it.
 *  @param {string} file @param {{ key?: string, pinned: readonly string[] }} o @returns {string | null} the .sig written */
export function signFile(file, { key, pinned }) {
  const bytes = fs.readFileSync(file);
  if (!key) {
    if (pinned.length) throw new Error(`${path.basename(file)}: this release pins a signing key (src/self-update.mjs RELEASE_KEYS) but KODER_SIGNING_KEY is not set — its koder would refuse it`);
    return null;
  }
  const sig = signRelease(bytes, key);
  if (pinned.length && !verifyRelease(bytes, sig, pinned)) throw new Error(`${path.basename(file)}: KODER_SIGNING_KEY is not one of the keys this release pins — its koder would refuse it`);
  fs.writeFileSync(`${file}.sig`, sig);
  return `${file}.sig`;
}

/** The keys a checkout pins, read from its source (a tag's checkout has no node_modules to import it
 *  with); an older one, with no RELEASE_KEYS, pins none. @param {string} root */
export function pinnedAt(root) {
  const at = path.join(root, "src", "self-update.mjs");
  const text = fs.existsSync(at) ? fs.readFileSync(at, "utf8") : "";
  const list = /^export const RELEASE_KEYS = Object\.freeze\(.*?\(\[([\s\S]*?)\]\)\);/m.exec(text);
  // A list this cannot read is an error, never "none pinned": that would ship a release its koder refuses.
  if (!list && /\bRELEASE_KEYS\s*=/.test(text)) throw new Error(`${at}: RELEASE_KEYS is not in the form this reads (Object.freeze(/** … */ ([ "…", ])))`);
  return list ? [...list[1].matchAll(/"([A-Za-z0-9+/]+={0,2})"/g)].map((m) => m[1]) : [];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [cmd, arg, ...rest] = process.argv.slice(2);
  if (cmd === "new" && arg) {
    const { privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    fs.mkdirSync(arg, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(arg, "koder-release.key"), pem, { mode: 0o600, flag: "wx" });
    fs.writeFileSync(path.join(arg, "koder-release.pub"), crypto.createPublicKey(pem).export({ type: "spki", format: "pem" }), { flag: "wx" });
    console.log(keyLine(pem));
  } else if (cmd === "sign" && arg) {
    console.log(signFile(arg, { key: process.env.KODER_SIGNING_KEY, pinned: [] }) ?? "KODER_SIGNING_KEY is not set");
  } else if (cmd === "verify" && arg) {
    const keys = rest.length ? rest : [...RELEASE_KEYS];
    const ok = verifyRelease(fs.readFileSync(arg), fs.readFileSync(`${arg}.sig`, "utf8"), keys);
    console.log(ok ? "signed by a pinned key" : "NOT signed by any of these keys");
    process.exitCode = ok ? 0 : 1;
  } else {
    console.error("usage: release-key.mjs new <dir> | sign <file> | verify <file> [key…]");
    process.exitCode = 2;
  }
}
