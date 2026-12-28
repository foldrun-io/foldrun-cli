// Deploy and pull of an account folder: what each replaces, asks about and leaves alone.
// Split from cli-account.test.ts, whose time went past the limit of one file on CI (29 Dec 2026).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync, execFile } from "node:child_process";
import { CLI, ENV, foldrun, foldrunIn, foldrunAsync, tmp, read, exists, type Fake, fakePlatform, account, deployWith } from "./account-folder.ts";

// ---------------------------------------------------------------- deploy

test("deploy at an account root pushes every workspace and the library", async () => {
  const root = account();
  const p = await fakePlatform();
  try {
    const r = await foldrunAsync(root, "deploy", "--url", p.url, "--token", "k");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.deepEqual(p.deploys.sort(), ["ads-desk", "main"]);
    assert.equal(p.library.get("skills")?.get("house-style/SKILL.md")?.includes("Plain."), true);
    // No endpoint exists for the account's own AGENTS.md — said, not dropped.
    assert.match(r.stdout, /AGENTS\.md.*not sent/s);
  } finally {
    p.close();
  }
});

test("deploy <workspace> pushes just that one", async () => {
  const root = account();
  const p = await fakePlatform();
  try {
    const r = await foldrunAsync(root, "deploy", "ads-desk", "--url", p.url, "--token", "k");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.deepEqual(p.deploys, ["ads-desk"]);
  } finally {
    p.close();
  }
});

test("a deploy never removes a workspace the platform has and this folder does not", async () => {
  const root = account();
  const p = await fakePlatform();
  p.workspaces.set("someone-elses", new Map([["AGENTS.md", "# theirs\n"]]));
  try {
    await foldrunAsync(root, "deploy", "--url", p.url, "--token", "k");
    assert.ok(p.workspaces.has("someone-elses"), "left alone");
    assert.deepEqual(p.deleted, []);
  } finally {
    p.close();
  }
});
// The prompt for a person's own coding agent runs `init` and `deploy` with no
// terminal: the same name as a project that is there must not replace it.
test("a new folder's first deploy never replaces a project that is already there", async () => {
  const p = await fakePlatform();
  try {
    const theirs = new Map([["AGENTS.md", "theirs"], ["agents/writer/agent.md", "their writer"], ["flows/publish.md", "their flow"]]);
    p.workspaces.set("main", new Map(theirs));
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    const r = await foldrunAsync(root, "deploy", "main", "--url", p.url, "--token", "k");
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /main already exists/);
    assert.match(r.stdout, /3 files there would be REPLACED/);
    assert.match(r.stderr, /--to <new-name>/);
    assert.match(r.stderr, /pull main/);
    assert.deepEqual(p.deploys, []);
    assert.deepEqual(p.workspaces.get("main"), theirs, "their files are as they were");

    // Another name is a new project, and from then on the folder is its own.
    assert.equal((await foldrunAsync(root, "deploy", "main", "--to", "mine", "--url", p.url, "--token", "k")).status, 0);
    fs.appendFileSync(path.join(root, "projects/main/flows/publish.md"), "\nEdited.\n");
    const again = await foldrunAsync(root, "deploy", "main", "--to", "mine", "--url", p.url, "--token", "k");
    assert.equal(again.status, 0, again.stderr);
    assert.match(p.workspaces.get("mine")!.get("flows/publish.md")!, /Edited\./);

    // CI set by the shell an agent works in is nobody's consent; --yes is a person's word for it.
    assert.equal((await deployWith(p.url, root, { CI: "1" })).status, 1);
    assert.equal((await deployWith(p.url, root, {}, "--commit", "abc123")).status, 1);
    assert.equal((await foldrunAsync(root, "deploy", "main", "--yes", "--url", p.url, "--token", "k")).status, 0);
    assert.deepEqual(p.deploys, ["mine", "mine", "main"]);
  } finally {
    p.close();
  }
});

