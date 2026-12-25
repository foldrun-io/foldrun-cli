# foldrun

[![npm](https://img.shields.io/npm/v/foldrun)](https://www.npmjs.com/package/foldrun)

**Agents are just folders.** An agent is a folder with a markdown file in it. A flow is
a numbered list naming agents. You write them, read them, diff them in a pull
request, and run them from this CLI.

Everything here works on a plain folder — no account, no server, no network
beyond the model call itself.

```sh
npm install -g foldrun
export ANTHROPIC_API_KEY=sk-ant-…   # or CLAUDE_CODE_OAUTH_TOKEN from `claude setup-token`

foldrun init competitor-watch
cd competitor-watch
foldrun check          # free — no model calls
foldrun run publish
```

Requires Node 22 or newer. `init` and `check` need no API key.

## What `init` gives you

An **account folder** — the same shape the platform keeps, so what you reason
about locally is what runs there:

```
competitor-watch/                 the account
├── AGENTS.md                     config and context every workspace inherits
├── library/                      skills, tools, knowledge shared by all of them
│   ├── skills/  tools/
│   └── knowledge/  memory/
└── workspaces/
    └── main/                     the first workspace, ready to run
        ├── AGENTS.md             what every agent HERE shares
        ├── agents/
        │   ├── researcher/agent.md
        │   └── writer/agent.md
        ├── flows/publish.md      the steps, in order
        ├── knowledge/house-style.md  given to them; they may read, never write
        ├── memory/what-worked.md     what they learned; they write here
        └── evals/writer-quality.md   what "good" means, as a test
```

`--project <name>` names that first workspace (default `main`), and
`foldrun new <name>` adds another beside it. Every workspace in the account
resolves `skills:` and `tools:` against the shared `library/`,
nearest-wins — its own file first, the library second.

`foldrun init --flat <dir>` makes the older single-folder shape instead: no
account around it, `agents/` and `flows/` at the root. **Every command still
reads that shape**, unchanged, so a folder made before today keeps working.

An agent is frontmatter for the machine and prose for the model:

```markdown
---
name: researcher
description: Finds one thing worth writing about, and says why.
model: fast
effort: high
tools:
  - web
  - read
---

Pick exactly one topic, in a short paragraph, and say who it helps and why now.
Do not write the article.
```

A flow is the numbers, not the order of the lines — same number runs at the
same time, different numbers run one after another:

```markdown
---
name: publish
trigger: manual
---

1. [[researcher]] — find one topic worth writing about
2. [[writer]] — draft it
```

`model:` takes a tier — `fast`, `default`, `max` — rather than a model id, so a
workspace doesn't rot when models are renamed. `effort:` is the other half: not
which brain, but how long it thinks.

## Giving an agent real capabilities

A **script tool** is a folder holding its definition and the program it runs:

```
tools/wordcount/
├── tool.md      transport: script · run: run.py · args: {text: …}
└── run.py       a real file — lint it, test it, run it by hand
```

The agent calls it by name with typed arguments and never composes a shell
command. Arguments arrive as `--flags`, stdout comes back, a non-zero exit is a
failure. An agent grants it with `tools: [wordcount]`.

An **HTTP tool** is one markdown file declaring a base URL, allowed methods and
headers, with `${SECRET}` placeholders the platform resolves at call time — so
the model gets the capability and never sees the key. An **MCP server** is
declared the same way.

## Commands

| | |
|---|---|
| `foldrun init [dir]` | create an account folder with one workspace in it (`--flat` for the old shape) |
| `foldrun new <name>` | another workspace in this account |
| `foldrun agent new <name>` | one more agent in this workspace — also `flow new <name>` and `tool new <name>`; `--platform` makes it in the deployed workspace instead |
| `foldrun agent ls` | the agents deployed in a workspace — also `flow ls`, and `agent import --list` for what could be copied in (`--to`) |
| `foldrun flow set\|trigger\|move\|copy\|paste\|draft <flow>` | the Flows page from a terminal: flow-line rules, the trigger, a drag, copy and paste, Draft with AI — the same core rewriters, a diff, refused when `check` would call it an error (`--to <ws>` edits the deployed copy) |
| `foldrun guide` | the coding-agent rules, as Next.js writes them: a short block in `AGENTS.md` telling Claude Code, Cursor or Codex to read `foldrun docs` before editing, and `CLAUDE.md` importing it (`@AGENTS.md`). `init` writes them, `pull` refreshes them, `check` re-adds them when a coding agent runs it; only the marked block is ever rewritten (`--check`, `--print`) |
| `foldrun docs [page]` | foldrun's docs from the copy this CLI ships, so a coding agent reads the version it is driving, offline (`--path` prints where) |
| `foldrun check [dir]` | validate every workspace here, and the shared library |
| `foldrun check --to <ws>` | validate the copy that is DEPLOYED — fetched from the platform, checked by the same rules |
| `foldrun agent run <name>` | run one agent once on a platform, no flow (`--task "…"`, `--wait`, `--test`) |
| `foldrun tool test <name>` | exercise one tool alone — no model, no run (`key=value` for its args) |
| `foldrun run <target>` | run an agent or a flow |
| `foldrun eval [name]` | run one eval, or all of them — `eval new <name> --to <ws>` makes one on the platform |
| `foldrun extract [dir]` | convert agent `scripts:` grants and flat inline-code tools into folder tools |
| `foldrun probe <model>` | live check: can this model hold a tool loop here? |
| `foldrun logs [run-id]` | recent runs, or one run's full event trail |
| `foldrun runs` | what has run lately, across the account — `--status`, `--since`, `--to`, `--limit` |
| `foldrun report <run-id>` | one run, whole: every step, what it cost, what it wrote, what is still waiting (`--json` for the record) |
| `foldrun approvals` | every gate waiting on a person, with its question and what it previews |
| `foldrun approve <run-id>` | release a waiting gate — it asks first, `--yes` means it, `--note "…"` steers the step |
| `foldrun reject <run-id>` | refuse one, `--note` being the reason |
| `foldrun stop <run-id>` | kill a run in flight — it says what it will destroy, then asks (`--yes` means it) |
| `foldrun answer <run-id> "…"` | answer the question an agent is asking mid-step (`--option <n>` picks a choice) |
| `foldrun message <run-id> "…"` | say something to a running agent — it hears it after its next tool call |
| `foldrun rerun <run-id>` | the same flow again from a step — `--from <n>` as the flow numbers them, or `--agent <name>` for the first step that agent runs; `--wait` follows it |
| `foldrun schedule` | every flow in the account that fires on a clock, its cron line, and the next few times it fires |
| `foldrun schedule tick` | fire whatever is due now — Settings' "Run scheduler now" |
| `foldrun backups` | how the account is backed up and the snapshots it is in; `backups request --what runs --at "<when>" [--to <ws>]` asks the platform team for a restore, `backups requests` lists them |
| `foldrun restore <ws> --to <commit\|time\|3d>` | a workspace's source back as it was then — shows the change, asks for the name typed back (`--dry-run`, `--yes`) |
| `foldrun onboarding` | the account's getting-started steps, done or not, the next one first; `--to <workspace>` adds that workspace's checklist |
| `foldrun triggers` | why nothing ran: per flow, how often its trigger fired, how often that became a run, and every reason for the difference (`--since <days>`, `--to`) |
| `foldrun webhooks deliveries` | the `notify:` webhooks a workspace sent: status, attempts, the last answer (`--failed`, `--to`) — and `redeliver <id>` to send one again |
| `foldrun notifications` | what mail you get, per category; `set <category> on\|off` (`--to <workspace>` for run alerts and approvals) — security, invites, billing and account mail are always sent |
| `foldrun storage <verb>` | what a workspace produced: `ls [prefix]`, `cat <path>`, `get <path>` — with when each file was written and which run wrote it. `put <file|folder>...` uploads any files (`--into <folder/>`, `--as <path>` for one), `rm <path>` removes one, and `share`, `shares`, `unshare` manage public links |
| `foldrun storage put <file>` | upload a file into a workspace's storage (`--as <path>` names it) — also `rm <path>` |
| `foldrun storage share <path>` | a public link to one produced file (`--ttl <days>`, default 7; `--forever`) — also `shares` (`--all`) and `unshare <token>` |
| `foldrun billing` | the credits left and what they come from, and the recent ledger entries, with what each was for — on foldrun's hosted platform (a self-hosted install has no billing) |
| `foldrun billing plans` | the plans, and the credits left — also `plan <id>`, `plan cancel`, `plan resume`, `top-up <usd>`, `card` (Stripe's own pages for anything with a card) |
| `foldrun organization` | the organization's defaults: timezone, notify, budget, concurrency — also `set <key> <value>` and `clear <key>` |
| `foldrun organization providers` | which model providers the organization's files use and whether each key still answers (`--check` asks now) |
| `foldrun secrets set NAME` | store a secret, prompted and never echoed |
| `foldrun secrets clients` | OAuth clients saved on the platform — `add`, `rm`; `connect NAME --client <name>` runs a consent from one. `secrets set NAME --kind file\|ssh\|api\|service-account\|m2m` for the other shapes |
| `foldrun deploy [dir]` | push the whole account — or `deploy <workspace>` for one of them |
| `foldrun pull [workspace]` | bring the platform's account down here (refuses to clobber local edits) |
| `foldrun status [workspace]` | per workspace: added, changed, and what moved on the platform since your last deploy — `--platform` for the platform's health, `--platform --history` for its daily uptime |
| `foldrun projects` | what exists here and there — also `show <name>` (what is deployed in it), `new <name> --platform` (`--starter`), `rm <name>` (`--platform --yes` to delete it there) |
| `foldrun library` | the account's shared library on the platform: `ls`, `cat`, `put`, `new <kind>/<name>`, `rm` |
| `foldrun find <words>` | the dashboard's ⌘K search, across the account |
| `foldrun history restore <path> --id <rev>` | one file back as a revision left it, as a new revision |
| `foldrun invoke <flow>` | start a flow on a running platform (`--watch` streams its trace; `--once <key>` makes a retry a no-op rather than a second run) |
| `foldrun open [page]` | the dashboard for this workspace, in the browser |
| `foldrun login` | sign this machine in from the browser — no key to copy |
| `foldrun whoami` | who you are on the platform: account, role, workspaces |
| `foldrun organization members` | who is in the organization, their roles and projects — also `invite`, `role`, `access`, `remove` |
| `foldrun preferences` | your theme on the platform — `set theme system\|light\|dark` |
| `foldrun api version` | the API version pin and rate limits — `pin <date>`, `unpin` |
| `foldrun changelog` | the platform's release notes |
| `foldrun doctor` | check the path to the platform: node, CLI, account, DNS, a timed `/v1/healthz` — exit 1 if any line fails |
| `foldrun keys ls` | the account's API keys — also `create <label>`, `revoke <id>` |

`foldrun --help` lists every flag.

`foldrun tool test <name> --to <workspace> key=value` is how you find out a
tool works before a flow depends on it. It runs the real thing — the HTTP
request, the script, the MCP handshake — and prints what the tool printed, how
long it took, and any secret it needed by NAME and never by value. It waits
five minutes by default, because a tool that scrapes or crawls takes as long as
it takes; `--timeout <seconds>` waits longer.

`foldrun agent run <name> --to <workspace> --task "…"` runs one agent once, as
a flow of one step with no flow file. It prints the run id and how to follow
it; `--wait` holds on and prints the same report `foldrun report` would.

**`check` is the one to run in CI.** It costs nothing and catches what
otherwise surfaces as a confidently wrong answer at 3am: a step naming an agent
that doesn't exist, a tool whose program isn't on disk, an eval pointing at a
flow that was renamed, a knowledge bundle whose index disagrees with its own
files.

## Secrets

Declared by name in an agent's frontmatter, never by value:

```yaml
secrets:
  - SLACK_WEBHOOK_TOKEN
```

`foldrun secrets set SLACK_WEBHOOK_TOKEN` prompts for it and stores it
encrypted. Declared secrets are injected as environment variables into the
agent's tool programs and substituted into HTTP headers. They are never returned by
an API and never reach the model.

## Running it somewhere else

`foldrun deploy` pushes this account into an installation — your own, or a
hosted one — and `foldrun invoke <flow> --wait` starts a flow there and prints
the result. A deploy never touches run history, state, secrets, or memory an
agent wrote: those belong to the installation, not to your git repo. It never
removes a workspace either: one that exists on the platform and not in your
folder is left exactly as it is, and `foldrun projects rm <name> --platform
--yes` is the deliberate way to delete one.

Inside an account folder the workspace-scoped commands take the workspace as a
positional — `foldrun secrets blog-desk set TOKEN`, `foldrun runs blog-desk` —
or need nothing at all when there is only one.

One gap worth knowing: the platform has no account-file endpoint, so the
account's own `AGENTS.md` is not pushed or pulled. `deploy` and `pull` say so
rather than dropping it quietly; edit it in Settings on the platform.

```sh
foldrun login                    # approve it in the browser, once per machine
foldrun deploy
foldrun invoke publish --wait
```

`foldrun login` signs in to the hosted platform, https://dash.foldrun.io;
`foldrun login --url https://your-platform` (or `FOLDRUN_URL`) to your own installation.
In CI, set `FOLDRUN_URL` and `FOLDRUN_TOKEN` instead — the environment always
wins over the credentials file, so a job never reads one from disk.

## Licence

Source-available under the [Functional Source License 1.1, Apache 2.0 future
licence](LICENSE) (`FSL-1.1-ALv2`). Use it for anything except offering it to
others as a competing commercial product or service: personal use and use
inside your own company are free, at any size. Each version becomes Apache 2.0
two years after its release. [LICENSING.md](LICENSING.md) explains what is
allowed and what needs a commercial licence (hello@foldrun.io), and which
licence earlier versions shipped under.
