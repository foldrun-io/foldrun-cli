// Search and fetch in a local turn (FOL-332): when they are not offered, /where web says why — the platform's copy
// of the agent has no web, the gateway did not answer — and a gateway ask that failed is made again at the next
// message instead of leaving the session without them. On a real terminal (python3's pty), against a fake platform
// and gateway. Its own file: the PTY tests of cli-code-session.test.ts already come near the per-file time limit on CI.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { serve, raw, failing, signIn } from "./fake-platform.ts";
import { typer } from "./pty-type.ts";

const WS = "/v1/projects/desk";
import { hasPty } from "./pty-support.ts";

function repo(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-code-sess-"));
  const git = (...a: string[]) => execFileSync("git", ["-C", d, "-c", "user.email=t@t", "-c", "user.name=t", ...a]);
  git("init", "-q");
  fs.writeFileSync(path.join(d, "a.txt"), "a\n");
  git("add", "-A");
  git("commit", "-qm", "base");
  return d;
}

/** The test's environment without what makes bash run a file before every
 *  command (CI sets BASH_ENV to its own setup script, which failed inside
 *  the agent's commands — dev-deploy 44642683485). */
function outerEnv() {
  const env = { ...process.env };
  delete env.BASH_ENV;
  delete env.ENV;
  return env;
}

function onTerminal(args: string[], home: string, extraEnv: Record<string, string> = {}) {
  const cli = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");
  const child = spawn("python3", ["-c", "import pty,sys; sys.exit(pty.spawn(sys.argv[1:]) >> 8)", (process.env.KODER_RUNTIME || process.execPath), cli, ...args], {
    env: { ...outerEnv(), FOLDRUN_CODE_SANDBOX: "off", FOLDRUN_CODE_CLOUD_AT_MEMORY: "0", FOLDRUN_CODE_RESOURCES: process.env.FOLDRUN_TEST_RESOURCES ?? "off", FOLDRUN_HOME: home, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", SHELL: "/bin/sh", TERM: "dumb", ...extraEnv },
  });
  let out = "";
  child.stdout.on("data", (x) => (out += x));
  child.stderr.on("data", (x) => (out += x));
  const done = new Promise<number>((r) => child.on("close", (code) => r(code ?? 1)));
  const until = async (re: RegExp, from = 0, ms = 15_000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const m = re.exec(out.slice(from));
      if (m) return from + m.index + m[0].length;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`waited for ${re} — the screen:\n${out}`);
  };
  // The CLI's end, bounded: one that does not end is killed and fails with the screen,
  // rather than holding the test file open until CI's job limit (FOL-298 hung there twice, 25 Nov 2026).
  const ended = async (ms = 15_000) => {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, no) => (timer = setTimeout(() => { child.kill("SIGKILL"); no(new Error(`the CLI did not end within ${ms} ms — the screen:\n${out}`)); }, ms)));
    try { return await Promise.race([done, late]); } finally { clearTimeout(timer); }
  };
  return { send: typer(child), until, done, ended, out: () => out, child };
}