test("an organization-wide deploy looks at every project first: one refused, none deployed", async () => {
  const p = await fakePlatform();
  try {
    const theirs = new Map([["AGENTS.md", "theirs"], ["flows/publish.md", "their flow"]]);
    p.workspaces.set("main", new Map(theirs));
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    foldrunIn(root, "new", "alpha");
    const r = await foldrunAsync(root, "deploy", "--url", p.url, "--token", "k");
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, /nothing was deployed: main already exists/);
    assert.deepEqual(p.deploys, [], "alpha comes first and was not deployed either");
    assert.equal(p.library.size, 0);
    assert.equal((await foldrunAsync(root, "deploy", "--yes", "--url", p.url, "--token", "k")).status, 0);
    assert.deepEqual(p.deploys, ["alpha", "main"]);
  } finally {
    p.close();
  }
});

test("a project that holds only its AGENTS.md: a written one is asked about, the untouched template is not", async () => {
  const { starterFiles, blankWorkspaceFiles } = await import("@foldrun/core/starter");
  const p = await fakePlatform();
  const made = () => {
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    fs.appendFileSync(path.join(root, "projects/main/AGENTS.md"), "\nMine.\n");
    return root;
  };
  try {
    for (const make of [starterFiles, blankWorkspaceFiles]) {
      p.workspaces.set("main", new Map([["AGENTS.md", make("main").find((f: { path: string }) => f.path === "AGENTS.md")!.content]]));
      const r = await deployWith(p.url, made());
      assert.equal(r.status, 0, r.out);
    }
    p.workspaces.set("main", new Map([["AGENTS.md", "---\nname: main\n---\n\n# main\n\nOur prices, written by hand.\n"]]));
    const r = await deployWith(p.url, made());
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /1 file there would be REPLACED/);
    assert.match(p.workspaces.get("main")!.get("AGENTS.md")!, /by hand/);
  } finally {
    p.close();
  }
});

test("a flat folder made again under the same name is a new folder; an older link file changes nothing", async () => {
  const p = await fakePlatform();
  try {
    const dir = path.join(tmp(), "my-desk");
    foldrun("init", dir, "--flat");
    assert.equal((await deployWith(p.url, dir, {})).status, 0);
    fs.appendFileSync(path.join(dir, "flows/publish.md"), "\nEdited.\n");
    assert.equal((await deployWith(p.url, dir, {})).status, 0, "its own project");

    fs.rmSync(dir, { recursive: true });
    foldrun("init", dir, "--flat");
    const again = await deployWith(p.url, dir, {});
    assert.equal(again.status, 1, again.out);
    assert.match(p.workspaces.get("my-desk")!.get("flows/publish.md")!, /Edited\./);

    // From before the mark: only the parent's link file, or nothing at all.
    fs.rmSync(path.join(dir, ".foldrun"), { recursive: true });
    assert.equal((await deployWith(p.url, dir, {})).status, 0);
  } finally {
    p.close();
  }
});

