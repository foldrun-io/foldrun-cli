// CloudAgent in koder (owner, 6 Dec 2026: "peole … shouldnt not see foldrun"; foldrun-infra/docs/
// cloudagent-koder-plan.md §4, slice D). A CloudAgent computer runs koder's printed surfaces — help, every
// verb's help, --version, sign-in, doctor, update, accounts, whoami, the status line, errors — and the text
// holds no "foldrun" outside the allow-list below, each entry with its reason. foldrun's own output is the
// snapshot in tests/fixtures/foldrun-surfaces.txt, taken from main before this change: unchanged.
//
//   node --test tests/cli-brand-words.test.ts
//   UPDATE_FOLDRUN_SNAPSHOT=1 node --test tests/cli-brand-words.test.ts   (after a deliberate help change)

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import { pathToFileURL } from "node:url";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import { brandWords, foldKoderEnv, ownWordsCommand, SETTINGS, keepLiteral } from "../src/brand-words.mjs";
import { BRANDS, brandLive, knownLive, liveKnown, NOT_LIVE_TTL_MS, envSiteUrl, wordsBrand, recordInstall, readSavedSite } from "../src/site.mjs";
import { bundleInstall, failedFix } from "../src/self-update.mjs";
import { BRAND_APIS, DASHBOARDS, FRONTS, groupOf, modelOrigin, approved } from "../src/routes.mjs";
import { PLATFORM_VERBS } from "../src/koder-args.mjs";
import { STATUS_LINE_COMMAND, OLD_STATUS_LINE_COMMAND, ourStatusLine } from "../src/claude-route.mjs";

const ROOT = path.join(import.meta.dirname, "..");
// SURFACES_ROOT: run another checkout's programs through the same surfaces (main's, to take the snapshot
// and to see this test fail there first).
const BIN_ROOT = process.env.SURFACES_ROOT || ROOT;
const KODER = path.join(BIN_ROOT, "bin/koder.mjs");
const FOLDRUN = path.join(BIN_ROOT, "bin/foldrun.mjs");
const SNAPSHOT = path.join(ROOT, "tests/fixtures/foldrun-surfaces.txt");
const CA = { ...BRANDS.cloudagent, live: false };

const QUIET_ENV = Object.fromEntries(
  ["http_proxy", "https_proxy", "all_proxy", "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "ANTHROPIC_BASE_URL", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_API_KEY", "NO_PROXY", "no_proxy", "KODER_SITE", "KODER_TOKEN", "KODER_URL", "KODER_HOME", "KODER_TIMEOUT", "KODER_NO_AUTO_UPDATE", "KODER_A2A_KEY", "KODER_CODE_RESOURCES", ...SETTINGS.map((s) => `CLOUDAGENT_${s.name}`), "FOLDRUN_KODER_GIVEN", "FOLDRUN_TOKEN", "FOLDRUN_URL"].map((v) => [v, ""]),
);

const tmp = (p: string) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), p)));
// The folder temp files are made in, as the programs print it (npm test's is under /tmp/foldrun-test-…).
const TMP = fs.realpathSync(os.tmpdir());
// The @foldrun/core this computer's programs load, as `doctor` prints it (commands.mjs coreRoot): a path the
// machine chose (CI links a sibling checkout, …/foldrun-core), not a word koder chose.
const CORE_ROOT = (() => {
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", 'console.log(import.meta.resolve("@foldrun/core"))'], { cwd: BIN_ROOT, encoding: "utf8" });
  return r.status === 0 ? path.resolve(path.dirname(fileURLToPath(r.stdout.trim())), "..") : "";
})();

function serve(handler: http.RequestListener) {
  return new Promise<{ url: string; close: () => void }>((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      resolve({ url: `http://127.0.0.1:${port}`, close: () => server.close() });
    });
  });
}

