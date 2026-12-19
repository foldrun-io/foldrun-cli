import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const CLI = path.resolve(import.meta.dirname, "../bin/foldrun.mjs");

function run(t: TestContext, args: string[], env: NodeJS.ProcessEnv = {}, preload?: string) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-command-output-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const imports: string[] = [];
  if (preload) {
    const file = path.join(home, "fetch.mjs");
    fs.writeFileSync(file, preload);
    imports.push("--import", file);
  }
  return spawnSync(process.env.KODER_RUNTIME || process.execPath, [...imports, CLI, ...args], {
    cwd: home,
    encoding: "utf8",
    env: { ...process.env, FOLDRUN_NO_AUTO_UPDATE: "1", FOLDRUN_HOME: home, KODER_HOME: undefined, KODER_SITE: "", NO_COLOR: "1", ...env },
  });
}

test("whoami aligns the values of all labeled rows", t => {
  const preload = `
    import { saveCredential } from ${JSON.stringify(pathToFileURL(path.resolve(import.meta.dirname, "../src/credentials.mjs")).href)};
    saveCredential("https://api.example.test", { token: "test-key", account: "acme", app: "https://dash.example.test" });
    globalThis.fetch = async (target) => {
      const url = new URL(target);
      if (url.pathname === "/v1/version") return Response.json({});
      if (url.pathname === "/v1/me") return Response.json({
        organization: "acme",
        role: "admin",
        workspaces: null,
        actor: { kind: "user", email: "a@acme.test" },
        notice: { message: "Read this" },
      });
      throw new Error("Unexpected request " + url);
    };
  `;
  const r = run(t, ["whoami", "--profile", "acme"], { FOLDRUN_TOKEN: "", KODER_TOKEN: "" }, preload);
  assert.equal(r.status, 0, r.stderr);
  const rows = [...r.stdout.matchAll(/^  (platform|dashboard|organization|role|projects|notice)( +)\S/gm)];
  assert.deepEqual(rows.map(m => m[1]), ["platform", "dashboard", "organization", "role", "projects", "notice"]);
  assert.deepEqual([...new Set(rows.map(m => m[1].length + m[2].length))], ["organization".length + 2]);
});

test("the unknown platform command hints name the invoked entry, regardless of brand", t => {
  // Bare words at koder's launcher can be project folders. Set the entry
  // marker on the shared platform dispatcher to exercise its unknown verb.
  for (const [entry, site] of [["foldrun", "cloudagent.ir"], ["koder", "foldrun.io"]]) {
    const r = run(t, ["not-a-platform-verb"], { FOLDRUN_ENTRY: entry, KODER_SITE: site });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.ok(r.stderr.includes(`unknown command "not-a-platform-verb" — try \`${entry} --help\``), r.stderr);
  }
});

test("source rm still sends the JSON body used by older servers", t => {
  const preload = `
    import assert from "node:assert/strict";
    globalThis.fetch = async (target, init) => {
      const url = new URL(target);
      if (url.pathname === "/v1/version") return Response.json({});
      assert.equal(url.pathname + url.search, "/v1/projects/desk/source");
      assert.equal(init.method, "DELETE");
      assert.deepEqual(JSON.parse(init.body), { path: "knowledge/test.md" });
      return Response.json({ ok: true });
    };
  `;
  const r = run(t, ["source", "rm", "knowledge/test.md", "--to", "desk", "--yes", "--url", "https://api.example.test", "--token", "test-key"], {}, preload);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /removed knowledge\/test\.md/);
});

test("organization limits shows Fable coverage only when a plan is relevant", t => {
  for (const sold of [false, true]) {
    const limit = { name: "fable_models", kind: "switch", allowed: false, used: null };
    const view = { on: true, plan: "wallet", plans: { wallet: {}, max: {} },
      limits: [limit], forSale: sold ? ["max"] : [] };
    const r = run(t, ["organization", "limits", "--url", "https://api.example.test", "--token", "test-key"], {},
      `globalThis.fetch = async () => Response.json(${JSON.stringify(view)});`);
    assert.equal(r.status, 0, r.stderr);
    if (sold) assert.match(r.stdout, /Fable subscription coverage/);
    else assert.doesNotMatch(r.stdout, /Fable|Starter|Pro|Max|billing plans/);
  }
});
