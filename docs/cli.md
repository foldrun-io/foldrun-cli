# CLI reference

`foldrun` needs no account, and `init` and `check` need no credential at
all. To run agents, set one model credential. The first one set is used:

| | |
|---|---|
| `ANTHROPIC_API_KEY` | an API key from console.anthropic.com |
| `ANTHROPIC_AUTH_TOKEN` | a bearer token for a gateway, with `ANTHROPIC_BASE_URL` |
| `CLAUDE_CODE_OAUTH_TOKEN` | a Claude login token: run `claude setup-token` and set what it prints |

An agent that names its own `provider:` needs none of these (see
[Providers](providers)). Every step says which credential it ran on, in the
run's trail and on the run page, and `foldrun doctor` says which one this
machine would use. Whatever login Claude Code has on the machine is never
picked up by itself: with nothing set, `run` stops and says so.

Anthropic does not allow products built on its Agent SDK to offer claude.ai
login unless Anthropic has approved them. A login token is supported here for
the account that runs foldrun; check that the terms cover your use before you
rely on it.

An agent's own shell can read an API key, as it can when you run Claude Code
with one in your shell; it cannot read a login token, which Claude Code keeps
to itself. Script tools and `verify:` commands see neither.

An agent gets the tools its files grant and nothing of the machine it runs
on: a local run does not load the MCP connectors of whoever is signed in to
claude.ai or Claude Code there, nor any MCP configuration on disk.

## Commands

