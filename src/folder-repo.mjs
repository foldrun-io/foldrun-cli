// Git can list and patch an ordinary folder without putting a .git in it.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { credentialsDir } from "./credentials.mjs";

/** @typedef {(file: string) => boolean} Exists */
const appleTools = (/** @type {Exists} */ exists) => ["/Library/Developer/CommandLineTools", "/Applications/Xcode.app/Contents/Developer", "/var/db/xcode_select_link"].some((d) => exists(`${d}/usr/bin/git`));

/** Setup keeps git off PATH. The person's own git wins, except for Apple's installer.
 * @param {NodeJS.ProcessEnv} env @param {string} platform @param {string} home @param {Exists} exists */
export function usePrivateGit(env, platform, home, exists) {
  const win = platform === "win32";
  const local = env.LOCALAPPDATA ?? "";
  if (win && !local) return;
  const key = (win && Object.keys(env).find((k) => k.toUpperCase() === "PATH")) || "PATH";
  const sep = win ? ";" : ":";
  const value = env[key];
  const dirs = value ? value.split(sep) : [];
  for (const name of ["koder-git", "foldrun-git"]) {
    const dir = win ? path.win32.join(local, name, "cmd") : path.posix.join(home, ".local/share", name, "bin");
    if (!exists(win ? `${dir}\\git.exe` : `${dir}/git`)) continue;
    const stub = platform === "darwin" && !appleTools(exists) ? dirs.findIndex((d) => path.posix.resolve(d) === "/usr/bin") : -1;
    const at = stub < 0 ? dirs.length : stub;
    if (!dirs.slice(0, at).includes(dir)) dirs.splice(at, 0, dir);
    env[key] = dirs.join(sep);
    return;
  }
}

export function privateGit() {
  usePrivateGit(process.env, process.platform, os.homedir(), fs.existsSync);
}

export function appleStub(env = process.env, platform = process.platform, /** @type {Exists} */ exists = fs.existsSync) {
  if (platform !== "darwin" || appleTools(exists)) return false;
  for (const dir of (env.PATH ?? "/usr/bin:/bin").split(":")) {
    const git = path.posix.resolve(dir, "git");
    if (exists(git)) return git === "/usr/bin/git";
  }
  return false;
}

const real = fs.realpathSync.native;
function same(/** @type {string} */ a, /** @type {string} */ b) {
  if (a === b) return true;
  const x = fs.statSync(a, { bigint: true, throwIfNoEntry: false });
  const y = fs.statSync(b, { bigint: true, throwIfNoEntry: false });
  return !!x && !!y && x.dev === y.dev && x.ino === y.ino;
}

/** Walk up by identity too: a real path can still have another spelling on this disk. */
function* parents(/** @type {string} */ dir) {
  for (;;) {
    yield dir;
    if (path.dirname(dir) === dir) return;
    dir = path.dirname(dir);
  }
}

const KEY_FOLDERS = [".ssh", ".aws", ".gnupg", ".azure", ".kube", ".docker"];

/** @param {string} dir @param {{ home: string, own: string[] }} places Credentials come first. */
export function folderRefusal(dir, { home, own }) {
  dir = real(dir);
  // A home that is not there (a bare container) is compared by name alone.
  try { home = real(home); } catch { home = path.resolve(home); }
  const why = (reason) => `${dir}: ${reason} — go into the folder of one project first (cd), then try again`;
  // A drive on a Mac, and a Windows drive or home seen from WSL, are folders like any other to the system.
  if (path.dirname(dir) === dir || /^(?:\/Volumes\/[^/]+|\/mnt\/[a-z])$/i.test(dir)) return why("this is the root of the drive");
  if (/^(?:\/mnt\/[a-z]\/Users|\/home|\/Users)(?:\/[^/]+)?$/i.test(dir) && !same(dir, home)) return why("this looks like a home folder");
  if (/^\/mnt\/[a-z]\/Users\/[^/]+\/(?:AppData|\.[^/]+)(?:\/|$)/i.test(dir)) return why("this is where programs keep settings and keys");
  if (same(dir, home)) return why("this is your home folder, with everything of yours in it");
  if ([...parents(home)].some((p) => same(p, dir))) return why("this folder holds your home folder");
  // Not for /root: beside it are /srv, /app and the like.
  if (path.dirname(path.dirname(home)) !== path.dirname(home) && same(path.dirname(dir), path.dirname(home))) return why("this looks like a home folder");
  for (const p of parents(dir)) {
    // The exclude list names these from above; started inside one, its files have plain names.
    if (KEY_FOLDERS.some((d) => path.basename(p).toLowerCase() === d || same(p, path.join(home, d)))) return why(`${p} holds keys`);
    if (own.some((d) => same(p, d))) return why("this is in foldrun's own folders");
    if (path.basename(p).startsWith(".") && same(path.dirname(p), home)) return why(`${p} can hold settings and keys`);
  }
  // Keychains, browser profiles. Two folders under ~/Library are the person's own files: iCloud Drive and the like.
  const up = [...parents(dir)];
  const under = (/** @type {string} */ d) => up.some((p) => same(p, path.join(home, d)));
  if (under("AppData") || (under("Library") && !["Library/Mobile Documents", "Library/CloudStorage"].some((d) => under(d) && !same(dir, path.join(home, d))))) return why("this is where programs keep settings and keys");
  // The sign-in may be reached through a link, even when its last folder is yet to be made.
  if (own.length) {
    const creds = [...parents(path.resolve(own[0]))];
    const existing = creds.find((p) => fs.existsSync(p));
    if (existing) creds.push(...parents(real(existing)));
    if (creds.some((p) => same(p, dir))) return why("this folder holds foldrun's sign-in");
  }
  return null;
}

