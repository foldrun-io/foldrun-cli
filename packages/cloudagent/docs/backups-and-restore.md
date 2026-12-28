# Backups and restore

Your work is backed up all the time, and there is nothing to switch on. There
are two ways to get something back:

| | What it brings back | Who does it | How far back |
|---|---|---|---|
| **A project's history** | its agents, flows, knowledge, skills, tools: the markdown | you, from Settings → Advanced → Backups, `cloudagent restore` or the API | every change it ever had |
| **A restore by the platform** | everything else: run records, `state/`, `storage/` files, secrets, people, keys and balances | the platform operator, when you ask | any moment of the last 14 days |

## What is backed up

- **The database**, continuously. It can be put back to any moment of the last
  14 days. It holds the people, API keys, the ledger and every balance, the
  queue, the audit log, run records, your encrypted secrets, and the list of
  every file and version you have.
- **The files**: project source and its versions, `state/`, `memory/`, `storage/`
  files, what runs wrote, and the organization's git repository. When a file is
  replaced or deleted, the old copy is kept for 30 days.

Both are encrypted where they are kept.

The database is what says which kept copy was which file, and it goes back 14
days. So **ask within 14 days** of losing a file. After that the copy may still
be there, but nothing says which file it was.

### What is not backed up

- Anything that only existed inside a sandbox while an agent ran. Save what you
  want to keep in `storage/`, `state/` or `memory/`.
- What model providers and connected services hold on their side.

## Restoring a project yourself

Every change to a project — a dashboard save, a deploy, an import — is a
revision, and every revision keeps a snapshot of the whole source as it
stood right after it. Restoring puts the project's source back as it was
at one of them — the platform's own deploy history, so it works the same
whether or not you keep the source in git:

```sh
cloudagent restore sales --to 2026-09-28T14:00 --dry-run   # what would change, with the diff
cloudagent restore sales --to 2026-09-28T14:00             # asks you to type the name, then does it
```

`--to` takes a revision id (`r-…`, from the Versions page or `cloudagent
history`), the commit a deploy named, a date or time (the last revision at
or before it — a time without a zone is read in the server's timezone, so
add `Z` or an offset to be exact), or an age: `90m`, `12h`, `3d`, `2w`.
A revision's diff is that one change; its snapshot is the whole source as
it stood on disk just after it, so two people saving at once each see the
other's change in their snapshot. Versions hold snapshots from 17 October 2026: each project's starts with
a "history starts here" revision (shown as "versions start here" in the dashboard), its source as it stood then, and nothing
before it can be restored this way.

- **Preview first.** The dry run lists every file that would change, come
  back, or go, with a line diff. Nothing is written.
- **Confirm by name.** The restore itself needs the project's name typed
  back (`confirm` in the API). The CLI sends the removals you were shown, and
  if anything else would now be removed — a file added in between — the
  restore is refused and you are asked to look again.
- **It is undoable.** A restore is a new revision whose files are the old
  ones; history says "restored to r-…". To undo it, restore to the revision
  it answered as `from`.
- **It touches only the source.** Runs, `state/`, storage, secrets and the
  memory agents wrote are what a deploy keeps, and a restore is a deploy:
  they are left as they are.
- **It waits for runs.** While a run is in flight the restore is refused, as
  a deploy is — the run would otherwise finish on agents its first agent never
  saw.
- It needs the editor role or above, and is written to the audit log as
  `project.restored`.

```http
POST /v1/projects/<ws>/restore
{ "to": "3d", "dryRun": true }
{ "to": "<to.id from the dry run>", "confirm": "<ws>", "expectRemoved": [ … ] }
```

The project's Versions page lists every revision; open one and **Roll back
to this** does the same restore, by revision instead of by time, with its
preview first.

A revision containing loose scripts or an agent’s `scripts:` field fails restore validation. Recover the complete files from the live project source or a backup before migrating the programs and grants. History shows at most 262,144 characters of each before or after value and can silently truncate a longer program. For a text file missing from the live project, request a restore preview with its revision ID and `dryRun: true`. In its file diff, join the `text` of the `same` and `add` entries, in order, with newlines to recover the revision’s version.

## Asking for a restore

Run records, `state/`, `storage/` files, secrets and the organization's records
(people, keys, balances) are put back by the platform operator, not by a
button: the database is shared by every organization. The operator brings it
back in a separate place, as it was at the time you name, and copies only your
organization's part. Nobody else is affected, and your current work is not
rolled back.

Settings → Advanced → Backups → **Request a restore**: what (run records, `state/`,
storage, or everything), which project (or all), the time you want back, and
a note. The request is recorded, mailed to the platform operator and written to
the audit log (`backup.restore_requested`); the page lists your earlier
requests. Asking needs the admin role and access to every project.

```sh
cloudagent backups request --what runs --at "2026-09-28 14:00" --to sales --note "a run record was deleted"
cloudagent backups requests        # every request, and where each stands
```

```http
POST /v1/organization/backups/requests
{ "what": "runs", "project": "sales", "target": "2026-09-28 14:00", "note": "…" }
```

Nothing is restored automatically.

## Seeing how you are backed up

Settings → Advanced → **Backups** and `cloudagent backups` say how the organization
is backed up and what is included.

```http
GET /v1/organization/backups
```

`policy.mode` is `continuous` here: `restoreDays` is how far back the database
goes and `objectDays` how long a replaced or deleted file is kept. There are no
nightly archives, so `backups` is normally empty and `last` is null.

## On your own server

A self-hosted install is backed up the way its operator sets it up; see
[Self-hosting](self-hosting#backups). `policy.mode` is `nightly` there: the page
describes archives made once a night (`schedule`, `keepLocal`,
`keepOffsiteDays`) and lists the ones that hold your organization, newest first,
once a backup job records them. Each says whether it was `verified`, copied off
the server (`offsite`) and `encrypted`, and names the key by its fingerprint
(`recipient`). An organization sees only the archives it is in.
