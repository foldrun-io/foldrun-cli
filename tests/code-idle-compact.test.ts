import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync, spawn } from "node:child_process";
import { handedBackOrder, guardedFetch, idleExpired, messagesStopCommit, modelInBody, lockStep, withEngineLockAsync, idleFireAt, idleDelay, idleSkip, idleEnabled, idleTtlMs, idleDoneLine, idleFailLine, idleStatusText, summaryHistory, historyTokens, conversationHash, idleReady, idleDeadline, idleHushesBreak, idleSavedText, idleLate, toolsKeyOf, recordLocalMeasure, unseenMessages, withEngineLock } from "../src/code-idle-compact.mjs";
import { IDLE_COMPACT_TOKENS, CACHE_TTL_MS } from "../src/code-hints.mjs";

const MIN = 60_000;
const ok = { enabled: true, headless: false, interactive: true, hasHistory: true, tokens: 50_000 };

test("fire time: ttl - 5 min, half of a short ttl", () => {
  assert.equal(IDLE_COMPACT_TOKENS, 20_000);
  assert.equal(idleFireAt(1000, CACHE_TTL_MS), 1000 + 3.5 * MIN, "five minutes: a minute and a half before it");
  assert.equal(idleFireAt(1000, 60 * MIN), 1000 + 55 * MIN);
  assert.equal(idleFireAt(1000, 10 * MIN), 1000 + 5 * MIN);
  assert.equal(idleFireAt(1000, 4000), 1000 + 4000 - 1500, "a test's 4 s: a margin of a quarter, one and a half of it before");
  assert.equal(idleTtlMs({ FOLDRUN_CODE_CACHE_TTL_MS: "4000" }), 4000);
  assert.equal(idleTtlMs({}), CACHE_TTL_MS);
});

test("delay: from now, 0 when due, null when expired, done, small or unmeasured", () => {
  const m = { at: 10_000 };
  const tokens = 30_000;
  assert.equal(idleDelay({ measure: m, tokens, now: 10_000, ttlMs: 4000 }), 2500);
  assert.equal(idleDelay({ measure: m, tokens, now: 12_500, ttlMs: 4000 }), 0);
  assert.equal(idleDelay({ measure: m, tokens, now: 14_000, ttlMs: 4000 }), null);
  assert.equal(idleDelay({ measure: m, tokens, now: 10_000, ttlMs: 4000, doneFor: 10_000 }), null);
  assert.equal(idleDelay({ measure: m, tokens: 19_999, now: 10_000, ttlMs: 4000 }), null);
  assert.equal(idleDelay({ measure: m, tokens: 20_000, now: 10_000, ttlMs: 4000 }), 2500);
  assert.equal(idleDelay({ measure: null, tokens, now: 0, ttlMs: 4000 }), null);
});

test("skip: size threshold and every reason not to run", () => {
  assert.equal(idleSkip(ok), null);
  assert.equal(idleSkip({ ...ok, tokens: 19_999 }), "small");
  assert.equal(idleSkip({ ...ok, tokens: 20_000 }), null);
  assert.equal(idleSkip({ ...ok, headless: true }), "headless");
  assert.equal(idleSkip({ ...ok, interactive: false }), "headless");
  assert.equal(idleSkip({ ...ok, typing: true }), "typing");
  assert.equal(idleSkip({ ...ok, turnRunning: true }), "turn running");
  assert.equal(idleSkip({ ...ok, listOpen: true }), "list open");
  assert.equal(idleSkip({ ...ok, questionOpen: true }), "question open");
  assert.equal(idleSkip({ ...ok, hasHistory: false }), "no conversation");
  assert.equal(idleSkip({ ...ok, enabled: false }), "off");
});

test("setting and env", () => {
  assert.equal(idleEnabled({}, {}), true);
  assert.equal(idleEnabled({ idleCompact: false }, {}), false);
  assert.equal(idleEnabled({}, { FOLDRUN_CODE_IDLE_COMPACT: "0" }), false);
  assert.equal(idleEnabled({ idleCompact: true }, { FOLDRUN_CODE_IDLE_COMPACT: "1" }), true);
});

test("lines", () => {
  assert.equal(idleDoneLine({ minutes: 55, from: 180_000, to: 9_000 }), "… idle 55m: the conversation was summarised before its cache expired (180k → 9k tokens)");
  assert.match(idleFailLine({ minutes: 55 }), /left as it was/);
  assert.match(idleStatusText({ enabled: true, ranAt: null }), /^on — has not run/);
  assert.match(idleStatusText({ enabled: false, ranAt: 0, now: 3 * MIN }), /^off — last ran 3 min ago/);
  assert.equal(summaryHistory("S").length, 2);
});

test("/compact and the idle path share one helper; the setting round-trips", async () => {
  const src = fs.readFileSync(new URL("../src/commands.mjs", import.meta.url), "utf8");
  assert.equal((src.match(/COMPACT_PROMPT\}/g) ?? []).length, 1, "the summary prompt is sent from one place");
  assert.equal((src.match(/await compactLocal\(/g) ?? []).length, 2, "/compact and the idle path both call it");
  const idle = src.slice(src.indexOf("async function idleCompactNow"));
  assert.match(idle.slice(0, 3500), /compactLocal\(s, "", \{ idle: true/);
  assert.match(src, /name === "\/status" && \/\^compact/);
  // the saved choice: off is kept, on is the default (no entry)
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "idle-compact-"));
  const run = (prefs: object) => spawnSync((process.env.KODER_RUNTIME || process.execPath), ["--input-type=module", "-e", `
    import { readCodePrefs, writeCodePrefs } from ${JSON.stringify(new URL("../src/code-session.mjs", import.meta.url).href)};
    writeCodePrefs(${JSON.stringify(prefs)});
    console.log(JSON.stringify(readCodePrefs()));`], { encoding: "utf8", env: { ...process.env, HOME: home, XDG_CONFIG_HOME: home, FOLDRUN_CONFIG_DIR: home, FOLDRUN_HOME: home } });
  const off = run({ idleCompact: false });
  assert.deepEqual(JSON.parse(off.stdout.trim().split("\n").pop()!).idleCompact, false, off.stderr);
  const on = run({ idleCompact: true });
  assert.equal(JSON.parse(on.stdout.trim().split("\n").pop()!).idleCompact, undefined, on.stderr);
  fs.rmSync(home, { recursive: true, force: true });
});

