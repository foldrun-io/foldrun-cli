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
The `cloudagent` CLI and `@foldrun/core` on npm are packages, and follow
semantic versioning instead — see [the packages](#the-packages).

## The packages

`cloudagent` (the CLI) and `@foldrun/core` follow
[Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html) from 1.0.0:

| | Means | Example |
|---|---|---|
| Patch | a bug fix, nothing new — safe to update | 1.4.2 → 1.4.3 |
| Minor | a new feature; everything that worked still works | 1.4.2 → 1.5.0 |
| Major | a breaking change: something old stops working or works differently | 1.4.2 → 2.0.0 |

What the promise covers is the public API. For the CLI that is every command
and flag `cloudagent --help` lists, and the Node.js version it needs. For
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



## Where to see it

| Where | What |
|---|---|
| The sidebar's foot | `CloudAgent v2026.10.01.3`, linking to What's new |
| **What's new** (`/dashboard/whats-new`) | what you can do now and what was fixed, by month, newest first; under it, the API's changes and the version you run |
| **Settings → General → About CloudAgent** | the version, when it was released, the API version, and each component's commit |
| `GET /v1/version` | the same as JSON; without a key it names only the version and the API date, the rest needs a key or a session — see the [API reference](api#versions) |
| `GET /v1/changelog` | the same notes as JSON, with a key |
| Any `/v1` response | the `X-Foldrun-Version`, `X-Foldrun-Api` and `X-Foldrun-Cli` headers |
| `cloudagent version` | this CLI, its core, and the platform it talks to |

An open dashboard tab checks every few minutes, and when you come back to it,
whether the platform has moved on. If it has, a small notice offers a reload
and a link to What's new. It never reloads by itself.

## Release notes

**What's new** is written for you, by the people who ship each feature: a
title, one or two sentences on what you can do now or what was fixed, the day,
and a link to the page that explains it. Each note is marked New, Improved or
Fixed. The same notes are in `GET /v1/changelog` and `cloudagent changelog`, in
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

- `cloudagent version` compares that with its own version and warns when the
  platform's is newer.
- Any other command that reaches the platform prints one dim line when the
  platform's CLI is newer — at most once a day, only in a terminal, and
  never in a script or CI. `FOLDRUN_NO_UPDATE_NOTICE=1` turns it off.
- `cloudagent --version` prints the CLI's version and nothing else, offline.
- A CLI newer than its platform — one built for an API version the platform
  does not answer yet — is refused, and says so: every command stops with
  the CLI version to install instead. See
  [API versions](api-usage#versions).

### The CLI keeps itself current

A CLI installed with `curl -fsSL https://cloudagent.ir/install.sh | sh` updates itself:

To update by hand: `curl -fsSL https://cloudagent.ir/install.sh | sh`.

If your terminal stops finding `koder` after an `npm install -g`, npm removed
the name with an older package. Start `cloudagent` once, with any command: it
puts `koder` back, with updates off too. `koder` cannot do that itself while
it is missing.
