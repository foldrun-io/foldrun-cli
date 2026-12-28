# Projects

A project is a folder, and the folder is the unit of everything: it is what
you edit, deploy, permission, budget and back up. An organization holds several —
one per job, in practice — and they share nothing unless it is put in the
organization's library on purpose.

The Organization repository stores each Project under `projects/<name>/`, beside the shared `library/` and Organization `AGENTS.md`. Removing that folder from Git keeps the deployed Project.

## The layout

```
my-desk/
  AGENTS.md            context every agent here sees, and the project's defaults
  agents/<name>/       one folder per role
    agent.md           frontmatter, then the prompt
    knowledge/         given to this agent only
    memory/            what this agent learned
    outputs/           this run's scratch — archived with the run
  flows/<name>.md      numbered lines that call agents
  tools/<name>.md      what may be called — an API, a script, an MCP server
  skills/<name>/       a capability, in the open Agent Skills format
  evals/<name>.md      tests
  knowledge/           given to every agent in the project
  memory/              what they learned, shared
  state/               what the next run needs from this one
  storage/             files a person reads or downloads
```

Every one of those is optional except `AGENTS.md` and at least one agent.

## Rename a file or folder

In Files, choose the pencil beside a file or folder. Drag it onto a folder to move it. Review the affected paths before confirming. For an agent, skill, folder tool or hook, rename its containing folder. Its definition keeps its standard filename.

The visual pages also have a **Rename** action. A rename updates project references by default. Use `cloudagent project files mv agents/writer agents/editor --dry-run --to my-desk` to inspect the same change in the CLI. Remove `--dry-run` to apply it. Renaming a flow keeps its inbound address, token and trigger state. Scheduled runs use the new name. Runs already started keep their recorded name.

<span id="the-account-around-it"></span>

## The organization around it

On the platform a project never stands alone: it lives under an organization,
beside the organization's own `AGENTS.md` and the library every project there
shares.

```
my-organization/
  AGENTS.md            config and context every project here inherits
  library/             tools, skills, knowledge, memory — shared
  projects/
    my-desk/           the tree above
    ads-desk/
```