const msg = (role: string, text: string) => ({ role, content: [{ type: "text", text }] });

test("threshold: the kept conversation is estimated by characters / 4, as engine-compact does (7)", () => {
  assert.equal(historyTokens([]), 0);
  assert.equal(historyTokens(null), 0);
  assert.equal(historyTokens([msg("user", "x".repeat(80))]), 20);
  assert.equal(historyTokens([msg("user", "x".repeat(81))]), 21, "rounded up per message");
  const both = [msg("user", "x".repeat(40_000)), msg("assistant", "y".repeat(40_000))];
  assert.equal(historyTokens(both), 20_000);
  assert.equal(idleSkip({ ...ok, tokens: historyTokens(both) }), null);
  assert.equal(idleSkip({ ...ok, tokens: historyTokens([msg("user", "x".repeat(79_000))]) }), "small");
  const withTools = [{ role: "assistant", content: [{ type: "tool_use", id: "1", name: "Read", input: { file_path: "a" } }, { type: "image" }] }, { role: "user", content: [{ type: "tool_result", tool_use_id: "1", content: "abcd".repeat(10) }] }];
  assert.equal(historyTokens(withTools), Math.ceil((4 + JSON.stringify({ file_path: "a" }).length + 4800) / 4) + 10);
});

test("before the request: account, cache prefix, deadline and the saved file decide (1, 2, 5, 6)", () => {
  const held = [msg("user", "hi"), msg("assistant", "yo")];
  const base = { now: 1000, lastAt: 0, ttlMs: 10 * MIN, model: "m", measureModel: "m", disk: held, held };
  assert.equal(idleReady(base), null);
  // 1: the account or its key slot changed
  assert.equal(idleReady({ ...base, accountMoved: true }), "organization changed");
  // 2: another terminal changed the saved conversation (hash of the JSON), or there is none saved
  assert.equal(idleReady({ ...base, disk: [...held, msg("user", "more")] }), "conversation changed elsewhere");
  assert.equal(idleReady({ ...base, disk: [] }), "conversation changed elsewhere");
  assert.equal(idleReady({ ...base, disk: JSON.parse(JSON.stringify(held)) }), null, "equal by content, not identity");
  assert.equal(conversationHash(held), conversationHash(JSON.parse(JSON.stringify(held))));
  assert.notEqual(conversationHash(held), conversationHash([]));
  // 5: the deadline is the ttl minus a minute; a later start is skipped
  assert.equal(idleDeadline(1000, 10 * MIN), 1000 + 9 * MIN);
  assert.equal(idleReady({ ...base, now: 9 * MIN }), null);
  assert.equal(idleReady({ ...base, now: 9 * MIN + 1 }), "too late");
  // 6: stale measure, another model, other tools
  assert.equal(idleReady({ ...base, stale: true }), "cache prefix changed");
  assert.equal(idleReady({ ...base, modelChanged: true }), "model changed");
  assert.equal(idleReady({ ...base, measureModel: "a", model: "b" }), "model changed");
  // measureModel is what the turn ASKED for: an alias asked and kept (the reply may name a full id) does not skip
  assert.equal(idleReady({ ...base, measureModel: "sonnet", model: "sonnet" }), null);
  // a measure saved by an older version has no asked model: skip
  assert.equal(idleReady({ ...base, measureModel: undefined, model: "b" }), "model changed");
  assert.equal(idleReady({ ...base, toolsChanged: true }), "tools changed");
});

test("the break hint: idle compaction hushes only the local one (10)", () => {
  assert.equal(idleHushesBreak({ ran: true, where: "local" }), true);
  assert.equal(idleHushesBreak({ ran: true, where: "cloud" }), false);
  assert.equal(idleHushesBreak({ ran: false, where: "local" }), false);
});

test("/status compact on while FOLDRUN_CODE_IDLE_COMPACT=0 is saved and says what keeps it off (11)", () => {
  assert.equal(idleSavedText("on", { FOLDRUN_CODE_IDLE_COMPACT: "0" }), "idle compact saved on — FOLDRUN_CODE_IDLE_COMPACT=0 keeps it off in this shell");
  assert.match(idleSavedText("on", {}), /^idle compact on — while you are away/);
  assert.match(idleSavedText("off", { FOLDRUN_CODE_IDLE_COMPACT: "0" }), /^idle compact off/);
  const src = fs.readFileSync(new URL("../src/commands.mjs", import.meta.url), "utf8");
  assert.match(src, /writeCodePrefs\(\{ \.\.\.prefs, idleCompact: want === "on" \}\)\)[\s\S]{0,200}idleSavedText\(/, "the choice is written whatever the env says");
});