function sse(content: Array<{ type: "text"; text: string } | { type: "thinking"; thinking: string } | { type: "tool_use"; id: string; name: string; input: unknown }>, stop?: string, usage: Record<string, number> = {}) {
  const ev = (e: Record<string, unknown>) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
  let out = ev({ type: "message_start", message: { id: "m", model: "claude-sonnet-test", usage: { input_tokens: 100, output_tokens: 1, ...usage } } });
  content.forEach((b, index) => {
    if (b.type === "text") {
      out += ev({ type: "content_block_start", index, content_block: { type: "text", text: "" } });
      out += ev({ type: "content_block_delta", index, delta: { type: "text_delta", text: b.text } });
    } else if (b.type === "thinking") {
      out += ev({ type: "content_block_start", index, content_block: { type: "thinking", thinking: "", signature: "" } });
      if (b.thinking) out += ev({ type: "content_block_delta", index, delta: { type: "thinking_delta", thinking: b.thinking } });
      out += ev({ type: "content_block_delta", index, delta: { type: "signature_delta", signature: "sig" } });
    } else {
      out += ev({ type: "content_block_start", index, content_block: { type: "tool_use", id: b.id, name: b.name, input: {} } });
      out += ev({ type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.input) } });
    }
    out += ev({ type: "content_block_stop", index });
  });
  out += ev({ type: "message_delta", delta: { stop_reason: stop ?? (content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn") }, usage: { output_tokens: 5 } });
  out += ev({ type: "message_stop" });
  return raw(out, "text/event-stream");
}


const ANNOUNCED = "web_search_20250305,web_fetch_20250910,web_browse_20251125";
const coreServerTools = typeof ((await import("@foldrun/core/engine-common")) as any).serverToolsOf === "function";
const skip = !coreServerTools ? "needs a core with the engine's serverTools (FOL-304)" : !hasPty ? "needs python3's pty" : false;

/** One session: two messages, with /where web typed after each. `models` answers GET /v1/models, call by call. */
async function session(agentMd: string, models: (n: number) => unknown, files: { project?: string; account?: string | null } = {}) {
  const saved: string[] = [];
  const d = repo();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-home-"));
  const asked: any[] = [];
  let modelsCalls = 0;
  const s = await serve({
    [`GET ${WS}`]: () => ({ name: "desk" }),
    [`GET ${WS}/agents`]: () => ({ agents: [{ name: "coder" }] }),
    [`GET ${WS}/sessions/code-w332/messages`]: () => ({ messages: [] }),
    [`PUT ${WS}/source`]: (b) => {
      agentMd = JSON.parse(String(b)).content;
      saved.push(agentMd);
      return { ok: true };
    },
    [`GET ${WS}/source`]: (_b, q) => (q.get("path") === "agents/coder/agent.md" ? { content: agentMd, sha256: `sha-${saved.length}` } : q.get("path") === "AGENTS.md" ? { content: files.project ?? "" } : { content: "" }),
    "GET /v1/organization/agents-md": () => files.account === null ? failing(404, { error: "no route GET /v1/organization/agents-md" }) : ({ content: files.account ?? "" }),
    "GET /v1/me": () => signIn(s.url),
    "GET /v1/organization/usage": () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } }),
    "GET /v1/models": () => models(++modelsCalls),
    "POST /v1/messages": (b) => {
      asked.push(JSON.parse(String(b)));
      return sse([{ type: "text", text: `Answer ${asked.length}.` }]);
    },
  });
  const t = onTerminal(["code", d, "--local", "--to", "desk", "--context", "code-w332", "--url", s.url, "--token", "k"], home, { TERM: "dumb", COLUMNS: "300" });
  const types = (n: number) => (asked[n].tools ?? []).filter((x: any) => x.type).map((x: any) => x.name);
  const send = async (msg: string, n: number, at: number) => {
    t.send(`${msg}\r`);
    at = await t.until(new RegExp(`Answer ${n}\\.`), at, 30_000);
    return t.until(/\w ❯ /, at, 30_000);
  };
  const close = async () => {
    t.send("/quit\r");
    await t.done;
  };
  return { t, types, asked0: () => asked[0].tools ?? [], toolsOf: (n: number) => asked[n].tools ?? [], system: (n: number) => asked[n].system, saved, send, close, stop: () => { t.child.kill(); s.close(); } };
}
const announces = () => raw("{}", "application/json", { "foldrun-server-tools": ANNOUNCED });

test("an unavailable team policy keeps web tools off", { skip, timeout: 120_000 }, async () => {
  const x = await session("---\nname: coder\n---\nYou code.\n", announces, { account: null });
  try {
    await x.send("hello", 1, await x.t.until(/\w ❯ /));
    assert.ok(!x.toolsOf(0).some((tool: { name: string }) => ["web", "web_search", "web_fetch"].includes(tool.name)));
    await x.close();
  } finally {
    x.stop();
  }
});

test("an agent with no tools: [web] is offered search and fetch all the same: every tool the API runs is on by default (FOL-412)", { skip, timeout: 120_000 }, async () => {
  const x = await session("---\nname: coder\ntools: [write, code]\n---\nYou code.\n", announces);
  try {
    let at = await x.t.until(/\w ❯ /);
    at = await x.send("hello", 1, at);
    assert.ok(x.types(0).length > 0, "search and fetch offered");
    await x.close();
  } finally {
    x.stop();
  }
});

test("the project's or account's AGENTS.md narrows the web for every agent: disallowedTools turns it off, web.actions keeps only what it lists (FOL-412, Codex)", { skip, timeout: 120_000 }, async () => {
  const plain = "---\nname: coder\n---\nYou code.\n";
  for (const files of [{ project: "---\ndisallowedTools: [web]\n---\n" }, { account: "---\ndisallowedTools: [web]\n---\n" }]) {
    const x = await session(plain, announces, files);
    try {
      let at = await x.t.until(/\w ❯ /);
      at = await x.send("hello", 1, at);
      assert.deepEqual(x.types(0), [], JSON.stringify(files));
      await x.close();
    } finally {
      x.stop();
    }
  }
  const x = await session(plain, announces, { account: "---\nweb:\n  actions: [search]\n---\n" });
  try {
    let at = await x.t.until(/\w ❯ /);
    at = await x.send("hello", 1, at);
    assert.deepEqual(x.types(0), ["web_search"]);
    await x.close();
  } finally {
    x.stop();
  }
});

