import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const mod = new URL("../src/code-trace.mjs", import.meta.url).href;

test("a closed terminal (SIGHUP) ends koder, recorded first — the log's listener must not keep it running", () => {
  const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ktrace-")), "k.log");
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", `const t = await import(${JSON.stringify(mod)}); t.traceProcess(); setInterval(() => {}, 1000); process.kill(process.pid, "SIGHUP");`], { env: { ...process.env, FOLDRUN_KODER_LOG: log }, timeout: 10_000 });
  assert.equal(r.signal, "SIGHUP", `still running or exited otherwise: status ${r.status}, signal ${r.signal}`);
  assert.match(fs.readFileSync(log, "utf8"), /"ev":"signal","signal":"SIGHUP"/);
});

test("another handler for the signal keeps it: the log does not kill the process under it", () => {
  const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ktrace-")), "k.log");
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", `const t = await import(${JSON.stringify(mod)}); t.traceProcess(); process.on("SIGTERM", () => { console.log("own"); process.exit(3); }); process.kill(process.pid, "SIGTERM"); setTimeout(() => {}, 5000);`], { env: { ...process.env, FOLDRUN_KODER_LOG: log }, encoding: "utf8", timeout: 10_000 });
  assert.equal(r.status, 3);
  assert.match(r.stdout, /own/);
});