test("wiring: keys, tools, messages, saves and side effects follow pass 4", () => {
  const src = fs.readFileSync(new URL("../src/commands.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /idleKeyHook/);
  assert.doesNotMatch(src, /console\.log = \(\) => \{\}/, "no global console muting");
  const keys = src.slice(src.indexOf("function startIdleKeys"), src.indexOf("async function newMessageWaiting"));
  assert.doesNotMatch(keys, /rl\.write|onInt|TYPE_AHEAD_MAX|trim\(|StringDecoder/, "the bytes are never interpreted or replayed through readline");
  assert.match(keys, /keyboard\.handBack\(keys, back\)/, "handed back to the keyboard dispatcher");
  assert.match(keys, /process\.stdin\.unshift\(bytes\)/, "or unshifted onto stdin");
  // 1a: refused at the entry of canUseTool, before any allow path.
  const entry = src.slice(src.indexOf("const canUseTool = (name, input, opts, child, readsOnly) => {"));
  assert.ok(entry.indexOf("s.idleCompacting === true") > 0 && entry.indexOf("s.idleCompacting === true") < entry.indexOf("ownCallStarts()"));
  // 1b: a tool block in the stream aborts the idle request.
  assert.match(src, /idle && m\.type === "stream_event" && m\.event\?\.type === "content_block_start" && \(m\.event\.content_block\?\.type === "tool_use" \|\| m\.event\.content_block\?\.type === "server_tool_use"\)/);
  assert.match(src, /Answer with text only: call no tool\./);
  // 2, 3: one lock for every writer; the idle commit compares inside it; a failed save restores memory.
  const save = src.slice(src.indexOf("function saveEngineConversation"), src.indexOf("function saveEngineConversation") + 900);
  assert.match(save, /withEngineLock\(`\$\{file\}\.lock`/);
  assert.match(save, /o\.expect !== undefined && conversationHash\(readEngineConversation\(s\)\) !== o\.expect/);
  assert.match(src, /commitIdleConversation\(s, s\.localHistory, \{ expect: o\.heldHash, signal: o\.signal, lastLook: o\.lastLook \}\)[\s\S]*?if \(!saved\) \{\s*restore\(\);/);
  // 6, 7, 8
  assert.match(src, /idleLate\(Date\.now\(\), Number\(s\.measure\?\.local\?\.at\) \|\| 0, idleTtlMs\(\)\)/, "re-checked right before the request");
  assert.match(src, /if \(o\.lastLook && \(await o\.lastLook\(\)\)\) return false;/);
  assert.match(src, /rewindTurn = idle \? 0 : rewindNextTurn\(rewindJournal\)/);
  assert.match(src, /if \(idle && !paid\) \{\s*s\.idleNotSent = true;/);
  assert.match(src, /const console = s\.idleCompacting === true \? QUIET_CONSOLE : globalThis\.console;/);
  assert.match(src, /watchMessages\(s, \(\) => \{\}, \{ silent: stop \}\)/);
});

test("the prefix key covers the system prompt; it is recorded only with the measurement (5)", () => {
  const base = { tools: ["Read"], extraTools: [{ name: "x", description: "d", input_schema: {} }], serverTools: [], model: "m", systemPrompt: "A" };
  assert.equal(toolsKeyOf(base), toolsKeyOf({ ...base }));
  assert.notEqual(toolsKeyOf(base), toolsKeyOf({ ...base, systemPrompt: "A + AGENTS.md" }));
  assert.notEqual(toolsKeyOf(base), toolsKeyOf({ ...base, model: "n" }));
  const s: any = { model: "m", lastToolsKey: "old" };
  assert.equal(recordLocalMeasure(s, { lastInput: 0, toolsKey: "new" }), false, "no usage read: nothing recorded");
  assert.equal(s.lastToolsKey, "old");
  assert.equal(s.measure, undefined);
  assert.equal(recordLocalMeasure(s, { lastInput: 500, at: 7, toolsKey: "new" }), true);
  assert.equal(s.lastToolsKey, "new");
  assert.deepEqual(s.measure.local, { tokens: 500, model: undefined, sent: undefined, asked: "m", at: 7 });
});

test("deadline: past it is late; the done line then says the cache had just expired (6)", () => {
  assert.equal(idleLate(idleDeadline(0, 20_000) + 1, 0, 20_000), true);
  assert.equal(idleLate(idleDeadline(0, 20_000), 0, 20_000), false);
  assert.match(idleDoneLine({ minutes: 55, from: 180_000, to: 9_000, late: true }), /summarised \(its cache had just expired; 180k → 9k tokens\)/);
  assert.doesNotMatch(idleDoneLine({ minutes: 55, from: 180_000, to: 9_000, late: true }), /before its cache expired/);
});

test("a waiting message not shown or said is unseen (7)", () => {
  const s: any = { shownMessages: new Set(["a"]), messagesSaid: new Set(["b"]) };
  assert.deepEqual(unseenMessages([{ id: "a" }, { id: "b" }, { id: "c" }, {}], s).map((m: any) => m.id), ["c"]);
  assert.deepEqual(unseenMessages([], s), []);
});

test("engine lock: a second writer waits for the first; a stale lock is taken; a held one makes it give up (2)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-lock-"));
  const lock = path.join(dir, "c.json.lock");
  const mod = new URL("../src/code-idle-compact.mjs", import.meta.url).href;
  // Another process holds it for 500 ms.
  const child = spawn((process.env.KODER_RUNTIME || process.execPath), ["-e", `import(${JSON.stringify(mod)}).then(({ withEngineLock }) => withEngineLock(${JSON.stringify(lock)}, () => { process.stdout.write("held\\n"); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500); }))`]);
  await new Promise<void>((res, rej) => { child.stdout.on("data", (d) => String(d).includes("held") && res()); child.on("error", rej); child.on("close", () => res()); });
  const t0 = performance.now();
  const r = withEngineLock(lock, () => "mine");
  assert.deepEqual(r, { locked: true, value: "mine" });
  assert.ok(performance.now() - t0 >= 250, `it waited (${performance.now() - t0} ms)`);
  assert.equal(fs.existsSync(lock), false, "released");
  // Fresh and held by a live process (pid 1 exists on this host): give up, the function never runs.
  fs.writeFileSync(lock, JSON.stringify({ pid: 1, host: os.hostname(), at: Date.now(), token: "x" }));
  let ran = false;
  assert.deepEqual(withEngineLock(lock, () => (ran = true), { maxWaitMs: 100, waitMs: 10 }), { locked: false, reason: "busy" });
  assert.equal(ran, false);
  assert.ok(fs.existsSync(lock), "another's lock is left alone");
  fs.unlinkSync(lock);
  child.kill();
});

const deadPid = () => {
  const r = spawnSync((process.env.KODER_RUNTIME || process.execPath), ["-e", "process.stdout.write(String(process.pid))"]);
  return Number(String(r.stdout));
};

test("lock (2): a dead holder on this host is taken over, however fresh its lock; a live one is waited for, never taken by age", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-lock-dead-"));
  const lock = path.join(dir, "c.json.lock");
  fs.writeFileSync(lock, JSON.stringify({ pid: deadPid(), host: os.hostname(), at: Date.now(), token: "x" }));
  assert.deepEqual(withEngineLock(lock, () => "mine"), { locked: true, value: "mine" }, "dead pid, fresh lock: taken");
  assert.deepEqual(fs.readdirSync(dir), [], "no .dead file is left");
  // Live holder (this process), a very old lock: still held, never taken by age alone.
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, host: os.hostname(), at: Date.now() - 3_600_000, token: "x" }));
  const t0 = performance.now();
  assert.deepEqual(withEngineLock(lock, () => 1, { maxWaitMs: 300, waitMs: 20 }), { locked: false, reason: "busy" });
  assert.ok(performance.now() - t0 >= 250, "it waited for the live holder");
  assert.ok(fs.existsSync(lock));
  // Another host: age over 60 s is dead, younger is not.
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, host: "elsewhere", at: Date.now() - 10_000, token: "x" }));
  assert.deepEqual(withEngineLock(lock, () => 1, { maxWaitMs: 100, waitMs: 10 }), { locked: false, reason: "busy" });
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, host: "elsewhere", at: Date.now() - 61_000, token: "x" }));
  assert.deepEqual(withEngineLock(lock, () => 2), { locked: true, value: 2 });
});