test("file_extract (FOL-519, Codex): offered where fetch may go; web.actions without fetch, or disallowedTools in any form, takes it away", { skip, timeout: 240_000 }, async () => {
  const withExtract = () => raw("{}", "application/json", { "foldrun-server-tools": `${ANNOUNCED},file_extract_20261129` });
  const plain = "---\nname: coder\n---\nYou code.\n";
  const cases: [string, { project?: string; account?: string | null }, string[]][] = [
    ["nothing narrows it", {}, ["web_search", "web_fetch", "file_extract"]],
    ["web.actions: [search] — no fetch, so no extract", { account: "---\nweb:\n  actions: [search]\n---\n" }, ["web_search"]],
    ["web.actions: [search, fetch]", { project: "---\nweb:\n  actions: [search, fetch]\n---\n" }, ["web_search", "web_fetch", "file_extract"]],
    ["disallowedTools as one name", { project: "---\ndisallowedTools: file_extract\n---\n" }, ["web_search", "web_fetch"]],
    ["disallowedTools as a comma string", { account: "---\ndisallowedTools: \"web_search, extract\"\n---\n" }, ["web_fetch"]],
  ];
  for (const [why, files, want] of cases) {
    const x = await session(plain, withExtract, files);
    try {
      let at = await x.t.until(/\w ❯ /);
      at = await x.send("hello", 1, at);
      assert.deepEqual(x.types(0), want, why);
      await x.close();
    } finally {
      x.stop();
    }
  }
});

test("docs_read (FOL-303, FOL-628): the one docs tool — offered by its own name, held to foldrun's own docs where the web is off; disallowedTools naming it or its area takes it away; file_extract still works", { skip, timeout: 300_000 }, async () => {
  const withDocs = () => raw("{}", "application/json", { "foldrun-server-tools": `${ANNOUNCED},file_extract_20261129,docs_read_20261201` });
  const plain = "---\nname: coder\n---\nYou code.\n";
  const cases: [string, { project?: string; account?: string | null }, string[], string[] | undefined][] = [
    ["nothing narrows it", {}, ["web_search", "web_fetch", "file_extract", "docs_read"], undefined],
    ["disallowedTools: [docs_read]", { project: "---\ndisallowedTools: [docs_read]\n---\n" }, ["web_search", "web_fetch", "file_extract"], undefined],
    ["disallowedTools: docs (its area, as the grant is written)", { account: "---\ndisallowedTools: docs\n---\n" }, ["web_search", "web_fetch", "file_extract"], undefined],
    ["web.actions: [search] — docs is not a fetch, so it stays", { account: "---\nweb:\n  actions: [search]\n---\n" }, ["web_search", "docs_read"], undefined],
    ["disallowedTools: [web] — foldrun's own docs only", { project: "---\ndisallowedTools: [web]\n---\n" }, ["docs_read"], ["foldrun"]],
  ];
  // code_execution (FOL-303) rides the same path: offered by its own name when the gateway says it runs it; [code] or [code_execution] takes it away.
  const withCode = () => raw("{}", "application/json", { "foldrun-server-tools": `${ANNOUNCED},code_execution_20260521` });
  for (const [why, files, want] of [
    ["code_execution offered", {}, ["web_search", "web_fetch", "code_execution"]],
    ["disallowedTools: [code]", { project: "---\ndisallowedTools: [code]\n---\n" }, ["web_search", "web_fetch"]],
    ["disallowedTools: [code_execution]", { account: "---\ndisallowedTools: [code_execution]\n---\n" }, ["web_search", "web_fetch"]],
  ] as [string, { project?: string; account?: string | null }, string[]][]) {
    const x = await session(plain, withCode, files);
    try {
      let at = await x.t.until(/\w ❯ /);
      at = await x.send("hello", 1, at);
      assert.deepEqual(x.types(0), want, why);
      await x.close();
    } finally {
      x.stop();
    }
  }
  for (const [why, files, want, held] of cases) {
    const x = await session(plain, withDocs, files);
    try {
      let at = await x.t.until(/\w ❯ /);
      at = await x.send("hello", 1, at);
      assert.deepEqual(x.types(0), want, why);
      const docs = x.toolsOf(0).filter((t: any) => /docs/.test(String(t.name)));
      assert.deepEqual(docs.map((t: any) => t.name), want.includes("docs_read") ? ["docs_read"] : [], `${why}: one docs tool at most, never foldrun_docs`);
      if (docs.length) assert.deepEqual(docs[0].allowed_libraries, held, `${why}: ${held ? "held to foldrun" : "any library"}`);
      if (held) {
        x.t.send("/where web\r");
        await x.t.until(/last turn offered docs_read, and no search, fetch or extract — [^\n]*turns the web off: disallowedTools: \[web\]/, at);
      }
      await x.close();
    } finally {
      x.stop();
    }
  }
});

