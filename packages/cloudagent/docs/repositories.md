# Repositories

Built-in Git is switched on per installation and defaults to off. Organization Git requires Postgres for the main ref, jobs and audit. A single server can store versioned bundles on disk. An S3 install uses a separate versioned bucket named after the files bucket with `-git` appended. S3 removes superseded bundle versions after 30 days. The current bundle holds the full commit history, so this retention period does not remove commits. Removing a committed secret requires rewriting history. Built-in Git refuses force pushes, so history rewrites are not supported yet. Rotate the secret.


When enabled, each Organization has a Git repository on the platform. Open **Organization settings → Git** for the clone URL, clone command and bundle size. In **Project settings → Repository**, see which repository supplies that Project.

```sh
cloudagent login
cloudagent project repo clone
```

The default branch is `main`. Organization instructions live in `AGENTS.md`, shared files in `library/`, and each Project in `projects/<name>/`. Commit your changes and push to deploy the Projects you changed. Pull first if the platform has advanced the branch. Removing a Project folder from Git keeps the deployed Project.

Cloning requires read access to every Project. With a Project-scoped key, use `cloudagent deploy`. A push requires write access to every Project it changes. Creating a Project or changing Organization files requires an Organization owner or admin with access to every Project. Linking a Project to GitHub or GitLab makes its built-in folder read-only.

## Land changes from an agent

From an Organization clone, give each agent a session ref. For example:

```sh
git push origin HEAD:refs/agents/review-42
cloudagent project repo --land refs/agents/review-42 --json
```

The push itself asks the server to land the commit. The second command reads the outcome with the same API key. A session name accepts 1–128 letters, digits, underscores or hyphens. Its first accepted push binds it to that key.

The server merges against current main and retries when another writer moves it. On conflict, main stays in place. The answer gives each conflicting path and its base, ours (main), and theirs (agent) blob IDs. A missing side is null. Fetch main, resolve the conflict on the agent branch, commit the resolution and push the new SHA to the same ref. If the merge asks you to retry, run `cloudagent project repo --land` with the submitted SHA. If the server could not save the ref, retry the push. The server checks folder permissions and large deletions before advancing main. Project checks run during deployment. See the commit and deploy outcome under **Project settings → Repository**.

## Your own GitHub or GitLab

An organization connects its GitHub or GitLab once, and its projects link a
repository and a branch through that connection. A push to the linked branch deploys its new commit to every project following that branch with deploy on push enabled.

<span id="connecting-the-team"></span>

## Connecting the organization

**Organization settings → Git** (or `cloudagent organization git connect github|gitlab`).
Owners and admins of every project connect and disconnect; editors link
projects; everyone in the organization sees the list.

- **GitHub.** CloudAgent is a GitHub App. *Connect GitHub* sends you to
  GitHub to install it on your organization or an organisation, on all its
  repositories or the ones you pick. When you come back, CloudAgent checks with
  your own GitHub sign-in that you can see that installation and that the
  organization it is on is yours, or an organisation you are an owner or admin
  of (reading one of its repositories is not enough), then gives that
  sign-in back: nothing of yours is kept. One installation belongs to
  one organization; another organization trying to connect the same one is refused.
  *Use an installation you already have* picks one your GitHub account
  already has, without installing again. An organisation member who may not
  install asks its owners; GitHub tells them, and once they approve you
  pick it with *Use an installation you already have*.
- **GitLab.** *Connect GitLab* asks you to authorise CloudAgent's GitLab
  application (scope `api`). Its tokens are kept sealed under your organization's
  own key and refreshed when they near their end.

A connection is finished in the browser where you are signed in, by the
person who started it, once: a link to GitHub's install page handed to
someone else connects nothing.

No token is shown, and for GitHub none is kept: each time CloudAgent reads a
repository it asks GitHub for a token that lasts an hour, for that
repository and the permissions the read needs, and forgets it. To seed an empty branch, the installation must grant **Contents: Read and write** on the selected repository. Branch protection must allow the app to create that branch.

