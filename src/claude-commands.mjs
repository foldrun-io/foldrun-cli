// Claude Code's own commands about the account, answered by our platform (owner, 24 Dec 2026: "so those commands
// work with our platform instead of anthropic"). On our gateway Claude Code's `/upgrade`, `/login`, `/feedback` …
// speak of an Anthropic account the person does not have. A skill of the same name takes a built-in's place in
// Claude Code, and a UserPromptExpansion hook on it answers with our text: no model is called, so it costs nothing
// and still answers when nothing is left. Measured in the interactive terminal (2.1.357): aliases (`/bug`,
// `/usage-credits`) are taken the same way. `/cost` is left as Claude Code's own.
//
// They are in place only while Claude Code runs on our gateway: `/logout` takes them out with the key.
// `/model` is a setting, not a command: every model we offer is listed beside Claude's, whatever the plan.

import fs from "node:fs";
import path from "node:path";
import { limitNow, plain, num } from "./claude-usage.mjs";
import { makeSkill, skillDescription } from "./claude-make.mjs";
import { accountSkill, autofixSkill, cloudSkill, feedbackSkill, motionSkill, remoteEnvSkill, reviewSkill, scheduleSkill, teleportSkill, webSetupSkill } from "./claude-cloud.mjs";

/**
 * One command in Claude Code. `run` is the `koder gateway <run>` that answers it from the hook; `reads`: that command
 * changes nothing, so with Claude Code's hooks turned off the skill may run it itself (one that acts must never run
 * from loading a skill). A command that needs Claude has a `body` of its own, the skill's text, and `allow`: what that
 * skill may run without asking again. With a `run` too, the hook answers what needs no thought and lets the rest through.
 * `makes`: Claude may also use the skill by itself when the person asks in their own words, and the kinds of file it
 * may make without asking again; a small price, said once by the skill.
 * `when`: Claude may use the skill by itself for these words of a person. Claude Desktop's Code tab hides some of our
 * names from its list and cannot send them (/feedback, /bug, /ultrareview; 25 Dec 2026), and sends /schedule on as
 * plain words, so for these the words are a way in too.
 * `app`: Desktop has a command of that name itself, so ours is also in the plugin (`putPlugin`), under the name given
 * here where Desktop refuses its own: it holds back `design`, `fast` and a few more whatever plugin they come from
 * (Desktop 20.3155.1, 28 Dec 2026). Typing /design there still finds cloudagent:design-page.
 * @typedef {{ name: string, app?: boolean | string, description: (brand: string) => string, hint?: string, run?: string, reads?: boolean, timeout?: number, body?: (brand: string, exe: string) => string, allow?: readonly string[], makes?: readonly string[], when?: string }} ClaudeCommand
 */
/** @type {readonly ClaudeCommand[]} */
export const CLAUDE_COMMANDS = Object.freeze([
  { name: "usage", app: true, description: (b) => `Your ${b} usage and credits`, run: "usage", reads: true },
  { name: "status", app: true, description: (b) => `Your ${b} key, plan and whether the service is up`, run: "status", reads: true },
  { name: "upgrade", description: (b) => `${b} plans and top-up`, run: "upgrade", reads: true },
  { name: "usage-credits", description: (b) => `Top up your ${b} credits`, run: "upgrade", reads: true },
  { name: "rate-limit-options", description: (b) => `Ways to go on when a ${b} limit is reached`, run: "limits", reads: true },
  { name: "privacy-settings", description: (b) => `What ${b} keeps, and who sees it`, run: "privacy", reads: true },
  { name: "feedback", app: true, description: (b) => `Send ${b} a report`, hint: "<what happened>", run: "feedback", body: feedbackSkill, when: "the person asks to send feedback, or to report a bug or a problem to the service itself, never for a bug in their own code" },
  { name: "bug", app: true, description: (b) => `Report a problem to ${b}`, hint: "<what happened>", run: "feedback" },
  { name: "login", description: (b) => `Sign in to ${b} again, or with another account`, run: "login", timeout: 30 },
  { name: "logout", description: (b) => `Take ${b} out of Claude Code on this computer`, run: "logout" },
  { name: "cloud", description: (b) => `Give a task to ${b}'s cloud, on a copy of this folder; alone, your cloud jobs`, hint: "[task]", run: "cloud", body: cloudSkill, allow: ["cloud wait", "cloud list"] },
  { name: "teleport", description: (b) => `Bring a ${b} cloud job's changes into this folder`, hint: "[job id]", run: "cloud", body: teleportSkill, allow: ["cloud wait", "cloud list"] },
  { name: "schedule", app: true, description: (b) => `Run a task in ${b}'s cloud at set times`, hint: "[what, and when]", run: "cloud", body: scheduleSkill, allow: ["cloud list"], when: "the person says \"Set this up to run on a schedule\", or asks for something to be done every day, every week or at a set time, or to see or stop what is on a schedule" },
  { name: "autofix-pr", description: (b) => `Fix a pull request's failed checks and comments with a job in ${b}'s cloud`, hint: "[pull request]", run: "cloud", body: autofixSkill, allow: ["cloud wait"] },
  { name: "remote-env", description: (b) => `The ${b} project your cloud jobs run in`, hint: "[project]", run: "cloud", body: remoteEnvSkill, allow: ["cloud projects"] },
  { name: "web-setup", description: (b) => `Connect GitHub to ${b}`, run: "cloud", body: webSetupSkill },
  { name: "install-github-app", description: (b) => `Connect GitHub to ${b}`, run: "cloud", body: webSetupSkill },
  { name: "ultrareview", app: true, description: (b) => `A deep code review of this branch in ${b}'s cloud`, hint: "[pull request or base branch]", run: "cloud", body: reviewSkill, allow: ["cloud wait"], when: "the person asks for an ultrareview, or for a deep review of their code in the cloud, not for an ordinary review" },
  { name: "motion", description: (b) => `Make a short video or an animation in ${b}'s cloud`, hint: "[what it should show]", run: "cloud", body: motionSkill, allow: ["cloud wait"] },
  { name: "account", description: (b) => `Work with your ${b} account from here — run flows and agents, read runs, check and deploy`, hint: "[what to do]", body: accountSkill, when: "the person asks to run, build, deploy, schedule or inspect a flow, an agent, an eval or an automation on their account, or to see a run's result \u2014 not to write code on this computer" },
  ...["slides", "design", "whiteboard"].map((name) => ({
    name, app: name === "design" && "design-page", description: () => skillDescription(name), hint: { slides: "[what the deck is about]", design: "[what to design]" }[name] ?? "[what to draw]",
    body: (/** @type {string} */ brand, /** @type {string} */ exe) => makeSkill(name, brand, exe), makes: name === "slides" ? ["pptx", "pdf", "png"] : ["pdf", "png"],
  })),
]);

