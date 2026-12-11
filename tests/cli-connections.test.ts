// `foldrun workspace connections` and `foldrun account connections`: the In/Out
// doors read from the deployed files (owner, 6 Dec 2026), --in for the ways in.
//
//   node --test tests/cli-connections.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { serve, at } from "./fake-platform.ts";

const project = {
  remotes: [{ name: "checker", card: "https://agents.example.com/.well-known/agent-card.json", origin: "https://agents.example.com", secret: "CHECKER_KEY", agents: ["a"], file: "agents/a/agent.md" }],
  mcpServers: [{ name: "docs", transport: "http", target: "https://mcp.example.com/mcp", authenticated: true, agents: [], file: "tools/docs/tool.md" }],
  apis: [{ name: "crm", kind: "graphql", target: "https://api.crm.test/graphql", methods: ["POST"], authenticated: false, agents: ["a", "b"], file: "agents/a/agent.md" }],
  sites: [{ host: "api.extra.test", from: ["a", "project"] }],
};
const ways = {
  api: "https://api.example.test/v1", openapi: "https://api.example.test/v1/openapi.json", mcp: "https://api.example.test/v1/mcp",
  projects: [
    { project: "desk", socket: "wss://api.example.test/v1/workspaces/desk/socket", webhooks: ["hook"], email: [], a2a: [{ flow: "triage", card: "https://dash.example.test/a2a/acme/desk/flows/triage/.well-known/agent-card.json", published: false }] },
    { project: "ops", socket: "wss://api.example.test/v1/workspaces/ops/socket", webhooks: [], email: ["inbox"], a2a: [] },
  ],
};

test("workspace connections: one GET, each door with what it reaches and who uses it", async () => {
  const s = await serve({ "/v1/workspaces/desk/connections": () => project });
  const r = await at(s.url, "workspace", "connections", "--to", "desk");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(s.seen.map((x) => `${x.method} ${x.url}`), ["GET /v1/workspaces/desk/connections"]);
  assert.match(r.out, /Remote agents \(1\)/);
  assert.match(r.out, /checker\s+https:\/\/agents\.example\.com\/\.well-known\/agent-card\.json\s+secret CHECKER_KEY/);
  assert.match(r.out, /docs\s+http\s+https:\/\/mcp\.example\.com\/mcp\s+sends credentials\s+·\s+no agent yet/);
  assert.match(r.out, /crm\s+graphql\s+https:\/\/api\.crm\.test\/graphql\s+POST\s+·\s+a, b/);
  assert.match(r.out, /api\.extra\.test\s+·\s+a, project/);
});

test("account connections name each project; --json is the document", async () => {
  const team = { remotes: [{ ...project.remotes[0], project: "ops" }], mcpServers: [], apis: [], sites: [] };
  const s = await serve({ "/v1/account/connections": () => team });
  const r = await at(s.url, "account", "connections");
  const j = await at(s.url, "account", "connections", "--json");
  s.close();
  assert.match(r.out, /\[ops\] checker/);
  assert.match(r.out, /MCP servers \(0\)\n\s+none/);
  assert.deepEqual(JSON.parse(j.out.slice(j.out.indexOf("{"))), team);
});

test("--in against a platform from before S1 (names only): every project for the account, one for the workspace", async () => {
  const s = await serve({ "/v1/account/ways-in": () => ways });
  const all = await at(s.url, "account", "connections", "--in");
  const one = await at(s.url, "workspace", "connections", "--to", "ops", "--in");
  s.close();
  assert.match(all.out, /REST API\s+https:\/\/api\.example\.test\/v1/);
  assert.match(all.out, /MCP\s+https:\/\/api\.example\.test\/v1\/mcp/);
  assert.match(all.out, /webhook\s+hook/);
  assert.match(all.out, /a2a\s+triage\s+\S+\s+not published/);
  assert.match(one.out, /email\s+inbox/);
  // Each project's own run socket, against a platform from before S1 too.
  assert.match(one.out, /socket\s+wss:\/\/api\.example\.test\/v1\/workspaces\/ops\/socket/);
  assert.doesNotMatch(one.out, /desk/);
});

test("workspace connections --in for a project not in the answer is an error", async () => {
  const s = await serve({ "/v1/account/ways-in": () => ways });
  const r = await at(s.url, "workspace", "connections", "--to", "nope", "--in");
  s.close();
  assert.equal(r.code, 1);
  assert.match(r.out, /no project nope/);
});

// In/Out S1 (FOL-786): the team's API endpoints, then each project's Flow
// endpoints with the checks at each door; never a token.
const waysS1 = {
  ...ways,
  socket: "wss://api.example.test/v1/workspaces/<project>/socket",
  messages: "https://api.example.test/v1/messages",
  projects: [{
    ...ways.projects[0],
    endpoints: [
      { flow: "hook", door: "webhook", url: "https://api.example.test/v1/hooks/acme/desk/hook", filter: true, signature: "github", hooks: ["check-sender"], startHooks: ["office-hours"] },
      { flow: "ghost", door: "email", url: "https://api.example.test/v1/inbox/acme/desk/ghost", filter: false, signature: null, hooks: [], startHooks: [], startHooksProblem: "no hook named x" },
      { flow: "triage", door: "a2a", url: "https://dash.example.test/a2a/acme/desk/flows/triage/.well-known/agent-card.json", filter: false, signature: null, hooks: [], published: true },
    ],
  }],
};

test("--in: API endpoints, then each project's flow endpoints with their checks", async () => {
  const s = await serve({ "/v1/account/ways-in": () => waysS1 });
  const r = await at(s.url, "account", "connections", "--in");
  s.close();
  assert.match(r.out, /API endpoints/);
  assert.match(r.out, /run socket\s+wss:\/\/api\.example\.test\/v1\/workspaces\/<project>\/socket/);
  assert.match(r.out, /model API\s+https:\/\/api\.example\.test\/v1\/messages\s+\(one model call, never an agent run\)/);
  assert.match(r.out, /desk\s+flow endpoints/);
  assert.match(r.out, /webhook\s+hook\s+https:\/\/api\.example\.test\/v1\/hooks\/acme\/desk\/hook\s+signature github · filter · hook check-sender · start hook office-hours/);
  assert.match(r.out, /email\s+ghost\s+\S+\s+start hooks broken: every start is refused/);
  assert.match(r.out, /a2a\s+triage\s+\S+\s+published/);
  assert.match(r.out, /foldrun flow hook <flow> prints the URL with its token/);
  assert.doesNotMatch(r.out, /token=/);
});

test("Out lists MCP servers, then Remote agents, then APIs & services, as the dashboard does", async () => {
  const s = await serve({ "/v1/workspaces/desk/connections": () => project });
  const r = await at(s.url, "workspace", "connections", "--to", "desk");
  s.close();
  assert.ok(r.out.indexOf("MCP servers") < r.out.indexOf("Remote agents") && r.out.indexOf("Remote agents") < r.out.indexOf("APIs & services"), r.out);
});
