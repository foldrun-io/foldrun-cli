#!/bin/sh
# koder from __SITE_HOST__: curl -fsSL __SITE_URL__/install.sh | sh
#
# Installs koder from __SITE_HOST__ itself, never from npm's registry: koder.json names the release, its
# file and its sha256; the file holds every dependency, so npm installs it with no registry at all.
# Then koder records the site and where it came from, so its daily update follows the same source.
# Needs Node.js 22 or newer (with npm) and curl.
#
# Settings, all optional:
#   KODER_INSTALL_FROM=…  fetch the package from another address (a mirror; updates still follow
#                         __SITE_HOST__)
#   KODER_PREFIX=…        install into this folder (its bin/ goes on PATH)
#
# (This file is a template: the site that serves it fills __SITE_URL__ and __SITE_HOST__, and __SITE__,
# the site koder belongs to.)
set -eu

SITE_URL="__SITE_URL__"
SITE="__SITE__"

say() { printf '%s\n' "$*"; }
die() { printf 'koder: %s\n' "$*" >&2; exit 1; }

home=${HOME:-}
[ -n "$home" ] || die "HOME is not set"
command -v curl >/dev/null 2>&1 || die "curl is needed — install it, then run this again"
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  die "koder needs Node.js 22 or newer, with npm (https://nodejs.org) — install it, then run this again"
fi
major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
[ "$major" -ge 22 ] 2>/dev/null || die "koder needs Node.js 22 or newer; this is $(node --version) — update it, then run this again"

from=${KODER_INSTALL_FROM:-$SITE_URL/koder}
from=${from%/}
work=$(mktemp -d "${TMPDIR:-/tmp}/koder-install.XXXXXX")
trap 'rm -rf "$work"' EXIT INT TERM

say "Fetching koder from $from"
curl -fsSL --connect-timeout 15 --max-time 60 "$from/koder.json" -o "$work/koder.json" || die "$from/koder.json could not be fetched — check the connection and run this again"
# Signed releases (security review C-2, 22 Dec 2026): the site serves the package and its sha256 from one
# origin, so with a key pinned here koder.json must come with koder.json.sig, made with one of these keys
# (koder's own list, src/self-update.mjs RELEASE_KEYS; scripts/RELEASE-SIGNING.md), before anything else is fetched.
# Only these: no variable adds a key (one that could would sign past them); the tests pin their own in a copy.
RELEASE_KEYS=""
keys=$(printf '%s' "$RELEASE_KEYS" | tr -s ' \n' ' ' | sed 's/^ //; s/ $//')
if [ -n "$keys" ]; then
  curl -fsSL --connect-timeout 15 --max-time 60 --max-filesize 4096 "$from/koder.json.sig" -o "$work/koder.json.sig" \
    || die "$from/koder.json has no signature — nothing was installed; tell CloudAgent's support"
  node -e '
    const c = require("crypto"), f = require("fs");
    const [file, sigFile, keys] = process.argv.slice(1);
    const text = f.readFileSync(sigFile, "utf8").trim();
    if (text.length > 512 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) process.exit(1);
    const data = f.readFileSync(file), sig = Buffer.from(text, "base64");
    const ok = keys.split(" ").some((k) => {
      try {
        const key = c.createPublicKey({ key: Buffer.from(k, "base64"), format: "der", type: "spki" });
        return key.asymmetricKeyType === "ec" && key.asymmetricKeyDetails.namedCurve === "prime256v1" && c.verify("sha256", data, key, sig);
      } catch { return false; }
    });
    process.exit(ok ? 0 : 1);' "$work/koder.json" "$work/koder.json.sig" "$keys" \
    || die "$from/koder.json is not signed by a key this installer trusts — nothing was installed; tell CloudAgent's support"
