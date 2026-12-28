// Where `foldrun login` puts what it was given.
//
// `~/.foldrun/credentials.json`, 0600. A PROFILE is one signed-in account on
// one platform: a name, the URL, the key, and who that key turned out to be.
// `current` names the one a bare command talks to. The shape every CLI that
// signs in keeps, so the person who has used Vercel's or Fly's finds nothing
// to learn. FOLDRUN_HOME moves the directory, for tests and for machines
// where HOME is not where things should be kept.
//
// It was one credential per URL, which is the same thing until somebody
// looks after more than one customer on the same platform — an agency, a
// reseller, us. Then a second account on the same host had nowhere to live
// and every command needed --token pasted in. Profiles are keyed by name,
// so two accounts on one platform are two profiles.
//
// The old shape is still read, and still written for the newest profile on
// each URL, so a machine that moves between CLI versions keeps working.
//
// The value stored is an ordinary API key, minted at approval and listed on
// API keys with the machine's name. Nothing here is a second
// kind of credential; `--token` and FOLDRUN_TOKEN still win over it, so a
// CI job with a key in the environment never reads a file.

import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { foldrunDirs } from "./dirs.mjs";
import { IS_CLOUDAGENT, ownFile, typedAsKoder } from "./package.mjs";
import { brandOfSite, brandOfUrl, cloudagentApart } from "./site.mjs";

/**
 * Where the sign-in, the keys and everything foldrun keeps for itself live:
 * `~/.foldrun`, FOLDRUN_HOME, or the XDG state folder (dirs.mjs, FOL-254).
 */
export const credentialsDir = () => foldrunDirs().state;
/** What the person writes — mcp.json, agents/, code-prefs.json: the same folder, or the XDG config folder. */
export const configDir = () => foldrunDirs().config;
/** What can be fetched again — the gallery, the version check: the same folder, or the XDG cache folder. */
export const cacheDir = () => foldrunDirs().cache;
const file = (env = process.env) => path.join(foldrunDirs(env).state, "credentials.json");