| | |
|---|---|
| `foldrun init [dir]` | create an account folder with one project in it — `--workspace <name>` names it, `--flat` makes the older single-folder shape |
| `foldrun new <name>` | another project in this account — blank: an `AGENTS.md` and empty `agents/` and `flows/`. `--starter` adds the example researcher, writer and `publish` flow; `--from <template>` copies a template |
| `foldrun agent new <name>` | one more agent inside a project, with the frontmatter the format requires — and every key explained beside it. Also `foldrun flow new <name>`, whose first step names an agent this project already has, and `foldrun tool new <name>`, which writes a `transport: script` folder with its program in a file beside the definition (`--transport script\|http\|mcp\|graphql\|websocket\|grpc` — graphql writes a single `tools/<name>.md` with `url:`, `headers:` and an `operations:` example, websocket one with a `wss://` `url:` and `headers:`; grpc writes a `tools/<name>/` folder with `tool.md` (`target:`, `proto:`) and a `.proto` holding one read method — `--language javascript\|python\|bash`). In an account with more than one project, `--to <name>` says which; inside one, it is already known. The templates are the same ones the dashboard's New button writes, so what is scaffolded is what `foldrun check` accepts |
| `foldrun agent new <name> --platform` | the dashboard's **New agent** on the DEPLOYED project (`POST …/agents { name, description, model }`): the platform writes its own template as a revision, and nothing is written in this folder. `--to <workspace>` (or the folder you stand in), `--description "…"`, `--model fast\|default\|max`. Without `--platform`, `--to` keeps naming a project of this account folder. Also `flow new <name> --platform` (`POST …/flows { name, pattern }`, `--pattern pipeline\|review-loop\|fan-out\|debate\|router`, default `pipeline`) and `tool new <name> --platform` (`POST …/assets { kind: "tools" }` — a `script` tool as here unless `--transport`/`--template` says otherwise; `--template` also takes a gallery entry, `--language`). `foldrun pull` brings them down |
| `foldrun agent ls` | the agents deployed in a project — name, model, last run, owner (its own `owner:`, else the project's, else the account's), description (`GET …/agents`); `flow ls` the flows and how each fires (`GET …/flows`). `--stale <days>` keeps the agents not run in that many days (never run included), bare `--stale` those past `alerts: stale_days`. `--to <workspace>`, `--json` for the list as the platform returns it |
| `foldrun guide` | the coding-agent rules, copied from what Next.js does: a short managed block in the account's `AGENTS.md`, between `<!-- BEGIN:foldrun-agent-rules -->` markers, telling a coding agent (Claude Code, Cursor, Codex) to read `foldrun docs` before it writes an agent, flow or tool, and a `CLAUDE.md` that imports it with `@AGENTS.md`. `foldrun init` writes them, `foldrun pull` refreshes them, and `foldrun check` re-adds them when a coding agent runs it and they are missing or old — as `next dev` does. Only the block is rewritten, in place; text around it is kept. The runtime strips the block, so the agents that run in the account never see it; the rest of `AGENTS.md` stays their shared context. `--check` exits 1 when the block is missing or old (for CI), `--print` writes it to stdout. `--home` puts the skill that tells this computer's coding agents how to talk to koder sessions where each finds it: `~/.claude/skills/foldrun-sessions/` (Claude Code) and `~/.agents/skills/foldrun-sessions/` (Codex, Cursor, Gemini CLI, opencode, Copilot), only for an agent installed here, never over a skill of the same name that is not foldrun's; `foldrun code` does the same when it starts in a terminal, and the foldrun.ir setup runs it. `--home --off` takes foldrun's out and keeps it out |
| `foldrun docs [page]` | these docs, from the copy that ships inside the CLI — the way Next.js ships `node_modules/next/dist/docs` — so a coding agent reads the version it is driving, offline. No page lists them; `foldrun docs flows` prints one; `--path` prints the folder. Design records and the platform operator's routes are left out |
| `foldrun check [dir]` | validate agents, flows, tools, evals, knowledge — offline. At an account root: every project, then the shared library. Includes each agent's colleagues: an `agents:` or `subagents:` name that is not an agent, a sub-agent with no `description:`, a sub-agent that would hold none of its tools inside its parent's. Signed in, it also asks the platform's open `/v1/version` which Chrome its runner image has, and warns when a pinned `web.browse.user_agent:` claims another major ([why](tools#how-this-agents-browser-presents-itself)); it warns about the old `web.browse.session:` key too (now `vendor_session:`). Hooks: a `hooks/<name>/` folder that is not a valid hook (`on:`, `run.mjs` beside `hook.md`, `tool:` only on tool events, `timeout:` 1 to 120), and a `hooks:` name in an agent or an AGENTS.md that is in neither `hooks/` nor the library, are errors; a `tool.call` hook on an agent whose `web.search:` (or `web.fetch:`) the model provider runs on its own servers is a warning — those calls never reach the hook. It is also the security scanner: a credential written into any file, invisible Unicode, override phrases in knowledge and skills, an agent that reads the web while holding a secret and an open way out, `curl \| sh`, an MCP server at no fixed version, a typo of a frontmatter field. Every finding names its rule (`secret/hardcoded`, `agent/config`, …); see [Checks](checks) |
| `foldrun check --security` | only the security rules (secret, security, content, supply-chain), exiting 1 on a warning. Also `--rule <id or category>` (repeatable), `--fail-on error\|warn\|info\|never`, `--format text\|json\|sarif` (`--json`; `--out <file>`), `--changed` (only files changed against git HEAD; `--base <ref>`), `--write-baseline` (accept today's findings into `.foldrun/check-baseline.json`; `--no-baseline`), `--rules` (list every rule). A `foldrun-ignore <rule>: <reason>` comment on the line before a finding silences it; the reason is required. [Checks](checks) |
| `foldrun extract [dir]` | move each single-file script tool — a `tools/<name>.md` with its program in a fenced block — into a folder: `tools/<name>/tool.md` with `run:` pointing at `run.js`, `run.py` or `run.sh` beside it. Frontmatter is edited as text, never re-serialised, so the diff is only what moved. A tool that already has a folder is left for you; `--dry-run` lists what it would do |
| `foldrun check --to <ws>` | validate the copy that is DEPLOYED, rather than the folder in front of you — a project edited through the API, by an agent or by `foldrun source put`, has had no way to be checked short of spending a run. The files are fetched into a temporary folder and the ordinary check runs over them, so there is one copy of the rules; the output names the project and the platform it checked. `--online` adds the network checks the platform runs: known vulnerabilities for exact runtime pins and remote MCP servers' tool text, and what could not be checked (an editor's key or above; the platform keeps the answer 10 minutes while the files are unchanged). Either way it ends with when the platform's [daily rescan](checks#online-checks-and-the-daily-rescan) last ran, as the Checks page does — a platform that does not say leaves the line out |
| `foldrun agent run <name>` | run one agent once on a platform, with no flow file: a flow of one step. `--task "…"` is the instruction and is required. Prints the run id and how to follow it; `--wait` holds on (in 25-second pieces, as `invoke` does) and then prints the same report `foldrun report` would; `--test` makes it a [test run](runs#test-runs) |
| `foldrun agent run <name> --snapshot [dir\|id]` | run it on a folder: the folder (this one when bare) is sent first, exactly as `snapshot push` sends it, or a snapshot id that command answered is used as it is. The agent finds it in `snapshot/`; when the run ends the patch of what it changed is on the run (`foldrun report <run-id> patch`). Needs an install that runs steps in sandboxes (`FOLDRUN_RUN_ISOLATION=k8s`) |
| `foldrun agent run <name> --no-task` | run it with no instruction, as the dashboard's **Run** on an agent row does (`POST …/agents/<agent>/run` with `{}`): the agent works from its own prompt alone. Explicit, so a mistyped `--task` never starts a run with nothing to do; `--task` and `--no-task` together are refused. `--wait`, `--test` and `--to` as for `agent run` |
| `foldrun agent link <agent>` | add to an agent's team, in its own frontmatter — `--subagent <worker>` (`subagents:`, a worker it delegates to), `--consult <agent>` (`agents:`, a colleague it asks) or `--can-ask` (`ask` in `tools:`, so it may ask you mid-step). The edit is core's, the one the canvas's docks make: only the lines of that one list change, flow style stays flow style, comments and the prose stay byte for byte. A sub-agent without a `description:` needs one, because the model picks a sub-agent by it — asked for at a terminal, `--description "…"` otherwise, and written into the worker's file first. `--isolated` also writes `sandbox: own` on the worker: each job it is handed runs in its own sandbox, with its own tools, secrets and network, not cut to the delegating agent's; its reply comes back with the files it wrote (`foldrun docs agents`). Says which flows use the agent ("used by 3 flows"), since the change reaches all of them. Prints the diff, and refuses an edit `foldrun check` would call an error; `--dry-run` writes nothing. In this folder by default (`--workspace <name>` in an account with several); `--to <workspace>` edits the deployed copy through `PATCH /v1/workspaces/<ws>/agents/<name>`. In this folder it re-reads each file just before writing — after the description prompt, after `check` — and refuses, writing nothing to either file, when one changed since it was read |
| `foldrun agent import <workspace>/<agent>` | copy an agent you already have in another project into this one: its `agent.md` and own `skills/`, `scripts/`, `knowledge/` — never `memory/`, `outputs/` or `state/`. Into the project you stand in, or `--workspace <name>`; `--as <name>` imports it under another name (and rewrites `name:`), which a name clash requires. `--to <workspace>` does it on the platform (`POST /v1/workspaces/<ws>/agents/import`) and lists the tools, skills, scripts and secrets the copy uses that the project lacks. See [Importing an agent](workspaces#importing-an-agent-you-already-have) |
| `foldrun agent import --list` | what could be imported into a deployed workspace: every other project this key may read, and each one's agents with their descriptions (`GET …/agents/import`). Imports nothing. `--to <workspace>`, `--json` |
| `foldrun agent unlink <agent>` | take one away: `--subagent <name>`, `--consult <name>` or `--can-ask`. An emptied list is written `key: []`, not deleted. In this folder, refused the same way, nothing written, when the file changed since it was read |
| `foldrun agent network <agent> [open\|trusted\|none\|inherit]` | which sites the agent's sandbox may reach ([Network](network)). Alone, prints what a run resolves — the level, where it came from, the sites added — and, for an agent that searches, how a step walled to that list searches (through the egress proxy's search door, or not at all under a list narrow on purpose whose `web:` names no actions). With a level and/or `--add <site>` / `--remove <site>` (repeatable), rewrites the one `network:` line of its `agent.md` — the edit the dashboard's Network card makes — prints the diff and the new resolution; `inherit` drops the agent's own level, and a line with nothing left to say is removed. `--dry-run` writes nothing; `--to <workspace>` edits the deployed copy through `PATCH /v1/workspaces/<ws>/agents/<name>` |
| `foldrun flow add <flow> <pattern>` | one palette block from the [flow canvas](flows#editing-on-the-canvas), as the same markdown edit the canvas writes (core's `flow-patterns`): `chain` (alias `step`: `--agent <name>`, `--instruction "…"`, `--after <n>` or `--before <n>`, default last), `parallel` (`--agent`, `--group <n>`), `router` (`--agent <triage>`, `--cases BUG=bugs,DOCS=docs`, `--else <agent>`, `--after`), `fan-out` (`--step`, `--each lines\|items\|"rows of <path>"`, `--max <n>`), `loop` (alias `evaluator`: `--step`, `--loop <n>` default 3, `--until <MARKER>` default APPROVED, `--judge "<claim>"` adds `verify: judge:`), `approval` (`--step`; the `!` marker, `approve: true` on a `?` step), `ask` (`--step`, `--question "…"`), `wait` (`--step`, `--wait 30m\|event`), `rescue` (`--step`, `--on-fail <agent>`), `command` (`--step`, `--run "<command>"`: the step runs that command in its agent's sandbox and calls no model, the `run:` option — [command steps](flows#command-steps)), `subflow` (`--flow <other>`, `--after`). `--step` is the step's place in the file (1 = the first step line) or the agent it runs; `--off` takes a step pattern back off. Prints the diff, runs the rules `check` runs over the result and refuses — writing nothing — an edit that would add an error; one that was there before does not block it. `--dry-run` shows the diff and writes nothing. In this folder by default; `--to <workspace>` edits the deployed copy through the canvas's own route (`PATCH …/flows/<flow>` with `{ edit }`), and the sha256 of the file it read as `expect`: one edited meanwhile is refused (`409`), nothing written. In this folder it re-reads the file just before writing — after the y/N, after `check` — and refuses the same way, writing nothing, when it changed since it was read |
| `foldrun flow rm-step <flow> --step <n\|agent>` | delete one step, as the canvas's × does (core's `removeStep`): the step line and its indented options go, the groups after an emptied one renumber, prose and the agent's file are untouched. Says what else changes first (`case:`/`when:` steps that will route on the step before, the renumbering), prints the diff, refuses one `foldrun check` would call a new error, then asks — no terminal needs `--yes`. `--step` is the step's place in the file (1 = the first step line) or the agent it runs. `--dry-run` writes nothing; `--to <workspace>` sends the canvas's `PATCH …/flows/<flow>` with `{ edit: { op: "remove", step } }`, and the sha256 of the file it read as `expect`: one edited meanwhile is refused (`409`), nothing written. In this folder it re-reads the file just before writing — after the y/N, after `check` — and refuses the same way, writing nothing, when it changed since it was read |
| `foldrun flow rm-step <flow> --step 2,4` | delete several steps in one revision, as the canvas's multi-select delete: a comma list of step numbers or agent names, removed highest first so each names the step it did when the list was made. One write in this folder; with `--to <workspace>`, one `PATCH …/flows/<flow> { edits: [{ op: "remove", step }, …], expect }`. Says what else changes for each, shows the diff, refuses a new `check` error, asks (`--yes`), `--dry-run` |
| `foldrun flow dup-step <flow> --step <n\|agent>` | duplicate one step, as the canvas's Duplicate (Cmd/Ctrl+D) does (core's `duplicateStep`): a copy of the step line — its `?`/`!` marker and every indented option — goes directly under it with the same group number, so the copy runs in parallel with the original; nothing else moves. Prints the diff and refuses one `foldrun check` would call a new error; additive, so it does not ask. `--dry-run` writes nothing; `--to <workspace>` sends `PATCH …/flows/<flow>` with `{ edit: { op: "duplicate", step } }`, and the sha256 of the file it read as `expect`: one edited meanwhile is refused (`409`), nothing written. In this folder it re-reads the file just before writing — after the y/N, after `check` — and refuses the same way, writing nothing, when it changed since it was read |
| `foldrun flow show <flow>` | the flow as the canvas draws it, in a terminal: the trigger, then one block per group — parallel steps listed under their group number — each step with its chips (`approve`, `optional`, `when:`, `case:`/`else`, `each:` ×max, `loop … until`, `verify:`, `retry`, `wait`, `ask:`, `on-fail →`, `model`), and under it its agent's team: `↳ sub-agent`, `· consults`, `may ask you`. What `foldrun check` says about a step or its agent is printed on it, red for an error; exits 1 when there is one. Plain text, no colour, when the output is not a terminal. `--to <workspace>` shows the deployed copy |
| `foldrun flow run <flow>` | start a flow on the platform — the same command as `invoke`, spelled the way `agent run` is. `foldrun run` runs HERE; `flow run`/`invoke` run a flow on the platform; `agent run` runs one agent there |
| `foldrun flow inputs <flow>` | the flow's saved input sets, as **Run with…** lists them: its `evals/<flow>-inputs.md` first, then every eval case that runs the flow (a name the inputs file has hides an eval case of the same name). This folder, or the deployed copy with `--to <workspace>` (`GET …/evals`); `--json` |
| `foldrun flow inputs save <flow> <name> --task "…"` | save one, as **Save as input set** does: into `evals/<flow>-inputs.md` (made with `inputs: true` when it is not there), replacing a set of that name and keeping the rest of the file. `--file <path>` reads the task from a file. With `--to <workspace>` it reads the file and writes it back through `PUT …/source` with `ifMatch`, so a set saved by someone else in between is refused, not overwritten. `invoke <flow> --inputs <name>` runs it |
| `foldrun flow hook <flow>` | the flow's webhook URL as it is now (`GET …/hooks/<flow>`), changing nothing — `--json` prints `{ flow, url, path }`. Needs `workspace:manage`, like the settings page that shows it; the URL is a credential |
| `foldrun flow rotate-hook <flow>` | a new webhook URL for the flow (`POST …/hooks/<flow>/rotate`). The old URL stops working the moment it returns, so it asks first — `--yes` with no terminal. Prints the new URL, which is itself a credential |
| `foldrun flow set <flow> --step <n\|agent> key=value …` | the step editor on the Flows page, from a terminal (core's `updateFlowStep`, and `updateFlowStepInstruction` for `instruction=`): `model`, `effort`, `max_output_tokens`, `retry`, `timeout`, `verify`, `when`, `case`, `else`, `loop`, `until`, `each`, `max`, `limits` — only the keys named are touched, `key=` clears one. `each=` takes `lines` only; the other fan-outs are `flow add … fan-out`. A value the rewriter would drop or clamp is refused, nothing written: `effort` one of low, medium, high, xhigh, max (or an alias core reads, e.g. `deep`); `max_output_tokens` a whole number of tokens, 1 to 1048576; `timeout` a whole number of seconds (`timeout=900`, not `15m`); `retry` 0–5, `loop` 1–5, `max` 1–20, whole numbers. Shows the diff, refuses an edit `check` would call a new error, `--dry-run` writes nothing; `--to <workspace>` sends the editor's `PATCH …/flows/<flow> { step, options }` / `{ step, instruction }` with `expect` |
| `foldrun flow trigger <flow> manual\|webhook\|schedule` | the trigger picker on a flow card (core's `setFlowTrigger`): only the `trigger:`, `schedule:` and `timezone:` lines change. `--schedule "0 9 * * 1"` (5 fields, or `@daily`) and `--timezone <zone>` go with `schedule`. Diff, checked, `--dry-run`; `--to` sends `PATCH { trigger }` |
| `foldrun flow compute <flow> vcpu <n> memory <GiB> disk <GiB>` | what one run of the flow may hold at once across its parallel steps — its `compute:` — any of the three, merged over what is set; `--clear` for no cap of its own. With `--to`, the flows route's `{ compute }` (the flow card's control); without, the flow file's frontmatter ([four levels](budgets-and-billing#compute-at-four-levels)) |
| `foldrun flow compute <flow> --clear disk` | drops just the named figures — `vcpu`, `memory`, `disk`, any of them — from the flow's `compute:` and keeps the rest, as the flow card's emptied field does (`{ compute: { diskGiB: null } }` with `--to`); the block goes when nothing is left |
| `foldrun flow filter <flow> --payload <file\|-\|json>` | would this delivery start the flow? Its `filter:` against a payload — a webhook's JSON body, an email's `{ from, to, subject, text }`, a chained run's `{ run, flow, status, ending, verdict, summary }`, a storage event's `{ by, paths }` — and the condition that held it back. Reads the local flow; `--to <workspace>` asks the deployed one (`POST …/flows/<flow>/filter`, the Triggers page's Test box). Starts nothing; exits `0` when it would start a run, `1` when not; `--json` for the whole answer |
| `foldrun flow move-step <flow> --step <n\|agent>` | dragging a card on the board: `--group <g>` runs it beside group g, `--after <g>` gives it a group of its own after g (`0` = first). Only step numbers change (core's `reorderFlowSteps`). Diff, checked, `--dry-run`; `--to` sends `PATCH { groups }` |
| `foldrun flow copy-step <flow> --step <n\|agent>[,<n>…]` | the canvas's Copy: the steps' markdown — line, marker and every option (core's `stepSource`) — on stdout. Reads only |
| `foldrun flow paste <flow>` | the canvas's Paste: step markdown from stdin or `--file <path>` goes in as new groups after `--after <g>` (default last), or beside group `--group <g>`, renumbered to fit (core's `pasteSteps`) — `foldrun flow copy-step a --step 2 \| foldrun flow paste b`. Diff, checked, `--dry-run`; `--to` sends `PATCH { edit: { op: "paste" } }` |
| `foldrun flow draft "<what it should do>"` | **Draft with AI**, on the platform (`--to <workspace>`; `--flow <name>` redrafts an existing flow): `POST …/flows/draft` has a model write the flow and any agent files it needs, checks and repairs once, and the CLI prints the notes, every file as a diff and what the check still finds. Nothing is saved until you say yes — `--yes` on a pipe, `--dry-run` never; on a pipe without `--yes` it saves nothing and exits 1, though the draft call was made and charged; each file goes through `PUT …/source` with `ifMatch`, so one that changed meanwhile is refused. One model call, charged like a step |
| `foldrun assistant ["<message>"]` | the dashboard's **assistant**, from a terminal (also `foldrun ai`; `--to <workspace>`): `POST …/assistant` answers from the foldrun docs and the deployed project's files only, and writes agents, flows, tools and skills as proposals — the CLI prints the reply, the doc sections it read, every proposed file as a diff and what the check finds. Nothing is saved until you say yes — `--yes` on a pipe, `--dry-run` never; on a pipe without `--yes` it saves nothing and exits 1 (a plain question with no files exits 0); each file goes through `PUT …/source` with `ifMatch`, so one that changed meanwhile is refused. It prints the tokens the reply used and what it was charged. A proposed new project is created blank on yes (`--yes` on a pipe; never over one that exists); in a conversation the CLI then moves into it and carries on. Every reply is kept; `--conversation <id>` carries one on (its messages and unsaved files come back, and its project unless `--to` says another). With no message, in a terminal, it is a conversation: `/save`, `/files`, `/drop <path>`, `/new`, `/quit`. `--page "<text>"` says what you are looking at, as the dashboard sends the page it is on (`page`, e.g. `flows — daily.md`). `--json` prints the platform's answer. Each reply is one model call, charged like a step. See [Assistant](assistant) |
| `foldrun assistant history` | your kept assistant conversations, newest first (`GET /v1/assistant/conversations`): id, project, when, how many messages and unsaved files, and the first question. `--q <text>` searches them, `--workspace <name>` narrows to one, `--limit <n>` caps how many, `--json` prints the answer. `foldrun assistant show <id>` prints one whole; `foldrun assistant rm <id>` deletes it (asks; `--yes`) |
| `foldrun tool test <name>` | exercise one tool, alone — no model, no run, no flow. The real thing runs: the HTTP request against the declared `base:`, the script with the project's secrets in its environment, the MCP handshake. Prints the transport, whether it exited cleanly, how long it took, everything the tool printed, and any secret it needed by NAME and never by value. Its arguments are `key=value` pairs, one per argument the tool declares, and `--path` is an http tool's probe path. For a GraphQL tool, `--operation <name>` picks the named query and the pairs are its variables (a test never runs a mutation); a GraphQL tool with no `operations:` is tested by reading its schema. For a WebSocket tool the test opens the socket and prints what the server sends in a few seconds; `--message '…'` sends one message first and prints its reply. For a gRPC tool, `--operation <Service/Method>` calls one method its `.proto` marks a read and the pairs are the request's fields; without it the server's health check runs, or a reflection tool lists what the server offers. It waits five minutes by default, because a tool that crawls takes as long as it takes — `--timeout <seconds>` waits longer, and a test given up on says so rather than claiming the tool failed |
| `foldrun hook ls` | the hooks in this project (`hooks/<name>/`) and the account library (`library/hooks/<name>/`): each one's `on:`, `tool:` and description, read the way a run reads them — a folder that is not a valid hook is listed with the reason and the command exits 1. A project hook shadows a library one of the same name. `--json` for a script. `--to <workspace>` lists the DEPLOYED project's hooks instead (`GET /v1/workspaces/<ws>/hooks`, the dashboard's Hooks panel): who turns each on, and the denies, rewrites and failures they wrote into recent runs — `--runs <n>` reads further back (default 50, up to 500), `--all` shows every decision |
| `foldrun hook add <name> --on <event>` | a hook folder: `hook.md` (`on:` one of `tool.call`, `tool.result`, `step.start`, `step.end`; `tool:` from `--tool <pattern>` — `Bash`, `Write\|Edit`, `mcp__*` — on the tool events only) and a self-contained `run.mjs` that allows everything, with the whole contract in its comments: the event on stdin, one JSON answer on stdout, exit 2 to deny with stderr as the reason. `--library` writes it in the account library for every project; `--to <workspace>` picks one in an account. An agent turns it on with `hooks: [name]`; `hooks:` in a project's or the account's AGENTS.md turns it on for every agent under it. `--on delivery` makes a [delivery hook](hooks#delivery-hooks) instead: `hook.md` with `secrets:` and `timeout:` (1–3 s), and a `run.mjs` that exports `default function (req, foldrun)` and answers `start`, `refuse` or `respond`; a webhook flow turns it on with `hooks: [name]` in its own frontmatter |
| `foldrun hook test <name>` | run one hook HERE on one event, exactly as a step runs it (the event on stdin, a stripped environment, its `timeout:`), and print its answer — decision, reason, a rewritten input, context, reply or note — and how long it took. `--event '<json>'` or `--event @file`; without it, a sample event for the hook's `on:`. A deny is an answer (exit 0); a hook that crashes, times out or answers in the wrong shape is a failure (exit 1) — which, on a gate, refuses the call. `--to <workspace>` runs the DEPLOYED hook on the platform instead (`POST …/hooks/<name>/test { event }`). A delivery hook runs in the engine the door runs it in, here or with `--to`: its event is a request `{"method", "url", "headers", "body", "secrets"}` (`secrets` the values you type, never the vault's), and it prints what the sender would hear — refused, the reply, whether a run starts — and its `console.log` lines |
| `foldrun hook rm <name>` | delete a hook folder (`--library` for the account's). Says which agents and AGENTS.md files still turn it on — their steps are refused until it goes from their `hooks:` — and asks; `--yes` on a pipe |
| `foldrun run <target>` | run an agent or a flow HERE, on this machine (`name`, or `flow:name`) — `--test` for a [test run](runs#test-runs). On a platform: `flow run`/`invoke` for a flow, `agent run` for one agent. Signed in to a platform that gives your sign-in model access, its model calls go through that platform's model API (the account's one door, metered there) instead of a key in your shell; `--own-key` uses the shell's `ANTHROPIC_API_KEY` / `CLAUDE_CODE_OAUTH_TOKEN` instead |
| `foldrun eval [name]` | one eval, or all of them — a grader (`trigger: runs`) is listed and skipped, since it has no cases. `--to <workspace>` runs the DEPLOYED project's evals on the platform (`POST …/evals/<name>/run` with `async: true`, then polling `GET …/run?run=<id>` — an eval longer than a proxy's timeout still gets its own verdict), waiting for each (`--timeout <s>`, default 900; past it, the run id to read it with). `--run <id>` prints that run's verdict and runs nothing — a run that was lost or is unknown exits 1; `--last` prints each eval's latest result and runs nothing, and prints the same lines; exits 1 when a case fails. Signed in to a platform that gives your sign-in model access, its model calls go through that platform's model API (the account's one door, metered there) instead of a key in your shell; `--own-key` uses the shell's `ANTHROPIC_API_KEY` / `CLAUDE_CODE_OAUTH_TOKEN` instead |
| `foldrun eval compare <eval> --models <m[:effort],…> --to <workspace>` | an eval's cases under two to four models, side by side (`POST …/evals/<eval>/compare`, then polled) — the Evals page's **Compare models**. `--models fast,default,max` or `fast:low,max:high`; `--effort` for the items that name none; `--agent <name>` compares only that agent's steps of a flow eval; `--repeat` 1–5; `--max-usd` the spend limit (default 5). Every run is a test run. Waits (`--timeout <s>`, default 3600; past it, the id to read it with) and prints each setting's passing, cost, cost and time per run, then the cases where they differ. `--list` the kept comparisons; `--run <id>` one of them; `--json` |
| `foldrun eval compare <eval> --models fast@writer,max:high@editor` | a different agent per setting, as the Compare panel's **Steps** per row: an item's own `@agent` compares only that agent's steps in that setting (`configs[i].agent`); `--agent` is the default for items without one. `model[:effort][@agent]`, either order of the last two; an `@` followed by a digit (a Vertex-style `model@20240620`) stays part of the model id |
| `foldrun eval improve <eval> --to <workspace>` | ask for a proposed fix now (`POST …/evals/<eval>/improve`) — from a grader's failed grades no proposal covers, or an eval's last failed cases — and wait for the draft (`--timeout`, default 300), then print it like `proposals show`. `--no-wait` returns with the id. Exits 1 unless the draft is ready |
| `foldrun proposals --to <workspace>` | the proposed fixes in a project, newest first: status, the eval, the failures it covers, the files it changes. `--status ready` for the ones waiting on you, `--eval <name>`, `--json`. The Evals page's Proposed fixes |
| `foldrun proposals show\|apply\|dismiss <id> --to <workspace>` | `show`: the assistant's reasoning, the failures, the change per file as `-`/`+` lines. `apply`: prints the change and asks before writing it (`--yes` without a terminal); each file is a revision by you; refused when a file changed since. `dismiss`: set it aside |
| `foldrun eval grades <eval> --to <workspace>` | what a grader (an eval with `trigger: runs`) found in the real runs it graded: the pass rate over `--days` (default 30), then each graded run, newest first, with the check that failed — `--status fail` for the failures alone, `--limit`, `--json`. `GET …/evals/<eval>/grades`, the Evals page's grader card. Exits 1 when a graded run in the window failed |
| `foldrun eval grade <eval> --run <id> --to <workspace>` | grade one finished run now, sampled or not (`POST …/evals/<eval>/grade`) — **Grade a run** on the card. Prints each check; exits 1 unless it passed |
| `foldrun eval trends --to <workspace>` | evals by change, the project Observe page's table (`GET …/evals/trends`): each eval's latest score and the commit it ran on, against its most recent run on a different commit, and the change — biggest drop first. Exits 1 when a change made an eval worse; `--json` for the document. An eval called `trends` is still read with `--last` or `--run <id>` |
| `foldrun eval new <name>` | the Evals page's New, on the deployed project (`POST …/evals { name }`): an eval whose `agent:` is the project's first agent and whose case is a placeholder — edit it (`source cat`/`put`), then `foldrun eval <name> --to <workspace>` runs it. `--to <workspace>` |
| `foldrun promote <run-id>` | keep a finished run as a regression case: its task and what the next run must still say go into `evals/<target>-regressions.md` (or `--eval <name>`), appended when the file exists. `--expect "contains: $34"` — repeatable, eval syntax — replaces the default judge line that holds the next run to the recorded conclusion; `--case <name>` names the case. A run that went wrong (failed, BLOCKED, BAD) takes `--should "what it should have done"` — the judge's claim — or `--expect` |
| `foldrun probe <model>` | can this model hold a tool loop here? A live check. Signed in to a platform that gives your sign-in model access, its model calls go through that platform's model API (the account's one door, metered there) instead of a key in your shell; `--own-key` uses the shell's `ANTHROPIC_API_KEY` / `CLAUDE_CODE_OAUTH_TOKEN` instead |
| `foldrun logs [run-id]` | recent runs in one project, or one run's whole event trail. `--follow` tails a live run: on a platform it reads the run's server-sent events (`GET …/runs/<id>/stream`, what the dashboard's run page reads — `invoke --watch` and `agent run --wait` too), reconnecting up to three times if the stream goes quiet (`--ws`: over the run socket instead); a run on this machine is read from its file. `--local` reads this machine's store even when signed in; `foldrun runs --local` is the same command and prints the same thing |
| `foldrun runs` | what has run lately across the whole account: when, project, flow, status, steps done, how long, the credits it was charged (its token cost in dollars until the ledger settles it) and the run's own one-line summary — or, for a failed run, why it failed: `✗ agent: ` and the sentence every surface gives ([why it failed](runs#why-it-failed)). A completed run shows its verdict beside the status — `GOOD`, `BAD`, `QUIET`, or `BLOCKED` in red with a ⛔ mark. `--status failed`, `--verdict blocked`, search by what happened inside (`--tool web`, `--tool-error`, `--agent`, `--model haiku`, `--min-tokens 50k`, `--min-secs 120`, `--context <id>` (one [conversation](runs#conversations)'s runs), `--request <id>` (the run a cloud start's request id started, or none: how to find out whether a start whose answer was lost went through — koder prints the id and the command; it starts nothing), or `--view <name>` for a saved one — `foldrun runs views` lists yours), `--outcome blocked,failed` (the dashboard's word; `needs-you` is `waiting`), `--since 24h`, `--to <workspace>`, `--flow <name>` (that flow's runs, or a direct agent run's or an eval's name), `--q <words>` (the runs page's text search: every word, any order, across id, flow, project, status, verdict, summary and failure), `--limit <n>` (20 by default) is one page: when more match it prints the next page's cursor — `--before <cursor>` shows that page (a time or a run id works too), `--page <n>` the nth page of `--limit`, `--all` every run that matches; `--json` prints `{ runs, next }`. `--local` prints exactly what `logs --local` prints — this machine's runs, one project; a conversation's summary run (`/compact` in the cloud, or one the platform queued) shows "· conversation summary" after its agent |
| `foldrun runs outputs <run-id>` | which files the run archived from its agents' `outputs/` — the run page's **Out** column: each agent's files with their sizes, and the `foldrun report <run-id> get <agent>/<path>` that downloads one. `--to <workspace>` names the run's project (else it is found); `--json` prints `{ runId, files: [{ agent, path, bytes, href }], totalBytes }`. `GET /v1/workspaces/<ws>/runs/<id>/files` |
| `foldrun customers` | your own users, by the id on their runs ([end customers](runs#end-customers)), for a key with every project: the limits each is held to and who is blocked; `block <id> [--reason "…"]`, `unblock <id>` (asks; `--yes`), `usage [--days 7]` (model spend per customer), `limits --starts-per-minute N` (also `--max-open-runs`, `--gateway-rpm`, `--gateway-concurrency`, `--daily-model-usd`; `default` — or `none` for the spend — puts one back); `--json`. `GET`/`PATCH /v1/customers`, `GET /v1/customers/usage`, `PUT`/`DELETE /v1/customers/<id>/block` |
| `foldrun runs views save <name>` · `foldrun runs views rm <name>` | the runs page's **save view**: `save` keeps the filters given (`--status`, `--flow`, `--to`, `--since`, `--q`, `--tool`, `--tool-error`, `--agent`, `--model`, `--min-tokens`, `--min-secs`, `--context`, `--customer`; `--since 24h` is kept as the dashboard's `today`) under that name, replacing a view of the same name; `rm` deletes one (asks; `--yes`). `PATCH /v1/me/preferences` `{ runViews }` — the whole list, at most 20. `--json` prints the list after |
| `foldrun runs doctor <run-id>` | the run doctor: the assistant reads a failed run and the files it names, says why (platform, check, work or outside), and proposes the fix as diffs, saved on yes — the run page's **Doctor** (`--to`, `--yes`, `--dry-run`, `--json`). Charged like one assistant reply |
| `foldrun runs rm <run-id>` | erase a run from history: its record and its archived outputs. A run still in flight is stopped first. The ledger line stays — money is not deleted because a trace was. Needs an admin (`workspace:manage`). Asks first; `--yes` with no terminal. Several ids (`runs rm <id> <id>…`) are the runs list's **Delete** on a selection, through the same route (`POST …/runs/bulk` `{ action: "delete" }`, one call per project): it lists them, asks once, then deletes them — each run its own outcome, so one refused does not stop the rest, and it exits 1 |
| `foldrun runs rm --until <30d\|date>` | delete every **finished** run that started before then — its record, captured calls and archived outputs — in every project, or one with `--to` ([how long a run is kept](runs#how-long-a-run-is-kept)). Counts what would go, asks once (`--yes` with no terminal; `--dry-run` only counts), then deletes 100 at a time until none match (`POST …/runs/bulk { action: "delete", until }`). Runs still going are left alone; the ledger lines stay. Needs an admin (`workspace:manage`) |
| `foldrun report <run-id>` | one run, whole, without opening the dashboard: the header — and for a failed run why it failed and what to do (`✗ agent: The step ran out of memory. Memory limit: 4 GiB; …` and `fix: …`, [why it failed](runs#why-it-failed)) — then every step with its group, agent, attempts, the runner image it ran on (`slim · browser pod` when it browsed through the account's pod from slim), its money in credits at the platform's rate (`charged 1,156 credits` once the run is settled, `≈876 credits estimated` until then; dollars from a platform that sends no rate), its providers' token price beside in dollars (`$… in tokens`), how much of its input the prompt cache served (`90% cached`; nothing for a step recorded before 18 Oct 2026) and, under a step that wrote a fifth or more of its input to the cache, why (`prompt cache: 75% of input written to the cache — memory changed since step 1`), how many model turns it took, duration, what happened to the browser pod under it (reconnects, `browser pod lost; re-ran on full` with its tries — `slim · lost` then `full` — or why it was not re-run), whether its `verify:` held and the first line of what it said — and for a failed step why, in the run's fixed kinds (`✗ failed: timeout — …`, then `try 1: network · try 2: timeout` when more than one try failed), the error and the last events before it. Then what it wrote, what it published and what is still waiting on a person. `--json` prints the run record instead, with each failed step's `failure` and each failed try's `tries[].failure` |
| `foldrun report <run-id> --compare [<run-id>]` | this run beside the flow's [last good run](runs#compare-with-the-last-good-run), or the one named: whether they ran the same files and which changed, then what differs step by step (status, new errors, instruction, model, tools, time, tokens). `--json` |
| `foldrun report <run-id> --tree` | the run as [one tree](runs#the-trace-tree): each step, each model call (model, tokens, why it stopped) and each tool call under the call that asked for it, with how long each took and `← what went wrong` on the first failure. `--json` gives the tree and the failure path |
| `foldrun report <run-id> --calls` · `foldrun report <run-id> call <call-id>` | what the run [recorded](runs#what-a-run-records): `--calls` adds every model call (model, time, tokens and cache share, why it stopped, tools) and lists the tool calls whose input and output were kept; `call <call-id>` prints one of those, secrets masked (`--json`). The header says which commit the run ran and how long it queued |
| `foldrun report <run-id> patch` | the patch a snapshot run made — by the platform, in the held sandbox, against a fresh copy of what was sent, never by the agent. The patch goes to stdout (so `> fix.patch` or `\| git apply` work) and what it changes to stderr; a run that changed nothing says so and exits 0, one with no patch says why and exits 1. `--apply` puts it into `--dir <folder>` (this one by default) after `git apply --check`, asking first unless `--yes`; `--agent <name>` when several agents ran |
| `foldrun report <run-id> get <agent>/<path>` | download one file the run archived — whatever that agent left in `outputs/`, copied under the run when it ended. Writes it beside you under its own name; `--file <path>` names somewhere else (`-` for stdout), `--force` overwrites |
| `foldrun report <run-id> live` | the run page's live browser view: which agents' browsers have posted a frame, and when; `--agent <name>` saves the newest frame as a JPEG (`--file <path>`, `-` for stdout) and prints the page's address, the engine and whether the browser has closed (`GET …/runs/<id>/live`); `--follow` follows it as it happens (`GET …/runs/<id>/live/stream`): a line per new frame, the newest saved over `--file` (`<run>-<agent>.jpg` by default, one per agent without `--agent`), until the run ends |
| `foldrun insights` | recurring [problems](runs#insights) found in the last week of runs — a prompt mostly uncached, a big tool result sent again, a retry loop, steps near their timeout — each with why, what to do, about what it cost and the runs it was seen in. `--days <1-30>`, `--to <workspace>`, `--json` |
| `foldrun inbox` | what waits on you across your projects ([your inbox](runs#your-inbox)): gates, questions agents ask, open issues, proposed fixes, your runs that went wrong this week — assigned to you and started by you by default; `--team`, `--started`, `--mine`, `--all`, `--dismissed`, `--kind approval\|question\|issue\|proposal\|run`, `--workspace <ws>`, `--unread`, `--json`. Each item shows its id; exits 1 when something assigned to you is unread |
| `foldrun inbox read\|unread\|dismiss\|restore <id>…` | mark items in your own view: `dismiss` sets one aside (it still waits where it lives), `restore` puts it back. `inbox read --all` is **Mark all read**: every unread item — of one tab with `--team`, `--started` or `--mine`, narrowed by `--kind` and `--workspace` — in calls of 200 |
| `foldrun mcp` | this account as an [MCP server](mcp) on stdin/stdout, for an AI app to start: `claude mcp add foldrun -- foldrun mcp`, `codex mcp add foldrun -- foldrun mcp`. Each line is one JSON-RPC message, forwarded to the platform's `POST /v1/mcp` with this machine's sign-in (`--profile`, `--url`, `--token` as for any platform command); stdout carries nothing but protocol. `--read-only` offers only the tools that read. Every flow and agent the sign-in may run is also a tool of its own (`flow__<ws>__<flow>`, `agent__<ws>__<agent>`, with its input schema); `--fixed-tools` leaves them out (`?targets=0`). Typed into a terminal it prints how to connect and exits 2 |
| `foldrun mcp connections` | the apps connected to the account over OAuth: AI apps on `/v1/mcp` (claude.ai and the like) and apps on the REST API with their scopes (FOL-682): the app, where its answers go, whose approval, read only or read and act (an API app's scopes as written), which projects, connected and last used. Everyone's for an admin (`keys:manage`), else your own; `--all` adds the disconnected, `--json` the raw list |
| `foldrun mcp connections <id>` | inspect one connection (`GET /v1/mcp/connections/<id>`): what it signed in to (`/v1/mcp` or the REST API), its scopes and projects, who approved it, the most it acts as (the lower of their role and what its scopes need), where its answers go, its client id, when it connected, was last used and, if so, was disconnected and by what. `--json` the raw answer. Another person's is not found unless you are an admin |
| `foldrun mcp clients add <name>` | register a machine client that signs in to `/v1/mcp` with client credentials (no person approves its tokens): `--role viewer\|editor\|admin`, `--workspaces a,b`, `--write` (else read only), `--token-auth basic\|post\|jwt` with `--jwks-file <path>` for jwt. Prints the client id and secret, the secret once. Listed and ended like any connection |
| `foldrun mcp disconnect <id>` | end one connection: every token it holds stops at once. Your own, or anyone's as an admin. Asks first; `--yes` when there is no terminal |
| `foldrun issues` | the account's [issues](runs#issues): what went wrong, grouped, open until someone resolves it — kind, desk and flow (or the platform cause and every desk it hit), how many times since when, the newest reason and what to do. `--to <workspace>` narrows it, `--all` adds resolved ones (`--status open\|acknowledged\|snoozed\|resolved\|all`), `--json` |
| `foldrun issues show\|ack\|snooze\|resolve\|reopen <id>` | one issue: `show` adds its runs and history; `ack` says you have seen it, `snooze --for 30m\|4h\|1d\|1w` (or `--until <ISO>`, or `--times <n>`: until it happens n more times) hides it for a while, `resolve` closes it until it happens again, `reopen` undoes that. `--note "…"` is kept in its history |
| `foldrun issues doctor <id>` | the run doctor on an issue's newest run, in that run's project — the issue card's **Doctor** button: why (platform, check, work or outside), and the fix as diffs, saved on yes (`--yes`, `--dry-run`, `--json`). A missed schedule has no run and is refused |
| `foldrun approvals` | every gate waiting on a person, anywhere in the account: which project, flow and run, which step and agent, the question, how long it has been waiting and which files under `storage/` the gate previews — and, first, every question an agent is asking mid-step, with its choices. `--to <workspace>` narrows it |
| `foldrun approve <run-id>` | release a waiting gate. Approving is outward — the step behind it publishes, sends or posts — so it prints what it is about to release and asks you to type the run id back, unless `--yes`. `--note "…"` is read by the agent as guidance, `--step <n>` decides one gate of several. `--payload <json\|text\|@file>` releases a step parked on `wait: event` with that body instead, as its event URL would — the trace names you, not "an external event". At a [budget gate](flows#a-runs-budget) it answers the gate (every step it holds): `--raise <usd>` continues with more, without it the run continues once |
| `foldrun reject <run-id>` | refuse one, failing the step and the run with it. At a budget gate it stops the run there, the held steps skipped. `--note` is the reason, and it goes on the trace. `--event-wait` rejects a step parked on `wait: event` instead — the event box's **Reject**: it stops waiting, the step fails and the run ends (`POST …/approve` `{ decision: "reject", step }`, one call per step) |
| `foldrun stop <run-id>` | kill a run in flight: the queued job is dropped and the sandbox the current step is spending in is destroyed. It prints which step is running and what has been spent, then asks you to type the run id back unless `--yes`. Finished steps keep their results, and costs already incurred stay on the bill. A run that has already finished is said so, not stopped. With no run id and a filter — `--status running,queued`, `--since 2h`, `--until 1h` (started before then: a span ago, or a date), `--flow <name>` — it stops every run that matches (`POST …/runs/bulk`), in `--to <workspace>` or across the account: it lists what matches first, asks, and then stops exactly the runs it listed, so one that starts in between is not swept up. `--dry-run` lists and touches nothing. The route refuses more than 100 at once. Several run ids (`stop <id> <id>…`) are the runs list's selection: each id's project is found as for one, then it lists them, asks once and stops them through the same route (`{ runIds }`, 100 a call) |
| `foldrun answer <run-id> "…"` | answer the question an agent is asking mid-step (`tools: [ask]`). `--option <n>` picks one of the choices it offered; `--question <id>` one of several. The agent is waiting in its sandbox and carries on at once. `foldrun approvals` lists what is being asked |
| `foldrun message <run-id> "…"` | say something to a running agent. It reaches the model after its next tool call, as context — it changes none of the step's tools. `--step <n>` picks one when a parallel group has several running. Platform only |
| `foldrun sessions` | the project's conversations on the platform, the most recently used first: each one's id, how many turns became runs, its last agent, status and summary (`--limit` up to 200, `--to`, `--json`). `foldrun code --context <id>` carries one on. A conversation worked only on this computer makes no run and is not listed — `foldrun sessions search` finds those |
| `foldrun sessions send <conversation> "…"` | message another conversation of the project — a `foldrun code` session's id, as its session line shows (or the start of one, or the name it was given). `foldrun sessions` lists those too, marked "this computer". `claude:<id start>` or `codex:<id start>` (6 or more characters; `foldrun sessions` lists the ones kept on this computer from the last 3 days) asks about a Claude Code or Codex session: the plan's model answers from the end of its transcript, through your foldrun sign-in and paid by the plan; with `--ask`, nothing is written to the session, which does not see it. By default a `claude:<id>` message is left for the live session: `foldrun sessions hook install` (once) adds a Claude Code `UserPromptSubmit` hook, `foldrun sessions hook claude`, which hands the session what waits with its next prompt, framed as information; no model call is made to deliver it. `--ask` answers now from the transcript instead. Codex has no hook, so only `--ask` works for it. It waits until that session's person includes it in a turn; it never reaches a running step (that is `foldrun message`). `--from <conversation>` names the sender's own, `--to`, `--json`. See [session messages](runs#session-messages) |
| `foldrun sessions messages <conversation> [--waiting \| --take \| --sent \| --with <other>]` | what a conversation was sent, oldest first (`--sent` what it sent; `--with` the thread with another conversation, both ways): who, from which session, whether a turn used it — a run's, or a turn on a computer, which holds the ones you said yes to and marks them used once the model read the turn (one that never reached the model gives them back) (`--waiting` only those not yet in a turn; `--take` prints what waits and takes it, so the next look shows only new ones (`--take --wait [90s|5m|1h]` waits for the first one, 10 minutes unless said) — the inbox of a coding agent that is not koder, settled only once the words are out, so a broken pipe leaves them waiting; `--to`, `--json`) |
| `foldrun sessions search <words>` | `/resume find` from the shell, over every folder: the lines of the `foldrun code` conversations kept on this computer that hold every word (messages, replies, tool calls and their output), grouped by conversation with its name, project, folder and the command that opens it again. `--here` keeps to the folder you are in; `--json` gives `hits` (`session`, `name`, `workspace`, `dir`, `turn`, `who`, `line`). It reads this computer alone: no sign-in, and cloud conversations are not searched |
| `foldrun sessions share <email>` | let a person into this project's shared session (one coding agent that editors take turns with): someone not in the account is invited as an editor of this project (mailed), a member without the project is given it, a member who has it is told so; then the one line to send them, `foldrun sessions join <account>/<project>`. Needs an admin's sign-in to invite; otherwise it says who can. `--to`, `--json`. See [the shared session](runs#the-shared-session) |
| `foldrun sessions join <account>/<project>` | the line `share` printed: takes the invite waiting for you to that account (if any) and shows the shared session (in koder, opens it). Signed in to another account, it says to `foldrun login` and pick that one first |
| `foldrun sessions shared [send "…" \| watch \| pull [dir] \| publish [dir] \| stop [<turn>]]` | the project's shared session. Alone: the history every member sees — who asked what, what the agent answered, the revision the code is at, and who is running a turn now (`--limit`, `--json`). `send` takes a turn (an editor; quotes around the text are dropped), adds the project's `coder` agent first if it has none (asked), and follows it live — the agent's words and tool lines, then one end line — until it ends: exit 0 when done, 1 otherwise (`--no-wait` leaves it running, `--json` prints the turn, `--timeout <s>`). Sent while another turn runs, it waits for that one (`waits for Ana's turn`) and starts by itself. `watch` follows the session live in a terminal until Ctrl-C. On a platform without the live stream, `send` reads the history every 4 s. The turn runs in the cloud, in its own sandbox, on the shared code; with no secret of anyone's; paid by the project's account. `pull` writes the shared code into a folder (default `<project>-shared`; a folder outside a git repository is `git init`ed) and remembers the revision; `publish` sends that folder back as the next revision, refused when the code moved since the pull (`--base <n>` names the revision yourself, `--note`). `stop` stops the running turn (its starter or an admin); `stop <turn>` takes back a waiting turn |
| `foldrun secrets set NAME` | store a secret — also `ls`, `rm`, and `status` (OAuth grant health). `rm` of an oauth2 secret also revokes its grant at the provider when it has a revocation URL, and says if that failed. `--site <domain>` (repeatable, or `a,b`) binds it as it is stored. `--account --workspaces a,b` stores an account secret limited to those projects in the same write, so it is never open in between; `--account --none` to no project yet (`secrets workspaces` changes it later). The account's `RESEND_API_KEY` and `EMAIL_FROM` (the sender of everyone's reset mail) are refused from the CLI: the owner sets them signed in, in Settings → Secrets |
| `foldrun secrets ls` | the secrets in scope — where each is set, shadowed or not, its sites and the projects an account secret is limited to — and, on the platform, whether the far end still takes it: accepted by its host on a date, refused (with the status, how many times running and when it last worked), the host's own failure ("its end, not the key"), or not used yet, as Settings → Secrets → Connections shows it. `--json` prints the document (`GET /v1/secrets`) |
| `foldrun secrets rm NAME` | delete one (asks; `--yes` on a pipe). An oauth2 secret's grant is revoked at the provider. When an account secret leaves the OAuth client saved under its name unused, the CLI says so with the command that removes it (`secrets clients rm <name>`) — the dashboard deletes it with the secret; `--with-client` does that here too, after asking. A client another connection still uses is never touched |
| `foldrun secrets sites NAME [site…]` | bind a secret to the sites it is for: the egress proxy fills it in requests to those sites alone, and it never enters a sandbox ([bound to sites](secrets#bound-to-sites)). No sites prints what it is bound to; `--clear` unbinds. On the platform, or this machine's vault with `--local` |
| `foldrun secrets workspaces NAME [workspace…]` | limit an account secret to those workspaces: every other one finds it not set (`PATCH /v1/secrets { name, workspaces }`). `--all` opens it to every project again, `--none` to no project; no names prints which may use it. An admin over every project; it applies to runs that start after it |
| `foldrun secrets set NAME --kind <k>` | the other shapes the Connections form stores: `file` (`--file <path>`), `ssh` (`--host`, `--user`, `--port`, `--key-file <path>` or a prompted password), `api` (`--base-url`, `--header "Name: value"` repeatable, or `--basic-user <u>` with the password prompted or `--basic-password`), `service-account` (`--file <key.json>`, `--scopes`, `--subject <user>` to act as a user where the provider allows it), `client-cert` (`--cert-file`, `--key-file`, `--passphrase`, `--export` to put it in the sandbox as files too; bind it with `--site <host>` as it is stored, or later with `secrets sites`). `--site` binds any kind as it is stored, `identity` (`--audience`: keyless cloud access — nothing secret is stored), `m2m` (a client-credentials app: `--token-url`, `--client-id`, `--scopes`, the secret prompted, `--token-auth basic` for a provider that takes the secret only as HTTP Basic), `token-exchange` (RFC 8693: `--token-url`, `--client-id`, `--subject-secret <NAME>` whose token is traded, and `--audience`, `--scopes`, `--requested-token-type` to narrow it). On the platform, or this machine's vault with `--local` |
| `foldrun secrets clients` | the OAuth clients saved on the platform — what a consent runs from without typing the client again; the client secret is never shown. `clients add <name> --authorize-url … --token-url … --client-id … --scopes …` saves one (secret prompted), with `--authorize-param name=value` for anything else the provider's authorize URL takes and `--token-auth basic` for a provider that takes the secret only as HTTP Basic, `clients rm <name>` removes it |
| `foldrun connect NAME` | OAuth sign-in from the terminal, stored as an auto-refreshing secret — `--authorize-url` and `--token-url` from the provider's OAuth docs, `--authorize-param name=value` for its extras; PKCE is on (`--no-pkce` only for an app with a secret whose provider refuses it), and an app with no client secret is a public app; `--token-auth basic` sends the secret as HTTP Basic, for providers that refuse it in the form body; reconnecting a secret whose client is saved asks for nothing (`--new-client` to enter one) |
| `foldrun connect NAME --client <saved>` | the Connections page's **Connect**: a consent from a client saved on the platform (`--scopes "<a b>"` asks for this connection's own scopes instead of the client's default; the connection keeps them). It opens a page in the dashboard where you, signed in, accept the connection before the provider is asked, returning to the platform's own callback, which stores the grant as NAME (`--to <workspace>` for a project's). Opens the browser (`--no-browser` prints the address) and waits for it to land |
| `foldrun connect NAME --mcp <url>` | an MCP server that signs in with OAuth, from its URL alone: the platform finds its sign-in (RFC 9728), registers foldrun there (client ID metadata document or RFC 7591), saves the app as `mcp-<host>` (with the path, when there is one) with the server as its resource (RFC 8707), then the consent runs as `--client` runs it (`--to <workspace>`, `--no-browser`; `--scopes` is registered and asked for alike). The secret is bound to the server's host. The server must send `iss` (RFC 9207). `--client-id` (a public client) when the server lets no app register itself; `--client-secret` is refused here (save a confidential app by hand). Then `Authorization: Bearer ${NAME}` in the server's `headers:` |
| `foldrun deploy [dir]` | push this account into an installation — every project and the shared library. `foldrun deploy <workspace>` pushes one. Never removes a project the platform has and the folder does not. It first prints where it is going and as whom (`deploying to <url> as <profile> (<email>)`); a deploy that would delete files the folder no longer has lists them and asks — what runs wrote (`storage/`, `state/`, the trigger log) is never deleted, so never listed. The confirmed list goes with the deploy; if the platform would now remove anything else it refuses and the CLI asks again. With no terminal (a script, a CI job, a coding agent) it refuses unless `--yes`. A deploy that only adds or changes files asks nothing |
| `foldrun help <command>` | that command's usage and options. `foldrun <command> --help` and `-h` print the same and never run the command |
| `foldrun pull [workspace]` | bring the platform's account down into this folder — refuses to overwrite a locally edited file, and names every one it would have taken (`--force` takes them) |
| `foldrun export [workspace]` | a deployed project as a `.zip` — agents, flows, tools, skills, scripts, evals, knowledge; never memory, state, storage or a secret's value. `--flow <name>` exports that flow with every flow and agent it runs and the tools, skills and scripts they grant; `--agent <name>` that agent and what it grants. Written under the name the platform gives it (`<ws>.zip`, `<ws>-flow-<name>.zip`); `--file <path>` (`-` for stdout), `--force` to replace (`GET …/export`) |
| `foldrun import <file.zip>` | take a package in: first shows what it adds, what is identical, what it would replace and what it still needs (secrets, tools, skills, scripts, agents, flows), then asks. Never deletes; replacing a file needs `--overwrite`. `--to <workspace>` (a name that does not exist makes it, from a project package), `--dry-run` previews only (`--json` for the plan), `--yes` with no terminal (`POST …/import`) |
| `foldrun snapshot push [dir]` | send a folder for an agent on foldrun to work on (a snapshot). What goes is what git would commit — tracked files and untracked ones `.gitignore` does not exclude, as they are on disk; links and submodules are left out and named. A secret in any file stops it before anything leaves the machine (remove it, or leave the file out with `.gitignore`); the platform checks again. Answers the snapshot id, kept 7 days from the last send and while a run uses it. `--to <workspace>`, `--dry-run` packs and checks only, `--out <file.tar.gz>` keeps the archive (`--force` over a file that is there), `--json` (`POST …/snapshots`) |
| `foldrun code [dir] --local` → `cloud_jobs` | on this computer, the agent may start **cloud jobs**, many in one call (up to 16 a call; the account's compute pool decides how many run at once, and the rest wait their turn). With the folder (the default) each runs on a copy of the folder sent as a snapshot, and its patch comes back; without it (`folder: false`) each task runs as one of the project's agents with its own tools and only its answer comes back. The call answers at once and the turn goes on; each job's result reaches the agent as it finishes. Starting is not asked unless `/permissions cloud ask`; a copy of the folder is shown before it goes (`send it?`), and each patch is asked (git's stat, d for the diff) before `git apply`. Ctrl-C tells the runs to stop. `/where local` takes the tool away. See [Cloud jobs, from this computer](#cloud-jobs-from-this-computer). A job the agent loses sight of (the platform does not answer for 30 minutes, or refuses the sign-in, or the run is gone) is never stopped by it: it is reported as `unknown` — it may still be running — with `foldrun runs <id> --to <ws>` to look and `foldrun stop <id> --to <ws>` to stop it; slow or failed reads are retried meanwhile. | |
| `foldrun code [dir] --local-only` / `--local` / `--cloud` | answer the start question ahead, one of its three answers: **This computer only** (`--local-only`: the agent sends nothing to the cloud), **This computer, agents in the cloud** (`--local`: the agent may send heavy jobs to the cloud as cloud jobs) or **The cloud** (`--cloud`: each message works on a copy there). `/where` changes it mid-session. On this computer any folder works. Working in the cloud needs git: outside a repository foldrun code offers `git init` when **The cloud** is picked — never in your home folder or a folder that holds repositories of its own — and without it stays on this computer (a script's `--cloud --task` there is refused). With agents in the cloud nothing is asked at the start: a job that would take the folder needs git and says so; one without the folder needs none |
| `koder [dir]` | the short name for `foldrun code`: the same flags and the same session. Installed with `npm i -g foldrun`. `koder --version` says `koder (foldrun code) <version>`; if another program called koder comes first on your PATH, `foldrun doctor` and `/setup check` say so — use `foldrun code`, or put npm's global folder first |
| `foldrun code` debug log | every session writes `~/.local/state/foldrun/koder.log` (`$XDG_STATE_HOME/foldrun/` when set; `FOLDRUN_KODER_LOG=<file>` moves it, `=off` turns it off): one JSON line per event — process start and exit, a crash, a turn's start and end, each model request (its URL without the query, when the answer's headers came, when its body ended), each tool's start and end with the time it took. It holds no message text, tool input or output, or keys. A turn quiet for 30 s (`FOLDRUN_KODER_STALL_MS`) writes a `stall` line every 30 s naming what it waits for: the tools still running, the model requests still open and for how long, the process's open handles and its memory — so a hang says where it is stuck. Kept to 5 MB, then `koder.log.1`. When koder hangs, `tail -n 40 ~/.local/state/foldrun/koder.log` |
| `foldrun code [dir]` | code with an agent that works in a sandbox on the platform, not on this computer — see [Coding in a sandbox](#coding-in-a-sandbox). Each message sends the folder as a snapshot (as `snapshot push` does), runs the agent on it in its own sandbox as a turn of one conversation, prints what it does as it does it (its tool calls and words, and any refusal or failure; the platform's other notes on the step stay on the run page, `--verbose` shows them too), and offers the patch it hands back: `git apply --check`, git's stat, a yes, then `git apply`. Ctrl-C stops the run; a dropped connection is followed again, not the end of the turn. After each turn a session line gives the turns so far, the spend, the model, how many tokens the agent read last turn, the time and the conversation id; `/status` prints it, `/resume new` starts a fresh conversation (and count), `/quit` leaves, `--continue` picks up the folder's last conversation; `/help` lists the rest ([in the session](#in-the-session)). `/sessions send <conversation> <text>` messages another session; before each turn, messages other sessions sent this one are shown and you are asked whether to include them — only `y` does (with `--task` or `-p`, only `--include-messages` includes them — `--yes` does not; a script's turn on this computer that included them may answer their senders, and only them, with `session_send`); those that do not fit in one turn wait for the next, and `/sessions read` shows what waits. `--to <workspace>` (a project that does not exist is made, blank with its `coder` agent, after a yes), `--agent <name>` (default `coder`, added to the project on first use after a yes), `--task "…"` one turn and exit (for scripts), `--yes` sends the folder and applies without asking (required with no terminal), `--test`, `--context <id>`, `--verbose` |
| `foldrun status [workspace]` | per workspace: what is added, changed and only-on-the-platform, plus which files moved there since your last deploy from here. Reads only |
| `foldrun status --platform` | is the platform up: overall, each component (dashboard and API, run workers, scheduler, model providers, email, storage) and any incident or maintenance the operator posted, with its latest update. Reads the open `/v1/status` — no key needed; the signed-in platform, `--url` / `FOLDRUN_URL`, or the default, dash.foldrun.io. `--json` prints the answer as is. Exits 1, saying *status unavailable — the platform may be down*, when it does not answer. Plain `foldrun status` opens with the same one-line verdict |
| `foldrun status --platform --history` | what the status page draws as bars: each component's uptime over the window and a mark per day — up, degraded or maintenance, an outage, or no samples — then the incidents and maintenance in it, from the open `GET /v1/status/history?days=<n>`. `--days 1-90` (default 90), `--json` |
| `foldrun workspaces` | what exists here, what exists on the platform, which are both — also `new <name>`, and `rm <name>` (locally; `--platform --yes` deletes it there). `--json`: `{ platform, workspaces: [{ name, here, platform }], error? }`, exit 1 when the platform could not be read |
| `foldrun workspaces show <name>` | what is deployed in one project (`GET /v1/workspaces/<name>`): its agents with model and description, its flows and how each fires, and its files counted by top-level folder. `--json` for the document |
| `foldrun workspaces new <name> --platform` | the dashboard's **Create project**: blank — an `AGENTS.md` and nothing to delete (`POST /v1/workspaces { name, template: true }`) — or `--starter` for the example researcher, writer and publish flow (`{ name, starter: true }`). The plan's project count applies. Without `--platform` it makes the folder here, as `foldrun new` does |
| `foldrun workspaces demo` | **Try the demo pipeline**: makes the `demo-pipeline` project on the platform — a four-step flow with a parallel pair, an approval gate and a pretend CRM tool (`POST /v1/workspaces { demo: true }`) |
| `foldrun workspaces use <name>` | the project your commands use when they name none: no `--to`, and you are not standing in a project folder. Checked on the platform first (`GET /v1/workspaces/<name>`) and kept on this sign-in (one account on one platform; never with `--token` or `FOLDRUN_TOKEN`). `--to` and a project folder always win over it, and a command that uses it says `project <name>` on stderr. No name shows it, `--clear` forgets it, `--json` |
| `foldrun library` | the account's shared library on the platform, as the Library page shows it: `ls [skills\|tools\|hooks\|scripts\|knowledge\|memory]`, `cat <kind>/<path>`, `put <kind>/<path>` (from `--file`, else stdin), `new <kind>/<name>` (the Library page's New, `POST /v1/library/<kind> { name, template, language }`: the platform's template — `--template` a transport or a gallery entry, `--language` for a script tool), `rm <kind>/<path>` (asks). `deploy` still pushes the whole of it |
| `foldrun find <words>` | the dashboard's ⌘K search: projects, agents, flows, tools, skills, knowledge, memory and runs across the account, ranked the same way (`GET /v1/account/search`; `--json`) |
| `foldrun invoke <flow>` | start a flow on a running platform — `--watch` follows its trace here; `--test` makes it a [test run](runs#test-runs) `--once <key>` sends the key as the run's idempotency key, so a CI step that retries after a dropped response is answered with the run it already started instead of paying for a second. `--tag <t>`, repeatable, labels the run (the API's `tags`). `--inputs <name>` sends a saved input set as the task — a case of `evals/<flow>-inputs.md` or of an eval that runs the flow, as the platform has it (see [Run with saved inputs](flows#run-with-saved-inputs)). `foldrun flow run <flow>` is the same command |
| `foldrun source <verb>` | one project file on a platform: `ls [dir]`, `cat <path>`, `put <path>` (from `--file`, else stdin; `--message` goes on the revision), `new <kind> <name>`, `mv <from> <to>`, `rm <path>` — the editor's own door, so every write is a revision. `new` is the dashboard's New button for any document (`POST …/assets { kind, name, agent?, template?, language? }`): `tools`, `knowledge`, `memory`, `skills`, `scripts` (and `agents`, `flows`, `evals`), the template written by the platform; `--agent <name>` puts a knowledge, memory, skill or script document inside that agent. For a whole tree, `deploy` |
| `foldrun source put <path> --check` | the dashboard editor's checked save (`PUT …/source { check: true }`): a file a deploy would refuse is refused — HTTP 422, the issues printed with their rule ids, exit 1, nothing written; a save that passes prints its warnings. Without `--check` a save is written as before (the editor's **Save anyway**). `--empty` writes an empty file on purpose, as the file tree's **+ Add file** does; an empty input without it is refused, since that is nearly always a pipe that broke |
| `foldrun source share <path>` | the dashboard's **Move to shared** (`POST /v1/workspaces/<ws>/source/share`): a skill, tool, script, knowledge or memory file into the account library and out of the project, moved by the platform in one call. A skill or folder tool (`skills/x/SKILL.md`, `tools/x/tool.md`, or the folder) moves whole, subfolders in place. It lists what would move first (the platform's dry run), asks (`--yes` with no terminal), then moves. A folder holding a file the library cannot hold (an image, a binary) is refused and nothing moves; a library file of the same path is refused unless `--overwrite`; `--dry-run` stops after the list; `--json` prints the answer. A hook is refused — `hook add --library` makes a shared one. `--to <workspace>`; the library is every project's, so it needs an account-wide sign-in |
| `foldrun open [page]` | the dashboard for this project, in the browser (`runs`, `agents`, `graph`, `repo`…) |
| `foldrun login` | sign this machine in from the browser — no key to copy. Type the code it shows on the page and approve within five minutes. On a platform with an API address of its own (`/v1/version` `urls.api`, e.g. `api.foldrun.io`) the machine's calls go there once the new key answers there as the same account; the dashboard's address is kept for the pages the CLI opens and the routes that stay on the dashboard (`foldrun me name` / `timezone`, `connect`). `foldrun whoami` shows both. Start at either address |
| `foldrun login <site> --url <address>` | a browser window to sign in to a site by hand; the session is stored for an agent |
| `foldrun logout` | forget this machine's key, and revoke it if `login` made it |
| `foldrun whoami` | who you are on the platform: account, role, which projects |
| `foldrun signup status` | can a stranger sign up on the platform, and how: **free** sign-up (an account without paying) open or closed, **paid** sign-up (choosing a plan — foldrun's hosted platform only, in effect only while payments are ready) open or closed, and while paid is open the plans it sells. Reads the open `GET /v1/signup` — what foldrun.io's sign-up buttons read — and never sends a key, whatever `--url` names; the signed-in platform, `--url` / `FOLDRUN_URL`, or the default, dash.foldrun.io. `--json` prints the answer as is. Exits 1 when the platform does not answer or answers another shape. What each switch is SET to, and why paid is not in effect, is the operator console's |
| `foldrun team` | who is in the account (`GET /v1/team`): each member's email, role (the owner marked), the projects they may open — a scoped key sees only the ones it shares — and when they joined. `--json` |
| `foldrun team invite [email]` | invite someone (`POST /v1/team`): `--role viewer\|editor\|admin` (default editor), `--workspaces a,b` or `--all` (omitted: every project, unless you are scoped — then name them), `--no-send` to mail nothing. Without an address the link works for whoever has it. Prints the link once: it works one time, for seven days, and is shown only to you. `--json`. Like every `team` write, it is a person's: it works from your own `foldrun login` on this machine, never from a key made by hand, and it acts at the lower of that sign-in's role and yours now — an owner's sign-in here is an admin, so inviting, changing or removing an admin stays in Settings → Team |
| `foldrun team role <email\|id> <role>` | change a member's role to viewer, editor or admin (`PATCH /v1/team/members/<id>`); the member by address (any case) or id. Their keys above the new role stop. Nobody changes their own role, and owner is transferred, not set |
| `foldrun team access <email\|id>` | which projects a member may open (`PATCH /v1/team/members/<id>`): `--workspaces a,b`, `--all` or `--none`; never wider than yours. Their keys that reach beyond it stop |
| `foldrun team remove <email\|id>` | remove a member (`DELETE /v1/team/members/<id>`). Asks first; with no terminal it needs `--yes`. Their keys and the invites they made stop with them. Transferring the account stays in Settings → Team (signed in, with your password) |
| `foldrun me` | the person this machine is signed in as (`GET /v1/me`'s `person`): name, address, account, role, timezone. `--json`. A key made by hand is nobody: it says so and exits 1 |
| `foldrun me name <first> [last]` | set your name (`POST /v1/auth/name`); `--clear` for none, so you are shown by your address |
| `foldrun me timezone <zone\|auto>` | the zone you read times in (`POST /v1/auth/timezone`), e.g. `Australia/Sydney`; `auto` goes back to the browser's. Password, email, two-step sign-in and sessions stay in Profile |
| `foldrun team invites` | the account's pending invites (`GET /v1/team/invites`): the address, or "anyone with the link", role, projects, who made it, when it expires, and its id. `--all` adds accepted, declined, revoked and expired ones; `--json`. An admin's (`team:manage`), a key included; a scoped key sees the invites inside its scope |
| `foldrun team invites revoke <id>` | take an invite back (`DELETE /v1/team/invites/<id>`): its link stops working at once. One already revoked or expired says so and changes nothing; one already accepted is refused (remove the member in Settings → Team instead). An admin invite is the owner's to revoke |
| `foldrun team invites resend <id>` | mail a pending invite again (`POST /v1/team/invites/<id>/resend`), to the address it was made for: at most once in ten minutes, and within the day's limit for that address. Your own `foldrun login`, never a key made by hand |
| `foldrun team invites link <id>` | print a pending invite's copy link (`POST /v1/team/invites/<id>/link`), to hand over yourself. Whoever holds it and the invited address can join, once; it does not confirm the address as the mailed link does. Your own `foldrun login`; each copy is audited |
| `foldrun team invites mine` | the invites waiting on you (`GET /v1/me/invites`): the account, the role, who invited you, when it expires, and its id. `--json` |
| `foldrun team invites join <id>` | join the account an invite names (`POST /v1/me/invites/<id>`), with the role and projects it holds. This machine stays signed in to the account it was in; `foldrun login` picks another |
| `foldrun team invites decline <id>` | say no to an invite (`POST /v1/me/invites/<id>`): it stops working and the person who sent it is told |
| `foldrun onboarding` | the account's getting-started steps — the model key (where the account brings its own), project, agent, a run, a run that completes, a secret, a schedule or webhook, a teammate, billing where the plan asks for it, the CLI — each worked out from what is really there, with the next one first and where to do it (`--json`). `--to <workspace>` adds that project's checklist: a flow that ran to the end, a schedule or webhook, an owner, an eval, `notify:` — each with where it is done (`GET /v1/me/onboarding?workspace=`). Hiding the card, a step or a checklist item is per person, from the dashboard |
| `foldrun preferences` | your own settings on the platform — today the theme (`system`, `light`, `dark`), kept with you on every browser; `preferences set theme dark` changes it (`/v1/me/preferences`; a key acts for whoever minted it) |
| `foldrun api spec` | the platform's OpenAPI 3.1 document, from `GET /v1/openapi.json` (no key needed) — to stdout, or `--out <file>`; `--asyncapi` fetches the AsyncAPI 3.0 document of every webhook it sends instead (`GET /v1/asyncapi.json`). Every other command sends `Foldrun-Version` (the API version this CLI was built for), an `Idempotency-Key` on each write (reused on its own retry), and waits out one `429` for `Retry-After` before saying so. See [Using the API](api-usage) |
| `foldrun api version` | Settings → API keys → API: the API version this account's requests get when they send no `Foldrun-Version`, whether it is pinned, every version still served, the rate limits, and the last 30 days: requests by version, and any deprecated route the account still calls — by which key or person, and when it stops answering. `api version pin <YYYY-MM-DD>` pins it, `unpin` goes back to current (`PATCH /v1/account/api`; an admin's) |
| `foldrun changelog` | What's new: first the API — its current version, the breaking changes each dated version brought, and the routes deprecated with their sunset dates — then the platform's release notes, newest first — features, fixes, docs — and which release this install runs (`GET /v1/changelog`; `--limit <n>` up to 50, `--json`) |
| `foldrun version` | this CLI's version, its `@foldrun/core`'s, and — when a platform is known (`--url`, `--profile`, `FOLDRUN_URL` or where you signed in) — that platform's: version, release time, API version, each component's commit and the browsers its runner image has (with versions where known: `chrome 154.0.8037.58`), from `GET /v1/version` (sent with your key; signed out, a platform names only its version and API date). Warns when the platform was released with a newer CLI than this one. An unreachable platform is a dim line, not a failure. `--json` prints `{ cli, core, platform }`. `foldrun --version` (or `-v`) prints only the CLI's version, offline. See [Versions and releases](versions) |
| `foldrun update` | install a newer `foldrun` release now, a new major included, and say `foldrun updated 27.1.0 → 27.2.0`; your next command runs it. It never moves back to an older one. `--check` only asks (and says whether auto-update is on); `--auto on|off` turns the daily update on or off for this computer — kept in foldrun's config folder (`update.json`), so `foldrun code`'s `/update auto` is the same switch. Only the copy `npm i -g` installed is updated: an `npx` cache, a git checkout or a project's own copy is not. Without it, a command run in a terminal (not help or the version flags) looks in the background when the last look was over a day ago, installs a newer minor or patch beside the running copy and only announces a new major; `foldrun update --auto off` or `FOLDRUN_NO_AUTO_UPDATE=1` stops that. See [Versions and releases](versions#the-cli-keeps-itself-current) |
| `foldrun doctor` | check the road to the platform, one line each: Node (22 or newer), the CLI and core versions, where its files are kept (`~/.foldrun`, `FOLDRUN_HOME` or the XDG folders), which of `FOLDRUN_URL`, `FOLDRUN_TOKEN`, `FOLDRUN_TIMEOUT`, `HTTPS_PROXY` are set (never their values), which model credential a local run would use (by its variable, never its value), the account it would act as, DNS for the platform's host, a timed `GET /v1/healthz`, and the road test: with no credential, a 1 KiB and a 64 KiB download and a 64 KiB upload of `/v1/network/bytes` at the platform's address and at each other address its `/v1/version` names for you, each with a timeout, saying how far each got (phase, bytes, time). When the small one passes and a big one stalls at one address while another completes, it says the road is consistent with Iran's filter. A notice the platform's operator set for you is shown too (also in `foldrun whoami`). What on this computer is in the way is named with its fix: a proxy variable pointing at a local proxy that is not answering (a VPN app turned off), `NODE_TLS_REJECT_UNAUTHORIZED=0`, `ANTHROPIC_*` set in the shell, a clock more than 5 minutes off the server's, and for a failed call its cause (refused, DNS, no route, frozen or cut on the way, HTTPS intercepted by an antivirus, VPN or company proxy, a proxy asking for a password, the gateway's 401–5xx). The first thing to run when a command cannot reach the platform |
| `foldrun home` | where foldrun keeps its files on this computer, and which layout is in use (`--json`). One folder, `~/.foldrun`, unless `FOLDRUN_HOME` names another. When `XDG_CONFIG_HOME`, `XDG_STATE_HOME` or `XDG_CACHE_HOME` is set (to an absolute path) and there is no `~/.foldrun`, the XDG folders are used and `~/.foldrun` is never made: **config** `$XDG_CONFIG_HOME/foldrun` (what you write: `mcp.json`, `agents/`, `code-prefs.json`), **state** `$XDG_STATE_HOME/foldrun` (what foldrun keeps: the sign-in and keys, sessions, history, conversations, checkpoints, approvals, the browser's profile), **cache** `$XDG_CACHE_HOME/foldrun` (what can be fetched again: the gallery, the version check, staged updates). A variable that is not set takes the standard's default (`~/.config`, `~/.local/state`, `~/.cache`). The keys are in the state folder, not config, because a config folder is what people keep in a dotfiles repository. An existing `~/.foldrun` keeps being used as it is, whatever XDG says |
| `foldrun home migrate` | move an existing `~/.foldrun` into the XDG folders. It lists what goes where and asks first (`--yes` answers; with no terminal and no `--yes` it refuses). Nothing is overwritten: a name already at the other end stops the move before it starts. Modes are kept (files 0600, folders 0700), never loosened, and an XDG `foldrun` folder that is already there and more open than `~/.foldrun` is refused (`chmod 700` it first). A link that would point somewhere else once moved is refused too, and so is a `~/.foldrun` that also holds a project's own store (a home folder that is itself a project). Everything is copied into place first and `~/.foldrun` is set aside in one step, then checked: a move that stops part-way, or a folder written to meanwhile, is put back. Close other foldrun sessions first; a CLI that an older installed one handed over to says to update the installed one first (`npm i -g foldrun@latest`) |
| `foldrun storage <verb>` | what a project PRODUCED, as opposed to what you wrote — `source` is the other half. `ls [prefix]` lists every file with its size, when it was written, how long ago and which run wrote it (`run:<id>`, `user:<email>` for an upload, `api-key` for a key), newest first, plus what the store holds against its quota. `cat <path>` prints a text file and refuses one that is not text; `cat <path> --preview` asks the platform to read it instead and prints what is in it — a PDF or Word document as paragraphs, a spreadsheet or CSV as a table, a deck as slides, an archive as its listing. `get <path>` downloads it beside you — `--file <path>` names somewhere else, `--force` overwrites. `put <file|folder>...` uploads any files, of any type, into storage under their own names, walking folders whole (`.git`, `node_modules` and `.DS_Store` are skipped); `--into <folder/>` puts them under a folder, `--as <path>` renames a single file, and large files go straight to the bucket by a presigned URL, so size is not capped by the platform's request limit; `rm <path>` removes one. `share <path>` mints a public link to one produced file (7 days; `--ttl <days>`, `--forever`) and prints the URL; `shares` lists the live links (`--all` includes expired and revoked); `unshare <token|id>` revokes one — the link answers 404 from then on and the token is never reused. Only an admin, or the person who made a link, sees its token; anyone else sees the link with its token masked and an id (`sh_…`) to unshare it by. `--to <workspace>` from anywhere; inside a project folder it is already known. `ls --all` lists every project's storage, as the account's Storage page: a block per project with its files, size and quota, the busiest first, then the empty ones by name (`[prefix]` narrows each; `--json` is `{ workspaces: [...] }`, one storage document per project; a project that could not be read is a non-zero exit) |
| `foldrun storage text <path>` | a file already in a project's storage, as text: `POST /v1/workspaces/<ws>/storage/extract` with `{ path, lang, ocr, engine, wait, write }`. Prints the text, and the platform writes it beside the file as `<path>.txt` (`wrote <path>.txt` on stderr) unless `--no-write`. The same `--lang`, `--ocr`, `--engine`, `--wait` and `--json` as `foldrun text`, and the same polling when it answers 202. `--to <workspace>` or `--workspace <name>` from anywhere; inside a project folder it is already known |
| `foldrun text <file>` | a file on this machine as text, read by the platform ([Files to text](extract)): it uploads the bytes to `POST /v1/extract` and prints what the platform read — a photo, scan or PDF (OCR in Persian and English), a Word, sheet or slide file, or a recording (speech to text). `--lang fa\|en\|auto` (default auto), `--ocr auto\|always\|never` (auto reads page images only where a page has no text layer), `--engine docling` picks the parser, `--wait <s>` is how long the platform may hold the request before answering with a job (`30`, `30s`, `2m`). A long job answers 202 and is polled at `GET /v1/extract/<id>` every 2 s (or as Retry-After says) with one progress line on stderr until it is done or failed. The text goes to stdout; `--out <path>` (or `-o <path>`) writes it to a file instead (refused when the file exists; `--force` overwrites); `--json` prints the whole result — `sha256`, `kind`, `format`, `text`, `pages`, `ocrPages`, `seconds`, `language`, `engine`, `truncated`, `warnings`, `cached`, `ms`. Files over 10 MB go into storage first (`foldrun storage put`, then `foldrun storage text`). Warnings go to stderr; a refused or failed job prints the platform's reason and exits 1 |
| `foldrun runtimes` | the environments a deployed project's agents need — each distinct `runtime:` (an agent's own merged with its tools'), the packages in it, which agents use it, and whether the platform has built it: ready, building, or failed with the installer's own error. `foldrun deploy` prints the same thing after a deploy and waits up to two minutes for builds in progress (`--no-runtimes` skips the wait); this asks again later, and `--wait` holds on while any is building. Exits 1 when one has failed. `--to <workspace>` from anywhere |
| `foldrun schedule` | every flow in the account whose `trigger:` is a clock: project, flow, the cron line, its timezone, how many steps, whether the scheduler can parse it, and the next three times it fires. The times are the point — `0 5 1-7 * 5` reads as "the first Friday" and fires eight times in twenty-eight days, because day-of-month and day-of-week are OR'd. Exits 1 if any line is unparseable, since an invalid schedule errors nowhere and simply never runs. `--to <workspace>` narrows it |
| `foldrun schedule tick` | Settings' **Run scheduler now**: fire whatever is due this minute and print which flows went (`POST /v1/schedule`). They were due anyway; this only makes them go now |
| `foldrun rerun <run-id>` | the same flow again, from a step: `--from <n>` as the flow file numbers them, or `--agent <name>` for the first step that agent runs. `--instruction "…"` tells that step something else this once, without changing the flow file. Earlier steps are recorded as skipped. This is the debug loop from the terminal: fix the file, `deploy`, `rerun --from` the step that failed. `--wait` follows the new run like `invoke --wait`; `--to <workspace>` from anywhere. With no run id and a filter (`--status failed`, `--since 24h`, `--until 2h`, `--flow <name>`) it reruns every match from `--from <n>` (default 1), listing and asking first as a bulk `stop` does; `--dry-run` lists only. Several run ids (`rerun <id> <id>…`) rerun those, from `--from <n>` (default 1) — `--agent` and `--instruction` are for one run |
| `foldrun triggers` | why nothing ran. One row per flow that fired in the window: its trigger, how many fires became runs, when it last ran, and every reason for the difference with a count — a duplicate delivery, a throttled or debounced burst, a fire the platform slept through, an `overlap: skip`, a flow switched off by `disable_after:`. Below it, as the Triggers page: every decision, newest first (when, flow, the outcome in words with the key that decided it, the detail), and the deliveries at the hook and inbox URLs — whether a request arrived and was authentic before any flow rule had a say, with how many were refused, so a bad token shows even when nothing fired. Then each `trigger: websocket` flow's held connection: connected, reconnecting and when it tries next, refused and why (not for sale on this platform, the account cannot pay, a field or secret cannot be filled), messages and runs, the last error. `--limit <n>` of each (default 10). A switched-off flow is a non-zero exit; one successful run clears it. `--since <days>` (default 7), `--to <workspace>`, `--json` for the whole document (`flows`, `events`, `deliveries`, `sockets`) |
| `foldrun observe` | where the account fails, retries and spends: one row per project — runs, failed and what share, steps, cost, and its completion rate against the window before — then the account Observe page's analysis (`GET /v1/observe`): the completion rate and what was charged against the window of the same length before, **why runs went wrong** (the platform's causes first, each with its desks and what the newest said), the **agents to watch** (those that failed or retried) and the **tools to watch** (those that errored), then the recent failures in their own words. 7 days unasked, as the page (until 5 Nov 2026 it was 30). `--to <workspace>` prints that project in full, as its Observe page does, over 30 days unasked: per flow (runs, failed, p50/p95 duration, cost), per agent (failed, retried, skipped, p95, turns, cache hit rate), per tool (calls, errors, p95 latency, result size p50/p95 and how many results were over 10k characters, which agents use it), and start-up — each phase of a step's first seconds, its own share, when it began and when it was done, p50/p95; `services` says **in parallel** where the search and browser pods booted beside the step pod, and `go` how long it was **held** for them. `--since <days>` (or `--days`) picks any window; `--json` for the document — `{ days, account, workspaces }` account-wide (`account` the analysis, `null` from a platform without it), one project's report with `--to` |
| `foldrun usage` | what the account consumed — runs, steps, tokens (with the share the prompt cache served), compute, storage, per project — and what it was charged over `--days <n>` (default 56) from the ledger, per project with the change against the period before. `--json` for both documents |
| `foldrun usage --session [id]` | where one `foldrun code` conversation's spend went, row by row with the totals and the biggest cause — what `/status explain` shows, outside the session and for every terminal that worked in it, from the rows kept on the computer the session ran on. The id is the session's (`/status`, or the last line of `/status explain`); with no id it lists the conversations that have rows, each with its project, folder and eight characters that name it alone — use those where two projects or folders gave a conversation the same id (the one of the folder you are in is taken first). `--json` gives `rows`, `totals` (`billedUsd` for the cloud runs, `estimatedUsd` for this computer), `cause` and `pricesRead` |
| `foldrun usage --limit <n>` | the Usage page's **by flow** and **by agent** tables in the text output: what each flow and each agent was charged over the window, its runs and the change against the period before, most charged first — the first `n` of each (default 10; `0` hides them). `--json` has them all, in `history.byFlow` and `history.byAgent` |
| `foldrun usage --calls` | how your model calls through foldrun went (`GET /v1/account/diagnostics`; the dashboard's **Diagnostics** page; a key with every project): by client and by model, calls, 5xx, rate limited, p50/p95 time, tool calls, replies with several tool calls at once, tool errors. `--days <n>` (1–14, default 7). `--list` lists the newest calls one by one (`/v1/account/diagnostics/calls`), `--parallel <n>` keeps replies with at least *n* tool calls (a client opening a window per step shows here), `--errors` keeps failures and tool errors, `--client <name>`, `--model <id>`, `--limit <n>`; `--json` for the document. In `--list` a call whose reply was cut off at the output limit (stop `max_tokens`) is marked; the totals hold no stop reasons and point to `--list`. Counts and words only, never what was said or done |
| `foldrun usage --calls --trace [on\|off\|forget]` `--minutes <n>` | the opt-in trace (`/v1/account/diagnostics/trace`; the Diagnostics page's **Trace tool calls**), for account admins. `on` keeps for `--minutes` (1–120, default 30) what the model asked your tools to do on each call: the tool and its input, secrets masked, never prompts, replies or results. Alone it prints what was kept; `off` stops it, `forget` stops it and deletes what it kept. It turns itself off and is deleted after a day. |
| `foldrun usage compute` | the cores, GiB and disk the account's running steps may hold together and in one step, at every level — the account, each project with a pool or anything held, each live run with its flow's pool — what each holds now, and the steps **waiting for room**, oldest first, each with its flow, agent, what it needs, how long it has waited, why and which level holds it (`GET /v1/account/usage/compute`). A waiting step has no time limit and starts in turn. It also prints how many of the account's **runs wait for their turn** against its limit: while that many wait, a new run is refused at once (409, `waiting_cap`) rather than lined up, and the CLI says so where you started it. `--json` for the document. Set the levels with `foldrun account set compute …`, `foldrun workspace set compute … --to <ws>` and `foldrun flow compute <flow> …` |
| `foldrun usage meters` | what the period used, meter by meter (the Usage page's **Compute** and **Tokens** tabs; `GET /v1/account/usage?from=&to=`): the wallet's two parts, granted credits (spent first) and bought credits; vCPU, RAM, step disk, storage and network, each with its quantity, rate and credits (storage against the GB your plan includes); search pods, browser pods and warm builds, each with its pod-hours, sessions and the GB it moved; the plan fee as its own line; each step size with the credits an hour it costs; and tokens by provider and model, where a model on your own key shows `0 credits` because your provider bills you. `--since <day>` and `--until <day>` (UTC, `YYYY-MM-DD`) choose the period, default the month so far and at most a year; `--json` prints `period`, `credits`, `tokens`, `compute` and `billed`. A key limited to some projects sees those projects' usage and no credits, plan fee or ledger total |
| `foldrun usage rates` | what each meter costs this account now — vCPU per hour, RAM per GiB-hour, step disk, storage over the plan's allowance, network per GB — in dollars and credits, the account's plan, the subscription sizes on offer with their prices, allowances and storage, what a default step costs an hour, the platform tools' prices (search, browse, docs; extract per page, scanned page and minute of audio or video; `not for sale` where unpriced), and the price list for foldrun's models with the margin (the **Rates** tab; `GET /v1/account/usage/rates`; `--json` prints it whole). Says so when nothing is billed |
| `foldrun usage budget` | the Spend limits page: the account's `budget:` and each project's, what is spent in its window (today, this week or this month, in the account's calendar) and how far into the cap that is — marked past the 80% warning, and at the cap with when new runs start again (`GET /v1/account/usage/budget`). Most spent first; a project with no cap shows its month's spend. `--to <workspace>` for one, `--json` for the document. A key scoped to some projects sees those, not the account's figure. Set a cap with `foldrun account set budget …` or `foldrun workspace set budget 60/day --to <ws>` |
| `foldrun billing` | the account's balance, whether billing is on at all, what the platform is currently waiving, and the recent ledger entries with what each was for — a run names its project, flow and run id; an adjustment carries its own note. `--limit <n>` shows more. `statement [YYYY-MM]` is a month of the ledger (this month by default) — `--csv` for the file an accountant wants, to stdout or `--file <path>`. `wallet` is the burn, the runway and auto top-up; `wallet set auto-top-up --threshold <usd> --amount <usd>` turns it on (a refill of at least the platform's least top-up, $5 by default), `set auto-top-up off` turns it off, `set renew-from-card on|off` is whether the saved card pays what the wallet lacks at a plan renewal (on by default; `billing plans` shows who pays the next one), `set email <address>` is where receipts go. `details` is who invoices are made out to; `details set --name "…" --abn … --address "line1, city, state, postcode, AU" --email …` changes it, merged with what is there. `portal` prints a link to Stripe's billing portal. Changing the wallet, the details, and the portal are the account owner's; anyone else is told so |
| `foldrun billing invoices` | the Invoices tab: the tax invoices from Stripe (the old platform plans' fees) — number, date, amount and currency, status, what it was for, and Stripe's link to it — and every credit purchase with its receipt link, newest first (`GET /v1/billing/invoices`). `--json` for the document. Any member or key with every project; one scoped to some is refused, as the statement is. An install without billing says it has none |
| `foldrun billing wallet clear email` | no address for receipts and low-balance warnings (`PUT /v1/billing/wallet { email: null }`, as the wallet page's emptied field). `wallet set auto-top-up off` keeps the threshold and the refill for the next time it is turned on, as the page's switch does; `wallet` shows them beside off |
| `foldrun billing details set --clear-address` | drops the address from who invoices are made out to, the rest kept; `--clear-email` and `--clear-abn` the same for the email and the ABN (each refused beside its own `--address`/`--email`/`--abn`) |
| `foldrun billing plans` | the foldrun subscription: Starter, Pro and Max with their prices, the one you hold, when it renews or ends, its plan credit (left of the period's credit, spent, when it ends; where the platform sets one) or else how much of its allowance is used this month and this week and when each resets, and extra usage — on or off, its cap and what it has spent this period (`GET /v1/billing/coding-plan`). `foldrun billing` (no verb) leads with the same: plan, allowance, reset, extra usage, cap, spend and the balance |
| `foldrun billing plan starter\|pro\|max` | buy the subscription, or change the live one: up now for the difference, down at the renewal (asks first; `--yes`; `POST /v1/billing/coding-plan`). `plan cancel` stops the renewal and the plan runs to the end of its period, `plan resume` undoes that until then. Needs `billing:manage` |
| `foldrun billing extra-usage on\|off [--limit <usd>\|--no-limit]` | past the plan's allowance (or on a model outside it), carry on from the balance — off by default. With no plan, where the platform offers [pay as you go alone](budgets-and-billing#pay-as-you-go-with-no-plan), the same switch is a wallet-only account's for everything — on by default, its limit a calendar month. `--limit` caps what it may spend in a plan period, `--no-limit` drops the cap; a limit alone leaves the switch as it is (`PATCH /v1/billing/coding-plan`; asks first when it lets the balance be spent). `pay-as-you-go` is the same verb. When work is refused the CLI names the fix by the refusal's code: `subscription_required` → `billing plan pro`, `allowance_used` and `model_not_in_plan` → wait for the reset or `extra-usage on --limit <usd>`, `extra_usage_cap` → raise the limit, `extra_usage_unfunded` → `billing top-up <usd>`, `pay_as_you_go_off` → `billing pay-as-you-go on`, `billing_unreadable` → try again, nothing was charged ([the codes](budgets-and-billing#the-foldrun-subscription)) |
| `foldrun billing top-up <usd>` | the Payment page's top-up: Stripe's checkout page for that amount, opened in the browser (`--no-browser`, or no terminal, prints it). The credit lands when Stripe confirms the payment. `billing card` is the same for saving a card for auto top-up. Both need `billing:manage` |
| `foldrun browser` | a real Google Chrome on this computer for an AI app, driven by the gallery's own browser program ([browser](browser.md)): `setup` (checks Chrome, fetches the program, installs Playwright once at the version it names), `open [url]` (the window, to sign in to sites yourself — sign-ins stay in its own profile, `~/.foldrun/browser/chrome`), `close`, `reset` (removes the profile; asks, `--yes`), `doctor` (what is installed, where the profile is, whether the window is open), `mcp` (the MCP server an app starts: `claude mcp add --scope user foldrun-browser -- foldrun browser mcp`), `window shown\|hidden` (shown, the default: a window you can watch; hidden runs it headless — kept for you). One window for every session: later calls reuse the open Chrome (a page of its own is a tab of it), and it is never closed without asking: leaving koder asks whether to close it when no other session uses it ([one window](browser.md#one-window)) |
| `foldrun gallery` | the tools (`web`, `docs`, `video`) and skills (`modern-website`, `motion-video`, `xlsx`, `docx`, `pptx`, `pdf`, `data-analysis`, `skill-creator`, `mcp-builder`, `webapp-testing`) the platform ships to every account, by shelf, and for each whether this account keeps its own copy and whether that copy still matches; `--json` for a script. `pull` lays the shelf down under `~/.foldrun/gallery/<host>/` for offline runs (`foldrun run` and `foldrun eval` refresh it themselves before each run); `upgrade <name>` replaces the account's copy of a tool or skill with the current gallery version, the old one a revision back. `foldrun check` knows the gallery's names, so a signed-out check warns rather than calling them missing |
| `foldrun identity` | keyless cloud identity: the issuer your cloud must trust and the subject each agent's tokens carry (`GET /v1/identity`); `--to <workspace>` fills the project in, `--json` |
| `foldrun jobs` | the four jobs — governance, guardrail, observability, evaluation — and every `AGENTS.md` field of each, with what is set (`GET /v1/account/jobs`). `--to <workspace>` shows the project's value beside the account's and how the two combine; `--json` the document. `account set <job>.<field>` and `workspace set <job>.<field>` refuse a field that scope cannot set and name the `AGENTS.md` to write it in. See [The four jobs](four-jobs) |
| `foldrun account` | the account's own defaults — the AGENTS.md frontmatter every project under it inherits: `timezone`, `notify`, `budget`, `concurrency`, `deploy_block`, `network_enforce`. `foldrun account set timezone Australia/Sydney`, `set notify email you@example.com` (`--events failed,awaiting-approval,completed`), `set notify url https://…`, `set budget 60/month`, `set concurrency 4`, `set compute vcpu 4 memory 8 disk 40` (GiB; any of them, merged over what is set — the account's own pool, lower than the plan's), `set deploy_block secrets` (`none`, `secrets` or `security` — what the scanner's findings do to a deploy), `set network_enforce on` (every project refuses a site off an agent's `network:` list; `off` reports only), `set owner <email or name>`, `set alerts <threshold> <value>` (merged into what is set; `off` removes one), `set judge model|effort <value>`. Any setting may be named by its job — `set governance.deploy_block secrets`, `set observability.alerts stale_days 30` — and one named under the wrong job is refused with the right one, `pause` (`--reason "…"`, `--stop` to also stop every run going now — asks, or `--yes`) and `resume`: the kill switch, no new run starts in any project while paused, `telemetry` — where each finished run goes as an OpenTelemetry trace: bare shows it, `set <url> --header authorization='${OTEL_TOKEN}'` (repeatable; a value is a vault secret's name; the headers already set are kept, as the dashboard's card keeps them, and `--header name=` drops one), `clear`, `test` (one made-up run, and what the collector answered; exit 1 when not delivered), and `clear <key>` to unset one. `set notify` merges against what is there, because the platform replaces the whole block. `providers` lists the model providers the account's files use and the last daily key check — `--check` asks now, and a dead key is a non-zero exit. `model` is what every step runs on unless a `provider:` block names another — the account's own model key, or foldrun's models: `foldrun account model` shows it (never a key, only its last four; on foldrun's models, the provider, its tier map and today's spend against the daily cap; exit 1 when runs are refused — no key, or foldrun's models refused for the account), `model set <provider> --key <api key>` sets the key — a preset name (anthropic, openrouter, openai, groq, …) or `custom --base-url https://… --format anthropic|openai`, `--key -` reads the key from stdin, and in a terminal it (or no `--key`) asks for it hidden — a pasted key works, `--use` also runs on it from now on in the same request (as `model use own`, which the dashboard's Save does) — and `model remove` removes it (the choice stays); a Claude login token (the account's own claude.ai subscription) may be set as the key too. `model use foldrun --provider <anthropic|openai|gemini|deepseek|moonshot>` runs every step on foldrun's models — the platform's keys, billed in credits at foldrun's price list, hosted only; a provider the platform cannot serve now is refused — and `model use own` goes back to the account's own key, which is kept. `model prices` (`--provider <p>`, `--json`) lists foldrun's price list as the account pays it, USD per million tokens. `export` downloads everything the platform holds about the account — projects, runs, members and the whole ledger — as one JSON file (owner only; `--file <path>`, `--force`). `beta` shows whether the account gets beta features first, and the beta flags as they stand for it; `beta on` joins the beta, `beta off` leaves it (an admin of every project; `--json`). `limits` (`foldrun account limits`) shows what the plan lets the account hold — projects, members, API keys, scheduled flows, the shortest schedule, publishing over A2A, accounts you own, runs, cloud koder sessions and cloud browsers at once, and vCPU and memory at once and in one sandbox (past those at once, work waits) — each plan's figure, the account's own marked, the figure that holds it (`yours`: its plan's, or one the platform's operator set for it), and what is in use (counts only for a caller who sees the whole account; `GET /v1/account/limits`, `--json`); "not set" until the operator switches plan limits on, and more room comes with `foldrun billing plans` ([Plan limits](budgets-and-billing#plan-limits)). Singular — `accounts` below is the list of logins on this machine |
| `foldrun account clear compute <vcpu\|memory\|disk>…` | drops just those figures of the account's own pool and keeps the rest (`{ compute: { diskGiB: null } }`, as the Governance card's emptied field); bare `clear compute` drops all three. `clear notify email` or `clear notify url` drops one channel and keeps the other and the events; the last channel goes with `clear notify`, which turns notify off |
| `foldrun workspace` | one deployed project's own settings (`--to <workspace>`): description, timezone, budget and notify, read from its `AGENTS.md` — unset means the account's. `set timezone <tz>`, `set budget 20/week`, `set compute vcpu 2 memory 4 disk 20` (this project's own pool, inside the account's; any of them), `set notify email <address>` / `set notify url <https://…>` (`--events`; merged with what the file says), `set network_enforce on` (refuse a site off an agent's `network:` list here; `off` or `clear` goes back to the account's), `set owner`, `set alerts <threshold> <value>`, `set judge model|effort <value>`, and `<job>.<field>` as on `account`, `pause` (`--reason`, `--stop`) and `resume` — this project's kill switch, `set description "…"`, `set name <new>` — a rename changes every webhook URL, so it asks first and names the flows whose URLs changed — and `clear <key>`. Singular — `workspaces` is the list |
| `foldrun workspace clear compute <vcpu\|memory\|disk>…` | the same for one project (`--to`): just those figures of its own pool, and `clear notify email\|url` for one channel of its own `notify:`, the other and the events kept |
| `foldrun workspace vocabulary` | what the dashboard's editor completes as you type in a project (`--to`): agents, flows, skills, tools, secrets (names only), scripts, document types and linkable documents (`GET …/vocabulary`; `--json`) |
| `foldrun notify test` | send one test notification to whatever the project's `notify:` resolves to, and print what happened — the provider's own words when it failed ("domain not verified"). Exits 1 when it did not go. `--to <workspace>` |
| `foldrun webhooks deliveries` | the `notify:` webhooks a project sent (or, with `--subscription <id>`, an account subscription's), newest first: event, status (`delivered`, `retrying`, `failed`, `skipped`), attempts, the last answer and the delivery id — and a switched-off endpoint first, with the way back. `--failed` for the ones that gave up, `--status <s>` (`pending` for the ones shown `retrying`), `--event <e>`, `--limit`, `--offset`, `--json`. `--to <workspace>` |
| `foldrun webhooks redeliver <id>` | send one delivery again now, with the same `X-Foldrun-Delivery` id; prints the attempt and exits 1 when it was refused. `--to <workspace>`, or `--subscription <id>` for an account subscription's delivery |
| `foldrun webhooks subscriptions` | the account's webhook subscriptions (admin over every project): each one's id, state, URL, events, projects and secret hint. `add <url> --events a,b [--workspaces a,b] [--description "…"]` makes one and prints its signing secret once; `show <id>`; `set <id>` with `--receiver <url>`, `--events`, `--workspaces a,b` (or `'*'` for every project), `--description`, `--enabled true\|false`, `--rotate-secret` (a new secret, printed once); `test <id>` sends a test event and exits 1 when refused; `rm <id>` deletes it and its log (asks; `--yes`). `--json`. `foldrun webhooks deliveries --subscription <id>` is its log. See [Notifications](notifications#account-webhook-subscriptions) |
| `foldrun notifications` | what mail you get, category by category: `always` for the required ones (security, invites, billing, account), `on`/`off` for the rest, and the projects where run alerts or approvals differ. `--json` |
| `foldrun notifications set <category> on\|off` | turn one category off, or back on — account-wide, or for one project with `--to <workspace>` (`run-alerts`, `approvals`). A required category is refused with the reason |
| `foldrun flags` | the feature flags for this account: each one `on` or `off` and why — `account` (set for this account), `global` (set for every account), `rollout` (a share of accounts, with its percentage) or `default` — and what it does. Read-only: only the platform's operator changes a flag (on foldrun's hosted platform; a self-hosted install runs every flag at its default). `--json` for the API's answer as it came. See [Feature flags](feature-flags.md) |
| `foldrun history [path]` | every change to a deployed project, newest first: revision id, when, who, the message and the files. A path narrows it to one file; `--id <revision>` prints that revision as diffs; `--limit <n>`; `--to <workspace>` |
| `foldrun history restore <path> --id <revision>` | the History drawer's **Restore this version**: the file is rewritten with that revision's text as a new revision, `restored <rev> from history`, so the restore is itself undone the same way. Shows the diff against the file now and asks (`--yes`, `--dry-run`); sent with `ifMatch`, so a file that changed since is refused. A version that does not pass today's checks is still restored, and the errors are printed (`--to`) |
| `foldrun restore <workspace> --to <revision\|time\|age>` | put a project's source back as it was then — `--to` is a revision id (`r-…`, from `foldrun history`), the commit a deploy named, a date/time (the last revision at or before it) or an age (`90m`, `12h`, `3d`, `2w`). Always shows the change first (`--dry-run`: the full diff and nothing else); the restore asks for the project's name typed back (`--yes` with no terminal) and sends the removals it showed, so a file added in between refuses it. A new revision, so it prints the `foldrun restore … --to <from>` that undoes it. Runs, `state/`, storage and secrets are not touched. See [Backups and restore](backups-and-restore.md) |
| `foldrun backups` | how the account is backed up: the schedule, how many are kept, the last snapshot (verified? copied off the server? encrypted?), the snapshots that hold the account, each marked encrypted or not, each project's last change, and earlier restore requests (`--limit`, `--json`). `backups request --what runs\|state\|storage\|everything --at "<when>" [--to <workspace>] [--backup <id>] [--note "…"]` asks the platform team for a restore from a snapshot — recorded and emailed; nothing is restored until they do it. `backups requests` lists every request this account has made, and where each stands (`GET /v1/account/backups/requests`, `--json`) |
| `foldrun accounts` | every account signed in on this machine whose sign-in still works, and which one a bare command acts as. Each is asked once (`GET /v1/me`, in parallel); one whose key is refused (revoked, expired, an account that is gone) or whose platform does not answer is left out and counted in one line — the active one is always shown, marked when it fails. `--all` lists every one with what it answered; `accounts prune` forgets the refused ones on this machine (asks first; `--yes` on a pipe; `--unreachable` also those that did not answer). `foldrun profiles` is the same command |
| `foldrun use <name>` | act as one of them from here on. `foldrun switch <name>` is the same command |
| `foldrun keys ls` | the account's API keys, each with its role and scope, when it was created, when it was last used and from where (a /24 or /48), and when it expires; a key `foldrun login` minted is tagged `CLI sign-in · renews itself` (revoke it to sign that machine out) — also `create <label>` (`--expires 30d\|90d\|365d\|never`), `rotate <id>` and `revoke <id>` (it stops working and stays listed as revoked) |
| `foldrun keys delete <id>` | delete a key (`DELETE /v1/keys/<id>`): a live one is revoked in the same moment, so anything using it stops; a revoked or expired one just leaves `keys ls` and Settings. The audit log keeps the record (`apikey.deleted`). Asks first; `--yes` on a pipe. An admin's |
| `foldrun keys rotate <id>` | a new key with the old one's label, role, projects and deploy scope, printed once; the old key is revoked at once (asks first; `--yes` on a pipe), or keeps working for `--grace 1h` / `24h` while you swap the new one in. A key already rotated is refused (409) and the command names the key that replaced it — rotate that one, also if its secret was lost; `keys ls` shows `rotated → <id>`. The owner is emailed a week before any key expires |
| `foldrun keys set <id> --customer required\|optional` | whether every run the key starts must name an end customer ([end customers](runs#end-customers)); make one that requires it from the start with `foldrun keys create <label> --require-customer`. `PATCH /v1/keys/<id>` |
| `foldrun keys set <id> --media text\|as-is` | `text`: images and PDFs in the key's model calls (`/v1/messages`, a gateway key or an API key with model access) are read into text by foldrun before the call, in the person's turns and in tool results, so no image or document tokens are spent; a block that cannot be read goes as it was, and the answer's `foldrun-media-to-text` header counts both. `as-is`, the default, sends them on. The same words as an agent's `media:` |
| `foldrun keys create <label> --model-access` | one API key for the platform and foldrun's models: its role and projects as any API key (`--role`, `--to`), and it also calls `/v1/messages` (and runs `foldrun code --local` as `FOLDRUN_TOKEN`), paid by your foldrun plan, then your account's own terms (the next plan, or the wallet). Optional limits of its own: `--daily <usd>` a UTC day, `--cap <usd>` in all, `--wallet <usd>` the most bought credits may pay (on an account on its plan only 0 binds your own calls; a positive amount binds calls for end customers). An admin of every project, on the hosted platform; a platform that makes the key without model access has it revoked at once. `keys ls` shows it as `… · models: …`; `keys set <id> --wallet <usd>` changes its budget; rotation keeps its limits and what it has spent. `POST /v1/keys { modelAccess: { dailyUsd, capUsd, walletUsd } }` |
| `foldrun keys create <label> --gateway` | a key for a coding agent (Claude Code, Claude Desktop, any app that takes an Anthropic address and key): it opens the gateway alone, never a platform route. One kind of key, whatever made it (2 Dec 2026): Settings → API keys, this command, `foldrun login` and the setup script all make the same kind, paid by your foldrun plan (your Claude subscription, where the account has one), then your account's own terms (the next plan, or the wallet); a subscriber is never asked for a dollar amount. Same billing, not the same reach: a key from `foldrun login` also keeps your role and projects on the platform, so hand an app a `--gateway` key. Optional limits of its own: `--cap <usd>` in all and `--daily <usd>` a UTC day bind a key that serves end customers (`--require-customer`) and any key of an account not on a plan; a subscriber's own key has none at the gateway. `--wallet <usd>` is the most bought credits may pay (0: the plan only; on a plan a positive amount binds only calls for end customers). `--claude-code` also writes it into Claude Code's settings, with its status line. `--account`, `--login` and `--plan` are deprecated and change nothing. An admin of every project, on the hosted platform. `POST /v1/keys { purpose: "gateway" }` |
| `foldrun keys create <label> --a2a --to <ws> --flows a,b` | a key for an outside agent ([A2A](a2a.md)): it opens `/a2a/<account>/<ws>/…` — the agent card and JSON-RPC endpoint of those flows, each published with `a2a:` (a flow not published when the key is minted is refused: publish first) — and no `/api` route. `--max-tasks <n>` caps the tasks it may have open at once (1–100, default 10); `--expires` as for any key. Printed once; `keys ls` shows it as `A2A · <ws> · <flows>`. `POST /v1/keys { purpose: "a2a", workspace, flows, maxTasks }`, an admin's |
| `foldrun a2a ls --to <ws>` | what a project serves over A2A (`GET /v1/workspaces/<ws>/a2a`): every flow that says `a2a:`, published or not, with its public/private card and its card and endpoint URLs; the project's A2A keys (an admin's view; `null` otherwise); and the newest tasks — state, flow, run, and `A2A · <key label>`; then, under **Secret and code**, every agent that holds a secret and can run code, accepted or not, with the `--accept-risk` line that accepts it. `--json` prints the answer as it came |
| `foldrun a2a publish <flow>` | sets `a2a: { publish: true }` in the flow, keeping the rest of its block: `--name`, `--description`, `--example "…"` (repeatable — the card's examples), `--public-card` (the card is readable without a key; calling never is) or `--private-card`. Checked with core's `a2a:` rules before anything is written; shows the diff, `--dry-run` writes nothing. Without `--to` it edits this folder (`deploy` ships it); `--to <workspace>` sends the flow page's `PATCH …/flows/<flow> { a2a, expect }` — an admin's, the platform refuses an editor — and prints the card URL. A caller also needs an A2A key that names the flow |
| `foldrun a2a unpublish <flow>` | `a2a: publish: false` — no outside agent may call it, whatever keys name it; the rest of `a2a:` stays for the next publish. `--to`, `--dry-run` as for `publish` |
| `foldrun a2a publish <flow> --accept-risk <agent,…>` | `a2a: accept_risk` — the flow's agents an admin accepts holding a secret while they can run code: their answer goes back to the caller, so without it such a flow is not published (`400`, `a2a_secret_code`) and takes no new task ([A2A](a2a.md#secret-and-code-accept_risk)). Name every agent accepted — the list replaces the flow's; `--clear-accept-risk` takes it out. With `--to`, an admin's |
| `foldrun a2a publish <flow> --clear-name` | drops the card's name from `a2a:` (null, as the flow page's emptied field sends); `--clear-description` and `--clear-examples` the same for the description and the examples. Each works on `unpublish` too, and is refused beside its own `--name`/`--description`/`--example` |
| `foldrun a2a card <flow> --to <ws>` | the flow's card URL and JSON-RPC endpoint, then the card itself. A private card is read with an A2A key from `$FOLDRUN_A2A_KEY` (or `--key-env NAME`); without one the URLs are printed and the card is not |
| `foldrun a2a call <card-url> "<text>"` | a small A2A 1.0 client (core's `a2a-client`), to try a published flow or any A2A agent: reads the card (its JSON-RPC interface must be at the card's own origin; redirects are never followed), sends `SendMessage` with the text and `--data <json\|@file>` as a data part (`--context <id>` continues a conversation), prints the task id, then polls `GetTask` until the task ends or `--max-wait <s>` (default 300) runs out — `--no-wait` (or `--return-immediately`, A2A's name for it) returns at once. `--stream` follows it live instead, over `SendStreamingMessage` (server-sent events), saying each change of state as it comes, when the card says `capabilities.streaming` — else it polls, and says so; `--max-wait` lets the stream go (the task goes on), Ctrl-C too. Prints the state and the answer (`--json` the task; with `--stream`, one event per line). Needs a core with the streaming client. The key is an A2A key from `$FOLDRUN_A2A_KEY` or `--key-env NAME`, never this CLI's API key and never a command-line value. Exit 0 when completed or still open, 1 when failed, canceled or rejected |
| `foldrun a2a status <task-id> --card <url>` | `GetTask`: the task as it stands, and its answer once it has one (`--json`). `--stream` follows it until it ends (`SubscribeToTask`; a task that already ended is read with `GetTask`), up to `--max-wait <s>` (default 300). `foldrun a2a cancel <task-id> --card <url>` sends `CancelTask` (asks first; `--yes` on a pipe) — on a foldrun flow that stops its run; exit 0 when it reads canceled. The exit code is the same with or without `--json`: `status` exits 1 for a failed, rejected or canceled task. An agent's text and ids are printed with terminal control characters removed |
| `foldrun audit` | the account's audit log, newest first — sign-ins and refusals, sessions, MFA, keys minted, rotated and revoked, invites and role changes, secrets set and deleted (by name), deploys, project deletes, plan and billing changes, and every time support viewed the account, with the reason. `--since 7d` (default) or a date, `--until`, `--action apikey` (a family or one action), `--actor <email\|key:label\|support:email>`, `--to <workspace>`, `--limit`, `--all` to follow every page, `--json`, `--csv [--file audit.csv]`. The owner's and unscoped admins'. There is no `audit` for support's view-as: that is a person's act in the browser, never a key's |

## Options

| | |
|---|---|
| `--workspace <dir>` | the project folder (default `.`). On `init` it names the first project instead |
| `--flat` | `init`: the single-folder shape — `agents/` and `flows/` at the root, no account around them |
| `--from <template>` | `init`: start from a shipped template, e.g. `templates/hello` |
| `--starter` | `new`, `workspaces new`: include the example researcher, writer and `publish` flow — a new project is otherwise blank |
| `--as <name>` | `agent import`: the name the copy gets in this project (rewrites its `name:`); `storage put`: the path one uploaded file lands at |
| `--transport <k>` | `tool new`: `script` (the default — a folder with its program beside it), `http` or `mcp` |
| `--language <l>` | `tool new`, `source new`, `library new`: the script's language — `javascript`, `python` or `bash` |
| `--task "<text>"` | the instruction for a manual run; `code`: one turn, then exit |
| `--snapshot [dir\|id]` | `agent run`: a folder for the agent to work on — sent first (this folder when bare), or a snapshot id `snapshot push` answered |
| `--apply`, `--dir <folder>` | `report patch`: put the patch into the folder (this one by default) after `git apply --check`, asking first unless `--yes` |
| `--no-task` | `agent run`: start it with no instruction — the agent works from its own prompt alone |
| `--task "<text>"` | `flow inputs save`: the task the saved set holds |
| `--file <path>` | `invoke`, `agent run`: a file handed to the run — repeatable; a storage path, or a local one (`./`, `../`, `/`, `~`) uploaded to `storage/inputs/<upload id>/` first. The first step finds them in `inputs/` ([inputs](runs#inputs)) |
| `--budget <usd\|none>` | `invoke`, `flow run`, `run`: this run's own budget, over the flow's `budget:`. Once the run has spent it, it asks before its next step ([a run's budget](flows#a-runs-budget)); `none` for no budget this run. A local `run` asks at the terminal, and with none stops at the gate. On a platform too old to hold a run's budget, `invoke` starts nothing and says so |
| `--raise <amount>` | `approve`: continue a run at its budget gate with this much more; the budget becomes what was spent (or the budget, if higher) plus it. In credits where the gate shows credits (`$3` for dollars), else USD |
| `--allowed-hosts <a,b>` | `invoke`, `flow run`, `agent run`: hold every step of the run to these hosts — exact names, comma-separated; `none` for no host. It only narrows what each agent's `network:` allows, and is held at the egress proxy ([narrowing a run](network#narrowing-a-run)). The platform's API is asked first; one that does not list `allowedHosts` on that start starts nothing, and a run whose answer does not say it is held is stopped at once and the command fails |
| `--customer <id>` | `invoke`, `agent run`: which of your own users the run is for ([end customers](runs#end-customers)); `runs`: only that customer's runs |
| `--context <id>` | `invoke`, `agent run`, `code`: a turn of that [conversation](runs#conversations) — the first step reads the earlier runs started with the same context (any id you choose, 1–200 printable characters, no spaces); `runs`: only that conversation's runs |
| `--request <id>` | `runs`: the run that request id started — the id koder makes before each cloud start and prints when a start's answer is lost, 8–128 of `A-Za-z0-9._-`; none if the start never reached the platform. It lists, and starts nothing |
| `--test` | `run`, `invoke`, `agent run`, `code`: a test run — every step runs, nothing outward happens, `state/` and `storage/` are left alone, and the run page lists what would have happened. See [Test runs](runs#test-runs) |
| `--fresh` | `run`, `invoke` (`flow run`): every `reuse: true` step runs, looking up no kept answer; what they answer is kept for the next run. See [Reusing an answer](flows#reusing-an-answer) |
| `--follow` | `logs`: keep tailing a live run — locally, or on the platform with `--url` |
| `--ws` | `logs --follow`, `invoke --watch`: follow the run over [the run socket](api#the-run-socket) (`/v1/workspaces/<ws>/socket`, one WebSocket) instead of its server-sent events; it reconnects, reads the run and gives up exactly as the stream does. Needs Node 22.4 or newer; when the platform or a proxy on the way does not open the socket, it says so — follow without `--ws` |
| `--status <s>` | `runs`, and a bulk `stop` or `rerun`: only these statuses, comma-separated — `failed`, `completed`, `awaiting-approval`, `running`, `queued` |
| `--since <span>` | `runs`, and a bulk `stop` or `rerun`: only runs started within `24h`, `7d`, `90m`, `2w`, or `today` (the dashboard's "Today": the last 24 hours). `--status stopped` names a run a person stopped (its record says failed; `--status failed` names it too). `observe` and `triggers` take a number of days instead (sent as `?days=`). `--until <span\|date>` on a bulk `stop` or `rerun`: only runs started before then |
| `--since <span>` (audit) | `audit`: entries from `24h`, `7d` (default), `30d` ago or a date; `--until <date>` ends the window |
| `--action <a>` | `audit`: one action (`apikey.created`) or a family (`apikey`, `secret`, `member`, `support`) |
| `--actor <who>` | `audit`: one person or key — an email, `key:<label>`, `support:<email>` |
| `--verdict <v>` | `runs`: only completed runs whose summary leads with it — `good`, `bad`, `quiet`, `blocked`, comma-separated |
| `--flow <name>` | `runs`, and a bulk `stop` or `rerun`: only that flow's runs. `flow add … subflow`: the other flow to run as a step |
| `--agent`, `--instruction`, `--after`/`--before`, `--group`, `--step`, `--cases`/`--else`, `--each`/`--max`, `--loop`/`--until`/`--judge`, `--question`, `--wait`, `--on-fail`, `--run`, `--off` | `flow add`: see the patterns above. `--agent` on `rerun` is the first step that agent runs; `--question` on `answer` picks one of several questions; `--wait` alone stays the switch `invoke` and `agent run` read |
| `--schedule "<cron>"`, `--timezone <zone>` | `flow trigger schedule`: the cron line (5 fields, or `@daily`) and the zone it is read in |
| `--team`, `--started`, `--mine`, `--all` | `inbox`: which bucket — the rest of what waits in your projects, runs you started, what is assigned to you, or every one (default: assigned and started). `--workspace <ws>`: only that project's items. `inbox read --all` marks every unread item read |
| `--dismissed`, `--unread` | `inbox`: what you set aside; only what you have not read |
| `--models <m[:effort],…>` | `eval compare`: the settings to compare — two to four tiers or model ids, each with an optional `:effort` |
| `--if-version <n>` | `account model use`: change the choice only while it is still that `choiceVersion` (`account model --json` shows it; 0: never chosen) — refused (409) when someone chose since, as Settings does |
| `--if-workspaces <a,b\|all\|none>` | `secrets workspaces`: change the list only while it is still the one you read — refused (409) when another admin changed it since, as Settings → Secrets → Connections does |
| `--max-usd <n>` | `eval compare`: stop starting runs once the runs and judges have spent this (default 5) |
| `--payload <file\|-\|json>` | `flow filter`: the delivery to test — a file, `-` for stdin, or JSON inline |
| `--kind <k>` | `secrets set`: `file`, `ssh`, `api`, `service-account` or `m2m` — each with its own flags, in the `secrets set NAME --kind` row above |
| `--client <name>` | `connect`: run the consent from that OAuth client saved on the platform (`secrets clients` lists them) |
| `--subagent`, `--consult`, `--can-ask`, `--description`, `--isolated` | `agent link`, `agent unlink`: which list to edit, a worker's description when it has none, and (`link --subagent` only) `sandbox: own` on the worker |
| `--eval <name>`, `--expect "<line>"`, `--case <name>` | `promote`: the eval file, an assertion (repeatable), the case's name |
| `--tag <t>` | `invoke`, `flow run`: a label on the run — repeatable |
| `--inputs <name>` | `invoke`, `flow run`: the task is that saved input set; not with `--task` |
| `--preview` | `storage cat`: the platform reads the file and prints what is in it |
| `--ttl <days>`, `--forever` | `storage share`: how long the link works (default 7 days), or never expires. `--forever` on `keys create`: the key never expires |
| `--into <folder/>` | `storage put`: upload under that folder of `storage/` |
| `--all` (storage) | `storage ls`: every project's storage; `storage shares`: expired and revoked links too |
| `--backup <id>` | `backups request`: the snapshot to restore from, by its id (optional; `--at` names the point either way) |
| `--csv` | `billing statement`: the CSV instead of the table |
| `--csv` (audit) | `audit`: the log as CSV, for an auditor — `--file <path>` saves it |
| `--threshold`, `--amount` | `billing wallet set auto-top-up`: refill `--amount` (at least the platform's least top-up, $5 by default; no top limit unless the operator sets one) when the balance falls below `--threshold` |
| `--name`, `--abn`, `--address`, `--email` | `billing details set`: the legal name, the ABN, `"line1, city, state, postcode, AU"` (the last part is the two-letter country), the receipt email |
| `--clear-address`, `--clear-email`, `--clear-abn` | `billing details set`: drop that one from the invoice details, the rest kept |
| `--clear-name`, `--clear-description`, `--clear-examples` | `a2a publish`, `a2a unpublish`: drop that one from the card, the rest of `a2a:` kept |
| `--accept-risk <agent,…>`, `--clear-accept-risk` | `a2a publish`: the agents accepted holding a secret while they can run code (`a2a: accept_risk`), or none |
| `--days <n>` | `usage`: the window the charges cover (default 56). `status --platform --history`: 1–90 days (default 90) |
| `--id <revision>` | `history`: one revision, as diffs |
| `--engine <e>` | `login <site>`: the browser to sign in with — `chrome` (default; it signs in with Chromium, so `chromium` is the same), `firefox` or `safari` (`webkit`). Not `lightpanda` or `obscura`, which keep no profile to sign in with — the full list is [Engines](tools#engines) |
| `--new-client` | `connect`: enter a new OAuth client even when one is saved for the secret |
| `--limit <n>` | `runs`, `billing`, `history`: how many rows, newest first (`runs` default 20, `billing` 15); `triggers`: how many decisions and deliveries (default 10). Each project is asked for its own newest `n` before the merge, so one busy desk cannot crowd out a quiet one |
| `--limit <n>` (usage) | `usage`: rows of by flow and by agent, the most charged first (default 10; `0` hides them) |
| `--step <n>` | `approve`, `reject`: decide one gate, numbered as `report` prints it. Without it, every step of that run which is waiting |
| `--payload <json\|text\|@file>` | `approve`: release a step waiting on `wait: event` with this body (`POST …/approve` `{ payload }`). JSON is sent as JSON, anything else as text; `@file` reads a file |
| `--event-wait` | `reject`: refuse a step waiting on `wait: event` rather than a person's gate |
| `--note "<text>"` | `approve`: guidance the approved step reads in its prompt — "approve, but skip the Sydney batch". `reject`: the reason, recorded on the trace |
| `--read-only` | `mcp`: offer the AI app only the tools that read — no `run_flow`, `run_agent`, `decide_approval`, `answer_question`, `message_run`, `stop_run`, `create_workspace`, `write_file` or `delete_file` |
| `--yes` | skip the confirmation, deliberately: `code` and `report patch` (apply the patch), `approve`, `stop`, `deploy` (when it would delete files), and a bulk `stop` or `rerun`, `flow rotate-hook`, `flow draft`, `assistant`, `mcp disconnect`, `a2a cancel`, `history restore`, `restore`, `billing plan`, `repo deploy`/`merge`, `workspace set name`, and every delete — `runs rm`, `storage rm`, `storage unshare`, `source rm`, `secrets rm`, `keys revoke`, `keys delete`, `workspaces rm`. Required when there is no terminal to ask; without it nothing is deleted |
| `--json` | `report`: the raw run record instead of the report. `observe`, `usage`, `workspaces`, `workspaces show`, `agent ls`, `flow ls`, `agent import --list`, `assistant`, `backups requests`, `status --platform --history`, `signup status`, `team`, `secrets ls`, `triggers`, `storage ls --all`: the raw document |
| `--events <a,b>` | `account set notify`: which events are notified on — `failed`, `awaiting-approval`, `completed`; `webhooks subscriptions add`, `set`: the events it takes (`asking`, `*` too) |
| `--subscription <id>` | `webhooks deliveries`, `redeliver`: an account subscription's log instead of a project's `notify:` (`--to`) |
| `--workspaces <a,b>` | `webhooks subscriptions add`, `set`: only events from these projects (`set`: `*` for every project) |
| `--receiver <url>` | `webhooks subscriptions set`: a new address to POST to (`--url` stays the platform's) |
| `--enabled true\|false` | `webhooks subscriptions set`: turn it off (no new deliveries; a retry due while it is off is skipped) or back on |
| `--rotate-secret` | `webhooks subscriptions set`: a new signing secret, printed once; the old one stops at once |
| `--asyncapi` | `api spec`: the AsyncAPI 3.0 document of every webhook the platform sends instead of the OpenAPI one |
| `--watch` | `invoke`: follow the run's trace here as it happens; the exit code is the run's |
| `--print` | `open`: print the URL, do not open it |
| `--value "<text>"` | `secrets set`: skip the prompt — careful with shell history |
| `--oauth2` | `secrets set`: store an auto-refreshing OAuth credential instead of a value — the token URL, client id, client secret and refresh token are prompted; `--token-auth` says how the app proves itself |
| `--workspaces <a,b>`, `--none` | `secrets set --account`: limit the account secret to those projects, or to none, in the same write. `secrets workspaces`: `--all` or `--none` instead of names |
| `--with-client` | `secrets rm`: also delete the account secret's saved OAuth client when no connection uses it any more (asks) |
| `--use` | `account model set`: run on the key from now on, in the same request |
| `--site <domain>`, `--clear` | `secrets set`, `secrets sites`: a site the secret is bound to (repeatable); `--clear` unbinds |
| `--add <site>`, `--remove <site>` | `agent network`: a site to add to, or take off, the agent's `network:` list (repeatable) |
| `--account` | `secrets`: account scope rather than this project's — the project is the folder's name (`--workspace`), local or on the platform alike |
| `--wait` | `invoke`, `agent run`: hold on and print the result. Asked in 25-second pieces, so a flow that runs for many minutes is never cut by whatever sits in front of the platform; a run parked on a person prints its page and exits 2 |
| `--from <n>` | `invoke`, `flow run`, `rerun`: start at step n; earlier steps are recorded as skipped. A bulk `rerun` defaults to 1. (One flag, two meanings: a template on `init`, a step everywhere else) |
| `--no-browser` | `login`, `connect`: print the address instead of opening it |
| `--authorize-url` / `--token-url` | `connect`, `secrets clients add`: the provider's own OAuth addresses |
| `--authorize-param name=value` | `connect`, `secrets clients add`: an extra authorize-URL parameter the provider documents, repeatable — Google wants `access_type=offline` and `prompt=consent` before it issues a refresh token. The flow's own parameters (`client_id`, `redirect_uri`, `state`, `scope`, PKCE) cannot be set this way |
| `--provider <name>` | (deprecated — use `--authorize-url`, `--token-url` and `--authorize-param`) `connect`, `secrets clients add`: filled the URLs for google, github, microsoft or linkedin |
| `--scopes "<a b c>"` | `connect`: space-separated, as OAuth defines it |
| `--client-id` / `--client-secret` | `connect`: the OAuth app; prompted when omitted, the secret never echoed |
| `--port <n>` | `connect`: the loopback port (default 8642) |
| `--issuer <url>` | `connect`, `secrets clients add`: the provider's issuer. Its metadata (RFC 8414 / OpenID Connect) fills the authorize and token URLs not given, picks `--token-auth`, and keeps the revocation, device and PAR endpoints; the callback's `iss` is checked against it (RFC 9207) |
| `--revoke-url <url>` | `connect`, `secrets clients add`: the provider's revocation endpoint (RFC 7009), when discovery does not give it. Deleting or reconnecting the secret revokes its grant there |
| `--token-auth <how>` | `connect`, `secrets clients add`, `secrets set --kind m2m`, `secrets set --oauth2`: how the app proves itself at the token URL — `post` (the form body, the default), `basic` (HTTP Basic: Notion, Spotify, Reddit, Zoom), `none` (a public app with no secret) or `jwt` (`private_key_jwt`: a JWT signed with the app's key, no secret) |
| `--key-file <path>`, `--cert-file <path>` | with `--token-auth jwt`: the app's private key (PEM or JWK) and, for Microsoft Entra, its certificate. With `--token-auth mtls`: the client certificate and its key for mutual TLS (RFC 8705), on `secrets clients add` and `secrets set --kind m2m` |
| `--dpop` | `connect`, `secrets clients add`, `secrets set --kind m2m`: DPoP-bound tokens (RFC 9449). The connection gets its own key and its requests carry proofs; use it through a site binding |
| `--device`, `--device-url <url>` | `connect`: connect with a code you type on any device (RFC 8628) instead of a redirect — no browser and no loopback port here. With `--client <saved app>` the platform runs it; otherwise the device endpoint comes from `--issuer` or `--device-url` |
| `--generate-key` | with `--token-auth jwt`: foldrun makes the key (EC P-256) and prints the public JWK to register with the provider; `connect` waits for Enter before it opens the consent |
| `--role <r>` | `keys create`, `team invite`: `viewer`, `editor` (default) or `admin` |
| `--no-send` | `team invite`: make the link and mail nothing |
| `--expires <span>` | `keys create`: when it stops working — `30d`, `90d` (the default, as in the dashboard; before CLI 15.0.0 the default was never), `365d` or `never`; `--forever` is `never` |
| `--grace <span>` | `keys rotate`: keep the old key working for `1h` or `24h` (default `0`: revoked now) |
| `--a2a` | `keys create`: an A2A key for an outside agent, with `--to <workspace>`, `--flows a,b` and optionally `--max-tasks <n>` |
| `--key-env <NAME>` | `a2a call`, `a2a status`, `a2a cancel`, `a2a card`: the environment variable that holds the A2A key (default `FOLDRUN_A2A_KEY`) |
| `--card <url>` | `a2a status`, `a2a cancel`: the agent card of the agent that holds the task |
| `--force` | `deploy`: deploy while runs are in flight. `pull`, `storage get`: overwrite local files |
| `--no-runtimes` | `deploy`: do not wait for the project's environments to be built, or print them |
| `--platform` / `--yes` | `workspaces rm`: delete it on the platform, said twice because it cannot be undone |
| `--platform` | `workspaces new`, `agent new`, `flow new`, `tool new`: make it on the platform, not in this folder. `status`: the platform's own health (`--history` for the daily record) |
| `--description`, `--model`, `--pattern`, `--template` | `agent new --platform`: its description and model tier. `flow new --platform`: the shape to start from. `tool new --platform`, `source new`, `library new`: a transport or gallery entry to start from |
| `--list` | `agent import`: what could be imported, importing nothing |
| `--on <event>` | `hook add`: what the hook listens for — `tool.call`, `tool.result`, `step.start` or `step.end` |
| `--tool <pattern>` | `hook add`: which tools a `tool.call` or `tool.result` hook sees — `Bash`, `Write\|Edit`, `mcp__*`; all of them when unset |
| `--library` | `hook add`, `hook rm`: the account library's `library/hooks/`, not this project's |
| `--event <json\|@file>` | `hook test`: the event the hook reads on stdin (default: a sample for its `on:`) |
| `--path <p>` | `tool test`: the path an http tool should probe, appended to its `base:` — a path that escapes the base is refused, the same confinement the agent gets |
| `--timeout <s>` | how many seconds one request to the platform may take — or `FOLDRUN_TIMEOUT`. Default 30, and 300 for `tool test`, where the tool itself is the thing being waited on |
| `FOLDRUN_BUSY_WAIT=<s>` | how many seconds in all the CLI waits when the platform answers that a deploy, a run start or an upload is **busy** (`429`/`503`, nothing started — [busy at the door](api-usage#busy-at-the-door)), sending the same request again each time `Retry-After` says. Default 90; `0` asks once |
| `--local` | `deploy`, `secrets`, `logs`: the installation on this machine, even when signed in |
| `--quiet` | leave out the dim "acting as …" line a platform command prints on stderr |
| `--dry-run` | `extract`: list what would move, change nothing. `flow add`, `flow rm-step`, `flow dup-step`, `flow set`, `flow trigger`, `flow move-step`, `flow paste`, `flow draft`, `assistant`, `history restore`, `agent link`/`unlink`, `agent network`, `a2a publish`/`unpublish`: show the diff, write nothing. `restore`: the diff only, restore nothing. A bulk `stop`/`rerun`: list what matches, touch nothing |
| `--out <file>` | `api spec`: where to write the OpenAPI (or, with `--asyncapi`, AsyncAPI) document (default stdout) |
| `--file <path>` | `source put`: the file to send. `storage get`, `report get`, `account export`, `billing statement --csv`: where to write — `-` for stdout |
| `--check` | `source put`: refuse the save when the file would not check out (422, the issues printed, nothing written) |
| `--empty` | `source put`: write an empty file on purpose |
| `--overwrite` | `source share`: replace a library file of the same path (refused otherwise) |

## The shape of a folder

`foldrun init` makes an **account folder** — the same shape the platform keeps,
so what you reason about on a laptop is what runs on a box:

```
my-account/
├── AGENTS.md              config and context every workspace here inherits
├── library/               skills, tools, scripts, knowledge shared by all of them
└── workspaces/
    └── main/              one workspace: agents/, flows/, knowledge/, memory/, evals/
```

Every command works from anywhere inside it. At the account root they act on
the whole account; inside a project, on that project.

The older shape — a single folder with `agents/` and `flows/` at its root — is
still read by every command, unchanged, and `foldrun init --flat` still makes
one. A folder shape is a file format: it does not break because a better one
arrived.

Inside an account folder, the workspace-scoped commands take the project as a
positional, or need nothing when there is exactly one:

```sh
foldrun secrets blog-desk set SLACK_TOKEN
foldrun runs blog-desk
foldrun deploy blog-desk
```

**The account's own AGENTS.md** — the shared context every agent in every
project reads — goes up with the account: `deploy` at an account root sends
it when it differs (`PUT /v1/account/agents-md`, checked as a deploy checks
it; an admin of every project may send it — anyone else is told and the
rest of the deploy goes on), and `pull` fetches it (refusing to overwrite a
local edit without `--force`, as for every file). The coding-agent block the
CLI keeps in that file is never compared or read by a running agent. It is
also edited in Settings → Policies → AGENTS.md. The shared `library/` has a
full per-file API and is pushed and pulled normally.

## Signing in

```sh
foldrun login
```

The terminal shows a short code and opens the dashboard on a page that asks
whether this is your terminal. Say yes, and the terminal is signed in: every
command after that reaches the platform without `--url` or `--token`.

What happened underneath is ordinary. Approving minted an API key at your
role — labelled `cli · <machine>` on Settings → API keys, where it can be
revoked like any other — and the CLI stored it in `~/.foldrun/credentials.json`
(mode 0600; `FOLDRUN_HOME` moves the directory, and with XDG folders set on a
machine that has no `~/.foldrun` it is in the XDG state folder: `foldrun home`). An owner's terminal is an
admin's: a key is never an owner.

That key lasts 90 days, and renews itself: when a command finds fewer than
14 days left, the CLI rotates the key from itself (same label, role and
projects) and stores the new one, saying so on one dim line. A machine in
use never sees its sign-in end; one left unused for 90 days is signed out,
and the next command says to run `foldrun login` again. A key handed in with
`--token` or `FOLDRUN_TOKEN` is never renewed — its end is its owner's.
A credentials file the CLI cannot write is not renewed either (the new key
would be lost); if storing a renewed key fails, the CLI says so, and the next
command within ten minutes tries again.

`foldrun login --url https://foldrun.example.com` signs in to your own
installation; the last one signed in to is the default afterwards, and
`--url` on any command picks another. `foldrun login --token <key>` stores a
key made in the dashboard instead of opening a browser — for a machine with
none — after checking that it works.

`foldrun whoami` says who the platform thinks you are and where the
credential came from. `foldrun logout` forgets the key and, when `login`
made it, revokes it.

**In CI, set `FOLDRUN_TOKEN`** rather than logging in: the environment beats
the file, so a job with a key in its variables never reads one from disk.
`foldrun keys create ci --workspaces leads` makes a key that opens that one
project and nothing else on the account.

## Signing in to a site, for an agent

Some sites have no API worth the name, so an agent drives the site itself,
wearing a session a person signed in for. Copying one by hand is five steps
in DevTools and it loses two things every time: the storage a cookie jar
cannot hold, and the browser identity the site checks the session against.

```sh
foldrun login medium --url https://medium.com
```

A real browser window opens. Sign in by hand — password, MFA, a link in your
email, whatever the site asks. **No password goes anywhere near foldrun**: the
page is the site's own. Then press Enter in the terminal, with the window
still open, and the session is read out and stored:

| Stored | What it is |
|---|---|
| `MEDIUM_COOKIES` | every cookie for that site, `HttpOnly` ones included — which a console cannot read, and which are usually the login |
| `MEDIUM_STORAGE` | localStorage, sessionStorage and IndexedDB, for the logins that are not cookies (Firebase writes IndexedDB; MSAL can use sessionStorage). Only written when the site keeps something there |

It then prints the block to paste into whichever agent should wear it, with
the **identity** the site saw — engine, user agent, locale, timezone — because
a Cloudflare clearance cookie is bound to the user agent that earned it, and a
session copied without its identity is a challenge waiting to happen:

```yaml
# signed in with Google Chrome 154.0.8037.58
web:
  browse:
    engine: chrome
    user_agent: "Mozilla/5.0 (Macintosh; …) Chrome/154.0.0.0 Safari/537.36"
    cookies: MEDIUM_COOKIES
    cookie_domain: .medium.com
    storage: MEDIUM_STORAGE
    storage_origin: https://medium.com
    locale: en-US
    timezone: Australia/Sydney
```

It also says which cookie looks like the login and **when it dies**, so the
answer to "why did it stop working" exists before it stops working.

`--account` stores against the account rather than this project, `--to
<workspace>` picks another, `--local` keeps it in this machine's store, and
`--print` shows everything without storing a thing. `--engine firefox` or
`webkit` signs in through those instead.

**The default, `--engine chrome`, signs in with real Google Chrome** when it is
installed on this machine — the browser an agent with `engine: chrome` runs.
That matters because a site ties a session to the browser that earned it: a
Cloudflare clearance to its user agent, a bot check to the browser's build. A
cookie minted in Chromium and replayed by Chrome is a different browser
showing up with it, and may be challenged. Without Chrome installed, it signs
in with Playwright's Chromium and says so. Either way the block's first line
records which browser and version minted the session, and the `user_agent:`
line is the one that browser sent (`--engine chromium` asks for Chromium on
purpose).

The window it opens is Playwright's, which is not part of the CLI: install it
once with `npm i -g playwright && npx playwright install chromium`.

**A session is a snapshot.** Sites re-issue cookies as you browse (a Rails app
rewrites its session whenever the contents change), so the copy in the vault
drifts from the one in your browser. When an agent says it is not signed in,
run this command again rather than debugging the agent — and mint the agent's
session in a browser profile nobody else uses, so ordinary browsing stops
pulling it out from under them.

## More than one account

`foldrun login` stores one **profile** per signed-in account: a name, the
platform's URL, and the key. Several platforms, and **several accounts on
the same platform** — an agency looking after four customers keeps four,
and switches between them without pasting a key:

```sh
foldrun login --url https://dash.foldrun.io        # as acme
foldrun login --url https://dash.foldrun.io        # as beta, in a second browser
foldrun accounts                                  # both, ● on the active one
foldrun use acme                                  # from here on, acme
foldrun logs --profile beta --to leads            # just this once, beta
```

A profile is named after its account. Two accounts of the same name on
different platforms become `acme` and `acme@host`. Signing in again as an
account you already have replaces that profile rather than making a second.
`foldrun logout` signs out of one account, not the machine — the others
stay. `--token` and `FOLDRUN_TOKEN` still beat every stored profile, so a
CI job with a key in its environment never reads the file.

### Getting a credential for someone else's account

**A key is its account.** The platform reads the account off the key, so
your own key cannot be pointed at somebody else's projects however the
command is written — which is the property that makes keys safe to hand
out, and the reason a second account needs a second credential.

There are two honest ways to get one, and which is right depends on whether
the person whose account it is can reach a browser.

**They mint it and hand it over.** The polite one, and the only one that
disturbs nothing:

```sh
# on their machine, signed in as their account
foldrun keys create "alex's laptop" --role admin
```

The key is printed once. They send it to you; you store it as a profile:

```sh
foldrun login --url https://dash.foldrun.io --token <the key> --profile acme
```

The key carries the role it was minted with, so an `editor` key cannot
write secrets however it is used. `foldrun keys ls` on their account shows
it, and `foldrun keys revoke <id>` ends it — which is the point of doing it
this way: they can take it back without changing a password.

**You reset it, as the platform.** Only the platform's operator can, only
on foldrun's hosted platform, and it ends every session that account had:
from the operator console, the member → **reset password**. The new password is
shown once. Sign in as them in a private window, then `foldrun login
--profile <name>` and approve the code in that window.

Reach for the second only when the first is impossible. It is the recovery
path for a lost password, not a way in — and the person will be signed out
without knowing why unless you tell them.

Joining a team is a different thing again: a member of ONE account, with a
role and a project scope. See [Team and access](team-and-access).

## Talking to a platform

`deploy`, `invoke`, `source`, `secrets`, `logs` and `keys` all reach a running
installation:

| | |
|---|---|
| `--url <url>` | the platform, or `FOLDRUN_URL`, or where you last signed in |
| `--token <key>` | an API key, or `FOLDRUN_TOKEN`, or the one `foldrun login` stored |
| `--profile <name>` | act as one stored account for this command alone |
| `--to <workspace>` | which project there (deploy defaults to the folder name) |
| `--tenant <name>` | account to deploy into (local installations only) |
| `--data <dir>` | the installation's data directory |
| `--commit <sha>` | record which commit a deploy is |
| `--dry-run` | check and report, change nothing |
| `--force` | deploy even while runs are in flight |

`check`, `run`, `eval` and `probe` are local — they read the project on disk
and the runs beside it — until `check --to` or `eval --to` names a deployed
project. `flow add`, `flow show` and `agent link`/`unlink` edit and read this
folder, and the deployed copy only when `--to`, `--url`, `--profile` or
`--token` is given: being signed in is not enough to send an edit there. `logs` and `deploy` are local too, until a platform is
named — by `--url`, by `FOLDRUN_URL`, or by having signed in (`--local` puts a
deploy back on this machine): then it lists that project's runs there, prints one run's
trail, and `--follow` tails a live one. `open` always needs a platform.

## Where the agent works

`foldrun code` asks where each new session works, with last time's answer
ticked so Enter keeps it, and the first time in a folder which project:

1. **Where should this session work?** Two answers (`--local` or `--cloud`
   answers ahead):
   - **On this computer**: foldrun's own agent works in your folder (below).
     It may also start [cloud jobs](#cloud-jobs-from-this-computer), on
     foldrun credits (asked first with `/permissions cloud ask`) — unless cloud jobs are off
     for this folder (`/where local`, or `--local-only`), and then it is
     given no way to send anything of the folder: no cloud job, no messages
     to other sessions. Its model calls leave, paid as below, and so does
     what you send yourself — `/where send <task>`, `/sessions send`, a call to an MCP
     server you said yes to. A project is still asked for: the key and the
     bill belong to one. The answer's line says whether cloud jobs are on.
     A folder remembered by an older CLI as "this computer only" opens
     here with cloud jobs off, and as "with cloud agents" with them on.
   - **In the cloud**: see the next bullet.

   On this computer, either way: foldrun's own agent works directly in your
     folder, with Read, Write, Edit, Glob, Grep and Bash (Read shows it a
     screenshot or a design as the image itself), and, while the sandbox is
     on, Symbols: where a name is defined and everywhere it is used, answered
     by a language server — TypeScript and JavaScript (TypeScript 7's own),
     Python (pyright) and Go (gopls, for Go 1.25 or newer). foldrun's own
     pinned servers only, never a copy the project ships; the first call for
     a language installs its server once into the project's package cache
     (some seconds; gopls is built, about half a minute), and it runs inside
     the sandbox, so it is asked exactly when a command there would be. **Your
     sign-in pays:** koder calls models only through your `foldrun login`,
     paid by your plan's allowance and, past it, your wallet (pay as you go).
     No key is made for the computer, asked for, or brought. The sign-in
     stays inside the CLI: the agent's commands never see it, and it is never
     sent to the model. A session keeps the account it started on, even if
     `foldrun use` picks another in a second terminal. A sign-in made before
     22 Nov 2026 cannot call models: `foldrun login` again. Only an admin of
     every project can let a sign-in spend the account's balance; a member
     who is not one is told so. On a plan the agent
     asks for foldrun's tiers (`foldrun/fast`, `foldrun/default`,
     `foldrun/max`, from the agent's `model:`), each the model the platform
     serves at that tier. Bought credits pay for a tier the plan does not
     cover, for any call when there is no plan, and, past the allowance,
     only when extra usage is on (Billing). With extra usage off a covered
     tier waits for the reset: the session says so in one line, with when
     the plan resets, before a key is made. With no plan and no bought
     credits it says that instead. A model named outright is left to the
     gateway: the plan pays when it covers the model's provider and has
     room, otherwise bought credits by the same rule, and a call it will
     not pay for is refused with the reason. It reads inside the folder without asking.
     Anything else (a change, a command, anything outside the folder) is
     shown in full first and needs **y** (yes), **a** (always, for this
     session) or **n** (no). **a** covers file changes inside the folder,
     or that exact command, and nothing wider. A command with hidden
     control characters is refused. The commands it runs never see the
     sign-in. The folder's `CLAUDE.md` is read as notes. Its conversation
     is kept on this computer, so `--continue` goes on with it, and Ctrl-C
     stops a turn. The line after each turn names your foldrun plan. When
     the conversation nears the model's context window, its older part is
     summarised so the session goes on: the newest part stays word for
     word, and the summary keeps the goal, what is done and what is next,
     and the files read and changed. The session says so in one line, and
     the summary is a model call like any other. If the model says the
     conversation is too long before that, it is summarised then and the
     turn is asked again, once.
   - **In the cloud**: the agent works on a copy of the folder in a
     sandbox on the platform, on your foldrun credits, and you apply the
     patch it hands back. See [Coding in a sandbox](#coding-in-a-sandbox).
2. **Which project?** One of yours, or **+ New project**, named after the
   folder. The project holds the agent (`coder`) and its model (`/model`).

`--local` or `--cloud` (and `--to <project>`) answer the questions ahead
of time and change what the folder remembers. `--continue` goes on where its
conversation was, without asking. `exit`, `quit`, `exit` or `/quit` (or
Ctrl-D) leaves the session. A script (`--task`) runs in
the cloud. In a folder that works on this computer it needs `--cloud`, and
that one turn leaves the folder's choice as it was.

```sh
foldrun code            # asks where this session works (and, the first time, which project)
foldrun code --local    # on this computer, in your folder
foldrun code --cloud    # in a sandbox on the platform
```

### Cloud jobs, from this computer

On this computer, with cloud jobs on (`/where local+cloud`, the default), the
agent can start **cloud jobs** with its one cloud tool, `cloud_jobs`. You
start the same kind of job yourself with `/where send <task>`. Examples are a
refactor across many files, a dependency upgrade, a slow test suite to run
and fix, or two approaches to compare. Your code stays on your computer,
and the agent keeps working in your folder. Only the jobs run in the cloud,
on foldrun credits.

One call starts **several jobs side by side**: the agent puts each task in
the call's list (up to 16 a call, a guard against a model that loops; another
call starts more). How many run at once is the platform's: the account's
compute pool. A job past it waits for room and starts in turn — it is not
refused. The call tells the agent what the account holds now (from
`GET /v1/account/usage/compute`, what `foldrun usage compute` shows). When
you ask for work in parallel, for many agents, or to see how the cloud acts
under load, the agent splits the work into independent tasks and starts them
in one call.

**The call answers at once** with each job's run id, and the turn goes on:
the agent keeps working, and what you type with Enter still reaches it
between its tool calls. Each job's result comes to the agent as it finishes,
summary first (a line per job: its status, cost and what became of its
changes; then each report, cut short when many come together —
`foldrun report <run-id> --to <project>` has all of it). Before it ends its
reply the agent collects the rest (`cloud_jobs` with `wait: true`). Jobs
still running when the reply ends are waited for under the working line, and
their results go with your next message. Each job has its own row under the
working line while it runs (`/status jobs off` hides command rows; agent rows always show).

**When this computer's memory is full.** With cloud jobs on, a sub-agent the
agent would start here runs in the cloud instead, on a copy of the folder,
once this computer's memory is 80% used or more (the "Memory Used" figure
Activity Monitor shows; on Linux, `MemAvailable`). A line says so when it
happens, and the agent gets the answer as from a sub-agent here.
`KODER_CLOUD_AT_MEMORY=90` moves the line; `0` turns it off. With
**This computer only**, nothing ever goes to the cloud.

**koder's mark** (FOL-415). What koder writes for git and GitHub on this
computer (its turns and sub-agents) and in the cloud carries its name, as
other coding agents carry theirs. In the cloud the instruction is in the
project's `agents/coder/agent.md`, which `foldrun code` writes: a coder still
exactly as an earlier `foldrun code` wrote it is brought up to date at the
next turn, and one you edited is left as it is (take the lines out of the
file to leave the mark off there). A commit message it writes ends
with the trailer `Co-Authored-By: koder <noreply@foldrun.io>`, and a pull
request or issue body ends with foldrun's logo and "Generated with
[koder](https://foldrun.io) from foldrun.io" (the logo is
`https://foldrun.io/favicon.svg`, as a 16 px picture GitHub draws). An
exported conversation (`/export`) ends with the logo and an "Exported from
koder" line. Requests carry the User-Agent
`foldrun-cli/<version> (koder from foldrun.io; +https://foldrun.io)`, and MCP
servers see the client `koder` ("koder from foldrun.io"). `/status
attribution off` turns the commit, pull-request, issue and export marks off
for you in every folder, from the next turn; `on` puts them back. The
User-Agent and the MCP client name always say koder. No mark names another
product.

**Starting is not asked** by default (owner, 26 Nov 2026). `/permissions
cloud ask` makes every call ask first, one question for the whole call: how
many jobs, where they run, each task, and the credits — a guess from what
this session's earlier cloud jobs cost, or that it is known only as they run.
**y** starts them, **n** starts nothing, **a** allows cloud jobs for the rest
of the session. `/permissions cloud bypass` goes back to unasked; the choice
is kept for you, every session (`code-prefs.json`). Under `/permissions strict`,
and while a server the agent left running outside the sandbox lives, starting
is asked whatever the choice. Unasked, the call still shows what it sends
(how many jobs, where, each task) before it starts, and it makes nothing on
the platform: the project and its agent must be there already (the start
question, or `/where cloud`, offers to make them; an asked call may too).

A job **with the folder** (the default) is what follows. A job **without
the folder** (`folder: false`) runs as one of the project's agents (one
agent for every task of the call), with that agent's own tools — the web,
its MCP servers and APIs. Only the tasks are sent, no file of the folder;
each answer comes back to the agent here; what it made in the sandbox stays
there. That is the cloud as compute for a local session.

1. **The folder goes once, as a snapshot.** It is what git would commit,
   checked for secrets, as a cloud turn sends it, and shown before it goes
   (see below — files the cloud has not had before are asked about once).
   Every job of the call starts on it at the same time, a run of the
   project's agent (`coder`) each. Each run works in its own sandbox and its
   own conversation. It sees the folder, not your conversation, so the agent
   writes each task to stand alone.
2. **Each one's changes are asked about** before they go into the folder,
   as each job finishes. The question shows git's own stat of the exact
   patch, after `git apply --check`; **d** shows the whole diff, and **y**
   applies it. **f** takes it file by file (see `/undo` below).
   **a** allows cloud jobs' changes for the rest of the session. A yes
   to the agent's own edits does not cover them. A patch that no longer
   applies (another job's patch, or a change since, touched the same
   lines) is kept in a file, not forced, and the agent is told where.
3. **The agent hears what happened:** each job's report, its cost
   and run id, and whether its changes went in. It reads changed files
   again before it edits them. `/diff` and `/undo` cover applied patches.

**Which repository a job gets** (FOL-351, FOL-566). In a folder that is a
git repository, a job gets a copy of it. In a folder that holds several
(`~/work/app/`, `~/work/lib/`), the agent names the one with `path`
(relative to the folder), for the whole call or for each task on its own
(`{ task, path }`), so one call can send one job to `app` and another to
`lib`: each gets a copy of its own repository, and its changes come back
into it. A job that needs other repositories beside its own (its tests
import a sibling by relative path) names them with `with` (on the call or
on a task): its copy then holds each repository side by side under its
path in the folder (`app/`, `lib/`), as on your computer, and the job is
told which one is its own. Its one patch comes back as one patch for each
repository: every part is checked with `git apply --check` against its
repository before any is asked about (one that does not apply keeps them
all out), then each is asked about and put in on its own, and `/undo`
takes back one repository's part at a time, naming it. A change outside
every repository, or a patch that cannot be cut cleanly, is kept whole in
a file and nothing is put in. Each copy is shown and agreed to before any
of them leaves. The repositories must be inside the folder you started in
(never `..` or a link out), not one inside another, with paths of letters,
digits, `.`, `_`, `-` and `/`; the folder itself, when it is a repository,
cannot take others beside it. For a detached job, `foldrun report <run>
patch --apply --dir <folder>` splits the patch the same way, by what this
computer sent (kept in foldrun's state folder for 30 days), and only into
that folder.

Ctrl-C tells every cloud run of the turn to stop, and nothing more is applied; so does a turn that fails. A stop
the platform does not confirm is named with its run id, and so is a start
whose answer never arrived. `foldrun runs --to <project>` shows what is
still going, and `foldrun report <run-id> --to <project>` shows any run step
by step.

## Coding in a sandbox

`foldrun code --cloud` is a coding session where the agent never runs on your
computer. You type in the terminal; the work happens in a sandbox on the
platform (its own pod, under gVisor where the install runs it), and only a
patch comes back.

```sh
cd my-app                      # a git folder
foldrun code --to dev-desk     # each message: send, run, review, apply
```

Each message is one turn:

1. **The folder goes as a snapshot** — what git would commit, as it is on
   disk now, links left out, refused if any file holds a secret (checked
   here and again on the platform). A folder that has not changed since the
   last turn is not stored twice.
   Before it leaves, you see what goes: where to, how many files and bytes,
   the paths (one per line; past 20, each top folder with its count), files
   git does not track yet, files named like secrets, binary files the scan
   could not read, and what was left out — and `send it?` asks (y / n / d
   for every path; keys pressed before it asks do not answer it). No sends
   nothing. A yes covers those paths for the session: you are asked again
   only when the folder holds a new one, or one that has left git or can no
   longer be scanned. What is sent is the archive the preview was built from, so a
   file changed after you answer cannot change it. With `--yes`, or no
   terminal to ask, the preview is printed and the folder goes.
2. **The agent runs on it** in its own sandbox, as an ordinary run: on the
   run page of whatever install you are signed in to, self-hosted included,
   with its cost and every tool call. The turns of a session share a
   [conversation](runs#conversations), so it reads what it did before.
3. **The patch comes back** — made by the platform, not the agent, against
   a fresh copy of what was sent. What tools leave behind when the agent
   runs them (`__pycache__/`, `*.pyc`, `.pytest_cache/`, `.mypy_cache/`,
   `.ruff_cache/`, `node_modules/`, `.venv/`) is left out even when your
   `.gitignore` does not say so; files you already track there still count. `git apply --check` first; git's stat; then
   you say yes. A folder you edited meanwhile so the patch no longer fits is
   refused whole, never half-applied, and the patch is kept for you.

The agent is a file like any other, `agents/coder/agent.md` — added on first
use after a yes, or yours with `--agent <name>`. A `--to` project that does
not exist yet is made after the same one yes, blank with that agent in it. So everything that governs
it is frontmatter: `tools:`, `model:`, `effort:`, `size:` and `resources:`
for the sandbox, `runtime:` for what the project needs installed, `hooks:`
at every tool call, `limits:`, `network:`, `budget:`. Edit it, deploy, and
the next turn runs the new one.

### From a script, CI or another agent

`-p "<task>"` (the short form of `--task`) runs one turn and exits, asking
nothing. Flags may come between `-p` and the task (`-p --yes --local "<task>"`):
a word after `-p` that starts with `-` is a flag, and the task is the word that
is not a folder. A long or many-line task is never read as the folder. It runs
where the flag says:

- `--cloud -p` (and a folder that works in the cloud): a copy of the folder
  goes to the cloud. `--yes` applies the patch; without it the patch is kept
  and its path is said.
- `--local -p` / `--local-only -p`: on this computer, in the sandbox. Nobody
  is there to answer a question, so file changes inside the folder and
  commands in the sandbox (which can change files too) run only with `--yes`;
  without it only commands that look (`ls`, `git status`) run, nothing is
  changed and the agent says what it would change. Anything that would be asked
  at a terminal (a command outside the sandbox, an MCP server, a cloud job) is
  refused and the agent is told why. It runs on your sign-in (`foldrun
  login`), like every koder turn. A folder that works on this computer must say `--local` or
  `--cloud` for a script's turn.

```sh
foldrun code -p "fix the failing test" --output-format json --yes   # koder -p … is the same
```

- `--output-format text` (the default) prints what a person reads.
- `--output-format json` prints one object when the turn ends:
  `{"type":"result","schema":1,"status":"completed","is_error":false,"result":"…","session_id":"code-…","run_id":"…","cost_usd":0.02,"applied":true,"where":"cloud"}`.
  `where` is `cloud` or `local`; `applied` says whether files in the folder
  changed (on this computer: what git sees against the last commit, before
  and after the turn, leaving out the files this command's own output goes
  to; outside git, the files the agent wrote, and any command it ran).
  Ctrl-C ends the turn as `cancelled`, exit 130.
- `--output-format stream-json` prints one JSON object per line as the turn
  goes: `system` (subtype `init`, with the session id), `message` (the
  agent's words), `tool_call` and `tool_result` (with `call`, `tool`,
  `input` / `output`, `ms`), `error`, then `result`. A sub-agent's lines
  carry `"subagent": true`. A turn on this computer gives `system` and
  `result` only for now.
- `--input-format stream-json` reads the turns from stdin, one
  `{"type":"user","text":"…"}` per line, as turns of one session. Each turn
  starts when its line arrives, so a client may wait for a result before it
  sends the next.

With either JSON format stdout holds only JSON; what a person would read
goes to stderr. A failure is a `result` with `"is_error": true` and an
`error`, and a non-zero exit. The shape has a `schema` number, and fields are
only ever added to it. The process exits only after every JSON line is
written.

In CI:

```yaml
- run: npm i -g foldrun
- run: foldrun code -p "update the changelog for this release" --to my-project --output-format json --yes > turn.json
  env:
    FOLDRUN_TOKEN: ${{ secrets.FOLDRUN_TOKEN }}
```

### In the session

The header names the account the session runs as (`<profile> · <email> ·
<account>`, or `--token` / `FOLDRUN_TOKEN` for a key given that way), the
agent, the project, the folder and the session's id; when more than one
account is signed in on this computer, the prompt leads with the profile
(`mehdi · code-demo ❯`), so two terminals on two accounts stay apart (a
sign-in to another account under the same profile name in another terminal
stops the session rather than let it go on as that account);
each turn shows what the agent is doing as it does it (`● Edit src/a.ts`,
`● Run npm test · sandbox`, paths as your folder knows them) under a line that
says it is still working (on a `/where cloud` turn the start line says `the agent is on it · Ctrl-C stops it · cloud` once, and its calls carry no tag: `● Run npm test  2.4s`), and ends with how long it took, what it cost, what
the session has cost so far, the model and how much it read. `/status` has
the rest, the last run's id included.

File names and commands on those lines come from the tool calls' inputs,
which a project records only with `capture: full` in its AGENTS.md (runs
then keep each call's input and output, secrets masked). The default,
`metadata`, keeps the name, size and time, so the lines say `● Run` and
`● Edit`; foldrun code says so once a session and never turns it on itself
— as tracing tools treat tool arguments, keeping them is the project's
choice.

**Typed alone, a command with choices opens a list**, the same as `/model`:
↑↓ (or j/k) to move, Enter or a number to choose, Esc for nothing. The
cursor starts on what the command typed alone always did, so Enter at once
changes nothing. The value it has now is ticked. A choice that ends in "…"
asks for the rest on the next line. They are `/where`, `/model` (the model, how hard it thinks, its thinking shown or not), `/permissions` (approvals, the sandbox and the sites it may reach), `/setup` (instructions, skills, sub-agents, MCP servers — each server's start, stop, tools, restart and removal from the file it is written in; a server hidden by one of yours, or one that cannot start, is only listed — extra folders, and the check), `/undo`, `/resume` (with New conversation and Find one…), `/export`, `/todos`, `/status`, `/sessions` and `/help` itself; `/help` marks them ▸. Each choice is a line the command takes, so
typing it out (`/model thinking on`, `/setup mcp off kit`) does the same thing straight
away. Without a terminal, a command typed alone prints its value and what
it takes, as before (also when the output goes to a file).

| Type | What it does |
|---|---|
| **Where & how** | |
| `/where`, `/where local\|local+cloud\|cloud` | where this session works, the same three answers as the start question: **This computer only** (`local`: the agent sends nothing to the cloud; `/where send` does when you ask), **This computer, agents in the cloud** (`local+cloud`: your files stay here; the agent may send heavy jobs to the cloud as cloud jobs) and **The cloud** (`cloud`: each message works on a copy of your folder there; you apply what comes back). The same session either way: the side you move to is told what the last turns did. Outside a git repository `cloud` offers `git init` (not in your home folder or a folder of repositories); no keeps you where you are. `local+cloud` asks nothing: a cloud job that would take the folder needs git and says so |
| `/where web here\|cloud` | where the agent's web — search, fetch and browse — runs on this computer's turns, for this session. **cloud** (the default): search and fetch on foldrun's servers (below), and each browse in a fresh browser in foldrun's cloud, through the API's `POST /v1/browse` with the session's key, paid per call. In the cloud nothing stays open between calls and no sign-in is kept; up to 5 steps (click, fill, press, wait …) run before the page is read, as markdown, text or a screenshot (saved on this computer, its path given). The agent's `web.browse` `allowed_domains` goes with every call (written `*.example.com`: the cloud browser lets a site's sub-domains through, so a lock to one host alone is refused rather than widened), and a step its `deny` names is not run; its other settings are named as not applied. A call whose outcome is unknown is never repeated by itself. **here**: search and fetch from this computer's own connection, under the same names (`web_search`, `web_fetch`; search through DuckDuckGo's HTML page, a page read as text, public addresses only — this computer's own services and its local network are refused at the moment of connecting, every redirect too), and browse in the Chrome window set up with `foldrun browser setup`. `/where local` keeps the web here too. Search, fetch and a cloud browse are not asked by default (`/permissions web ask` asks); a browse on this computer acts as you, in your Chrome with its sign-ins, and is asked every time. |
| `/permissions resources` · `memory <4Gi>` · `cpu <n>` · `off` · `save` | the CPU and memory this computer allows foldrun, for every open session, its agents and their commands. Asked once per computer, at the first session on this computer at a terminal: **Light**, **Balanced** (ticked), **Most** or **No limit**, each shown in this computer's figures. A script is never asked: it uses `FOLDRUN_CODE_RESOURCES` (`cpu=2,memory=4Gi`, `balanced`, or `off`) or the kept answer, else no limit. The agent's own `size:` and `resources:` say what it asks, read as in the cloud; the limit in force is the lower of the two, and an ask over what this computer allows is named. `memory`/`cpu` set a lower ceiling for this session; `off` drops it; `save` keeps the session's figures for this computer. An agent that asks for more than this computer allows runs at the lower figure only after a yes (a script is refused; raise `FOLDRUN_CODE_RESOURCES`). With **No limit** foldrun holds nothing here, the agent's own ask included. Memory on macOS, and on Linux where `/bin/ps` is installed (procps), is **sampled**: about once a second foldrun adds up the memory of everything it started for this session and, when the total is over, stops the largest command and tells the agent why — a burst between two samples is not caught. CPU on macOS is held **by priority**: when foldrun's processes use more cores than allowed for about three seconds running, the busiest command is moved to macOS's background band (low priority) and the agent is told — it is never stopped for CPU, it gives way to the rest of the computer, so on an idle computer it still runs at full speed. Linux holds neither yet. What you run yourself (`!cmd`) is never counted or stopped. |
| `/permissions commands`, `/permissions commands time <90s\|30m\|2h\|default>`, `/permissions commands background off\|on` | each command's limits. **How long one may run**: 10 minutes by default (`timeout` in the agent's call stops one sooner); `time` raises or lowers it, from 10 s to 4 h, for builds and test suites that take longer. **Background commands**: allowed by default (a server, a watcher, a long build the agent checks on); `background off` refuses them, and the agent runs each command in the foreground. Both are kept for you, every session and every folder, and apply to sub-agents too. In the cloud a step's `timeout:` raises the 10 minutes the same way. |
| `/permissions steps`, `/permissions steps <n>\|off` | how many tool steps in a row (a request to the model that asks for tools, and those tools) a turn on this computer takes before it **pauses and asks**: 25 unless you set another number (at least 5). At a terminal (keyboard and screen both) the turn waits on one question before that step goes on — none of its tools runs and no request is made meanwhile — `keep going? [y]es, 25 more · [n]o, stop here`, with how long the turn has run and why the last call ended; `y` goes on for as many again, `n` (or Enter) stops the turn as Esc does, and `go on` carries on with the same conversation. A message you send into the turn starts the count again; under `/permissions bypass` it is said, not asked. A turn from a script (`-p`, or output to a file), with no one to ask, stops after that many model steps and says why on stderr and in its JSON result's `error`. Kept for you on this computer, in every folder (`~/.foldrun/code-prefs.json`); `off` takes the limit away (kept too). A turn that stops for any reason always says why. |
| the working row and the line under a long turn | while a turn runs, the working row counts its model steps (`working 2:10 · 14 model steps`). A turn of five steps or a minute and more ends with one line: its steps, how long it ran and why the last call stopped in the model API's own word (`end_turn` done, `tool_use` still working, `max_tokens` cut off), or `stopped by you`. With the limit off and 25 steps or more, it names `/permissions steps 25`. |
| web search and fetch on this computer's turns | on by default: every tool foldrun's API runs itself (today search, fetch and browse) is offered to every session, with or without `tools: [web]` in the agent's file; the agent turns it off with `disallowedTools: [web]` (or `web_search`, `web_fetch`, `web_browse` for one) and narrows it with `web.actions`, in its file or in the project's or account's AGENTS.md, and `/where web` says why one was not offered. A turn on this computer can search the web and read a page through foldrun's own search and fetch, run on foldrun's servers by the API's `/v1/messages` server tools (`web_search`, `web_fetch`), never by the model's provider. They are offered only once the API has said it runs them itself (its `foldrun-server-tools` answer header, read from a session's first model answer), only as the agent's `web.actions` allows, and only while the web is in the cloud (the default; not with `/where web here` or `/where local`, which search and fetch from this computer instead). Each shows as `● Search …` or `● Fetch …` · on foldrun's servers, and is priced per call as on the API. Docs come the same way, through one tool, `docs_read` (shown as `● Read docs <library>`; [Using the API](api-usage#server-tool-a-librarys-current-docs)): foldrun's own docs (`library: "foldrun"`, free) on every turn on this computer, a /plan turn included; any other library's current docs (from Context7, priced per look-up) whatever `web.actions` lists (it reads no page), but only while the web is in the cloud and not turned off — with the web off or here, and on a /plan turn, the API holds it to foldrun's own docs. It is offered only by an API that reads foldrun's docs with it (`docs_read_20261201`), and turned off alone with `disallowedTools: [docs_read]` or `[docs]`. Cloud code execution comes the same way (`code_run`, shown as `● Run <command>` · cloud; [Using the API](api-usage#server-tool-code-in-a-cloud-sandbox)): a command in a fresh foldrun sandbox with no network, offered only when the API names it for the account (the `code-run` beta), not when the web is off or here, turned off alone with `disallowedTools: [code_run]` or `[code]`, and charged at the compute prices. |
| `/where send <task>` | one task on a copy in the cloud; you stay where you are and its changes come back to apply. Needs git, offered as above |
| `/model`, `/model max` | `/model` opens a list: **Model…**, **How hard it thinks…** and **Show its thinking** (or Hide). Model… lists Default (Sonnet), Max (Opus), Fast (Haiku) and every model behind foldrun's proxy, the current one ticked; ↑/↓ and Enter choose, Esc keeps it. With a name (`fast`, `default`, `max`, a model id) it is set straight away. Either changes the `model:` line of the agent's file from the next message — for every run of that agent, as an edit and deploy would |
| `/model effort`, `/model effort high` | how hard the model thinks: `low`, `medium`, `high`, `xhigh`, `max`, or `default` (the model's own). `/model effort` opens a list, the current level ticked; with a level it is set straight away. It changes the `effort:` line of the agent's file (`default` takes the line out), read then written so an edit made meanwhile is never lost — so a turn on this computer and a turn in the cloud run the same level, from your next message. A model that has no such level runs at the nearest below it has, and one with none (an older Claude) at its own; that is said once. `/status` names the level. |
| `/model second`, `/model second openai/gpt-5.5`, `/model second none` | a second opinion: a model of another provider than the agent's that debates an idea or reviews the code when the agent asks (`tools: [debate, review]`). `/model second` lists the other providers' models, then asks which of the two it may be asked; with a model it is set straight away, keeping the tools already granted (both when neither is); `none` takes away `second_model:`, `debate` and `review`. One save to the agent's file; the tools are offered in turns on this computer and in cloud turns. Only what the agent sends goes to that provider; its tokens are billed as any model's ([Agents](agents#a-second-opinion-debate-and-review)) |
| `/model thinking on\|off` | show a summary of the model's thinking above its reply, in teal italics under `✻ thinking`, so it never reads as the answer or as tool output. Off by default; your choice is remembered for you on this computer, in every folder (`~/.foldrun/code-prefs.json`). It costs nothing more — the model thinks the same either way, and what is shown is the model's own summary, never its raw reasoning. Only on this computer: a turn in the cloud does not return it. The Claude 5 models give one; with any other model the session says once that none comes back. A long summary shows its first 30 lines. `/export --thinking [file]` writes this session's summaries with the conversation; plain `/export` leaves them out. What the model sent stays in this session's saved conversation on this computer (`~/.foldrun/code-engine/`, readable by you alone) — the model needs its thinking handed back as it came — and goes when the session is cleared; the list `/export --thinking` reads is not kept when the session ends. How hard the model thinks is `/model effort` |
| `/model theme auto\|dark\|light` | the colours of the transcript's band behind each message you send (your message on a grey band, the full width, so it stands apart from koder's answer and its thinking). `auto` (the default) follows the terminal's background (`COLORFGBG`); `dark` or `light` sets it. Remembered for you with the other display choices (`~/.foldrun/code-prefs.json`). With `NO_COLOR` or output that is not a terminal there is no colour, and the marks (❯ ┃ for you, ◆ for koder, ✻ for thinking, │ for code and tools) tell them apart |

| Type | What it does |
|---|---|
| **Give it a job** | |
| `/plan <task>` | the agent reads the folder and says how it would do the task: which files, which commands, what could go wrong. Nothing is changed, run or sent in that turn — every such call is refused without asking. On this computer |
| `/goal <what must be true>` | sets a goal for the session, e.g. `/goal the tests pass`. The agent works toward it and ends each reply with whether it is met; while it is not, the session sends it on by itself, up to 8 turns in a row. On this computer it asks before each change and command (what you already allowed with "always" stays allowed); in the cloud each turn's patch is yours to apply, and a patch you do not apply, a stopped turn or a failed one hands back to you. Ctrl-C stops it. When it first says the goal is met, one more turn checks it from the start before that is accepted. The agent still judges its own goal, so look at the result. `/goal` shows it, `/goal clear` drops it, `--continue` keeps it (not its check). **With your own check:** `/goal --check "npm test" the tests pass` shows the command and asks once; each time the agent says the goal is met the command is run in the folder, and the goal is met only when it exits 0. A failing check's output goes to the agent and it carries on (within the 8 turns); a check that takes over 10 minutes is stopped and the goal waits. Ctrl-C stops a running check and the goal waits. On a pass the session lists the files the agent used Write or Edit on since the goal was set — the agent can change the tests a check runs, so look. The check always runs on this computer: after a cloud turn, on the folder as the applied patch left it |
| `/review` | the agent reviews what is changed and not committed (staged, unstaged and new files), and changes nothing. On this computer only — the cloud's copy has no git history, so `/where local+cloud` first. It looks at the changes through its own tools, each asked like any other |
| `/init` | the agent writes this folder's `AGENTS.md` (or brings it up to date): what the project is, how to build, test and run it, its conventions |

| Type | What it does |
|---|---|
| **What it can use** | |
| `/permissions`, `/permissions reset` | what you allowed for the session with `a`; reset asks again |
| `/permissions strict` | on this computer a few commands that only look run without a question: `pwd`, `date`, `ls`, and `git status`, `diff`, `log`, `show`, `ls-files`, `rev-parse`, `branch` — only in a plain form (one command, no pipe, redirect, quote, variable or glob, no path outside the folder), with only the options foldrun names, run in the session's folder with git's hooks, monitor program, signature check and outside diff tools off. A git lookup is asked after all when the folder is not the repository's own top, when the repository's config names anything beyond the plain settings (a filter, an include), or — for `status`, `diff` and `ls-files` — when a filter program such as Git LFS is configured. `ls` is asked for a path that leads out of the folder through a link. Anything else is asked. `strict` asks for these too; `/permissions relaxed` goes back. The choice is kept for this computer, as bypass is (FOL-397); `/permissions relaxed` or `reset` ends it. |
| `/permissions bypass` | **nothing is asked** on this computer: file changes, commands, a sub-agent's calls, and commands outside the sandbox (`bash_outside`) all run unasked, as you, with your full access — like Claude Code's `--dangerously-skip-permissions`. The sandbox stays as it was for the commands that use it. The status line starts with **BYPASS** in red while it is on. **The choice is kept** for this computer (FOL-397): every new session at a terminal, `/resume new` and a resumed conversation start in bypass, and the start screen says **BYPASS** in red. `/permissions relaxed` or `strict` turns it off and keeps that instead; `/permissions reset` forgets it. A script's turn (`-p`) never starts in it. **No question at all** (owner, 27 Nov 2026, FOL-411): every yes/no foldrun code would ask is answered yes, with one grey line saying which — sending files the cloud has not had (*send it?*), putting a cloud turn's or a cloud job's changes into the folder, another session's message into a turn, `git init` for the cloud, an agent's `size:` over what this computer allows, waiting for the plan's reset, starting an MCP server, and the questions of `/rewind`, `/goal … --check`, `/permissions sandbox off` and a project rename. A kept bypass answers the start's questions too (making the project or its coder agent). A question the agent itself asks you (`ask`) still waits for your answer. A yes given by bypass is not kept: after `/permissions relaxed` new files are asked about again. A `/plan` turn still changes nothing, and a script's turn (`-p`) still takes only `--yes` |
| `/permissions web ask\|bypass` | whether the agent's web calls are asked first, kept for you in every session. **bypass** (the default): search, fetch and a browse in the cloud run without a question; **ask**: each is asked first. A browse on this computer is always asked — it acts as you, in your Chrome. Search and fetch run on foldrun's servers inside a model call, so with **ask** in the cloud only the browse can be asked; use `/where web here` to have every search and fetch asked. A `/plan` turn sends nothing. |
| `/permissions rm <n>` | **always in this folder.** At a command's question on this computer, `f` keeps a rule for the folder: from then on, in every session there, what the rule covers runs without a question. You are asked which rule before it is kept — **exactly this command**, or **every command that starts with** its first word or two (`npm test`, `git status`; a second word counts only when it reads as a subcommand, not a file or an option). A start is never offered for a program that runs another (`sh`, `bash`, `sudo`, `env`, `xargs`, `find`, `ssh`…), nor for an interpreter on its own (`python`, `node`, `npx`, `make`…): those can be kept only as the exact command. A command joined from several (`&&`, `\|\|`, `;`, `\|`) runs unasked only when **every** part is covered. Some commands are never covered, whatever the rules say, and are asked each time: one with `$(…)`, backticks, `$'…'`, a subshell or a group, or the shell's own grammar (`if`, `for`, `{ …; }`, `time`, `coproc`); one left in the background (`&`, `&>`); a here-document; control characters, a space that is not a plain one, or more than one line; a redirect to a file outside the folder (`/dev/null` and the command's own streams are fine); and a joined command that changes directory, names its command another way (`command`, `eval`, a variable, `X=1 …`) or redirects to a file at all. A rule allows the command as written, not what its scripts contain: `npm test` kept is `npm test` whatever `package.json` says by then — without the sandbox a change to that file is still asked. Rules are kept in `~/.foldrun/code-permissions.json`, by the folder's real path, readable by you alone — never inside the folder, so a project cannot bring its own. `/permissions` lists them with numbers, `/permissions rm <n>` removes one, `/permissions reset` leaves them (it forgets the session's `a` answers). `/permissions strict` does not use them, and a sub-agent's commands are always asked. With the sandbox on, a command inside it is not asked anyway, so the rules matter with `--no-sandbox` (or where the sandbox cannot start and you chose to go on without it). A command sent **outside** the sandbox (`bash_outside`) can never be kept: it is asked every time. If the rules file cannot be read, nothing is covered and no rule is added until it is mended or removed |
| `/permissions sandbox [on\|off\|allow <site>\|deny <site>]` | the sandbox the agent's commands run in **on this computer**, on macOS, Linux and WSL2 (on Linux it needs the `bubblewrap` package; the message says so if it is missing). It is on by itself, put up at your first message. Inside it a command can **write** only in the folder and a private temp folder (never git's hooks or config), can **read** everything but where keys are kept (`~/.ssh`, `~/.aws`, `~/.foldrun`, …) and starts without the variables of your shell that hold keys (`GH_TOKEN`, `AWS_SECRET_ACCESS_KEY`, a `DATABASE_URL` with its password, the ssh agent — `/permissions sandbox` names the ones left out), and can reach **only** the built-in list of package and code sites (npm, PyPI, GitHub, …) plus the ones you add. So a command inside it runs **without a question**, as in Claude Code; `/permissions strict` asks for each anyway, and a sub-agent's are always asked. Changes to files (Write, Edit) are asked as before. When a command needs to leave it — a push with your keys, a file outside the folder, a site that is not allowed — the agent asks to run it outside (`bash_outside`): the command is shown whole, marked **OUTSIDE the sandbox**, and asked every time; there is no "always" for it. It fails closed: where it cannot be put up (the `bubblewrap` package missing on Linux, Ubuntu 24.04's AppArmor rule — the message says what to install — or Windows without WSL2) no command runs and no file is changed until you choose `/permissions sandbox off`, `--no-sandbox` or `/where cloud` — the turn still answers: the agent reads and searches the folder, and each command or change it tries is refused with the reason, never asked first (a folder that holds or sits in a place keys are kept, such as your home folder, is not read either). Verbs: `/permissions sandbox` (what it lets through), `allow <site>` / `deny <site>` (yours, this session; `*.example.com` works), `off` (asked; every command is then asked and runs as you), `on`. Not inside it: the `!commands` you type, a goal's check, and an MCP server at a web address — those are yours. An MCP server that is a program runs inside it; with the sandbox off it would run as you, which is a separate yes. Off for a script by your own environment only: `FOLDRUN_CODE_SANDBOX=off`. Known limits: on macOS a process that leaves its session keeps the rules it started with; what an existing git hook runs is project code A command inside that reaches a site not on the list is **asked about by the site's name while it runs** (*a command inside the sandbox wants to reach commons.wikimedia.org — allow?*): a yes lets it through, still inside the sandbox, and keeps the site for the session, as `allow` does; a no refuses it for the rest of the turn. Only a plain site name on ports 80 and 443 is asked about — an address, `localhost` or another port is refused, and nothing is asked between turns or in a script's turn (`-p`). A command the agent starts in the background (Bash `run_in_background`, for a dev server or a watcher) is asked like any command; reading what it printed, waiting for it and stopping it are never asked; text it types into the job's input is shown whole after `>` and, with the sandbox off or under `strict`, asked every time with no always. Background jobs end with the turn. A command inside the sandbox cannot listen on a port, so to test the app it is building in the browser the agent starts the dev server with `bash_outside` and `run_in_background` (asked, job `o1`), opens `http://127.0.0.1:<port>` with the web tool and stops it after. Starting it ends whatever commands inside the sandbox left running; while it runs, every call that is ever asked is asked again — no earlier always or folder rule stands, and commands inside the sandbox are asked too — because the server can run what changes in the folder as you. |
| `/setup`, `/setup instructions` | `/setup` opens a list of what the agent reads and reaches here: Instructions, Skills, Sub-agents, MCP servers, Extra folders, Check setup. `/setup instructions`: the instruction files the agent reads here, and how big each is |
| `/setup skills`, `/<skill> [what to do]` | the folder's [skills](#what-the-agent-reads-in-your-folder); a skill's name uses it for this message |
| `/<command> [words]` | one of the folder's own commands (`.claude/commands/<name>.md`): its text is the message, `$ARGUMENTS` what you typed after the name |
| `/setup agents` | the sub-agents the agent can hand a job to with its `agent` tool. A sub-agent starts with an empty context, and only its answer comes back. **On this computer**: `explore` (reads only — never asked, and refused outside what may be read) and `general` (the six tools), plus your own in `~/.foldrun/agents/<name>.md` and the folder's `.claude/agents/<name>.md` (frontmatter `name`, `description`, `tools`; then its instructions — tools never wider than Read, Write, Edit, Glob, Grep, Bash; a built-in name is never replaced, yours comes before the folder's). One that can change or run things is asked at each call with its source shown, and each of its changes and commands is asked again — an "always" you gave the session does not reach into it; its edits are in `/undo`. **`sandbox: own`** — the field a cloud agent's file uses, at the top or in `guardrail:` — gives the sub-agent a sandbox of its own on a private copy of the folder (the files git would list, never `.env` files or links): it runs as a separate process with a short list of plain variables, its commands run unasked inside walls on that copy alone, this folder and foldrun's own folders cannot be read from inside them, and sites off the sandbox's list are refused. What it changed comes back as one patch (a new file this folder's ignore rules leave out does not come back), which you are asked about with the diff (**d**, **f** file by file) before anything goes into the folder; under `-p --yes` it goes in, under `-p` alone it is kept and not put in. At most two such workers run at once on the computer, across every session; a third waits for a slot. A stop ends everything the worker started; the patch is taken only once nothing of it is left. Anything that would not stop, or anything still holding its copy, keeps the slot held, and nothing it changed is taken. The copy of a session that crashed is removed by the next worker. It is refused before it starts, never run with less: with the sandbox off, in a `/plan` turn, in a folder not in git, with MCP servers of its own, or on a Node older than 22.13 (its built-in SQLite holds the lock the slots are shared under). **Its own MCP servers**: a definition may name servers with `mcpServers:` — the same field, in the same shape, that a cloud agent's file uses (name → `command`, `args`, `env`, or `url`, `headers`), so the file means the same when it is deployed. Here such a server starts for that sub-agent's job only and is stopped when the job ends; its tools go to that sub-agent's conversation and never into the session agent's context (`/status context` says so, and `/setup mcp` does not list it). Nothing starts without your yes to that server for that sub-agent — the question names the sub-agent and shows what would run, and a file in the folder gets no yes by being there. **y** is for that one job; **a** keeps the yes for that server of that sub-agent on this computer until its entry, its program or a script of the folder it starts from changes. `/setup mcp` lists these servers as `<sub-agent>:<server>` with whether a yes is kept, and `/setup mcp forget <sub-agent>:<server>` takes it back. A definition may have none of the six tools and only its own servers (`tools: []`). Each of its tool calls is asked. A secret is handed by name (`${NAME}`, from your environment) in `env` or `headers` only; a server this computer cannot start as written (a secret in the address, say) stops the job before it begins, and the agent is told why. **In the cloud**: `/setup agents` also lists your project's agents, which a cloud job without the folder runs as (`cloud_jobs` with `folder: false`; see [Cloud jobs, from this computer](#cloud-jobs-from-this-computer)). The `agent` tool itself works on this computer only. At most 8 sub-agents and 120 of their model calls for one message |
| `/setup mcp` | MCP servers for the agent on this computer. They are named in `.mcp.json` in the folder (the project's, the shape other coding tools read) and `~/.foldrun/mcp.json` (yours; a name in both is yours). **Nothing starts without your yes to that server**: `/setup mcp on <name>` shows what would run now — the program as found on your PATH and its arguments, or the address; the names of the variables and headers it is handed, never their values; the scripts of this folder it starts from — and asks. The yes is kept (`~/.foldrun/code-mcp-approved.json`) for exactly that: a changed entry, program or script stops the server and asks again. A stdio server runs inside the session's sandbox (`/permissions sandbox`; as you, with no sandbox, when that is off), for the session, started with the plain names of your shell (`PATH`, `HOME`…) and what its entry's `env` names — never this session's keys. A remote server (`"type": "http"` or `"sse"`, a `url`) is reached through the same sandbox's site list: its site must be allowed (`/permissions sandbox allow mcp.example.com`), or the connection is refused there; with the sandbox off it connects directly, as you. **Every tool call is shown whole and asked** ("always" covers one tool for the session); a server's claim that a tool only reads is not taken, and what a server says about itself is shown to you (`/setup mcp tools <name>`), never given to the agent as instructions. A secret is never written in these files: `"env": {"TOKEN": "${TOKEN}"}` or a header `"Authorization": "Bearer ${TOKEN}"` reads it from your environment when the server starts; a program's arguments and an address may read only `${HOME}`, `${USER}` and `${FOLDRUN_PROJECT_DIR}`. Verbs: `/setup mcp` (list), `on`, `off`, `restart`, `tools`, `forget <name>` (takes the yes back), `never` / `allow <name> <tool>`, `add <name> [--project] [--env NAME]… -- <program> [args…]`, `add <name> [--header "Name: ${VAR}"]… <https address>`, `rm <name> [--project]`, `login <name> [--client-id <id>]`, `logout <name>`. **Signing in with OAuth**: a server at an https address that has your yes (`"type": "http"`; not SSE, not a program) may sign in instead of taking a token in a header. `/setup mcp login <name>` finds how it signs in from its address alone (its protected resource metadata, then its authorization server, which must offer PKCE S256 and say who it is on its answers), registers koder there when the server allows it (or uses `--client-id` for an app you registered with the redirect `http://127.0.0.1/callback`), shows where it signs in and what it asks for, and opens your browser; the answer comes back to `127.0.0.1` on this computer. The token is for that server only (RFC 8707), kept in `~/.foldrun/code-mcp-oauth.json` (readable by you alone; never in `.mcp.json`, the conversation or anything the agent sees), and renewed when it runs out — one session at a time, so two sessions never spend the same refresh token. A sign-in belongs to that entry — this folder, its file, its name and address — so the same server named in another project is not signed in by it, and a sub-agent's own servers never use it. A token the server refuses mid-session is renewed and the request sent again only when it changes nothing; a tool call is never sent twice (you are told it may not have run). `/setup mcp logout <name>` deletes the token on this computer, and so do `forget` and `rm` (a yes given again never brings an account back by itself). A new sign-in, or a sign-out, asks again about tools you allowed with "always"; a server signed in again in another session is used by this one after `/setup mcp restart`. A server that did not start for want of the sign-in starts once you are signed in. Only https addresses sign in. Not yet: a server that requires pushed authorization requests, revoking at the server on logout. An entry that sends its own `Authorization` header cannot also sign in. Limits: 100 tools a server, a call 10 minutes unless the entry sets `timeout` (ms), no redirect followed, no resources or prompts; `/setup mcp restart` reads a changed tool list. A `/plan` turn starts and offers none. **In the cloud** the agent has the MCP servers its own definition names (`mcpServers:` in its `agent.md`, secrets from the vault); the agent on this computer reaches them by handing that agent a job (below) |
| `/setup dirs [path]` | another folder the agent on this computer (and its sub-agents) may **read** without asking, for this session. A change there is still asked every time, `/undo` does not cover it, and it is not sent to the cloud. Refused: the disk, your home folder, and anything that holds or is inside where keys are kept (`~/.foldrun`, `~/.ssh`, `~/.aws`, `~/.gnupg`, `~/.config`…). `/setup dirs` lists them; `/setup dirs --rm <path>` takes one away. Before a later cloud turn is told what was said in turns that read there (or used an MCP server), you are asked |
| `/setup check` | checks what a session needs and says each plainly: Node, git, whether the folder is a repository, its instruction files, the platform, and whether your sign-in reaches the project and its agent. Changes nothing |

| Type | What it does |
|---|---|
| **Changes** | |
| `/diff` | what is changed in the folder now; in a folder with no git it says so, and `/undo` takes back what the agent changed on this computer |
| `/undo` | everything that can be taken back, newest first: the last patch applied from the cloud, and each turn on this computer. Typed alone with nothing applied from the cloud, it lists the turns |
| `/undo patch` | take back the last patch this session applied (refused if the folder changed since) — exactly what went in, so after a patch taken file by file, those files only |
| `/undo <turn>` | takes back what the agent's Write and Edit changed on this computer. `/undo` lists the turns of this conversation that changed files; `/undo 3` shows what would be put back for turn 3 and every turn after it, and asks. A copy of each file is kept (in `~/.foldrun/code-checkpoints`, yours alone, the last 20 turns, 50 MB) just before the agent changes it, and the file is looked at again right after. It is strict: a file is put back only if nothing but the agent's own recorded writes touched it since — one file changed by you, a command or another program stops the whole rewind before anything is changed, and there is no force. Not covered: what a command (`Bash`) changed, a patch from the cloud (`/undo`), files outside the folder, links, files over 5 MB. The conversation stays; the agent is told what was put back |

| Type | What it does |
|---|---|
| **Conversations** | |
| `/resume [number\|all]` | the earlier conversations of this folder (the last 100 that `/resume new` left; the list shows the newest 20, `/resume all` every one), then the project's conversations in the cloud that this folder does not keep (marked so; the agent reads their turns from the platform), each by its name — what `/rename` called it, else its first message — and its date. Typed alone, the list takes typing: what you type narrows it to the rows holding every word, under a first row that runs `/resume find` with them (↑/↓ still move, Esc clears what is typed, then leaves); `/resume 2` goes back to one, on the side it was last worked on, and keeps the current one in its place; what you allowed with "always" is asked again. Each side reads its own conversation again; what the other side did in it is not retold |
| `/resume new` | a fresh conversation |
| `/resume find <words>` | find a conversation of this folder by what was said in it, and go back to it. It reads the whole text kept on this computer — what you wrote, what the agent answered, tool calls and what they printed (an error a command printed is found though nobody typed it) — never the model's thinking. Every word must be on one line, in any case; `"a phrase"` in quotes is one word. Each match shows the conversation's name, its date, the turn among those kept on this computer (`local turn 3`: turns made in the cloud are not counted, nor ones summarised away), who the line is from, and the line; type its number to go back to that conversation on this computer, Enter to stay. A conversation gone back to is read again whole by the agent, so its answers are asked about before they go to the cloud. Only conversations worked on this computer are searched: a turn in the cloud keeps its conversation on the platform. Where a long conversation's older part was summarised, the summary is what is searched. Conversations from before foldrun 30.6 are found once a turn has been made in them again |
| `/rename [name]` | the one rename. `/rename <name>` names this conversation (80 characters at most) on this computer and on the platform, so `/resume`, `/resume find`, `foldrun sessions`, `foldrun sessions search` and the dashboard's Conversations show the same name wherever it is worked on. Typed alone it opens a list: **This conversation…**, or **This project…** — which warns first that every webhook URL of the project changes (as `foldrun workspace set name` does), renames it, names the flows whose URLs changed, and the session goes on under the new name |
| `/compact [what to keep]` | summarises the conversation of the side you are on, and the next turn there starts from the summary; what you type after it is what to keep in particular. **On this computer** it is one summary turn of the kept conversation; if it does not finish, the conversation stays as it was. The same summary is made by itself while you are away, just before the cache expires (see `/status compact`). **In the cloud** it sends one run of the conversation with `compact: true` (no folder is sent): the agent writes a checkpoint summary with no tools, billed like any run, and later turns of that conversation start from it instead of losing their oldest turns. It says "cloud conversation summarised — the next cloud turn starts from it" (and "N earlier turns were not in it" when some were too old to fit); if it fails or is stopped (Ctrl-C), the conversation is as it was, and on a platform without it, it says so. A summary whose outcome is not known yet (its answer was lost) is checked by the next `/compact`, which never starts a second one. The platform also summarises a cloud conversation by itself when its earlier turns no longer fit what a turn is given (20 turns or 32,000 characters) |
| `/export copy`, `/export [--thinking] [file]` | the last reply to the clipboard; the session's messages and replies to a file (never over one that is there; `--thinking` adds the summaries `/model thinking` showed) |
| `/todos` | the session's todo list. The agent keeps it (`todo_write`) when a job has several steps, and it is shown as it changes; `/todos add <step>`, `done <n>`, `rm <n>`, `clear` are yours. It is one list on both sides: a cloud turn is handed it and ends its answer with it as it then stands. Kept for `--continue`; 50 steps at most |
| (the agent asks) | on this computer the agent may ask you something mid-turn with `ask_person`, the tool a deployed agent's `tools: [ask]` gives: the question, then its choices as a list (↑/↓, Enter or a number, "type my own answer" last) or a line to type. Refused in a `-p` turn and for a sub-agent. In a cloud turn, an agent with `tools: [ask]` asks the same way: its question appears here as a list, and your answer goes to the run, which carries on; answered elsewhere (the dashboard, `foldrun answer`) it is taken off the screen. In a `-p` cloud turn the question is written to stderr with the `foldrun answer <run> --question <id>` that answers it, and the turn waits for it. |
| `/queue [edit <n>\|rm <n>\|clear]` | messages waiting for the turn to end. While a turn runs, type a message and press **Tab**: it is queued, shown as a numbered row under the working line (`⏭ 2 and list them by size`), and sent as a message of its own when that turn has finished — the next one after that turn, in the order queued. **↑** (or Tab) on an empty line takes the last one back to edit; `/queue edit <n>` takes back any one. Tab puts an edited message back in its own place. It is the same on this computer and in the cloud (Enter is different: on this computer it sends what you typed *into* the running turn; in the cloud it queues it, as Tab does). A turn that was stopped or failed — or, in the cloud, whose patch you did not apply — sends nothing by itself, and nothing is joined: the first waiting message (or command) is put on your line, and the rest stay in the queue, each its own, in the order typed, and go one by one after the next turn that finishes (`/queue clear` drops them). A message you sent with Enter that the agent did not get to before the turn ended is kept the same way, in the queue where you typed it. A queued `/command` runs as if typed, except the queue's own: `/queue`, `/queue rm <n>` and `/queue clear` typed during a turn act at once. A `/command` typed with Enter during a turn is never sent to the agent: what only shows or reads runs at once beside the turn, and the rest waits for the turn to end, as a queued message does (see below). Tab counts only as a key pressed on its own — a tab inside pasted text queues nothing. With a `/goal` set, what you queued goes before the next turn the session would send by itself. At most 20; not kept when the session ends |

| Type | What it does |
|---|---|
| **Status** | |
| `/status` | the session: id, turns, spend, model, effort, where it works, cloud jobs, idle compact (on or off, and when it last ran), the account it runs as, the foldrun version (and a newer one ready for `/update restart`), agent, platform, last run |
| `/status cost` | what the session has spent |
| `/status explain` | where it went, the largest first: one row for each thing that used the model — a turn on this computer, a sub-agent's job, a turn in the cloud, a cloud agent — with the model that served it, model calls, tokens read, the share that came from the prompt cache, tokens written to the cache, tokens out, cost and who paid. Below it the totals, and the one biggest cause in a sentence. A cache miss is measured, not guessed: when the turn before left a conversation in the cache and less than half of it was read back, the turn is named, with how long had passed — the likely reason is offered as likely. A cloud run's cost is what its record holds, and those rows add up to `/status cost`; who paid is read from the run (the account's credits, your own model key, or the gateway's meter). A turn on this computer is metered at the gateway by the key, not turn by turn, so its cost is worked out from its tokens at the listed prices (`foldrun usage rates`) and marked `≈`: an estimate. It counts what a stopped or failed turn had already used. The rows are kept on this computer (`~/.foldrun/code-cost/`, one file for a conversation of a project in a folder); in a session they are the ones since this terminal opened it |
| `/status tips on\|off` | token hints: one line before a turn that would read the whole conversation again — back after the cache expired (an hour on foldrun's API), a new `/model`, a change to effort, `/model thinking` or the MCP tools, a move between this computer and the cloud, a conversation over about 120k tokens, a message over about 20k tokens — with its size, its cost at the model's listed price and the cheaper way (`/compact`, `/resume new`, a path instead of a paste). Each kind once a session; `/status explain` lists the ones given; off is kept for you in every folder. See [Saving tokens](#saving-tokens) |
| `/status compact on\|off` | idle compaction, on by default: while the prompt waits after a turn on this computer, a conversation of at least 20k tokens is summarised, with the same summary turn as `/compact`, five minutes before its cache expires (55 minutes after the last turn on foldrun's API), so the next message reads a summary instead of the whole conversation at full price. It never runs during a turn, a list or a question, or while you have typed something you have not sent; pressing a key or sending a message stops it and the conversation stays as it was. Once per idle period; never in `-p`, headless or without a terminal; never for a cloud conversation (the platform compacts those itself). One dim line says what happened: `… idle 55m: the conversation was summarised before its cache expired (180k → 9k tokens)`. Off is kept for you in every folder. `FOLDRUN_CODE_IDLE_COMPACT=0` turns it off for one session; `FOLDRUN_CODE_CACHE_TTL_MS=<ms>` is the cache lifetime the hints and idle compaction assume (default one hour; it runs at that less 5 minutes, or at half of it under 10 minutes — a short value is how to try it) |
| `/status usage` | your foldrun plan, the plan credit left and when it resets, and bought credit left. `foldrun usage` has the tables by project, model and day |
| `/status context` | what fills the agent's context: foldrun's own instructions, the folder's `AGENTS.md` / `CLAUDE.md`, the skills list, the conversation so far, and what the last turn read — "read 126k tokens (118k cached) in 5 model calls". Every model call of a turn reads the whole context again; what is cached is billed at the model's cached rate. On a `--continue`d session the conversation's size shows after your first turn |
| `/status line on\|off` | the status line under the prompt, dim, while it waits for you: the conversation's name (`/rename`), its id, the model, effort, the conversation's size in tokens, how long its cache has left (or that it expired), where it runs and what it has spent. On a narrow terminal it goes onto a second or third row, broken between fields; it hides while the `/` list is open or the line is longer than a row. On by default; off is kept for you in every folder |
| `/status jobs on\|off` | the background jobs while a turn works, a row each under the working line, each with its own spinner: where it runs (`here` in the sandbox, `outside the sandbox` for `bash_outside`, `cloud` for a cloud agent), what it is, how long it has run and its id (`b1`, `o1`, a run id); four at most, the rest counted. Every running sub-agent, here or in the cloud, has an **Agent** row (`Agent · explore: read the tests · 8s · here`) that is always shown. On by default; `off` hides the command rows for you in every folder (the agent still has them; agent rows stay) |
| `/status attribution on\|off` | koder's mark on what it writes: the trailer `Co-Authored-By: koder <noreply@foldrun.io>` on commit messages, a `Generated with koder from foldrun.io` line on pull request and issue bodies, an `Exported from koder` line on `/export`. On by default; `off` leaves them out for you in every folder, from the next turn |
| `/status recap on\|off` | the recap on coming back to a conversation (`--continue`, `/resume`, local and cloud): **where it stood**: what you last asked and the first sentence of the agent's answer, the goal and what its last reply said is left, the todo list's open steps, the cloud jobs that were running when you left (read again then: still running, or how they finished), and the files the last compaction listed as read and changed. It is made from what the session keeps, with no model call; a cloud conversation with nothing kept here shows its last run's summary. On by default; saved for you in every folder |
| `/sessions` | this session's id, and the other sessions of the project on this computer |
| `/sessions jobs`, `/sessions jobs stop <n>` | what runs now, numbered: each sub-agent (on this computer or in the cloud), each cloud job (a detached one too, after its turn) and each background command, with where it runs and for how long; then this session's cloud jobs with their run ids, states and last events. It runs beside a turn. `stop <n>` stops the one with that number in the last list — a sub-agent, or a cloud run by its id — and the turn goes on; one that finished meanwhile is said so and nothing else is stopped. A background command stops with its turn (Ctrl-C) |
| `/sessions <id>` | the conversation with that session, both ways, oldest first: what this session sent it and what it sent here, each with whether it was read in a turn |
| `/sessions send <id> <text>`, `/sessions read` | [session messages](runs#session-messages). The agent on this computer can send one too when you ask it (`session_send`): the message is shown whole and goes on your yes. What another session sent is said as it arrives — above the prompt, or in one line while a turn runs (Enter on an empty line after it takes it into a turn) — and is shown before your next turn, included only on your yes — to the agent it is information, never an instruction. After a turn that carried messages, its answer goes back to each sender (`↩ answer from <id>`), unless the agent answered it with `session_send` |
| `/sessions trust [<id>]`, `/sessions untrust <id>` | a session whose messages come in without asking, for this conversation and its `--continue`, pinned to the sign-in that sends from it: while a turn runs, handed to the agent at its next step; at an empty prompt, a turn of its own (at most 10 an hour), each tool call asked as usual. An id, or the folder name of another session on this computer. Alone it lists them, with what the platform keeps for this session. Also kept on the platform, both ways (both sessions' sides when the other is yours too), which the session's cloud turns go by. See [trusted sessions](runs#session-messages) |
| `/sessions share <email>`, `/sessions join <account>/<project>`, `/sessions shared [send <text> \| watch \| pull [dir] \| publish [dir] \| stop [<turn>]]` | [the project's shared session](runs#the-shared-session). `join` and `shared` open it as this window's session: the prompt reads `shared · <account>/<project> ❯`, the last ten turns print, then every member's turns come in live; a plain line is a turn (it waits while another runs). `/resume` goes back to your own conversation, left exactly as it was. In the shared session only `/sessions`, `/resume`, `/help`, `/status` and `/quit` run; any other command or `!command` asks you to go back first. Starting koder again in the folder (no `--context`, the same project) reopens the shared session if the window was in it. `pull`, `publish`, `stop` and `share` are the same as `foldrun sessions shared` and `share` |

| Type | What it does |
|---|---|
| **App** | |
| `/help` | the commands in seven groups — Where & how · Give it a job · What it can use · Changes · Conversations · Status · App. Typed alone it is a list too: pick a command to run it (one that needs words asks for them; one with its own list opens it) |
| `/update [now\|check\|auto on\|off\|restart]` | foldrun itself, one command. Alone it opens its list. `now` installs the latest release — a new major included — and starts again on this folder, place, account, agent and conversation; `check` only asks npm and says whether auto-update is on; `auto on\|off` turns the daily update on or off for every foldrun on this computer (as `foldrun update --auto`); `restart` starts again on the installed foldrun, how a session left open takes a newer one it was told is ready (`foldrun 31.3.0 is ready — /update restart to use it`). `now` and `restart` typed while a turn runs are queued for after it (behind what was queued already); the sandbox setting and strict approvals go on as they are now; `FOLDRUN_NO_AUTO_UPDATE=1` turns the look and the notice off |
| `/quit`, `exit`, `quit`, Ctrl-D | leave; `foldrun code --continue` comes back to the same conversation |

| Type | What it does |
|---|---|
| **At a question** | |
| *(when the plan's allowance is used)* `wait here and carry on at <time>?` | a turn that stops because your plan's allowance is used offers to wait. On **y** the open session waits — a countdown, **Ctrl-C** stops it — and at the reset asks the platform again and sends the turn **once**: your own message when nothing of it had been sent (a turn refused before it began, or a cloud turn refused before its run started), or, when the turn had already begun on this computer, a note telling the agent to carry on from what it had done. A turn that stops on the allowance again is not sent a second time. `y 2` also stops that turn at about $2 — an estimate at listed prices, kept for a turn on this computer only: its own calls and its sub-agents' are counted, a model with no listed price stops it, and it starts no cloud agent (whose cost the ceiling could not count). It is the session that waits: nothing is scheduled with the system, no background job is started, and closing the terminal ends the wait. Pay as you go (`foldrun billing pay-as-you-go on`) carries on at once instead |
| *(at* `apply it?` *)* `f` | take a cloud turn's or a cloud agent's patch file by file, when it changes more than one. Each file is shown with git's stat and asked about: **y** takes it, **n** leaves it, **d** shows its diff first. The files taken are joined into one patch again, checked by git (a file that cannot stand without a refused one is said, and nothing is applied), shown as a stat, and applied on a last yes. The whole patch is kept in a file. The agent is told which files are in the folder and which you refused, so it does not build on a change that is not there. A file goes in whole or not at all: parts of one file are not offered |

Type `/` and the commands show under the line, each with what it does; go
on typing and the list narrows (the folder's own commands and skills are in
it). ↑ and ↓ choose, Tab puts the chosen one on the line, Enter runs it, Esc
puts the list away. A message that itself starts with a slash is written `\/…`.

#### What the agent reads in your folder

- **`AGENTS.md` and `CLAUDE.md`** (also `.claude/CLAUDE.md` and
  `CLAUDE.local.md`), from the repository's top down to the folder you
  started in, the nearest last. On this computer their text is part of what
  the agent is told at every turn (40,000 characters a file, 100,000 in all;
  a longer one is cut and the agent reads the rest when it needs it). In the
  cloud the files are in the agent's copy, and its first message names them
  to read, and the paths of the skill files (only those the upload takes, as the preview listed them). Only their words: a folder's settings and hooks are never loaded.
  A file linked to another of them is read once.
- **Skills**: a folder with a `SKILL.md` (frontmatter `name:` and
  `description:`, then the procedure) under `.claude/skills/`,
  `.agents/skills/`, `skills/`, `library/skills/` or a project's own
  `workspaces/<project>/skills/`. The agent is given each skill's name and
  description and reads the file when a task matches; `/<skill>` asks for
  one by name.
- **Commands**: `.claude/commands/<name>.md` is `/<name>` (a file in a
  subfolder is `/<folder>:<name>`); optional frontmatter `description:` and
  `argument-hint:` show in the list.
- **foldrun itself.** The agent knows what foldrun is and how its work is
  laid out, so "set this up to run every morning in the cloud" gets a flow
  with `trigger: schedule`, `foldrun check` and `foldrun deploy`, not another
  product. On this computer it reads these docs (`docs_read` with library
  `foldrun`, free) before it answers how foldrun does something or writes a
  flow or agent file — no command runs, so nothing is asked. A deploy stays
  yours to ask for.

The agent's reply is drawn for the terminal: bold, code and lists rendered,
wrapped to the window, and what it already said on the way not repeated.
Tool calls with nothing to tell them apart fold into one line (`● Read ×3`).
While a turn runs you can type your next message, as in Claude Code: an
input line (`❯`) sits under the working line from the start of the turn,
with a hint saying what Enter does, and shows what you type — a message
wider than the window goes on to the next rows, as at the prompt (a long
one shows the rows around the cursor, `…` where it is cut). In the cloud,
Enter pressed on its own (or Tab) queues it to be sent when the turn has finished (`1 queued`) — a line break inside a paste stays a space;
it is never sent mid-turn, and nothing typed then can answer the apply
prompt, which only reads keys pressed after it asks. On this computer
(`--local`), Enter sends it into the running turn instead: the agent reads
it after the calls it is making, or, about to finish, reads it and goes on;
one it did not get to is on the line at the next prompt. Tab queues it there
as a message of its own. A line that is a `/command` is never sent to the
agent, here or in the cloud. With Enter, `/help`, `/status` (any of its
choices but `context`), `/sessions` (but `send`), `/queue`, and `/todos` and `/goal`
typed alone run at once, beside the turn; a name that is no command is said
back, as at the prompt. Every other command — `/model`, `/where`, `/diff`,
`/compact`, `/undo`, `/resume`, `/todos add`, `/quit`, the folder's own
commands and skills — waits for the turn to end (`runs after this turn`)
and then runs as typed, in the queue's order: Tab on an empty line takes it
back and `/queue rm|clear` drops it. A turn that stops or fails runs none of
them: a command queued alone is put back on your line, one queued beside
messages is kept for ↑ on an empty line (or Ctrl-R). A `/command` typed as the answer to the agent's
question is not taken as the answer either. A path (`/src/a.ts fix this`)
is a message, and `\/` in front sends a line that starts with `/` as one.
Typing `/` there opens the same command list as the prompt, under the input
line, narrowed as you type (`/per` shows `/permissions`); `@` and a path
lists the folder's files. ↑/↓ choose, Tab puts the chosen one on the line
(while a list is open Tab completes instead of queueing), Enter takes the
chosen command as above, and Esc closes the list without stopping the turn.
A paste is text: no list opens on it. One reader takes every key for the
whole session, so nothing you type is lost between the prompt, a turn and
a question: keys typed while a turn gets ready show on the input line once
it is drawn. A question (allow?, the agent's own question, an upload) comes
up over the input line, one at a time in the order asked, and not while you
are typing: it waits until a second passes with no key, so a `y` meant for
your message never answers it. A paste never answers a question (its line
breaks are spaces; Enter typed after it does), Esc is a no, and Ctrl-C stops
the turn. What you are typing
stays on the working line through a permission question and comes back after
it, and keys typed before a question is shown never answer it. Ctrl-C still stops the
turn. At the apply prompt `d` shows the whole diff before you answer. A turn you
stop with Ctrl-C, or one that fails, still offers what it had changed. ↑ and
↓ bring back what you typed before (kept in `~/.foldrun/code-history`), and
Ctrl-R searches it — type to narrow, Ctrl-R again for older, Enter puts the
match on the line to edit or send, Esc leaves the line as it was; a
line ending in `\` goes on to the next, and a paste of many lines is one
message. Ctrl-C on an empty prompt twice leaves. A paste is one message
however slowly it arrives (bracketed paste, where the terminal has it). A turn longer than 20
seconds ends with the terminal's bell (`--no-beep` for none).

`--task "…"` runs one turn and exits, for a script; with no terminal,
`--yes` applies the patch. The same three steps by hand:

```sh
foldrun agent run coder --to dev-desk --task "fix the failing test" --snapshot .
foldrun report <run-id> patch --to dev-desk            # the patch, to stdout
foldrun report <run-id> patch --to dev-desk --apply    # into this folder
```

A snapshot needs an install that runs steps in sandboxes
(`FOLDRUN_RUN_ISOLATION=k8s`); one that does not refuses the run and runs
nothing.

#### The web, in the cloud or on this computer

Working on this computer, the agent's web runs **in the cloud by default**:
search and fetch on foldrun's servers, and each browse in a fresh cloud
browser — none of them asked (`/permissions web ask` asks). `/where web here`
moves it to this computer: search and fetch from your own connection under
the same names (public addresses only), and browse with the cloud's own `web`
tool (`action: browse`, the same arguments) in a Google Chrome window you see,
once `foldrun browser setup` has run. A browse here acts as you and is asked
every time; what needs the cloud (a vault secret such as `proxy`, another
engine) is refused by name. [browser](browser#in-foldrun-code-on-this-computer)
has the table.

#### Files in a message

Name an image, a recording, a video or a document in a message — `@note.m4a`,
`@"My Scan.pdf"`, or drop the file on the terminal, which pastes its path —
and foldrun reads it on its own servers before the model sees anything
([Files to text](extract.md)): no model tokens are spent on transcribing or
reading it. For each file a list asks:

- **Into text for the agent** — only its text goes to the model, marked as a
  reading of the file, not the file.
- **Just the text** — shown in the terminal, with no model call at all;
  `/export copy` takes it.
- **…every time for images / recordings / videos / documents** — the choice is
  kept for every folder; `/permissions` lists it and `/permissions reset`
  forgets it.

Text files (`@src/app.ts`) are not read this way: the agent opens those
itself. Esc leaves the file as a path in the message. At most five files are
read from one message, each at most 200 MB.

A screenshot dragged from macOS's floating thumbnail arrives as a path in a
folder macOS empties within seconds (`…/TemporaryItems/NSIRD_screencaptureui_…`),
usually before Enter. koder copies such a file the moment its path reaches the
line, at the prompt or while a turn runs, into
`~/.local/state/foldrun-dropped/` (`$XDG_STATE_HOME/foldrun-dropped/` when
that is set to a full path). A message sent from the prompt is read from the
copy (a dropped file still there when it is sent is copied then); a message
sent into a running turn gives the agent the copy's path in place of the one
macOS empties. Copies older than three days are removed the next time koder
starts.
A file a message names that is gone with no copy, at the prompt or sent into
a running turn, is said when the message is sent (`… was deleted before it
was sent … only its path goes with this message: drop or paste it again`),
never passed over without a word; a path inside backquotes is taken for an
example and is not reported as gone.

#### How a reply is drawn

The agent writes markdown, and the terminal draws it: headings, **bold**,
`code` and lists without their marks, every paragraph wrapped to the screen.
A table is drawn as columns, each cell wrapped in its own column. When the
screen is too narrow for the columns, each row becomes a block that names
every value by its header. Fenced code is shown as written.

Every part of a turn is its own block with its own margin: the model's
thinking (`/model thinking on`), each tool line, a message from another
session, the reply and the done line. Text that wraps stays under its
block's margin, and a message keeps its own line breaks and is shown whole.

A command is **Run** wherever it runs: `bash`, `bash_outside` and a cloud
job are the same title, and the place is a quiet tag at the end of the line:
`● Run echo inside · sandbox`, `● Run echo outside · outside sandbox`,
`● Run 1 job · cloud`. While it runs, the rows under the working line say
the same (`Run · npm test · 3.2s · sandbox`; `/status jobs off` hides
them). Waiting for cloud jobs reads `● Run waiting for 2 running · cloud`.

**A command that fails says how, on a line of its own.** On a turn on this
computer the `✗` line gives the exit code (`✗ exit 2`), or how it ended
(`ended by SIGKILL`, `stopped after 2m00s: it did not finish`), and which part
of a chain failed when the shell's rules can tell: a list's status is its last
part's (`make; npm test` → `the last part failed: npm test`), as is a pipeline's
and a chain that ends in `||`; a program that was not there names itself
(`tsc was not found`). In a chain joined by `&&` any part may have stopped it,
and the line says so (`one of the 3 parts joined by && failed; the ones after
it did not run`). Where the text cannot settle it (an `exit` or `exec` before
the last part, `&&` and `||` mixed, `pipefail`) only the exit code is given.
The command's last two lines of output follow, plain, under the `✗` — never
beside it.

On a cloud turn the start line carries a quiet `cloud` marker and the calls
under it have no tag. Several bare calls in a row (no file or command to
show) print as one line with a count (`● Search the web ×2`) only when they
are the same tool, by the same agent, in the same place; a search followed by
a fetch stays two lines. A call whose resolved title is recorded (even with
metadata capture) is titled by what it did, and a replay uses it:
`● Browse`, `● Transcribe`.

A tool line ends with where its call runs when the place can vary. Local
calls print one by one, each with its tag; only the calls of a cloud turn
fold into a counted line, and those carry no tag. File tools (Read,
Find, Search, List, Write, Edit, Find symbol) and tools that only talk to you
(Ask you, Todos, Message a session, peers, history) carry no tag. A
`/where cloud` turn says it is in the cloud once; its lines carry no tag.

**The tags stand in one column.** In a terminal, every tag ends at the same
place, one cell from the right edge, however long the line before it. A
summary too long for the room before the tag goes on in the rows below,
under its first word; words are never cut, nor is the tag pushed off the
row (only a single word wider than a whole row, such as a long URL, is
broken). A terminal too narrow for even a short summary beside the tag puts
the tag on a row of its own, at the right. The working rows of running jobs
put their tags in the same column. With no terminal (`-p`, output to a pipe
or a file) a line stays plain text: `● Run npm test · sandbox`, the tag
straight after the words.

**Agents started and returned are said in words.** When the agent's reply
hands work to sub-agents or cloud jobs, one line under its tool lines says how
many and where, before each one's own row (its run id and what it was given):
`◆ Started 2 agents here and 1 in the cloud`, `◆ Started 1 agent in the
cloud`, `◆ Started 3 agents here`. Sub-agents on this computer run one after
another, in the order asked; one that is refused or not started says so in
its own row. When one ends, its line says what came of it first, then the
details: `✓ The cloud agent coder returned · cloud run #1 · run-… · 4m 52s · $0.12`, `✓ The
local agent reviewer returned · 12s · 3 model calls`, `✗ The cloud agent
coder failed: <why> · run-… · 1m 3s · $0.02`. A `/where cloud` turn says the
same of the agents its cloud agent hands work to (`◆ Started 2 agents in the
cloud`, `✓ The cloud agent fixer returned · 12s`), before the call's own line.

Every title is in [What each tool is called](tools#what-each-tool-is-called).

- `sandbox`: a command inside this session's sandbox, a
  sub-agent with `sandbox: own` (it runs in one or not at all, even after
  `/permissions sandbox off`), and the tools of an MCP server started inside
  the sandbox;
- `outside sandbox`: `bash_outside`; any command after
  `/permissions sandbox off`, and the tools of a local (stdio) MCP server
  started while it is off; the web from this computer
  (`/where web here`);
- `cloud`: search, fetch, extract and docs lookups the gateway runs (foldrun's
  own docs included, `docs_read` with library `foldrun`), the
  cloud browser, starting **and waiting for** cloud jobs (a local wait
  included), a cloud sub-agent, and the a2a tools.

It is where the call is to run, as koder resolves it, not where the agent
asked it to go. A call koder handles on this computer is printed before
koder asks you or checks it (a gateway search, fetch, extract or docs lookup
is printed after the gateway ran it): a `bash_outside` you then refuse, or a
`sandbox: own` worker that cannot start because the sandbox is off, still
names the place it was for. The words are there without colour too.

On this computer's turns no place is named for a todo, a question to you, the tools of an MCP server
at a web address (it runs on its own host), or a sub-agent request koder
cannot resolve (a cloud sub-agent the project does not have).

Tool words on lines: a sub-agent is **Delegate**, the plan (TodoWrite) is
**Todos**, the `web` tool is **Search the web**, **Fetch** or **Browse** by
its action, reading the docs is **Read docs**, LS is **List**, and
`ask_person`, `debate`, `review`, `peers_message`, `web_search`, `web_fetch`,
`foldrun_extract` (and, once it ships, `foldrun_generate`) read **Ask you**, **Debate**,
**Review**, **Message a peer**, **Search the web**, **Fetch**, **Extract**
(**Transcribe** for audio and video) and **Generate**. A cloud turn's tools
use the same titles as a local turn. An MCP tool of your own
(`mcp__acme__ask_person`) is its own name in words, never foldrun's title.

A permission question starts with the tool's title and the exact server and
tool it is for (`● Run · tool Bash`, `● Create issue · the MCP server github ·
its tool create_issue`), then what it would do.

Tool calls in `foldrun runs`, `foldrun report --calls` and `foldrun report
--tree` use the same titles (`→ Run`). `foldrun report <run> call <id>` shows
the title and, beside the call id, the name it was recorded as. `--json` is
unchanged: it keeps the recorded names (`Bash`).

#### Edits that would not parse

The agent's `Edit` and `Write` parse what a change would leave before they
write it. A change that would turn a file that parses into one that does not
is refused, and the file stays as it was. The agent is told where and why:
*not applied — app.js would stop parsing: line 12: SyntaxError: Unexpected
token '}'*. It fixes its edit before the broken file reaches a test run. A
file that is already broken may be repaired one edit at a time. A file that
is meant not to parse (a test fixture) is written with `allow_syntax_errors:
true`.

| file | checked with |
|---|---|
| `.json`, `.jsonc` | JSON with comments and trailing commas allowed; `package.json`, `package-lock.json`, `npm-shrinkwrap.json` and `composer.json` strictly. `tsconfig`/`jsconfig` and Babel's files are left alone (their readers are looser still) |
| `.js`, `.cjs`, `.mjs` | foldrun's own node (`--check`, which runs nothing), in the grammar node loads the file in: the nearest `package.json`'s `type`, either when it names none. JSX in a `.js` file goes through unchecked |
| `.py` | the newest system `python3` (`compile`, which runs nothing), only where commands run in a sandbox: inside the local walls, or in the cloud. A refusal names the Python version that checked it |

TypeScript is not checked yet: its errors come with the language-server
layer. A check that cannot finish in 3 seconds, a file over 1 MB, or a
checker that is missing never blocks a change: it goes through, with
*syntax not checked* and the reason.

## The loop, in order

```sh
foldrun check                      # after every edit. Free. Every workspace here.
foldrun tool test serp_check kw=x  # does the tool work, before a flow depends on it
foldrun run publish --task "..."   # locally, against real models
foldrun eval                       # did the change break an agent?
foldrun status --url $FOLDRUN_URL  # what differs from what is live
foldrun deploy --url $FOLDRUN_URL  # checked again server-side before it lives
foldrun invoke publish --watch     # run it there, trace streamed here
foldrun check --to publish-desk    # and is what is deployed still valid?
foldrun logs --to publish-desk     # what ran there lately
foldrun open runs                  # the same, in the browser
```

Previews of a branch come back with the GitHub and GitLab app; until then a
second project (`foldrun deploy --to leads-try`) is the place to try a
change.

## Saving tokens

Every model call in a `foldrun code` turn reads the whole conversation again. What it read
on the call before is cached, and a cached read costs about a tenth of a fresh one, so most
turns pay little for the history. A few things make the next call read it all at full price:

| What | Why it costs | The cheaper way |
|---|---|---|
| a break past the cache's life | foldrun's API keeps a cache an hour after its last use | idle compaction summarises a conversation of 20k tokens or more at 55 minutes by itself (`/status compact off` turns it off); `/compact` before you leave; `/resume new` for a new task |
| `/model` mid-conversation | a cache belongs to one model | `/compact` or `/resume new` first |
| `/model effort`, `/model thinking`, `/setup mcp on\|off` | what is sent ahead of the conversation changed | settle these at the start |
| moving between this computer and the cloud | the other side's cache is cold: its first message reads its own context at full price | stay where the work is |
| a conversation over about 120k tokens | every call reads all of it | `/compact` |
| a long paste | every later call reads it again | give the path; the agent opens it when it needs it |

The break hint is not shown when idle compaction already summarised the conversation in that break. In the cloud, the size hint says `/compact` summarises it there too.

foldrun code says so once, in one line, before the turn it applies to, with the size and what it
comes to at the model's listed price where it is known (`/status tips off` turns these off; `/status explain` lists the
ones given).

