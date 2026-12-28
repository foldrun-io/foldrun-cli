#!/bin/sh
# cloudagent from __SITE_HOST__: curl -fsSL __SITE_URL__/install.sh | sh
#
# Installs cloudagent from __SITE_HOST__ itself, never from npm's registry: cloudagent.json names the release, its
# file and its sha256; the file holds every dependency, so npm installs it with no registry at all.
# Then cloudagent records the site and where it came from, so its daily update follows the same source.
# Needs Node.js 22 or newer (with npm) and curl.
#
# Settings, all optional:
#   CLOUDAGENT_INSTALL_FROM=…  fetch the package from another address (a mirror; updates still follow
#                              __SITE_HOST__)
#   CLOUDAGENT_PREFIX=…        install into this folder (its bin/ goes on PATH)
# (Until 28 Dec 2026 the folder was KODER_PREFIX: a script that sets that still works. A mirror named by its old
# setting holds the old package, so that one is not read.)
#
# (This file is a template: the site that serves it fills __SITE_URL__ and __SITE_HOST__, and __SITE__,
# the site cloudagent belongs to.)
set -eu

SITE_URL="__SITE_URL__"
SITE="__SITE__"

say() { printf '%s\n' "$*"; }
die() { printf 'cloudagent: %s\n' "$*" >&2; exit 1; }

home=${HOME:-}
[ -n "$home" ] || die "HOME is not set"
command -v curl >/dev/null 2>&1 || die "curl is needed — install it, then run this again"
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  die "cloudagent needs Node.js 22 or newer, with npm (https://nodejs.org) — install it, then run this again"
fi
major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
[ "$major" -ge 22 ] 2>/dev/null || die "cloudagent needs Node.js 22 or newer; this is $(node --version) — update it, then run this again"

from=${CLOUDAGENT_INSTALL_FROM:-$SITE_URL/cli}
from=${from%/}
work=$(mktemp -d "${TMPDIR:-/tmp}/cloudagent-install.XXXXXX")
trap 'rm -rf "$work"' EXIT INT TERM

say "Fetching cloudagent from $from"
curl -fsSL --connect-timeout 15 --max-time 60 "$from/cloudagent.json" -o "$work/cloudagent.json" || die "$from/cloudagent.json could not be fetched — check the connection and run this again"
# Signed releases (security review C-2, 22 Dec 2026): the site serves the package and its sha256 from one
# origin, so with a key pinned here cloudagent.json must come with cloudagent.json.sig, made with one of these keys
# (cloudagent's own list, src/self-update.mjs RELEASE_KEYS; scripts/RELEASE-SIGNING.md), before anything else is fetched.
# Only these: no variable adds a key (one that could would sign past them); the tests pin their own in a copy.
RELEASE_KEYS=""
keys=$(printf '%s' "$RELEASE_KEYS" | tr -s ' \n' ' ' | sed 's/^ //; s/ $//')
if [ -n "$keys" ]; then
  curl -fsSL --connect-timeout 15 --max-time 60 --max-filesize 4096 "$from/cloudagent.json.sig" -o "$work/cloudagent.json.sig" \
    || die "$from/cloudagent.json has no signature — nothing was installed; tell CloudAgent's support"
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
    process.exit(ok ? 0 : 1);' "$work/cloudagent.json" "$work/cloudagent.json.sig" "$keys" \
    || die "$from/cloudagent.json is not signed by a key this installer trusts — nothing was installed; tell CloudAgent's support"
fi
# The version, file and sha256, checked before anything is downloaded; no shell word comes from the file.
meta=$(node -e '
  const j = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  const ok = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(j.version) && j.file === `cloudagent-${j.version}.tgz` && /^[0-9a-f]{64}$/.test(j.sha256);
  if (!ok) process.exit(1);
  console.log(`${j.version} ${j.file} ${j.sha256}`);' "$work/cloudagent.json") || die "$from/cloudagent.json is not a cloudagent release"
version=${meta%% *}
rest=${meta#* }
file=${rest%% *}
sum=${rest#* }
say "cloudagent $version"
curl -fSL --connect-timeout 15 --max-time 900 --progress-bar "$from/$file" -o "$work/$file" || die "$from/$file could not be downloaded — run this again (a slow connection may need two tries)"
got=$(node -e 'const c = require("crypto"), f = require("fs"); console.log(c.createHash("sha256").update(f.readFileSync(process.argv[1])).digest("hex"))' "$work/$file")
[ "$got" = "$sum" ] || die "the download does not match its sha256 — nothing was installed; run this again"

# Where: CLOUDAGENT_PREFIX; else npm's own global folder when this user may write it; else a folder of
# cloudagent's own in the home folder: ~/.cloudagent, or the one an install from before 28 Dec 2026 made.
writable() { [ -w "$1" ] && { [ ! -e "$1/lib" ] || [ -w "$1/lib" ]; } && { [ ! -e "$1/lib/node_modules" ] || [ -w "$1/lib/node_modules" ]; } && { [ ! -e "$1/bin" ] || [ -w "$1/bin" ]; }; }
prefix=${CLOUDAGENT_PREFIX:-${KODER_PREFIX:-}}
if [ -z "$prefix" ]; then
  prefix=$(npm prefix -g 2>/dev/null || true)
  if [ -z "$prefix" ] || ! writable "$prefix"; then
    prefix=$home/.cloudagent
    [ ! -d "$home/.koder/lib/node_modules" ] || prefix=$home/.koder
  fi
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
# Installed into a folder of its own beside the global packages, started there, and only then moved into place
# by the package itself (src/place.mjs): whatever stops, what was on this computer goes on working.
modules=$prefix/lib/node_modules
mkdir -p "$modules"
# The folder's name is ours, never the package's (a scoped one has a slash). What an install stopped part way left
# there, src/place.mjs clears once it is an hour old: a younger one may be another installer's at work.
staged=$(mktemp -d "$modules/.cloudagent-new-XXXXXX") || die "$modules cannot be written"
trap 'rm -rf "$work" "$staged"' EXIT INT TERM
npm install -g --prefix "$staged" --offline --ignore-scripts --bin-links=true --no-audit --no-fund --no-update-notifier --loglevel=error "$work/$file" \
  || die "npm could not install the package (its message is above) — what was here before is unchanged"
placed=$(node "$staged/lib/node_modules/$name/src/place.mjs" "$prefix" "$SITE" "$SITE_URL/cli" "$version") \
  || die "$version could not be put in place, and what was here before is unchanged: $placed"

bin=$prefix/bin
case ":$PATH:" in
  *":$bin:"*) ;;
  *)
    # On PATH from the next terminal: one line in the shell's start files, written once.
    # The folder as shell data (single-quoted), whatever characters its name has.
    quoted=$(printf '%s' "$bin" | sed "s/'/'\\\\''/g")
    line="export PATH='$quoted':\"\$PATH\" # cloudagent"
    for rc in "$home/.zshrc" "$home/.bashrc" "$home/.profile"; do
      case "$rc" in
        */.zshrc) [ -e "$rc" ] || [ "$(basename "${SHELL:-}")" = zsh ] || continue ;;
        */.bashrc) [ -e "$rc" ] || [ "$(basename "${SHELL:-}")" = bash ] || continue ;;
      esac
      grep -qsF "$line" "$rc" || printf '\n%s\n' "$line" >> "$rc"
    done
    say "cloudagent is in $bin — open a new terminal, or run: export PATH=\"$bin:\$PATH\""
    ;;
esac
say "cloudagent $version is installed. Next: cloudagent login"
