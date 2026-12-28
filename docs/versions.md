# Versions and releases

The hosted platform deploys itself whenever its code changes — there is no
release train and nobody decides "this is a release". Every deploy that comes
up healthy is one, and gets a name.

## The scheme

```
v2026.10.01.3
 │    │  │  └─ the third deploy that day
 │    │  └──── day   (UTC)
 │    └─────── month
 └──────────── year
```

CalVer with a daily counter, not semver. A box that ships every push to main
would have a bot bumping a patch number forever, and the numbers would mean
nothing; a date says when, and sorts. A rollback redeploys an older version
under its own name — `v2026.09.30.2` deployed again is still `v2026.09.30.2`.

Behind each name are the commits of the parts that make up the platform —
`core` (the runtime), `platform` (queue, worker, storage, billing), `web` (the
dashboard and the API), `docs` and `infra` — recorded when it was deployed.
The `foldrun` CLI and `@foldrun/core` on npm are packages, and follow
semantic versioning instead — see [the packages](#the-packages).

## The packages

`foldrun` (the CLI) and `@foldrun/core` follow
[Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html) from 1.0.0:

| | Means | Example |
|---|---|---|
| Patch | a bug fix, nothing new — safe to update | 1.4.2 → 1.4.3 |
| Minor | a new feature; everything that worked still works | 1.4.2 → 1.5.0 |
| Major | a breaking change: something old stops working or works differently | 1.4.2 → 2.0.0 |

What the promise covers is the public API. For the CLI that is every command
and flag `foldrun --help` lists, and the Node.js version it needs. For
`@foldrun/core` it is `@foldrun/core` itself and the subpaths in its
`package.json` under `foldrun.publicApi`. Other `@foldrun/core/*` modules can
be imported, but they are internal and may change in any release.

The release decides the number, not a person's memory. It compares the
public API at the last release with the new one. Anything gone, or a
function that now needs more arguments, makes it a major. Anything new makes
it at least a minor. A change in behaviour that the API cannot show is marked
in the commit, and that makes it a major too. A major's release notes open
with **Breaking changes**, saying what stops working.

Nothing is removed without warning. A command, flag or export is first marked
deprecated, in a minor, and still works. It is taken out in a later major.
Both are in the release notes.

Pre-releases, like `1.5.0-rc.1`, are published under npm's `next` tag. So
`npm install -g foldrun` gets the last stable release, and
`npm install -g foldrun@next` gets the pre-release. A stable CLI never
suggests updating to a pre-release.

`npm install -g foldrun@^1` stays within 1.x, so nothing that works breaks
under it. Every release is listed in each package's `CHANGELOG.md` and on
GitHub Releases.

## Rollback and the database

A rollback redeploys older code, but not an older database: the schema stays
where the newest release left it, because migrations only run forwards. So
every migration has to work with the code of the release before it — the
expand/contract rule. A release only expands: a new table, a nullable column,
a column with a `DEFAULT`, an index. Taking something away that released code
still uses — dropping or renaming a table or column, changing a column's
type, making a column `NOT NULL` with no default, dropping a constraint or a
default, `TRUNCATE`, a `DELETE` with no `WHERE` — is the contract half, and
ships a release later, once no deployed version reads it. A migration that
has been released is never edited; the next change is a new file.

The platform enforces this. `scripts/migration-guard.mjs` in
`foldrun-platform` reads the migrations added since the deployed version (in
CI, since the commit a push or pull request started from) and refuses those
statements, in CI and in the pre-push hook. A deliberate contract migration says so
on the line above the statement, with a reason, and is reported rather than
refused:

```sql
-- migration-guard: contract api_keys.label unread since v2026.09.30.1
ALTER TABLE "api_keys" DROP COLUMN "label";
```

## Where to see it

| Where | What |
|---|---|
| The sidebar's foot | `foldrun v2026.10.01.3`, linking to What's new |
| **What's new** (`/dashboard/whats-new`) | what you can do now and what was fixed, by month, newest first; under it, the API's changes and the version you run |
| **Settings → General → About foldrun** | the version, when it was released, the API version, and each component's commit |
| `GET /v1/version` | the same as JSON; without a key it names only the version and the API date, the rest needs a key or a session — see the [API reference](api#versions) |
| `GET /v1/changelog` | the same notes as JSON, with a key |
| Any `/v1` response | the `X-Foldrun-Version`, `X-Foldrun-Api` and `X-Foldrun-Cli` headers |
| `foldrun version` | this CLI, its core, and the platform it talks to |

An open dashboard tab checks every few minutes, and when you come back to it,
whether the platform has moved on. If it has, a small notice offers a reload
and a link to What's new. It never reloads by itself.

## Release notes

**What's new** is written for you, by the people who ship each feature: a
title, one or two sentences on what you can do now or what was fixed, the day,
and a link to the page that explains it. Each note is marked New, Improved or
Fixed. The same notes are in `GET /v1/changelog` and `foldrun changelog`, in
English.

A release that changes nothing you would notice has no note. Changes that
older API code may need to follow are listed apart, under **API changes, for
developers**, by API version.

A self-hosted or locally built install shows the notes its code came with. It
reports `dev` as its version, or whatever `FOLDRUN_VERSION` it was started with.

## The API version

The current API version is `2026-12-29`. The `api` field in `/v1/version` and the
`X-Foldrun-Api` header report this date. It changes only when a route changes
in a way that breaks an existing caller (see the [version history](api-usage#versions)).
A new route or a new field in an answer does not move
it. Breaking changes are announced in the release notes of the version that
makes them.

`2026-12-29` names projects in requests as answers do: `?project=`, `project`,
`projects`, `allProjects` and `ifProjects`. The old names are deprecated: they
are still read until the old routes' sunset, then refused ([project request fields](api-usage#project-request-fields)).

`2026-12-28` adds sending, reading and deciding project move offers when the
rollout setting is enabled. Offer operations require this version or newer.
The read-only move preview and destination suggestions still work on older
versions.

## CLI compatibility

The CLI talks to the platform over the same HTTP API as everything else, so
an older CLI keeps working against a newer platform; what it lacks are the
newest commands. Each platform version records the CLI released with it
(`packages.cli` in `/v1/version`, and `X-Foldrun-Cli` on every response):

- `foldrun version` compares that with its own version and warns when the
  platform's is newer.
- Any other command that reaches the platform prints one dim line when the
  platform's CLI is newer — at most once a day, only in a terminal, and
  never in a script or CI. `FOLDRUN_NO_UPDATE_NOTICE=1` turns it off.
- `foldrun --version` prints the CLI's version and nothing else, offline.
- A CLI newer than its platform — one built for an API version the platform
  does not answer yet — is refused, and says so: every command stops with
  the CLI version to install instead. See
  [API versions](api-usage#versions).

### The CLI keeps itself current

A CLI installed with `npm i -g foldrun` updates itself:

- A command run in a terminal (not help or the version flags) looks for a
  newer release when the last look was more than a day ago. The look runs in the background and never holds
  the command up. It asks npm for `foldrun@latest`, so your own registry,
  proxy and certificates apply.
- A newer **minor or patch** release is installed beside the one you run,
  in `updates/` under `~/.foldrun` (or `FOLDRUN_HOME`, or the XDG cache
  folder: `foldrun home`), one folder per
  installation, with install scripts off. It is made active only once it
  names its own version and its commands load. The copy you run is never
  replaced.
- The next command runs the new version (unless `FOLDRUN_NO_AUTO_UPDATE=1`
  is set). A later command in a terminal
  says so, at most once: `foldrun updated 27.1.0 → 27.2.0`. The `foldrun code` header names the
  version it runs.
- A `foldrun code` session left open does the same look between turns
  (never during one), at most once a day. When a newer version is ready it
  says once, after a turn: `foldrun 31.3.0 is ready — /update restart to use it
  (this conversation continues)`. `/update restart` starts the installed foldrun
  again on the same folder, place, organization, agent and conversation; `/update now`
  installs the latest first, a new major too. Typed while a turn runs, they are
  queued for after it, behind any message already queued. The sandbox setting
  and strict approvals go on as they are. `/status` shows the version
  running and the one ready.
- **Auto-update on or off**: `foldrun update --auto off` (or `/update auto off`
  in `foldrun code`) stops the daily look and the background install for every
  foldrun on this computer; `--auto on` starts them again. A version you took
  with `foldrun update` or `/update now` still runs. `FOLDRUN_NO_AUTO_UPDATE=1`
  turns off everything, the hand-over to a newer copy included, for one shell.
- A newer **major** release is taken the same way as a minor or a patch,
  so everyone runs the latest release without doing anything. It is
  switched to only when this computer's Node meets what the release asks
  for (a major that needs a newer Node is never switched to, and you are
  told why). A major can change what worked: `foldrun update --auto off`
  keeps the version you have until you take one with `foldrun update`.
- A failed install is announced at most once, and you keep the version you
  had.
- The version before the current one stays on disk. Any other replaced
  version stays while a foldrun started from it still runs, and is deleted
  in the background after a later start or update once nothing runs on it
  and it was replaced over an hour ago. Older releases do not
  record what runs on them, so they stay the full week. After a week any
  replaced version is deleted anyway, so a session left open on it longer
  than that may fail.
- `FOLDRUN_NO_AUTO_UPDATE=1` stops the background look and runs the copy
  npm installed. That is the way back if a release misbehaves.
- The background look never runs in CI (`CI` set to anything but empty,
  `0` or `false`) or when output does not go to a terminal, except in a
  session of Claude Desktop that our setup configured. A newer version already installed this
  way is used by every command that starts that installation, scripts
  included. It only applies to the copy `npm i -g` installed: a git
  checkout, an `npx` cache and a version a project pins in its own
  `node_modules` always run themselves.
- `foldrun update` installs a newer release now, a new major included, and
  says at once what it did. It never moves back to an older one. `foldrun update
  --check` only asks.

A self-hosted platform older than the newest CLI may not answer the API
version that CLI speaks. The CLI then stops and names the version to
install: `npm i -g foldrun@<version>` with `FOLDRUN_NO_AUTO_UPDATE=1` keeps
you on it.

To update by hand: `npm i -g foldrun@latest`.
