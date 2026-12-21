import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("one assistant schema covers model selection and startup timeout", () => {
  const rows = readFileSync("docs/api.md", "utf8").split("\n").filter(line => line.startsWith("| `/v1/projects/<ws>/assistant` |"));
  assert.equal(rows.length, 1);
  assert.match(rows[0], /model\?.*10 minutes.*503/);
});

import { serve } from "./fake-platform.ts";
import { platformCallCosts, modelRows } from "../src/commands.mjs";

test("picker and prices distinguish wallet routes", () => {
  const m = { id: "anthropic/claude-x", model: "claude-x", provider: "anthropic", providerTitle: "Anthropic",
    inputPerMTok: 1, outputPerMTok: 2, available: true, covered: false };
  const note = (walletSupply?: string) => modelRows(m.id, { catalog: [{ ...m, walletSupply }], tiers: {} })
    .choices.find(row => row.v === m.id)?.note;
  assert.equal(note("login-pool-then-bedrock"), "Anthropic · gateway first, then Amazon Bedrock");
  assert.equal(note("bedrock"), "Anthropic · Amazon Bedrock");
  assert.equal(note("login-pool"), "Anthropic · gateway (no Amazon Bedrock fallback yet)");
  assert.equal(note(), "Anthropic");
});

test("session rows inherit settled payers from the platform", async () => {
  const s = await serve({ "GET /v1/organization/usage/calls": () => ({
    calls: ["subscription", "wallet"].map(payer => ({ payer, model: "claude-x", status: "closed", listUsd: 1, chargedUsd: 1.2 })),
  }) });
  try {
    const row = { kind: "local" as const, turn: 1, calls: 2, read: 10, cacheRead: 0, cacheWrite: 0, output: 1, paidBy: "estimate", at: "today" };
    await platformCallCosts({ url: s.url, flags: { token: "k" }, modelRelay: { takeCallIds: () => ["a", "b"] } }, [row]);
    assert.equal(row.paidBy, "subscription + wallet");
  } finally { s.close(); }
});
