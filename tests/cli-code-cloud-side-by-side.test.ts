// FOL-566: a cloud job names its own repository, and may take sibling repositories side by side (platform + core);
// its one patch comes back as one patch for each repository. These are the parts that need no terminal: the call
// read, the places resolved, the patch cut against what git itself writes, the layout kept for a later apply.

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { cloudTasks, cloudJobsInput, cloudAskLine } from "../src/code-cloud-jobs.mjs";
import { splitPatchByRepo, patchText, patchBytes, patchSections } from "../src/code-patch.mjs";

const cloud = { agents: ["coder"], own: "coder" };
const git = (dir: string, ...args: string[]) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", ...args]);

/** A folder of repositories, as ~/foldrun is: two side by side, one nested a level down, a plain folder. */
function folder(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-sbs-"));
  for (const name of ["foldrun-platform", "foldrun-core", "group/inner", "odd name"]) {
    const d = path.join(root, name);
    fs.mkdirSync(path.join(d, "src"), { recursive: true });
    fs.writeFileSync(path.join(d, "src", "x.ts"), `export const x = "${name}";\n`);
    git(d, "init", "-q");
    git(d, "add", "-A");
    git(d, "commit", "-qm", "base");
  }
  fs.mkdirSync(path.join(root, "plain"));
  return root;
}

test("cloudTasks: a task is its instruction or { task, path, with }; other keys and empty tasks are refused", () => {
  assert.deepEqual(cloudTasks({ tasks: ["a", { task: " b ", path: "p", with: ["c"] }] }), { tasks: ["a", "b"], places: [{}, { path: "p", with: ["c"] }] });
  assert.match(String(cloudTasks({ tasks: [{ task: "a", repo: "x" }] }).error), /not "repo"/);
  assert.match(String(cloudTasks({ tasks: [{ path: "x" }] }).error), /none empty/);
  assert.match(String(cloudTasks({ tasks: [{ task: "  " }] }).error), /none empty/);
});

test("cloudJobsInput: each task's path and with over the call's; the old shape stays when no task names its own", () => {
  // Unchanged without the new fields (FOL-351's shape).
  assert.deepEqual(cloudJobsInput({ tasks: ["a"], path: "repo-b" }, cloud), { folder: true, tasks: ["a"], agent: null, description: "", path: "repo-b" });
  assert.deepEqual(cloudJobsInput({ tasks: ["a", { task: "b", path: "core" }], path: "platform", with: ["core"] }, cloud), {
    folder: true,
    tasks: ["a", "b"],
    agent: null,
    description: "",
    path: "platform",
    places: [
      { path: "platform", with: ["core"] },
      { path: "core", with: ["core"] },
    ],
  });
  assert.deepEqual((cloudJobsInput({ tasks: [{ task: "a", path: "x", with: ["y"] }, "b"] }, cloud) as any).places, [{ path: "x", with: ["y"] }, {}]);
  // An empty with on a task: none beside it, whatever the call says (Codex).
  assert.deepEqual((cloudJobsInput({ tasks: [{ task: "a", with: [] }, "b"], path: "p", with: ["c"] }, cloud) as any).places, [{ path: "p" }, { path: "p", with: ["c"] }]);
  assert.match((cloudJobsInput({ tasks: ["a"], with: [] }, cloud) as any).problem, /with is a list/);
  assert.match((cloudJobsInput({ tasks: ["a"], with: "core" }, cloud) as any).problem, /with is a list/);
  assert.match((cloudJobsInput({ tasks: ["a"], with: ["ok", "bad\u0007"] }, cloud) as any).problem, /plain text/);
  assert.match((cloudJobsInput({ tasks: ["a"], with: Array.from({ length: 9 }, (_, i) => `r${i}`) }, cloud) as any).problem, /at most 8/);
  assert.match((cloudJobsInput({ tasks: [{ task: "a", path: "" }] }, cloud) as any).problem, /task 1: path is a folder/);
  assert.match((cloudJobsInput({ folder: false, tasks: ["a"], with: ["x"] }, cloud) as any).problem, /with goes with folder: true/);
  assert.match((cloudJobsInput({ folder: false, tasks: [{ task: "a", path: "x" }] }, cloud) as any).problem, /goes with folder: true/);
});

