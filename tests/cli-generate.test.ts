import test from "node:test";
import assert from "node:assert/strict";
import { cli, serve, at } from "./fake-platform.ts";

test("generate help and input validation work offline", async () => {
  assert.match((await cli(["generate", "--help"])).out, /generate <format>.*--dry-run/);
  assert.notEqual((await cli(["generate", "pdf"])).code, 0);
});
test("generate sends a quote then caps the write", async (t) => {
  const s = await serve({ "POST /v1/projects/desk/storage/generate": () => ({ usd: 0.003, wrote: "report.pdf" }) });
  t.after(() => s.close());
  const res = await at(s.url, "generate", "pdf", "--from", "report.md", "--to", "desk");
  assert.equal(res.code, 0, res.out);
  assert.match(res.out, /report.pdf/);
  assert.equal(s.seen.length, 2);
  assert.equal(JSON.parse(s.seen[0].body).quote, true);
  assert.equal(JSON.parse(s.seen[1].body).max_usd, 0.003);
});

test("stored file quote gates the write without a network listener", async () => {
  const mock = `
    let calls=0;
    globalThis.fetch=async (url,init)=>{
      if (!String(url).endsWith("/v1/projects/desk/storage/generate")) throw Error("wrong route "+url);
      const b=JSON.parse(init.body);
      if(b.path!=="report.md" || b.format!=="pdf" || b.name!=="report.pdf") throw Error("wrong input");
      if(++calls===1 && b.quote===true) return Response.json({usd:0.007});
      if(calls===2 && b.max_usd===0.007) return Response.json({wrote:b.name,usd:b.max_usd});
      throw Error("wrong quote");
    };
  `;
  const res = await cli(["generate", "pdf", "--from", "report.md", "--to", "desk", "--url", "https://example.test", "--token", "k"], {
    env: { NODE_OPTIONS: "--import=data:text/javascript;base64," + Buffer.from(mock).toString("base64") },
  });
  assert.equal(res.code, 0, res.out);
  assert.match(res.out, /storage\/report.pdf/);
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { agentRulesBlock } from "../src/guide.mjs";
import { readLimits } from "@foldrun/core/limits";

test("the guide only advertises supported generation limits", () => {
  if (readLimits({"generate.pdf": 3}).problems.length)
    assert.doesNotMatch(agentRulesBlock(), /generate\.pdf|tools: \[generate\]/);
});

const offline = (cwd: string | undefined, ...args: string[]) => cli(["generate", "--url", "https://example.test", "--token", "k", ...args], {
  cwd,
  env: { NODE_OPTIONS: "--import=data:text/javascript;base64," + Buffer.from(
    'globalThis.fetch=async (_,init)=>JSON.parse(init.body).quote?Response.json({usd:0.01}):new Response("")'
  ).toString("base64") },
});

test("an explicit --to needs a project", async t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "desk-"));
  t.after(() => fs.rmSync(cwd, {recursive:true}));
  fs.writeFileSync(path.join(cwd, "AGENTS.md"), "---\nname: desk\n---\n");
  fs.mkdirSync(path.join(cwd, "projects", "desk"), { recursive: true });
  fs.writeFileSync(path.join(cwd, "projects", "desk", "AGENTS.md"), "---\nname: desk\n---\n");
  for (const value of [[], ["   "]]) {
    const result = await offline(cwd, "pdf", "--from", "report.md", "--to", ...value);
    assert.notEqual(result.code, 0);
    assert.match(result.out, /--to requires/);
  }
});

test("base64 expansion counts toward the JSON limit", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "generate-"));
  t.after(() => fs.rmSync(dir, {recursive:true}));
  const file = path.join(dir, "data");
  fs.writeFileSync(file, Buffer.alloc(3500000));
  const result = await offline(undefined, "zip", file, "--to", "desk");
  assert.match(result.out, /4 MiB JSON request/);
  assert.notEqual(result.code, 0);
});

test("an empty write response does not confirm generation", async () => {
  const result = await offline(undefined, "pdf", "--from", "report.md", "--to", "desk");
  assert.notEqual(result.code, 0);
  assert.match(result.out, /did not confirm/);
});

test("PNG generation sends Markdown and SVG according to the source", async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "generate-"));
  t.after(() => fs.rmSync(dir, {recursive:true}));
  for (const [ext, text] of [["md", "# Brief"], ["SVG", "<svg/>"]]) {
    const file = path.join(dir, "brief." + ext);
    fs.writeFileSync(file, text);
    const mock = `
      import assert from "node:assert/strict";
      globalThis.fetch = async (_, init) => {
        const {markdown, spec, quote} = JSON.parse(init.body);
        assert.deepEqual({markdown, spec}, ${ext === "md" ? '{markdown:"# Brief", spec:undefined}' : '{markdown:undefined, spec:{svg:"<svg/>"}}'});
        return Response.json(quote ? {usd:0.01} : {wrote:"brief.png"});
      };
    `;
    const result = await cli(["generate", "png", file, "--to", "desk", "--url", "https://example.test", "--token", "k"], {
      env: { NODE_OPTIONS: "--import=data:text/javascript;base64," + Buffer.from(mock).toString("base64") },
    });
    assert.equal(result.code, 0, result.out);
  }
});