function run(bin: string, args: string[], env: Record<string, string>): Promise<{ out: string; code: number }> {
  return new Promise((resolve) => {
    const child = spawn(process.env.KODER_RUNTIME || process.execPath, [bin, ...args], {
      // In the test's home folder, so a path in the output is that folder's (replaced below), never the checkout's.
      cwd: env.FOLDRUN_HOME,
      env: { ...process.env, ...QUIET_ENV, NO_COLOR: "1", FOLDRUN_NO_AUTO_UPDATE: "1", FOLDRUN_TIMEOUT: "5", ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => resolve({ out, code: code ?? 1 }));
  });
}

/**
 * What may still say foldrun on a CloudAgent computer, and why. Everything else is a failure.
 *  - a path or file koder really uses (~/.foldrun, .foldrun/check-baseline.json): renaming it in a sentence would
 *    send the person to a folder that does not exist;
 *  - an absolute path on this computer (where doctor finds the program and its packages): the computer's, not a
 *    word koder chose (a checkout named foldrun-cli says so);
 *  - protocol header names a program reads (X-Foldrun-Delivery, foldrun-call-id, Foldrun-Version): plan §4,
 *    "protocol names stay"; and the package koder is built on, by its npm name (@foldrun/core in doctor);
 *  - foldrun's platform addresses while CloudAgent's own API is not live (dash/api.foldrun.io, the Iran front's
 *    CloudFront name is not a "foldrun" word): that is where a CloudAgent computer really signs in until
 *    the owner's prod day; a link elsewhere would not open.
 */
const ALLOWED = [/(?<!\S)\/(?:Users|home|private|tmp|var|opt)\/\S*/g, /(?:~|\$HOME|\/)?\.foldrun\b[\w./-]*/gi, /@foldrun\/core\b/g, /X-Foldrun-Delivery/g, /foldrun-call-id/g, /Foldrun-Version/g, /\b(?:https?:\/\/)?(?:dash|api)\.foldrun\.io\b/g,
  // doctor on a computer with no koder on PATH (CI): the program that does work, kept as written (koder-path.mjs).
  /`foldrun code` works the same/g];
function leftovers(text: string) {
  let t = text;
  for (const a of ALLOWED) t = t.replace(a, "");
  return [...t.matchAll(/.{0,40}foldrun.{0,40}/gi)].map((m) => m[0]);
}

test("brandWords: foldrun's text is returned as it is, CloudAgent's says CloudAgent, koder and its own addresses", () => {
  const s = "run `foldrun login` — npm i -g foldrun@latest installs it; foldrun's docs: https://docs.foldrun.io/cli; hello@foldrun.io; FOLDRUN_TOKEN, FOLDRUN_URL";
  assert.equal(brandWords(s, BRANDS.foldrun), s);
  assert.equal(
    brandWords(s, CA),
    "run `koder login` — curl -fsSL https://cloudagent.ir/install.sh | sh installs it; CloudAgent's docs: https://docs.cloudagent.ir/cli; https://cloudagent.ir/contact; CLOUDAGENT_TOKEN, CLOUDAGENT_URL",
  );
  assert.equal(brandWords("foldrun code [dir] · foldrun deploy · foldrun 53.0.1 is the latest foldrun · koder (foldrun)", CA), "koder [dir] · koder deploy · koder 53.0.1 is the latest koder · koder (CloudAgent)");
  assert.equal(brandWords("claude mcp add --scope user foldrun-browser -- foldrun browser mcp; claude mcp add foldrun -- foldrun mcp", CA), "claude mcp add --scope user koder-browser -- koder browser mcp; claude mcp add cloudagent -- koder mcp");
  assert.equal(brandWords("Co-Authored-By: koder <noreply@foldrun.io> · Generated with [koder](https://foldrun.io) from foldrun.io", CA), "Co-Authored-By: koder <noreply@cloudagent.ir> · Generated with [koder](https://cloudagent.ir) from cloudagent.ir");
});

test("brandWords: the program before a flag is koder, and a value the parser takes is the brand's id (Codex)", () => {
  assert.equal(brandWords("foldrun --version · `foldrun <command> --help` · use foldrun --provider <p>", CA), "koder --version · `koder <command> --help` · use cloudagent --provider <p>");
  assert.equal(ownWordsCommand("tool", []), false, "a tool's answer is its own");
  assert.equal(ownWordsCommand("invoke", ["--wait"]), false, "a flow's result is its own");
  assert.equal(ownWordsCommand("tool", ["--help"]), true);
});

test("a2a replies and `flow run --wait` results are not rewritten; install.json is config (Codex round 2)", async () => {
  assert.equal(ownWordsCommand("a2a", ["call"]), false);
  assert.equal(ownWordsCommand("flow", ["run", "x", "--wait"]), false);
  assert.equal(ownWordsCommand("flow", ["copy", "x", "1"]), false, "a flow's own markdown is piped into paste (Codex round 3)");
  assert.equal(ownWordsCommand("flow", ["--help"]), true);
  // The status line's foldrun command, chosen when another koder comes first on PATH, stays as written.
  assert.equal(brandWords(`statusLine: \u0001foldrun gateway status-line\u0002 · run \`foldrun gateway usage\``, CA), "statusLine: foldrun gateway status-line · run `koder gateway usage`");
  assert.equal(keepLiteral("foldrun x", BRANDS.foldrun), "foldrun x");
  assert.equal(keepLiteral("foldrun x", CA), "foldrun x", "no marks where the output is not branded (Codex round 7)");
  const { kindOf } = await import("../src/dirs.mjs");
  assert.equal(kindOf("install.json"), "config");
});

test("--version and help ask no network with KODER_SITE, even with no kept answer (Codex round 2)", async () => {
  const home = tmp("koder-offline-");
  try {
    const r = await run(KODER, ["--version"], { FOLDRUN_HOME: home, KODER_SITE: "cloudagent.ir" });
    assert.equal(r.code, 0, r.out);
    assert.equal(fs.existsSync(path.join(home, "brand-live.json")), false, "nothing was asked");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("what init, new and hook new print as the next step is koder's on CloudAgent and foldrun's elsewhere (15 Dec 2026)", async () => {
  const home = tmp("koder-next-");
  const cwd = tmp("koder-next-cwd-");
  try {
    for (const [site, verb, other] of [["cloudagent.ir", "koder", "foldrun"], ["foldrun.io", "foldrun", "koder"]]) {
      const env = { FOLDRUN_HOME: home, KODER_SITE: site };
      const init = await run(KODER, ["init", path.join(cwd, `acct-${verb}`)], env);
      assert.equal(init.code, 0, init.out);
      const next = init.out.slice(init.out.indexOf("Next"));
      assert.match(next, new RegExp(`${verb} check `), next);
      assert.match(next, new RegExp(`${verb} check [\\s\\S]*${verb} deploy `), next);
      assert.doesNotMatch(next, /run publish/, "never the example flow");
      assert.doesNotMatch(next, new RegExp(`\\b${other} (check|deploy) `), next);
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});

test("names a flag or verb takes stay as written; marks come off a line with nothing else to change (Codex round 5)", () => {
  assert.equal(brandWords("foldrun pull foldrun · --to foldrun · foldrun use foldrun · use foldrun --provider <p>", CA), "koder pull foldrun · --to foldrun · koder use foldrun · use cloudagent --provider <p>");
  assert.equal(brandWords("\u0001acct\u0002 ok", CA), "acct ok");
  assert.equal(ownWordsCommand("guide", ["--print"]), false);
});

test("brandWords keeps what is a path, a package, a header, a value or a platform address", () => {
  const keep = '~/.foldrun/credentials.json .foldrun/check-baseline.json @foldrun/core foldrun-cli FOLDRUN_DATA X-Foldrun-Delivery Foldrun-Version library "foldrun" https://api.foldrun.io https://dash.foldrun.io/keys d3c69doqudkyqv.cloudfront.net';
  assert.equal(brandWords(keep, CA), keep);
  // The dashboard's name moves only once CloudAgent's own API was seen live.
  assert.equal(brandWords("see https://dash.foldrun.io/keys or dash.foldrun.io → Billing", { ...CA, live: true }), "see https://dash.cloudagent.ir/keys or dash.cloudagent.ir → Billing");
});

test("CLOUDAGENT_TOKEN, CLOUDAGENT_URL … are the settings' names; KODER_… of before them works where the new one is unset", () => {
  type Env = Record<string, string | undefined>;
  const env: Env = { KODER_TOKEN: "fr_k", FOLDRUN_TOKEN: "fr_f", KODER_URL: "https://x.test", KODER_TIMEOUT: "" };
  assert.deepEqual(foldKoderEnv(env, true), ["KODER_TOKEN", "KODER_URL"]);
  assert.deepEqual(env, { FOLDRUN_TOKEN: "fr_k", FOLDRUN_URL: "https://x.test" });
  const both: Env = { CLOUDAGENT_TOKEN: "fr_c", KODER_TOKEN: "fr_k", FOLDRUN_TOKEN: "fr_f", CLOUDAGENT_URL: "", KODER_URL: "https://x.test" };
  foldKoderEnv(both, true);
  assert.deepEqual(both, { FOLDRUN_TOKEN: "fr_c", FOLDRUN_URL: "https://x.test" });
  // foldrun on a computer with both programs: CloudAgent's key is not foldrun's.
  const two: Env = { CLOUDAGENT_TOKEN: "fr_c", FOLDRUN_TOKEN: "fr_f" };
  assert.deepEqual(foldKoderEnv(two, false), []);
  assert.deepEqual(two, { CLOUDAGENT_TOKEN: "fr_c", FOLDRUN_TOKEN: "fr_f" });
  // Every one of them, under each of its names; and shown by the name its person knows.
  for (const s of SETTINGS) {
    for (const n of [`CLOUDAGENT_${s.name}`, s.old, s.foldrun]) {
      const e: Env = { [n]: "v" };
      foldKoderEnv(e, true);
      assert.deepEqual(e, { [s.read]: "v" }, n);
      assert.equal(brandWords(`set ${n}.`, CA), `set CLOUDAGENT_${s.name}.`);
    }
    assert.equal(brandWords(`set ${s.read}.`, BRANDS.foldrun), `set ${s.foldrun}.`);
    assert.doesNotMatch(s.foldrun, /KODER/);
  }
});

test("data, replies, protocols and JSON are never rewritten; help always is", () => {
  for (const c of ["mcp", "api", "source", "storage", "logs", "report", "code"]) assert.equal(ownWordsCommand(c, []), false, c);
  assert.equal(ownWordsCommand("code", ["--help"]), true);
  assert.equal(ownWordsCommand("runs", ["--json"]), false);
  assert.equal(ownWordsCommand("check", ["--format", "sarif"]), false);
  assert.equal(ownWordsCommand("--version", []), false);
  assert.equal(ownWordsCommand("login", []), true);
});

test("CloudAgent's API is in routes.mjs, a group of its own: no foldrun front, no address a server names", () => {
  assert.deepEqual(BRAND_APIS.cloudagent, ["https://api.cloudagent.ir"]);
  assert.equal(DASHBOARDS["https://dash.cloudagent.ir"], "https://api.cloudagent.ir");
  assert.equal(FRONTS["https://api.cloudagent.ir" as keyof typeof FRONTS], undefined);
  assert.deepEqual(groupOf("https://api.cloudagent.ir"), { main: "https://api.cloudagent.ir", members: ["https://api.cloudagent.ir"] });
  // foldrun's Iran front answers as foldrun and refuses CloudAgent's Host (checked 6 Dec 2026): never a CloudAgent address.
  assert.equal(approved("https://api.cloudagent.ir", "https://d3c69doqudkyqv.cloudfront.net"), false);
  assert.equal(modelOrigin("https://api.cloudagent.ir", "https://d3c69doqudkyqv.cloudfront.net"), "https://api.cloudagent.ir");
  assert.equal(modelOrigin("https://dash.cloudagent.ir", "https://evil.example"), "https://api.cloudagent.ir");
  assert.equal(modelOrigin("https://api.foldrun.io", "https://d3c69doqudkyqv.cloudfront.net"), "https://d3c69doqudkyqv.cloudfront.net");
});

test("CloudAgent is live only when its own API says it is itself; until then KODER_SITE signs in at foldrun's address", async () => {
  const home = tmp("koder-live-");
  try {
    const env = { FOLDRUN_HOME: home } as NodeJS.ProcessEnv;
    const answer = (urls: Record<string, string>) => (async () => new Response(JSON.stringify({ urls }), { status: 200 })) as unknown as typeof fetch;
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    assert.equal(await brandLive("foldrun"), true);
    assert.equal(await brandLive("cloudagent", { fetchImpl: down, env }), false);
    assert.equal(knownLive("cloudagent", env), false);
    // Not yet CloudAgent's discovery (it names foldrun's addresses): not live.
    assert.equal(await brandLive("cloudagent", { fetchImpl: answer({ api: "https://api.foldrun.io" }), env }), false);
    assert.equal(envSiteUrl({ ...env, KODER_SITE: "cloudagent.ir" }), "https://dash.foldrun.io");
    assert.equal(await brandLive("cloudagent", { fetchImpl: answer({ api: "https://api.cloudagent.ir" }), env }), true);
    assert.equal(knownLive("cloudagent", env), true);
    assert.equal(envSiteUrl({ ...env, KODER_SITE: "cloudagent.ir" }), "https://api.cloudagent.ir");
    assert.equal(knownLive("cloudagent", env, Date.now() + 8 * 86_400_000), false);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("a kept 'not live' answer is asked again within the hour; a live one within the week (Codex)", async () => {
  const home = tmp("koder-live2-");
  try {
    const env = { FOLDRUN_HOME: home } as NodeJS.ProcessEnv;
    assert.equal(liveKnown("cloudagent", env), false, "nothing kept: ask");
    await brandLive("cloudagent", { fetchImpl: (async () => new Response("{}", { status: 403 })) as unknown as typeof fetch, env });
    assert.equal(liveKnown("cloudagent", env), true);
    assert.equal(liveKnown("cloudagent", env, Date.now() + NOT_LIVE_TTL_MS + 1000), false);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("install.json is followed only by the copy the installer put in its prefix, and only to a built-in site (Codex)", () => {
  const home = tmp("koder-bundle-");
  try {
    const prefix = path.join(home, "p");
    const ours = path.join(prefix, "lib", "node_modules", "foldrun");
    fs.mkdirSync(ours, { recursive: true });
    fs.writeFileSync(path.join(ours, "koder-bundle.json"), "{}");
    const elsewhere = path.join(home, "npm-global", "lib", "node_modules", "foldrun");
    fs.mkdirSync(elsewhere, { recursive: true });
    const env = { FOLDRUN_HOME: home };
    recordInstall({ site: "cloudagent.ir", source: "https://cloudagent.ir/koder", prefix, version: "1.0.0" }, env);
    assert.deepEqual(bundleInstall(env, ours), { source: "https://cloudagent.ir/koder", prefix });
    assert.equal(bundleInstall(env, elsewhere), null);
    // A failed update names the site's installer, never an npm reinstall over the bundle (Codex round 10).
    assert.equal(failedFix("boom", "1.0.0", env, ours), "the installer at https://cloudagent.ir/install.sh installs it by hand");
    assert.equal(failedFix("boom", "1.0.0", env, elsewhere), "npm i -g foldrun@latest installs it by hand");
    // npm's own package put over the site's at the same prefix: no mark, npm's updates (Codex round 9).
    fs.rmSync(path.join(ours, "koder-bundle.json"));
    assert.equal(bundleInstall(env, ours), null);
    fs.writeFileSync(path.join(ours, "koder-bundle.json"), "{}");
    recordInstall({ site: "cloudagent.ir", source: "https://evil.example/koder", prefix, version: "1.0.0" }, env);
    assert.equal(bundleInstall(env, ours), null);
    // KODER_HOME is where the installer records, as koder will read it.
    const kh = tmp("koder-kh-");
    recordInstall({ site: "cloudagent.ir", source: "https://cloudagent.ir/koder", prefix, version: "1.0.0" }, { KODER_HOME: kh });
    assert.equal(readSavedSite({ FOLDRUN_HOME: kh })?.brand, "cloudagent");
    fs.rmSync(kh, { recursive: true, force: true });
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("install.sh writes the site where KODER_HOME says, as koder reads it (Codex round 3)", { skip: process.platform === "win32" }, () => {
  const home = tmp("koder-kh-install-");
  try {
    const r = spawnSync("sh", [path.join(ROOT, "scripts/install.sh"), "--site", "cloudagent.ir", "--no-install"], { encoding: "utf8", env: { ...process.env, FOLDRUN_HOME: "", KODER_HOME: home } });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readSavedSite({ FOLDRUN_HOME: home })?.brand, "cloudagent");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("install.sh --site cloudagent.ir fails when the site's installer cannot be fetched, never runs an empty one (Codex)", { skip: process.platform === "win32" }, () => {
  const home = tmp("koder-fetchfail-");
  try {
    const bin = path.join(home, "bin");
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "curl"), "#!/bin/sh\nexit 6\n", { mode: 0o755 });
    const r = spawnSync("sh", [path.join(ROOT, "scripts/install.sh"), "--site", "cloudagent.ir"], { encoding: "utf8", env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, FOLDRUN_HOME: home } });
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stderr, /could not be fetched/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the site's installer records the site and its source through koder itself", () => {
  const home = tmp("koder-record-");
  try {
    const at = recordInstall({ site: "cloudagent.ir", source: "https://cloudagent.ir/koder", prefix: path.join(home, "p"), version: "1.2.3" }, { FOLDRUN_HOME: home });
    assert.equal(readSavedSite({ FOLDRUN_HOME: home })?.brand, "cloudagent");
    assert.equal(readSavedSite({ FOLDRUN_HOME: home })?.by, "installer");
    const j = JSON.parse(fs.readFileSync(at.install, "utf8"));
    assert.equal(j.source, "https://cloudagent.ir/koder");
    assert.equal(fs.statSync(at.install).mode & 0o777, 0o600);
    assert.equal(wordsBrand({ FOLDRUN_HOME: home }).name, "CloudAgent");
    assert.throws(() => recordInstall({ site: "evil.example", source: "x", prefix: home, version: "1.0.0" }, { FOLDRUN_HOME: home }));
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the site's own installers (served as cloudagent.ir/install.sh and install.ps1) say no foldrun", () => {
  for (const f of ["scripts/install-site.sh", "scripts/install-site.ps1"]) {
    const text = fs.readFileSync(path.join(ROOT, f), "utf8");
    assert.doesNotMatch(text, /foldrun/i, f);
    for (const k of ["__SITE_URL__", "__SITE__"]) assert.ok(text.includes(k), `${f} has ${k}`);
    // Windows PowerShell 5.1 misreads anything else in a saved copy (27 Dec 2026).
    if (f.endsWith(".ps1")) assert.doesNotMatch(text, /[^\x00-\x7f]/, `${f} is plain ASCII`);
  }
});

test("Claude Code's status line is koder's command; the one written before is still ours", () => {
  assert.equal(STATUS_LINE_COMMAND, "koder gateway status-line");
  assert.equal(OLD_STATUS_LINE_COMMAND, "foldrun gateway status-line");
  assert.equal(ourStatusLine(OLD_STATUS_LINE_COMMAND), true);
  assert.equal(ourStatusLine("my-own-line"), false);
});

/** A fake platform that answers what the surfaces ask. */
async function fakePlatform() {
  return serve((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/v1/healthz") return void res.end(JSON.stringify({ ok: true, version: "v2026.12.06.1", role: "web" }));
    if (req.url === "/v1/version") return void res.end(JSON.stringify({ version: "v2026.12.06.1", api: "2026-11-30", capabilities: { projectRoutes: true }, urls: {} }));
    if (req.url?.startsWith("/v1/me")) {
      res.writeHead(401);
      return void res.end(JSON.stringify({ error: "this key is not valid — run `foldrun login` again" }));
    }
    res.writeHead(404);
    res.end(JSON.stringify({ error: "not found" }));
  });
}

/** Every surface, as `env` sees it; the text, labelled. */
async function surfaces(env: Record<string, string>, platform: string, o: { doctor?: boolean; name?: string; bin?: string } = {}) {
  const { name = "koder", bin: BIN = KODER } = o;
  const parts: string[] = [];
  const add = async (label: string, bin: string, args: string[], more: Record<string, string> = {}) => {
    const r = await run(bin, args, { ...env, ...more });
    parts.push(`=== ${label} (exit ${r.code})\n${r.out.replace(/127\.0\.0\.1:\d+/g, "127.0.0.1:PORT").replace(/\d+\.\d+\.\d+(?=\D|$)/g, (v) => (v.startsWith("127") ? v : "X.Y.Z"))}`);
  };
  await add(`${name} --version`, BIN, ["--version"]);
  await add(`${name} --help`, BIN, ["--help"]);
  if (BIN === KODER) await add("the older program's --help", FOLDRUN, ["--help"]);
  for (const v of [...PLATFORM_VERBS].sort()) await add(`${name} help ${v}`, BIN, ["help", v]);
  await add(`${name} code --help`, BIN, ["code", "--help"]);
  await add(`${name} whoami (not signed in)`, BIN, ["whoami"]);
  await add(`${name} profiles (none)`, BIN, ["profiles"]);
  // doctor names this computer's own paths (node, the checkout): read for its words, not in the snapshot.
  if (o.doctor !== false) await add(`${name} doctor`, BIN, ["doctor", "--url", platform]);
  await add(`${name} login --token (refused)`, BIN, ["login", "--url", platform, "--token", "fr_api_" + "0".repeat(48)]);
  await add(`${name} update --auto`, BIN, ["update", "--auto"]);
  await add(`${name} gateway (wrong word)`, BIN, ["gateway", "nope"]);
  await add(`${name} keys (not signed in)`, BIN, ["keys"]);
  await add(`${name} deploy (no folder)`, BIN, ["deploy", "--url", platform], { FOLDRUN_TOKEN: "fr_api_" + "1".repeat(48) });
  return parts.join("\n");
}

test("a CloudAgent computer reads no foldrun in koder's surfaces, outside the allow-list", { timeout: 600_000 }, async () => {
  const home = tmp("koder-ca-surfaces-");
  const p = await fakePlatform();
  try {
    fs.writeFileSync(path.join(home, "site.json"), JSON.stringify({ site: "cloudagent.ir", by: "installer" }) + "\n");
    // This checkout's own folder (its name has foldrun in it) is this computer's, not a word koder chose; so is node's
    // (doctor prints it; on the build machine it is under …/foldrun-infra/_temp, 26 Dec 2026).
    const text = (await surfaces({ FOLDRUN_HOME: home }, p.url)).replaceAll(path.dirname(process.execPath), "<node>").replaceAll(home, "<home>").replaceAll(CORE_ROOT || "\u0000", "<core>").replaceAll(BIN_ROOT, "<root>").replaceAll(ROOT, "<root>").replaceAll(TMP, "<tmp>");
    const left = leftovers(text);
    assert.deepEqual(left, [], `foldrun on a CloudAgent computer:\n${left.slice(0, 40).join("\n")}`);
    assert.match(text, /koder \(CloudAgent\) X\.Y\.Z/);
    assert.match(text, /koder — the coding agent, and the CloudAgent platform behind it/);
  } finally {
    p.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("foldrun's surfaces are what they were (snapshot from main)", { timeout: 600_000 }, async () => {
  const home = tmp("koder-fr-surfaces-");
  const p = await fakePlatform();
  try {
    fs.writeFileSync(path.join(home, "site.json"), JSON.stringify({ site: "foldrun.io", by: "installer" }) + "\n");
    const text = (await surfaces({ FOLDRUN_HOME: home }, p.url, { doctor: false, name: "foldrun", bin: FOLDRUN })).replaceAll(home, "<home>").replaceAll(CORE_ROOT || "\u0000", "<core>").replaceAll(BIN_ROOT, "<root>").replaceAll(TMP, "<tmp>");
    if (process.env.UPDATE_FOLDRUN_SNAPSHOT === "1") fs.writeFileSync(SNAPSHOT, text);
    assert.equal(text, fs.readFileSync(SNAPSHOT, "utf8"));
    assert.doesNotMatch(text, /koder|cloudagent/i, "foldrun has one name and one brand");
  } finally {
    p.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("flow pattern help matches the surfaces snapshot without a platform", async () => {
  const home = tmp("koder-fr-help-");
  try {
    fs.writeFileSync(path.join(home, "site.json"), JSON.stringify({ site: "foldrun.io", by: "installer" }) + "\n");
    const snapshot = fs.readFileSync(SNAPSHOT, "utf8");
    for (const [label, bin, args] of [
      ["foldrun --help", FOLDRUN, ["--help"]],
      ["foldrun help flow", FOLDRUN, ["help", "flow"]],
    ] as const) {
      const result = await run(bin, [...args], { FOLDRUN_HOME: home });
      assert.equal(result.code, 0);
      const header = `=== ${label} (exit 0)\n`;
      assert.ok(snapshot.includes(header), label);
      const expected = snapshot.split(header)[1].split("\n=== ")[0];
      assert.equal(result.out.replace(/\d+\.\d+\.\d+(?=\D|$)/g, "X.Y.Z"), expected, label);
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

// FOL-777 (owner, 9 Dec 2026, recording CloudAgent's tutorial): lines koder writes itself outside the surfaces
// above still said foldrun on a CloudAgent computer — the sign-in's model line and "`foldrun profiles` lists
// them" (a computer with no saved site learns its brand only from the sign-in), `keys create --model-access --claude-code`'s
// `foldrun keys ls`, the update notice's `npm i -g foldrun@latest`, and the setup script's spend line
// ("usage not available (200)": the gateway's own "CloudAgent · …" line was not read as its own).
async function fol777Platform() {
  return serve((req, res) => {
    res.setHeader("content-type", "application/json");
    // A newer release named on every answer: the update notice reads it off a response the command made anyway.
    res.setHeader("x-foldrun-cli", "999.0.0");
    if (req.url === "/v1/version") return void res.end(JSON.stringify({ version: "v2026.12.09.1", api: "2026-11-30", urls: {} }));
    if (req.url?.startsWith("/v1/me")) return void res.end(JSON.stringify({ account: "cademo", role: "owner", brand: "cloudagent", modelsUrl: "https://models.example.test", actor: { email: "hello@foldrun.io", modelAccess: { models: ["sonnet"] } } }));
    if (req.url === "/v1/keys" && req.method === "POST") return void res.end(JSON.stringify({ ok: true, key: "fr_api_ca", id: "k1", role: "viewer", workspaces: [], modelAccess: { capUsd: null, dailyUsd: null, walletUsd: null }, gatewayUrl: "https://gateway.example.test" }));
    if (req.url === "/v1/usage?format=line") return void res.end("CloudAgent · included in your plan\n");
    res.writeHead(404);
    res.end(JSON.stringify({ error: "not found" }));
  });
}

test("FOL-777: a CloudAgent sign-in, model-enabled key, update notice and spend line say no foldrun", { skip: process.platform === "win32" && "its launchers are POSIX shell scripts (Windows shims are covered by cli-koder)", timeout: 120_000 }, async () => {
  const home = tmp("koder-fol777-");
  const claude = tmp("koder-fol777-claude-");
  const p = await fol777Platform();
  try {
    // The CLI runs by node's own path; its PATH has the system only: no koder or foldrun of this computer's to
    // choose between (Codex).
    // koder of ours on PATH (a launcher, as the site's install makes), nothing else of this computer's (Codex).
    const ownKoder = path.join(home, "own-koder");
    fs.mkdirSync(ownKoder, { recursive: true });
    fs.writeFileSync(path.join(ownKoder, "koder"), `#!/bin/sh\nexec "${process.execPath}" "${path.join(ROOT, "bin", "koder.mjs")}" "$@"\n`, { mode: 0o755 });
    const env = { FOLDRUN_HOME: home, CLAUDE_CONFIG_DIR: claude, PATH: [ownKoder, "/usr/bin", "/bin"].join(path.delimiter) };
    // No saved site: the brand comes from the sign-in (the server names it here; --url names it on dash.cloudagent.ir).
    const signIn = await run(KODER, ["login", "--url", p.url, "--token", "fr_api_" + "2".repeat(48)], { ...env, FOLDRUN_FORCE_TTY: "1", FOLDRUN_NO_UPDATE_NOTICE: "" });
    assert.equal(signIn.code, 0, signIn.out);
    assert.equal(readSavedSite({ FOLDRUN_HOME: home })?.brand, "cloudagent");
    assert.match(signIn.out, /this sign-in also calls CloudAgent's models .* — koder uses it as is/);
    assert.match(signIn.out, /`koder profiles` lists them, `koder use \S+` switches/);
    // What the server answered is shown as it is (an address that reads like foldrun's support stays).
    assert.match(signIn.out, /as hello@foldrun\.io \(cademo, owner\)/);
    const key = await run(KODER, ["keys", "create", "laptop", "--model-access", "--claude-code", "--url", p.url], { ...env, FOLDRUN_FORCE_TTY: "1", FOLDRUN_NO_UPDATE_NOTICE: "" });
    assert.equal(key.code, 0, key.out);
    assert.match(key.out, /`koder keys revoke k1` ends it/);
    // npm's copy (a checkout here): koder's own update, which says itself when it cannot; a site's install: its installer.
    // koder of ours on PATH: its own update (with neither on PATH, the brand's installer; Codex).
    assert.match(key.out, /koder 999\.0\.0 is out \(this is [\d.]+\)[^\n]* — koder update/);
    // Only foldrun on PATH (no koder): the commands to copy name foldrun, which runs here (Codex).
    const onlyFoldrun = path.join(home, "only-foldrun");
    fs.mkdirSync(onlyFoldrun);
    fs.writeFileSync(path.join(onlyFoldrun, "foldrun"), `#!/bin/sh\nexec node "${path.join(ROOT, "bin", "foldrun.mjs")}" "$@"\n`, { mode: 0o755 });
    const again = await run(KODER, ["login", "--url", p.url, "--token", "fr_api_" + "2".repeat(48)], { ...env, PATH: [onlyFoldrun, "/usr/bin", "/bin"].join(path.delimiter) });
    assert.match(again.out, /`foldrun profiles` lists them, `foldrun use \S+` switches/);
    assert.match(again.out, / — foldrun code uses it as is/);
    assert.match(signIn.out, / — koder uses it as is/);
    assert.match(signIn.out, /`koder profiles` lists them, `koder use \S+` switches/);
    // The sign-in itself says no update notice (its brand may come only from its last answer).
    assert.doesNotMatch(signIn.out, /is out/);
    const spend = await run(KODER, ["gateway", "status-line", "--cache", "0"], { ...env, ANTHROPIC_BASE_URL: p.url, ANTHROPIC_AUTH_TOKEN: "fr_api_ca", ANTHROPIC_API_KEY: "" });
    assert.match(spend.out, /^CloudAgent · included in your plan/);
    // Claude Code's status line is written as `foldrun gateway status-line` where no koder of ours comes first on
    // this computer's PATH (claude-route.mjs): what was saved, shown as saved, and so are the keys lines (Codex).
    const saved = JSON.parse(fs.readFileSync(path.join(claude, "settings.json"), "utf8"))?.statusLine?.command;
    for (const [what, r] of [["sign-in", signIn], ["model-enabled key", key], ["spend line", spend]] as const) {
      const left = leftovers((saved === "foldrun gateway status-line" ? r.out.replaceAll(saved, "<saved>").replace(/`foldrun (?=keys )/g, "`<the usable command> ") : r.out).replaceAll("hello@foldrun.io", "<the server's address>").replaceAll(home, "<home>").replaceAll(claude, "<claude>").replaceAll(TMP, "<tmp>"));
      assert.deepEqual(left, [], `foldrun in the ${what}:\n${left.join("\n")}`);
    }
  } finally {
    p.close();
    fs.rmSync(home, { recursive: true, force: true });
    fs.rmSync(claude, { recursive: true, force: true });
  }
});

test("FOL-777: the coding session's own lines the owner saw go through the session's brand, and come out with no foldrun", () => {
  const src = fs.readFileSync(path.join(ROOT, "src/commands.mjs"), "utf8").split("\n");
  // Each phrase, as written in the code; every line that writes it hands it to the session's words.
  const phrases = [
    "How much of this computer may foldrun use?",
    "as today: foldrun may use all of it",
    "foldrun code can make it — blank, with a coder agent",
    "foldrun code can add one",
    "the agent works in this folder on your foldrun plan",
    "this organization has no active foldrun subscription",
    "your home folder holds foldrun's sign-in",
    "to go on later: foldrun code --continue",
    "is out — a major version, which may change what worked",
    "after this turn foldrun updates, then starts again",
    "stopping … (Ctrl-C again leaves foldrun code)",
  ];
  for (const ph of phrases) {
    const at = src.map((l, i) => [l, i + 1] as const).filter(([l]) => l.includes(ph));
    assert.ok(at.length > 0, `"${ph}" is no longer in commands.mjs: update this list`);
    // The call may open up to two lines above the phrase (a wrapped template). The session's own brand choice is
    // brandNow's, covered by the session tests; a rendered interactive session is not driven here.
    for (const [, n] of at) assert.match(src.slice(Math.max(0, n - 3), n).join("\n"), /sessionWords\(/, `commands.mjs:${n} writes "${ph}" without the session's brand`);
  }
  // Every command a session line hands to sessionWords is one whose executable it can choose (SESSION_VERBS, Codex).
  // Prose that names the product, not a command (its brand, never the executable; Codex).
  const prose = new Set(["may", "keeps", "and", "starts", "updates", "subscription", "plan", "code", "use", "credits", "updated"]);
  const verbs = String(src.find((l) => l.startsWith("const SESSION_VERBS"))).match(/\(\?:\(\?:([^)]*)\)/)?.[1].split("|") ?? [];
  // say() hands its lines to sessionWords too: the hints written through it are checked the same way (Codex).
  for (const l of src.filter((x) => /\bsay\(/.test(x)))
    for (const [, v] of l.matchAll(/`foldrun ([a-z][a-z-]*)/g)) if (!prose.has(v)) assert.ok(verbs.includes(v), `a say() line names \`foldrun ${v}\`, not in SESSION_VERBS`);
  assert.ok(verbs.includes("stop") && !verbs.includes("use"), String(verbs));
  for (const l of src.filter((x) => x.includes("sessionWords(`") || x.includes('sessionWords("')))
    for (const [, v] of l.matchAll(/foldrun ([a-z][a-z-]*)/g)) if (!prose.has(v)) assert.ok(verbs.includes(v), `a session line names \`foldrun ${v}\`, not in SESSION_VERBS`);
  // The plan's label is made in one place, in the session's words.
  assert.ok(!src.some((l) => /planLabel = `foldrun /.test(l)), "a plan label written as foldrun's");
  for (const ph of phrases) assert.deepEqual(leftovers(brandWords(ph, CA)), [], ph);
  assert.equal(brandWords(`foldrun ${"\u0001Pro\u0002"} plan`, CA), "CloudAgent Pro plan");
  // What a session line names (a workspace, a question or run id, a conversation) is data: kept as written (Codex).
  assert.equal(brandWords("`foldrun answer r1 --question \u0001foldrun\u0002` · runs in \u0001foldrun\u0002", CA), "`koder answer r1 --question foldrun` · runs in foldrun");
  for (const [l, n] of src.map((l, i) => [l, i + 1] as const)) if (/sessionWords\(`/.test(l)) assert.doesNotMatch(l.slice(l.indexOf("sessionWords(`")), /\$\{plainText\(/, `commands.mjs:${n}: data in a session line goes through sayData, not plainText`);
});

test("FOL-777: with someone else's koder first and no foldrun, a hint names this copy by its runtime and path, shell-quoted (Codex)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fol777-foreign-"));
  fs.writeFileSync(path.join(dir, "koder"), "#!/bin/sh\necho someone else\n", { mode: 0o755 });
  const { execFileSync } = await import("node:child_process");
  const out = execFileSync(process.execPath, ["--input-type=module", "-e", `import { thisCopyCommand, foldrunNeeded } from ${JSON.stringify(pathToFileURL(path.join(ROOT, "src/koder-path.mjs")).href)}; console.log(JSON.stringify([thisCopyCommand(), foldrunNeeded()]));`], { env: { ...process.env, PATH: [dir, "/usr/bin", "/bin"].join(path.delimiter) }, encoding: "utf8" });
  const [cmd, needed] = JSON.parse(out);
  assert.equal(needed, false);
  assert.ok(cmd.startsWith(process.platform === "win32" ? `& '${process.execPath}' '` : `'${process.execPath}' '`), cmd);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("koder browser never tells a CloudAgent person to type foldrun", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "brand-browser-"));
  const env = { ...process.env, HOME: home, FOLDRUN_HOME: home, KODER_SITE: "https://cloudagent.ir", FOLDRUN_URL: "", CI: "1" };
  for (const args of [["first"], ["first", "window"], ["window"], ["window", "hidden"], ["window", "x"], ["doctor"], ["close"], ["x"], ["--help"]]) {
    const r = spawnSync(process.execPath, [path.join(import.meta.dirname, "..", "bin", "foldrun.mjs"), "browser", ...args], { env, encoding: "utf8" });
    assert.doesNotMatch(r.stdout + r.stderr, /\bfoldrun browser/, args.join(" "));
  }
  const first = spawnSync(process.execPath, [path.join(import.meta.dirname, "..", "bin", "foldrun.mjs"), "browser", "first"], { env, encoding: "utf8" });
  assert.match(first.stdout, /koder browser first chrome \| window \| cloud \| ask/);
  assert.equal(ownWordsCommand("browser", ["mcp"]), false, "an AI app reads that");
  fs.rmSync(home, { recursive: true, force: true });
});

test("koder browser open names the address as it was typed", () => {
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", `
    const { brandStreams, keepStreamLiteral } = await import(${JSON.stringify(new URL("../src/brand-words.mjs", import.meta.url).href)});
    brandStreams(${JSON.stringify(CA)});
    console.log("foldrun browser: on " + keepStreamLiteral("https://docs.foldrun.io"));
  `], { encoding: "utf8" });
  assert.equal(r.stdout, "koder browser: on https://docs.foldrun.io\n", r.stderr);
  assert.match(fs.readFileSync(new URL("../src/browser.mjs", import.meta.url), "utf8"), /is open\$\{arg \? ` on \$\{keepStreamLiteral\(arg\)\}`/);
});