export function hasGitEntry(/** @type {string} */ dir) {
  for (const p of parents(real(dir))) {
    if (fs.lstatSync(path.join(p, ".git"), { throwIfNoEntry: false })) return true;
  }
  return false;
}

const exclude = `node_modules/ bower_components/ jspm_packages/ .pnpm-store/ .venv/ venv/ __pycache__/ .tox/ .mypy_cache/
.pytest_cache/ .ruff_cache/ .gradle/ .terraform/ .next/ .nuxt/ .turbo/ .parcel-cache/ .cache/
.env .env.* !.env.example !.env.sample !.env.template .envrc *.pem *.key *.p12 *.pfx *.jks *.keystore *.kdbx *.ovpn *.gpg *.asc *.ppk *.der *.p8 *.tfstate *.tfstate.*
id_rsa* id_dsa* id_ecdsa* id_ed25519* ${KEY_FOLDERS.map((d) => `${d}/`).join(" ")} .npmrc .pypirc .netrc _netrc
.git-credentials .htpasswd .DS_Store Thumbs.db desktop.ini`.split(/\s+/).join("\n")
  // Any case, on every system: SERVER.KEY is a key too.
  .replace(/[a-z]/gi, (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`) + "\n";

const unset = ["GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_COMMON_DIR", "GIT_PREFIX"];

/** Publish only a finished repository. Two starts can prepare one and use whichever arrived first. */
export function folderRepo(/** @type {string} */ dir) {
  const work = real(dir);
  const base = path.resolve(credentialsDir(), "cloud-folders");
  const git = path.join(base, createHash("sha256").update(work).digest("hex").slice(0, 32) + ".git");
  const config = "[core]\n\tautocrlf = false\n\tlongpaths = true\n\tfsmonitor = false\n";
  const ready = () => ["HEAD", "config", "objects", "refs", "info"].every((f) => fs.existsSync(path.join(git, f))) && fs.readFileSync(path.join(git, "config"), "utf8").includes(config);
  if (!ready()) {
    fs.mkdirSync(base, { recursive: true, mode: 0o700 });
    const tmp = fs.mkdtempSync(git + "-");
    try {
      /** @type {NodeJS.ProcessEnv} */
      const env = { ...process.env, GIT_DIR: tmp, GIT_WORK_TREE: work };
      for (const key of unset) delete env[key];
      execFileSync("git", ["init", "-q", "--template="], { env, cwd: work });
      fs.appendFileSync(path.join(tmp, "config"), config);
      fs.mkdirSync(path.join(tmp, "info"), { recursive: true });
      if (fs.existsSync(git) && !ready()) {
        try { fs.renameSync(git, tmp + "-incomplete"); } catch (err) { if (err.code !== "ENOENT") throw err; }
      }
      try { fs.renameSync(tmp, git); } catch (err) { if (!ready()) throw err; }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
      fs.rmSync(tmp + "-incomplete", { recursive: true, force: true });
    }
  }
  const file = path.join(git, "info", "exclude");
  if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== exclude) {
    const tmp = file + "-" + randomUUID();
    fs.writeFileSync(tmp, exclude);
    fs.renameSync(tmp, file);
  }
  return { git, work, file };
}

/** @type {ReturnType<typeof folderRepo> | null} */
export let currentFolder = null;

/** All the git children of this command need the same view. Only sending asks git for LF.
 * @template T
 * @param {ReturnType<typeof folderRepo>} repo @param {() => Promise<T>} fn */
export async function withFolderRepo(repo, fn, start = false) {
  /** @type {Record<string, string | undefined>} */
  const changes = { GIT_DIR: repo.git, GIT_WORK_TREE: repo.work };
  for (const key of unset) changes[key] = undefined;
  if (start) {
    const n = Number(process.env.GIT_CONFIG_COUNT || 0);
    changes.GIT_CONFIG_COUNT = String(n + 1);
    changes[`GIT_CONFIG_KEY_${n}`] = "core.autocrlf";
    changes[`GIT_CONFIG_VALUE_${n}`] = "input";
  }
  const before = Object.fromEntries(Object.keys(changes).map((key) => [key, process.env[key]]));
  const set = (/** @type {typeof changes} */ values) => {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  };
  const previous = currentFolder;
  currentFolder = repo;
  try { set(changes); return await fn(); } finally { currentFolder = previous; set(before); }
}
