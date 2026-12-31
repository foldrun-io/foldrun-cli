#!/bin/sh
# Installer for the foldrun CLI: saves the site, then installs the foldrun package with npm. --site
# cloudagent.ir hands over to cloudagent.ir's own installer (the cloudagent package, 28 Dec 2026).
# Usage: sh install.sh [--site foldrun.io|cloudagent.ir] [--no-install]
set -eu

usage() {
  echo "usage: sh install.sh [--site foldrun.io|cloudagent.ir] [--no-install]"
  echo "  --site        the site you belong to (default: \$KODER_SITE, else foldrun.io)"
  echo "  --no-install  only save the site, do not run npm"
}

site=""
install=1
while [ $# -gt 0 ]; do
  case "$1" in
    --site)
      [ $# -ge 2 ] || { echo "install.sh: --site needs a value (foldrun.io or cloudagent.ir)" >&2; exit 2; }
      site=$2; shift 2 ;;
    --site=*) site=${1#--site=}; shift ;;
    --no-install) install=0; shift ;;
    --help|-h) usage; exit 0 ;;
    *) echo "install.sh: unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

# The flag wins over the environment; the default keeps a bare run working.
[ -n "$site" ] || site=${KODER_SITE:-foldrun.io}
case "$site" in
  foldrun.io|cloudagent.ir) ;;
  *) echo "install.sh: unknown site '$site': allowed values are foldrun.io and cloudagent.ir" >&2; exit 2 ;;
esac

# CloudAgent installs from its own site (scripts/install-site.sh, served as cloudagent.ir/install.sh):
# npm's registry is unreliable from Iran (owner, 6 Dec 2026). That installer saves the site itself, once
# its CLI is installed, in the folder that reads (KODER_HOME included): nothing is written here first.
if [ "$install" -eq 1 ] && [ "$site" = cloudagent.ir ]; then
  command -v curl >/dev/null 2>&1 || { echo "install.sh: curl is needed to install from cloudagent.ir" >&2; exit 1; }
  # Fetched whole first: piped, a failed fetch would run an empty script and report success (Codex).
  got=$(mktemp "${TMPDIR:-/tmp}/cloudagent-site-install.XXXXXX")
  trap 'rm -f "$got"' EXIT
  curl -fsSL --connect-timeout 15 --max-time 120 https://cloudagent.ir/install.sh -o "$got" || { echo "install.sh: cloudagent.ir/install.sh could not be fetched — check the connection and run this again" >&2; exit 1; }
  [ -s "$got" ] || { echo "install.sh: cloudagent.ir/install.sh came back empty — run this again" >&2; exit 1; }
  rc=0
  sh "$got" || rc=$?
  exit "$rc"
fi

# KODER_HOME is CloudAgent's name for FOLDRUN_HOME and wins, as in the CLI (src/brand-words.mjs foldKoderEnv).
[ -z "${KODER_HOME:-}" ] || FOLDRUN_HOME=$KODER_HOME

