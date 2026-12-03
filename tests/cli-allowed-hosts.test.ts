// --allowed-hosts (FOL-695): `invoke` / `flow run` hold every step of the run
// to these hosts — sent as the API's allowedHosts; `none` (or "") is [] (no
// host); absent sends nothing. `agent run --allowed-hosts` too (FOL-703); both
// ask the platform's OpenAPI first, so an older platform never starts it unheld.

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

// The platform's OpenAPI document, as one that takes allowedHosts on a start (or not) lists it.
const FLOW = "/v1/workspaces/{workspace}/flows/{flow}/run";
const AGENT = "/v1/workspaces/{workspace}/agents/{agent}/run";
const openapi = (routes: string[]) => () => ({
  paths: Object.fromEntries([FLOW, AGENT].map((r) => [r, { post: { requestBody: { content: { "application/json": { schema: { type: "object", properties: { task: { type: "string" }, ...(routes.includes(r) ? { allowedHosts: { type: "array" } } : {}) } } } } } } }])),
});

test("invoke --allowed-hosts sends allowedHosts; without it the body has none", async () => {
  const s = await serve({
    "/v1/openapi.json": openapi([FLOW]),
    "POST /v1/workspaces/rank-desk/flows/weekly/run": (body: string) => ({ ok: true, runId: "run-2", steps: 1, test: false, ...(JSON.parse(body).allowedHosts ? { allowedHosts: JSON.parse(body).allowedHosts } : {}) }),
  });
  try {
    const r = await at(s.url, "invoke", "weekly", "--to", "rank-desk", "--task", "x", "--allowed-hosts", "preview-42.example.com");
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(JSON.parse(s.seen.at(-1)!.body).allowedHosts, ["preview-42.example.com"]);
    assert.equal((await at(s.url, "invoke", "weekly", "--to", "rank-desk", "--task", "x", "--allowed-hosts", "none")).code, 0);
    assert.deepEqual(JSON.parse(s.seen.at(-1)!.body).allowedHosts, []);
    assert.equal((await at(s.url, "invoke", "weekly", "--to", "rank-desk", "--task", "x")).code, 0);
    assert.equal("allowedHosts" in JSON.parse(s.seen.at(-1)!.body), false);
  } finally {
    s.close();
  }
});

test("agent run --allowed-hosts sends allowedHosts (FOL-703); without it the body has none", async () => {
  const s = await serve({
    "/v1/openapi.json": openapi([FLOW, AGENT]),
    "POST /v1/workspaces/rank-desk/agents/tracker/run": (body: string) => ({ ok: true, runId: "run-4", test: false, ...(JSON.parse(body).allowedHosts ? { allowedHosts: JSON.parse(body).allowedHosts } : {}) }),
  });
  try {
    const r = await at(s.url, "agent", "run", "tracker", "--to", "rank-desk", "--task", "x", "--allowed-hosts", "a.example.com,b.example.com");
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(JSON.parse(s.seen.at(-1)!.body).allowedHosts, ["a.example.com", "b.example.com"]);
    assert.equal((await at(s.url, "agent", "run", "tracker", "--to", "rank-desk", "--task", "x", "--allowed-hosts", "none")).code, 0);
    assert.deepEqual(JSON.parse(s.seen.at(-1)!.body).allowedHosts, []);
    assert.equal((await at(s.url, "agent", "run", "tracker", "--to", "rank-desk", "--task", "x")).code, 0);
    assert.equal("allowedHosts" in JSON.parse(s.seen.at(-1)!.body), false);
  } finally {
    s.close();
  }
});

