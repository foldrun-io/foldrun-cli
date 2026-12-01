// The project's shared session (FOL-550): one coding agent of the project
// that any editor takes turns with, one at a time, and every member reads —
// the same history for all. Choices of `foldrun sessions` and of koder's
// `/sessions` (no new top-level command, owner lock 24 Nov 2026):
//
//   share <email>          let someone in: invited to the project as an editor when they are not in it, then
//                          one line to paste — `foldrun sessions join <account>/<project>`
//   join <account>/<proj>  take the invite waiting for you (if any) and open the shared session
//   shared                 the history: who asked what, what the agent answered, the code's revision
//   shared send "<text>"   take a turn (waits for it; --no-wait leaves it running)
//   shared pull [dir]      the shared code into a folder (the folder remembers the revision it holds)
//   shared publish [dir]   that folder as the next revision — only on the revision it was pulled at
//   shared stop            stop the running turn (its starter, or an admin)
//
// Everything goes through the platform (GET/POST /v1/workspaces/<p>/shared-agent…); nothing here is billed but the
// turns themselves, which the project's account pays, as any cloud turn.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";

/** A join code: `<account>/<project>`, each one name. Null when it is not one. */
export function parseJoinCode(code) {
  const m = /^\s*(?:foldrun\s+sessions\s+join\s+)?([A-Za-z0-9][A-Za-z0-9._-]{0,63})\/([A-Za-z0-9][A-Za-z0-9._-]{0,127})\s*$/.exec(String(code ?? ""));
  return m ? { account: m[1], project: m[2] } : null;
}

/** The line a person pastes to join. */
export function joinLine(account, project) {
  return `foldrun sessions join ${account}/${project}`;
}

/** Where pulled folders remember which revision they hold (outside the folder, so it is never published). */
function pullsFile() {
  const base = process.env.FOLDRUN_CONFIG_DIR || path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "foldrun");
  return path.join(base, "shared-pulls.json");
}

