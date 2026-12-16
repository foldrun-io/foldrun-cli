import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const bin = path.join(import.meta.dirname, "../bin/foldrun.mjs");
for (const command of ["source", "library"]) {
  test(`${command} put and cat round-trip bytes, including NUL, invalid UTF-8 and trailing space`, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-asset-"));
    try {
      const file = path.join(dir, "logo.png");
      const sent = path.join(dir, "sent.json");
      const mock = path.join(dir, "platform.mjs");
      fs.writeFileSync(mock, `
        import fs from "node:fs";
        globalThis.fetch = async (input, init = {}) => {
          const url = new URL(input);
          if (url.pathname === "/v1/version") return Response.json({ api: "2026-12-16", capabilities: { skillAttachments: true } });
          if (!url.pathname.endsWith("/${command === "source" ? "source" : "library/skills"}")) return Response.json({}, { status: 404 });
          const sent = ${JSON.stringify(sent)};
          if (init.method === "PUT") fs.writeFileSync(sent, init.body);
          return Response.json(JSON.parse(fs.readFileSync(sent, "utf8")));
        };
      `);
      const bytes = Buffer.from([0, 0xfe, 255, 13, 10, 32]);
      fs.writeFileSync(file, bytes);
      const run = (verb: string, args: string[] = []) => spawnSync(process.execPath, [
        "--import", mock, bin, command, verb, "skills/brand/logo.png", "--url", "http://localhost:9876", "--token", "k",
        ...(command === "source" ? ["--to", "desk"] : []), ...args,
      ], { cwd: dir, input: bytes, env: { ...process.env, FOLDRUN_HOME: dir, FOLDRUN_NO_AUTO_UPDATE: "1", NO_COLOR: "1" } });
      const put = run("put", command === "source" ? ["--file", file] : []);
      assert.equal(put.status, 0, put.stderr.toString());
      assert.deepEqual(JSON.parse(fs.readFileSync(sent, "utf8")), {
        path: command === "source" ? "skills/brand/logo.png" : "brand/logo.png",
        content: bytes.toString("base64"), encoding: "base64",
      });
      const cat = run("cat");
      assert.equal(cat.status, 0, cat.stderr.toString());
      assert.deepEqual(cat.stdout, bytes);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}
