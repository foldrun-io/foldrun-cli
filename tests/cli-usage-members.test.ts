// `foldrun usage members` (FOL-596): spend per member, from GET /v1/organization/usage/members.
//   node --test tests/cli-usage-members.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { serve, at } from "./fake-platform.ts";
import { run as runCommand } from "../src/commands.mjs";

const BODY = {
  period: { from: "2026-12-01", to: "2026-12-01" }, scope: "organization",
  members: [
    { member: "u1", email: "a@x.io", usd: 2.5, coveredUsd: 2, walletUsd: 0.5, lines: 2 },
    { member: null, email: null, usd: 3, coveredUsd: 0, walletUsd: 3, lines: 1 },
  ],
};

test("usage members: each member's spend, the unattributed line apart, the period passed on", async () => {
  const s = await serve({ "/v1/organization/usage/members": () => BODY });
  const r = await at(s.url, "usage", "members", "--from", "2026-12-01", "--until", "2026-12-01");
  s.close();
  assert.equal(r.code, 0, r.out);
  assert.match(String(s.seen[0].query), /2026-12-01.*2026-12-01/);
  assert.match(r.out, /a@x\.io +\$2\.50 +plan \$2\.00 · wallet \$0\.50/);
  assert.match(r.out, /unattributed +\$3\.00/);
});

test("usage members labels an older platform's team scope as the whole organization", async (t) => {
  t.mock.method(globalThis, "fetch", async (input: URL | string) => {
    switch (new URL(input).pathname) {
      case "/v1/organization/usage/members": return Response.json({ error: "no route" }, { status: 404 });
      case "/v1/version": return Response.json({ api: "2026-12-23" });
      case "/v1/team/usage/members": return Response.json({ ...BODY, scope: "team" });
      default: assert.fail(`unexpected request to ${input}`);
    }
  });
  const lines: string[] = [];
  t.mock.method(console, "log", (...parts: string[]) => lines.push(parts.join(" ")));
  assert.equal(await runCommand("usage", ["members"], { url: "https://old-members.example.test", token: "fixture" }, process.cwd(), null), 0);
  assert.match(lines.join("\n"), /the whole organization/);
  assert.match(lines.join("\n"), /a@x\.io/);
});