test("cloudJobPlaces: tasks in different repositories get their own copy; with puts siblings side by side; nesting, the folder itself and odd names are refused", async () => {
  const { cloudJobPlaces, withSideBySide, cloudSetLabel } = await import("../src/commands.mjs");
  const root = folder();
  const real = fs.realpathSync(root);
  const read = (input: any) => cloudJobPlaces(root, cloudJobsInput(input, cloud) as any) as any;
  // Each task its own repository: two copies.
  const two = read({ tasks: [{ task: "a", path: "foldrun-cli-like" }] });
  assert.match(two.problem, /task 1: .*no such folder|no such folder/);
  const own = read({ tasks: [{ task: "a", path: "foldrun-platform" }, { task: "b", path: "foldrun-core" }] });
  assert.equal(own.sets.length, 2);
  assert.deepEqual(own.of, [0, 1]);
  assert.deepEqual(own.sets.map((s: any) => [s.multi, s.repos.map((r: any) => r.rel)]), [[false, ["foldrun-platform"]], [false, ["foldrun-core"]]]);
  // Side by side: platform with core; core with platform shares the same copy, each with its own primary.
  const sbs = read({ tasks: [{ task: "a", path: "foldrun-platform", with: ["foldrun-core"] }, { task: "b", path: "foldrun-core", with: ["foldrun-platform", "./foldrun-core/src"] }] });
  assert.equal(sbs.sets.length, 1, "the same repositories, one copy");
  assert.deepEqual(sbs.primary, ["foldrun-platform", "foldrun-core"]);
  assert.deepEqual(sbs.sets[0].repos.map((r: any) => [r.rel, r.dir]), [["foldrun-core", path.join(real, "foldrun-core")], ["foldrun-platform", path.join(real, "foldrun-platform")]]);
  assert.equal(cloudSetLabel(sbs.sets[0]), "the repositories foldrun-core, foldrun-platform, side by side");
  const told = withSideBySide("run the tests", sbs.sets[0], "foldrun-platform");
  assert.match(told, /^\[Your folder holds 2 git repositories side by side.*foldrun-platform\/ is the one this task is about; foldrun-core\/ is beside it/);
  assert.match(told, /\n\nrun the tests$/);
  assert.equal(withSideBySide("t", own.sets[0], "foldrun-platform"), "t", "one repository: the task as it was");
  // A repository a level down is fine beside one at the top.
  assert.deepEqual(read({ tasks: ["a"], path: "foldrun-core", with: ["group/inner"] }).sets[0].repos.map((r: any) => r.rel), ["foldrun-core", "group/inner"]);
  // Refused: the folder itself as the job's repository, a name a patch header would quote, one in another.
  const inRepo = path.join(root, "foldrun-core");
  assert.match((cloudJobPlaces(inRepo, cloudJobsInput({ tasks: ["a"], with: ["src"] }, cloud) as any) as any).problem, /this folder itself/);
  assert.match(read({ tasks: ["a"], path: "foldrun-core", with: ["odd name"] }).problem, /cannot go side by side/);
  assert.match(read({ tasks: ["a"], path: "foldrun-core", with: ["plain"] }).problem, /with: path "plain" is not a git repository/);
  assert.match(read({ tasks: ["a"], path: "foldrun-core", with: ["../x"] }).problem, /climbs out/);
  fs.mkdirSync(path.join(root, "group", "sub"));
  git(path.join(root, "group"), "init", "-q");
  assert.match(read({ tasks: ["a"], path: "group", with: ["group/inner"] }).problem, /is inside the repository "group"/);
});

test("cloudAskLine names every copy that goes when tasks name their own repositories", () => {
  assert.match(cloudAskLine({ n: 2, folder: true, ws: "d", host: "h", agent: "coder", estimate: "E", copies: ["the repository a", "the repositories b, c, side by side"] }), /^2 cloud jobs, side by side: sends 2 copies — the repository a; the repositories b, c, side by side — in this folder to d on h/);
  assert.match(cloudAskLine({ n: 1, folder: true, ws: "d", host: "h", agent: "coder", estimate: "E", copies: ["the repositories b, c, side by side"] }), /sends a copy of the repositories b, c, side by side — in this folder/);
});

/**
 * The platform's patch, made as snapshot-patch.ts makes it (same git options), of a folder holding both repositories
 * under their paths — and each repository's own patch of the same change, made inside it alone.
 */
function changedPair() {
  const root = folder();
  const changes: Record<string, (d: string) => void> = {
    "foldrun-platform": (d) => {
      fs.appendFileSync(path.join(d, "src", "x.ts"), "export const y = 1;\n");
      fs.writeFileSync(path.join(d, "sp ace b x.txt"), "a space and ' b/' in the name\n");
      fs.writeFileSync(path.join(d, 'q"uote.txt'), "quoted\n");
      fs.writeFileSync(path.join(d, "bin.dat"), Buffer.from([0, 1, 2, 255]));
    },
    "foldrun-core": (d) => {
      fs.rmSync(path.join(d, "src", "x.ts"));
      fs.writeFileSync(path.join(d, "latin.txt"), Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]));
      fs.writeFileSync(path.join(d, "--- a.txt"), "--- not a header\n+++ nor this\n");
    },
  };
  const made = (cwd: string) => {
    const env = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" };
    spawnSync("git", ["-C", cwd, "-c", "core.autocrlf=false", "add", "-A"], { env });
    return spawnSync("git", ["-C", cwd, "-c", "core.quotepath=off", "diff", "--cached", "--binary", "--no-renames", "--no-ext-diff", "--no-textconv"], { env, maxBuffer: 1 << 26 }).stdout as Buffer;
  };
  // The composite, as the sandbox's snapshot/ holds it.
  const both = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-sbs-both-"));
  git(both, "init", "-q");
  for (const rel of Object.keys(changes)) fs.cpSync(path.join(root, rel), path.join(both, rel), { recursive: true, filter: (f) => !f.split(path.sep).includes(".git") });
  fs.chmodSync(path.join(both, "foldrun-core", "src"), 0o755);
  git(both, "add", "-A");
  git(both, "commit", "-qm", "base");
  const own: Record<string, Buffer> = {};
  for (const [rel, change] of Object.entries(changes)) {
    change(path.join(both, rel));
    change(path.join(root, rel));
    own[rel] = made(path.join(root, rel));
    // Put the repository back as it was sent, so the part applies to it.
    git(path.join(root, rel), "reset", "-q", "--hard");
    git(path.join(root, rel), "clean", "-qfd");
  }
  fs.chmodSync(path.join(both, "foldrun-platform", "src", "x.ts"), 0o755);
  return { root, whole: made(both), own };
}

