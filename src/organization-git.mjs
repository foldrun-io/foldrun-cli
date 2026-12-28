// Git calls the helper for a URL. Match the complete URL to a stored
// Organization profile before writing anything to Git's credential pipe.
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { listProfiles } from "./credentials.mjs";
import { IS_CLOUDAGENT } from "./package.mjs";

export function repositoryUrl(profile) {
  if (!profile?.url || typeof profile.account !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(profile.account)) return null;
  const url = new URL(profile.url);
  if (url.username || url.password || (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))) return null;
  const branded = { "api.foldrun.io": "git.foldrun.io", "dash.foldrun.io": "git.foldrun.io", "api.foldrun.dev": "git.foldrun.dev",
    "dash.foldrun.dev": "git.foldrun.dev",
    // CloudAgent has no git. host: its API address serves the same repository.
    "api.cloudagent.ir": "api.cloudagent.ir/v1/git", "dash.cloudagent.ir": "api.cloudagent.ir/v1/git" }[url.hostname];
  return (branded && !url.port ? "https://" + branded + "/" : url.origin + "/v1/git/") + profile.account + ".git";
}

export function credential(operation, input) {
  if (operation !== "get") return "";
  const fields = new Map(input.split(/\r?\n/).filter(Boolean).map(line => {
    const i = line.indexOf("=");
    return [line.slice(0, i), line.slice(i + 1)];
  }));
  const url = fields.get("protocol") + "://" + fields.get("host") + "/" + fields.get("path");
  const profiles = listProfiles().sort((a, b) => Number(b.current) - Number(a.current));
  const profile = profiles.find(p => repositoryUrl(p) === url);
  if (!profile?.token || /[\r\n\0]/.test(profile.token)) return "";
  return "username=git\npassword=" + profile.token + "\n\n";
}

const helper = (brand) => "!" + (IS_CLOUDAGENT ? "cloudagent" : brand === "cloudagent" ? "koder" : "foldrun") + " project repo credential";
// For this repository's address only: an empty helper first, or the computer's own (the macOS Keychain, Git Credential
// Manager) is asked before ours and is handed the key to keep. Another remote in the folder keeps the computer's.
/** @returns {[string, string][]} */
const credentialConfig = (/** @type {string} */ url, /** @type {string | undefined} */ brand) => {
  const at = "credential." + url;
  return [[at + ".useHttpPath", "true"], [at + ".helper", ""], [at + ".helper", helper(brand)]];
};
function git(cwd, args) {
  return execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", timeout: 120000,
    env: { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_"))), GIT_TERMINAL_PROMPT: "0" } });
}

export function cloneOrganization(profile, dir) {
  const url = repositoryUrl(profile);
  if (!url) throw new Error("Sign in to the Organization before cloning its repository.");
  git(process.cwd(), ["clone", ...credentialConfig(url, profile.brand).flatMap(([key, value]) => ["--config", key + "=" + value]), "--", url, dir ?? profile.account]);
}

function containsRepository(root) {
  for (const e of fs.readdirSync(root, { withFileTypes: true })) {
    if (e.name === ".git" || (e.isDirectory() && containsRepository(path.join(root, e.name)))) return true;
  }
  return false;
}

export async function initOrganizationGit(root, written, profile, { flat = false, request = fetch } = {}) {
  const url = repositoryUrl(profile);
  if (!profile?.token || !url) return;
  const existing = spawnSync("git", ["-C", root, "rev-parse", "--git-dir"], { stdio: "ignore" });
  if (existing.error || existing.status === 0 || containsRepository(root)) return;
  const info = await request(new URL("/v1/organization/repo", profile.url), {
    headers: { authorization: "Bearer " + profile.token }, redirect: "error", signal: AbortSignal.timeout(10000),
  }).catch(() => null);
  if (info?.status === 404) {
    const body = /** @type {{error?: string | {message?: string}} | null} */ (await info.json().catch(() => null));
    if ((typeof body?.error === "string" ? body.error : body?.error?.message) === "Built-in git is not enabled here") {
      console.log("Built-in git is not enabled here. Skipping remote setup.");
      return;
    }
  } else await info?.body?.cancel();
  // Construct the index outside the target, then install the whole .git
  // directory with one rename. A failed fetch leaves no unrelated root commit.
  const temp = fs.mkdtempSync(path.join(root, ".git-init-"));
  try {
    if (!flat) {
      git(temp, ["clone", "--no-checkout", ...credentialConfig(url, profile.brand).flatMap(([key, value]) => ["--config", key + "=" + value]), "--", url, "."]);
      git(temp, ["read-tree", "HEAD"]);
      // Materialize only absent remote files. Existing local files belong
      // to the user. A symlink in a parent is never followed.
      const files = git(temp, ["ls-files", "-z"]).split("\0").filter(Boolean);
      for (const rel of files) {
        const target = path.join(root, rel);
        for (let p = path.dirname(target); p !== root; p = path.dirname(p)) {
          if (fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error("Symbolic link in checkout path");
        }
        if (!fs.lstatSync(target, { throwIfNoEntry: false })) git(temp, ["checkout-index", "--prefix=" + root + path.sep, "--", rel]);
      }
    } else {
      git(temp, ["init", "--initial-branch=main", "."]);
      git(temp, ["remote", "add", "origin", url]);
      for (const [key, value] of credentialConfig(url, profile.brand)) git(temp, ["config", "--add", key, value]);
    }
    const options = ["--git-dir=" + path.join(temp, ".git"), "--work-tree=" + root];
    git(root, [...options, "add", "--", ...written]);
    const identity = spawnSync("git", ["var", "GIT_AUTHOR_IDENT"], { cwd: root, stdio: "ignore" }).status === 0
      ? [] : ["-c", "user.name=Foldrun", "-c", "user.email=git@localhost"];
    git(root, [...options, ...identity, "commit", "--allow-empty", "-m", "Initialize Organization source"]);
    fs.renameSync(path.join(temp, ".git"), path.join(root, ".git"));
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
}