**Disconnect** removes the connection and unlinks every project linked
through it. For GitLab its access is given back to GitLab. For GitHub the
App stays installed on the organization until its owner removes it in GitHub's
settings (Applications, then Installed GitHub Apps); when they
do, GitHub tells CloudAgent and the connection goes on its own. A suspended
installation is marked and nothing reads through it until it is lifted.

## Linking a project

**Project settings → Repository** (or `cloudagent project repo link
<connection> <owner/name> [--branch <b>] --to <project>`). Pick a connection,
search its repositories, choose one, and the branch to follow (its default
when left empty). CloudAgent checks with GitHub or GitLab that the connection
reaches that repository and branch before it keeps the link. A project
follows one repository; linking another replaces it. The link lives with
the project: a deploy never changes it, renaming the project keeps it, and
deleting the project removes it.

## Deploying a push

The link follows the repository root. For a monorepo, choose a folder in
Project settings → Repository or pass `--path projects/site` when linking.
The archive limits apply to the whole repository, including files outside that folder:
16 MiB compressed, 32 MiB unpacked, 10,000 entries and 10 MiB per file.
If the archive exceeds a limit, move the project folder to a smaller repository.
The selected project source also has a 10 MiB total limit.

Deploy on push starts enabled. Turn it off with `cloudagent project repo push off --to site`
or the checkbox in Repository settings. A file-only install requires Postgres
for push deploys. Existing GitLab links get their webhook the next time you link them.

A push authorizes a deploy through the organization's link with project editor
permissions. Changes that require an admin, including changes to the text of the project’s AGENTS.md instructions, are refused. The pusher can be outside the organization. Removing the person
who linked the repository leaves that authority in place. Disable deploy on
push, unlink the project, or disconnect the repository to stop automatic deploys.

The worker fetches the exact commit, including the new head of a forced push.
Tags and branch deletions leave the project alone. A newer received push
supersedes a waiting deploy. The usual deployment checks, limits and project
hooks apply. Runs, secrets, state, storage, agent memory and organization
files stay in place. A manual deploy or a source edit lasts until the next push.

The repository controls the project source, including removals. A deploy
that would remove every agent and flow or more than half the deployed files
stops and lists the removals. Review them in Repository settings or run
`cloudagent project repo deploys --to site`. To deploy that commit, use its
recorded deploy ID with `cloudagent project repo deploy <id> --confirm-deletes --to site`.
GitHub shows a check run and GitLab shows a commit status. Versions records
the commit, repository, branch, pusher and delivery. A provider reporting
failure does not undo a deploy.

If a platform update interrupts a push deploy, the deploy shows as failed. Check
Versions to see whether the commit landed. To retry, choose **Deploy this commit**
in Repository settings or run `cloudagent project repo deploy <id> --to site`.

## Audit

`repo.connected`, `repo.disconnected`, `repo.linked`, `repo.unlinked`,
`repo.deploy_requested` (who requested a retry and the paths they confirmed), and
`repo.installation_removed` (GitHub said the App was uninstalled) are in
the organization's audit log.

## For the operator

One registration per brand serves sign-in and repositories. GitHub needs
the App's client id and secret (as for sign-in), its slug and App ID
(`auth.github_app_slug`, `auth.github_app_id`, and their `_cloudagent`
twins), its private key and its webhook secret
(`FOLDRUN_GITHUB_APP_PRIVATE_KEY`, `FOLDRUN_GITHUB_WEBHOOK_SECRET`, with
`_CLOUDAGENT_` twins) — see [Environment](environment). Register on the App:

- callback URLs: `https://<api>/v1/repos/callback/github` first, then the
  sign-in callback; *Request user authorization (OAuth) during
  installation* on;
- webhook URL `https://<api>/v1/repos/webhooks/github` with the secret,
  events *push*, *pull request*, *check run*, *check suite*;
- permissions: Contents, Pull requests, Commit statuses and Checks read and
  write, Metadata read, and the organisation permission Members read
  (CloudAgent reads only the connecting person's own membership, to see that
  they are an admin of the organisation).

GitLab uses sign-in's application with the scope `api` added and
`https://<api>/v1/repos/callback/gitlab` as a redirect URI. A brand
missing any part offers no repositories for that provider: the card says
so and the routes answer `409`.
