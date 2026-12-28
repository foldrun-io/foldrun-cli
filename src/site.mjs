// Which site this program belongs to — foldrun (foldrun.io) or CloudAgent (cloudagent.ir) — without asking
// the person (foldrun-infra/docs/cloudagent-koder-plan.md §3). Since 28 Dec 2026 each brand has a package of
// its own (src/package.mjs), so the package answers where a guess used to. First answer wins:
//
//   1. KODER_SITE (foldrun.io | cloudagent.ir), for scripts and CI. FOLDRUN_URL, when set, still names a
//      platform outright and wins over all of this (the callers read it first).
//   2. The saved site, in the config folder (src/dirs.mjs), written by the installer or by the last sign-in:
//      site.json for the foldrun package, site.cloudagent.json for the cloudagent one, so both on one
//      computer keep their own answer (savedElsewhere below).
//   3. The package: cloudagent → cloudagent.ir, foldrun → foldrun.io. Its words are the package's too.
//      Only `koder` from a foldrun package (every CloudAgent install before the split) still guesses: foldrun.io unreachable and CloudAgent's API reachable →
//      cloudagent.ir; else the time zone Asia/Tehran or a Persian system language → cloudagent.ir; else
//      foldrun.io.
//   4. After a sign-in, the server's word about the team's home brand corrects it (saved for next time).
//
// A brand with no API address in src/routes.mjs (BRAND_APIS) is not open: every step above lands on
// foldrun.io instead, and no credential goes anywhere new. A brand that is open but not LIVE yet
// (cloudagent.ir before the owner's prod day: api.cloudagent.ir does not answer) keeps its name, words
// and links, while its sign-in goes to foldrun's address, the same platform (`brandLive`); nobody is
// sent to a name that does not answer.

import { brandWords, foldKoderEnv, keepData, shownSetting, streamWords } from "./brand-words.mjs";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { foldrunDirs } from "./dirs.mjs";
import { BRAND_APIS, DASHBOARDS, FRONTS, askVersion, originOf } from "./routes.mjs";
import { CLOUDAGENT_COMMAND, IS_CLOUDAGENT, ownFile, typedAsKoder } from "./package.mjs";

/** What a person reads for each brand (plan §4's table). Protocol names a CloudAgent person never types
 *  (the Foldrun-Version header, rule ids, files under the config folder) stay as they are; the ones they do
 *  type have koder's names (KODER_TOKEN, KODER_URL: src/brand-words.mjs). `install` is how the brand
 *  installs its CLI and `command` what its people type here; `support` where its people ask (CloudAgent's contact page until it has a mailbox). */
export const BRANDS = Object.freeze({
  foldrun: Object.freeze({ id: "foldrun", name: "foldrun", command: "foldrun", site: "foldrun.io", home: "https://foldrun.io", dashboard: "https://dash.foldrun.io", docs: "https://docs.foldrun.io", support: "hello@foldrun.io", install: "npm i -g foldrun@latest" }),
  cloudagent: Object.freeze({ id: "cloudagent", name: "CloudAgent", command: CLOUDAGENT_COMMAND, site: "cloudagent.ir", home: "https://cloudagent.ir", dashboard: "https://dash.cloudagent.ir", docs: "https://docs.cloudagent.ir", support: "https://cloudagent.ir/contact", install: "curl -fsSL https://cloudagent.ir/install.sh | sh" }),
});

/** @typedef {keyof typeof BRANDS} BrandId */
/** @typedef {Readonly<Record<string, readonly string[]>>} Apis */
/** @type {Apis} */
const OWN_APIS = BRAND_APIS;

/** The site names KODER_SITE and the installer take. */
export const SITE_NAMES = Object.freeze(Object.values(BRANDS).map((b) => b.site));