test("every folder init did not just make deploys as before: a clone, a copy, a pulled one, with a sign-in or a token, CI or not", async () => {
  const p = await fakePlatform();
  const theirs = () => p.workspaces.set("main", new Map([["AGENTS.md", "theirs"], ["agents/writer/agent.md", "their writer"], ["flows/publish.md", "1. [[writer]] — Write.\n"]]));
  const home = tmp();
  fs.writeFileSync(path.join(home, "credentials.json"), JSON.stringify({ version: 1, current: "p", profiles: { p: { url: p.url, app: p.url, token: "t", account: "acme" } } }));
  const signedIn = { FOLDRUN_HOME: home, FOLDRUN_NO_AUTO_UPDATE: "1" };
  try {
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    const git = (cwd: string, ...args: string[]) => {
      const r = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd, encoding: "utf8" });
      assert.equal(r.status, 0, `${args.join(" ")}: ${r.stderr}`);
    };
    git(root, "init", "-q");
    git(root, "add", "-A");
    git(root, "commit", "-q", "--no-verify", "-m", "x");
    const clone = () => {
      const to = path.join(tmp(), "clone");
      git(root, "clone", "-q", root, to);
      assert.ok(!exists(to, "projects/main/.foldrun"), "the mark is never committed");
      return to;
    };
    theirs();
    const saved = await new Promise<{ status: number; out: string }>((resolve) => {
      execFile(process.env.KODER_RUNTIME || process.execPath, [CLI, "deploy", "main"], { encoding: "utf8", cwd: clone(), env: { ...ENV, CI: undefined, ...signedIn } }, (err, stdout, stderr) => resolve({ status: err && "code" in err ? Number(err.code) : 0, out: stdout + stderr }));
    });
    assert.equal(saved.status, 0, `a clone with a saved sign-in: ${saved.out}`);
    theirs();
    assert.equal((await deployWith(p.url, clone(), { CI: "true" })).status, 0, "a CI checkout");
    theirs();
    const copy = path.join(tmp(), "copy");
    fs.cpSync(root, copy, { recursive: true, filter: (f) => ![".git", ".foldrun"].includes(path.basename(f)) });
    assert.equal((await deployWith(p.url, copy)).status, 0, "a copied folder with a token");

    // A folder deployed once keeps its links when all of it is copied.
    assert.equal((await deployWith(p.url, root, {}, "--yes")).status, 0);
    fs.appendFileSync(path.join(root, "projects/main/flows/publish.md"), "\nEdited.\n");
    const whole = path.join(tmp(), "whole");
    fs.cpSync(root, whole, { recursive: true });
    assert.equal((await deployWith(p.url, whole)).status, 0);

    theirs();
    const pulled = tmp();
    assert.equal((await foldrunAsync(pulled, "pull", "main", "--url", p.url, "--token", "k")).status, 0);
    fs.appendFileSync(path.join(pulled, "projects/main/flows/publish.md"), "\nEdited.\n");
    assert.equal((await deployWith(p.url, pulled)).status, 0);
  } finally {
    p.close();
  }
});

// The assistant and the editor in the browser save straight to the project: a
// deploy from the laptop must not put the old copy back over that.
test("a deploy never silently replaces what was changed in the browser: it stops, pull brings it and keeps local edits, and then it goes", async () => {
  const p = await fakePlatform();
  try {
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    const run = (...args: string[]) => foldrunAsync(root, ...args, "--url", p.url, "--token", "k");
    assert.equal((await run("deploy", "main")).status, 0);
    const [flow, agent] = ["flows/publish.md", "agents/writer/agent.md"];
    const live = () => p.workspaces.get("main")!;
    const browser = (file: string, text: string) => live().set(file, live().get(file)! + text);
    const local = (file: string, text: string) => fs.appendFileSync(path.join(root, "projects/main", file), text);

    // Another file edited here, and an organization with its own AGENTS.md: init's untouched one is no clash.
    p.accountMd.route = true;
    p.accountMd.content = "# Their context\n";
    browser(flow, "\nFrom the browser.\n");
    local(agent, "\nFrom the laptop.\n");
    const before = new Map(live());
    const stopped = await run("deploy", "main");
    assert.equal(stopped.status, 1, stopped.stdout);
    assert.match(stopped.stdout, /main was changed on the platform/);
    assert.match(stopped.stdout, /1 file there would be REPLACED:\s+~ flows\/publish\.md/);
    assert.doesNotMatch(stopped.stdout, /writer/, "the file changed only here is not a question");
    assert.match(stopped.stderr, /nothing was deployed: .*Run `foldrun pull main` here.*--yes replaces/);
    assert.deepEqual(live(), before);
    assert.equal(p.deploys.length, 1);
    assert.equal((await deployWith(p.url, root, { CI: "1" }, "main")).status, 1, "CI set by an agent's shell is nobody's yes");

    const pulled = await run("pull", "main");
    assert.equal(pulled.status, 0, pulled.stdout + pulled.stderr);
    assert.match(pulled.stdout, /kept 1 file you changed here: projects\/main\/agents\/writer\/agent\.md/);
    assert.equal((await run("deploy", "main")).status, 0);
    assert.match(live().get(flow)!, /From the browser/);
    assert.match(live().get(agent)!, /From the laptop/);

    // Both sides changed one file: pull writes nothing and says so, --force names what it replaced.
    browser(flow, "\nBrowser again.\n");
    local(flow, "\nLaptop too.\n");
    assert.match((await run("deploy", "main")).stdout, /publish\.md.*changed here too/);
    const clash = await run("pull", "main");
    assert.equal(clash.status, 1);
    assert.match(clash.stdout, /nothing was written/);
    assert.match(read(root, "projects/main", flow), /Laptop too/);
    assert.equal((await run("deploy", "main")).status, 1, "a refused pull is not a pull");
    assert.match((await run("pull", "main", "--force")).stdout, /--force replaced 1 file you had changed here/);
    assert.equal((await run("deploy", "main")).status, 0);

    // --yes, --commit, an agent's own memory and a file the same on both sides go on.
    browser(flow, "\nOnce more.\n");
    assert.equal((await run("deploy", "main", "--commit", "abc")).status, 0);
    browser(flow, "\nOnce more.\n");
    assert.equal((await run("deploy", "main", "--yes")).status, 0);
    browser(flow, "\nSame.\n");
    local(flow, "\nSame.\n");
    fs.mkdirSync(path.join(root, "projects/main/memory"), { recursive: true });
    fs.writeFileSync(path.join(root, "projects/main/memory/learned.md"), "# Learned\n\nmine\n");
    live().set("memory/learned.md", "# Learned\n\nby a run\n");
    const same = await run("deploy", "main");
    assert.equal(same.status, 0, same.stdout + same.stderr);
  } finally {
    p.close();
  }
});

