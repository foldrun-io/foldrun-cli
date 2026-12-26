# koder from __SITE_HOST__: irm __SITE_URL__/install.ps1 | iex
#
# Installs koder from __SITE_HOST__ itself, never from npm's registry: koder.json names the release, its
# file and its sha256; the file holds every dependency, so npm installs it with no registry at all.
# Then koder records the site and where it came from, so its daily update follows the same source.
# Needs Node.js 22 or newer (with npm).
#
# Settings, all optional: $env:KODER_INSTALL_FROM (a mirror; updates still follow __SITE_HOST__),
# $env:KODER_PREFIX (install into this folder).
#
# (This file is a template: the site that serves it fills __SITE_URL__ and __SITE_HOST__, and __SITE__,
# the site koder belongs to.)

# `irm ... | iex` runs this in the caller's scope: everything below runs in a child scope, so the caller's
# $ErrorActionPreference and variables are left as they were (a setup script that runs this goes on, Codex).
& {
$ErrorActionPreference = "Stop"
$SiteUrl = "__SITE_URL__"
$Site = "__SITE__"

function Fail([string]$Message) {
  Write-Host "koder: $Message" -ForegroundColor Red
  throw "koder was not installed"
}

if (-not (Get-Command node -ErrorAction SilentlyContinue) -or -not (Get-Command npm -ErrorAction SilentlyContinue)) {
  Fail "koder needs Node.js 22 or newer, with npm (https://nodejs.org) - install it, then run this again"
}
# npm.cmd, not npm: PowerShell would run npm.ps1, which a restricted execution policy refuses (Codex).
$npm = (Get-Command npm.cmd -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (-not $npm) { $npm = (Get-Command npm -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source }
if (-not $npm) { Fail "koder needs Node.js 22 or newer, with npm (https://nodejs.org) - install it, then run this again" }
# From `node --version` (v22.1.0): Windows PowerShell 5.1 strips double quotes from a native command's
# arguments, so no JavaScript is passed on the command line.
$major = [int](((node --version) -replace '^v', '').Split('.')[0])
if ($major -lt 22) { Fail "koder needs Node.js 22 or newer; this is $(node --version) - update it, then run this again" }

$from = if ($env:KODER_INSTALL_FROM) { $env:KODER_INSTALL_FROM.TrimEnd("/") } else { "$SiteUrl/koder" }
$work = Join-Path ([System.IO.Path]::GetTempPath()) ("koder-install-" + [System.Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $work | Out-Null
try {
  Write-Host "Fetching koder from $from"
  try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 60 -Uri "$from/koder.json" -OutFile (Join-Path $work "koder.json") }
  catch { Fail "$from/koder.json could not be fetched - check the connection and run this again" }
  # Signed releases (security review C-2, 22 Dec 2026): with a key pinned here, koder.json must come with
  # koder.json.sig, made with one of these keys (koder's own list, src/self-update.mjs RELEASE_KEYS), before anything
  # else is fetched. Only these: no variable adds a key (one that could would sign past them).
  $releaseKeys = ""
  $keys = @("$releaseKeys".Split(" ", [System.StringSplitOptions]::RemoveEmptyEntries))
  if ($keys.Count -gt 0) {
    try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 60 -Uri "$from/koder.json.sig" -OutFile (Join-Path $work "koder.json.sig") }
    catch { Fail "$from/koder.json has no signature - nothing was installed; tell CloudAgent's support" }
    $verify = @'
const c = await import("node:crypto"), f = await import("node:fs");
const [file, sigFile, ...keys] = process.argv.slice(2);
const text = f.readFileSync(sigFile, "utf8").trim();
if (text.length > 512 || !/^[A-Za-z0-9+/]+={0,2}$/.test(text)) process.exit(1);
const data = f.readFileSync(file), sig = Buffer.from(text, "base64");
const ok = keys.some((k) => {
  try {
    const key = c.createPublicKey({ key: Buffer.from(k, "base64"), format: "der", type: "spki" });
    return key.asymmetricKeyType === "ec" && key.asymmetricKeyDetails.namedCurve === "prime256v1" && c.verify("sha256", data, key, sig);
  } catch { return false; }
});
process.exit(ok ? 0 : 1);
'@
    $verifyFile = Join-Path $work "verify.mjs"
    Set-Content -Path $verifyFile -Value $verify -Encoding ASCII
    & node $verifyFile (Join-Path $work "koder.json") (Join-Path $work "koder.json.sig") @keys
    if ($LASTEXITCODE -ne 0) { Fail "$from/koder.json is not signed by a key this installer trusts - nothing was installed; tell CloudAgent's support" }
  }
  $j = Get-Content -Raw (Join-Path $work "koder.json") | ConvertFrom-Json
  if (-not ("$($j.version)" -match '^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$') -or $j.file -ne "koder-$($j.version).tgz" -or -not ("$($j.sha256)" -match '^[0-9a-f]{64}$')) {
    Fail "$from/koder.json is not a koder release"
  }
  $version = "$($j.version)"
  $file = Join-Path $work $j.file
  Write-Host "koder $version"
  try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 900 -Uri "$from/$($j.file)" -OutFile $file }
  catch { Fail "$from/$($j.file) could not be downloaded - run this again (a slow connection may need two tries)" }
  $got = (Get-FileHash -Algorithm SHA256 -Path $file).Hash.ToLowerInvariant()
  if ($got -ne $j.sha256) { Fail "the download does not match its sha256 - nothing was installed; run this again" }

  $prefix = if ($env:KODER_PREFIX) { $env:KODER_PREFIX } else { (& $npm prefix -g).Trim() }
  New-Item -ItemType Directory -Force -Path $prefix | Out-Null
  # Absolute, so the PATH entry works from any folder (Codex).
  $prefix = (Resolve-Path -LiteralPath $prefix).Path
  # The package's name, from its own package.json (not the first one in the folder), before npm runs.
  tar -xzf $file -C $work package/package.json
  if ($LASTEXITCODE -ne 0) { Fail "the package could not be read - nothing was installed" }
  $name = (Get-Content -Raw (Join-Path $work "package\package.json") | ConvertFrom-Json).name
  if (-not ("$name" -match '^(@[a-z0-9._-]+/)?[a-z0-9._-]+$')) { Fail "the package has no name - nothing was installed" }
  # An install stopped part way leaves npm's temporary folder (node_modules\.<name>-XXXXXXXX)
  # behind, and the next install stops with ENOTEMPTY or EPERM (23 Dec 2026). Those are npm's own
  # leftovers, so they go first; when npm still stops, the old copy goes too and npm runs once more.
  $modules = Join-Path $prefix "node_modules"
  $parts = "$name" -split "/", 2
  $scopeDir = if ($parts.Count -eq 2) { Join-Path $modules $parts[0] } else { $modules }
  $base = $parts[-1]
  function Remove-Leftovers {
    if (Test-Path -LiteralPath $scopeDir) {
      Get-ChildItem -LiteralPath $scopeDir -Directory -Force -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -like ".$base-*" } |
        ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }
    }
  }
  Remove-Leftovers
  & $npm install -g --prefix "$prefix" --offline --ignore-scripts --no-audit --no-fund --no-update-notifier --loglevel=error "$file"
  if ($LASTEXITCODE -ne 0) {
    Write-Host "npm stopped; clearing what an earlier install left behind and trying once more"
    Remove-Leftovers
    Remove-Item -LiteralPath (Join-Path $modules $name) -Recurse -Force -ErrorAction SilentlyContinue
    & $npm install -g --prefix "$prefix" --offline --ignore-scripts --no-audit --no-fund --no-update-notifier --loglevel=error "$file"
    if ($LASTEXITCODE -ne 0) { Fail "npm could not install the package (its message is above)" }
  }

  $pkg = Join-Path (Join-Path $prefix "node_modules") $name
  if (-not (Test-Path (Join-Path $pkg "bin\koder.mjs"))) { Fail "koder was installed, but its program is not where npm puts it ($pkg) - run this again" }
  $record = @'
const [pkg, site, source, prefix, version] = process.argv.slice(2);
const { pathToFileURL } = await import("node:url");
const path = await import("node:path");
const { recordInstall } = await import(pathToFileURL(path.join(pkg, "src", "site.mjs")).href);
const at = recordInstall({ site, source, prefix, version });
console.log("koder belongs to " + site);
'@
  $recordFile = Join-Path $work "record.mjs"
  Set-Content -Path $recordFile -Value $record -Encoding ASCII
  node $recordFile "$pkg" "$Site" "$SiteUrl/koder" "$prefix" "$version"
  if ($LASTEXITCODE -ne 0) { Fail "koder was installed, but the site could not be saved" }

  $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
  if (-not (($env:Path -split ";") -contains $prefix)) {
    if (-not (($userPath -split ";") -contains $prefix)) {
      [Environment]::SetEnvironmentVariable("Path", (($userPath, $prefix) | Where-Object { $_ }) -join ";", "User")
    }
    $env:Path = "$env:Path;$prefix"
    Write-Host "koder is in $prefix - added to your PATH (a new terminal sees it)"
  }
  Write-Host "koder $version is installed. Next: koder login"
}
finally {
  Remove-Item -Recurse -Force -Path $work -ErrorAction SilentlyContinue
}
}
