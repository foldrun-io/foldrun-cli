// Several customers, one machine.
//
// A profile is one signed-in account on one platform. Two accounts on the
// SAME platform is the case the old file could not hold — it keyed by URL,
// so signing into a second customer quietly replaced the first — and it is
// the case an agency lives in. Driven through the real binary against a
// fake platform, so what is tested is what a person types.
//
//   node --test tests/cli-accounts.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";

const ROOT = path.join(import.meta.dirname, "..");
const CLI = path.join(ROOT, "bin/foldrun.mjs");

/** A platform that answers /v1/me as whichever account the key names. */
function fakePlatform(keys: Record<string, { account: string; email: string; role: string }>) {
  return new Promise<{ url: string; close: () => void }>((resolve) => {
    const server = http.createServer((req, res) => {
      const key = (req.headers.authorization ?? "").replace(/^Bearer /, "");
      const who = keys[key];
      res.setHeader("content-type", "application/json");
      if (!who) {
        res.writeHead(401);
        res.end(JSON.stringify({ error: "no" }));
        return;
      }
      if (req.url?.startsWith("/v1/me")) {
        res.end(JSON.stringify({ account: who.account, role: who.role, workspaces: null, actor: { kind: "user", id: "u", name: who.email, email: who.email } }));
        return;
      }
      res.writeHead(404);
      res.end("{}");
    });
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      resolve({ url: `http://127.0.0.1:${port}`, close: () => server.close() });
    });
  });
}

/**
 * The CLI, as a child, awaited — never spawnSync. The fake platform lives
 * in THIS process, and a synchronous child blocks the event loop that
 * would answer it: the CLI waits for a reply that cannot be sent until the
 * CLI exits. That deadlock is invisible (no output, no error), so it is
 * worth the comment.
 */