test("memory edited here is never lost: a deploy says the platform kept its own, and pull keeps it and says it is only here", async () => {
  const p = await fakePlatform();
  try {
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    const run = (...args: string[]) => foldrunAsync(root, ...args, "--url", p.url, "--token", "k");
    const note = path.join(root, "projects/main/memory/note.md");
    fs.mkdirSync(path.dirname(note), { recursive: true });
    fs.writeFileSync(note, "---\ntype: note\n---\nfirst\n");
    assert.equal((await run("deploy", "main")).status, 0);
    fs.appendFileSync(note, "mine\n");
    const sent = await run("deploy", "main");
    assert.equal(sent.status, 0, sent.stdout + sent.stderr);
    assert.match(sent.stdout, /not replaced there: memory\/note\.md/);
    for (let i = 0; i < 2; i++) {
      const pulled = await run("pull", "main");
      assert.equal(pulled.status, 0, pulled.stdout);
      assert.match(pulled.stdout, /not on the platform: projects\/main\/memory\/note\.md/);
      assert.match(fs.readFileSync(note, "utf8"), /mine/);
    }

    // An agent writes it too: both changed, and nothing is written.
    p.workspaces.get("main")!.set("memory/note.md", "by a run\n");
    assert.equal((await run("pull", "main")).status, 1);
    assert.match(fs.readFileSync(note, "utf8"), /mine/);

    // A stamp from before this was right took our copy for the platform's: it tells nothing.
    const file = path.join(root, ".foldrun/deployed.json");
    const all = JSON.parse(fs.readFileSync(file, "utf8"));
    const old = all[p.url].main;
    delete old.exact;
    delete old.pulled;
    old.files["memory/note.md"] = crypto.createHash("sha256").update(fs.readFileSync(note)).digest("hex").slice(0, 16);
    fs.writeFileSync(file, JSON.stringify(all));
    assert.equal((await run("pull", "main")).status, 1);
    assert.match(fs.readFileSync(note, "utf8"), /mine/);
  } finally {
    p.close();
  }
});