# Pick the config folder by the same rules as src/dirs.mjs (foldrunDirs), so
# the CLI finds the file where it looks for it.
home=${HOME:-}
[ -n "$home" ] || { echo "install.sh: HOME is not set" >&2; exit 1; }
# A relative XDG path is ignored, as the XDG spec says.
abs() { case "${1:-}" in /*) return 0 ;; *) return 1 ;; esac; }
if [ -n "${FOLDRUN_HOME:-}" ]; then
  dir=$FOLDRUN_HOME
elif [ -e "$home/.foldrun" ]; then
  dir=$home/.foldrun
elif abs "${XDG_CONFIG_HOME:-}" || abs "${XDG_STATE_HOME:-}" || abs "${XDG_CACHE_HOME:-}"; then
  if abs "${XDG_CONFIG_HOME:-}"; then base=$XDG_CONFIG_HOME; else base=$home/.config; fi
  dir=$base/foldrun
else
  dir=$home/.foldrun
fi

# A CLI from cloudagent.ir from before the two brands had a package each is this same npm package: installing
# over it would take its koder command away. Its own package goes in first; then the two live side by side.
if [ "$install" -eq 1 ] && [ ! -e "$dir/site.cloudagent.json" ] && grep -qs '"site":"cloudagent.ir"' "$dir/site.json"; then
  echo "install.sh: this computer has CloudAgent's command line. Update that first, then run this again:" >&2
  echo "  curl -fsSL https://cloudagent.ir/install.sh | sh" >&2
  exit 1
fi

# Private folder and file: the config folder may later hold sign-in details.
# A folder that is already there keeps its mode: FOLDRUN_HOME may name a shared one. The private
# umask is for these files only; npm below gets the caller's own.
old_umask=$(umask)
umask 077
if [ ! -d "$dir" ]; then
  mkdir -p "$dir"
  chmod 700 "$dir" 2>/dev/null || true
fi

# Write to a temp file beside the target, then rename, so a reader never sees
# half a file.
at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
tmp=$(mktemp "$dir/.site.json.XXXXXX")
trap 'rm -f "$tmp"' EXIT
printf '{"site":"%s","by":"installer","at":"%s"}\n' "$site" "$at" > "$tmp"
chmod 600 "$tmp"
mv -f "$tmp" "$dir/site.json"
trap - EXIT
umask "$old_umask"

if [ "$install" -eq 1 ]; then
  if ! command -v npm >/dev/null 2>&1; then
    echo "install.sh: Node 26+ and npm are needed (https://nodejs.org)" >&2
    exit 1
  fi
  # npm only warns about an older Node and would put a release that needs a newer one in place of one that works.
  major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
  if ! [ "$major" -ge 26 ] 2>/dev/null; then
    echo "install.sh: foldrun needs Node 26 or newer; this is $(node --version 2>/dev/null || echo unknown). Install the newest LTS from https://nodejs.org, then run this again" >&2
    exit 1
  fi
  # Capture the status ourselves: under set -e a failure would exit anyway,
  # but this keeps npm's own code explicit.
  # An install stopped part way leaves npm's temporary folder (<npm root>/.foldrun-XXXXXXXX) behind and
  # the next install stops with ENOTEMPTY (a tester's Mac, 23 Dec 2026): npm's leftovers go first, and
  # when npm still stops, the old copy goes too and npm runs once more (this install replaces it anyway).
  root=$(npm root -g 2>/dev/null || true)
  leftovers() { [ -n "$root" ] || return 0; for d in "$root"/.foldrun-*; do [ -d "$d" ] && rm -rf "$d"; done; return 0; }
  leftovers
  rc=0
  npm install -g foldrun@latest || rc=$?
  if [ "$rc" -ne 0 ] && [ -n "$root" ]; then
    echo "install.sh: npm stopped; clearing what an earlier install left behind and trying once more" >&2
    leftovers
    rm -rf "${root:?}/foldrun"
    rc=0
    npm install -g foldrun@latest || rc=$?
  fi
  [ "$rc" -eq 0 ] || exit "$rc"
  # A copy from cloudagent.ir (before 28 Dec 2026) in this same npm prefix recorded its source (install.json): this copy replaced
  # it and is npm's. One in another prefix keeps its record (Codex).
  if [ -f "$dir/install.json" ] && command -v node >/dev/null 2>&1; then
    npm_prefix=$(npm prefix -g 2>/dev/null || true)
    rec_prefix=$(node -e 'try { console.log(require(process.argv[1]).prefix || "") } catch { console.log("") }' "$dir/install.json")
    [ -n "$npm_prefix" ] && [ "$rec_prefix" = "$npm_prefix" ] && rm -f "$dir/install.json"
  fi
fi

echo "saved site $site to $dir/site.json"
[ "$install" -eq 1 ] && echo "run: foldrun login"
exit 0