test("splitPatchByRepo: the platform's patch of repositories side by side is cut into exactly the patch git makes in each repository", () => {
  const { whole, own } = changedPair();
  const got = splitPatchByRepo(patchText(whole), ["foldrun-core", "foldrun-platform"]) as any;
  assert.ok(got.parts, got.problem);
  assert.deepEqual(got.parts.map((p: any) => p.rel), ["foldrun-core", "foldrun-platform"]);
  assert.ok(patchBytes(got.parts[0].text).equals(own["foldrun-core"] as Buffer), "core's part is core's own patch, byte for byte (a non-UTF-8 file, a deletion, a file named like a header)");
  // platform's own patch lacks the mode change, which only the composite made: compare the files it shares.
  const platform = patchBytes(got.parts[1].text).toString("latin1");
  for (const piece of (own["foldrun-platform"] as Buffer).toString("latin1").split(/(?=^diff --git )/m)) assert.ok(platform.includes(piece.startsWith("diff --git a/src/x.ts") ? piece.split("\n")[0] : piece), `platform's part holds: ${piece.split("\n")[0]}`);
  assert.match(platform, /^diff --git a\/src\/x\.ts b\/src\/x\.ts\nold mode 100644\nnew mode 100755\n/m, "a mode change keeps its header");
  assert.match(platform, /^diff --git "a\/q\\"uote\.txt" "b\/q\\"uote\.txt"$/m, "a quoted name loses its prefix inside the quotes");
  assert.match(platform, /^\+\+\+ b\/sp ace b x\.txt\t$/m, "git's tab after a name with a space stays");
});

