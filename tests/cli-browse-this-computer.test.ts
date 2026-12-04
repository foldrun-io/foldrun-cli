import { test } from "node:test";
import assert from "node:assert/strict";
import { isThisComputer } from "../src/browse-cloud.mjs";

test("a page on this computer goes to the local browser, never the cloud one (owner, 4 Dec 2026)", () => {
  for (const u of ["http://127.0.0.1:8765/", "http://localhost:3000/x", "https://app.localhost/", "http://[::1]:5173/", "http://0.0.0.0:8080", "http://127.1.2.3/", "http://LOCALHOST./"])
    assert.equal(isThisComputer(u), true, u);
  for (const u of ["https://example.com", "http://127.0.0.1.example.com/", "http://localhost.evil.com/", "file:///etc/passwd", "ftp://127.0.0.1/", "not a url", undefined, "http://10.0.0.5/", "http://192.168.1.2/"])
    assert.equal(isThisComputer(u), false, String(u));
});
