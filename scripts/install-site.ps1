# cloudagent from __SITE_HOST__: irm __SITE_URL__/install.ps1 | iex
#
# Installs cloudagent from __SITE_HOST__ itself, never from npm's registry: cloudagent.json names the release, its
# file and its sha256; the file holds every dependency, so npm installs it with no registry at all.
# Then cloudagent records the site and where it came from, so its daily update follows the same source.
# Needs Node.js 26 or newer (with npm).
#
# Settings, all optional: $env:CLOUDAGENT_INSTALL_FROM (a mirror; updates still follow __SITE_HOST__),
# $env:CLOUDAGENT_PREFIX (install into this folder). Until 28 Dec 2026 the folder was KODER_PREFIX: that still works.
#
# (This file is a template: the site that serves it fills __SITE_URL__ and __SITE_HOST__, and __SITE__,
# the site cloudagent belongs to.)

# `irm ... | iex` runs this in the caller's scope: everything below runs in a child scope, so the caller's
# $ErrorActionPreference and variables are left as they were (a setup script that runs this goes on, Codex).
& {
$ErrorActionPreference = "Stop"
$SiteUrl = "__SITE_URL__"
$Site = "__SITE__"

function Fail([string]$Message) {
  Write-Host "cloudagent: $Message" -ForegroundColor Red
  throw "cloudagent was not installed"
}

if (-not (Get-Command node -ErrorAction SilentlyContinue) -or -not (Get-Command npm -ErrorAction SilentlyContinue)) {
  Fail "cloudagent needs Node.js 26 or newer, with npm (https://nodejs.org) - install it, then run this again"
}
# npm.cmd, not npm: PowerShell would run npm.ps1, which a restricted execution policy refuses (Codex).
$npm = (Get-Command npm.cmd -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (-not $npm) { $npm = (Get-Command npm -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source }
if (-not $npm) { Fail "cloudagent needs Node.js 26 or newer, with npm (https://nodejs.org) - install it, then run this again" }
# From `node --version` (v22.1.0): Windows PowerShell 5.1 strips double quotes from a native command's
# arguments, so no JavaScript is passed on the command line.
$major = [int](((node --version) -replace '^v', '').Split('.')[0])
if ($major -lt 26) { Fail "cloudagent needs Node.js 26 or newer; this is $(node --version) - update it, then run this again" }

$from = if ($env:CLOUDAGENT_INSTALL_FROM) { $env:CLOUDAGENT_INSTALL_FROM.TrimEnd("/") } else { "$SiteUrl/cli" }
$work = Join-Path ([System.IO.Path]::GetTempPath()) ("cloudagent-install-" + [System.Guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $work | Out-Null
$staged = $null
try {
  Write-Host "Fetching cloudagent from $from"
  try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 60 -Uri "$from/cloudagent.json" -OutFile (Join-Path $work "cloudagent.json") }
  catch { Fail "$from/cloudagent.json could not be fetched - check the connection and run this again" }
  # Signed releases (security review C-2, 22 Dec 2026): with a key pinned here, cloudagent.json must come with
  # cloudagent.json.sig, made with one of these keys (cloudagent's own list, src/self-update.mjs RELEASE_KEYS), before anything
  # else is fetched. Only these: no variable adds a key (one that could would sign past them).
  $releaseKeys = ""
  $keys = @("$releaseKeys".Split(" ", [System.StringSplitOptions]::RemoveEmptyEntries))
  if ($keys.Count -gt 0) {
    try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 60 -Uri "$from/cloudagent.json.sig" -OutFile (Join-Path $work "cloudagent.json.sig") }
    catch { Fail "$from/cloudagent.json has no signature - nothing was installed; tell CloudAgent's support" }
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
    & node $verifyFile (Join-Path $work "cloudagent.json") (Join-Path $work "cloudagent.json.sig") @keys
    if ($LASTEXITCODE -ne 0) { Fail "$from/cloudagent.json is not signed by a key this installer trusts - nothing was installed; tell CloudAgent's support" }
  }
  $j = Get-Content -Raw (Join-Path $work "cloudagent.json") | ConvertFrom-Json
  if (-not ("$($j.version)" -match '^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$') -or $j.file -ne "cloudagent-$($j.version).tgz" -or -not ("$($j.sha256)" -match '^[0-9a-f]{64}$')) {
    Fail "$from/cloudagent.json is not a cloudagent release"
  }
  $version = "$($j.version)"
  $file = Join-Path $work $j.file
  Write-Host "cloudagent $version"
  try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 900 -Uri "$from/$($j.file)" -OutFile $file }
  catch { Fail "$from/$($j.file) could not be downloaded - run this again (a slow connection may need two tries)" }
  $got = (Get-FileHash -Algorithm SHA256 -Path $file).Hash.ToLowerInvariant()
  if ($got -ne $j.sha256) { Fail "the download does not match its sha256 - nothing was installed; run this again" }

  $prefix = if ($env:CLOUDAGENT_PREFIX) { $env:CLOUDAGENT_PREFIX } elseif ($env:KODER_PREFIX) { $env:KODER_PREFIX } else { (& $npm prefix -g).Trim() }
  New-Item -ItemType Directory -Force -Path $prefix | Out-Null
  # Absolute, so the PATH entry works from any folder (Codex).
  $prefix = (Resolve-Path -LiteralPath $prefix).Path
  # The package's name, from its own package.json (not the first one in the folder), before npm runs.
  tar -xzf $file -C $work package/package.json
  if ($LASTEXITCODE -ne 0) { Fail "the package could not be read - nothing was installed" }
  $name = (Get-Content -Raw (Join-Path $work "package\package.json") | ConvertFrom-Json).name
  if (-not ("$name" -match '^(@[a-z0-9._-]+/)?[a-z0-9._-]+$')) { Fail "the package has no name - nothing was installed" }
  # Installed into a folder of its own beside the global packages, started there, and only then moved into place
  # by the package itself (src/place.mjs): whatever stops, what was on this computer goes on working.
  $modules = Join-Path $prefix "node_modules"
  New-Item -ItemType Directory -Force -Path $modules | Out-Null
  # The folder's name is ours, never the package's (a scoped one has a slash). What an install stopped part way left
  # there, src/place.mjs clears once it is an hour old: a younger one may be another installer's at work.
  $staged = Join-Path $modules (".cloudagent-new-" + [System.Guid]::NewGuid().ToString("N").Substring(0, 8))
  New-Item -ItemType Directory -Path $staged | Out-Null
  & $npm install -g --prefix "$staged" --offline --ignore-scripts --bin-links=true --no-audit --no-fund --no-update-notifier --loglevel=error "$file"
  if ($LASTEXITCODE -ne 0) { Fail "npm could not install the package (its message is above) - what was here before is unchanged" }
  $place = Join-Path $staged "node_modules\$name\src\place.mjs"
  $placed = & node $place "$prefix" "$Site" "$SiteUrl/cli" "$version"
  if ($LASTEXITCODE -ne 0) { Fail "$version could not be put in place, and what was here before is unchanged: $placed" }

  $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
  if (-not (($env:Path -split ";") -contains $prefix)) {
    if (-not (($userPath -split ";") -contains $prefix)) {
      [Environment]::SetEnvironmentVariable("Path", (($userPath, $prefix) | Where-Object { $_ }) -join ";", "User")
    }
    $env:Path = "$env:Path;$prefix"
    Write-Host "cloudagent is in $prefix - added to your PATH (a new terminal sees it)"
  }
  Write-Host "cloudagent $version is installed. Next: cloudagent login"
}
finally {
  Remove-Item -Recurse -Force -Path $work -ErrorAction SilentlyContinue
  # By node, once the package's program has ended: Windows PowerShell's own Remove-Item leaves a folder whose paths pass
  # 260 characters (a refused package's do), and says nothing. Tried again while a scanner holds a file.
  if ($staged) { & node -e 'require(`fs`).promises.rm(process.argv[1],{recursive:true,force:true,maxRetries:8,retryDelay:250}).catch(Boolean)' "$staged" }
}
}
