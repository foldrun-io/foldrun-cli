import test from "node:test";
import assert from "node:assert/strict";
import { cli, serve, at, raw } from "./fake-platform.ts";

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

// ------------------------------------------------------------------ --here: what /slides and /design run

const inFolder = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "gen-here-")));
const made = (body: string) => ({ id: "generate_1", tool: "generate", status: "succeeded", result: { name: "x", usd: 0.0264, size: Buffer.byteLength(body), base64: Buffer.from(body).toString("base64") }, usage: { requests: 1 } });
const here = (url: string, cwd: string, ...args: string[]) => cli(["generate", ...args, "--here"], { cwd, env: { ANTHROPIC_BASE_URL: url, ANTHROPIC_AUTH_TOKEN: "fr_gw_k", FOLDRUN_HOME: inFolder(), FOLDRUN_URL: "", FOLDRUN_TOKEN: "" } });

test("--here: the deck goes with its pictures on Claude Code's key, and the file lands in the folder", async (t) => {
  const s = await serve({ "POST /v1/generate": () => made("DECK"), "GET /v1/pricing": () => ({ creditUsd: 0.01 }) });
  t.after(() => s.close());
  const dir = inFolder();
  fs.writeFileSync(path.join(dir, "logo.png"), "PNG");
  fs.writeFileSync(path.join(dir, "معرفی.json"), JSON.stringify({ slides: [{ title: "سلام", image: "logo.png" }] }));
  const res = await here(s.url, dir, "pptx", "معرفی.json", "--template", "dark");
  assert.equal(res.code, 0, res.out);
  assert.match(res.out, /Saved .*معرفی\.pptx · 1 KB · 2\.64 credits/);
  assert.equal(fs.readFileSync(path.join(dir, "معرفی.pptx"), "utf8"), "DECK");
  const call = s.seen.find((r: any) => r.method === "POST")!;
  assert.deepEqual(JSON.parse(call.body).input, { format: "pptx", name: "معرفی.pptx", template: "dark", spec: { slides: [{ title: "سلام", image: { base64: Buffer.from("PNG").toString("base64") } }] } });
  assert.equal(call.headers["x-api-key"], "fr_gw_k");
  assert.deepEqual(fs.readdirSync(dir).sort(), ["logo.png", "معرفی.json", "معرفی.pptx"].sort());
});

test("--here never writes over a file unless told, and then only once the new one is whole", async (t) => {
  let body: any = made("NEW");
  const s = await serve({ "POST /v1/generate": () => body, "GET /v1/pricing": () => ({}) });
  t.after(() => s.close());
  const dir = inFolder();
  fs.writeFileSync(path.join(dir, "a.md"), "# a");
  fs.writeFileSync(path.join(dir, "a.pdf"), "OLD");
  const no = await here(s.url, dir, "pdf", "a.md");
  assert.notEqual(no.code, 0);
  assert.match(no.out, /already there/);
  assert.equal(s.seen.length, 0);
  body = { ...made("NEW"), result: { ...made("NEW").result, size: 99 } };
  assert.match((await here(s.url, dir, "pdf", "a.md", "--replace")).out, /did not arrive whole/);
  assert.equal(fs.readFileSync(path.join(dir, "a.pdf"), "utf8"), "OLD");
  body = made("NEW");
  assert.equal((await here(s.url, dir, "pdf", "a.md", "--replace")).code, 0);
  assert.equal(fs.readFileSync(path.join(dir, "a.pdf"), "utf8"), "NEW");
});

test("--here stays in its folder, asks the price first, and waits when others are being made", async (t) => {
  const dir = inFolder(), other = inFolder();
  fs.writeFileSync(path.join(other, "x.json"), "{}");
  fs.writeFileSync(path.join(other, "theirs.png"), "THEIRS");
  fs.writeFileSync(path.join(dir, ".env"), "K=SECRET");
  fs.writeFileSync(path.join(dir, "p.html"), "<p>");
  fs.symlinkSync(other, path.join(dir, "away"));
  let n = 0;
  const asked: any[] = [];
  const s = await serve({ "POST /v1/generate": (body: any) => {
    if (n++ === 0) return raw(JSON.stringify({ error: { message: "busy" } }), "application/json", { "retry-after": "1" }, 503);
    asked.push(JSON.parse(body).options);
    return { result: { name: "p.png", usd: 0.0264, size: 3, base64: Buffer.from("PNG").toString("base64") } };
  } });
  t.after(() => s.close());
  for (const [args, why] of [
    [["png", path.join(other, "x.json")], /outside this folder/], [["png", "p.html", "--as", path.join(other, "theirs.png"), "--replace"], /outside this folder/],
    [["png", "p.html", "--as", "away/theirs.png", "--replace"], /link out of this folder/], [["png", "away/x.json"], /link out of this folder/], [["png", ".env", "--as", "e.png"], /is not a \.json/],
  ] as const) assert.match((await here(s.url, dir, ...args)).out, why, args.join(" "));
  assert.equal(n, 0, "nothing was sent");
  assert.equal(fs.readFileSync(path.join(other, "theirs.png"), "utf8"), "THEIRS");
  const made = await here(s.url, dir, "png", "p.html#a");
  assert.equal(made.code, 0, made.out);
  assert.deepEqual(asked, [{ quote: true }, { max_usd: 0.0264 }]);
  assert.equal(fs.readFileSync(path.join(dir, "p.png"), "utf8"), "PNG");
});

test("--here says why nothing was made, and sends nothing it need not", async (t) => {
  const s = await serve({ "POST /v1/generate": () => ({ error: { type: "invalid_tool_input", message: "Slide 3: the title is too long" } }) });
  t.after(() => s.close());
  const dir = inFolder();
  fs.writeFileSync(path.join(dir, "d.json"), JSON.stringify({ slides: [{ title: "x" }] }));
  fs.writeFileSync(path.join(dir, "gone.json"), JSON.stringify({ slides: [{ image: "no.png" }] }));
  const res = await here(s.url, dir, "pptx", "d.json");
  assert.notEqual(res.code, 0);
  assert.match(res.out, /d\.pptx was not made: Slide 3: the title is too long/);
  assert.equal(s.seen.length, 1);
  for (const [args, why] of [
    [["pptx", "gone.json"], /no\.png is not there/],
    [["pptx", "none.json"], /none\.json is not there/],
    [["pptx", "d.json", "--to", "desk"], /leave out --to/],
    [["zip", "d.json"], /made here for free/],
    [["json", "d.json"], /write over the file it is made from/],
    [["pptx", "d.json", "--as", "deck.pdf"], /ending in \.pptx/],
  ] as const) assert.match((await here(s.url, dir, ...args)).out, why, args.join(" "));
  assert.equal(s.seen.length, 1);
  assert.match((await cli(["generate", "pptx", "d.json", "--here"], { cwd: dir, env: { ANTHROPIC_BASE_URL: "https://api.anthropic.com", ANTHROPIC_AUTH_TOKEN: "sk-ant", FOLDRUN_HOME: dir, CLAUDE_CONFIG_DIR: dir } })).out, /not set up with/);
});