test("lock (2): two contenders for a dead holder's lock — never both inside, both get their turn", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-lock-two-"));
  const lock = path.join(dir, "c.json.lock");
  const log = path.join(dir, "log");
  fs.writeFileSync(lock, JSON.stringify({ pid: deadPid(), host: os.hostname(), at: Date.now(), token: "x" }));
  const mod = new URL("../src/code-idle-compact.mjs", import.meta.url).href;
  const code = `import(${JSON.stringify(mod)}).then(({ withEngineLock }) => { const r = withEngineLock(${JSON.stringify(lock)}, () => { const fs = require("node:fs"); fs.appendFileSync(${JSON.stringify(log)}, "in\\n"); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150); fs.appendFileSync(${JSON.stringify(log)}, "out\\n"); }); process.exit(r.locked ? 0 : 3); })`;
  const run = () => new Promise<number>((res) => spawn((process.env.KODER_RUNTIME || process.execPath), ["-e", code.replace('require("node:fs")', 'process.getBuiltinModule("node:fs")')]).on("close", (c) => res(c ?? -1)));
  const codes = await Promise.all([run(), run()]);
  assert.deepEqual(codes, [0, 0]);
  assert.equal(fs.readFileSync(log, "utf8"), "in\nout\nin\nout\n", "the sections never overlapped");
  assert.deepEqual(fs.readdirSync(dir).sort(), ["log"], "no lock and no .dead file is left");
});