test("splitPatchByRepo refuses, rather than guesses: a file outside every repository, a header that is not git's, text before the first file", () => {
  const ok = "diff --git a/r1/f b/r1/f\nnew file mode 100644\nindex 0000000..d00491f\n--- /dev/null\n+++ b/r1/f\n@@ -0,0 +1 @@\n+1\n";
  assert.ok("parts" in splitPatchByRepo(ok, ["r1", "r2"]));
  assert.match((splitPatchByRepo(ok.replaceAll("r1/f", "top.txt"), ["r1", "r2"]) as any).problem, /in none of the job's repositories/);
  assert.match((splitPatchByRepo(ok.replace("b/r1/f\nnew", "b/r2/f\nnew"), ["r1", "r2"]) as any).problem, /does not read as git writes one/);
  assert.match((splitPatchByRepo(ok.replace("+++ b/r1/f", "+++ b/r2/f"), ["r1", "r2"]) as any).problem, /a line a split cannot read/);
  assert.match((splitPatchByRepo(ok.replace("new file mode 100644", "rename from r1/f"), ["r1", "r2"]) as any).problem, /a line a split cannot read/);
  assert.match((splitPatchByRepo(ok.replace("new file mode 100644", "new file mode 120000"), ["r1"]) as any).problem, /cannot read/, "a link is no mode a split takes");
  assert.match((splitPatchByRepo(`From: x\n${ok}`, ["r1"]) as any).problem, /text before its first file/);
  assert.match((splitPatchByRepo(ok, ["odd name"]) as any).problem, /not ones a patch can be split by/);
  // A hunk line that reads like a header is the file's text: it stays as it is.
  const hunk = "diff --git a/r1/f b/r1/f\nindex 1..2 100644\n--- a/r1/f\n+++ b/r1/f\n@@ -1 +1 @@\n---- a/r1/f\n+++++ b/r1/g\n";
  assert.equal((splitPatchByRepo(hunk, ["r1"]) as any).parts[0].text, "diff --git a/f b/f\nindex 1..2 100644\n--- a/f\n+++ b/f\n@@ -1 +1 @@\n---- a/r1/f\n+++++ b/r1/g\n");
});

test("splitCloudPatch: git reads each part as the whole patch under that repository, and each applies there", async () => {
  const { splitCloudPatch, cloudJobPlaces } = await import("../src/commands.mjs");
  const { root, whole } = changedPair();
  const places = cloudJobPlaces(root, cloudJobsInput({ tasks: ["a"], path: "foldrun-platform", with: ["foldrun-core"] }, cloud) as any) as any;
  const got = splitCloudPatch(whole, places.sets[0].repos) as any;
  assert.ok(got.parts, got.problem);
  for (const part of got.parts) {
    const check = spawnSync("git", ["-C", part.repo.dir, "apply", "--check"], { input: part.patch });
    assert.equal(check.status, 0, `${part.repo.rel}: ${check.stderr}`);
  }
  assert.deepEqual(got.parts.map((p: any) => p.files.sort()), [["--- a.txt", "latin.txt", "src/x.ts"], ['q"uote.txt', "bin.dat", "sp ace b x.txt", "src/x.ts"].sort()]);
  // A piece at the top of the folder, outside both: not split.
  const stray = Buffer.concat([whole, Buffer.from("diff --git a/top.txt b/top.txt\nnew file mode 100644\nindex 0000000..d00491f\n--- /dev/null\n+++ b/top.txt\n@@ -0,0 +1 @@\n+1\n")]);
  assert.match((splitCloudPatch(stray, places.sets[0].repos) as any).problem, /none of the job's repositories/);
});

test("the layout of a side-by-side run is kept on this computer and read back only whole", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-sbs-home-"));
  const was = process.env.FOLDRUN_HOME;
  process.env.FOLDRUN_HOME = home;
  try {
    const { keepCloudLayout, readCloudLayout, sentSideBySide } = await import("../src/commands.mjs");
    const root = fs.realpathSync(home);
    const repos = [{ rel: "a", dir: path.join(root, "a"), id: "1:2" }, { rel: "b/c", dir: path.join(root, "b/c"), id: "3:4" }];
    keepCloudLayout("run-1", "desk", home, repos);
    assert.deepEqual(readCloudLayout("run-1"), { run: "run-1", ws: "desk", root, repos });
    // A record naming a repository away from root + its path, or without its identity, is no layout (Codex).
    keepCloudLayout("run-4", "desk", home, [repos[0], { rel: "b/c", dir: "/elsewhere/b/c", id: "3:4" }] as any);
    assert.equal(readCloudLayout("run-4"), null);
    keepCloudLayout("run-5", "desk", home, [repos[0], { rel: "b/c", dir: path.join(root, "b/c") }] as any);
    assert.equal(readCloudLayout("run-5"), null);
    // The run's own task says it was sent side by side, after who started it, or alone; a task that only quotes it does not.
    assert.ok(sentSideBySide({ steps: [{ task: '[You were started by the foldrun code session c in project "d". x]\n\n[Your folder holds 2 git repositories side by side, ...]\n\nt' }] }));
    assert.ok(sentSideBySide({ task: "[Your folder holds 3 git repositories side by side, ...]\n\nt" }));
    assert.ok(!sentSideBySide({ task: "please: [Your folder holds 2 git repositories side by side]" }));
    assert.ok(!sentSideBySide({ task: "plain" }));
    // As the platform keeps a run: the task in a step's instruction, the conversation's copy in input.text (Codex).
    assert.ok(sentSideBySide({ steps: [{ agent: "coder", instruction: "[Your folder holds 2 git repositories side by side, ...]\n\nt" }] }));
    assert.ok(sentSideBySide({ input: { text: "[Your folder holds 2 git repositories side by side, ...]\n\nt" } }));
    assert.equal(fs.statSync(path.join(home, "cloud-layouts", "run-1.json")).mode & 0o777, 0o600);
    assert.equal(readCloudLayout("run-2"), null);
    assert.equal(readCloudLayout("../run-1"), null, "a run id is never a path");
    keepCloudLayout("../evil", "desk", home, repos);
    assert.ok(!fs.existsSync(path.join(home, "evil.json")));
    // A record that lists a repository by an odd path is not a layout.
    fs.writeFileSync(path.join(home, "cloud-layouts", "run-3.json"), JSON.stringify({ run: "run-3", root: "/x", repos: [{ rel: "a", dir: "/x/a" }, { rel: "../b", dir: "/b" }] }));
    assert.equal(readCloudLayout("run-3"), null);
  } finally {
    if (was === undefined) delete process.env.FOLDRUN_HOME;
    else process.env.FOLDRUN_HOME = was;
  }
});

// A whole start, against a fake platform on a local port (tests/fake-platform.ts): what is sent, and where each
// repository's part goes.
test("startCloudJobs: tasks in different repositories send a copy each; a side-by-side job's patch goes into each repository, asked once each", async () => {
  // Its own FOLDRUN_HOME always: the layout it keeps (and the old ones it prunes) never touch a real one (Codex).
  const wasHome = process.env.FOLDRUN_HOME;
  process.env.FOLDRUN_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "foldrun-sbs-home-"));
  process.env.FOLDRUN_START_BACKOFF_MS = "0";
  const { serve, raw } = await import("./fake-platform.ts");
  const { startCloudJobs, readCloudLayout } = await import("../src/commands.mjs");
  const { root, whole } = changedPair();
  let snaps = 0;
  let runs = 0;
  const p = await serve({
    "GET /v1/projects/desk/agents": () => ({ agents: [{ name: "coder" }] }),
    "POST /v1/projects/desk/snapshots": () => ({ snapshotId: `snap-${++snaps}`, files: 1, bytes: 1 }),
    "POST /v1/projects/desk/agents/coder/run": () => ({ ok: true, runId: `run-sbs-${++runs}` }),
    ...Object.fromEntries(
      [1, 2, 3].flatMap((n) => [
        [`GET /v1/projects/desk/runs/run-sbs-${n}`, () => ({ id: `run-sbs-${n}`, status: "completed", snapshot: { id: `snap-${n}` }, steps: [{ agent: "coder", result: "done" }] })],
        [`GET /v1/projects/desk/runs/run-sbs-${n}/archive`, (_b: string, q: URLSearchParams) => (q.get("path") === "snapshot.json" ? { status: n === 1 ? "changed" : "unchanged", modified: [] } : raw(whole, "application/octet-stream"))],
      ]),
    ),
  } as any);
  try {
    const asked: Array<{ dir: string; at: string }> = [];
    const uploads: string[] = [];
    const pool: any = { jobs: [], results: [], next: 1, nudged: false, wake: new Set(), stopped: new Set(), unsure: false, unsureSaid: false };
    const h: any = { pool, asked: false, at: { turn: 1, tid: null, context: "ctx" }, say: (f: () => void) => f(), approveApply: async (_n: number, _l: string[], _p: any, dir: string, at: string) => (asked.push({ dir, at }), true), changed: () => {}, approveUpload: async (pack: any, dest: string) => (uploads.push(`${dest} | ${pack.paths.filter((x: string) => x.endsWith("x.ts")).join(",")}`), true) };
    const s: any = { url: p.url, flags: { token: "k" }, ws: "desk", dir: root, agent: "coder", context: "ctx", here: {}, ledger: [] };
    const log = console.log;
    console.log = () => {};
    let said: any;
    try {
      said = await startCloudJobs(s, cloudJobsInput({ tasks: [{ task: "fix platform", path: "foldrun-platform", with: ["foldrun-core"] }, { task: "core alone", path: "foldrun-core" }] }, cloud) as any, new AbortController().signal, h);
      await Promise.all(pool.jobs.map((j: any) => j.finished));
    } finally {
      console.log = log;
    }
    assert.ok(!said.isError, said.text);
    // Two copies: the pair, and core alone; each asked about before either left.
    assert.equal(snaps, 2);
    assert.deepEqual(uploads, [`desk on ${p.url.replace(/^https?:\/\//, "")} (the repositories foldrun-core, foldrun-platform, side by side in this folder) | foldrun-core/src/x.ts,foldrun-platform/src/x.ts`, `desk on ${p.url.replace(/^https?:\/\//, "")} (the repository foldrun-core in this folder) | src/x.ts`]);
    const starts = p.seen.filter((x: any) => x.method === "POST" && x.url.endsWith("/run")).map((x: any) => JSON.parse(x.body));
    assert.deepEqual(starts.map((b: any) => b.snapshot), ["snap-1", "snap-2"]);
    // After who started it (withParent), where it is.
    assert.match(starts[0].task, /^\[You were started by the foldrun code session ctx[^\]]*\]\n\n\[Your folder holds 2 git repositories side by side[^\]]*foldrun-platform\/ is the one this task is about[^\]]*\]\n\nfix platform$/);
    assert.ok(!starts[1].task.includes("side by side") && starts[1].task.endsWith("\n\ncore alone"), "a job on one repository is told nothing more");
    // The pair's patch: one part into each repository, each asked about there; /undo has one entry each.
    const real = fs.realpathSync(root);
    assert.deepEqual(asked, [{ dir: path.join(real, "foldrun-core"), at: "foldrun-core" }, { dir: path.join(real, "foldrun-platform"), at: "foldrun-platform" }]);
    assert.ok(fs.existsSync(path.join(root, "foldrun-core", "latin.txt")) && !fs.existsSync(path.join(root, "foldrun-core", "src", "x.ts")));
    assert.match(fs.readFileSync(path.join(root, "foldrun-platform", "src", "x.ts"), "utf8"), /export const y = 1;/);
    assert.ok(!fs.existsSync(path.join(root, "foldrun-platform", "latin.txt")), "nothing of core's went into platform");
    assert.deepEqual(s.applied.map((a: any) => a.at), ["foldrun-core", "foldrun-platform"]);
    const res = pool.results.find((r: any) => r.id === "run-sbs-1");
    assert.match(res.outcome, /^foldrun-core: put into the folder; foldrun-platform: put into the folder$/);
    assert.match(res.changes, /In foldrun-core: It changed foldrun-core\/--- a\.txt, foldrun-core\/latin\.txt, foldrun-core\/src\/x\.ts\. Put into the folder/);
    assert.equal(readCloudLayout("run-sbs-1")?.repos.length, 2, "kept for a later report --apply");
    assert.equal(readCloudLayout("run-sbs-2"), null);
  } finally {
    p.close();
    if (wasHome === undefined) delete process.env.FOLDRUN_HOME;
    else process.env.FOLDRUN_HOME = wasHome;
  }
});