`cloudagent init` creates this layout, and `cloudagent new <name>` adds a project.
See [the CLI reference](cli#the-shape-of-a-folder) for commands that act on the
whole organization: `check`, `deploy`, `pull`, `status`, and `projects`.
Organization admins with access to every project can edit the organization's
`AGENTS.md` under Organization, sync it with `deploy` and `pull`, or use the
[organization file API](api#organization).

An organization owner or admin with access to every project can rename a shared item in Library or Files. Review the affected projects before confirming. From the CLI, use `cloudagent library mv skills/old-name skills/new-name --dry-run`.

Existing repositories with `workspaces/<name>/` still work. If the root
contains both `projects/` and `workspaces/`, CloudAgent asks you to consolidate
into one directory before continuing. In agent paths, use
`project/storage/…`. `cloudagent check` recommends it for older paths such as
`../../storage/…` and `project/storage/…`. Both older paths still resolve.

Use `cloudagent init --flat` to create a single project with `agents/` and
`flows/` at its root.

## A new project starts blank

**Create project** on the dashboard, `POST /v1/projects` with
`template: true`, and `cloudagent new <name>` all make a project with nothing in
it to delete: an `AGENTS.md` (plus, on a laptop, the `.gitignore` that keeps
its secret key out of git and a `CLAUDE.md` for your coding tool). No example
agents, no flow. `cloudagent new <name> --starter` and `starter: true` still make
the example researcher, writer and `publish` flow; `cloudagent init` makes it for
an organization's first project, which the getting-started guide runs.

A project with no agents yet deploys; `check` and the deploy say so as a
warning. A flow that names an agent the project lacks is still an error.

### Importing an agent you already have

The agents worth having in a new project are often ones already written in
another: **Import agent** on the Agents page (and in the empty state of a blank
project) lists every agent in the organization's other projects you can read,
and copies the one you pick. From a terminal, `cloudagent agent import
<project>/<agent>` does it between projects of an organization folder, or on the
platform with `--to <project>`; the route is `POST
/v1/projects/<ws>/agents/import` with `{ from, agent, as? }`.

Local agent import copies the directory, so migrate the source before copying it. Platform import returns 409 if the source agent declares `scripts:` (even an empty list) or has a private `scripts/` file other than `.gitkeep`. Convert its grants, move the remaining helpers into tools or skills and redeploy the source project before retrying.

What is copied is what the agent **is**: `agent.md` and its own `skills/`,
`knowledge/`. What it **accumulated** stays where it was learned:
`memory/`, `outputs/`, `state/` and session files. A name already taken is
refused — import it under another name with `--as` / `as`, which rewrites its
`name:`. The import then says what the copy uses that this project lacks —
tools, skills, secrets — without refusing: set the secret, import the
tool, and it runs. The copy is independent; editing one does not change the
other.

### Export and import

Agent import works inside one organization. To move a desk to another organization or
installation — or to hand someone a flow — export it as a `.zip`:

- **A project:** Settings → General → **Export and import** → **Export project**.
- **A flow:** **Export** on its card on the Flows page. The package holds the
  flow, every flow it runs in place (`[[flow:…]]`), every agent those flows name (with
  `on-fail:`, `delegate:` and the colleagues those agents consult or delegate to),
  and the project tools and skills they grant — including the
  script a single-file tool's `run:` names.
- **An agent:** **Export** on its page: its folder (what agent import copies)
  and the project tools and skills it grants. Colleagues it consults
  are named, not carried.

A package is authored source only: `AGENTS.md` and the `agents/`, `flows/`,
`evals/`, `knowledge/`, `skills/`, `tools/` folders. It never holds
`memory/`, `state/`, `outputs/`, storage, runs, `.env` files or a secret's
value. The secrets it uses travel by **name**, so the importer knows what to
set. An agent with no `skills:` line gets every skill in scope at run time, so
its package carries every project skill.

Export and import preview reject retired script grants and loose programs with HTTP 400. Migrate the source before exporting. For an older ZIP, unpack it, convert the grants and their programs, then package the corrected files. Use a supported source extension such as `.sh` for a shell program, update `run:`, and check the import preview’s `skipped` list before applying.

Other untracked files in a zip — memory, state, a `.gitignore` or `CLAUDE.md` beside a
folder you zipped yourself — is **not imported**, and the preview lists it.

To import, use **Import .zip** on the Flows or Agents page or in Settings, or
**Add new → Import project** on the home page. You pick the file and first
see a preview, with nothing written yet:

- what it adds;
- what is already identical;
- which files it would **replace** (only with a tick);
- what it needs that this organization lacks: secrets, library tools and skills,
  scripts, agents and flows it names.

An import never deletes anything, and it is all or nothing: a file it cannot
write (a folder already in its place, a link on the way) refuses the whole
import before anything is written. It lands as one revision, so Versions can
restore what it replaced. A project package imported under a new name makes
that project. A `.zip` of a project folder made by hand (a Mac's
Compress included) imports the same way.

From a terminal: `cloudagent export [project] [--flow <name> | --agent <name>]`
and `cloudagent import <file.zip> --to <project> [--dry-run] [--overwrite]`.
The routes are `GET /v1/projects/<ws>/export` and
`POST /v1/projects/<ws>/import` (`?dryRun=1`, `?overwrite=1`).

### Move a project

In **Project Settings → General**, the **Move project** card: choose an organization you
administer and select **Preview move** to check impact, blockers and capacity.
When offers are enabled, select **Send offer**; sending needs a fresh sign-in in the browser (a `cloudagent login` key cannot send), and every owner and admin with access to every project in your organization gets an email about it. You can also enter the exact
organization ID or the verified email of its owner. If the owner has several
organizations, they receive a private request to give you the exact ID. The
sender's receipt stays **Requested** until a decision is made.

An owner or admin with access to every project must act for each organization.
The recipient switches to the destination organization and opens **Inbox →
Incoming offers** to review the impact and accept or decline. Acceptance needs
a fresh sign-in. If the destination already uses the project name, its admin
can propose a new name. The source admin confirms it in **Inbox → Sent
offers**, then the destination admin accepts. If the reviewed impact changes,
open the review again. A changed review can require a new name proposal and
confirmation.

Offers expire after seven days while they await a decision. The source admin
can cancel in Project Settings or the Inbox before execution starts. The
dashboard offers acceptance when the operator enables project move execution.
A receipt can show **Moving**, **Moved**, or **Move failed**. Older accepted
offers can show **Accepted, awaiting the move**.

While the move is in progress, the source project stays readable and new
writes and run starts return `409 project_moving`. After a successful cutover,
retry writes at the destination. The destination project starts paused. Retry
run starts there after a receiving admin reviews the setup checklist and resumes
the project. If the move fails, retry at the source once the move fence clears.

Verify [project secrets](secrets) and any replacements for inherited secrets,
check schedules and the destination time zone, and review notification
destinations. Reissue project keys and shared links. Set up new webhook or
email callbacks and review [A2A publication](a2a) in the receiving
organization. Authorize repository and OAuth connections there.

Source and state revisions, completed runs and their retained artifacts,
snapshots, shared session history, project avatars, and skill releases transfer.
Private session history stays restricted to its owner when they have access in
the destination. Otherwise it is archived. The receiving receipt lists
replacement skill IDs. Past usage and charges stay with the original payer.
Imported run details show `billedBeforeMove`.

Execution requires hosted Postgres records, revision mirrors, a database
vault, and object storage. File-backed project data outside the revision
mirror, unclassified records, and active work block execution. The receiving
organization can use metered storage above its included allowance. The worker
checks at most 10,000 objects per move, up to 128 MiB per object.

Review inherited secrets and notification destinations before resuming. Resume
enables their use for the project. A2A publications require an explicit publish
action in the destination. Old links, project credentials, and grants expire
with the source incarnation. The old name becomes available for a new project
after cleanup and the seven-day storage retention window. Source admins can
still read the receipt in their Inbox.

Operator backups retain their original scope. Keep the same object store when
restoring a hosted database. Startup and the store check compare its saved
cutover records with the database before it serves projects.

From your own `cloudagent login`:

```sh
cloudagent project move --project <name> --to-organization <id> --preview
cloudagent project move --project <name> --to-organization <id>
cloudagent project move --project <name> --owner-email <email>
cloudagent project move status <id>
```

Add `--json` for the API report or receipt. Accept offers in the dashboard.

## `AGENTS.md` — context and defaults

The shared header has four fields. `name` defaults to the project or organization
name, and `cloudagent check` warns if a declared name differs. `description`
says what it does and when to use it. If the project’s `AGENTS.md` omits
`owner`, it inherits the owner from the organization’s `AGENTS.md`. The organization file
has no higher owner to inherit. Agents and other project files without an
owner inherit the project’s effective owner. `metadata` is a YAML map of
your own keys. File views and API responses can show it, and the runner ignores it.

The body is prose every agent in the project sees before its own prompt.
Put the things that are true of the whole desk there: the business, the
standing rules, what the reader is like.

The frontmatter sets the project's defaults. Use the same keys in the organization’s
root `AGENTS.md` to set organization defaults.

| Field | What it sets |
| --- | --- |
| `model` | The default [agent model](agents#which-model-and-how-hard-it-thinks) for agents and flows that leave it unset. |
| `effort` | The default thinking effort. It accepts the same levels as [agent effort](agents#which-model-and-how-hard-it-thinks). |


```yaml
---
timezone: Australia/Sydney
owner: ops@example.com         # who answers for every agent and flow here that names no owner of its own
budget: 60                     # a cap in USD for this project — per month; or 60/day, 60/week; unset is no limit
notify:
  email: ops@example.com
  events: [failed, awaiting-approval, completed]
provider:                      # see Providers
  base_url: https://openrouter.ai/api/v1
  token: ${OPENROUTER_API_KEY}
---
```

`owner:` names the person accountable for the project's agents and flows.
Each agent and flow may name its own; one that does not takes the
project's, and a project that does not takes the organization's.

`telemetry:` sends each finished run to an OpenTelemetry collector as one
trace; a project's block replaces the organization's whole. See
[Runs](runs#sending-the-trace-to-your-own-tracing).

The frontmatter may also group these defaults by the job they do —
`governance:`, `guardrail:`, `observability:` and `evaluation:` (where
`judge:` sets the model every grader here uses). A block reads exactly as the
same keys at the top. See [The four jobs](four-jobs) for which key goes where.

`network_enforce: true` refuses a site off an agent's [`network:`](network)
list instead of only naming it in the trace. The organization's `true` holds for
every project; a project can add it for itself but not drop the
organization's. See [Network](network#report-only-then-refuse).

`capture:` says what runs record of each tool call: `full` (the default —
its input and output, secrets masked) or `metadata` (its name, size and time
only). See [Runs](runs#what-a-run-records).

### Settings order

1. **Model and effort use the closest value set.** For each field, check the
   agent, flow, project `AGENTS.md`, then organization `AGENTS.md`. If all four
   leave it unset, the runtime uses its default. See
   [The four jobs](four-jobs#where-each-job-shows) for how other settings combine.
2. **Caps — the tightest wins.** A closer scope can lower a cap, and the
   console's list of enabled models still applies.
3. **Hooks and instructions accumulate.** The bodies of both `AGENTS.md`
   files apply alongside the flow and agent instructions. Step hooks
   (`tool.before`, `tool.after`, `agent.before`, `agent.after`) come from
   the organization, project and agent, in that order. A flow can enable delivery
   hooks, start hooks and the platform hooks that support flow scope.
   Repeated references to the same hook run it once.
   If the organization sets `hooks: [audit]` for its hook in `library/hooks/audit`
   and the project defines a hook in `hooks/audit`, CloudAgent refuses runs and deploys
   for that project until the name conflict is resolved. See
   [Turning one on](hooks#turning-one-on).

| Cap | How it applies |
|---|---|
| Sandbox compute | The tightest `vcpu`, `memory` and `disk` from the agent, flow, project, organization and plan apply to each sandbox. |
| Pooled compute | The flow, project and organization limits also cap what their sandboxes can hold together. |

In cloudagent, `/<skill>` explicitly starts a skill for the current turn. Agents
delegate work through `subagents:`. CloudAgent ignores an imported skill's
`context: fork` field.

### The clock, all the way down

`timezone:` sets the calendar for a flow's schedule and an agent's work.
The closest one set wins.

```
agent frontmatter → flow frontmatter → project AGENTS.md →
organization AGENTS.md → FOLDRUN_TIMEZONE → UTC
```

Whichever level wins sets `TZ`, the date in the agent's prompt, and
`$FOLDRUN_DATE` in its scripts and its `verify:` shell — so "today" means the
same thing to every part of an agent's work. Each agent's trace names the zone and the
level it came from.

The value is an IANA name (`Australia/Sydney`) or a plain fixed offset —
`UTC+10`, `GMT-5`, `+10:00`, `-05:30`, or a bare `UTC`. `cloudagent check` and a
deploy both refuse anything else; a bad value that reaches a run falls through
to the next level with one line in the trace rather than failing the agent.

## Pausing runs — the kill switch

When something is going wrong — an agent posting what it should not, a
loop spending money — pause the project, or the whole organization, from its
Project Settings → Policies → Pause runs, Organization Settings → Defaults & policies → Pause runs, `cloudagent project pause` / `cloudagent organization pause`, or
the API (`POST /v1/projects/<ws>/pause`, `POST /v1/organization/pause`).

While paused, nothing new starts: a schedule's fire, a webhook delivery, a
chained flow, a person's Run and a rerun are all refused, and the
project's **Flows → Triggers** tab logs each refused fire as *paused by a
person*. A refused fire is not run later. A run that was queued before
the pause and has not begun waits until the resume. Add `--stop` (or tick
*Also stop the runs going now*) to stop the runs already going — and the
queued and parked ones — as well; without it, a run already under way
finishes.

The organization's pause holds every project, and only the organization's resume
lifts it; a project paused on its own stays paused when the organization
resumes. The organization's pause also holds its keys at the gateway: a coding agent
on `ANTHROPIC_BASE_URL` is refused with 423 until the resume. Who paused and why is on the page, on every dashboard page while
the organization is paused, and in the audit log (`project.paused`,
`organization.resumed`, …). A scheduled fire inside a pause is not reported as a
missed schedule. The pause is the platform's record, not a file, so a
deploy never lifts it.

<span id="the-account-library"></span>

## The organization library

`<organization>/library/` holds tools, skills, knowledge and memory shared by every
project. Resolution is nearest-wins: an agent's own file beats the
project's, which beats the library's. So a shared integration — the tool
that clones your website, the skill that explains how — is defined once, and
a project that needs a different version shadows it by defining the same
name locally.

From inside a run the library is read-only, reached as `organization/…`
(`account/knowledge/prices.md`). The organization's shared pages in the dashboard (Knowledge, Memory and the rest, in the organization sidebar) list,
for every shared file, which agents use it and where a nearer copy overrides
it — that list is the blast radius of changing it.

## Where a run's files go

Three directories look alike and are not:

| directory | who reads it next | survives a deploy | example |
|---|---|---|---|
| `outputs/` | this agent in this run, and the archive | no — it is the run's | a draft, a fetched page |
| `storage/` | a person | yes | the weekly report, a CSV, an image |
| `state/` | the next run | yes, and a deploy never overwrites it | a cursor, an append-only history |

The test is not "is it important", it is **who reads it next**. A value
regenerated every run is `storage/`; a value accumulated across runs is
`state/`. From an agent, write `project/storage/x.md` and
`project/state/x.md`. The older `project/storage/x.md` and
`../../storage/x.md` still resolve to the same file. See [Storage and sharing](storage-and-sharing).

In the dashboard, a project's state files are under **Data → State** in its
sidebar, where you read, fix and make them. **Data → State** in the organization
sidebar lists every project's together, with the project beside each file; a
file opens in its own project. A member limited to some projects sees only
theirs. From the CLI, `cloudagent source ls state --to <project>` lists one
project's, and `cloudagent source cat state/<file> --to <project>` reads one.

## What a deploy touches

A deploy — `cloudagent deploy` — replaces the source tree: agents, flows, tools, skills, evals, knowledge,
`AGENTS.md`. It **never** touches `runs/`, `state/`, `secrets.json`, or any
Markdown note under the project's or an agent's own `memory/` that the
deploy omits, including nested notes such as `agents/writer/memory/a/b.md`.
A skill named `memory` or `state` is ordinary source. Removing it from your
project removes it on the next deploy.

The agent engine's own files are not project content either. Each agent
runs in a sandbox on the Claude Agent SDK — the engine, whichever model
answers — and the engine writes its settings and session transcripts in the
agent's folder there (`agents/<name>/.claude.json`, `agents/<name>/.claude/`).
They stay in the sandbox: never copied back, never copied in. (Your own
`.claude/agents/*.md` at the project root is different — a Claude Code
subagent you wrote, deployed as an agent.)

A deploy while a run is in flight is refused, saying which runs hold it; a
run parked at an approval gate counts as in flight. See [Deploying](deploying).

Trying a change to a live desk without touching it is a second project —
`cloudagent deploy --to <project>-try`. Branch previews come back with the
GitHub and GitLab app.

## Links and backlinks

Open a project or library document to see its **Links** and **Backlinks**. Links show the files named in its reference fields, flow steps and `[[wikilinks]]`. Backlinks show the files that refer to this document. Follow a path to open its file. The field and line number locate the reference. A missing target is marked **Broken link**. Both lists also appear in the file editor’s side panel.