test("hand-back order (3): bytes handed back go before later ones — A handed back, B held → AB", () => {
  assert.deepEqual(handedBackOrder(["A"], [], ["B"]), ["A", "B"]);
  assert.deepEqual(handedBackOrder(["A"], ["B"], ["C"]), ["A", "B", "C"], "the rest of a replay sits between");
  const src = fs.readFileSync(new URL("../src/commands.mjs", import.meta.url), "utf8");
  assert.match(src, /held = handedBackOrder\(bufs, rest, held\)/);
  assert.doesNotMatch(src, /for \(const b of bufs\) \{\s*held\.push\(b\)/, "no append after later bytes");
});

test("compactLocal (4): the inner turn saves nothing; failure restores history, measure and tools key together", () => {
  const src = fs.readFileSync(new URL("../src/commands.mjs", import.meta.url), "utf8");
  const body = src.slice(src.indexOf("async function compactLocal"), src.indexOf("/** /status context"));
  assert.match(src, /if \(s\.deferSave === true \|\| s\.idleCompacting === true\) return true;/, "every save inside the turn is deferred");
  assert.match(body, /s\.deferSave = true/);
  assert.match(body, /delete s\.deferSave/);
  assert.doesNotMatch(body.replace(/\/\/.*$/gm, ""), /saveEngineConversation\(s, had\)/, "no save of the old history on failure");
  assert.equal((body.match(/saveEngineConversation\(/g) ?? []).length, 1, "one save: the summary");
  const restore = body.slice(body.indexOf("const restore = () =>"), body.indexOf("if (o.idle) s.idleCompacting"));
  assert.match(restore, /s\.localHistory = had/);
  assert.match(restore, /s\.measure\.local = measured/);
  assert.match(restore, /s\.lastToolsKey = toolsKeyBefore/);
  assert.match(body, /Not finished:[\s\S]*restore\(\);/);
});

test("final message look (5): an unknown answer cancels the commit", () => {
  const s: any = {};
  assert.equal(messagesStopCommit(null, s), true, "timeout");
  assert.equal(messagesStopCommit("<html>", s), true, "malformed");
  assert.equal(messagesStopCommit({}, s), true, "no list");
  assert.equal(messagesStopCommit({ messages: "x" }, s), true);
  assert.equal(messagesStopCommit({ messages: [] }, s), false);
  assert.equal(messagesStopCommit({ messages: [{ id: "m1" }] }, s), true);
  const src = fs.readFileSync(new URL("../src/commands.mjs", import.meta.url), "utf8");
  const look = src.slice(src.indexOf("async function newMessageWaiting"), src.indexOf("async function idleCompactNow"));
  assert.match(look, /return messagesStopCommit\(got, s\);\s*\} catch \{\s*return true;/, "an error is unknown too");
});

test("deadline (6): checked before EVERY dispatch, retries included; the late wording uses the real expiry", async () => {
  let now = 1_000;
  const sent: string[] = [];
  const real: any = async (u: string) => { sent.push(u); return new Response("x", { headers: { "foldrun-server-tools": "none" } }); };
  const stops: string[] = [];
  const url = "http://gw/v1/messages";
  const f = guardedFetch(real, { url, idle: true, model: "m", late: () => now > 2_000, stop: (r) => stops.push(r) });
  const init = { body: JSON.stringify({ model: "m" }) };
  await f(url, init);
  now = 1_500;
  await f(url, init); // a retry before the deadline goes
  now = 2_001;
  await assert.rejects(() => f(url, init), /too late/);
  assert.deepEqual(sent, [url, url], "the third dispatch was never made");
  assert.deepEqual(stops, ["late"]);
  await f("http://elsewhere/x"); // other requests are not the guard's
  assert.equal(sent.length, 3);
  // Wording: past the start deadline but before the expiry is not "expired".
  assert.equal(idleLate(idleDeadline(0, 20_000) + 1, 0, 20_000), true);
  assert.equal(idleExpired(idleDeadline(0, 20_000) + 1, 0, 20_000), false);
  assert.equal(idleExpired(20_001, 0, 20_000), true);
  const src = fs.readFileSync(new URL("../src/commands.mjs", import.meta.url), "utf8");
  assert.match(src, /late: idleExpired\(Date\.now\(\), Number\(at\) \|\| 0, idleTtlMs\(\)\)/);
});

test("gateway header (1): a response without foldrun-server-tools: none ends the request and is a failed attempt", async () => {
  const url = "http://gw/v1/messages";
  const stops: string[] = [];
  let cancelled = false;
  const body = new ReadableStream({ cancel() { cancelled = true; } });
  const f = guardedFetch((async () => new Response(body, { headers: {} })) as any, { url, idle: true, model: "m", late: () => false, stop: (r) => stops.push(r) });
  await assert.rejects(() => f(url, { body: JSON.stringify({ model: "m" }) }), /does not honour/);
  assert.deepEqual(stops, ["gateway"]);
  assert.equal(cancelled, true, "the body was never read");
  const ok = guardedFetch((async () => new Response("x", { headers: { "foldrun-server-tools": "none" } })) as any, { url, idle: true, model: "m", late: () => false, stop: (r) => stops.push(r) });
  assert.equal((await ok(url, { body: JSON.stringify({ model: "m" }) })).status, 200);
  const src = fs.readFileSync(new URL("../src/commands.mjs", import.meta.url), "utf8");
  assert.match(src, /ANTHROPIC_CUSTOM_HEADERS: \[own\.ANTHROPIC_CUSTOM_HEADERS, `\$\{SERVER_TOOLS_NONE\}: none`\]/, "the request header");
  assert.match(src, /if \(reason === "gateway"\) s\.idleGatewayOff = true;/);
  assert.match(src, /enabled: idleEnabled\(readCodePrefs\(\)\) && s\?\.idleGatewayOff !== true/, "not armed again");
});

test("sign-in lookup (8): idle compaction prints nothing; no credential is a silent unsent attempt", () => {
  const src = fs.readFileSync(new URL("../src/commands.mjs", import.meta.url), "utf8");
  const key = src.slice(src.indexOf("async function localKeyFor"), src.indexOf("/** A key made as an account key"));
  assert.match(key, /const console = s\.idleCompacting === true \? QUIET_CONSOLE : globalThis\.console;/);
  assert.match(src, /engineKey = idle \? await slowStep\("key", localKeyFor\(s, cancel\)\)\.catch\(\(\) => null\) : await slowStep\("key", localKeyFor\(s, cancel\)\);\s*if \(idle && !engineKey\) \{\s*s\.idleNotSent = true;\s*return;/);
});

// ---------------------------------------------------------------- pass 6

const lockCtx = (extra: any = {}) => ({ token: `t-${Math.random()}`, host: os.hostname(), now: Date.now, foreignStaleMs: 60_000, ...extra });
const deadLock = (lock: string) => fs.writeFileSync(lock, JSON.stringify({ pid: deadPid(), host: os.hostname(), at: Date.now(), token: "dead" }));

test("lock takeover (1): A and B both see a dead lock, B takes over — A never touches B's live lock; C never gets in", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-lock-abc-"));
  const lock = path.join(dir, "c.json.lock");
  deadLock(lock);
  let ranA = false;
  let b: string | undefined;
  let c: string | undefined;
  const bCtx = lockCtx();
  const ra = withEngineLock(lock, () => (ranA = true), {
    maxWaitMs: 300,
    waitMs: 10,
    hook: (name) => {
      if (name !== "dead-seen" || b) return;
      // A has judged the lock dead and has not yet taken the guard: B takes over completely, and C looks.
      b = lockStep(lock, bCtx);
      c = lockStep(lock, lockCtx());
    },
  });
  assert.equal(b, "have", "B took over the dead lock");
  assert.equal(c, "wait", "C is not let in while B holds it");
  assert.deepEqual(ra, { locked: false, reason: "busy" }, "A waited, and gave up: B is live");
  assert.equal(ranA, false);
  assert.equal(JSON.parse(fs.readFileSync(lock, "utf8")).token, bCtx.token, "B's lock is untouched");
  assert.deepEqual(fs.readdirSync(dir), ["c.json.lock"], "no guard and no .dead file left");
});

test("lock takeover (1): with the guard held, a contender waits and never steals; the lock is not touched", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-lock-guard-"));
  const lock = path.join(dir, "c.json.lock");
  deadLock(lock);
  const before = fs.readFileSync(lock, "utf8");
  let inner: string | undefined;
  let innerLock: string | undefined;
  const r = withEngineLock(lock, () => 1, {
    maxWaitMs: 150,
    waitMs: 10,
    hook: (name) => {
      if (name !== "guarded" || inner) return;
      // A holds the guard: B and C cannot take it, and so cannot rename or create.
      inner = lockStep(lock, lockCtx()) + "/" + lockStep(lock, lockCtx());
      innerLock = fs.readFileSync(lock, "utf8");
    },
  });
  assert.equal(inner, "wait/wait");
  assert.equal(innerLock, before, "the dead lock was not renamed by a contender without the guard");
  assert.deepEqual(r, { locked: true, value: 1 }, "A, the guard's holder, took over after all");
  assert.deepEqual(fs.readdirSync(dir), [], "lock released, guard and .dead removed");
});

test("lock takeover (1): the guard's holder re-reads and renames nothing when the lock is no longer the dead one", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-lock-reread-"));
  const lock = path.join(dir, "c.json.lock");
  deadLock(lock);
  const live = JSON.stringify({ pid: process.pid, host: os.hostname(), at: Date.now(), token: "live-owner" });
  const r = withEngineLock(lock, () => 1, {
    maxWaitMs: 200,
    waitMs: 10,
    hook: (name) => {
      if (name === "guarded") fs.writeFileSync(lock, live); // another took it over and holds it live, between the look and the guard
    },
  });
  assert.deepEqual(r, { locked: false, reason: "busy" });
  assert.equal(fs.readFileSync(lock, "utf8"), live, "the live owner's lock stays");
});

