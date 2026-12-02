// --allowed-hosts (FOL-695): `invoke` / `flow run` hold every step of the run
// to these hosts — sent as the API's allowedHosts; `none` (or "") is [] (no
// host); absent sends nothing.

import test from "node:test";
import assert from "node:assert/strict";
import { serve, at } from "./fake-platform.ts";
import { allowedHostsFlag } from "../src/commands.mjs";

test("allowedHostsFlag: a comma or space list; none or empty is []; bare is refused", () => {
  assert.equal(allowedHostsFlag(undefined), undefined);
  assert.deepEqual(allowedHostsFlag("a.example.com, b.example.com"), ["a.example.com", "b.example.com"]);
  assert.deepEqual(allowedHostsFlag(["a.example.com", "b.example.com c.example.com"]), ["a.example.com", "b.example.com", "c.example.com"]);
  assert.deepEqual(allowedHostsFlag("none"), []);
  assert.deepEqual(allowedHostsFlag(""), []);
  assert.throws(() => allowedHostsFlag(true), /which hosts/);
});

test("invoke --allowed-hosts sends allowedHosts; without it the body has none", async () => {
  const s = await serve({
    "POST /v1/workspaces/rank-desk/flows/weekly/run": () => ({ ok: true, runId: "run-2", steps: 1, test: false }),
  });
  try {
    const r = await at(s.url, "invoke", "weekly", "--to", "rank-desk", "--task", "x", "--allowed-hosts", "preview-42.example.com");
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(JSON.parse(s.seen.at(-1)!.body).allowedHosts, ["preview-42.example.com"]);
    assert.equal((await at(s.url, "invoke", "weekly", "--to", "rank-desk", "--task", "x", "--allowed-hosts", "none")).code, 0);
    assert.deepEqual(JSON.parse(s.seen.at(-1)!.body).allowedHosts, []);
    assert.equal((await at(s.url, "invoke", "weekly", "--to", "rank-desk", "--task", "x")).code, 0);
    assert.equal("allowedHosts" in JSON.parse(s.seen.at(-1)!.body), false);
    const before = s.seen.length;
    const agent = await at(s.url, "agent", "run", "tracker", "--to", "rank-desk", "--task", "x", "--allowed-hosts", "a.example.com");
    assert.notEqual(agent.code, 0, "agent run refuses the flag rather than drop it");
    assert.match(agent.out, /for flow runs/);
    assert.equal(s.seen.length, before, "nothing was sent");
  } finally {
    s.close();
  }
});
