// The name koder is retired (owner, 28 Dec 2026: "we can retire koder and use cloudagent"): what a person can read
// says `cloudagent`, or `foldrun` and `foldrun code`. foldrun-infra/docs/cloudagent-koder-plan.md §2.
//
// Two checks. Every string in the source is read: one with koder in it is in ALLOW, with the reason, or the test
// fails. And both packages are started and what they print is read, which finds what a sentence becomes on its way out.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { toCloudagent } from "../scripts/brand-package.mjs";
import { PLATFORM_VERBS } from "../src/koder-args.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

/** [file, the string (a piece of a template: `${}` where a value goes), why it stays]. */
const ALLOW: [RegExp, RegExp, string][] = [
  [/./, /^(?:\.\/|\.\.\/src\/)koder-(?:args|path)\.mjs$|^(?:\.\/)?koder\.mjs$/, "a file of ours"],
  [/./, /^koder$/, "the old command's name, compared, looked up on PATH or put back; the entry's mark; a wire value"],
  [/./, /^(?:FOLDRUN_)?KODER_[A-Z0-9_]*(?:\$\{\})?$/, "a setting's old name, which is still read; its new one is shown (brand-words.mjs)"],
  [/./, /^foldrun\.koderRaw$/, "a mark between our files"],
  [/^src\/code-(?:trace|feedback)\.mjs$/, /^koder\.log$/, "the log file's name, on people's disks"],
  [/^src\/claude-commands\.mjs$/, /^koder-plugin$/, "a folder's name on people's disks, held in Claude's settings"],
  [/^src\/claude-route\.mjs$/, /^koder gateway status-line$/, "the old status line, recognised as ours"],
  [/^src\/old-name\.mjs$/, /^koder-browser$/, "an old server's name, recognised as ours"],
  [/^src\/commands\.mjs$/, /^koder-(?:login|output|stdin)-(?:\$\{\})?$/, "a temporary file's name"],
  [/^src\/self-update\.mjs$/, /^koder-manifest-$/, "a temporary file's name"],
  [/^src\/self-update\.mjs$/, /^https:\/\/cloudagent\.ir\/koder$/, "where old installs update from; it stays served"],
  [/^src\/folder-repo\.mjs$/, /^koder-git$/, "the folder an earlier setup put git in"],
  [/^src\/move\.mjs$/, /^ {2}the command is now cloudagent — koder still starts it on this computer\\n$/, "the one line a person who types the old name reads"],
  [/^src\/old-package\.mjs$/, /^koder(?:\.(?:cmd|ps1)|-bundle\.json)$|^\.koder$/, "the old command's files, the old package's mark, and the folder an earlier install made"],
  [/^src\/old-package\.mjs$/, /^(?: {2})?(?:The old koder package |Removed the old koder package |a koder that was started before is still open)/, "what the setup says when it takes the old package away: the person knows it by that name"],
  [/^src\/commands\.mjs$/, /Co-Authored-By: koder|alt="koder"|\(koder's mark, FOL-415/, "a released agent.md's exact text, recognised to be renewed"],
  // A CloudAgent computer whose foldrun package is from before the split, until its daily update brings the
  // cloudagent package: koder is the only command there is, and naming one that is not there would be worse.
  [/^bin\/koder\.mjs$/, /^koder \(CloudAgent\)$/, "the only command of such a computer"],
  [/^bin\/foldrun\.mjs$/, /^koder — the coding agent, and the CloudAgent platform behind it\n/, "the same: its help's head"],
];

/** Every string of a source file, its template pieces apart; comments and patterns are not strings. */
function strings(src: string) {
  const out: { line: number; text: string }[] = []; // `line`: where it starts, until the end
  let i = 0;
  const lineAt = (at: number) => src.slice(0, at).split("\n").length;
  const template = () => {
    const at = i;
    let text = "";
    while (i < src.length && src[i] !== "`") {
      if (src[i] === "\\") text += src[i++]! + src[i++];
      else if (src[i] === "$" && src[i + 1] === "{") {
        i += 2;
        text += "${}";
        code(true);
      } else text += src[i++];
    }
    i++;
    out.push({ line: at, text });
  };
  const code = (inTemplate = false) => {
    let depth = 0;
    let last = "";
    while (i < src.length) {
      const c = src[i]!;
      if (c === "/" && src[i + 1] === "/") i = (src.indexOf("\n", i) + 1 || src.length + 1) - 1;
      else if (c === "/" && src[i + 1] === "*") i = src.indexOf("*/", i + 2) + 2;
      else if (c === '"' || c === "'") {
        const at = i++;
        while (src[i] !== c && src[i] !== "\n") i += src[i] === "\\" ? 2 : 1;
        out.push({ line: at, text: src.slice(at + 1, i++) });
        last = '"';
      } else if (c === "`") {
        i++;
        template();
        last = '"';
      } else if (c === "/" && (/[(,=:[!&|?{};+\-*%~^<>]$/.test(last) || last === "" || /(?:^|[^\w$.])(?:return|typeof|case|in|of)$/.test(src.slice(Math.max(0, i - 12), i).trimEnd()))) {
        for (let set = false; ; ) {
          i += src[i] === "\\" ? 2 : 1;
          if (src[i] === "\n") break;
          if (src[i] === "[") set = true;
          else if (src[i] === "]") set = false;
          else if (src[i] === "/" && !set) break;
        }
        i++;
        last = '"';
      } else {
        if (c === "{") depth++;
        if (c === "}" && depth-- === 0 && inTemplate) return void i++;
        if (!/\s/.test(c)) last = c;
        i++;
      }
    }
  };
  code();
  return out.map((s) => ({ line: lineAt(s.line), text: s.text, before: src.slice(src.lastIndexOf("\n", s.line - 1) + 1, s.line), after: src.slice(s.line, src.indexOf("\n", s.line)) }));
}

test("the reader of strings: comments, patterns and nested templates are told apart", () => {
  const got = strings("// 'koder'\nconst a = /koder['\"`]/.test(b) ? `x ${c ? \"koder y\" : `z`} k` : 'it\\'s'; /* `koder` */ f(1 / 2, \"end\");");
  assert.deepEqual(got.map((s) => s.text), ["koder y", "z", "x ${} k", "it\\'s", "end"]);
  assert.equal(got[0]!.line, 2);
});

test("no string of the source says koder, except the ones listed with their reason", () => {
  const files = ["src", "bin"].flatMap((d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith(".mjs")).map((f) => `${d}/${f}`)).concat("scripts/brand-package.mjs");
  const used = new Set<number>();
  const found: string[] = [];
  let read = 0;
  for (const f of files) {
    for (const s of strings(fs.readFileSync(path.join(ROOT, f), "utf8"))) {
      read++;
      if (!/koder/i.test(s.text)) continue;
      const at = ALLOW.findIndex(([where, what]) => where.test(f) && what.test(s.text));
      if (at >= 0) used.add(at);
      else found.push(`${f}:${s.line}: ${s.text.slice(Math.max(0, s.text.search(/koder/i) - 60)).slice(0, 160)}`);
    }
  }
  assert.ok(read > 20_000, `read ${read} strings`);
  assert.deepEqual(found, [], "say `foldrun code` or `foldrun <verb>` (brand-words.mjs gives CloudAgent's people theirs), or agentName()");
  assert.deepEqual(ALLOW.filter((_, i) => !used.has(i)).map(([w, t]) => `${w} ${t}`), [], "listed and no longer there");
});

test("a line a command prints says our name through the brand's words: `cloudagent projects` never tells of `foldrun pull`", async () => {
  const found = ["src/commands.mjs", "src/shared-session.mjs"].flatMap((f) => strings(fs.readFileSync(path.join(ROOT, f), "utf8"))
    .filter((s) => /(?<![\w./@\\-])foldrun(?![\w/\\-]|\.(?:io|dev|ir|json|mjs|ts)\b)/.test(s.text))
    .filter((s) => /console\.(?:log|error)\(|process\.std(?:out|err)\.write\(/.test(s.before) && !/ownText`?$|(?:ownSays|own|brandWords|keepData|keepStreamLiteral|keepLiteral)\(/.test(s.before) && !/[!=]==? ?["']$|[[?]["']$/.test(s.before))
    .map((s) => `${f}:${s.line}: ${s.text.slice(0, 140)}`));
  assert.deepEqual(found, [], "ownText`…` (src/site.mjs): the words are the brand's, what is put in stays");
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "own-text-")));
  try {
    const say = (site: string) => {
      fs.writeFileSync(path.join(home, "site.json"), JSON.stringify({ site }));
      const r = spawnSync(process.execPath, ["--input-type=module", "-e", `
        globalThis[Symbol.for("foldrun.entry")] = ${JSON.stringify(site === "foldrun.io" ? "foldrun" : "koder")};
        const { ownText } = await import(${JSON.stringify(path.join(ROOT, "src/site.mjs"))});
        console.log(ownText\`run \\\`foldrun \${"agent"} new\\\` in \${"foldrun runs koder"} — set FOLDRUN_URL, foldrun has \${2}\`);`], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: home, FOLDRUN_HOME: home } });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout.trim();
    };
    assert.equal(say("foldrun.io"), "run `foldrun agent new` in foldrun runs koder — set FOLDRUN_URL, foldrun has 2");
    assert.equal(say("cloudagent.ir"), "run `koder agent new` in foldrun runs koder — set CLOUDAGENT_URL, CloudAgent has 2");
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("the browser server's instructions name the person's folders as they are, in the brand's words around them", () => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "own-paths-")));
  try {
    for (const site of ["cloudagent.ir", "foldrun.io"]) {
      const at = path.join(home, site, "my foldrun code", "koder");
      fs.mkdirSync(at, { recursive: true });
      fs.writeFileSync(path.join(at, "site.json"), JSON.stringify({ site }));
      const r = spawnSync(process.execPath, [path.join(ROOT, "bin", "foldrun.mjs"), "browser", "mcp"], { encoding: "utf8", input: JSON.stringify({ jsonrpc: "2.0", id: 0, method: "initialize", params: {} }) + "\n", env: { PATH: process.env.PATH, HOME: home, FOLDRUN_HOME: at, FOLDRUN_NO_AUTO_UPDATE: "1" } });
      const said = JSON.parse(r.stdout.trim().split("\n")[0]!).result.instructions as string;
      for (const d of ["uploads", "outputs"]) assert.ok(said.includes(` ${path.join(at, "browser", "work", d)}/`), site + said);
      assert.doesNotMatch(said, /[\u0001\u0002]/);
      if (site === "cloudagent.ir") assert.doesNotMatch(said.replaceAll(at, ""), /foldrun/i);
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

/** What a person reads that is not code: the packages' own pages, the installers' output, the docs that ship. */
test("the READMEs, installers, skills and packaged docs", () => {
  const text = (f: string) => fs.readFileSync(path.join(ROOT, f), "utf8");
  for (const f of ["README.md", "packages/cloudagent/README.md"]) assert.doesNotMatch(text(f), /koder/i, f);
  // Installers: what is not a comment, less the old settings' names and the folder an old install made.
  for (const f of ["scripts/install-site.sh", "scripts/install-site.ps1", "scripts/install.sh"]) {
    const code = text(f).split("\n").filter((l) => !/^\s*#/.test(l)).join("\n").replace(/KODER_(?:PREFIX|SITE|HOME)\b|\/\.koder\b/g, "");
    assert.deepEqual(code.split("\n").filter((l) => /koder/i.test(l)), [], f);
  }
  const docs = (dir: string): string[] => (fs.existsSync(path.join(ROOT, dir)) ? fs.readdirSync(path.join(ROOT, dir), { recursive: true }).map(String).filter((f) => f.endsWith(".md")).map((f) => path.posix.join(dir, f.replaceAll("\\", "/"))) : []);
  const pages = ["docs", "packages/cloudagent/docs", "src/skills"].flatMap(docs);
  assert.ok(pages.length > 20, `${pages.length} pages`);
  for (const f of pages) {
    assert.doesNotMatch(f, /koder/);
    const t = text(f).replace(/`koder_sessions_at_once`|koder\.log(?:\.1)?/g, "").replace(f.startsWith("packages/") ? /\*\*If you know the command as `koder`:\*\*[\s\S]*?not set\./ : /$^/, "");
    assert.deepEqual(t.split("\n").filter((l) => /koder/i.test(l)).map((l) => l.slice(0, 200)), [], f);
  }
});

test("what both packages print: help for every verb, the version, doctor, guide, the MCP server, what they write", { skip: process.platform === "win32" }, () => {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "no-ko-")));
  try {
    for (const [name, other] of [["cloudagent", /foldrun login/], ["foldrun", /cloudagent/i]] as const) {
      const dir = path.join(home, name);
      fs.mkdirSync(dir);
      for (const d of ["bin", "src", "docs"]) if (fs.existsSync(path.join(ROOT, d))) fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
      fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg));
      fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(dir, "node_modules"));
      if (name === "cloudagent") toCloudagent(dir, ROOT);
      const work = path.join(home, `${name}-work`), mine = path.join(home, `${name}-home`);
      fs.mkdirSync(work);
      fs.mkdirSync(path.join(mine, ".claude"), { recursive: true });
      const env = { PATH: "/usr/bin:/bin", HOME: mine, TMPDIR: os.tmpdir(), FOLDRUN_HOME: path.join(mine, ".foldrun"), FOLDRUN_NO_AUTO_UPDATE: "1", NO_COLOR: "1" };
      const run = (args: string[], input = "") => {
        const r = spawnSync(process.execPath, [path.join(dir, "bin", `${name}.mjs`), ...args], { encoding: "utf8", input, cwd: work, env, timeout: 60_000 });
        return (r.stdout + r.stderr).replaceAll(home, "<home>").replaceAll(ROOT, "<root>");
      };
      const mcp = ["initialize", "tools/list"].map((method, id) => JSON.stringify({ jsonrpc: "2.0", id, method, params: method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } : {} })).join("\n") + "\n";
      const said: [string, string][] = [
        [`${name} --help`, run(["--help"])],
        [`${name} --version`, run(["--version"])],
        ...[...PLATFORM_VERBS].sort().map((v): [string, string] => [`${name} help ${v}`, run(["help", v])]),
        [`${name} code --help`, run(["code", "--help"])],
        [`${name} code, not signed in`, run(["code"])],
        [`${name} doctor`, run(["doctor", "--url", "http://127.0.0.1:1"])],
        [`${name} whoami`, run(["whoami"])],
        [`${name} gateway nope`, run(["gateway", "nope"])],
        [`${name} guide --print`, run(["guide", "--print"])],
        [`${name} guide --prompt`, run(["guide", "--prompt"])],
        [`${name} guide --home`, run(["guide", "--home"])],
        [`${name} init`, run(["init", "desk"])],
        [`${name} mcp`, run(["mcp", "--url", "http://127.0.0.1:1", "--token", "fr_api_" + "0".repeat(48)], mcp)],
        [`${name} browser mcp`, run(["browser", "mcp"], mcp)],
      ];
      const files = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)]));
      for (const f of [...files(path.join(work, "desk")), ...files(path.join(mine, ".claude"))]) said.push([f.slice(home.length), fs.readFileSync(f, "utf8")]);
      assert.ok(said.some(([f]) => f.endsWith("SKILL.md")), "guide --home wrote its skill");
      const servers = said.filter(([w]) => w === `${name} mcp` || w === `${name} browser mcp`).map(([, text]) => text).join("\n");
      assert.ok(servers.includes(`"serverInfo":{"name":"${name}-browser","title":"${name} browser"`), servers.slice(0, 400));
      if (name === "cloudagent") assert.doesNotMatch(servers.replace(/<home>\S*/g, ""), /foldrun/i, "what its MCP servers tell an app");
      const bad = said.flatMap(([what, text]) => text.split("\n").filter((l) => /koder/i.test(l.replace(/koder\.log/g, "")) || other.test(l)).map((l) => `${what}: ${l.slice(0, 200)}`));
      assert.deepEqual(bad, [], name);
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