/** The brand a site name, brand id or an address on a brand's own host names; null for anything else. */
export function brandOfSite(/** @type {unknown} */ word) {
  if (typeof word !== "string") return null;
  // Written as an address (https://cloudagent.ir/): the site it is, or the brand whose host it is.
  const w = word.trim().toLowerCase().replace(/^https:\/\/(?:www\.)?([^/?#]+)\/?$/, "$1");
  for (const b of Object.values(BRANDS)) if (w === b.site || w === b.id) return /** @type {BrandId} */ (b.id);
  return /^https:\/\//i.test(word.trim()) ? brandOfUrl(word.trim()) : null;
}

/** Whether koder may use a brand's platform: it has an API address built into routes.mjs. */
export const brandOpen = (/** @type {string} */ id, /** @type {Apis} */ apis = OWN_APIS) => Array.isArray(apis[id]) && apis[id].length > 0;

/** The brand that is used for `id`: itself when open, else foldrun (always open). */
export const usable = (/** @type {string | null | undefined} */ id, /** @type {Apis} */ apis = OWN_APIS) => (id && id in BRANDS && brandOpen(id, apis) ? /** @type {BrandId} */ (id) : "foldrun");

/** Where a bare sign-in starts for a brand: foldrun's dashboard (as `foldrun login` always did), or the
 *  first API address routes.mjs lists for another brand. */
export function platformOf(/** @type {string} */ id, /** @type {Apis} */ apis = OWN_APIS) {
  const b = usable(id, apis);
  return b === "foldrun" ? BRANDS.foldrun.dashboard : /** @type {string} */ (apis[b][0]);
}

/** The brand an address belongs to by its host: a brand's API, one of its fronts, or its dashboard.
 *  Anything else (dev, a self-hosted platform) is null. */
export function brandOfUrl(/** @type {unknown} */ url, /** @type {Apis} */ apis = OWN_APIS, /** @type {Apis} */ fronts = FRONTS, /** @type {Readonly<Record<string, string>>} */ dashboards = DASHBOARDS) {
  const o = originOf(url);
  if (!o) return null;
  const api = Object.hasOwn(dashboards, o) ? dashboards[o] : o;
  for (const [id, list] of Object.entries(apis)) {
    for (const main of list) {
      const own = Object.hasOwn(fronts, main) ? fronts[main] : [];
      if (api === main || own.includes(api)) return /** @type {BrandId} */ (id);
    }
  }
  return null;
}

/** Whether a key signed in at `from` may be kept at `to` instead (the API a dashboard names): from a
 *  brand's own address, only to an address of the same brand built into routes.mjs; from anywhere else
 *  (dev, self-hosted), the caller's own checks decide. */
export function keyMayMove(/** @type {unknown} */ from, /** @type {unknown} */ to) {
  const b = brandOfUrl(from);
  return b === null || brandOfUrl(to) === b;
}

// ------------------------------------------------------------- the saved site

/** This package's saved site in the config folder: what the installer or the last sign-in said. */
export const siteFile = (env = process.env) => path.join(path.resolve(foldrunDirs(env).config), ownFile("site.json"));

/** The brand of this package: where it signs in, and whose words it prints, when nothing else says. @returns {BrandId} */
export const homeSite = () => (IS_CLOUDAGENT ? "cloudagent" : "foldrun");

/**
 * Whether the cloudagent package looks after CloudAgent on this computer (it saved a site or an account of its
 * own): then what a foldrun install from before the split saved about CloudAgent is that package's business,
 * and `foldrun` is foldrun's again. Never for `koder` typed or started by its path (Claude Desktop's settings
 * hold such paths): that is still CloudAgent's.
 */
export function cloudagentApart(env = process.env) {
  if (IS_CLOUDAGENT || typedAsKoder()) return false;
  const d = foldrunDirs(env);
  return fs.existsSync(path.join(path.resolve(d.config), ownFile("site.json", "cloudagent"))) || fs.existsSync(path.join(path.resolve(d.state), ownFile("profile.json", "cloudagent")));
}

/** The saved site, or null when there is none or it cannot be read. @returns {{ brand: BrandId, by: string, at?: string } | null} */
export function readSavedSite(env = process.env) {
  try {
    const j = JSON.parse(fs.readFileSync(siteFile(env), "utf8"));
    const brand = brandOfSite(j?.site);
    if (brand === "cloudagent" && cloudagentApart(env)) return null;
    return brand ? { brand, by: typeof j.by === "string" ? j.by : "?", ...(typeof j.at === "string" ? { at: j.at } : {}) } : null;
  } catch {
    return null;
  }
}

/**
 * Whether the `koder` command was installed on this computer, by a CloudAgent install from before 28 Dec 2026: the
 * only kind of computer that keeps it (src/place.mjs). Such an install saved cloudagent.ir and no word about koder;
 * a foldrun package of this release or later, which never had the command, says `koder: false` with that site.
 */
export function hadKoder(env = process.env) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(path.resolve(foldrunDirs(env).config), "site.json"), "utf8"));
    return typeof j?.koder === "boolean" ? j.koder : brandOfSite(j?.site) === "cloudagent";
  } catch {
    return false;
  }
}