test("what agents write to memory and state comes down with no question, also after a deploy in between", async () => {
  const p = await fakePlatform();
  try {
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    const run = (...args: string[]) => foldrunAsync(root, ...args, "--url", p.url, "--token", "k");
    const files = ["memory/note.md", "state/cursor.json", "agents/writer/memory/own.md"];
    for (const f of files) {
      fs.mkdirSync(path.dirname(path.join(root, "projects/main", f)), { recursive: true });
      fs.writeFileSync(path.join(root, "projects/main", f), f.endsWith(".json") ? "{}\n" : "---\ntype: note\n---\nfirst\n");
    }
    assert.equal((await run("deploy", "main")).status, 0);
    // state/ is not sent by every core: what the agents hold there is the platform's either way.
    const write = (text: string) => { for (const f of files) p.workspaces.get("main")!.set(f, text); };
    write("one\n");
    fs.rmSync(path.join(root, "projects/main/state/cursor.json"));
    for (const text of ["one\n", "two\n"]) {
      write(text);
      if (text === "two\n") {
        fs.appendFileSync(path.join(root, "projects/main/flows/publish.md"), "\nEdited.\n");
        assert.equal((await run("deploy", "main")).status, 0);
      }
      const pulled = await run("pull", "main");
      assert.equal(pulled.status, 0, pulled.stdout);
      for (const f of files) assert.equal(read(root, "projects/main", f), text, f);
    }
    fs.writeFileSync(path.join(root, "projects/main/state/cursor.json"), "mine\n");
    assert.match((await run("pull", "main")).stdout, /not on the platform: projects\/main\/state\/cursor\.json/);
    assert.equal(read(root, "projects/main/state/cursor.json"), "mine\n");
  } finally {
    p.close();
  }
});

test("a flat folder's pull is refused, and one run beside it never passes for its own", async () => {
  const p = await fakePlatform();
  try {
    const parent = tmp();
    const flat = path.join(parent, "site");
    foldrun("init", flat, "--flat");
    const at = (cwd: string, ...args: string[]) => foldrunAsync(cwd, ...args, "--url", p.url, "--token", "k");
    assert.equal((await at(flat, "deploy")).status, 0);
    const live = p.workspaces.get("site")!;
    live.set("AGENTS.md", "# From the browser\n");
    const refused = await at(flat, "pull", "site");
    assert.equal(refused.status, 1, refused.stdout);
    assert.match(refused.stderr, /one project.*nothing was written.*`foldrun pull site` in an empty folder/);
    assert.ok(!exists(parent, "projects"));
    assert.equal((await at(parent, "pull", "site")).status, 0);
    const stopped = await at(flat, "deploy");
    assert.equal(stopped.status, 1, stopped.stdout);
    assert.match(stopped.stderr, /site was changed on the platform.*in an empty folder, put your own changes there, and deploy from there/);
    assert.match(stopped.stderr, /--yes .*also accepts every deletion/);
    assert.equal(p.workspaces.get("site")!.get("AGENTS.md"), "# From the browser\n");
  } finally {
    p.close();
  }
});

/** An organization folder in git, its flow deployed as `text`. */
async function inGit(p: Fake, rel: string, text: string) {
  const root = path.join(tmp(), "acme");
  foldrun("init", root);
  const git = (...args: string[]) => assert.equal(spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: root }).status, 0, args.join(" "));
  const file = path.join(root, "projects/main", rel);
  const commit = (body: string) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, body);
    git("add", "-A");
    git("commit", "-q", "--no-verify", "-m", "x");
  };
  git("init", "-q");
  commit(text);
  const run = (...args: string[]) => foldrunAsync(root, ...args, "--url", p.url, "--token", "k");
  assert.equal((await run("deploy", "main")).status, 0);
  return { root, git, file, commit, run, there: (body: string) => p.workspaces.get("main")!.set(rel, body) };
}
const STEP = "1. [[writer]] — ";

test("a teammate's deploy that git brought here is not a browser edit; an old version put back there is", async () => {
  const p = await fakePlatform();
  try {
    const g = await inGit(p, "flows/publish.md", `${STEP}one.\n`);
    g.commit(`${STEP}two.\n`);
    g.there(`${STEP}two.\n`);
    g.commit(`${STEP}two.\n\nMine on top.\n`);
    const kept = await g.run("pull", "main");
    assert.equal(kept.status, 0, kept.stdout);
    assert.match(fs.readFileSync(g.file, "utf8"), /Mine on top/);
    assert.equal((await g.run("deploy", "main")).status, 0);

    g.there(`${STEP}one.\n`);
    g.commit(`${STEP}three.\n`);
    const stopped = await g.run("deploy", "main");
    assert.equal(stopped.status, 1, stopped.stdout);
    assert.match(stopped.stderr, /pull main/);
    assert.doesNotMatch(stopped.stderr, /--commit/, "it would replace a real browser edit unasked");
    const clash = await g.run("pull", "main");
    assert.equal(clash.status, 1);
    assert.doesNotMatch(clash.stdout, /--commit/);
  } finally {
    p.close();
  }
});