test("a platform that does not list allowedHosts on the start is asked first, and nothing starts (FOL-703)", async () => {
  for (const doc of [openapi([]), () => ({})]) {
    const s = await serve({
      "/v1/openapi.json": doc,
      "POST /v1/workspaces/rank-desk/flows/weekly/run": () => ({ ok: true, runId: "run-5", steps: 1, test: false }),
      "POST /v1/workspaces/rank-desk/agents/tracker/run": () => ({ ok: true, runId: "run-6", test: false }),
    });
    try {
      for (const args of [["invoke", "weekly"], ["agent", "run", "tracker"]]) {
        const r = await at(s.url, ...args, "--to", "rank-desk", "--task", "x", "--allowed-hosts", "a.example.com");
        assert.notEqual(r.code, 0, args.join(" "));
        assert.match(r.out, /does not hold this run to its own hosts .* nothing was started/);
      }
      assert.ok(!s.seen.some((x) => x.method === "POST"), "no start was sent");
      assert.equal((await at(s.url, "agent", "run", "tracker", "--to", "rank-desk", "--task", "x")).code, 0, "without the flag it starts as before");
    } finally {
      s.close();
    }
  }
});

test("a start answered without allowedHosts (an older API copy took it) is stopped, and the command fails (FOL-703, Codex r1)", async () => {
  const s = await serve({
    "/v1/openapi.json": openapi([FLOW, AGENT]),
    "POST /v1/workspaces/rank-desk/flows/weekly/run": () => ({ ok: true, runId: "run-7", steps: 1, test: false }),
    "POST /v1/workspaces/rank-desk/agents/tracker/run": () => ({ ok: true, runId: "run-8", test: false }),
    "POST /v1/workspaces/rank-desk/runs/run-7/stop": () => ({ ok: true }),
    "POST /v1/workspaces/rank-desk/runs/run-8/stop": () => ({ ok: true }),
  });
  try {
    for (const [args, id] of [[["invoke", "weekly"], "run-7"], [["agent", "run", "tracker"], "run-8"]] as const) {
      const r = await at(s.url, ...args, "--to", "rank-desk", "--task", "x", "--allowed-hosts", "a.example.com");
      assert.notEqual(r.code, 0, args.join(" "));
      assert.match(r.out, new RegExp(`started ${id} without holding it .* it was stopped`));
      assert.ok(s.seen.some((x) => x.method === "POST" && x.url === `/v1/workspaces/rank-desk/runs/${id}/stop`), `${id} was stopped`);
    }
  } finally {
    s.close();
  }
});

test("an answer naming another list is refused and stopped; a held --wait start is not waited on in the start itself (FOL-703, Codex r2)", async () => {
  const s = await serve({
    "/v1/openapi.json": openapi([FLOW, AGENT]),
    "POST /v1/workspaces/rank-desk/agents/tracker/run": (body: string) => ({ ok: true, runId: "run-9", test: false, allowedHosts: JSON.parse(body).allowedHosts.length ? JSON.parse(body).allowedHosts : ["wide.example.com"] }),
    "POST /v1/workspaces/rank-desk/runs/run-9/stop": () => ({ ok: true }),
    "/v1/workspaces/rank-desk/runs/run-9": () => ({ id: "run-9", runId: "run-9", status: "completed", flow: "adhoc:tracker", steps: [], allowedHosts: ["a.example.com"] }),
  });
  try {
    const wider = await at(s.url, "agent", "run", "tracker", "--to", "rank-desk", "--task", "x", "--allowed-hosts", "none");
    assert.notEqual(wider.code, 0);
    assert.match(wider.out, /names \[wide\.example\.com\]/);
    assert.ok(s.seen.some((x) => x.url === "/v1/workspaces/rank-desk/runs/run-9/stop"));
    await at(s.url, "agent", "run", "tracker", "--to", "rank-desk", "--task", "x", "--allowed-hosts", "A.example.com.", "--wait");
    const start = s.seen.filter((x) => x.method === "POST" && x.url === "/v1/workspaces/rank-desk/agents/tracker/run").at(-1)!;
    assert.equal(start.query.get("wait"), null, "the start itself is not waited on");
    assert.ok(s.seen.some((x) => x.method === "GET" && x.url === "/v1/workspaces/rank-desk/runs/run-9" && x.query.get("wait") === "true"), "the run is followed after the check");
  } finally {
    s.close();
  }
});
