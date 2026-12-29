// What the shared-session pty tests (FOL-690) share: a git folder, koder on a pseudo-terminal, a model answer as
// server-sent events, and the shared session's state and stream frames. Not a test file of its own.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { raw } from "./fake-platform.ts";
import { hasPty } from "./pty-support.ts";

export const WS = "/v1/projects/desk";

export function repo(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-shared-pty-"));
  const git = (...a: string[]) => execFileSync("git", ["-C", d, "-c", "user.email=t@t", "-c", "user.name=t", ...a]);
  git("init", "-q");
  fs.writeFileSync(path.join(d, "a.txt"), "a\n");
  git("add", "-A");
  git("commit", "-qm", "base");
  return d;
}

export function onTerminal(args: string[], home: string, extra: Record<string, string> = {}) {
  // Callers skip on hasPty too; this keeps a helper call from opening a pty where nobody has a terminal.
  if (!hasPty) throw new Error("no terminal here: skip this test on hasPty");
  const cli = path.join(import.meta.dirname, "..", "bin/foldrun.mjs");
  const env: NodeJS.ProcessEnv = { ...process.env, FOLDRUN_CODE_SANDBOX: "off", FOLDRUN_CODE_CLOUD_AT_MEMORY: "0", FOLDRUN_CODE_RESOURCES: "off", FOLDRUN_HOME: home, FOLDRUN_URL: "", FOLDRUN_TOKEN: "", NO_COLOR: "1", SHELL: "/bin/sh", TERM: "dumb", COLUMNS: "160", ...extra };
  delete env.BASH_ENV;
  delete env.ENV;
  const child = spawn("python3", ["-c", "import pty,sys; sys.exit(pty.spawn(sys.argv[1:]) >> 8)", (process.env.KODER_RUNTIME || process.execPath), cli, ...args], { env });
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
  const ended = async (ms = 15_000) => {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, no) => (timer = setTimeout(() => { child.kill("SIGKILL"); no(new Error(`the CLI did not end within ${ms} ms — the screen:\n${out}`)); }, ms)));
    try { return await Promise.race([done, late]); } finally { clearTimeout(timer); }
  };
  const send = (t: string) => child.stdin.write(t);
  // Typed, then Enter as a key of its own (a key with the text reads as a paste).
  const enter = async (line: string) => {
    send(line);
    await new Promise((r) => setTimeout(r, 80));
    send("\r");
  };
  const leave = async () => {
    // The reply streams before its turn ends: a Ctrl-C then stops the turn and the second only arms "again to leave".
    // Wait (at most 5 s) for the prompt to be the last thing on the screen; a leave meant mid-turn still goes on after.
    for (let i = 0; i < 200 && !/❯ \s*$/.test(out.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "")); i++) await new Promise((r) => setTimeout(r, 25));
    send("\x03");
    await new Promise((r) => setTimeout(r, 150));
    send("\x03");
    return ended();
  };
  return { send, enter, until, ended, leave, out: () => out, child };
}

export const ev = (event: string, data: unknown, id?: string) => `${id ? `id: ${id}\n` : ""}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
export const STATE = (turns: unknown[], busy: unknown = null, revision = 1, workspace = "desk") => ({ ok: true, workspace, revision, snapshot: "a".repeat(64), busy, turns, waiting: [] });

/** A model's answer, as the gateway streams it. */
export function modelSse(content: Array<{ type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown }>) {
  const e = (x: Record<string, unknown>) => `event: ${x.type}\ndata: ${JSON.stringify(x)}\n\n`;
  let out = e({ type: "message_start", message: { id: "m", model: "claude-sonnet-test", usage: { input_tokens: 100, output_tokens: 1 } } });
  content.forEach((b, index) => {
    if (b.type === "text") {
      out += e({ type: "content_block_start", index, content_block: { type: "text", text: "" } });
      out += e({ type: "content_block_delta", index, delta: { type: "text_delta", text: b.text } });
    } else {
      out += e({ type: "content_block_start", index, content_block: { type: "tool_use", id: b.id, name: b.name, input: {} } });
      out += e({ type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.input) } });
    }
    out += e({ type: "content_block_stop", index });
  });
  out += e({ type: "message_delta", delta: { stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn" }, usage: { output_tokens: 5 } });
  out += e({ type: "message_stop" });
  return raw(out, "text/event-stream");
}

export const USAGE = () => ({ credits: { pots: { planUsd: 1, boughtUsd: 5 }, plan: { id: "pro", name: "Pro", paysForTokens: false }, usdPerCredit: 0.01 } });