/** Save the site (0600, written whole then renamed). Never throws: a folder that cannot be written keeps
 *  the old answer. @param {string} id @param {string} by */
export function saveSite(id, by, env = process.env) {
  const b = BRANDS[/** @type {BrandId} */ (id)];
  if (!b) return false;
  const file = siteFile(env);
  const koder = IS_CLOUDAGENT ? {} : hadKoder(env) ? { koder: true } : b.id === "cloudagent" ? { koder: false } : {};
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = path.join(path.dirname(file), `.site.${process.pid}.${crypto.randomBytes(4).toString("hex")}`);
    fs.writeFileSync(tmp, JSON.stringify({ site: b.site, by, at: new Date().toISOString(), ...koder }) + "\n", { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, file);
    return true;
  } catch {
    return false;
  }
}

/** A file's bytes; null when there is none. */
const readOr = (/** @type {string} */ f) => {
  try {
    return fs.readFileSync(f);
  } catch (e) {
    if (/** @type {any} */ (e)?.code === "ENOENT") return null;
    throw e;
  }
};

/**
 * What a site's own installer (scripts/install-site.sh, .ps1) records once koder is in place, through the
 * package it just installed, so the folders are decided here (src/dirs.mjs) and nowhere else: the site,
 * and install.json — where the package came from, so the daily update follows it (src/self-update.mjs).
 * @param {{ site: string, source: string, prefix: string, version: string }} o
 */