/** A platform URL as the map keys it: scheme and host, no trailing slash. */
export const normaliseUrl = (url) => {
  const u = new URL(url);
  return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, "")}`;
};

function readRaw(env = process.env) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file(env), "utf8"));
    return {
      current: parsed.current ?? null,
      default: parsed.default ?? null,
      platforms: parsed.platforms ?? {},
      profiles: parsed.profiles ?? {},
      // Signed out of the account in use, with others left: none is in use until one is chosen. Not a file
      // from before profiles, which has no `current` at all.
      none: parsed.current === null && !parsed.default && Object.keys(parsed.profiles ?? {}).length > 0,
      chosen: typeof parsed.chosen === "string" && parsed.chosen === parsed.current,
      // CloudAgent's account of before the cloudagent package came, while the shared one is another (write).
      cloudagent: typeof parsed.cloudagent === "string" ? parsed.cloudagent : null,
    };
  } catch {
    return { current: null, default: null, platforms: {}, profiles: {}, none: false, chosen: false, cloudagent: null };
  }
}

/**
 * Every profile, with the old per-URL entries folded in under the account
 * name they carry. Reading migrates; nothing is written until a command
 * that changes something writes.
 */
export function readCredentials(env = process.env) {
  const raw = readRaw(env);
  const profiles = { ...raw.profiles };
  for (const [url, entry] of Object.entries(raw.platforms)) {
    if (Object.values(profiles).some((p) => normaliseUrl(p.url) === url && p.token === entry.token)) continue;
    profiles[nameFor(profiles, entry.account, url)] = { ...entry, url };
  }
  const names = Object.keys(profiles);
  let current = raw.current && profiles[raw.current] ? raw.current : null;
  if (!current && raw.default) {
    current = names.find((n) => normaliseUrl(profiles[n].url) === normaliseUrl(raw.default)) ?? null;
  }
  const shared = current ?? (raw.none ? null : names[0] ?? null);
  return { current: ownCurrent(shared, profiles, raw, env), profiles, shared, cloudagent: raw.cloudagent };
}

/** The brand a profile belongs to: the one the server named at its sign-in, else its address's; null: neither
 *  (a platform of the person's own). */
const brandOfProfile = (/** @type {any} */ p) => (p?.brand === "foldrun" || p?.brand === "cloudagent" ? p.brand : brandOfUrl(p?.url));

/** profile.cloudagent.json: the account the cloudagent package acts as. The accounts themselves are one file for
 *  both packages (a sign-in moves over by itself); which one a bare command uses is each package's own, or
 *  `cloudagent use x` would change what `foldrun deploy` deploys to. */
const ownCurrentFile = (env = process.env) => path.join(foldrunDirs(env).state, ownFile("profile.json", "cloudagent"));

/** The newest account whose brand is `brand`; null: none. */
const newestOf = (/** @type {Record<string, any>} */ profiles, /** @type {string | null} */ brand) =>
  Object.keys(profiles).filter((n) => (brandOfProfile(profiles[n]) ?? null) === brand).sort((a, b) => String(profiles[a].loggedInAt ?? "").localeCompare(String(profiles[b].loggedInAt ?? ""))).at(-1) ?? null;

/** Whether `p` is still the account that was recorded (its organization, on its site), not another under a name used
 *  again: a sign-out by the other package and a new sign-in may give the name to anybody's (Codex). */
const sameAccount = (/** @type {any} */ was, /** @type {any} */ p) =>
  Boolean(was && p) && (was.account ?? null) === (p.account ?? null) && (was.url === p.url || (brandOfProfile(was) !== null && brandOfProfile(was) === brandOfProfile(p)));

/** What profile.cloudagent.json says: undefined when there is none yet, null when CloudAgent has no account in use. */
function cloudagentRecorded(env = process.env) {
  let text;
  try {
    text = fs.readFileSync(ownCurrentFile(env), "utf8");
  } catch {
    return undefined;
  }
  try {
    const own = JSON.parse(text);
    return typeof own?.current === "string" ? own : null;
  } catch {
    return null;
  }
}

/** Whether this command is CloudAgent's, with a selection of its own: the cloudagent package, and `koder` of a
 *  foldrun package from before the split once that selection is there. */
const cloudagentSide = (env = process.env) => IS_CLOUDAGENT || (typedAsKoder() && cloudagentRecorded(env) !== undefined);

/** Whether the shared account is one CloudAgent's command acted as, not foldrun's own. */
const cloudagentsShared = (/** @type {string | null} */ shared, /** @type {Record<string, any>} */ profiles, env = process.env) =>
  Boolean(shared && profiles[shared] && (brandOfProfile(profiles[shared]) !== "foldrun" || (!profiles[shared].brand && legacySite(env) === "cloudagent")));

/**
 * CloudAgent's account while it has recorded none: what its command acted as until now. The shared one unless that is
 * foldrun's; else the one it had before foldrun's took its place (`remembered`); else its newest CloudAgent account.
 */
function cloudagentBefore(/** @type {string | null} */ shared, /** @type {Record<string, any>} */ profiles, /** @type {string | null} */ remembered, env = process.env) {
  if (cloudagentsShared(shared, profiles, env)) return shared;
  return remembered && profiles[remembered] ? remembered : newestOf(profiles, "cloudagent");
}

/**
 * The account a bare command of THIS side uses, given the one the shared file names.
 *
 * CloudAgent: the one it recorded (keepCloudagentsAccount), and none when that one was signed out of elsewhere:
 * another organization is never a guess. foldrun: the shared one. A CloudAgent account named there is foldrun's only
 * when it was chosen with `foldrun use` or signed in to with foldrun (`chosen`): one left from before the cloudagent
 * package came is that package's, and then foldrun has none until one is chosen.
 */
function ownCurrent(/** @type {string | null} */ shared, /** @type {Record<string, any>} */ profiles, /** @type {{ chosen: boolean, cloudagent: string | null }} */ raw, env = process.env) {
  if (cloudagentSide(env)) {
    const own = cloudagentRecorded(env);
    if (own === undefined) return cloudagentBefore(shared, profiles, raw.cloudagent, env);
    return own && sameAccount(own, profiles[own.current]) ? own.current : null;
  }
  if (!shared || raw.chosen || brandOfProfile(profiles[shared]) !== "cloudagent" || !cloudagentApart(env)) return shared;
  return null;
}

function recordCloudagents(/** @type {string | null} */ current, /** @type {Record<string, any>} */ profiles) {
  const { account, url, brand } = (current && profiles[current]) || {};
  const own = ownCurrentFile();
  fs.mkdirSync(path.dirname(own), { recursive: true, mode: 0o700 });
  const beside = `${own}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(beside, JSON.stringify({ current, account, url, brand }) + "\n", { mode: 0o600 });
  fs.renameSync(beside, own);
}