test("FOL-628: a turn lists one docs tool — docs_read, telling the agent library \"foldrun\" — and the old foldrun_docs is gone; an older gateway's docs_read is never offered (it would send foldrun to Context7)", { skip, timeout: 240_000 }, async () => {
  const plain = "---\nname: coder\n---\nYou code.\n";
  const x = await session(plain, () => raw("{}", "application/json", { "foldrun-server-tools": `${ANNOUNCED},docs_read_20261201` }));
  try {
    let at = await x.t.until(/\w ❯ /);
    at = await x.send("hello", 1, at);
    const names = x.toolsOf(0).map((t: any) => String(t.name));
    assert.deepEqual(names.filter((n: string) => /docs/i.test(n)), ["docs_read"], `one docs tool in ${names.join(", ")}`);
    assert.match(JSON.stringify(x.system(0)), /docs_read tool, library \\"foldrun\\"/, "the prompt names it");
    await x.close();
  } finally {
    x.stop();
  }
  const old = await session(plain, () => raw("{}", "application/json", { "foldrun-server-tools": `${ANNOUNCED},docs_read_20261130` }));
  try {
    const at = await old.t.until(/\w ❯ /);
    await old.send("hello", 1, at);
    const names = old.toolsOf(0).map((t: any) => String(t.name));
    assert.deepEqual(names.filter((n: string) => /docs/i.test(n)), [], `no docs tool from an older gateway: ${names.join(", ")}`);
    assert.doesNotMatch(JSON.stringify(old.system(0)), /docs_read|foldrun_docs/, "and none promised");
    await old.close();
  } finally {
    old.stop();
  }
});

test("FOL-628: a /plan turn offers only foldrun's own docs (docs_read held to library foldrun), and no search or fetch", { skip, timeout: 120_000 }, async () => {
  const x = await session("---\nname: coder\n---\nYou code.\n", () => raw("{}", "application/json", { "foldrun-server-tools": `${ANNOUNCED},file_extract_20261129,docs_read_20261201` }));
  try {
    const at = await x.t.until(/\w ❯ /);
    await x.send("/plan how would you schedule a flow", 1, at);
    assert.deepEqual(x.toolsOf(0).filter((t: any) => t.type).map((t: any) => [t.name, t.allowed_libraries]), [["docs_read", ["foldrun"]]]);
    x.t.send("/where web\r");
    await x.t.until(/last turn offered docs_read, and no search, fetch or extract — a \/plan turn sends nothing anywhere/);
    await x.close();
  } finally {
    x.stop();
  }
});

test("/where web names why search and fetch were not offered: the platform's copy of the agent turns the web off (FOL-332, FOL-412)", { skip, timeout: 120_000 }, async () => {
  const x = await session("---\nname: coder\ntools: [write, code]\ndisallowedTools: [web]\n---\nYou code.\n", announces);
  try {
    let at = await x.t.until(/\w ❯ /);
    at = await x.send("hello", 1, at);
    assert.deepEqual(x.types(0), []);
    x.t.send("/where web\r");
    await x.t.until(/last turn offered no search, fetch or extract — agents\/coder\/agent\.md in the project desk on the platform[^\n]*turns the web off: disallowedTools: \[web\]/, at);
    await x.close();
  } finally {
    x.stop();
  }
});

test("a gateway ask that failed is made again at the next message, and /where web says what happened (FOL-332)", { skip, timeout: 120_000 }, async () => {
  const x = await session("---\nname: coder\ntools: [write, code, web]\n---\nYou code.\n", (n) => (n === 1 ? failing(503, { error: "edge" }) : announces()));
  try {
    let at = await x.t.until(/\w ❯ /);
    at = await x.send("hello", 1, at);
    assert.deepEqual(x.types(0), [], "the first ask failed: nothing offered");
    x.t.send("/where web\r");
    at = await x.t.until(/last turn offered no search, fetch or extract — the gateway answered GET \/v1\/models with 503[^\n]*asked again at the next message/, at);
    at = await x.send("again", 2, at);
    assert.deepEqual(x.types(1), ["web_search", "web_fetch"], "asked again, and offered");
    x.t.send("/where web\r");
    await x.t.until(/last turn offered web_search and web_fetch/, at);
    await x.close();
  } finally {
    x.stop();
  }
});