export function recordInstall(o, env = process.env) {
  // Called by the installers straight, not through bin/: KODER_HOME … must mean what koder will read (Codex).
  env = { ...env };
  foldKoderEnv(env);
  const brand = brandOfSite(o.site);
  if (!brand) throw new Error(`not a site foldrun code knows: ${o.site}`);
  const file = path.join(path.dirname(siteFile(env)), ownFile("install.json"));
  // Both or neither: a site saved without its install record is an install that did not happen (place() goes back).
  const before = readOr(siteFile(env));
  const tmp = path.join(path.dirname(file), `.install.${process.pid}.${crypto.randomBytes(4).toString("hex")}`);
  if (!saveSite(brand, "installer", env)) throw new Error(`could not write ${siteFile(env)}`);
  try {
    fs.writeFileSync(tmp, JSON.stringify({ source: o.source, prefix: path.resolve(o.prefix), version: o.version, at: new Date().toISOString() }) + "\n", { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    if (before === null) fs.rmSync(siteFile(env), { force: true });
    else fs.writeFileSync(siteFile(env), before, { mode: 0o600 });
    throw e;
  }
  return { site: siteFile(env), install: file };
}

// ------------------------------------------------------------- the guess

/** The system's time zone and languages, as Node and the environment say them. */
export function systemHints(env = process.env) {
  /** @type {string[]} */
  const langs = [];
  for (const k of ["LC_ALL", "LC_MESSAGES", "LANG", "LANGUAGE"]) if (env[k]) langs.push(...String(env[k]).split(":"));
  let tz = env.TZ || "";
  try {
    const o = Intl.DateTimeFormat().resolvedOptions();
    tz ||= o.timeZone ?? "";
    if (o.locale) langs.push(o.locale);
  } catch {}
  return { tz, langs };
}

const persian = (/** @type {string} */ l) => /^fa([-_.@]|$)/i.test(l.trim());

/**
 * Can `origin` be reached at all? A credential-free GET of /v1/version, cut at `seconds`.
 * @param {string} origin @param {{ fetchImpl?: typeof fetch, seconds?: number }} [o]
 */
export async function reachable(origin, o = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), Math.ceil((o.seconds ?? 3) * 1000));
  try {
    const res = await (o.fetchImpl ?? fetch)(`${origin}/v1/version`, { signal: ctl.signal, redirect: "manual" });
    await res.body?.cancel().catch(() => {});
    return res.status > 0 && res.status < 500;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

/** How long a brand's own API, once seen live, is taken as live without asking again. */
export const LIVE_TTL_MS = 7 * 86_400_000;
/** A "not live" answer is asked again sooner: prod day must reach a computer within the hour (Codex). */
export const NOT_LIVE_TTL_MS = 3_600_000;

/** brand-live.json in the state folder: when each brand's own API was last seen answering as itself. */
const liveFile = (env = process.env) => path.join(path.resolve(foldrunDirs(env).state), "brand-live.json");

/** Whether `id`'s own API was seen live within LIVE_TTL_MS (foldrun's always is). Offline. */
export function knownLive(/** @type {string} */ id, env = process.env, now = Date.now()) {
  if (id === "foldrun") return true;
  if (askedNow.has(id)) return /** @type {boolean} */ (askedNow.get(id));
  try {
    const at = JSON.parse(fs.readFileSync(liveFile(env), "utf8"))?.[id]?.liveAt;
    return typeof at === "number" && now - at <= LIVE_TTL_MS && at <= now + 60_000;
  } catch {
    return false;
  }
}

/** What this run asked (brandLive): wins over the file. @type {Map<string, boolean>} */
const askedNow = new Map();

/** Whether a fresh answer for `id` is kept (live within LIVE_TTL_MS, not live within NOT_LIVE_TTL_MS):
 *  when not, `liveChecked` asks. Offline. */
export function liveKnown(/** @type {string} */ id, env = process.env, now = Date.now()) {
  if (id === "foldrun" || askedNow.has(id)) return true;
  try {
    const r = JSON.parse(fs.readFileSync(liveFile(env), "utf8"))?.[id];
    const fresh = (/** @type {unknown} */ at, /** @type {number} */ ttl) => typeof at === "number" && now - at <= ttl && at <= now + 60_000;
    return fresh(r?.liveAt, LIVE_TTL_MS) || fresh(r?.notLiveAt, NOT_LIVE_TTL_MS);
  } catch {
    return false;
  }
}

/** Before a command picks KODER_SITE's address (envSiteUrl, offline): ask once, without a credential,
 *  whether that site's own API is live, when the kept answer is missing or old — so a fresh CI machine or
 *  a week-old answer does not send a key to the fallback address after prod day (Codex). Never throws. */
export async function liveChecked(env = process.env, o = {}) {
  let b;
  try {
    b = envSite(env);
  } catch {
    return;
  }
  if (!b || b === "foldrun" || !brandOpen(b) || liveKnown(b, env)) return;
  await brandLive(b, { ...o, env, seconds: 4 }).catch(() => false);
}

function noteLive(/** @type {string} */ id, /** @type {boolean} */ live, env = process.env, now = Date.now()) {
  const file = liveFile(env);
  try {
    /** @type {Record<string, any>} */
    let all = {};
    try {
      all = JSON.parse(fs.readFileSync(file, "utf8")) ?? {};
    } catch {}
    all[id] = live ? { liveAt: now } : { notLiveAt: now };
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = path.join(path.dirname(file), `.brand-live.${process.pid}.${crypto.randomBytes(4).toString("hex")}`);
    fs.writeFileSync(tmp, JSON.stringify(all) + "\n", { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, file);
  } catch {
    /* not kept: asked again next time */
  }
}

/**
 * Whether a brand's own API answers as itself, asked now (and kept for `knownLive`): foldrun's always does;
 * another brand's only when its main address's /v1/version, asked without a credential, names that same
 * address as its API (discovery by host, prod-day step 0 of the plan's runbook). No DNS (before prod
 * day), a firewall's refusal (Arvan's rule while the names are restricted), an answer naming foldrun's
 * addresses: not live.
 * @param {string} id @param {{ apis?: Apis, fetchImpl?: typeof fetch, seconds?: number, env?: NodeJS.ProcessEnv }} [o]
 */
export async function brandLive(id, o = {}) {
  if (id === "foldrun") return true;
  /** @type {Apis} */
  const apis = o.apis ?? OWN_APIS;
  if (!brandOpen(id, apis)) return false;
  const main = /** @type {string} */ (apis[id][0]);
  const answer = await askVersion(o.fetchImpl ?? fetch, main, o.seconds ?? 6);
  const live = originOf(answer?.urls?.api) === main;
  // Kept for this run too: a state folder that cannot be written must not decide where a key goes (Codex).
  if (!o.fetchImpl) askedNow.set(id, live);
  noteLive(id, live, o.env);
  return live;
}

/**
 * The guess when nothing names a site. Asks the network only when CloudAgent is open (has an API address
 * in routes.mjs), and only whether foldrun.io answers (then CloudAgent's addresses); offline after that.
 * @param {{ apis?: Record<string, readonly string[]>, fronts?: Record<string, readonly string[]>, probe?: (origin: string) => Promise<boolean>, hints?: { tz: string, langs: string[] } }} [o]
 * @returns {Promise<{ brand: BrandId, why: string }>}
 */
export async function guessSite(o = {}) {
  /** @type {Apis} */
  const apis = o.apis ?? OWN_APIS;
  if (!brandOpen("cloudagent", apis)) return { brand: "foldrun", why: "cloudagent.ir has no API address in this release" };
  /** @type {Apis} */
  const fronts = o.fronts ?? FRONTS;
  const probe = o.probe ?? ((/** @type {string} */ x) => reachable(x));
  const foldrunUp = await probe(apis.foldrun[0]);
  if (!foldrunUp) {
    const ca = apis.cloudagent.flatMap((m) => [m, ...(Object.hasOwn(fronts, m) ? fronts[m] : [])]);
    for (const at of ca) if (await probe(at)) return { brand: "cloudagent", why: "foldrun.io did not answer and cloudagent.ir did" };
  }
  const h = o.hints ?? systemHints();
  if (h.tz === "Asia/Tehran" || h.tz === "Iran") return { brand: "cloudagent", why: "the time zone is Asia/Tehran" };
  if (h.langs.some(persian)) return { brand: "cloudagent", why: "the system language is Persian" };
  return { brand: "foldrun", why: "the default" };
}

// ------------------------------------------------------------- in order

/**
 * KODER_SITE's brand, or null when it is not set. A value koder does not know is refused, never guessed
 * around: a script that names a site must get that site.
 */
export function envSite(env = process.env) {
  const raw = env.KODER_SITE;
  if (!raw) return null;
  const b = brandOfSite(raw);
  if (!b) throw new Error(`${shownSetting("KODER_SITE")}=${JSON.stringify(raw)} is not a site foldrun code knows — ${SITE_NAMES.join(" or ")}`);
  return b;
}

/**
 * The site, in the order above (FOLDRUN_URL aside: the callers read it first). `brand` is what is used —
 * always an open one; `wanted` is what was asked for when that was a brand not open yet.
 * @param {{ env?: NodeJS.ProcessEnv, guess?: boolean, apis?: Record<string, readonly string[]>, guesser?: typeof guessSite }} [o]
 * @returns {Promise<{ brand: BrandId, by: "KODER_SITE" | "saved" | "package" | "guess" | "default", why?: string, wanted?: BrandId }>}
 */
export async function resolveSite(o = {}) {
  const env = o.env ?? process.env;
  /** @type {Apis} */
  const apis = o.apis ?? OWN_APIS;
  const pick = (/** @type {BrandId} */ b, /** @type {"KODER_SITE" | "saved" | "package" | "guess" | "default"} */ by, /** @type {string} */ why = "") => {
    const u = usable(b, apis);
    return { brand: u, by, ...(why ? { why } : {}), ...(u !== b ? { wanted: b } : {}) };
  };
  const fromEnv = envSite(env);
  if (fromEnv) return pick(fromEnv, "KODER_SITE");
  const saved = readSavedSite(env);
  if (saved) return pick(saved.brand, "saved", `saved by the ${saved.by}`);
  if (IS_CLOUDAGENT) return pick("cloudagent", "package");
  if (o.guess === false) return pick("foldrun", "default");
  if (!typedAsKoder()) return pick("foldrun", "package");
  const g = await (o.guesser ?? guessSite)({ apis });
  return pick(g.brand, "guess", g.why);
}

/** KODER_SITE as an address, for the places that read FOLDRUN_URL: where a sign-in to that site starts —
 *  foldrun's address while that site's own API has not been seen live (`knownLive`; the same platform).
 *  Undefined when it is not set. Throws on a site koder does not know. */
export function envSiteUrl(env = process.env) {
  const b = envSite(env);
  return b ? platformOf(knownLive(usable(b), env) ? b : "foldrun") : undefined;
}

/** The brand whose words this program prints, offline: CloudAgent's package always CloudAgent's; foldrun's, KODER_SITE, else the saved site (the installer's, or the
 *  last sign-in's home brand), else the platform Claude Code runs this on, else foldrun. A brand not open in this
 *  release reads as foldrun. */
export function wordsBrand(env = process.env) {
  if (IS_CLOUDAGENT) return { ...BRANDS.cloudagent, live: knownLive("cloudagent", env) };
  /** @type {BrandId | null} */
  let b = null;
  try {
    b = envSite(env);
  } catch {}
  b ??= readSavedSite(env)?.brand ?? (cloudagentApart(env) ? null : brandOfUrl(env.ANTHROPIC_BASE_URL));
  const u = usable(b);
  return u === "foldrun" ? BRANDS.foldrun : { ...BRANDS[u], live: knownLive(u, env) };
}

/**
 * A line of our own with data in it, printed by a command whose output is not all ours (OWN_WORDS, src/brand-words.mjs):
 * the words are this computer's brand's, what is put in (a name, an answer, a path) stays as it is. A tag: ownText`…`.
 * Where the streams are in a brand already, they do it.
 * @param {TemplateStringsArray} words @param {...unknown} data
 */
export function ownText(words, ...data) {
  const wrapped = streamWords() !== null;
  const text = words.reduce((all, w, i) => {
    const d = String(data[i - 1]);
    // The verb, the version or the package's version after our name belongs to our words: `foldrun ${verb}`, foldrun@${v}.
    const ours = wrapped || d.includes("\u0001") || (/(?<![\w./-])foldrun[ @]$/.test(words[i - 1]) && /^[\w.-]+$/.test(d));
    return all + (ours ? d : keepData(d)) + w;
  });
  return wrapped ? text : brandWords(text, wordsBrand());
}

/**
 * The brand a person sees for a platform address: the brand the server named for the profile (kept at
 * sign-in), else the address's own brand, else the saved site's, else foldrun.
 * @param {unknown} url @param {unknown} [profileBrand]
 */
export function shownBrand(url, profileBrand, env = process.env) {
  if (IS_CLOUDAGENT) return BRANDS.cloudagent;
  if (typeof profileBrand === "string" && profileBrand in BRANDS) return BRANDS[/** @type {BrandId} */ (profileBrand)];
  const byUrl = brandOfUrl(url);
  if (byUrl) return BRANDS[byUrl];
  if (!url) {
    /** @type {BrandId | null} */
    let b = null;
    try {
      b = envSite(env);
    } catch {}
    b ??= readSavedSite(env)?.brand ?? null;
    if (b) return BRANDS[usable(b)];
  }
  return BRANDS.foldrun;
}

/**
 * The team's home brand as the platform says it, read optionally: `brand`, `homeBrand` or `team.brand` on
 * a sign-in or /v1/me answer. The platform does not send it yet (4 Dec 2026); null until it does.
 * @param {any} answer
 * @returns {BrandId | null}
 */
export function brandFromServer(answer) {
  for (const v of [answer?.brand, answer?.homeBrand, answer?.team?.brand]) {
    const b = brandOfSite(v);
    if (b) return b;
  }
  return null;
}
