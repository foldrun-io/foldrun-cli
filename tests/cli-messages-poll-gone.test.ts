// The session-message watch (watchMessages) stops for good when the platform
// says the project is gone (404 not_found_error), and keeps looking on any
// other failure (22 Dec 2026: one koder polled a deleted project every 5 s for
// hours). A proxy's own 404 page is not the platform's answer: looked for again.
import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";

process.env.FOLDRUN_CODE_MESSAGE_POLL_MS = "200";
process.env.FOLDRUN_TOKEN = "fr_api_test";
const { watchMessages } = await import("../src/commands.mjs");

async function serve(t: TestContext, answer: (res: http.ServerResponse) => void) {
  let hits = 0;
  const server = http.createServer((req, res) => {
    if (req.url?.includes("/sessions/")) hits++;
    answer(res);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => server.close());
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, hits: () => hits };
}

async function watchFor(url: string, ms: number) {
  const stop = watchMessages({ url, flags: { timeout: "2" }, ws: "gone", context: "ctx-1", registeredAs: "ctx-1" }, () => {});
  await new Promise((r) => setTimeout(r, ms));
  stop?.();
}

test("the platform's 404 (project gone) ends the watch after one look", async (t) => {
  const s = await serve(t, (res) => {
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ type: "error", error: { type: "not_found_error", message: "project gone not found" } }));
  });
  await watchFor(s.url, 1200);
  assert.equal(s.hits(), 1);
});

test("a 503 and a proxy's 404 page are looked for again", async (t) => {
  for (const [status, type, body] of [[503, "application/json", JSON.stringify({ type: "error", error: { type: "api_error", message: "busy" } })], [404, "text/html", "<html><title>Not Found</title></html>"]] as const) {
    const s = await serve(t, (res) => {
      res.writeHead(status, { "content-type": type });
      res.end(body);
    });
    // A 503 is retried inside the call first (remoteFetch's backoff), so looks are slower: two show the watch goes on.
    await watchFor(s.url, 2500);
    assert.ok(s.hits() >= 2, `${status} ${type}: ${s.hits()} looks`);
  }
});