/** In every skill this CLI writes, so a person's own is never taken for it; and the one of releases before 28 Dec 2026. */
export const SKILL_MARK = "<!-- written by the CLI: its setup may replace this file -->";
const marked = (/** @type {string} */ text) => /<!-- written by (?:koder|the CLI): its setup may replace this file -->/.test(text);
const OURS = /^(?:cloudagent|koder|foldrun) gateway [a-z-]+ --hook$/;
const ourHook = (/** @type {any} */ h) => typeof h?.command === "string" && OURS.test(h.command);
const plainObject = (/** @type {any} */ v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const there = (/** @type {string} */ f) => { try { fs.lstatSync(f); return true; } catch { return false; } };
const skillFile = (/** @type {string} */ dir, /** @type {string} */ name) => path.join(dir, "skills", name, "SKILL.md");

/** Whose skill of that name is there: "none", "ours", or "theirs" (their command file counts too, and a skill of
 *  another folder that names itself so). */
export function whose(/** @type {string} */ dir, /** @type {string} */ name) {
  const file = skillFile(dir, name);
  let had = "";
  // An empty file is a write cut short, not anybody's skill; a link that leads nowhere is theirs.
  try { had = fs.readFileSync(file, "utf8"); } catch { had = there(file) ? "?" : ""; }
  if ((had.trim() !== "" && !marked(had)) || there(path.join(dir, "commands", `${name}.md`)) || skillNamed(dir, name)) return "theirs";
  return had.trim() ? "ours" : "none";
}

/** Our skill of that name removed, whatever else has the name. True when there was one. */
export function dropOurs(/** @type {string} */ dir, /** @type {string} */ name) {
  const file = skillFile(dir, name);
  try {
    if (!marked(fs.readFileSync(file, "utf8"))) return false;
    fs.rmSync(file);
  } catch { return false; }
  try { fs.rmdirSync(path.dirname(file)); } catch { /* a file of theirs beside it */ }
  return true;
}

/** Still there as koder put it (its skill, and its hook where it has one), or the person's own in its place: one a
 *  person took out is not. */
export function stillThere(/** @type {any} */ settings, /** @type {string} */ dir, /** @type {ClaudeCommand} */ c) {
  const w = whose(dir, c.name);
  return w === "theirs" || w === "ours" && (!c.run || hookedBy(settings, c));
}

/** Whether the settings still have our hook for the command's short name. */
function hookedBy(/** @type {any} */ settings, /** @type {ClaudeCommand} */ c) {
  const event = settings?.hooks?.UserPromptExpansion;
  return Array.isArray(event) && event.some((g) => g?.matcher === c.name && Array.isArray(g.hooks) && g.hooks.some(ourHook));
}

/** The skill in this `.claude` folder that answers to the name, by its folder or its own `name:`; not one koder wrote. */
function skillNamed(/** @type {string} */ claude, /** @type {string} */ name) {
  let folders;
  try { folders = fs.readdirSync(path.join(claude, "skills")); } catch { return ""; }
  for (const f of folders) {
    let text = "";
    try { text = fs.readFileSync(skillFile(claude, f), "utf8"); } catch { continue; }
    if (!text.trim() || marked(text)) continue;
    const own = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1].match(/^name:[ \t]*["']?([^"'\r\n]*?)["']?[ \t]*$/m)?.[1];
    if (f === name || own === name) return skillFile(claude, f);
  }
  return "";
}

/**
 * A command or skill of that name in the project Claude Code works in, or "". Claude Code puts a personal skill
 * before a project's, so ours hides it: what was typed was then meant for the project, and must not be sent or acted
 * on. Looked for in `started` (where the session began, CLAUDE_PROJECT_DIR) and `cwd` (which follows Claude's `cd`),
 * each up to the top of its repository; with none, up to `started`.
 */