/** Under the lock: the account CloudAgent has now, recorded unless it has recorded one, or has none. */
function settleCloudagent() {
  if (cloudagentRecorded() !== undefined) return;
  const { shared, profiles, cloudagent } = readCredentials();
  const now = cloudagentBefore(shared, profiles, cloudagent);
  if (now) recordCloudagents(now, profiles);
}

/**
 * CloudAgent's account made its own, from the moment its package is here: when it is put in place (src/place.mjs), and
 * at a start of either package (bin/foldrun.mjs), so before a `foldrun login` or `foldrun use` changes the shared one.
 * Computed again at each command instead, it followed what foldrun did (Codex). A file lookup once it is recorded.
 * Never throws: the next start tries again.
 */
export function keepCloudagentsAccount() {
  try {
    if (cloudagentRecorded() !== undefined || !fs.existsSync(file())) return;
    locked(settleCloudagent);
  } catch {
    /* a folder that cannot be written */
  }
}

/** The site a foldrun package of before the split saved: whose computer this was. */
export function legacySite(env = process.env) {
  try {
    return brandOfSite(JSON.parse(fs.readFileSync(path.join(foldrunDirs(env).config, "site.json"), "utf8")).site);
  } catch {
    return null;
  }
}

/** A name nobody is using: the account, else the account and the host —
 *  two customers called "acme" on two platforms are two profiles. */
function nameFor(profiles, account, url) {
  const base = (account ?? "account").trim() || "account";
  if (!profiles[base]) return base;
  const host = new URL(url).host;
  const withHost = `${base}@${host}`;
  if (!profiles[withHost]) return withHost;
  for (let i = 2; ; i++) if (!profiles[`${withHost}-${i}`]) return `${withHost}-${i}`;
}

/** One process at a time changes the file: each change reads it and writes
 *  it whole, so two at once (a renewal beside `workspaces use`, two logins)
 *  could each undo the other (Codex review, 19 Nov 2026). The lock is a file
 *  linked into place beside it already holding its owner's pid and a token.
 *  It is stale only when that process is gone (an empty one, left by an
 *  older CLI, after LOCK_EMPTY_STALE_MS); see takeOver for how a
 *  stale one changes hands. Released only by the owner whose token it holds. Synchronous, like the
 *  rest of this module. */
const LOCK_EMPTY_STALE_MS = 30_000;
const LOCK_WAIT_MS = 10_000;
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const readLock = (p) => {
  try {
    return fs.readFileSync(p, "utf8");
  } catch {
    return null;
  }
};
function ownerGone(content, lockPath, maxAgeMs = Infinity) {
  if (maxAgeMs !== Infinity) {
    try {
      if (Date.now() - fs.statSync(lockPath).mtimeMs > maxAgeMs) return true;
    } catch {
      return false;
    }
  }
  const pid = Number(/^(\d+):/.exec(content ?? "")?.[1]);
  if (!pid) {
    try {
      return Date.now() - fs.statSync(lockPath).mtimeMs > LOCK_EMPTY_STALE_MS;
    } catch {
      return false;
    }
  }
  if (pid === process.pid) return false;
  try {
    process.kill(pid, 0);
    return false;
  } catch (err) {
    return err?.code === "ESRCH";
  }
}
/**
 * `fn` with the lock of another file kept under ~/.foldrun (the folder
 * permission rules): the same protocol as the credentials file's.
 * @template T @param {string} target @param {() => T} fn @returns {T}
 */
export function withFileLock(target, fn) {
  return locked(fn, target);
}

/**
 * One attempt at the lock of `target`, never waiting: `held()` says whether
 * it is still this holder's, `release()` gives it back (only if it is). Null
 * when another holder has it. The same protocol as `locked` — for a holder
 * that waits without blocking (an MCP sign-in renewed over the network,
 * FOL-696).
 * `maxAgeMs`: older than that it is stale even when a process has its owner's number (work that cannot take that
 * long; a number is given again after a restart).
 * @param {string} target @param {number} [maxAgeMs] @returns {{ held: () => boolean, release: () => void } | null}
 */
