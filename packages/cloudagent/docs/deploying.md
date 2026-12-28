# Deploying

A project deploys by sending its files: `cloudagent deploy` from a folder,
from your laptop or from CI. Every deploy is checked before anything goes
live, refuses to swap files under a run in flight, and never touches what
the platform owns.

From an Organization repository, commit the files in `projects/<name>/` and push to `main`. Each changed Project uses the same deploy checks. A removed Project folder leaves the Project deployed. Pull platform changes before pushing.

## From a folder

```sh
cloudagent login                            # once per machine: approve in the browser
cloudagent check                            # first, always — it costs nothing
cloudagent deploy                           # this folder → the project named after it
cloudagent deploy --to leads --commit $(git rev-parse HEAD)
```

In CI there is no browser: set `CLOUDAGENT_URL` and `CLOUDAGENT_TOKEN` (a key from
the API keys page, or `cloudagent keys create`) and the same commands run. A
key for CI should open the one project it deploys:
`cloudagent keys create ci --projects leads`.

`--commit` records which commit of your own repository the files came from;
the project page and its Versions show it.

## Your own GitHub or GitLab

Link a branch in Project settings → Repository to deploy its exact commit
on push. Select a folder for a project inside a monorepo. A manual deploy
still works. The next push replaces its project source. See [Repositories](repositories)
for permissions, deletion confirmation, commit checks, and retries.

## What a deploy checks

The tree is validated the way `cloudagent check` validates it — a flow line naming
an agent that does not exist, a tool that resolves to nothing, a knowledge
concept with no `type:` — and a deploy with issues is refused with the list.
The project on disk is unchanged.

## What a deploy never touches

`runs/`, `state/`, `secrets.json`, and any memory an agent wrote that the
deploy does not mention. A deploy that reverted what an agent learned would
make every run a little dumber, and a deploy that reset a cursor would make
the next run redo a fortnight.

## Runs in flight

A deploy while a run is in flight — including one parked at an approval gate
— is refused, saying which runs hold it. Swapping files under a running flow
would mean the agent in group 3 reads files the agent in group 1 never saw. `cloudagent deploy --force`
overrides that when you mean it.

## Versions and rollback

Every change to a project is a revision — a deploy, a dashboard edit, an
import — with who, when and a diff, on the project's Versions page and at
`/v1/projects/<ws>/history`. Every revision also keeps a snapshot of the
whole source as it stood just after it: the platform's own deploy history,
so rolling back never needs a repository.

A rollback is **Roll back to this** on a Versions row, or
`cloudagent restore <ws> --to <revision|time|age>`, and it lands as a **new
revision** — history moves forward, never rewrites. **Preview** beside it
shows first what it would change, add and remove, with diffs, and any run in
flight that would hold it — the restore dry run
(`POST …/restore {to, dryRun: true}`), which is the same operation. See
[Backups and restore](backups-and-restore).
