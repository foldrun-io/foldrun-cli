import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { at, cli, raw, serve } from "./fake-platform.ts";

const command = ["project", "move", "--project", "desk", "--to-organization", "acme"];
const destinations = { organizations: [{ id: "acme", name: "Acme" }] };
const report = {
  impact: [{ kind: "source", disposition: "moves", count: 2 }],
  blockers: [],
  capacity: {
    projects: { used: 0, limit: 3, fits: true, nameAvailable: true },
    storage: { usedBytes: 0, incomingBytes: 5, projectedBytes: 5, includedBytes: 10, withinAllowance: true },
  },
};

test("project move help and the preview-only refusal work offline", async () => {
  const help = await cli(["project", "move", "--help"]);
  assert.equal(help.code, 0, help.out);
  assert.match(help.out, /project move --project <name> --to-organization <id> --preview/);
  const send = await cli(command);
  assert.equal(send.code, 1, send.out);
  assert.match(send.out, /Sending project move offers is not available yet/);
  const missing = await cli(["project", "move", "--project", "--to-organization", "acme", "--preview"]);
  assert.equal(missing.code, 1, missing.out);
  assert.match(missing.out, /Usage: foldrun project move/);
  assert.doesNotMatch(missing.out, /TypeError|node:internal/);
});

test("project move resolves a current target and previews from a checkout with conflicting layouts", async (t) => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-move-layout-"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  fs.mkdirSync(path.join(cwd, "projects"));
  fs.mkdirSync(path.join(cwd, "workspaces"));
  const fake = await serve({
    "GET /v1/projects/desk/move/targets": () => destinations,
    "POST /v1/projects/desk/move": () => report,
  });
  t.after(fake.close);
  const result = await cli([...command, "--preview", "--json", "--url", fake.url, "--token", "k"], { cwd });
  assert.equal(result.code, 0, result.out);
  assert.deepEqual(JSON.parse(result.stdout), report);
  assert.match(result.stderr, /acting with --token/);
  assert.deepEqual(fake.seen.map(({ method, url }) => [method, url]), [
    ["GET", "/v1/projects/desk/move/targets"], ["POST", "/v1/projects/desk/move"],
  ]);
  assert.equal(fake.seen[0].query.get("q"), "acme");
  assert.deepEqual(JSON.parse(fake.seen[1].body), { to: { organizationId: "acme" }, preview: true });
});

test("project move fails cleanly on invalid successful HTTP responses", async (t) => {
  const login = raw("<title>Sign in</title>", "text/html");
  let targetsResponse: unknown = login;
  let previewResponse: unknown = login;
  const fake = await serve({
    "GET /v1/projects/desk/move/targets": () => targetsResponse,
    "POST /v1/projects/desk/move": () => previewResponse,
  });
  t.after(fake.close);
  for (const [targets, preview, expected] of [
    [login, report, "destinations"],
    [{ organizations: [null] }, report, "destinations"],
    [destinations, login, "preview"],
    [destinations, { ...report, capacity: {} }, "preview"],
  ] as const) {
    targetsResponse = targets;
    previewResponse = preview;
    const result = await at(fake.url, ...command, "--preview", "--json");
    assert.equal(result.code, 1, result.out);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, new RegExp(`Unexpected platform response for project move ${expected}`));
  }
});

test("project move keeps the source profile when the current profile changes after lookup", async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-move-cli-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const credentials = (current: string) => fs.writeFileSync(path.join(home, "credentials.json"), JSON.stringify({
    current,
    profiles: {
      source: { url: fake.url, token: "original-key", account: "source", email: "member@example.test", renews: false },
      other: { url: fake.url, token: "other-key", account: "other", email: "member@example.test", renews: false },
    },
  }), { mode: 0o600 });
  const fake = await serve({
    "GET /v1/projects/desk/move/targets": () => {
      credentials("other");
      return destinations;
    },
    "POST /v1/projects/desk/move": () => report,
  });
  t.after(fake.close);
  credentials("source");
  const result = await cli([...command, "--preview", "--json"], { env: { FOLDRUN_HOME: home } });
  assert.equal(result.code, 0, result.out);
  assert.deepEqual(fake.seen.filter((req) => req.url.includes("/move")).map((req) => req.headers.authorization),
    ["Bearer original-key", "Bearer original-key"]);
});