export function projectsOwn(/** @type {unknown} */ cwd, /** @type {unknown} */ started, /** @type {string} */ name) {
  const from = [started, cwd].flatMap((d) => (typeof d === "string" && path.isAbsolute(d) ? [path.resolve(d)] : []));
  /** @type {Set<string>} */
  const dirs = new Set();
  for (const start of from) {
    /** @type {string[]} */
    const up = [];
    for (let d = start; ; d = path.dirname(d)) { up.push(d); if (path.dirname(d) === d) break; }
    const top = up.findIndex((d) => there(path.join(d, ".git")));
    const last = top >= 0 ? top : Math.max(0, up.indexOf(from[0]));
    for (const d of up.slice(0, last + 1)) dirs.add(d);
  }
  for (const d of dirs) {
    const command = path.join(d, ".claude", "commands", `${name}.md`);
    const found = there(command) ? command : skillNamed(path.join(d, ".claude"), name);
    if (found) return path.relative(from.at(-1) ?? d, found) || found;
  }
  return "";
}

/** @param {ClaudeCommand} cmd @param {string} exe "koder gateway" @param {string} brand @param {boolean} [typedOnly] Claude never uses it by itself */
function skillText(cmd, exe, brand, typedOnly = false) {
  const command = cmd.run ? `${exe} ${cmd.run}` : "";
  const head = ["---", `name: ${cmd.name}`, `description: ${cmd.description(brand)}${cmd.when ? `. Use when ${cmd.when}` : ""}`, ...(cmd.hint ? [`argument-hint: ${JSON.stringify(cmd.hint)}`] : [])];
  const runs = [...(cmd.allow ?? []).map((a) => `${exe} ${a}`), ...(cmd.makes ?? []).map((f) => `${exe.replace(/ gateway$/, "")} generate ${f}`)];
  const may = runs.flatMap((r) => [`Bash(${r}:*)`, `PowerShell(${r}:*)`]);
  if (cmd.body) return [...head, ...((cmd.makes || cmd.when) && !typedOnly ? [] : ["disable-model-invocation: true"]), ...(may.length ? [`allowed-tools: ${may.join(", ")}`] : []), "---", SKILL_MARK, "", cmd.body(brand, exe), ""].join("\n");
  if (cmd.reads) return [...head, "disable-model-invocation: true", `allowed-tools: Bash(${command}), PowerShell(${command})`, "---", SKILL_MARK, "", `!\`${command}\``, "", "Show me the text above exactly as it is, in a code block. Add nothing.", ""].join("\n");
  return [...head, "disable-model-invocation: true", "---", SKILL_MARK, "", `Claude Code's hooks are turned off here, so nothing was done. Tell me only this: run \`${command}${cmd.hint ? ` "${cmd.hint}"` : ""}\` in a terminal. Do not run it yourself.`, ""].join("\n");
}

/**
 * Our commands in Claude Code's settings and skills folder. A person's own skill or command of a name, and hooks of
 * a shape not known here, stay as they are. Returns the settings to write and what became of each command.
 * @param {any} settings @param {string} dir Claude Code's folder @param {string} exe "koder gateway" @param {string} brand
 * @param {boolean} [knows] whether the program `exe` names has these; if not, nothing is added
 * @param {readonly ClaudeCommand[]} [list]
 * @returns {{ settings: any, done: Record<string, "added" | "theirs" | "failed"> }}
 */
export function withCommands(settings, dir, exe, brand, knows = true, list = CLAUDE_COMMANDS, shell = hookShell()) {
  /** @type {Record<string, "added" | "theirs" | "failed">} */
  const done = {};
  const hooks = settings.hooks === undefined ? {} : settings.hooks;
  const event = plainObject(hooks) ? hooks.UserPromptExpansion ?? [] : null;
  if (!Array.isArray(event)) {
    for (const c of list) done[c.name] = whose(dir, c.name) === "theirs" ? "theirs" : "failed";
    return { settings, done };
  }
  /** @type {any[]} */
  const mine = [];
  for (const c of list) {
    const was = whose(dir, c.name);
    if (was === "theirs") { dropOurs(dir, c.name); done[c.name] = "theirs"; continue; }
    if (!knows) {
      // What an earlier setup put there for it stays as it is.
      mine.push(...event.filter((g) => g?.matcher === c.name && Array.isArray(g.hooks) && g.hooks.length > 0 && g.hooks.every(ourHook)));
      done[c.name] = "failed";
      continue;
    }
    const file = skillFile(dir, c.name);
    try {
      writeIfNew(file, skillText(c, exe, brand));
      done[c.name] = "added";
    } catch {
      done[c.name] = "failed";
      continue;
    }
    if (c.run) mine.push(hookOf(c, exe, c.name, shell));
  }
  return { settings: putHooks(settings, hooks, event, mine), done };
}

/**
 * Windows without Git Bash (MinGit has none): Claude Code runs a hook in PowerShell and shows a red notice each time,
 * unless the hook says `shell` itself. Not `args`: that starts no .cmd, which is what npm makes of koder, and an older
 * Claude Code would run the bare program. With Git Bash there nothing is said, so the hook stays as it was.
 */