test("lock takeover (1): a guard held by a dead process (older than 5 s) is removed by unlink and the takeover goes on", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-lock-deadguard-"));
  const lock = path.join(dir, "c.json.lock");
  const guard = `${lock}.steal`;
  deadLock(lock);
  fs.writeFileSync(guard, JSON.stringify({ pid: deadPid(), host: os.hostname(), at: Date.now(), token: "g" }));
  // Fresh: not removable yet; the contender waits and gives up, the lock is not touched.
  assert.deepEqual(withEngineLock(lock, () => 1, { maxWaitMs: 100, waitMs: 10 }), { locked: false, reason: "busy" });
  assert.ok(fs.existsSync(guard) && fs.existsSync(lock));
  const old = new Date(Date.now() - 10_000);
  fs.utimesSync(guard, old, old);
  assert.deepEqual(withEngineLock(lock, () => 2, { maxWaitMs: 2_000, waitMs: 10 }), { locked: true, value: 2 });
  assert.deepEqual(fs.readdirSync(dir), []);
  // A live holder's guard is never removed, however old.
  fs.writeFileSync(guard, JSON.stringify({ pid: process.pid, host: os.hostname(), at: 0, token: "g" }));
  fs.utimesSync(guard, old, old);
  deadLock(lock);
  assert.deepEqual(withEngineLock(lock, () => 3, { maxWaitMs: 100, waitMs: 10 }), { locked: false, reason: "busy" });
  assert.ok(fs.existsSync(guard));
});

test("lock retries (2): a persistent filesystem error fails at once; every other retry is bounded by maxWaitMs and pauses", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-lock-err-"));
  // A directory at the lock path.
  const asDir = path.join(dir, "d.lock");
  fs.mkdirSync(asDir);
  let t0 = performance.now();
  assert.deepEqual(withEngineLock(asDir, () => 1, { maxWaitMs: 1_000, waitMs: 10 }), { locked: false, reason: "error" });
  assert.ok(performance.now() - t0 < 500, "failed at once, did not spin");
  t0 = performance.now();
  assert.deepEqual(await withEngineLockAsync(asDir, () => 1, { maxWaitMs: 1_000, waitMs: 10 }), { locked: false, reason: "error" });
  assert.ok(performance.now() - t0 < 500);
  // A link to nothing.
  const dangling = path.join(dir, "l.lock");
  fs.symlinkSync(path.join(dir, "nowhere"), dangling);
  assert.deepEqual(withEngineLock(dangling, () => 1, { maxWaitMs: 1_000, waitMs: 10 }), { locked: false, reason: "error" });
  // No permission to create (a missing folder is the same kind: ENOENT on create).
  assert.deepEqual(withEngineLock(path.join(dir, "no", "such", "x.lock"), () => 1, { maxWaitMs: 1_000, waitMs: 10 }), { locked: false, reason: "error" });
  // A directory in the guard's place, with a dead lock: fails at once too.
  const lock = path.join(dir, "c.lock");
  deadLock(lock);
  fs.mkdirSync(`${lock}.steal`);
  t0 = performance.now();
  assert.deepEqual(withEngineLock(lock, () => 1, { maxWaitMs: 1_000, waitMs: 10 }), { locked: false, reason: "error" });
  assert.ok(performance.now() - t0 < 500);
  // A live holder: bounded by maxWaitMs, not faster and not endless.
  const live = path.join(dir, "live.lock");
  fs.writeFileSync(live, JSON.stringify({ pid: process.pid, host: os.hostname(), at: Date.now(), token: "x" }));
  t0 = performance.now();
  assert.deepEqual(withEngineLock(live, () => 1, { maxWaitMs: 200, waitMs: 20 }), { locked: false, reason: "busy" });
  const took = performance.now() - t0;
  assert.ok(took >= 150 && took < 1_000, `bounded (${took} ms)`);
  // And the source: every retry path goes through the one loop that checks and pauses.
  const src = fs.readFileSync(new URL("../src/code-idle-compact.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /\bcontinue;/, "no retry that skips the wait check");
});

test("idle lock (3): the wait is async and cancelled by the signal; the checks run after the lock, before compare+write", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-lock-async-"));
  const lock = path.join(dir, "c.json.lock");
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, host: os.hostname(), at: Date.now(), token: "x" }));
  const ctl = new AbortController();
  let ticks = 0;
  const timer = setInterval(() => ticks++, 5); // the event loop keeps turning while it waits
  setTimeout(() => ctl.abort(), 120);
  const t0 = performance.now();
  const r = await withEngineLockAsync(lock, () => "never", { maxWaitMs: 5_000, waitMs: 20, signal: ctl.signal });
  clearInterval(timer);
  assert.deepEqual(r, { locked: false, reason: "cancelled" });
  assert.ok(performance.now() - t0 < 1_000, "ended by the abort, not by maxWaitMs");
  assert.ok(ticks >= 5, `not blocked (${ticks} ticks)`);
  assert.ok(fs.existsSync(lock), "another's lock is left alone");
  fs.unlinkSync(lock);
  // Once held, fn (async) runs inside it, and the lock goes after.
  const seen: string[] = [];
  const got = await withEngineLockAsync(lock, async () => { seen.push(fs.existsSync(lock) ? "held" : "free"); await new Promise((r) => setTimeout(r, 10)); return 7; });
  assert.deepEqual(got, { locked: true, value: 7 });
  assert.deepEqual(seen, ["held"]);
  assert.equal(fs.existsSync(lock), false);
  // The idle commit: no Atomics.wait, and the poll and cancel check are inside the lock, before compare+write.
  const src = fs.readFileSync(new URL("../src/commands.mjs", import.meta.url), "utf8");
  const commit = src.slice(src.indexOf("async function commitIdleConversation"), src.indexOf("Inside the folder however the path is read"));
  assert.doesNotMatch(commit, /withEngineLock\(|Atomics/);
  assert.match(commit, /withEngineLockAsync\([\s\S]*o\.lastLook\(\)[\s\S]*stopped\(\)\) return false;\s*if \(conversationHash\(readEngineConversation\(s\)\) !== o\.expect\) return false;\s*writePrivate/);
  assert.match(commit, /signal: o\.signal/);
  assert.doesNotMatch(src.slice(src.indexOf("async function compactLocal"), src.indexOf("/** /status context")), /await o\.lastLook\(\)\) return undo/, "no poll before the lock");
});

test("final poll (5): any entry without a usable string id makes it inconclusive → cancel", () => {
  const s: any = { shownMessages: new Set(["m1"]) };
  assert.equal(messagesStopCommit({ messages: [{ id: "m1" }] }, s), false, "all seen, all with ids: fine");
  assert.equal(messagesStopCommit({ messages: [{ id: "m1" }, {}] }, s), true, "no id");
  assert.equal(messagesStopCommit({ messages: [{ id: "m1" }, { id: 7 }] }, s), true, "number id");
  assert.equal(messagesStopCommit({ messages: [{ id: "m1" }, { id: "" }] }, s), true, "empty id");
  assert.equal(messagesStopCommit({ messages: [{ id: "m1" }, null] }, s), true, "not an object");
  assert.equal(messagesStopCommit({ messages: [{ id: "m1" }, "x"] }, s), true);
});

