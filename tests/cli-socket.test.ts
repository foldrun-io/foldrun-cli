// `--ws` (FOL-687): `invoke --watch` and `logs --follow` over the run socket
// instead of the run's event stream. The key goes in the subprotocol list,
// never the URL; the socket's events print as the stream's do; a refused
// handshake is explained by asking the plain GET; a proxy that drops the
// upgrade is named as such.
//
//   node --test tests/cli-socket.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import type { Duplex } from "node:stream";

const ROOT = path.join(import.meta.dirname, "..");
const CLI = path.join(ROOT, "bin/foldrun.mjs");
const KEY = ["k", "socket", "test"].join("-");

const record = (status: string, n: number) => ({
  id: "r1",
  flow: "daily",
  status,
  steps: [{ agent: "writer", costUsd: 0.01, events: Array.from({ length: n }, (_, i) => ({ type: "text", text: `line ${i + 1}` })) }],
});

/** One unmasked text frame, as a server sends it (RFC 6455 §5.2). */
function frame(text: string): Buffer {
  const body = Buffer.from(text);
  const n = body.length;
  const head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : (() => { const b = Buffer.alloc(10); b[0] = 0x81; b[1] = 127; b.writeBigUInt64BE(BigInt(n), 2); return b; })();
  return Buffer.concat([head, body]);
}

/** Masked text frames from a client, as far as the buffer holds whole ones. */
function readFrames(buf: Buffer): { texts: string[]; rest: Buffer } {
  const texts: string[] = [];
  let at = 0;
  while (buf.length - at >= 6) {
    const op = buf[at] & 0x0f;
    let len = buf[at + 1] & 0x7f;
    let off = at + 2;
    if (len === 126) { len = buf.readUInt16BE(off); off += 2; }
    else if (len === 127) { len = Number(buf.readBigUInt64BE(off)); off += 8; }
    if (buf.length < off + 4 + len) break;
    const mask = buf.subarray(off, off + 4);
    const data = Buffer.from(buf.subarray(off + 4, off + 4 + len));
    for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
    if (op === 1) texts.push(data.toString("utf8"));
    at = off + 4 + len;
  }
  return { texts, rest: buf.subarray(at) };
}

type Mode = "ok" | "refuse" | "drop-upgrade" | "stall-upgrade";