test("HEAD holding the platform's version proves nothing for a file that is not as committed", async () => {
  const p = await fakePlatform();
  try {
    const g = await inGit(p, "flows/publish.md", `${STEP}three.\n`);
    g.commit(`${STEP}three.\n\nTheirs.\n`);
    g.there(`${STEP}three.\n\nTheirs.\n`);
    // As after `git reset --mixed`: HEAD is theirs, the file is still based on the one before.
    fs.writeFileSync(g.file, `${STEP}three.\n\nMine.\n`);
    assert.equal((await g.run("pull", "main")).status, 1);
    assert.equal((await g.run("deploy", "main")).status, 1);
    assert.match(p.workspaces.get("main")!.get("flows/publish.md")!, /Theirs/);
  } finally {
    p.close();
  }
});

test("a file name with a star is proved by its own history, not by the files it matches", async () => {
  const p = await fakePlatform();
  const doc = (x: string) => `---\ntype: note\n---\n${x}\n`;
  try {
    const g = await inGit(p, "knowledge/a*.md", doc("one"));
    const other = path.join(path.dirname(g.file), "ab.md");
    for (const x of ["one", "browser"]) {
      fs.writeFileSync(other, doc(x));
      g.git("add", "-A");
      g.git("commit", "-q", "--no-verify", "-m", "x");
    }
    g.commit(doc("mine"));
    g.there(doc("browser"));
    const r = await g.run("deploy", "main");
    assert.equal(r.status, 1, r.stdout);
    assert.equal(p.workspaces.get("main")!.get("knowledge/a*.md"), doc("browser"));
  } finally {
    p.close();
  }
});

test("two flat folders beside each other, deployed to one project, do not pass for each other; an old record asks", async () => {
  const p = await fakePlatform();
  try {
    const parent = tmp();
    const at = (dir: string, ...args: string[]) => foldrunAsync(path.join(parent, dir), "deploy", "--to", "pq", ...args, "--url", p.url, "--token", "k");
    const add = (dir: string, text: string) => fs.appendFileSync(path.join(parent, dir, "AGENTS.md"), text);
    for (const dir of ["one", "two"]) foldrun("init", path.join(parent, dir), "--flat");
    assert.equal((await at("one", "--yes")).status, 0);
    assert.equal((await at("two", "--yes")).status, 0);
    add("one", "\nFrom one.\n");
    assert.equal((await at("one", "--yes")).status, 0);
    add("two", "\nFrom two.\n");
    const r = await at("two");
    assert.equal(r.status, 1, r.stdout);
    assert.match(p.workspaces.get("pq")!.get("AGENTS.md")!, /From one/);

    const file = path.join(parent, ".foldrun/deployed.json");
    const all = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(file, JSON.stringify({ [p.url]: { pq: all[p.url]["./one pq"] } }));
    const old = await at("two");
    assert.equal(old.status, 1, old.stdout);
    assert.match(old.stdout, /pq may have been changed on the platform/);
  } finally {
    p.close();
  }
});

test("pull names what was deleted on one side only, and what the next deploy does with it", async () => {
  const p = await fakePlatform();
  try {
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    const run = (...args: string[]) => foldrunAsync(root, ...args, "--url", p.url, "--token", "k");
    assert.equal((await run("deploy", "main")).status, 0);
    fs.rmSync(path.join(root, "projects/main/agents/writer/agent.md"));
    p.workspaces.get("main")!.delete("flows/publish.md");
    const r = await run("pull", "main");
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /deleted here, brought back: projects\/main\/agents\/writer\/agent\.md\. .*next deploy asks to delete them there/);
    assert.match(r.stdout, /deleted on the platform, still here: projects\/main\/flows\/publish\.md\. .*next deploy puts them back there/);
  } finally {
    p.close();
  }
});