function run(home: string, args: string[], extraEnv: Record<string, string> = {}): Promise<{ out: string; code: number }> {
  return new Promise((resolve) => {
    const child = spawn("node", [CLI, ...args], {
      env: { ...process.env, FOLDRUN_HOME: home, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", ...extraEnv },
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => resolve({ out, code: code ?? 1 }));
  });
}

const withHome = async (body: (home: string) => Promise<void>) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  try {
    await body(home);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
};

const creds = (home: string) => JSON.parse(fs.readFileSync(path.join(home, "credentials.json"), "utf8"));

test("two customers on one platform are two accounts, not one replacing the other", async () =>
  withHome(async (home) => {
    const p = await fakePlatform({
      key_acme: { account: "acme", email: "a@acme.test", role: "admin" },
      key_beta: { account: "beta", email: "b@beta.test", role: "editor" },
    });
    try {
      assert.equal((await run(home, ["login", "--url", p.url, "--token", "key_acme"])).code, 0);
      assert.equal((await run(home, ["login", "--url", p.url, "--token", "key_beta"])).code, 0);

      const list = await run(home, ["profiles"]);
      assert.equal(list.code, 0);
      assert.match(list.out, /acme/);
      assert.match(list.out, /beta/);
      assert.equal(Object.keys(creds(home).profiles).length, 2, "the first is not overwritten");

      // The newest login is the one a bare command acts as.
      assert.match((await run(home, ["whoami"])).out, /organization\s+beta/);
      // …and the other is one flag away, without pasting a key.
      assert.match((await run(home, ["whoami", "--profile", "acme"])).out, /organization\s+acme/);
    } finally {
      p.close();
    }
  }));

test("`use` switches which account a bare command acts as, and it sticks", async () =>
  withHome(async (home) => {
    const p = await fakePlatform({
      key_acme: { account: "acme", email: "a@acme.test", role: "admin" },
      key_beta: { account: "beta", email: "b@beta.test", role: "editor" },
    });
    try {
      await run(home, ["login", "--url", p.url, "--token", "key_acme"]);
      await run(home, ["login", "--url", p.url, "--token", "key_beta"]);
      assert.match((await run(home, ["whoami"])).out, /organization\s+beta/);

      const used = await run(home, ["use", "acme"]);
      assert.equal(used.code, 0);
      assert.match(used.out, /now acting as .*acme/);
      assert.match((await run(home, ["whoami"])).out, /organization\s+acme/, "and it survives the next command");
      assert.equal(creds(home).current, "acme");

      const wrong = await run(home, ["use", "nobody"]);
      assert.notEqual(wrong.code, 0);
      assert.match(wrong.out, /no saved profile called "nobody"/);
      assert.match(wrong.out, /acme/, "it says which names exist");
    } finally {
      p.close();
    }
  }));

test("signing out of one customer leaves the others signed in", async () =>
  withHome(async (home) => {
    const p = await fakePlatform({
      key_acme: { account: "acme", email: "a@acme.test", role: "admin" },
      key_beta: { account: "beta", email: "b@beta.test", role: "editor" },
    });
    try {
      await run(home, ["login", "--url", p.url, "--token", "key_acme"]);
      await run(home, ["login", "--url", p.url, "--token", "key_beta"]);
      const out = await run(home, ["logout", "--profile", "acme"]);
      assert.equal(out.code, 0);
      assert.match(out.out, /still signed in as: beta/);
      assert.deepEqual(Object.keys(creds(home).profiles), ["beta"]);
      assert.equal(creds(home).current, "beta");
    } finally {
      p.close();
    }
  }));

test("the same account signed in twice replaces its own profile, it does not multiply", async () =>
  withHome(async (home) => {
    const p = await fakePlatform({
      key_a: { account: "acme", email: "a@acme.test", role: "admin" },
      key_a2: { account: "acme", email: "a@acme.test", role: "admin" },
    });
    try {
      await run(home, ["login", "--url", p.url, "--token", "key_a"]);
      await run(home, ["login", "--url", p.url, "--token", "key_a2"]);
      assert.deepEqual(Object.keys(creds(home).profiles), ["acme"]);
      assert.equal(creds(home).profiles.acme.token, "key_a2", "the newer key wins");
    } finally {
      p.close();
    }
  }));

test("a file written by the old CLI still signs you in, and is migrated on the next write", async () =>
  withHome(async (home) => {
    const p = await fakePlatform({ key_acme: { account: "acme", email: "a@acme.test", role: "admin" } });
    try {
      // The shape before profiles: one entry per URL, `default` naming one.
      fs.writeFileSync(
        path.join(home, "credentials.json"),
        JSON.stringify({ default: p.url, platforms: { [p.url]: { token: "key_acme", email: "a@acme.test", account: "acme", role: "admin" } } }),
      );
      assert.match((await run(home, ["whoami"])).out, /organization\s+acme/, "the old file is read as it was");
      assert.match((await run(home, ["profiles"])).out, /acme/);

      // A write migrates it, and keeps the old map so an older CLI on the
      // same machine is not signed out by the upgrade.
      await run(home, ["use", "acme"]);
      const after = creds(home);
      assert.deepEqual(Object.keys(after.profiles), ["acme"]);
      assert.equal(after.platforms[p.url].token, "key_acme", "the old shape is still written");
      assert.equal(after.default, p.url);
    } finally {
      p.close();
    }
  }));

test("--token and FOLDRUN_TOKEN still beat every stored account", async () =>
  withHome(async (home) => {
    const p = await fakePlatform({
      key_acme: { account: "acme", email: "a@acme.test", role: "admin" },
      key_ci: { account: "beta", email: "ci@beta.test", role: "editor" },
    });
    try {
      await run(home, ["login", "--url", p.url, "--token", "key_acme"]);
      const r = await run(home, ["whoami", "--url", p.url, "--token", "key_ci"]);
      assert.match(r.out, /organization\s+beta/, "a key on the command line is not a stored account");
    } finally {
      p.close();
    }
  }));

test("an unknown profile is refused before anything is called, and names the ones that exist", async () =>
  withHome(async (home) => {
    const p = await fakePlatform({ key_acme: { account: "acme", email: "a@acme.test", role: "admin" } });
    try {
      await run(home, ["login", "--url", p.url, "--token", "key_acme"]);
      const r = await run(home, ["whoami", "--profile", "ghost"]);
      assert.notEqual(r.code, 0);
      assert.match(r.out, /no profile called "ghost"/);
      assert.match(r.out, /acme/);
    } finally {
      p.close();
    }
  }));

test("--url acts as the current account when it is on that URL, not the newest login there", async () =>
  withHome(async (home) => {
    const p = await fakePlatform({
      key_acme: { account: "acme", email: "a@acme.test", role: "admin" },
      key_beta: { account: "beta", email: "b@beta.test", role: "editor" },
    });
    try {
      await run(home, ["login", "--url", p.url, "--token", "key_acme"]);
      await run(home, ["login", "--url", p.url, "--token", "key_beta"]);
      await run(home, ["use", "acme"]);
      const bare = await run(home, ["whoami"]);
      const named = await run(home, ["whoami", "--url", p.url]);
      assert.match(bare.out, /organization\s+acme/);
      assert.match(named.out, /organization\s+acme/, "the same command with --url is the same account");
      assert.match(named.out, /acting as acme {2}acme · admin · a@acme\.test · http/, "and it says so, once");
      assert.equal((named.out.match(/acting as/g) ?? []).length, 1);
    } finally {
      p.close();
    }
  }));

test("--url with several accounts there and none current refuses and lists them; one account there is simply used", async () =>
  withHome(async (home) => {
    const p = await fakePlatform({
      key_acme: { account: "acme", email: "a@acme.test", role: "admin" },
      key_beta: { account: "beta", email: "b@beta.test", role: "editor" },
    });
    const q = await fakePlatform({ key_solo: { account: "solo", email: "s@solo.test", role: "admin" } });
    try {
      await run(home, ["login", "--url", p.url, "--token", "key_acme"]);
      await run(home, ["login", "--url", p.url, "--token", "key_beta"]);
      await run(home, ["login", "--url", q.url, "--token", "key_solo"]);
      // solo is current, on q. Asking for p is ambiguous.
      const r = await run(home, ["whoami", "--url", p.url]);
      assert.notEqual(r.code, 0);
      assert.match(r.out, /2 organizations are signed in to .*\(acme, beta\)/);
      assert.match(r.out, /--profile <name>/, "it says how to pick one");
      // …and --profile picks one.
      assert.match((await run(home, ["whoami", "--url", p.url, "--profile", "beta"])).out, /organization\s+beta/);
      // q has one account: no ambiguity, even when it is not current.
      await run(home, ["use", "acme"]);
      const one = await run(home, ["whoami", "--url", q.url]);
      assert.equal(one.code, 0, one.out);
      assert.match(one.out, /organization\s+solo/);
      assert.match(one.out, /acting as solo/);
    } finally {
      p.close();
      q.close();
    }
  }));

test("a key from --token or FOLDRUN_TOKEN is announced as such, not as a stored account", async () =>
  withHome(async (home) => {
    const p = await fakePlatform({ key_ci: { account: "beta", email: "ci@beta.test", role: "editor" } });
    try {
      assert.match((await run(home, ["whoami", "--url", p.url, "--token", "key_ci"])).out, /acting with --token · http/);
      assert.match((await run(home, ["whoami", "--url", p.url], { FOLDRUN_TOKEN: "key_ci" })).out, /acting with FOLDRUN_TOKEN · http/);
    } finally {
      p.close();
    }
  }));

// Only sign-ins that work are listed (owner, 10 Nov 2026): a key the platform
// refuses, or a platform that does not answer, is left out of `accounts`,
// counted in one line; `--all` shows them; `prune` forgets them.

test("a sign-in whose key no longer works is not listed; --all shows it; prune forgets it", async () =>
  withHome(async (home) => {
    const keys: Record<string, { account: string; email: string; role: string }> = {
      key_acme: { account: "acme", email: "a@acme.test", role: "admin" },
      key_beta: { account: "beta", email: "b@beta.test", role: "editor" },
    };
    const p = await fakePlatform(keys);
    try {
      await run(home, ["login", "--url", p.url, "--token", "key_beta"]);
      await run(home, ["login", "--url", p.url, "--token", "key_acme"]); // acme is active
      delete keys.key_beta; // beta's key is revoked on the platform

      const list = await run(home, ["profiles"]);
      assert.equal(list.code, 0, list.out);
      assert.match(list.out, /acme/);
      assert.doesNotMatch(list.out, /\bbeta\b/, "a sign-in that fails is not printed");
      assert.match(list.out, /1 more saved sign-in not shown \(1 no longer works\)/);

      const all = await run(home, ["profiles", "--all"]);
      assert.match(all.out, /beta.*sign-in no longer works/);

      const kept = await run(home, ["profiles", "prune"], {}); // no terminal, no --yes: nothing removed
      assert.notEqual(kept.code, 0);
      assert.ok(creds(home).profiles.beta ?? Object.values(creds(home).profiles).some((x: any) => x.account === "beta"), "kept without --yes");

      const pruned = await run(home, ["profiles", "prune", "--yes"]);
      assert.equal(pruned.code, 0, pruned.out);
      const left = Object.values(creds(home).profiles) as { account: string }[];
      assert.deepEqual(left.map((x) => x.account), ["acme"]);
    } finally {
      p.close();
    }
  }));

test("the active sign-in is shown even when it fails, and says so", async () =>
  withHome(async (home) => {
    const keys: Record<string, { account: string; email: string; role: string }> = { key_acme: { account: "acme", email: "a@acme.test", role: "admin" } };
    const p = await fakePlatform(keys);
    try {
      await run(home, ["login", "--url", p.url, "--token", "key_acme"]);
      delete keys.key_acme;
      const list = await run(home, ["profiles"]);
      assert.match(list.out, /acme.*sign-in no longer works/);
      assert.match(list.out, /the active one, acme, does not work/);
    } finally {
      p.close();
    }
  }));

test("a platform that does not answer: not listed, counted apart, pruned only with --unreachable", async () =>
  withHome(async (home) => {
    const live = await fakePlatform({ key_acme: { account: "acme", email: "a@acme.test", role: "admin" } });
    const gone = await fakePlatform({ key_old: { account: "old", email: "o@old.test", role: "admin" } });
    try {
      await run(home, ["login", "--url", gone.url, "--token", "key_old"]);
      await run(home, ["login", "--url", live.url, "--token", "key_acme"]);
      gone.close();
      const list = await run(home, ["profiles"]);
      assert.doesNotMatch(list.out, /\bold\b/);
      assert.match(list.out, /1 did not answer/);
      const kept = await run(home, ["profiles", "prune", "--yes"]);
      assert.match(kept.out, /nothing to remove/);
      assert.equal(Object.keys(creds(home).profiles).length, 2);
      const pruned = await run(home, ["profiles", "prune", "--unreachable", "--yes"]);
      assert.equal(pruned.code, 0, pruned.out);
      assert.equal(Object.keys(creds(home).profiles).length, 1);
    } finally {
      live.close();
    }
  }));