function fakePlatform(mode: Mode) {
  const seen = { upgrades: [] as { url: string; protocols: string[] }[], streamHits: 0, follows: [] as unknown[] };
  const sockets = new Set<Duplex>();
  const server = http.createServer((req, res) => {
    const url = req.url ?? "";
    res.setHeader("content-type", "application/json");
    if (url === "/v1/projects/ws/flows/daily/run") return res.end(JSON.stringify({ runId: "r1" }));
    if (url.startsWith("/v1/projects/ws/runs/r1/stream")) {
      seen.streamHits++;
      res.statusCode = 500;
      return res.end("{}");
    }
    if (url.startsWith("/v1/projects/ws/runs/r1")) return res.end(JSON.stringify(record("running", 0)));
    if (url === "/v1/projects/ws/socket") {
      if (mode === "refuse") {
        res.statusCode = 401;
        return res.end(JSON.stringify({ error: "this key was revoked" }));
      }
      res.statusCode = 426;
      return res.end(JSON.stringify({ error: "open a WebSocket here" }));
    }
    res.statusCode = 404;
    res.end("{}");
  });
  server.on("upgrade", (req, socket) => {
    sockets.add(socket);
    const protocols = String(req.headers["sec-websocket-protocol"] ?? "").split(",").map((s) => s.trim());
    seen.upgrades.push({ url: req.url ?? "", protocols });
    if (mode === "drop-upgrade") return socket.destroy();
    if (mode === "stall-upgrade") return; // never answers the handshake
    if (mode === "refuse") return socket.end("HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
    const accept = crypto.createHash("sha1").update(`${req.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\nSec-WebSocket-Protocol: foldrun.runs.v1\r\n\r\n`);
    socket.write(frame(JSON.stringify({ type: "hello", protocol: "foldrun.runs.v1", workspace: "ws", limits: {} })));
    let buf: Buffer = Buffer.alloc(0);
    socket.on("data", (d: Buffer) => {
      const got = readFrames(Buffer.concat([buf, d]));
      buf = got.rest;
      for (const t of got.texts) {
        const f = JSON.parse(t);
        seen.follows.push(f);
        if (f.type !== "follow") continue;
        socket.write(frame(JSON.stringify({ type: "reply", id: f.id, op: "follow", status: 200, body: { run: f.run, following: true } })));
        socket.write(frame(JSON.stringify({ type: "event", run: "r1", event: "run", cursor: "c1", data: record("running", 1) })));
        setTimeout(() => {
          socket.write(frame(JSON.stringify({ type: "event", run: "r1", event: "run", cursor: "c2", data: record("completed", 2) })));
          socket.write(frame(JSON.stringify({ type: "event", run: "r1", event: "done", data: { status: "completed" } })));
          socket.write(frame(JSON.stringify({ type: "end", run: "r1", reason: "done" })));
        }, 50);
      }
    });
    socket.on("error", () => {});
  });
  return new Promise<{ url: string; seen: typeof seen; close: () => void }>((resolve) =>
    server.listen(0, "127.0.0.1", () =>
      resolve({
        url: `http://127.0.0.1:${(server.address() as import("node:net").AddressInfo).port}`,
        seen,
        close: () => {
          for (const s of sockets) s.destroy();
          server.closeAllConnections();
          server.close();
        },
      }),
    ),
  );
}

function run(args: string[], timeout = "0.25"): Promise<{ out: string; code: number }> {
  return new Promise((resolve) => {
    const child = spawn((process.env.KODER_RUNTIME || process.execPath), [CLI, ...args], {
      env: { ...process.env, FOLDRUN_HOME: "/nonexistent/foldrun-home", FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", FOLDRUN_TIMEOUT: timeout, FOLDRUN_FOLLOW_BACKOFF_MS: "0", FOLDRUN_FOLLOW_BUDGET_MS: "1500" },
    });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => resolve({ out, code: code ?? 1 }));
  });
}

test("invoke --watch --ws follows over the socket: the key in the subprotocol, never the URL; the stream is not read", async () => {
  const p = await fakePlatform("ok");
  try {
    const r = await run(["invoke", "daily", "--to", "ws", "--watch", "--ws", "--url", p.url, "--token", KEY]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /line 1$/m);
    assert.match(r.out, /line 2$/m);
    assert.equal((r.out.match(/line 1$/gm) ?? []).length, 1, "printed once");
    assert.match(r.out, /✓.*completed/);
    assert.equal(p.seen.streamHits, 0, "the SSE stream was not read");
    const up = p.seen.upgrades[0];
    assert.equal(up.url, "/v1/projects/ws/socket", "no credential in the URL");
    assert.equal(up.protocols[0], "foldrun.runs.v1");
    assert.equal(Buffer.from(up.protocols[1].replace("foldrun.bearer.", ""), "base64url").toString(), KEY);
    assert.deepEqual(p.seen.follows[0], { type: "follow", id: "follow", run: "r1" });
  } finally {
    p.close();
  }
});

test("logs --follow --ws: a refused handshake is explained by the plain GET (401), and the run is not followed", async () => {
  const p = await fakePlatform("refuse");
  try {
    const r = await run(["logs", "r1", "--to", "ws", "--follow", "--ws", "--url", p.url, "--token", KEY]);
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out, /socket → HTTP 401/);
    assert.equal(p.seen.streamHits, 0);
  } finally {
    p.close();
  }
});

test("a socket the route allows (426) but that never opens names the proxy on the way, and says to follow without --ws", async () => {
  const p = await fakePlatform("drop-upgrade");
  try {
    const r = await run(["logs", "r1", "--to", "ws", "--follow", "--ws", "--url", p.url, "--token", KEY], "2"); // a dropped socket fails at once; a busy computer may take over 0.25 s to answer the read
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out, /did not open a WebSocket.*follow without --ws/s);
    // Tried again inside the watch (a cap or a restart passes), then given up on: never for as long as the run reads.
    assert.equal(p.seen.upgrades.length, 3, r.out);
  } finally {
    p.close();
  }
});

test("a handshake that never finishes counts as a socket that did not open: three tries, then the watch ends, though the run still reads", async () => {
  const p = await fakePlatform("stall-upgrade");
  try {
    const r = await run(["logs", "r1", "--to", "ws", "--follow", "--ws", "--url", p.url, "--token", KEY]);
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out, /did not open a WebSocket.*3 tries/s);
    assert.equal(p.seen.upgrades.length, 3, r.out);
  } finally {
    p.close();
  }
});