test("every project is looked at before any is deployed, and one changed while others deploy is left alone", async () => {
  const p = await fakePlatform();
  try {
    const root = account();
    const run = (...args: string[]) => foldrunAsync(root, "deploy", "--url", p.url, "--token", "k", ...args);
    assert.equal((await run()).status, 0);
    const edit = () => {
      for (const name of ["ads-desk", "main"]) fs.appendFileSync(path.join(root, "projects", name, "AGENTS.md"), "\nHere.\n");
    };
    const browser = () => p.workspaces.get("main")!.set("AGENTS.md", "browser\n");
    edit();
    browser();
    p.deploys.length = 0;
    const stopped = await run();
    assert.equal(stopped.status, 1);
    assert.deepEqual(p.deploys, [], "ads-desk is deployed first, and was not");

    assert.equal((await run("--yes")).status, 0);
    edit();
    p.deploys.length = 0;
    p.opts.onDeploy = browser;
    const late = await run();
    assert.equal(late.status, 1);
    assert.match(late.stdout, /main was changed on the platform meanwhile \(AGENTS\.md\)/);
    assert.deepEqual(p.deploys, ["ads-desk"]);
    assert.equal(p.workspaces.get("main")!.get("AGENTS.md"), "browser\n");
  } finally {
    p.close();
  }
});

test("a flow made in the browser is not deleted by a deploy: it is named, and pull brings it", async () => {
  const p = await fakePlatform();
  p.opts.removals = true;
  try {
    const root = path.join(tmp(), "acme");
    foldrun("init", root);
    const run = (...args: string[]) => foldrunAsync(root, ...args, "--url", p.url, "--token", "k");
    assert.equal((await run("deploy", "main")).status, 0);
    p.workspaces.get("main")!.set("flows/made.md", "1. [[writer]] — Made in the browser.\n");
    const stopped = await run("deploy", "main");
    assert.equal(stopped.status, 1);
    assert.match(stopped.stdout, /1 of them was added on the platform.*`foldrun pull main` brings it here/);
    assert.equal((await run("pull", "main")).status, 0);
    assert.equal((await run("deploy", "main")).status, 0);
    assert.ok(p.workspaces.get("main")!.has("flows/made.md"));
  } finally {
    p.close();
  }
});

test("pull keeps its link file out of git, and adds one line to a person's own .gitignore", async () => {
  const p = await fakePlatform();
  try {
    p.workspaces.set("main", new Map([["AGENTS.md", "x"]]));
    const pull = async (cwd: string) => assert.equal((await foldrunAsync(cwd, "pull", "--url", p.url, "--token", "k")).status, 0);
    const empty = tmp();
    await pull(empty);
    assert.equal(spawnSync("git", ["init", "-q"], { cwd: empty }).status, 0);
    assert.ok(exists(empty, ".foldrun/deployed.json"));
    assert.doesNotMatch(spawnSync("git", ["status", "--porcelain", "-uall"], { cwd: empty, encoding: "utf8" }).stdout, /\.foldrun/);
    await pull(empty);
    assert.equal(read(empty, ".gitignore"), ".foldrun/\n", "once");
    for (const [own, after] of [["dist\n*.log", "dist\n*.log\n.foldrun/\n"], ["dist\r\n", "dist\r\n.foldrun/\r\n"], ["/.foldrun\n", "/.foldrun\n"], ["a\r\n.foldrun/\r\n", "a\r\n.foldrun/\r\n"]]) {
      const dir = tmp();
      fs.writeFileSync(path.join(dir, ".gitignore"), own);
      await pull(dir);
      assert.equal(read(dir, ".gitignore"), after);
    }
  } finally {
    p.close();
  }
});

test("a flat workspace deploys exactly as it did, under its folder name", async () => {
  const dir = path.join(tmp(), "my-desk");
  foldrun("init", dir, "--flat");
  const p = await fakePlatform();
  try {
    const r = await foldrunAsync(dir, "deploy", "--url", p.url, "--token", "k");
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.deepEqual(p.deploys, ["my-desk"]);
    assert.ok(p.workspaces.get("my-desk")?.has("flows/publish.md"));
  } finally {
    p.close();
  }
});