fi
# The version, file and sha256, checked before anything is downloaded; no shell word comes from the file.
meta=$(node -e '
  const j = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  const ok = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(j.version) && j.file === `koder-${j.version}.tgz` && /^[0-9a-f]{64}$/.test(j.sha256);
  if (!ok) process.exit(1);
  console.log(`${j.version} ${j.file} ${j.sha256}`);' "$work/koder.json") || die "$from/koder.json is not a koder release"
version=${meta%% *}
rest=${meta#* }
file=${rest%% *}
sum=${rest#* }
say "koder $version"
curl -fSL --connect-timeout 15 --max-time 900 --progress-bar "$from/$file" -o "$work/$file" || die "$from/$file could not be downloaded — run this again (a slow connection may need two tries)"
got=$(node -e 'const c = require("crypto"), f = require("fs"); console.log(c.createHash("sha256").update(f.readFileSync(process.argv[1])).digest("hex"))' "$work/$file")
[ "$got" = "$sum" ] || die "the download does not match its sha256 — nothing was installed; run this again"

# Where: KODER_PREFIX; else npm's own global folder when this user may write it; else a folder of
# koder's own in the home folder.
writable() { [ -w "$1" ] && { [ ! -e "$1/lib" ] || [ -w "$1/lib" ]; } && { [ ! -e "$1/lib/node_modules" ] || [ -w "$1/lib/node_modules" ]; } && { [ ! -e "$1/bin" ] || [ -w "$1/bin" ]; }; }
prefix=${KODER_PREFIX:-}
if [ -z "$prefix" ]; then
  prefix=$(npm prefix -g 2>/dev/null || true)
  if [ -z "$prefix" ] || ! writable "$prefix"; then prefix=$home/.koder; fi
fi
mkdir -p "$prefix"
prefix=$(cd "$prefix" && pwd) || die "$prefix cannot be used"
# The package's name, from its own package.json (not the first one in the folder), before npm runs.
name=$(tar -xzOf "$work/$file" package/package.json | node -e '
  let t = ""; process.stdin.on("data", (d) => (t += d)).on("end", () => {
    const n = JSON.parse(t).name;
    if (typeof n !== "string" || !/^(@[a-z0-9._-]+\/)?[a-z0-9._-]+$/.test(n)) process.exit(1);
    console.log(n);
  });') || die "the package has no name — nothing was installed"
# An install stopped part way (a closed terminal, a lost connection) leaves npm's own temporary
# folder (lib/node_modules/.<name>-XXXXXXXX) behind, and the next npm install then stops with
# ENOTEMPTY when it moves the old package aside (a tester's Mac, 23 Dec 2026). Those are only
# npm's leftovers, so they go first; when npm still stops, the old copy goes too and npm runs once
# more, since this install replaces it anyway.
modules=$prefix/lib/node_modules
case $name in */*) scope=${name%%/*}/; base=${name#*/} ;; *) scope=; base=$name ;; esac
leftovers() { for d in "$modules/$scope.$base"-*; do [ -d "$d" ] && rm -rf "$d"; done; return 0; }
leftovers
npmi() { npm install -g --prefix "$prefix" --offline --ignore-scripts --no-audit --no-fund --no-update-notifier --loglevel=error "$work/$file"; }
if ! npmi; then
  say "npm stopped; clearing what an earlier install left behind and trying once more"
  leftovers
  rm -rf "${modules:?}/$name"
  npmi || die "npm could not install the package (its message is above)"
fi

pkg=$prefix/lib/node_modules/$name
[ -f "$pkg/bin/koder.mjs" ] || die "koder was installed, but its program is not where npm puts it ($pkg) — run this again"
# koder records the site and the source itself (its folders are its own business).
node --input-type=module -e '
  const [pkg, site, source, prefix, version] = process.argv.slice(1);
  const { pathToFileURL } = await import("node:url");
  const { recordInstall } = await import(pathToFileURL(pkg + "/src/site.mjs").href);
  const at = recordInstall({ site, source, prefix, version });
  console.log("koder belongs to " + site);' "$pkg" "$SITE" "$SITE_URL/koder" "$prefix" "$version" || die "koder was installed, but the site could not be saved"

bin=$prefix/bin
case ":$PATH:" in
  *":$bin:"*) ;;
  *)
    # On PATH from the next terminal: one line in the shell's start files, written once.
    # The folder as shell data (single-quoted), whatever characters its name has.
    quoted=$(printf '%s' "$bin" | sed "s/'/'\\\\''/g")
    line="export PATH='$quoted':\"\$PATH\" # koder"
    for rc in "$home/.zshrc" "$home/.bashrc" "$home/.profile"; do
      case "$rc" in
        */.zshrc) [ -e "$rc" ] || [ "$(basename "${SHELL:-}")" = zsh ] || continue ;;
        */.bashrc) [ -e "$rc" ] || [ "$(basename "${SHELL:-}")" = bash ] || continue ;;
      esac
      grep -qsF "$line" "$rc" || printf '\n%s\n' "$line" >> "$rc"
    done
    say "koder is in $bin — open a new terminal, or run: export PATH=\"$bin:\$PATH\""
    ;;
esac
say "koder $version is installed. Next: koder login"