test("report --apply on a side-by-side run: only into the folder it was sent from; a part already in is left as it is, the rest goes in", async () => {
  const { applySideBySide, cloudJobPlaces, splitCloudPatch } = await import("../src/commands.mjs");
  const { root, whole } = changedPair();
  const repos = (cloudJobPlaces(root, cloudJobsInput({ tasks: ["a"], path: "foldrun-platform", with: ["foldrun-core"] }, cloud) as any) as any).sets[0].repos;
  const layout = { root: fs.realpathSync(root), repos };
  const log = console.log;
  console.log = () => {};
  try {
    await assert.rejects(applySideBySide(path.join(root, "foldrun-core"), whole, { yes: true }, "run-r", layout), /goes back only there/);
    // core's part was put in by the session; platform's was declined.
    const core = (splitCloudPatch(whole, repos) as any).parts[0];
    execFileSync("git", ["-C", core.repo.dir, "apply"], { input: core.patch });
    assert.equal(await applySideBySide(root, whole, { yes: true }, "run-r", layout), 0);
  } finally {
    console.log = log;
  }
  assert.match(fs.readFileSync(path.join(root, "foldrun-platform", "src", "x.ts"), "utf8"), /export const y = 1;/);
  assert.ok(fs.existsSync(path.join(root, "foldrun-core", "latin.txt")));
});