export function readPulls() {
  try {
    const v = JSON.parse(fs.readFileSync(pullsFile(), "utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

export function rememberPull(dir, entry) {
  const all = readPulls();
  all[path.resolve(dir)] = entry;
  fs.mkdirSync(path.dirname(pullsFile()), { recursive: true, mode: 0o700 });
  const tmp = `${pullsFile()}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(all, null, 2) + "\n", { mode: 0o600 });
  fs.renameSync(tmp, pullsFile());
}

/** One turn as a line or two: who, what they asked, how it ended. */
export function turnLines(t, c, plainText) {
  const when = String(t.at ?? "").slice(0, 16).replace("T", " ");
  const status = t.status === "running" ? c.amber("running") : t.status === "done" ? c.green("done") : t.status === "stopped" ? c.dim("stopped") : c.red(t.status);
  const rev = t.revision !== null && t.revision !== undefined ? c.cyan(` → revision ${t.revision}`) : "";
  const head = t.kind === "publish"
    ? `  ${c.white(plainText(t.by))}${t.mine ? c.dim(" (you)") : ""} ${c.dim(`published code · ${when}`)}${rev}`
    : `  ${c.white(plainText(t.by))}${t.mine ? c.dim(" (you)") : ""} ${c.dim(`· ${when} ·`)} ${status}${rev}`;
  const out = [head];
  if (t.prompt) out.push(`    ${c.grey("asked:")} ${plainText(String(t.prompt).split("\n")[0].slice(0, 300))}`);
  if (t.answer) {
    const lines = String(t.answer).trim().split("\n");
    out.push(...lines.slice(0, 12).map((l) => `    ${plainText(l)}`));
    if (lines.length > 12) out.push(`    ${c.dim(`… ${lines.length - 12} more lines (--json shows all)`)}`);
  }
  if (t.note) out.push(`    ${c.dim(plainText(t.note))}`);
  return out;
}

/**
 * `foldrun sessions shared …`. `d` carries what commands.mjs owns: the platform address and project, its HTTP
 * helpers, the folder packer and the colours.
 */
export async function sharedCmd(args, flags, d) {
  const { url, ws, remoteCall, remoteBytes, packFolder, pushPacked, c, plainText } = d;
  const base = `/v1/workspaces/${encodeURIComponent(ws)}/shared-agent`;
  const verb = args[0] ?? "show";
  const show = (state, limit = 10) => {
    console.log(`\n  ${c.bold(`shared session of ${plainText(ws)}`)} ${c.dim(`· code at revision ${state.revision}${state.snapshot ? "" : " (none yet)"}`)}`);
    if (state.busy) console.log(`  ${c.amber("●")} ${plainText(state.busy.by)}${state.busy.mine ? " (you)" : ""} ${c.dim(`is running a turn since ${String(state.busy.since).slice(11, 16)}`)}`);
    const turns = (state.turns ?? []).slice(-limit);
    if (!turns.length) console.log(`\n  ${c.dim("no turns yet — foldrun sessions shared send \"…\" takes the first")}`);
    for (const t of turns) {
      console.log();
      for (const l of turnLines(t, c, plainText)) console.log(l);
    }
    console.log(`\n  ${c.dim("send \"…\" takes a turn · pull [dir] gets the code · publish [dir] sends your copy back · share <email> lets someone in")}\n`);
  };
  if (verb === "show" || verb === "ls" || verb === "history") {
    const state = await remoteCall(url, flags, `${base}?limit=${Number(flags.limit) || 20}`);
    if (flags.json === true) {
      console.log(JSON.stringify(state, null, 2));
      return 0;
    }
    show(state, Number(flags.limit) || 10);
    return 0;
  }
  if (verb === "send") {
    const prompt = args.slice(1).join(" ").trim();
    if (!prompt) throw new Error('`foldrun sessions shared send "what to do"`');
    // The turn runs the project's coder agent: added the way koder adds it when the project has none (asked first).
    if (typeof d.ensureCoder === "function") await d.ensureCoder(ws);
    const request = crypto.randomUUID();
    const started = await remoteCall(url, flags, base, { method: "POST", body: JSON.stringify({ prompt, request }), headers: { "idempotency-key": request } });
    if (flags.json === true && flags.wait !== true && flags["no-wait"] === true) {
      console.log(JSON.stringify(started, null, 2));
      return 0;
    }
    if (flags.json !== true) console.log(`\n  ${c.violet("◆")} ${c.grey(`your turn is running on revision ${started.revision} · everyone in the project sees it · Ctrl-C leaves it running`)}`);
    if (flags["no-wait"] === true) {
      console.log(`  ${c.dim(`turn ${started.turn} · foldrun sessions shared shows how it ended`)}\n`);
      return 0;
    }
    // Followed by reading the history every few seconds: what every member sees, nothing more.
    const deadline = Date.now() + (Number(flags.timeout) > 0 ? Number(flags.timeout) * 1000 : 60 * 60_000);
    for (;;) {
      await new Promise((r) => setTimeout(r, 4_000));
      const state = await remoteCall(url, flags, `${base}?limit=20`);
      const t = (state.turns ?? []).find((x) => x.id === started.turn);
      if (t && t.status !== "running") {
        if (flags.json === true) console.log(JSON.stringify(t, null, 2));
        else {
          console.log();
          for (const l of turnLines(t, c, plainText)) console.log(l);
          console.log(`\n  ${c.dim(t.revision !== null && t.revision !== undefined ? "foldrun sessions shared pull gets the new code" : "the shared code did not move")}\n`);
        }
        return t.status === "done" ? 0 : 1;
      }
      if (Date.now() > deadline) {
        console.log(`  ${c.dim("still running — foldrun sessions shared shows how it ends")}\n`);
        return 0;
      }
    }
  }
  if (verb === "pull") {
    const dir = path.resolve(args[1] ?? `${ws}-shared`);
    const known = readPulls()[dir];
    if (fs.existsSync(dir) && fs.readdirSync(dir).length && !known && flags.force !== true) {
      throw new Error(`${dir} is not empty and was not pulled here before — pick an empty folder, or --force to write over it`);
    }
    const { bytes, headers } = await remoteBytes(url, flags, `${base}/revision`, "the shared code");
    const revision = Number(headers?.get?.("x-foldrun-revision") ?? NaN);
    const { unpackSnapshot } = await import("@foldrun/core/snapshot-archive");
    const { entries } = unpackSnapshot(Buffer.from(bytes));
    // A pulled folder is the shared code exactly: a file the revision no longer has goes, only among files a pull wrote.
    // What the last pull wrote here, path → sha256 (an older record listed paths only).
    /** @type {Record<string, string | null>} */
    const wrote = Array.isArray(known?.files) ? Object.fromEntries(known.files.map((/** @type {string} */ p) => [p, null])) : { ...(known?.files ?? {}) };
    const at = (/** @type {string} */ p) => path.join(dir, ...p.split("/"));
    const sha = (/** @type {Buffer} */ b) => crypto.createHash("sha256").update(b).digest("hex");
    // A file the last pull wrote and that was changed here since is not written over without --force.
    const edited = Object.entries(wrote).filter(([p, h]) => h && fs.existsSync(at(p)) && fs.statSync(at(p)).isFile() && sha(fs.readFileSync(at(p))) !== h).map(([p]) => p);
    if (edited.length && flags.force !== true) {
      throw new Error(`changed here since the last pull: ${edited.slice(0, 5).join(", ")}${edited.length > 5 ? ` and ${edited.length - 5} more` : ""} — publish them first, or --force to take the shared code over them`);
    }
    const next = new Set(entries.map((e) => e.path));
    // What the revision no longer has goes first (only files a pull wrote), and folders that empties.
    for (const gone of Object.keys(wrote)) {
      if (next.has(gone)) continue;
      fs.rmSync(at(gone), { force: true });
      for (let d = path.dirname(at(gone)); d.startsWith(dir + path.sep); d = path.dirname(d)) {
        try {
          fs.rmdirSync(d);
        } catch {
          break;
        }
      }
    }
    fs.mkdirSync(dir, { recursive: true });
    /** @type {Record<string, string>} */
    const written = {};
    for (const e of entries) {
      const to = at(e.path);
      if (!to.startsWith(dir + path.sep)) continue;
      // A folder of the last revision that is now a file: it is empty once its files went above.
      if (fs.existsSync(to) && fs.statSync(to).isDirectory()) fs.rmdirSync(to);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.writeFileSync(to, e.content, { mode: e.mode });
      fs.chmodSync(to, e.mode);
      written[e.path] = sha(e.content);
    }
    // publish sends what git would commit (the same packer as foldrun code): a folder outside any repository gets one.
    if (spawnSync("git", ["-C", dir, "rev-parse", "--is-inside-work-tree"], { stdio: "ignore" }).status !== 0) spawnSync("git", ["-C", dir, "init", "-q"], { stdio: "ignore" });
    rememberPull(dir, { workspace: ws, url, revision: Number.isFinite(revision) ? revision : null, files: written });
    console.log(`\n  ${c.green("✓")} revision ${Number.isFinite(revision) ? revision : "?"} of ${plainText(ws)}'s shared code → ${plainText(dir)} ${c.dim(`(${entries.length} files)`)}`);
    console.log(`  ${c.dim(`change it, then foldrun sessions shared publish ${args[1] ?? `${ws}-shared`} — it becomes the next revision if nobody moved the code first`)}\n`);
    return 0;
  }
  if (verb === "publish") {
    const dir = path.resolve(args[1] ?? ".");
    const known = readPulls()[dir];
    const baseRev = flags.base !== undefined ? Number(flags.base) : known?.workspace === ws ? known.revision : null;
    if (!Number.isInteger(baseRev)) throw new Error(`which revision is ${dir} based on? pull it first (foldrun sessions shared pull), or say --base <n>`);
    const { packed } = await packFolder(dir);
    const snap = await pushPacked(url, flags, ws, packed);
    const note = typeof flags.note === "string" ? flags.note : undefined;
    const r = await remoteCall(url, flags, `${base}/revision`, { method: "POST", body: JSON.stringify({ snapshot: String(snap.snapshotId), base: baseRev, ...(note ? { note } : {}) }) });
    // What this folder now holds is that revision: the next pull compares against what was published.
    if (r.published || r.revision === baseRev) {
      const { unpackSnapshot } = await import("@foldrun/core/snapshot-archive");
      const files = Object.fromEntries(unpackSnapshot(Buffer.from(packed.archive)).entries.map((e) => [e.path, crypto.createHash("sha256").update(e.content).digest("hex")]));
      rememberPull(dir, { workspace: ws, url, revision: r.revision, files });
    }
    console.log(r.published
      ? `\n  ${c.green("✓")} published ${plainText(dir)} as revision ${r.revision} of ${plainText(ws)}'s shared code — the next turn works on it\n`
      : `\n  ${c.dim(`nothing new: the shared code is already this (revision ${r.revision})`)}\n`);
    return 0;
  }
  if (verb === "stop") {
    const r = await remoteCall(url, flags, `${base}/stop`, { method: "POST", body: "{}" });
    console.log(`\n  ${c.green("✓")} stopped · the code stays at revision ${r.revision}\n`);
    return 0;
  }
  throw new Error(`\`foldrun sessions shared\` takes send, pull, publish or stop — not "${verb}"`);
}

/**
 * `foldrun sessions share <email>`: let a person into the project's shared session. Someone not in the account is
 * invited as an editor of this project (mailed); a member without this project is given it; then the join line.
 */
export async function shareCmd(args, flags, d) {
  const { url, ws, remoteCall, c, plainText } = d;
  const email = String(args[0] ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("`foldrun sessions share <email>` — the address of the person to let in");
  const me = await remoteCall(url, flags, "/v1/me");
  const account = String(me?.account ?? "");
  let said = "";
  try {
    const { members = [] } = await remoteCall(url, flags, "/v1/team");
    const m = members.find((x) => String(x.email).toLowerCase() === email.toLowerCase());
    if (!m) {
      const r = await remoteCall(url, flags, "/v1/team", { method: "POST", body: JSON.stringify({ email, role: "editor", workspaces: [ws] }) });
      said = r.sent === false ? `invited ${email} as an editor of ${ws} — the mail did not go (${r.sendError ?? "no mail"}); the join line below takes the invite too` : `invited ${email} as an editor of ${ws} (mailed)`;
    } else if (Array.isArray(m.workspaces) && !m.workspaces.includes(ws)) {
      await remoteCall(url, flags, `/v1/team/members/${encodeURIComponent(m.id)}`, { method: "PATCH", body: JSON.stringify({ workspaces: [...m.workspaces, ws] }) });
      said = `${email} can now open ${ws}${m.role === "viewer" ? ` — as a viewer: they read the session; \`foldrun team role ${email} editor\` (an admin) lets them take turns` : ""}`;
    } else {
      said = `${email} is already in ${ws}${m.role === "viewer" ? ` as a viewer (reads only) — \`foldrun team role ${email} editor\` (an admin) lets them take turns` : ""}`;
    }
  } catch (err) {
    const status = /** @type {any} */ (err)?.status;
    if (status !== 401 && status !== 403) throw err;
    said = `you cannot invite people in this account — an admin runs \`foldrun sessions share ${email}\` (or \`foldrun team invite ${email} --workspaces ${ws}\`)`;
  }
  const line = joinLine(account, ws);
  if (flags.json === true) {
    console.log(JSON.stringify({ email, account, project: ws, join: line, said }, null, 2));
    return 0;
  }
  console.log(`\n  ${c.green("✓")} ${plainText(said)}`);
  console.log(`\n  send them this to paste:\n\n    ${c.bold(line)}\n`);
  console.log(`  ${c.dim("in koder: /sessions join " + `${account}/${ws}` + " · they see every turn and answer in this session; their own sessions stay theirs")}\n`);
  return 0;
}

/**
 * `foldrun sessions join <account>/<project>`: take the invite waiting for this person to that account (if one
 * is), then open the shared session. A machine signed in to another account is told how to switch.
 */
export async function joinCmd(args, flags, d) {
  const { url, remoteCall, c, plainText } = d;
  const code = parseJoinCode(args.join(" "));
  if (!code) throw new Error("`foldrun sessions join <account>/<project>` — the line `foldrun sessions share` printed");
  const { invites = [] } = await remoteCall(url, flags, "/v1/me/invites").catch(() => ({ invites: [] }));
  const waiting = invites.find((i) => i.account === code.account);
  if (waiting) {
    await remoteCall(url, flags, `/v1/me/invites/${encodeURIComponent(waiting.id)}`, { method: "POST", body: JSON.stringify({ action: "join" }) });
    console.log(`\n  ${c.green("✓")} joined ${plainText(code.account)} as ${waiting.role}`);
  }
  const me = await remoteCall(url, flags, "/v1/me");
  if (String(me?.account ?? "") !== code.account) {
    console.log(`\n  ${c.amber("!")} this machine is signed in to ${plainText(String(me?.account ?? "another account"))} — run ${c.bold("foldrun login")} and pick ${plainText(code.account)}, then paste the join line again\n`);
    return 1;
  }
  return sharedCmd(["show"], flags, { ...d, ws: code.project });
}
