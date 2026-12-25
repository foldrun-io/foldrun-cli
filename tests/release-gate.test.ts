import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { gate, runsNeeded } from "../scripts/release-gate.mjs";

const answers = (version: string) => (async () => new Response(JSON.stringify({ version }))) as unknown as typeof fetch;
const one = { needed: "v2026.12.25.2", urls: ["https://api.example.com"], tries: 1 };

test("a version is compared number by number", () => {
  assert.equal(runsNeeded("v2026.12.25.2", "v2026.12.25.2"), true);
  assert.equal(runsNeeded("v2026.12.25.10", "v2026.12.25.2"), true);
  assert.equal(runsNeeded("v2027.01.02.1", "v2026.12.25.2"), true);
  assert.equal(runsNeeded("v2026.12.23.4", "v2026.12.25.2"), false);
  assert.equal(runsNeeded("", "v2026.12.25.2"), null);
});

test("the CLI is published only when production runs the platform it needs", async () => {
  assert.equal((await gate({ ...one, get: answers("v2026.12.25.3") })).code, 0);
  assert.equal((await gate({ ...one, get: answers("v2026.12.23.4") })).code, 3);
});

test("no answer, a refusal or an unreadable version is a hold, never a publish", async () => {
  assert.equal((await gate({ ...one, get: (async () => { throw new Error("down"); }) as unknown as typeof fetch })).code, 3);
  assert.equal((await gate({ ...one, get: (async () => new Response("{}", { status: 503 })) as unknown as typeof fetch })).code, 3);
  assert.equal((await gate({ ...one, get: answers("dev") })).code, 3);
});

test("a needed version nobody can read stops the run", async () => {
  assert.equal((await gate({ ...one, needed: "soon", get: answers("v2026.12.25.3") })).code, 1);
});

test("the workflow asks before it publishes, and the file names a version", () => {
  const yml = fs.readFileSync(new URL("../.github/workflows/release.yml", import.meta.url), "utf8");
  const asked = yml.indexOf("node scripts/release-gate.mjs)");
  assert.ok(asked > 0 && asked < yml.indexOf('echo "go=true"') && asked < yml.indexOf("npm publish"));
  const needs = JSON.parse(fs.readFileSync(new URL("../.github/needs-platform.json", import.meta.url), "utf8"));
  assert.notEqual(runsNeeded(needs.platform, needs.platform), null);
});
