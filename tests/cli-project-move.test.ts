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

function mockMoveFetch(script: string) {
  return { NODE_OPTIONS: `--import=data:text/javascript;base64,${Buffer.from(script).toString("base64")}` };
}
const mockMovePlatform = ["--url", "https://mock.example.test", "--token", "k"];
const nodePreload = { skip: /^bun/.test(path.basename(process.env.KODER_RUNTIME || process.execPath)) && "Bun does not load NODE_OPTIONS" };

test("project move help and malformed input work offline", async () => {
  const help = await cli(["project", "move", "--help"]);
  assert.equal(help.code, 0, help.out);
  assert.match(help.out, /project move --project <name> --to-organization <id> --preview/);
  assert.match(help.out, /project move status <id>/);
  const send = await cli([...command, "--owner-email", "owner@example.test"]);
  assert.equal(send.code, 1, send.out);
  assert.match(send.out, /Usage: foldrun project move/);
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

test("malformed preview flags never send a project move offer", nodePreload, async () => {
  const env = mockMoveFetch(`globalThis.fetch = async () => { throw new Error("Unexpected platform request"); };`);
  for (const flags of [["--preview=true"], ["--preview=false"], ["--preveiw"], ["--preview", "true"]]) {
    const result = await cli([...command, ...flags, ...mockMovePlatform], { env });
    assert.equal(result.code, 1, result.out);
    assert.match(result.out, /Usage: foldrun project move|Nothing was run/);
  }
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


test("project move sends a destination without lookup and reads its receipt", async (t) => {
  const receipt = { id: "pm_abcdef0123456789abcdef0123456789", status: "requested", expiresAt: "2027-01-04T12:00:00Z" };
  const detail = { ...receipt, project: "desk", status: "accepted" };
  const fake = await serve({
    "POST /v1/projects/desk/move": () => receipt,
    [`GET /v1/organization/project-moves/${receipt.id}`]: () => detail,
  });
  t.after(fake.close);
  const send = await at(fake.url, ...command, "--json");
  assert.equal(send.code, 0, send.out);
  assert.deepEqual(JSON.parse(send.stdout), receipt);
  const email = await at(fake.url, "project", "move", "--project", "desk", "--owner-email", "owner@example.test", "--json");
  assert.equal(email.code, 0, email.out);
  const status = await at(fake.url, "project", "move", "status", receipt.id, "--json");
  assert.equal(status.code, 0, status.out);
  assert.deepEqual(JSON.parse(status.stdout), detail);
  const calls = fake.seen.filter((req) => req.url.includes("/move") || req.url.includes("/project-moves"));
  assert.equal(calls.length, 3);
  assert.deepEqual(JSON.parse(calls[0].body), { to: { organizationId: "acme" } });
  assert.deepEqual(JSON.parse(calls[1].body), { to: { ownerEmail: "owner@example.test" } });
  for (const call of calls.slice(0, 2)) assert.ok(call.headers["idempotency-key"]);
});

test("project move only shows expiry in text while a decision is pending", nodePreload, async () => {
  const id = "pm_abcdef0123456789abcdef0123456789";
  const expiresAt = "2027-01-04T12:00:00Z";
  const readReceipt = (status: string, ...flags: string[]) => cli(
    ["project", "move", "status", id, ...flags, ...mockMovePlatform],
    { env: mockMoveFetch(`globalThis.fetch = async () => Response.json(${JSON.stringify({ id, project: "desk", status, expiresAt, ...(status === "moved" ? { targetProject: "new-desk", checklist: ["secrets", "schedules", "notifications", "connections"] } : {}) })});`) },
  );
  for (const status of ["requested", "awaiting_name_confirmation", "accepted", "moving", "moved", "failed", "declined", "cancelled", "expired"]) {
    const result = await readReceipt(status);
    assert.equal(result.code, 0, result.out);
    assert.equal(result.stdout.includes(`Offer expires: ${expiresAt}`), ["requested", "awaiting_name_confirmation"].includes(status), status);
  }
  const complete = await readReceipt("moved");
  assert.match(complete.stdout, /Destination project: new-desk/);
  assert.match(complete.stdout, /Verify secrets/);
  assert.match(complete.stdout, /Reconnect integrations/);
  const json = await readReceipt("moved", "--json");
  assert.deepEqual(JSON.parse(json.stdout).checklist, ["secrets", "schedules", "notifications", "connections"]);
  assert.equal(json.code, 0, json.out);
  assert.equal(JSON.parse(json.stdout).expiresAt, expiresAt);
});