export function tryFileLock(target, maxAgeMs = Infinity) {
  if (path.dirname(target) === credentialsDir()) fs.mkdirSync(credentialsDir(), { recursive: true, mode: 0o700 });
  const lock = `${target}.lock`;
  const token = `${process.pid}:${crypto.randomBytes(8).toString("hex")}`;
  sweepClaims(lock);
  // The lock is written whole first, then hard-linked into place (atomic,
  // EEXIST when held): never an empty lock to be taken for a crashed one
  // while its maker is merely slow (Codex review).
  const mine = `${lock}.${token.replace(":", "-")}.own`;
  fs.writeFileSync(mine, token, { mode: 0o600 });
  let got = false;
  try {
    try {
      fs.linkSync(mine, lock);
      got = true;
    } catch (err) {
      if (err?.code !== "EEXIST") throw err;
    }
    if (!got) got = takeOver(lock, token, maxAgeMs);
  } finally {
    fs.rmSync(mine, { force: true });
  }
  if (!got) return null;
  const held = () => readLock(lock) === token;
  return { held, release: () => void (held() && fs.rmSync(lock, { force: true })) };
}

function locked(fn, target = file()) {
  const until = Date.now() + LOCK_WAIT_MS;
  let lock = tryFileLock(target);
  while (!lock) {
    if (Date.now() > until) throw new Error(`${target}.lock is held by another foldrun command — try again, or remove it if no foldrun is running`);
    pause(25);
    lock = tryFileLock(target);
  }
  try {
    return fn();
  } finally {
    lock.release();
  }
}

/** Take over a lock whose owner is gone, without the path ever standing
 *  empty (Codex review): one claim file per dead lock (keyed by its content,
 *  inode and time), made with O_EXCL and holding the claimant's pid, so
 *  exactly one contender wins it; the winner checks the lock is still that
 *  dead one and renames its own lock file over it. The claim stays while its
 *  claimant lives, so a late contender that saw the same dead lock cannot win
 *  it again; a claim whose claimant is gone (crashed mid-takeover) is cleared.
 *  Limit, accepted: without kernel file locks (Node has none) a claimant
 *  paused between its check and its rename while its claim is cleared as dead
 *  could still overlap — it needs a crash during another crash's recovery. */
function takeOver(lock, token, maxAgeMs = Infinity) {
  let st;
  const seen = readLock(lock);
  try {
    st = fs.statSync(lock);
  } catch {
    return false;
  }
  if (seen === null || !ownerGone(seen, lock, maxAgeMs)) return false;
  const key = crypto.createHash("sha256").update(`${seen}\0${st.ino}\0${st.mtimeMs}`).digest("hex").slice(0, 16);
  const claim = `${lock}.claim-${key}`;
  let fd;
  try {
    fd = fs.openSync(claim, "wx", 0o600);
  } catch {
    // Another contender has this dead lock — unless it died too.
    const held = readLock(claim);
    if (held !== null && ownerGone(held, claim, maxAgeMs)) fs.rmSync(claim, { force: true });
    return false;
  }
  try {
    fs.writeSync(fd, `${process.pid}:claim`);
  } finally {
    fs.closeSync(fd);
  }
  let stillDead = false;
  try {
    stillDead = readLock(lock) === seen && fs.statSync(lock).ino === st.ino;
  } catch {
    /* gone: someone released it */
  }
  if (!stillDead) {
    fs.rmSync(claim, { force: true });
    return false;
  }
  const tmp = `${lock}.${token.replace(":", "-")}.tmp`;
  try {
    fs.writeFileSync(tmp, token, { mode: 0o600 });
    fs.renameSync(tmp, lock);
    return true;
  } catch {
    fs.rmSync(tmp, { force: true });
    fs.rmSync(claim, { force: true });
    return false;
  }
}

/** Claims whose claimant is gone go: nobody is taking that lock over. */
function sweepClaims(lock) {
  const dir = path.dirname(lock);
  const base = `${path.basename(lock)}.claim-`;
  try {
    for (const n of fs.readdirSync(dir)) {
      if (!n.startsWith(base)) continue;
      const p = path.join(dir, n);
      try {
        const held = readLock(p);
        if (held !== null && ownerGone(held, p)) fs.rmSync(p, { force: true });
      } catch {
        /* gone meanwhile */
      }
    }
  } catch {
    /* an unreadable folder: the open below says so */
  }
}

