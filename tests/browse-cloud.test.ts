// The web in the cloud (FOL-383 default, FOL-267): the web tool's browse through the gateway's POST /v1/browse.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cloudBrowse, cloudBrowseBlock, cloudBrowseBody } from "../src/browse-cloud.mjs";

const res = (status: number, body: unknown) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

test("cloudBrowseBlock: the site locks are kept, other settings named, a vendor refused", () => {
  assert.deepEqual(cloudBrowseBlock({ settings: { allowed_domains: ["*.example.com"], deny: ["eval", "Fill"], stealth: true } }), { allowed: ["*.example.com"], deny: ["eval", "fill"], notes: ["stealth: not applied by the cloud browse door"] });
  const block = cloudBrowseBlock({ settings: { engine: "chrome", version: "beta" } });
  assert.ok("notes" in block);
  assert.deepEqual(cloudBrowseBody({ action: "browse", url: "https://a" }, block), { body: { url: "https://a", mode: "markdown", engine: "chrome", version: "beta" } });
  assert.match((cloudBrowseBlock({ settings: { allowed_domains: ["example.com"] } }) as any).problem, /names example\.com alone[\s\S]*\*\.example\.com/, "an exact host is never widened to its sub-domains");
  assert.match((cloudBrowseBlock({ settings: {}, rest: "steel" }) as any).problem, /vendor/);
  assert.match((cloudBrowseBlock({ error: "bad" }) as any).problem, /bad/);
  assert.match((cloudBrowseBlock({ settings: { environment: { screen: "390x844", touch: true } } }) as any).problem, /sets screen, touch, which the cloud browse door does not take/);
  assert.match((cloudBrowseBlock({ settings: { engine: "edge" } }) as any).problem, /Microsoft Edge/);
});

test("a supported call overrides an unsupported default while keeping both locks", () => {
  const block = cloudBrowseBlock({ settings: { engine: "firefox", allowed_domains: ["*.example.com"], deny: ["click"] } });
  assert.ok("notes" in block);
  const call = { action: "browse", url: "https://a.example.com" };
  assert.ok("problem" in cloudBrowseBody(call, block));
  assert.deepEqual(cloudBrowseBody({ ...call, browser: "chrome" }, block), {
    body: { url: call.url, mode: "markdown", engine: "chrome", allowed_domains: ["*.example.com"] },
  });
  const denied = cloudBrowseBody({ ...call, engine: "chromium", steps: [{ click: "#go" }] }, block);
  assert.ok("problem" in denied && /deny holds click/.test(denied.problem));
});

test("cloudBrowseBody: browse only, http(s), known keys, at most 5 steps; locks go with every call", () => {
  assert.deepEqual(cloudBrowseBody({ action: "browse", url: "https://a.example/x", steps: [{ click: "#go" }] }, { allowed: ["*.a.example"] }), {
    body: { url: "https://a.example/x", mode: "markdown", steps: [{ click: "#go" }], allowed_domains: ["*.a.example"] },
  });
  assert.match((cloudBrowseBody({ action: "browse", url: "https://a", steps: [{ fill: "#q", text: "x" }] }, { deny: ["fill"] }) as any).problem, /deny holds fill/, "a denied action is not run");
  assert.match((cloudBrowseBody({ action: "browse", url: "https://a", mode: "screenshot" }, { deny: ["screenshot"] }) as any).problem, /may not take one/);
  assert.match((cloudBrowseBody({ action: "search", url: "https://a" }, {}) as any).problem, /browses/);
  assert.match((cloudBrowseBody({ action: "browse", url: "file:///etc/passwd" }, {}) as any).problem, /http/);
  assert.match((cloudBrowseBody({ action: "browse", url: "https://a", live: true }, {}) as any).problem, /does not take live/);
  assert.match((cloudBrowseBody({ action: "browse", url: "https://a", steps: Array(6).fill({ click: "x" }) }, {}) as any).problem, /at most 5/);
});

