import { API_VERSION } from "../src/commands.mjs";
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
          if (!url.pathname.endsWith("/${command === "source" ? "source" : "organization/skills"}")) return Response.json({}, { status: 404 });
          if (init.headers["foldrun-version"] !== "2026-12-18") throw new Error("wrong attachment version");
          const sent = ${JSON.stringify(sent)};
          if (init.method === "PUT") fs.writeFileSync(sent, init.body);
          return Response.json(JSON.parse(fs.readFileSync(sent, "utf8")));
        };
      `);
      const bytes = Buffer.from([0, 0xfe, 255, 13, 10, 32]);
      fs.writeFileSync(file, bytes);
      const run = (verb: string, args: string[] = []) => spawnSync(process.execPath, [
        "--import", mock, bin, command, verb, command === "library" ? "skills/brand//logo.png" : "skills/brand/logo.png", "--url", "http://localhost:9876", "--token", "k",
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

test("attachment PUTs and reads stop on an unknown version, while text PUTs step back", async () => {
  const { serve, failing, cli } = await import("./fake-platform.ts");
  const old = (_b: string, _q: URLSearchParams, h: import("node:http").IncomingHttpHeaders) =>
    h["foldrun-version"] === "2026-12-16" ? { ok: true } : failing(400, { code: "unknown_api_version", error: "unknown API version", known: ["2026-12-16"] });
  const s = await serve({ "/v1/projects/desk/source": old, "/v1/organization/skills": old, "/v1/team/skills": old, "/v1/organization/gallery": old });
  try {
    const send = async (args: string[], text = false) => {
      const start = s.seen.length;
      const r = await cli([...args, "--url", s.url, "--token", "k"], { input: "test" });
      assert.equal(r.code, text ? 0 : 1, r.out);
      assert.deepEqual(s.seen.slice(start).map((x) => x.headers["foldrun-version"]), text ? [API_VERSION, "2026-12-16"] : ["2026-12-18"]);
      if (text && args[0] === "library") assert.deepEqual(s.seen.slice(start).map((x) => x.url), ["/v1/organization/skills", "/v1/team/skills"]);
    };
    for (const command of ["source", "library"]) {
      const dest = command === "source" ? ["--to", "desk"] : [];
      await send([command, "put", "skills/brand//logo.png", ...dest]);
      await send([command, "cat", "skills/brand/logo.png", ...dest]);
      await send([command, "put", "skills/brand/SKILL.md", ...dest], true);
    }
    await send(["gallery"]);
  } finally {
    s.close();
  }
});