test("report --apply on a side-by-side run: files a session took one by one are left, the rest go in; a mode change git only warns about is put in, not skipped", async () => {
  const { applySideBySide, cloudJobPlaces, splitCloudPatch } = await import("../src/commands.mjs");
  const { root, whole } = changedPair();
  const repos = (cloudJobPlaces(root, cloudJobsInput({ tasks: ["a"], path: "foldrun-platform", with: ["foldrun-core"] }, cloud) as any) as any).sets[0].repos;
  const layout = { root: fs.realpathSync(root), repos };
  const log = console.log;
  console.log = () => {};
  try {
    // Only latin.txt of core's three files was taken in the session.
    const core = (splitCloudPatch(whole, repos) as any).parts[0];
    const latin = patchSections(patchText(core.patch)).find((x) => x.startsWith("diff --git a/latin.txt"));
    execFileSync("git", ["-C", core.repo.dir, "apply"], { input: patchBytes(latin as string) });
    assert.equal(await applySideBySide(root, whole, { yes: true }, "run-f", layout), 0);
    assert.ok(!fs.existsSync(path.join(root, "foldrun-core", "src", "x.ts")) && fs.existsSync(path.join(root, "foldrun-core", "--- a.txt")));
    assert.match(fs.readFileSync(path.join(root, "foldrun-platform", "src", "x.ts"), "utf8"), /export const y = 1;/);
    // A mode-only change: git's reverse check passes on a 644 file with only a warning; the bit must still be set.
    const plat = path.join(root, "foldrun-platform");
    fs.writeFileSync(path.join(plat, "run.sh"), "echo hi\n");
    fs.chmodSync(path.join(plat, "run.sh"), 0o644);
    git(plat, "add", "run.sh");
    git(plat, "commit", "-qm", "run.sh");
    const modeOnly = Buffer.from("diff --git a/foldrun-platform/run.sh b/foldrun-platform/run.sh\nold mode 100644\nnew mode 100755\n");
    assert.equal(await applySideBySide(root, modeOnly, { yes: true }, "run-m", layout), 0);
    assert.ok((fs.statSync(path.join(plat, "run.sh")).mode & 0o111) !== 0, "the executable bit was put in");
    // Run again: now it is in, and left as it is; git reads only the owner's bit, so group and other bits do not count.
    fs.chmodSync(path.join(plat, "run.sh"), 0o744);
    assert.equal(await applySideBySide(root, modeOnly, { yes: true }, "run-m", layout), 0);
    assert.equal(fs.statSync(path.join(plat, "run.sh")).mode & 0o777, 0o744, "left as it is");
    // A file whose change could be read back at other lines is still put in: only its exact bytes count as in.
    fs.writeFileSync(path.join(plat, "twice.txt"), "z\na\nb\nc\nq\nz\na\nB\nc\nq\n");
    git(plat, "add", "twice.txt");
    git(plat, "commit", "-qm", "twice");
    const oldId = execFileSync("git", ["-C", plat, "hash-object", "twice.txt"], { encoding: "utf8" }).trim();
    const newId = execFileSync("git", ["-C", plat, "hash-object", "--stdin"], { input: "z\na\nB\nc\nq\nz\na\nB\nc\nq\n", encoding: "utf8" }).trim();
    const twice = Buffer.from(`diff --git a/foldrun-platform/twice.txt b/foldrun-platform/twice.txt\nindex ${oldId}..${newId} 100644\n--- a/foldrun-platform/twice.txt\n+++ b/foldrun-platform/twice.txt\n@@ -2,3 +2,3 @@\n a\n-b\n+B\n c\n`);
    assert.equal(await applySideBySide(root, twice, { yes: true }, "run-t", layout), 0);
    assert.equal(fs.readFileSync(path.join(plat, "twice.txt"), "utf8"), "z\na\nB\nc\nq\nz\na\nB\nc\nq\n");
  } finally {
    console.log = log;
  }
});