test("cloudBrowse: the key, an Idempotency-Key per call, the page back; a screenshot saved; never retried", async () => {
  const shots = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-shots-"));
  const seen: any[] = [];
  const ok = async (url: any, init: any) => {
    seen.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
    return init.body.includes("screenshot") ? res(200, { url: "https://a.example/", browser: { engine: "chromium", version: "153", fallbackReason: "missing" }, screenshot: { media_type: "image/png", data: Buffer.from("PNG!").toString("base64") } }) : res(200, { url: "https://a.example/", text: "# Hello" });
  };
  try {
    const page = await cloudBrowse({ gatewayUrl: "https://gw.example/", key: "k1", shotsDir: shots, fetchImpl: ok as any }, { url: "https://a.example/", mode: "markdown" });
    assert.deepEqual(page, { text: "https://a.example/\n\n# Hello", isError: false });
    assert.equal(seen[0].url, "https://gw.example/v1/browse");
    assert.equal(seen[0].headers["x-api-key"], "k1");
    const shot = await cloudBrowse({ gatewayUrl: "https://gw.example", key: "k1", shotsDir: shots, fetchImpl: ok as any }, { url: "https://a.example/", mode: "screenshot" });
    assert.match(shot.text, /Browser: chromium 153 \(Chrome fallback: missing\)/);
    const file = /screenshot saved: (\S+)/.exec(shot.text)?.[1] as string;
    assert.equal(fs.readFileSync(file, "utf8"), "PNG!");
    assert.notEqual(seen[0].headers["idempotency-key"], seen[1].headers["idempotency-key"], "a fresh key per call");
    let calls = 0;
    const unknown = async () => { calls++; return res(502, { type: "error", error: { type: "api_error", message: "lost the pod", code: "outcome_unknown" } }); };
    const u = await cloudBrowse({ gatewayUrl: "https://gw.example", key: "k1", shotsDir: shots, fetchImpl: unknown as any }, { url: "https://a.example/" });
    assert.equal(u.isError, true);
    assert.match(u.text, /outcome_unknown[\s\S]*may have been opened and paid for; not repeated/);
    assert.equal(calls, 1, "never retried");
    const down = async () => { throw new Error("socket hang up"); };
    assert.match((await cloudBrowse({ gatewayUrl: "https://gw.example", key: "k1", shotsDir: shots, fetchImpl: down as any }, { url: "https://a.example/" })).text, /may have run and cost; it was not repeated/);
    const refused = async () => res(400, { type: "error", error: { type: "invalid_request_error", message: "url is an http(s) address", code: "invalid_tool_input" } });
    assert.match((await cloudBrowse({ gatewayUrl: "https://gw.example", key: "k1", shotsDir: shots, fetchImpl: refused as any }, { url: "x" })).text, /refused \(400 invalid_tool_input\): url is/);
  } finally {
    fs.rmSync(shots, { recursive: true, force: true });
  }
});

test("cloudBrowse on a platform from before FOL-518: a 404 at /v1/browse opened nothing, so the old route is asked once with the same key", async () => {
  const seen: any[] = [];
  const old = async (url: any, init: any) => {
    seen.push({ url: String(url), key: init.headers["idempotency-key"] });
    return String(url).endsWith("/v1/foldrun/browse") ? res(200, { url: "https://a.example/", text: "# Old" }) : res(404, { type: "error", error: { type: "not_found_error", message: "not a route" } });
  };
  const page = await cloudBrowse({ gatewayUrl: "https://gw.example", key: "k1", shotsDir: os.tmpdir(), fetchImpl: old as any }, { url: "https://a.example/", mode: "markdown" });
  assert.deepEqual(page, { text: "https://a.example/\n\n# Old", isError: false });
  assert.deepEqual(seen.map((x) => x.url), ["https://gw.example/v1/browse", "https://gw.example/v1/foldrun/browse"]);
  assert.equal(seen[0].key, seen[1].key, "one call, one Idempotency-Key");
  let calls = 0;
  const newer = async () => { calls++; return res(502, { type: "error", error: { type: "api_error", message: "lost the pod", code: "outcome_unknown" } }); };
  await cloudBrowse({ gatewayUrl: "https://gw.example", key: "k1", shotsDir: os.tmpdir(), fetchImpl: newer as any }, { url: "https://a.example/" });
  assert.equal(calls, 1, "only a 404 is asked again");
});

test("cloudBrowse (FOL-719): asks for a kept-alive reply; a page after whitespace is read; an error object in a 200 is a refusal, never a page", async () => {
  const shots = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-shots-"));
  const seen: any[] = [];
  const raw = (text: string) => new Response(text, { status: 200, headers: { "content-type": "application/json" } });
  try {
    const kept = async (_u: any, init: any) => (seen.push(init.headers), raw(`     ${JSON.stringify({ url: "https://a.example/", text: "# Hi" })}`));
    assert.deepEqual(await cloudBrowse({ gatewayUrl: "https://gw.example", key: "k1", shotsDir: shots, fetchImpl: kept as any }, { url: "https://a.example/" }), { text: "https://a.example/\n\n# Hi", isError: false });
    assert.equal(seen[0]["foldrun-keepalive"], "json");
    const late = async () => raw(`   ${JSON.stringify({ type: "error", error: { type: "api_error", message: "the browser did not start in time", code: "timeout" } })}`);
    const r = await cloudBrowse({ gatewayUrl: "https://gw.example", key: "k1", shotsDir: shots, fetchImpl: late as any }, { url: "https://a.example/" });
    assert.equal(r.isError, true);
    assert.match(r.text, /refused \(timeout\): the browser did not start in time/);
    const lost = async () => raw(`  ${JSON.stringify({ type: "error", error: { type: "api_error", message: "lost the pod", code: "outcome_unknown" } })}`);
    assert.match((await cloudBrowse({ gatewayUrl: "https://gw.example", key: "k1", shotsDir: shots, fetchImpl: lost as any }, { url: "https://a.example/" })).text, /outcome_unknown[\s\S]*not repeated/);
  } finally {
    fs.rmSync(shots, { recursive: true, force: true });
  }
});