test("model in the key (6): the model SENT is read from the request body, recorded on the measure, hashed; idle must send the same", async () => {
  const url = "http://gw/v1/messages";
  const seen: any[] = [];
  const real: any = async () => new Response("x", { headers: { "foldrun-server-tools": "none" } });
  // A normal turn: recorded, nothing else watched.
  const rec = guardedFetch(real, { url, sent: (m) => seen.push(m), stop: () => assert.fail("a normal turn stops nothing") });
  await rec(url, { method: "POST", body: JSON.stringify({ model: "foldrun/default", messages: [] }) });
  await rec(url, { method: "POST", body: "not json" });
  await rec("http://elsewhere/x", { body: JSON.stringify({ model: "other" }) });
  assert.deepEqual(seen, ["foldrun/default", undefined]);
  assert.equal(modelInBody(Buffer.from(JSON.stringify({ model: "m" }))), "m");
  // The measure keeps it, and the key hashes it (no alias resolution).
  const s: any = { model: "sonnet" };
  recordLocalMeasure(s, { lastInput: 10, sent: "foldrun/default", at: 1, toolsKey: "k" });
  assert.equal(s.measure.local.sent, "foldrun/default");
  const base = { tools: ["Read"], extraTools: [], serverTools: [], systemPrompt: "A" };
  assert.notEqual(toolsKeyOf({ ...base, model: "foldrun/default" }), toolsKeyOf({ ...base, model: "foldrun/other" }));
  assert.equal(toolsKeyOf({ ...base, model: "x" }), toolsKeyOf({ ...base, model: "x" }));
  // Idle: the same model goes; another is stopped before any dispatch.
  const stops: string[] = [];
  let sentUp = 0;
  const idle = guardedFetch((async () => { sentUp++; return new Response("x", { headers: { "foldrun-server-tools": "none" } }); }) as any, { url, idle: true, late: () => false, model: "foldrun/default", stop: (r) => stops.push(r) });
  assert.equal((await idle(url, { body: JSON.stringify({ model: "foldrun/default" }) })).status, 200);
  await assert.rejects(() => idle(url, { body: JSON.stringify({ model: "foldrun/other" }) }), /another model/);
  await assert.rejects(() => idle(url, { body: "?" }), /another model/);
  assert.deepEqual(stops, ["model", "model"]);
  assert.equal(sentUp, 1);
  const src = fs.readFileSync(new URL("../src/commands.mjs", import.meta.url), "utf8");
  assert.match(src, /recordLocalMeasure\(s, \{ lastInput: used\.lastInput, model: used\.lastModel, sent: sentModels\.size > 1 \? null : sentModel,/);
  assert.match(src, /guard\.model = typeof s\.measure\?\.local\?\.sent === "string"/);
  assert.match(src, /toolsKeyOf\(\{ \.\.\.toolsOptsNow, model: s\.measure\?\.local\?\.sent \}\)/);
});

test("relay (4): the idle checks hold at the relay's upstream fetch — deadline, header forwarded, echo decided from the headers", async (t) => {
  const { startRelay } = await import("../src/model-relay.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-relay-"));
  const upstream: any[] = [];
  let bodyRead = false;
  let cancelled = false;
  let echo = true;
  const fetchImpl: any = async (u: string, init: any) => {
    upstream.push({ u, headers: init.headers, body: String(init.body) });
    const stream = new ReadableStream({
      pull(c) { bodyRead = true; c.enqueue(new TextEncoder().encode("data")); c.close(); },
      cancel() { cancelled = true; },
    }, { highWaterMark: 0 });
    return new Response(stream, { status: 200, headers: echo ? { "foldrun-server-tools": "none", "content-type": "text/plain" } : { "content-type": "text/plain" } });
  };
  // Listening on loopback is not allowed in some sandboxes: say so rather than fail (run it outside: npm test does).
  const relay: any = await startRelay({ dir, fetchImpl, stallMs: 5_000, idleMs: 5_000 }).catch((e: any) => (e?.code === "EPERM" ? null : Promise.reject(e)));
  if (!relay) return void t.skip("cannot listen on 127.0.0.1 here");
  relay.set({ main: "m", origin: "http://up.invalid", key: "k" });
  const call = (model: string) => fetch(`${relay.baseUrl}/v1/messages`, { method: "POST", headers: { "x-api-key": relay.secret, "content-type": "application/json" }, body: JSON.stringify({ model }) });
  const stops: string[] = [];
  let late = false;
  relay.setIdle({ late: () => late, model: "m1", stop: (r: string) => stops.push(r) });
  // Allowed: the header goes upstream (set by the relay even if the engine's did not come), the reply passes.
  const ok = await call("m1");
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), "data");
  assert.equal(upstream.length, 1);
  assert.equal(upstream[0].headers["foldrun-server-tools"], "none");
  // Late: never dispatched.
  late = true;
  const l = await call("m1");
  assert.equal(l.status, 502);
  assert.equal(l.headers.get("x-relay-idle-stop"), "late");
  assert.equal(upstream.length, 1, "the deadline passed before the upstream dispatch");
  late = false;
  // Another model than the cache's: never dispatched.
  assert.equal((await call("m2")).headers.get("x-relay-idle-stop"), "model");
  assert.equal(upstream.length, 1);
  // No echo upstream: decided from the headers, the body is cancelled, never read.
  echo = false;
  bodyRead = false;
  const g = await call("m1");
  assert.equal(g.status, 502);
  assert.equal(g.headers.get("x-relay-idle-stop"), "gateway");
  assert.equal(cancelled, true, "the upstream body was cancelled");
  assert.equal(bodyRead, false, "and not buffered");
  assert.deepEqual(stops, ["late", "model", "gateway"]);
  // Not idle any more: the relay passes everything as before, and adds no header.
  relay.setIdle(null);
  echo = false;
  assert.equal((await call("m2")).status, 200);
  assert.equal(upstream.at(-1).headers["foldrun-server-tools"], undefined);
  // The engine side of it: a relay stop is not the gateway's fault (no second stop, no gateway-off).
  const guardStops: string[] = [];
  const f = guardedFetch((async () => new Response("x", { status: 502, headers: { "x-relay-idle-stop": "late" } })) as any, { url: "http://r/v1/messages", idle: true, late: () => false, model: "m1", stop: (r) => guardStops.push(r) });
  await assert.rejects(() => f("http://r/v1/messages", { body: JSON.stringify({ model: "m1" }) }), /stopped at the model relay/);
  assert.deepEqual(guardStops, []);
  const src = fs.readFileSync(new URL("../src/commands.mjs", import.meta.url), "utf8");
  assert.match(src, /s\.modelRelay\?\.setIdle\?\.\(guard\)/);
  assert.match(src, /s\.modelRelay\?\.setIdle\?\.\(null\)/);
  relay.close();
});