export function hookShell(env = process.env, platform = process.platform, exists = fs.existsSync) {
  if (platform !== "win32") return {};
  const { join, dirname } = path.win32;
  const dirs = String(env.PATH ?? env.Path ?? "").split(";").filter(Boolean);
  const bash = [env.CLAUDE_CODE_GIT_BASH_PATH,
    ...[env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Programs")].map((d) => d && join(d, "Git", "bin", "bash.exe")),
    ...dirs.filter((d) => exists(join(d, "git.exe"))).map((d) => join(dirname(d.replace(/[\\/]+$/, "")), "bin", "bash.exe"))];
  return bash.some((f) => f && exists(f)) ? {} : { shell: "powershell" };
}

const hookOf = (/** @type {ClaudeCommand} */ c, /** @type {string} */ exe, /** @type {string} */ matcher, /** @type {{ shell?: string }} */ shell) => ({ matcher, hooks: [{ type: "command", command: `${exe} ${c.run} --hook`, ...shell, timeout: c.timeout ?? 15 }] });

/** The file as `text`, whole or not at all; left alone when it already is. */
function writeIfNew(/** @type {string} */ file, /** @type {string} */ text) {
  let had = "";
  try { had = fs.readFileSync(file, "utf8"); } catch { /* none yet */ }
  if (had === text) return;
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

/** Ours from before go, whatever else sits beside them stays, and `mine` come last. The same settings when nothing changes. */
function putHooks(/** @type {any} */ settings, /** @type {any} */ hooks, /** @type {any[]} */ event, /** @type {any[]} */ mine) {
  const kept = event.flatMap((g) => {
    if (!Array.isArray(g?.hooks) || !g.hooks.some(ourHook)) return [g];
    const rest = g.hooks.filter((/** @type {any} */ h) => !ourHook(h));
    return rest.length ? [{ ...g, hooks: rest }] : [];
  });
  const next = [...kept, ...mine];
  if (JSON.stringify(next) === JSON.stringify(event)) return settings;
  const { UserPromptExpansion: _was, ...others } = hooks;
  const all = next.length ? { ...others, UserPromptExpansion: next } : others;
  if (Object.keys(all).length) return { ...settings, hooks: all };
  const { hooks: _none, ...rest } = settings;
  return rest;
}

// ------------------------------------------------------------------ Claude Desktop
// Desktop shows its own command where ours has the same name, but it shows a plugin's beside it: typing /feedback then
// offers ours. The plugin is a folder of ours that the settings name as a plugin source and turn on: no store and no
// install, read from the folder itself. Not a plugin in the skills folder: Desktop leaves those out when its policy
// holds tool servers, which our setup writes. Its hooks are its own, since a hook in the settings does not hear
// `cloudagent:feedback` (all measured on Windows, 25 Dec 2026).

/**
 * The plugin's hooks module: it answers a typed command before Claude Code makes a prompt of it, so our text shows as
 * the command's own output. The command hooks below can only "block" a prompt, and Claude Code titles their answer
 * "operation blocked by hook", which people took for an error (28 Dec 2026). They stay for a Claude Code that loads no
 * modules, and for what the module lets through. The program and what it reads are the same (`<exe> <run> --hook`).
 * No answer: one that only reads goes on to the hook; one that acts may have acted, so it is not run a second time.
 * An older program answers in a hook's shape: its words are shown, and it is not run again either.
 * `bare`: the commands that also answer to their short name, those still in the settings as our setup put them.
 * On Windows npm's program is a .cmd, which only cmd.exe starts: by its full path, and never one from the open folder.
 */
export function moduleText(/** @type {readonly ClaudeCommand[]} */ list, /** @type {string} */ exe, /** @type {string} */ name, /** @type {readonly ClaudeCommand[]} */ bare = list, platform = process.platform, env = process.env) {
  const cmdExe = path.win32.join(env.SystemRoot || env.windir || "C:\\Windows", "System32", "cmd.exe");
  const start = platform === "win32" ? [cmdExe, "/d", "/c"] : [];
  const rows = [...new Map(list.flatMap((c) => {
    if (!c.run) return [];
    const row = { argv: [...start, ...exe.split(" "), c.run, "--hook"], ms: (c.timeout ?? 15) * 1000, reads: Boolean(c.reads) };
    return /** @type {[string, typeof row][]} */ ([...(bare.includes(c) ? [[c.name, row]] : []), ...(c.app ? [[`${name}:${typeof c.app === "string" ? c.app : c.name}`, row]] : [])]);
  }))];
  return `// Written by the CLI: its setup replaces this file.
const COMMANDS = ${JSON.stringify(rows, null, 2)};

export const register = (on) => {
  for (const [command, c] of COMMANDS) {
    on("command.run", { command }, async ($, e, next) => {
      let answer;
      try {
        const env = { ...(await $.process.hookEnv()), NoDefaultCurrentDirectoryInExePath: "1" };
        const stdin = JSON.stringify({ hook_event_name: "command.run", command_name: e.command, command_args: e.args, cwd: await $.session.cwd() });
        const r = await $.process.run(c.argv, { stdin, env, timeoutMs: c.ms });
        if (r.exitCode !== 0) throw new Error(r.stderr);
        const said = r.stdout.trim() ? JSON.parse(r.stdout) : {};
        answer = said.text ?? (said.decision === "block" ? String(said.reason).replace(/^\\("blocked" is only[^\\n]*\\n+/, "") : "");
      } catch {
        if (c.reads) return next(e);
        return { text: \`/\${e.command} gave no answer, so it is not known whether it was done. Try again in a minute.\`, isTextDisplayOnly: true };
      }
      return typeof answer === "string" && answer ? { text: answer, isTextDisplayOnly: true } : next(e);
    });
  }
};
`;
}

/** The plugin's name, and its source's. foldrun's own is the installed /talk plugin's, and of two with one name only one loads. */
export const pluginName = (/** @type {string} */ brand) => { const slug = brand.toLowerCase().replace(/[^a-z0-9]+/g, "-"); return slug === "foldrun" ? "foldrun-commands" : slug; };
const sourceDir = (/** @type {string} */ dir) => path.join(dir, "koder-plugin");

/** The names under which the settings hold our folder as a plugin source, whichever brand's. */
const ourSources = (/** @type {any} */ settings, /** @type {string} */ dir) => Object.entries(plainObject(settings.extraKnownMarketplaces) ? settings.extraKnownMarketplaces : {})
  .filter(([, v]) => typeof v?.source?.path === "string" && path.resolve(v.source.path) === path.resolve(sourceDir(dir))).map(([name]) => name);

/** Whether the person still has our plugin as we put it (turned off counts: it is theirs to turn on again). */
export const pluginStays = (/** @type {any} */ settings, /** @type {string} */ dir) => there(sourceDir(dir)) && ourSources(settings, dir).some((n) => settings.enabledPlugins?.[`${n}@${n}`] !== undefined);

/**
 * The plugin with the commands Desktop has a name of its own for, from the same list as the skills, so the two never
 * differ, and the settings that turn it on. A plugin source of that name that is not ours stays as it is.
 * @returns {{ settings: any, did: "added" | "theirs" | "failed" }}
 */
export function putPlugin(/** @type {any} */ settings, /** @type {string} */ dir, /** @type {string} */ exe, /** @type {string} */ brand, /** @type {readonly ClaudeCommand[]} */ list = CLAUDE_COMMANDS, shell = hookShell()) {
  const name = pluginName(brand);
  const id = `${name}@${name}`;
  const { extraKnownMarketplaces: sources = {}, enabledPlugins: on = {} } = settings;
  if (!plainObject(sources) || !plainObject(on)) return { settings, did: "failed" };
  if (sources[name] !== undefined && !ourSources(settings, dir).includes(name)) return { settings, did: "theirs" };
  const root = sourceDir(dir);
  const plugin = path.join(root, name);
  const mine = list.flatMap((c) => (c.app ? [typeof c.app === "string" ? { ...c, name: c.app } : c] : []));
  const description = `${brand}'s commands in Claude Desktop`;
  const json = (/** @type {any} */ v) => `${JSON.stringify(v, null, 2)}\n`;
  /** @type {[string, string][]} */
  const files = [
    // Said by name only: Claude has the skill of the same name to use by itself.
    ...mine.map((c) => /** @type {[string, string]} */ ([path.join(plugin, "skills", c.name, "SKILL.md"), skillText({ ...c, when: undefined }, exe, brand, true)])),
    [path.join(plugin, "hooks", "hooks.json"), json({ hooks: { UserPromptExpansion: mine.flatMap((c) => (c.run ? [hookOf(c, exe, `${name}:${c.name}`, shell)] : [])) }, modules: ["./commands.mjs"] })],
    [path.join(plugin, "hooks", "commands.mjs"), moduleText(list, exe, name, list.filter((c) => hookedBy(settings, c)))],
    [path.join(plugin, ".claude-plugin", "plugin.json"), json({ name, description })],
    [path.join(root, ".claude-plugin", "marketplace.json"), json({ name, owner: { name: brand }, plugins: [{ name, source: `./${name}`, description }] })],
  ];
  try {
    for (const [file, text] of files) writeIfNew(file, text);
    // The folder is ours alone: what an earlier version or the other brand left goes.
    for (const old of listed(root)) if (![name, ".claude-plugin"].includes(old)) fs.rmSync(path.join(root, old), { recursive: true, force: true });
    for (const old of listed(path.join(plugin, "skills"))) if (!mine.some((c) => c.name === old)) fs.rmSync(path.join(plugin, "skills", old), { recursive: true, force: true });
  } catch {
    return { settings, did: "failed" };
  }
  forgetPlugin(dir, name);
  const source = { source: { source: "directory", path: root } };
  if (JSON.stringify(sources[name]) === JSON.stringify(source) && on[id] !== undefined && ourSources(settings, dir).length === 1) return { settings, did: "added" };
  const rest = withoutPlugin(settings, dir);
  // Turned off by the person: it stays off.
  return { settings: { ...rest, extraKnownMarketplaces: { ...rest.extraKnownMarketplaces, [name]: source }, enabledPlugins: { ...rest.enabledPlugins, [id]: on[id] ?? true } }, did: "added" };
}

const listed = (/** @type {string} */ dir) => { try { return fs.readdirSync(dir); } catch { return []; } };

/** The settings without our plugin and its source; everybody else's stay. */
export function withoutPlugin(/** @type {any} */ settings, /** @type {string} */ dir) {
  const names = ourSources(settings, dir);
  if (!names.length) return settings;
  const next = { ...settings };
  const drop = (/** @type {string} */ key, /** @type {string[]} */ gone) => {
    if (!plainObject(next[key])) return;
    const left = Object.fromEntries(Object.entries(next[key]).filter(([k]) => !gone.includes(k)));
    if (Object.keys(left).length) next[key] = left;
    else delete next[key];
  };
  drop("extraKnownMarketplaces", names);
  drop("enabledPlugins", names.map((n) => `${n}@${n}`));
  return next;
}

/** Claude Code's own lists of sources and plugins without ours, but not `keep`: left there, /plugin warns of a folder
 *  that is gone (Windows, 25 Dec 2026). The rest of each list, and one that cannot be read, stay as they are. */
function forgetPlugin(/** @type {string} */ dir, keep = "") {
  const list = (/** @type {string} */ name) => path.join(dir, "plugins", name);
  const read = (/** @type {string} */ file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
  const known = read(list("known_marketplaces.json"));
  const gone = ourSources({ extraKnownMarketplaces: known }, dir).filter((n) => n !== keep);
  if (!gone.length) return;
  const without = (/** @type {any} */ o, /** @type {string[]} */ names) => Object.fromEntries(Object.entries(o).filter(([k]) => !names.includes(k)));
  try {
    const installed = read(list("installed_plugins.json"));
    if (plainObject(installed?.plugins)) writeIfNew(list("installed_plugins.json"), JSON.stringify({ ...installed, plugins: without(installed.plugins, gone.map((n) => `${n}@${n}`)) }, null, 2));
    writeIfNew(list("known_marketplaces.json"), JSON.stringify(without(known, gone), null, 2));
  } catch { /* open on Windows: a warning in /plugin, no more */ }
}

/** Our plugin's folder off this computer, once the settings no longer name it. */
export function removePlugin(/** @type {string} */ dir) {
  forgetPlugin(dir);
  try { fs.rmSync(sourceDir(dir), { recursive: true, force: true }); } catch { /* open on Windows: nothing names it any more */ }
}

/** The settings without our hooks. */
export function withoutHooks(/** @type {any} */ settings) {
  return plainObject(settings.hooks) && Array.isArray(settings.hooks.UserPromptExpansion) ? putHooks(settings, settings.hooks, settings.hooks.UserPromptExpansion, []) : settings;
}

/** Our skill files out of Claude Code's folder. */
export function removeSkills(/** @type {string} */ dir, list = CLAUDE_COMMANDS) {
  for (const c of list) dropOurs(dir, c.name);
}

// ------------------------------------------------------------------ /model

const WORDS = new Map([["gpt", "GPT"], ["deepseek", "DeepSeek"], ["glm", "GLM"]]);
/** "openai/gpt-6.1-sol" → "GPT-6.1 Sol"; "bedrock/zai.glm-5" → "GLM-5". */
export function modelTitle(/** @type {string} */ id) {
  const words = (id.split("/").pop() ?? id).replace(/^(?:[a-z]+\.)+/, "").split("-").map((w) => WORDS.get(w) ?? w.charAt(0).toUpperCase() + w.slice(1));
  return words.join(" ").replace(/^(GPT|GLM) (?=\d)/, "$1-");
}

/**
 * The models beside Claude's that this key can really call, whatever its plan, for Claude Code's `/model` (its
 * `modelPicker` setting): GET /v1/models with the key, `available` rows only (the public price list names models no
 * key can call now), each with its price in credits (GET /v1/pricing says what a credit is). Claude's own rows are
 * Claude Code's. No rows: `options` empty. Null: no answer to go by, and the list stays as it was.
 */
export function modelPicker(/** @type {any} */ models, /** @type {any} */ pricing) {
  const rows = models?.data;
  if (!Array.isArray(rows)) return null;
  const unit = num(pricing?.creditUsd);
  const amount = (/** @type {number} */ usd) => (unit ? Number((usd / unit).toFixed(1)) : usd).toLocaleString("en-US");
  const options = rows.flatMap((/** @type {any} */ r) => {
    const id = typeof r?.id === "string" ? r.id : "";
    const provider = typeof r?.provider === "string" ? r.provider : "";
    if (r?.available !== true || !provider || provider === "anthropic" || /^claude/.test(id) || !/^[\w.:/-]{1,150}$/.test(id)) return [];
    const model = id.startsWith(`${provider}/`) ? id : `${provider}/${id}`;
    const input = num(r.price?.inputPerMTok);
    const output = num(r.price?.outputPerMTok);
    const price = input === null || output === null ? "paid from credits" : `${unit ? "" : "$"}${amount(input)}/${unit ? "" : "$"}${amount(output)}${unit ? " credits" : ""} per million tokens`;
    return [{ model, label: modelTitle(id), description: price }];
  });
  return { options };
}

/** The settings without a chosen model that only our rows named (`/model` keeps the choice in `model`): nothing else can call it. */
export function withoutChoice(/** @type {any} */ settings, /** @type {any} */ gone) {
  if (!Array.isArray(gone?.options) || !gone.options.some((/** @type {any} */ r) => r?.model === settings.model)) return settings;
  const { model: _none, ...rest } = settings;
  return rest;
}

/** The settings with our model rows, or without them when there are none now; a lineup of the person's own stays.
 *  `was`: the one koder wrote last. */
export function withModels(/** @type {any} */ settings, /** @type {any} */ picker, /** @type {any} */ was) {
  const now = settings.modelPicker;
  if (!picker || (now !== undefined && (!was || JSON.stringify(now) !== JSON.stringify(was)))) return settings;
  if (now === undefined && !picker.options.length) return settings;
  if (JSON.stringify(now) === JSON.stringify(picker)) return settings;
  const gone = { options: (was?.options ?? []).filter((/** @type {any} */ r) => !picker.options.some((/** @type {any} */ x) => x.model === r?.model)) };
  const { modelPicker: _was, ...rest } = withoutChoice(settings, gone);
  return picker.options.length ? { ...rest, modelPicker: picker } : rest;
}

/** The rows for the gateway and key given together; null when it did not answer. */
export async function readModels(/** @type {{ base: string, key: string, userAgent: string, timeout: number }} */ o) {
  const [models, pricing] = await Promise.all([ask(`${o.base}/v1/models?limit=1000`, o), ask(`${o.base}/v1/pricing`, { userAgent: o.userAgent, timeout: o.timeout })]);
  return models?.ok ? modelPicker(models.body, pricing?.ok ? pricing.body : null) : null;
}

// ------------------------------------------------------------------ what they say

/** Rows of name and value, the names padded. */
export function table(/** @type {[string, string][]} */ rows) {
  const pad = Math.max(0, ...rows.map(([n]) => n.length));
  return rows.map(([n, v]) => `  ${n.padEnd(pad)}  ${v}`);
}
const link = (/** @type {unknown} */ v) => (/^https:\/\/\S+$/.test(plain(v)) ? plain(v) : "");

/** One JSON answer of the platform, or null; never an error. */
export async function ask(/** @type {string} */ url, /** @type {{ key?: string, userAgent: string, timeout?: number }} */ o) {
  try {
    const res = await fetch(url, { headers: { ...(o.key ? { authorization: `Bearer ${o.key}` } : {}), accept: "application/json", "user-agent": o.userAgent }, signal: AbortSignal.timeout(o.timeout ?? 6000) });
    const body = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, body };
  } catch {
    return null;
  }
}

/** @typedef {{ ok: boolean, status: number, body: any } | null} Answer */

/**
 * `/status`: which key and address Claude Code uses, whose it is, and whether the service is up.
 * @param {{ base: string, key: string, brand: string, version: string, usage: Answer, me: Answer, service: Answer, signIn?: { at: number, failed: string } | null }} o
 */
export function statusText(o) {
  const name = plain(o.usage?.body?.brand, 40) || o.brand;
  /** @type {[string, string][]} */
  const rows = [];
  const who = o.me?.ok ? plain(o.me.body?.person?.email ?? o.me.body?.actor?.email ?? o.me.body?.actor?.createdBy, 100) : "";
  const org = o.me?.ok ? plain(o.me.body?.organization ?? o.me.body?.account, 80) : "";
  if (who) rows.push(["Account", who]);
  if (org) rows.push(["Organization", org]);
  const plan = o.usage?.ok ? plain(o.usage.body?.plan, 40) : "";
  if (plan) rows.push(["Plan", plan]);
  // What names a key in the dashboard's list, never the key.
  rows.push(["Key", `${plain(o.key).slice(0, 12)}…${o.usage?.ok ? " · working" : o.usage?.status === 401 ? ` · refused: ${plain(o.usage.body?.error?.message, 200) || "not a live key"}` : " · could not be checked"}`]);
  rows.push(["Address", plain(o.base)]);
  const s = o.service?.ok ? o.service.body : null;
  if (typeof s?.description === "string") {
    rows.push(["Service", plain(s.description, 120)]);
    const bad = Array.isArray(s.components) ? s.components.filter((/** @type {any} */ c) => c?.status !== "operational") : [];
    for (const c of bad.slice(0, 5)) rows.push(["", `${plain(c?.name, 40)}: ${plain(c?.status, 40)}`]);
  } else rows.push(["Service", o.service ? "not known now" : "could not be reached; check your connection"]);
  rows.push(["Version", plain(o.version, 30)]);
  if (typeof o.signIn?.failed === "string") rows.push(["Last /login", `did not finish, so the key is the one from before: ${plain(o.signIn.failed, 300)}`]);
  const out = [name, "", ...table(rows), ""];
  if (o.usage?.status === 401) out.push("  /login signs you in again and makes a new key.");
  out.push("  Your credits: /usage · Claude Code's own settings: /config");
  return out.join("\n");
}

/**
 * `/upgrade` and `/usage-credits`: the plan now, the larger ones, and the page to pay on. Plans only where the brand
 * sells them (GET /v1/pricing plansSold); elsewhere, top-up. With one wallet a plan's size is in credits.
 * `topUp` false: more credits would not help this key, so they are not offered. `after`: another way comes before these.
 * @param {{ brand: string, brandId: string, billing: string, usage: Answer, pricing: Answer, topUp?: boolean, after?: boolean }} o
 */
export function upgradeText(o) {
  const u = o.usage?.ok ? o.usage.body : null;
  const p = o.pricing?.ok ? o.pricing.body : null;
  const name = plain(u?.brand, 40) || o.brand;
  const plan = plain(u?.plan, 40);
  const sold = p?.plansSold?.[o.brandId] === true && Array.isArray(p.subscriptions) ? p.subscriptions.filter((/** @type {any} */ s) => num(s?.priceUsd) !== null) : [];
  const mine = sold.find((/** @type {any} */ s) => plan && [s.name, s.id].some((v) => plain(v).toLowerCase() === plan.toLowerCase()));
  const larger = sold.filter((/** @type {any} */ s) => s.priceUsd > (mine?.priceUsd ?? 0)).sort((/** @type {any} */ a, /** @type {any} */ b) => a.priceUsd - b.priceUsd);
  const n = (/** @type {number} */ v) => v.toLocaleString("en-US");
  const out = [`${name}${plan ? ` · ${plan} plan` : ""}`, ""];
  if (larger.length) {
    out.push(mine ? "  Larger plans:" : "  Plans:", ...table(larger.map((/** @type {any} */ s) => {
      const credits = num(s.creditsPerMonth);
      const week = num(credits !== null ? s.creditsPerWeek : s.model?.weekUsd);
      const month = num(s.model?.monthUsd);
      const less = num(s.claudeDiscount);
      const gives = credits !== null ? `${n(credits)} credits a month${week !== null ? `, up to ${n(week)} a week` : ""}${less !== null && less > 1 ? `; Claude costs ${n(less)}x less` : ""}`
        : month !== null ? `Claude use worth $${n(month)} a month at Anthropic's prices${week !== null ? `, up to $${n(week)} a week` : ""}` : "";
      return /** @type {[string, string]} */ ([`  ${plain(s.name, 30)}`, `$${n(s.priceUsd)} a month${gives ? ` · ${gives}` : ""}`]);
    })), "");
  } else if (plan && mine) out.push("  You are on the largest plan.", "");
  const rate = num(u?.creditsPerUsd) ?? (num(p?.creditUsd) ? 1 / p.creditUsd : null);
  if (o.topUp !== false) out.push(`  ${larger.length || o.after ? "Or top up" : "Top up"}${rate ? `: $1 is ${n(Math.round(rate))} credits` : ""}. Credits pay for every model, tools and cloud runs.`);
  const url = link(u?.topUpUrl) || link(o.billing);
  if (url) out.push("", `  ${o.topUp === false ? "Your plan and credits" : larger.length ? "Upgrade or top up" : "Top up"}: ${url}`);
  return out.join("\n");
}

/**
 * `/rate-limit-options`: whether something is used up now, when it opens again, and what else lets the person go on.
 * @param {{ brand: string, brandId: string, billing: string, usage: Answer, pricing: Answer, now?: number, timeZone?: string }} o
 */
export function limitsText(o) {
  const name = plain(o.usage?.body?.brand, 40) || o.brand;
  if (!o.usage) return `${o.brand} could not be reached, so your limits are not known now. Check your connection and try again.`;
  if (!o.usage.ok) return o.usage.status === 401 ? `${name} refused this key. /login signs you in again and makes a new one.` : `${name} did not give your limits (${o.usage.status}). Try again in a minute.`;
  const l = limitNow(o.usage.body, o);
  // The plans and the page, under a first part of our own.
  const [head, , ...ways] = upgradeText({ ...o, topUp: l.topUpHelps, after: Boolean(l.opens) }).split("\n");
  const wait = l.opens ? ["", `  Wait: it opens again ${l.opens}.`] : [];
  // A larger plan does not raise a limit set on the key itself.
  if (l.keyOnly) return [head, "", `  ${l.said}`, ...wait, "", "  Or ask whoever made the key to raise it, or /login for a key of your own."].join("\n");
  return [head, "", `  ${l.said}`, ...wait, "", ...ways].join("\n");
}

/** `/privacy-settings`: where to read and change it. Nothing is asked of the platform. `home`: the brand's site; ""
 *  on a platform somebody else runs, whose words those are not. */
export function privacyText(/** @type {{ brand: string, home: string, dashboard: string, base: string }} */ o) {
  return [o.brand, "", ...table([
    ["What is kept, and for how long", o.home ? `${o.home}/privacy` : `ask whoever runs ${plain(o.dashboard)}`],
    ["Who can see your organization", `${o.dashboard}/dashboard/settings?tab=members`],
    ["Your name, email and sign-in", `${o.dashboard}/dashboard/profile`],
  ]), "", `  Claude Code's messages go to ${plain(o.base)}. The privacy settings on claude.ai are for an Anthropic account, which is not used here.`].join("\n");
}

/**
 * `/feedback` and `/bug`: the words the person typed, to POST /v1/feedback. Nothing of the conversation or the
 * project goes with it, and the answer says so.
 * @param {{ base: string, key: string, brand: string, text: string, kind: "feedback" | "bug", version: string, os: string, runtime: string, userAgent: string }} o
 */
export async function sendFeedback(o) {
  const text = o.text.trim();
  if (!text) return `Write what happened after the command, for example: /${o.kind} the answer stopped half way\nIt goes to ${o.brand}, not to Anthropic.`;
  if ([...text].length > 4000) return "That is longer than 4,000 characters, so it was not sent. Send a shorter report.";
  let res;
  try {
    res = await fetch(`${o.base}/v1/feedback`, {
      method: "POST",
      headers: { authorization: `Bearer ${o.key}`, "content-type": "application/json", accept: "application/json", "user-agent": o.userAgent },
      body: JSON.stringify({ kind: o.kind, text, client: { name: "claude-code", version: o.version, os: o.os, runtime: o.runtime } }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return `${o.brand} could not be reached, so your report was not sent. Try again in a minute.`;
  }
  const body = /** @type {any} */ (await res.json().catch(() => null));
  if (res.ok) return `Sent to ${o.brand}. Thank you.${plain(body?.id, 60) ? ` Its number is ${plain(body.id, 60)}.` : ""}\nOnly your words went, with the versions of ${o.brand} and your system: nothing of this conversation or your files.`;
  const said = plain(typeof body?.error === "string" ? body.error : body?.error?.message, 300);
  return `Your report was not sent (${res.status})${said ? `: ${said}` : ""}.`;
}
