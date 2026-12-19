// `foldrun organization git` and `foldrun project repo` (FOL-767): the team's
// GitHub / GitLab connections and a project's linked repository, against a
// fake platform.
//
//   node --test tests/cli-team-git.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { serve, at } from "./fake-platform.ts";

const CONNS = {
  connections: [
    { id: "rc_aaaaaaaaaaaa", provider: "github", brand: "foldrun", host: "github.com", externalId: "42", account: "acme", accountType: "Organization", createdAt: "2026-12-08T01:00:00Z", suspendedAt: null },
    { id: "rc_bbbbbbbbbbbb", provider: "gitlab", brand: "foldrun", host: "git.example.test", externalId: "7", account: "tanuki", accountType: null, createdAt: "2026-12-08T02:00:00Z", suspendedAt: "2026-12-08T03:00:00Z" },
  ],
  offered: { github: true, gitlab: true },
};

test("team git lists the connections, connect prints the address, disconnect asks and unlinks, repos lists", async () => {
  const s = await serve({
    "GET /v1/repos/connections": () => CONNS,
    "POST /v1/repos/connections": (body) => ({ url: JSON.parse(body).provider === "github" ? "https://github.com/apps/foldrun/installations/new?state=s" : "https://gitlab.example/oauth/authorize?state=s" }),
    "DELETE /v1/repos/connections/rc_aaaaaaaaaaaa": () => ({ ok: true, unlinked: ["site"] }),
    "GET /v1/repos/connections/rc_aaaaaaaaaaaa/repos": (_b, q) => ({ repos: [{ id: "1", name: `acme/${q.get("q") || "app"}`, private: true, defaultBranch: "main" }] }),
  });
  try {
    const list = await at(s.url, "organization", "git");
    assert.equal(list.code, 0, list.out);
    assert.match(list.out, /GitHub\s+acme\s+rc_aaaaaaaaaaaa/);
    assert.match(list.out, /GitLab\s+tanuki \(git\.example\.test\)/);
    assert.match(list.out, /suspended on GitHub/);

    const gh = await at(s.url, "organization", "git", "connect", "github", "--existing");
    assert.equal(gh.code, 0, gh.out);
    assert.match(gh.out, /https:\/\/github\.com\/apps\/foldrun\/installations\/new\?state=s/);
    const posted = s.seen.filter((x) => x.method === "POST").map((x) => JSON.parse(x.body));
    assert.deepEqual(posted, [{ provider: "github", existing: true }]);
    const bad = await at(s.url, "organization", "git", "connect", "bitbucket");
    assert.notEqual(bad.code, 0);
    const glExisting = await at(s.url, "organization", "git", "connect", "gitlab", "--existing");
    assert.notEqual(glExisting.code, 0, "--existing is GitHub's");

    const gone = await at(s.url, "organization", "git", "disconnect", "rc_aaaaaaaaaaaa", "--yes");
    assert.equal(gone.code, 0, gone.out);
    assert.match(gone.out, /disconnected GitHub acme/);
    assert.match(gone.out, /unlinked site/);
    const unknown = await at(s.url, "organization", "git", "disconnect", "rc_zzzzzzzzzzzz", "--yes");
    assert.notEqual(unknown.code, 0);
    assert.equal(s.seen.filter((x) => x.method === "DELETE").length, 1, "only the known one was deleted");

    const repos = await at(s.url, "organization", "git", "repos", "rc_aaaaaaaaaaaa", "web");
    assert.equal(repos.code, 0, repos.out);
    assert.match(repos.out, /acme\/web/);
    assert.match(repos.out, /private · default main/);
  } finally {
    s.close();
  }
});

test("workspace repo shows, links (with --branch) and unlinks a project's repository", async () => {
  let link: unknown = null;
  const s = await serve({
    "GET /v1/projects/site/repo": () => ({ link }),
    "PUT /v1/projects/site/repo": (body) => {
      const b = JSON.parse(body);
      link = { connectionId: b.connectionId, provider: "github", repo: b.repo, repoId: "1", branch: b.branch ?? "main", linkedBy: "a@b.test", linkedAt: "2026-12-08T04:00:00Z" };
      return { link };
    },
    "GET /v1/projects/site/repo/deploys": () => ({ deploys: [{ id: 12, status: "failed", createdAt: "2026-12-19", pusher: "ci", reason: "check failed", sha: "abc" }] }),
    "POST /v1/projects/site/repo/deploys": () => ({ deploy: { id: 13 } }),
    "DELETE /v1/projects/site/repo": () => ({ ok: true, unlinked: true }),
  });
  try {
    const none = await at(s.url, "project", "repo", "--to", "site");
    assert.equal(none.code, 0, none.out);
    assert.match(none.out, /no repository linked to site/);
    assert.deepEqual(s.seen.map(request => request.url), ["/v1/projects/site/repo"]);
    const made = await at(s.url, "project", "repo", "link", "rc_aaaaaaaaaaaa", "acme/site", "--branch", "release", "--to", "site");
    assert.equal(made.code, 0, made.out);
    assert.match(made.out, /linked site → acme\/site branch release/);
    assert.deepEqual(JSON.parse(s.seen.find((x) => x.method === "PUT")!.body), { connectionId: "rc_aaaaaaaaaaaa", repo: "acme/site", branch: "release" });
    const shown = await at(s.url, "project", "repo", "--to", "site");
    assert.match(shown.out, /GitHub\s+acme\/site\s+branch release/);
    const missing = await at(s.url, "project", "repo", "link", "rc_aaaaaaaaaaaa", "--to", "site");
    assert.notEqual(missing.code, 0);
    const folder = await at(s.url, "project", "repo", "link", "rc_aaaaaaaaaaaa", "acme/site", "--path", "projects/app", "--no-deploy-on-push", "--to", "site");
    assert.equal(folder.code, 0, folder.out);
    assert.deepEqual(JSON.parse(s.seen.at(-1)!.body), { connectionId: "rc_aaaaaaaaaaaa", repo: "acme/site", path: "projects/app", deployOnPush: false });
    const disable = await at(s.url, "project", "repo", "push", "off", "--to", "site");
    assert.equal(disable.code, 0, disable.out);
    assert.deepEqual(JSON.parse(s.seen.at(-1)!.body), { deployOnPush: false });
    const history = await at(s.url, "project", "repo", "deploys", "--to", "site");
    assert.equal(history.code, 0, history.out);
    assert.match(history.out, /check failed/);
    const retry = await at(s.url, "project", "repo", "deploy", "12", "--confirm-deletes", "--to", "site");
    assert.equal(retry.code, 0, retry.out);
    assert.deepEqual(JSON.parse(s.seen.at(-1)!.body), { id: 12, confirmDeletes: true });
    const un = await at(s.url, "project", "repo", "unlink", "--to", "site");
    assert.equal(un.code, 0, un.out);
    assert.match(un.out, /unlinked site/);
  } finally {
    s.close();
  }
});