/** `chosen`: the person named `current` with this command (`use`, a sign-in), as against a change to another profile. */
function write(current, profiles, chosen = false) {
  // Before foldrun's change, what CloudAgent has now is written down as its own.
  if (!typedAsKoder() && cloudagentApart()) settleCloudagent();
  const was = readRaw();
  const before = readCredentials();
  // …and forgotten when the change takes that account away, or gives its name to another.
  const own = cloudagentRecorded();
  if (own && !cloudagentSide() && !sameAccount(own, profiles[own.current])) recordCloudagents(null, profiles);
  // While only the one package is here, both commands share one account. CloudAgent's, when foldrun's takes its
  // place there, is kept by name for the day the cloudagent package comes; so is one named with `koder use`.
  let named = false;
  let cloudagent = cloudagentRecorded() !== undefined ? null : cloudagentsShared(before.shared, before.profiles) ? before.shared : was.cloudagent;
  if (cloudagentSide()) {
    // None is recorded only by signing out: a CloudAgent that never had one takes its first sign-in, whoever makes it.
    if (current || before.current || cloudagentRecorded() !== undefined) recordCloudagents(current, profiles);
    cloudagent = null;
    // The shared choice is foldrun's: kept; gone, foldrun has none (never this package's instead). A computer with
    // no account yet gets this one, for a koder from before the split that still runs there.
    if (was.current && sameAccount(before.profiles[was.current], profiles[was.current])) current = was.current;
    else if (was.current || was.none) current = null;
    chosen = was.chosen;
  } else if (typedAsKoder()) {
    if (chosen) cloudagent = current;
    named = chosen;
    chosen = false;
  }
  if (!cloudagent || !profiles[cloudagent] || (cloudagent === current && !(named || was.cloudagent === current)) || (cloudagent !== current && !sameAccount(before.profiles[cloudagent], profiles[cloudagent]))) cloudagent = null;
  chosen = Boolean(current) && (chosen || (was.chosen && was.current === current));
  // The old shape goes on being written for the newest profile on each URL,
  // so a machine that moves between CLI versions is not signed out by the
  // move. It is a mirror, never the source.
  const platforms = {};
  for (const p of Object.values(profiles).sort((a, b) => String(a.loggedInAt ?? "").localeCompare(String(b.loggedInAt ?? "")))) {
    platforms[normaliseUrl(p.url)] = { token: p.token, email: p.email ?? null, account: p.account, role: p.role, ...(p.minted ? { minted: true } : {}), loggedInAt: p.loggedInAt };
  }
  fs.mkdirSync(credentialsDir(), { recursive: true, mode: 0o700 });
  // Written beside it and renamed over it: a reader in another process sees
  // the old file or the new one, never half of one (Codex review, 19 Nov).
  const tmp = `${file()}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(
    tmp,
    JSON.stringify({ current, default: current && profiles[current] ? normaliseUrl(profiles[current].url) : null, ...(chosen ? { chosen: current } : {}), ...(cloudagent ? { cloudagent } : {}), profiles, platforms }, null, 2) + "\n",
    { mode: 0o600 },
  );
  try {
    fs.renameSync(tmp, file());
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
  // `mode` applies only when the file is created; one made before (or by
  // hand) keeps whatever it had. It holds tokens: owner-only, every write.
  try {
    fs.chmodSync(file(), 0o600);
  } catch {
    /* not ours to fix (Windows ACLs, a read-only home) */
  }
}

/**
 * Remember a signed-in account. A second login to the same URL for the same
 * ACCOUNT replaces that profile rather than making a near-duplicate; a
 * different account on the same URL is a new one.
 * @param {string} url
 * @param {Record<string, any>} entry
 * @param {{ makeDefault?: boolean, name?: string, alsoAt?: string[] }} [opts]
 *   alsoAt: the platform's other addresses (where the sign-in started, its
 *   dashboard) — the same account's profile at one of them is this one.
 */
export function saveCredential(url, entry, { makeDefault = true, name, alsoAt } = {}) {
  return locked(() => {
    const key = normaliseUrl(url);
    const { current, profiles } = readCredentials();
    // alsoAt: where the sign-in started, when the key is kept at the
    // platform's API address instead (21 Nov 2026). The same account's
    // profile there is this one moved, not a second profile beside it.
    const at = new Set([key, ...(alsoAt ?? []).filter(Boolean).map((u) => normaliseUrl(u))]);
    // A profile is at its API and at its saved dashboard (`app`) alike.
    const here = (p) => at.has(normaliseUrl(p.url)) || (typeof p.app === "string" && at.has(normaliseUrl(p.app)));
    const existing = name ?? Object.keys(profiles).find((n) => here(profiles[n]) && profiles[n].account === entry.account);
    const profileName = existing ?? nameFor(profiles, entry.account, key);
    // The default project (`foldrun projects use`) is what is stored NOW for
    // this account on this platform, never what the entry carries: a renewal
    // writes back a profile read before a `use` or `--clear` changed it, and a
    // re-login to the same account keeps it (Codex review, 19 Nov 2026).
    const prev = profiles[profileName];
    const kept = prev && here(prev) && prev.account === entry.account && typeof prev.workspace === "string" ? { workspace: prev.workspace } : {};
    const { workspace: _carried, ...fields } = entry;
    profiles[profileName] = { ...fields, ...kept, url: key, loggedInAt: new Date().toISOString() };
    // Not made the one in use unless asked, or it is this computer's first: a renewal chooses no account.
    write(makeDefault ? profileName : current ?? (!prev && Object.keys(profiles).length === 1 ? profileName : null), profiles, makeDefault);
    return profileName;
  });
}

/** Forget one. By name, else by URL (the newest there). Returns what was
 *  stored, for a best-effort revoke.
 *  @param {string} urlOrName
 *  @param {string} [expectedToken] Only remove the credential this sign-in saved. */
export function removeCredential(urlOrName, expectedToken = undefined) {
  return locked(() => {
    const { current, profiles } = readCredentials();
    const key = (() => {
      if (profiles[urlOrName]) return urlOrName;
      try {
        const u = normaliseUrl(urlOrName);
        const here = Object.keys(profiles).filter((n) => normaliseUrl(profiles[n].url) === u);
        return here.sort((a, b) => String(profiles[a].loggedInAt ?? "").localeCompare(String(profiles[b].loggedInAt ?? ""))).at(-1) ?? null;
      } catch {
        return null;
      }
    })();
    if (!key) return null;
    const gone = profiles[key];
    if (expectedToken !== undefined && gone.token !== expectedToken) return null;
    delete profiles[key];
    // Next, an account of the same brand as this command, else of the same own platform's kind as the one that
    // went; else none, and the next command says to sign in or choose: the other brand's is never picked.
    const mine = IS_CLOUDAGENT || typedAsKoder() ? "cloudagent" : "foldrun";
    const next = () => newestOf(profiles, mine) ?? (brandOfProfile(gone) ? null : newestOf(profiles, null));
    write(current === key ? next() : current, profiles);
    return gone;
  });
}

/** The stored entry for a URL — the newest account signed in there. */
export function credentialFor(url) {
  if (!url) return null;
  try {
    const { profiles } = readCredentials();
    const here = Object.keys(profiles).filter((n) => normaliseUrl(profiles[n].url) === normaliseUrl(url));
    const newest = here.sort((a, b) => String(profiles[a].loggedInAt ?? "").localeCompare(String(profiles[b].loggedInAt ?? ""))).at(-1);
    return newest ? { ...profiles[newest], name: newest } : null;
  } catch {
    return null;
  }
}

/** One profile by name. */
export function profileByName(name, env = process.env) {
  if (!name) return null;
  const { profiles } = readCredentials(env);
  return profiles[name] ? { ...profiles[name], name } : null;
}

/** The profile a bare command talks as. */
export function currentProfile(env = process.env) {
  const { current, profiles } = readCredentials(env);
  return current && profiles[current] ? { ...profiles[current], name: current } : null;
}

/** Make one the profile a bare command talks as. */
export function useProfile(name) {
  return locked(() => {
    const { profiles } = readCredentials();
    if (!profiles[name]) return null;
    write(name, profiles, true);
    return { ...profiles[name], name };
  });
}

/** Save (or, with null, forget) the project a profile's commands use when
 *  they name none — `foldrun projects use`. Kept on the profile, so it is
 *  one account on one platform's, and never follows a --token. */
export function setProfileWorkspace(name, workspace, expect = {}) {
  return locked(() => {
    const { current, profiles } = readCredentials();
    if (!profiles[name]) return null;
    // Still the account and platform it was checked against: a sign-out or a
    // new sign-in under the same name meanwhile saves nothing.
    if (expect.url && normaliseUrl(profiles[name].url) !== normaliseUrl(expect.url)) return null;
    if (expect.account && profiles[name].account !== expect.account) return null;
    const next = { ...profiles[name] };
    if (workspace) next.workspace = workspace;
    else delete next.workspace;
    profiles[name] = next;
    write(current, profiles);
    return { ...next, name };
  });
}

/** Keep the team's home brand on a profile (src/site.mjs), when it is still the account and platform it
 *  was read for. Returns the profile, or null. */
export function setProfileBrand(name, brand, expect = {}) {
  return locked(() => {
    const { current, profiles } = readCredentials();
    if (!profiles[name]) return null;
    if (expect.url && normaliseUrl(profiles[name].url) !== normaliseUrl(expect.url)) return null;
    if (expect.account && profiles[name].account !== expect.account) return null;
    profiles[name] = { ...profiles[name], brand };
    write(current, profiles);
    return { ...profiles[name], name };
  });
}

/** All of them, newest sign-in last. */
export function listProfiles(env = process.env) {
  const { current, profiles } = readCredentials(env);
  return Object.entries(profiles)
    .map(([name, p]) => ({ ...p, name, current: name === current }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The platform a bare command talks to: the current profile's. */
export function defaultPlatform(env = process.env) {
  return currentProfile(env)?.url ?? null;
}

/**
 * The profile a command acts as. In order: --profile by name; else, when a
 * URL is named (--url, FOLDRUN_URL), the current profile if it is on that
 * URL, else the one profile there, else a refusal that lists them; else the
 * current profile.
 *
 * It was "the newest login on that URL", which meant `foldrun whoami --url
 * https://dash.foldrun.dev` acted as a different account from the bare
 * `foldrun whoami` on a machine with two customers on one platform — the
 * same command, two accounts, and nothing on screen to say so.
 */
export function chosenProfile(flags, env = process.env) {
  if (typeof flags.profile === "string") {
    const p = profileByName(flags.profile, env);
    if (!p) {
      const names = listProfiles(env).map((x) => x.name);
      throw new Error(`no profile called "${flags.profile}"${names.length ? ` — try ${names.join(", ")}` : " — sign in with `foldrun login`"}`);
    }
    return p;
  }
  const current = currentProfile(env);
  const url = typeof flags.url === "string" ? flags.url : env.FOLDRUN_URL;
  if (!url) return current;
  let key;
  try {
    key = normaliseUrl(url);
  } catch {
    return null;
  }
  // A profile kept at the API answers for its dashboard's address too
  // (`app`, 21 Nov 2026): --url https://dash.foldrun.dev still finds it.
  const at = (p) => normaliseUrl(p.url) === key || (typeof p.app === "string" && normaliseUrl(p.app) === key);
  if (current && at(current)) return current;
  const here = listProfiles(env).filter(at);
  if (here.length <= 1) return here[0] ?? null;
  throw new Error(
    `${here.length} organizations are signed in to ${key} (${here.map((p) => p.name).join(", ")}) and none of them is the current one — say which: --profile <name> for this command, or \`foldrun use <name>\``,
  );
}

/** A named address that is the acting profile's dashboard (`app`): that
 *  profile's API, where its calls go (21 Nov 2026). Else undefined — the
 *  name stands. Never for a key given with --token or FOLDRUN_TOKEN: a key
 *  from outside goes where it was told, whatever this machine has saved,
 *  and only the profile whose key is sent decides (Codex review). */
export function apiOfAlias(named, flags, env = process.env) {
  if (typeof named !== "string" || flags.token || env.FOLDRUN_TOKEN) return undefined;
  try {
    const key = normaliseUrl(named);
    const p = chosenProfile(flags, env);
    return p && typeof p.app === "string" && normaliseUrl(p.app) === key && normaliseUrl(p.url) !== key ? p.url : undefined;
  } catch {
    return undefined;
  }
}