// tools: [debate, review] (FOL-418): offered only when the agent's file grants them with a second model.
const announcesSecond = () => raw("{}", "application/json", { "foldrun-server-tools": `${ANNOUNCED},model_debate_20261127,code_review_20261127` });

test("debate and review: announced by the gateway but not offered until the agent's file grants them with second_model:, then sent with that model", { skip, timeout: 180_000 }, async () => {
  const offered = async (agentMd: string) => {
    const x = await session(agentMd, announcesSecond);
    try {
      let at = await x.t.until(/\w ❯ /);
      at = await x.send("hello", 1, at);
      const tools = (x.asked0() as { type?: string; name: string; model?: string }[]).filter((t) => t.type);
      await x.close();
      return tools.filter((t) => t.name === "model_debate" || t.name === "code_review").map((t) => `${t.name}:${t.model ?? "-"}`);
    } finally {
      x.stop();
    }
  };
  assert.deepEqual(await offered("---\nname: coder\ntools: [write, code]\n---\nYou code.\n"), [], "no grant, nothing offered");
  assert.deepEqual(await offered("---\nname: coder\ntools: [write, code, review]\n---\nYou code.\n"), [], "a grant with no second model, nothing offered");
  assert.deepEqual(await offered("---\nname: coder\ntools: [write, code, review]\nsecond_model: openai/gpt-x\n---\nYou code.\n"), ["code_review:openai/gpt-x"]);
  assert.deepEqual(await offered("---\nname: coder\ntools: [write, code, debate, review]\nsecond_model: openai/gpt-x\ndisallowedTools: [debate]\n---\nYou code.\n"), ["code_review:openai/gpt-x"], "disallowedTools takes one away");
  assert.deepEqual(await offered("---\nname: coder\ntools: [write, code, review]\nsecond_model: openai/gpt-x\ndisallowedTools: review\n---\nYou code.\n"), [], "one name, not a list, takes it away too");
  assert.deepEqual(await offered("---\nname: coder\ntools: [write, [[review]]]\nsecond_model: openai/gpt-x\n---\nYou code.\n"), [], "[[review]] is the author's own tool, not the built-in");
  assert.deepEqual(await offered("---\nname: coder\ntools: review\nsecond_model: openai/gpt-x\n---\nYou code.\n"), ["code_review:openai/gpt-x"], "one name, not a list, grants it");
  assert.deepEqual(await offered("---\nname: coder\ntools: read, review\nsecond_model: openai/gpt-x\ndisallowedTools: Bash, review\n---\nYou code.\n"), [], "Claude Code's comma string, both ways");
  assert.deepEqual(await offered("---\nname: coder\ntools: [read, review]\nsecond_model: openai/gpt-x\ndisallowedTools: [\"*\"]\n---\nYou code.\n"), [], "* takes everything away");
  assert.deepEqual(await offered("---\nname: coder\ntools: [read, {review: ask}]\nsecond_model: openai/gpt-x\n---\nYou code.\n"), [], "ask before each use is not a grant: a server tool cannot ask");
});

test("debate and review: a project's AGENTS.md takes them away; /model second none holds from the very next message", { skip, timeout: 180_000 }, async () => {
  const names = (tools: { type?: string; name: string }[]) => tools.filter((t) => t.type && /^(model_debate|code_review)$/.test(t.name)).map((t) => t.name);
  const p = await session("---\nname: coder\ntools: [write, review]\nsecond_model: openai/gpt-x\n---\nYou code.\n", announcesSecond, { project: "---\ndisallowedTools: [review]\n---\n" });
  try {
    let at = await p.t.until(/\w ❯ /);
    at = await p.send("hello", 1, at);
    assert.deepEqual(names(p.asked0()), []);
    await p.close();
  } finally {
    p.stop();
  }
  const x = await session("---\nname: coder\ntools: [write, review]\nsecond_model: openai/gpt-x\n---\nYou code.\n", announcesSecond);
  try {
    let at = await x.t.until(/\w ❯ /);
    at = await x.send("hello", 1, at);
    assert.deepEqual(names(x.toolsOf(0)), ["code_review"]);
    x.t.send("/model second none\r");
    at = await x.t.until(/no second opinion: debate and review are taken away/, at);
    assert.doesNotMatch(x.saved[0]!, /second_model|review/);
    at = await x.t.until(/\w ❯ /, at);
    at = await x.send("again", 2, at);
    assert.deepEqual(names(x.toolsOf(1)), [], "taken away from the next message");
    await x.close();
  } finally {
    x.stop();
  }
});