test("sent model (2): more than one distinct model in a turn records sent as null, and idle compaction skips", () => {
  const s: any = { model: "m1" };
  recordLocalMeasure(s, { lastInput: 10, sent: null, at: 1, toolsKey: "k" });
  assert.equal(s.measure.local.sent, undefined);
  const src = fs.readFileSync(new URL("../src/commands.mjs", import.meta.url), "utf8");
  assert.match(src, /if \(m !== undefined\) sentModels\.add\(m\)/);
  assert.match(src, /typeof s\.measure\.local\.sent !== "string"/);
});

test("lock loops (3): the sleep is capped at the remaining budget", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-lock-cap-"));
  const lock = path.join(dir, "c.lock");
  fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, host: os.hostname(), at: Date.now(), token: "x" }));
  let t0 = performance.now();
  assert.deepEqual(withEngineLock(lock, () => 1, { maxWaitMs: 5, waitMs: 150 }), { locked: false, reason: "busy" });
  assert.ok(performance.now() - t0 < 100, `sync took ${performance.now() - t0} ms`);
  t0 = performance.now();
  assert.deepEqual(await withEngineLockAsync(lock, () => 1, { maxWaitMs: 5, waitMs: 150 }), { locked: false, reason: "busy" });
  assert.ok(performance.now() - t0 < 100, `async took ${performance.now() - t0} ms`);
});

test("lock guard (4): a dangling .steal fails at once as an error", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-lock-dangle-"));
  const lock = path.join(dir, "c.lock");
  deadLock(lock);
  fs.symlinkSync(path.join(dir, "nowhere"), `${lock}.steal`);
  const t0 = performance.now();
  assert.deepEqual(withEngineLock(lock, () => 1, { maxWaitMs: 2_000, waitMs: 50 }), { locked: false, reason: "error" });
  assert.ok(performance.now() - t0 < 500);
});

test("idle (pass 8): a relay-local 502 is returned intact, sent once, gateway not marked off", async () => {
  const url = "http://r/v1/messages";
  let sentUp = 0;
  const stops: string[] = [];
  const f = guardedFetch((async () => { sentUp++; return new Response("x", { status: 502, headers: { "x-relay-local": "1", "x-should-retry": "false" } }); }) as any, { url, idle: true, late: () => false, model: "m1", stop: (r) => stops.push(r) });
  const res = await f(url, { body: JSON.stringify({ model: "m1" }) });
  assert.equal(res.status, 502);
  assert.equal(res.headers.get("x-should-retry"), "false");
  assert.equal(sentUp, 1);
  assert.deepEqual(stops, []);
});

test("lock loops (4): the budget is checked before every later attempt", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-lock-late-"));
  const lock = path.join(dir, "c.lock");
  for (const asyncMode of [false, true]) {
    let ran = false;
    let now = 1_000;
    let calls = 0;
    const realNow = Date.now;
    Date.now = () => now;
    try {
      const o = { maxWaitMs: 100, waitMs: 10, hook: undefined };
      // The lock is held at the first look (a live owner) and free at the second, which comes after the budget.
      fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, host: os.hostname(), at: now, token: "x" }));
      const orig = fs.readFileSync;
      (fs as any).readFileSync = (...a: any[]) => {
        if (a[0] === lock) { calls++; now += 500; fs.rmSync(lock, { force: true }); }
        return (orig as any)(...a);
      };
      try {
        const r = asyncMode ? await withEngineLockAsync(lock, () => (ran = true), o) : withEngineLock(lock, () => (ran = true), o);
        assert.deepEqual(r, { locked: false, reason: "busy" });
      } finally {
        (fs as any).readFileSync = orig;
      }
    } finally {
      Date.now = realNow;
      fs.rmSync(lock, { force: true });
    }
    assert.equal(ran, false);
    assert.equal(calls, 1, "one attempt only");
  }
});

test("the summary kept aside is offered only after the cache really expired, on the conversation it summarised, at a terminal (6 Dec 2026)", async () => {
  const { asideOffer, asideQuestion, asideChoice } = await import("../src/code-idle-compact.mjs");
  const aside = { text: "what we did", heldHash: "h1", at: 10 * MIN };
  const base = { aside, hash: "h1", now: 16 * MIN, ttlMs: 5 * MIN, interactive: true };
  assert.equal(asideOffer(base), true);
  assert.equal(asideOffer({ ...base, now: 14 * MIN }), false, "back before the summary's own call let the cache go: nothing asked");
  assert.equal(asideOffer({ ...base, hash: "h2" }), false, "the conversation moved on: the summary is not of it");
  assert.equal(asideOffer({ ...base, interactive: false }), false);
  assert.equal(asideOffer({ ...base, aside: null }), false);
  const q = asideQuestion({ minutes: 12, fullTokens: 120_000, fullCost: "$0.36", summaryTokens: 9_000, summaryCost: "$0.03" });
  assert.match(q[0], /^back after 12 min: the cache has expired, so this message reads the conversation again — about 120k tokens \(~\$0\.36\)\.$/);
  assert.match(q[1], /about 9k tokens \(~\$0\.03\)/);
  assert.equal(asideChoice("s"), "summary");
  assert.equal(asideChoice(" Summary "), "summary");
  assert.equal(asideChoice(""), "continue", "Enter keeps the conversation");
  assert.equal(asideChoice("no"), "continue");
});