test("report --apply twice on a repository with CRLF: put in with its CRLF kept, then known to be in, whichever endings were sent", async () => {
  const { applySideBySide, cloudJobPlaces } = await import("../src/commands.mjs");
  const root = folder();
  const plat = path.join(root, "foldrun-platform");
  const repos = (cloudJobPlaces(root, cloudJobsInput({ tasks: ["a"], path: "foldrun-platform", with: ["foldrun-core"] }, cloud) as any) as any).sets[0].repos;
  const layout = { root: fs.realpathSync(root), repos };
  const log = console.log;
  console.log = () => {};
  try {
    for (const [f, end] of [["lf.txt", "\n"], ["crlf.txt", "\r\n"]] as const) {
      fs.writeFileSync(path.join(plat, f), "a\r\nb\r\nc\r\n");
      const sent = `a${end}b${end}c${end}`;
      const id = (t: string) => execFileSync("git", ["-C", plat, "hash-object", "--stdin", "--no-filters"], { input: t, encoding: "utf8" }).trim();
      const line = end === "\n" ? "" : "\r";
      const p = `foldrun-platform/${f}`;
      const patch = Buffer.from(`diff --git a/${p} b/${p}\nindex ${id(sent)}..${id(`a${end}B\nc${end}`)} 100644\n--- a/${p}\n+++ b/${p}\n@@ -1,3 +1,3 @@\n a${line}\n-b${line}\n+B\n c${line}\n`);
      for (const _ of [1, 2]) {
        assert.equal(await applySideBySide(root, patch, { yes: true }, "run-e", layout), 0);
        assert.equal(fs.readFileSync(path.join(plat, f), "utf8"), "a\r\nB\r\nc\r\n", f);
      }
    }
  } finally {
    console.log = log;
  }
});
