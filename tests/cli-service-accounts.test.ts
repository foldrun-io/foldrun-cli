// `foldrun keys service …` and `keys create --a2a --service` (In/Out S2): a
// project's service accounts, against a fake platform — what each sends and
// what it prints.
//
//   node --test tests/cli-service-accounts.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { serve, at, cli } from "./fake-platform.ts";

const SA = { id: "sa_1", name: "acme", description: null, createdAt: "2026-12-11T00:00:00Z", createdBy: "ana@example.com", disabledAt: null };
const KEY = { id: "k1", prefix: "fr_a2a_abc", label: "acme", flows: ["leads"], maxTasks: 10, createdAt: "2026-12-11T00:00:00Z", issuedBy: "ana@example.com", expiresAt: "2027-03-11T00:00:00Z", lastUsedAt: null, lastIp: null };
const list = (keys = [KEY], legacy: unknown[] = []) => () => ({ serviceAccounts: [{ ...SA, keys }], legacyA2aKeys: legacy });

test("keys service ls --to lists each account with its keys, and the legacy A2A keys apart", async () => {
  const s = await serve({ "/v1/workspaces/desk/service-accounts": list([KEY], [{ ...KEY, id: "k0", label: "old bot", issuedBy: "bo@example.com" }]) });
  const r = await at(s.url, "keys", "service", "ls", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /acme\s+sa_1\s+made by ana@example\.com/);
  assert.match(r.out, /k1\s+fr_a2a_abc…\s+acme\s+leads · issued by ana@example\.com · expires 2027-03-11 · last used never/);
  assert.match(r.out, /A2A keys without a service account/);
  assert.match(r.out, /k0 .*old bot .*by bo@example\.com/);
});

test("keys service add posts { name, description }; disable and rm find the account by name", async () => {
  const s = await serve({
    "POST /v1/workspaces/desk/service-accounts": () => ({ ok: true, serviceAccount: { ...SA, keys: [] } }),
    "/v1/workspaces/desk/service-accounts": list(),
    "PATCH /v1/workspaces/desk/service-accounts/sa_1": () => ({ ok: true, keysRevoked: 1, serviceAccount: SA }),
    "DELETE /v1/workspaces/desk/service-accounts/sa_1": () => ({ ok: true, keysRevoked: 0 }),
  });
  const add = await at(s.url, "keys", "service", "add", "acme", "--to", "desk", "--description", "Acme's agent");
  const dis = await at(s.url, "keys", "service", "disable", "acme", "--to", "desk", "--yes");
  const rm = await at(s.url, "keys", "service", "rm", "sa_1", "--to", "desk", "--yes");
  const writes = s.seen.filter((x) => x.method !== "GET");
  s.close();
  assert.equal(add.code, 0, add.out);
  assert.deepEqual(JSON.parse(writes[0].body), { name: "acme", description: "Acme's agent" });
  assert.match(add.out, /keys create <label> --a2a --to desk --flows <flow,…> --service acme/);
  assert.equal(dis.code, 0, dis.out);
  assert.deepEqual(JSON.parse(writes[1].body), { disabled: true });
  assert.match(dis.out, /acme disabled — 1 key revoked/);
  assert.equal(rm.code, 0, rm.out);
  assert.equal(writes[2].method, "DELETE");
});

test("keys create --a2a --service names the account by id in the mint", async () => {
  const s = await serve({
    "/v1/workspaces/desk/service-accounts": list([]),
    "POST /v1/keys": () => ({ ok: true, key: "fr_a2a_secret", id: "k2", prefix: "fr_a2a_secr", purpose: "a2a", workspace: "desk", flows: ["leads"], maxTasks: 10, role: "viewer", workspaces: ["desk"], expiresAt: "2027-03-11T00:00:00Z" }),
  });
  const r = await at(s.url, "keys", "create", "acme key", "--a2a", "--to", "desk", "--flows", "leads", "--service", "acme");
  const mint = s.seen.find((x) => x.method === "POST")!;
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(JSON.parse(mint.body), { label: "acme key", workspace: "desk", flows: ["leads"], serviceAccount: "sa_1" });
  assert.match(r.out, /belongs to acme, a service account of desk/);
  assert.match(r.out, /Rotate it before 2027-03-11/);
});

test("keys service refuses without --to, and an unknown account by name", async () => {
  const s = await serve({ "/v1/workspaces/desk/service-accounts": list() });
  const noTo = await at(s.url, "keys", "service", "ls");
  const unknown = await at(s.url, "keys", "service", "disable", "nobody", "--to", "desk");
  s.close();
  assert.notEqual(noTo.code, 0);
  assert.match(noTo.out, /which project\?/);
  assert.notEqual(unknown.code, 0);
  assert.match(unknown.out, /no service account "nobody" in desk/);
});

test("keys --help names the service accounts", async () => {
  const k = await cli(["keys", "--help"]);
  assert.match(k.out, /keys service ls --to <ws>/);
  assert.match(k.out, /--service <name>/);
});

test("keys service disable and rm ask first: with no terminal and no --yes nothing is sent", async () => {
  const s = await serve({ "/v1/workspaces/desk/service-accounts": list(), "PATCH /v1/workspaces/desk/service-accounts/sa_1": () => ({ ok: true, keysRevoked: 1 }), "DELETE /v1/workspaces/desk/service-accounts/sa_1": () => ({ ok: true, keysRevoked: 1 }) });
  const dis = await at(s.url, "keys", "service", "disable", "acme", "--to", "desk");
  const rm = await at(s.url, "keys", "service", "rm", "acme", "--to", "desk");
  const writes = s.seen.filter((x) => x.method !== "GET");
  s.close();
  assert.notEqual(dis.code, 0);
  assert.notEqual(rm.code, 0);
  assert.equal(writes.length, 0, "nothing revoked without a yes");
});

test("keys create --service without --a2a is refused before any request (it would mint a person's wider key)", async () => {
  const s = await serve({ "POST /v1/keys": () => ({ ok: true }) });
  const r = await at(s.url, "keys", "create", "partner", "--to", "desk", "--flows", "leads", "--service", "acme");
  s.close();
  assert.notEqual(r.code, 0);
  assert.match(r.out, /--service goes with --a2a/);
  assert.equal(s.seen.length, 0);
});

test("keys create --service refuses --forever and an empty --expires before any request", async () => {
  const s = await serve({ "/v1/workspaces/desk/service-accounts": list(), "POST /v1/keys": () => ({ ok: true }) });
  const a = await at(s.url, "keys", "create", "p", "--a2a", "--to", "desk", "--flows", "leads", "--service", "acme", "--forever");
  const b = await at(s.url, "keys", "create", "p", "--a2a", "--to", "desk", "--flows", "leads", "--service", "acme", "--expires");
  const posts = s.seen.filter((x) => x.method === "POST");
  s.close();
  assert.notEqual(a.code, 0);
  assert.notEqual(b.code, 0);
  assert.equal(posts.length, 0);
});
