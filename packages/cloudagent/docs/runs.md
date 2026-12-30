# Runs

A run is the record of a flow being driven from its first agent to its last:
every agent's reply, every tool call, every cost, and one line at the top that
says what happened. It is the unit of the debug loop and the thing a person
reads when they were not there.

A try marked **Not charged: this try failed because of us.** still shows
the time and tokens it used. The run API gives the reason in `tries[].ours`.
A retry that finishes successfully is charged as usual.

## The record

Each run holds its agents in group order, as `steps`: one entry per place in
the flow, so an agent that appears twice has an entry for each, told apart by
its index in `steps`. An entry carries:

| field | what it is |
|---|---|
| `status` | `pending`, `running`, `awaiting-approval`, `completed`, `failed`, `skipped` |
| `result` | everything the agent wrote, every turn joined |
| `conclusion` | the final turn alone — what it concluded |
| `data` | the parsed value, for a flow line with `output: json` |
| `events` | tool calls, script runs with their timing, verify verdicts, refusals. A tool call is a pair of events, the call and its completion; the completion carries `ms` and, from 18 Oct 2026, `bytes` — the result's length in characters, which every later turn sends again |
| `turns`, `systemPromptChars`, `stopReason` | model turns, summed across attempts; the system prompt's length in characters (it rides on every turn); why the last turn ended. With the events' `bytes`, these say where an agent's input tokens went. From 18 Oct 2026 |
| `promptLayers` | the system prompt's layers, stable ones first: `name` (`persona`, `agents.md`, `skills`, `knowledge`, `rules`, … then `memory`, `state`, `clock`), `chars`, `hash` (12 hex characters of its SHA-256) and `stable: false` on the ones that change between runs. Two entries of one agent compared layer by layer say why the [prompt cache](budgets-and-billing#prompt-caching) missed; the run page and `cloudagent report` do the comparison. From 20 Oct 2026 |
| `costUsd`, `tokens`, `computeSecs`, `startupSecs` | what it cost and how long the sandbox lived — **summed across its attempts**. `tokens` is `{ input, output, cacheRead, cacheWrite }`: `input` is all input, and `cacheRead` and `cacheWrite` the part of it the [prompt cache](budgets-and-billing#prompt-caching) served and stored. Entries recorded before 18 Oct 2026 have only `input` and `output` |
| `startup` | where the agent's first seconds went: when each start-up phase ended, in seconds since the agent started — `services` (the organization's search/browser pods up), `room` (room on the cluster to start — see [Budgets and billing](budgets-and-billing)), `applied` (sandbox created), `ready`, `files` (project copied in), `go` (agent released), `shim`, `system` (system packages restored), `driver`, `imports`, `tools` (runtime and tools built) and `model` (the model's first text or tool call). `services` can end after `ready` and `files`: the search and browser pods boot beside the agent's pod, and `go` waits for them. Only the phases the agent went through; `null` for an agent that ran in-process, absent before 17 Oct 2026. The last attempt's |
| `image` | which runner image the agent's sandbox ran (isolated runs on a cluster): `variant` `full` or `slim`, `why`, and `pod: true` when an agent that browses ran slim and browsed through the organization's browser pod ([slim images and a lost pod](tools#slim-images-and-a-lost-pod)) |
| `browserPod` | on an agent that browsed through the pod from slim: `reconnects` (tries), `reconnected` (how many got through: the call went on after it) and `closedAgain` (how many reached the pod only for the call to drop again at once, when any did); when the pod was lost, `lost` (`cause` `lost` or `needs-full`, and `detail`) and `writes` (what the agent had written by then, worded); then `fallback: "browser pod lost; re-ran on full"` when it had only read and ran again on the full image, or `failure` — `browser pod died after the step had written <what>` — when it had written and was not re-run |
| `tries` | one row per attempt, oldest first (and a `status: "lost"` row, `image: "slim"`, before the full re-run when the browser pod was lost under a slim agent that had only read — see [tools](tools#slim-images-and-a-lost-pod)): `n` (the try, numbered in the order they ran), `attempt` (the agent's attempt it belongs to, only when that is not `n` — the full re-run after a lost slim try 1 is `n: 2, attempt: 1`), `status`, `costUsd`, `tokens`, `turns`, `computeSecs`, `startedAt`, `finishedAt`, the attempt's `image` and its `browserPod` line when it had one, and the attempt's last `error` when it failed. An agent with `retry: 2` that failed twice and then passed has three rows, and its `costUsd` is all three — the run's spend and the flow's `budget:` read the agent's figure, so the figure is the total. A retry is handed what is left of the agent's own `budget:` after the failed attempt spent, and nothing left means no retry, said on the record |
| `item` | for a fan-out instance, which item this one handled |

The run's `summary` is the **first meaningful line of the last agent's
conclusion** — heading marks and bullets stripped. It is the row in the runs
list, the subject of the notification, and what a later run sees through
`recall_runs()`. Nothing declares it; the runtime asks every agent to open its
reply with one sentence saying what it concluded, and reads the line it wrote.
An agent that opens with "I'll start by…" makes all three useless.

## The run page

Every run has a page of its own, `/dashboard/<project>/runs/<run>`, and
every list, card, alert and search result that names a run opens it; the
old `?run=` links still land there. It opens on the answer: how the run
ended — status and the agent's verdict read together, so a run that
completed and reported BLOCKED shows **blocked**, not green — what it was,
its headline, when it started, how long it took, its agents and cost. If an
agent failed, its reason sits right under that, one click from that agent
(`#step-3` in the address opens and shows the agent at 3). A strip of the same
flow's recent runs, this one ringed, says whether this was a one-off. **←**
and **→** move to the older and newer run, **u** back to the list.

Below that, the agents in the run, the trace and a timeline —
one bar per agent with its tool calls marked in milliseconds, so a slow run
says which agent was slow. Every agent shows its instruction, what it was
handed from earlier groups, what it returned, its cost, and how many times it
reached for a path it was not allowed and was refused (see [Security](security)).
A **start-up** chip in an agent's header says how long it took the agent to
reach the model's first word; hover it for each phase's share. When the
organization's search or browser pod was still booting as the agent's pod came up,
`services` reads as its own lane (`services 8.00s alongside the pod`), the
pod's phases keep their own shares, and `go` says how long it was held for
the services (`go +0.10s (held 4.00s for services)`). The project's
**Observe** page and `cloudagent observe --to` roll the same breakdown up over
every agent in every run.

The page follows the run as it moves, gates included, without a reload: a
**live** dot beside the status says the stream is connected (amber while it
reconnects), and the browser tab reads the state and where the run is — `● running ·
step 3/7` — so you can switch away and still see where it is. Only the agent
that is working is open; a finished agent folds to one line with its
headline, duration, tokens (and the share the prompt cache served) and cost, and the next agent opens as it starts.
Click an agent to pin it open or shut, or use **expand all** / **collapse
all** above the column. A **json** link opens the run record exactly as the
runner wrote it.

When a run finishes, whatever its agents left in `outputs/` is archived with
it, under `runs/<id>/outputs/<agent>/`, so the next run's reset does not erase
it. Any name an agent's folder may have is kept this way (`_reviewer`,
`code reviewer`, `résumé`): the archive, the list and the download take the
same names `agents/` does. An agent's **Out** column lists its files, each opening inline (a
recording plays, a picture shows). `cloudagent runs outputs <run-id>` lists the
same files with their sizes (`--json`), `cloudagent report <run-id> get
<agent>/<path>` downloads one, and `GET …/runs/<id>/files` answers the list
with the link that serves each.

An agent's trace marks each line for what it is — the agent's words, a tool
call (its name, then what it was called with, a click from whole), a verify
result as **verified** or **verify failed**, an error, or the runner's own
plumbing (egress, timings, resources), which is dimmed. Chips above it show
only one kind, errors included; **full height** shows all of it at once. An
agent that drove a browser shows it live, then plays its recordings — see
[Tools](tools#watching-it-live-and-the-recording).

The organization's home opens on **mission control**: what is **running now**
(each run's agent and its place in the flow, and anything running over an hour flagged), what
**needs attention** (every open [issue](#issues), anything waiting for an
approval or an answer, and anything stuck), and every
desk's **last 24 runs** as a strip of cells beside how many of them
completed and what went wrong (`20/22 · 2 failed`), runs today and the
credits charged this week. Every row and every cell opens its run.

Money on the overviews — Home, the desks list, a project's flows and
agents, Observe, the runs list and a run's own page — is **credits charged**:
the ledger's line for the run, one credit to a cent. A run the ledger has not
settled yet shows its list price, marked estimated (`~` in the runs list,
"est. charge" on its page). On a run's own page that estimate is read from
CloudAgent's model door call by call (4 Dec 2026): every model and tool call
the run has finished — each retry, each `on-fail:` rescue and `sandbox: own`
job, and the attempt still going, an agent waiting on a person's answer
included — at what each call is charged, plus the run's compute at the
console's prices. Each agent shows its own part in its header, in credits:
`charged …` once the run is settled, `≈ …` until then. The provider's token cost is
not the bill; it is in each agent's tooltip, and in Usage.

Every page counts runs the same way. **Completed** is a run that ran to the
end without failing, whatever it found; the rate is completed out of
completed plus failed, and a run a person stopped is left out: its `status`
is stored as `failed`, its `outcome` (in the runs list, the run's own answer
and its wait verdict) is `stopped`, and it sends no `failed` alert (a run the
run length limit ended still does: its failure is a timeout). What the
completed runs found is counted beside it: **blocked** (BLOCKED), **problem
found** (BAD), and **nothing to do** (QUIET).

## Why it failed

A failed run says why in one sentence, the same on the run page, the runs
list, `GET …/runs/<id>` and `…/runs` (`failure`), `cloudagent runs` and
`cloudagent report`. Beside the agent's own last error (`reason`, as its trail
has it) it carries:

| Field | What |
|---|---|
| `class` | one word, from the same list the platform's operations logs count failures by: `policy_denied`, `timeout`, `oom`, `disk_full`, `model_error`, `network_error`, `user_code_error`, `not_found`, `cancelled`, `platform_error` |
| `kind` | what the message and fix are about: `memory`, `cpu`, `disk`, `timeout`, `network`, `security`, `budget`, `check`, `model`, `credential`, `stopped`, `code`, `platform`, `other` |
| `message` | the sentence |
| `fix` | what to do, or null |
| `used`, `allowed`, `unit`, `scope` | for a limit: what the agent used or asked for (null when the sandbox ended before it could be read), what it may hold, in `GiB`, `vCPU` or `s`, and whose limit it is — `step` (one agent's sandbox), `run`, `workspace`, `account`, `install` or `node` |
| `host` | for a refused site: which |

Each agent and each attempt says why it failed the same way. On one run
(`GET …/runs/<id>`), a failed agent carries `failure`, and so does each failed
attempt in its `tries`. Both have the fields above, except `agent`. An
attempt's `reason` is the last error that attempt wrote, so an agent that hit a
refused site on its first try and its `timeout:` on the second shows
`network` for one and `timeout` for the other. On the full run, an agent or
attempt that did not fail has no `failure`. The answer of a run started with
`?wait=true` is shorter: each of its `steps` has `failure` (null when that
agent did not fail) and `tries`, one row per attempt with its `n`, `status` and
`failure` (null likewise), so a try that failed before a later one succeeded
says why without reading the run again. These are worked out when the run is
read, so runs recorded earlier have them too.

What each says:

- **A limit is said in figures.** A sandbox that requests 8 GiB of memory
  under a 4 GiB ceiling starts with at most 4 GiB. If it needs more memory
  while running, the run may report *The step ran out of memory. Memory limit:
  4 GiB; last recorded peak: 3.9 GiB*. Compare the recorded limit with
  the agent, flow, project, organization, and plan caps. If the step needs more
  memory, raise the ceiling that set its limit before retrying. CPU and
  disk requests are also capped before admission. If the cluster evicts
  the pod because its machine is short on resources, the run says so.
- **A refused site is named** — your `network:` list is your own: *The step
  was refused api.example.com: it is not on this agent's network: list*,
  and the fix is the one site to add if the agent should reach it. When the
  agent's own program failed and a site was also refused on its trail, both
  are said, the program's error first.
- **A security control is generic.** *This step was stopped by a platform
  security control.* Nothing else is said — not what was seen, not how —
  on any surface; if you think it is a mistake, write to cloudagent.ir/contact
  with the run's id. Only the platform writes this (an agent's own output
  saying the words is not one).
- A budget, a stop, the model's cap or credential, a check that did not hold
  and the organization's own code each say so in their own words; anything else
  is the agent's last error as it was, classed `platform_error` — a bucket,
  not a finding that the platform was at fault.

A run that failed with no failed agent — a budget hit or a stop between
groups — says that too. Runs listed before 5 Nov 2026 say the class and
sentence but not a limit's figures until the run is read whole.

## What a run records

Every agent in a run keeps, beside its events:

- **each model call**: when it came back, how long until its response
  began arriving (from the request going out), the model, why it
  stopped (`tool_use`, `end_turn`, `max_tokens` …), its tokens with how many
  the cache served, and how many tools it called. An agent's **model calls** row
  on the run page lists them; `cloudagent report <run-id> --calls` prints them.
- **each tool call's input and output** — what the agent gave the tool and
  what came back. Open **input / output** on a tool line in the trace, or
  `cloudagent report <run-id> call <call-id>`. Each part is kept up to 65,536
  characters (the length of the whole is shown when it was cut), and an agent
  keeps at most about 4 million characters in all — past that its calls keep
  only their names, sizes and times, and the trace says so. Secrets are
  masked before anything is written, then the text is cut: the agent's own
  secrets by value (`[redacted:NAME]`) — a file secret such as a key by its
  content, line by line — then anything shaped like a key, and any private
  key block. The input is what the agent asked for; a [hook](hooks) that
  rewrote it before it ran is in the trace beside it. The content is kept
  beside the run, not in it, counts toward the project's storage, and goes
  when the run is deleted or ages out.

And the run itself says **which files it ran** — the project's latest
revision when a worker first picked it up ("ran on abc1234"; a deploy's is
its commit) — and **how long it queued** before that. An agent that runs after
an approval, or after a deploy mid-run, may run newer files than that.

A project that should keep no content writes `capture: metadata` in its
`AGENTS.md` (or the organization's): model calls, tool names, sizes and timings
are still recorded, inputs and outputs are not.

## The trace tree

A run's page opens with its **trace**: the run as one tree, each agent, each
model call it made, and each tool call under the model call that asked for
it, every line with a bar on the run's own clock. A model call shows its
model, tokens (and how many the cache served) and why it stopped; a tool call
shows how long it took and, where it was recorded, its **input / output**.
Errors are lines of their own. The tree opens on the first thing that went
wrong — a failed tool call before the agent's error line, before the failed
agent — and highlights it; **expand all** shows every call.

`cloudagent report <run-id> --tree` prints the same tree in the terminal, with
`← what went wrong` on that line, and `GET /v1/projects/<ws>/runs/<id>/trace`
answers it as JSON. Runs from before 19 Oct 2026 have no model calls on
record; their tool calls sit under the agent.

### Sending the trace to your own tracing

The same tree can go to the OpenTelemetry collector you already run —
Grafana Tempo, Honeycomb, Datadog, Jaeger, Langfuse, anything that takes
OTLP — so agent runs sit beside the services they act on:

```yaml
telemetry:
  otlp: https://otel.example.com/v1/traces   # the collector's OTLP/HTTP traces URL
  headers:
    authorization: ${OTEL_TOKEN}             # a vault secret, by name
```

In the organization's `AGENTS.md` (Settings → Defaults & policies → Observability → *Send runs to your
tracing*, or `cloudagent organization telemetry set <url> --header
authorization='${OTEL_TOKEN}'`), or a project's, which replaces the
organization's whole. Every run that finishes is sent as one trace. Resource
attributes name the organization, project, flow and run. Ids come from the
run's, so a run sent twice is one trace. Test runs are not sent.

The spans follow the [OpenTelemetry GenAI semantic
conventions](https://github.com/open-telemetry/semantic-conventions-genai)
(agent spans and client inference spans, as of November 2026; the spec is
still marked *Development*), so a GenAI-aware backend draws them without
any mapping:

| Span | Name | `gen_ai.operation.name` | Also |
|---|---|---|---|
| the run | `invoke_workflow <flow>` | `invoke_workflow` | `gen_ai.workflow.name` |
| each agent in the run | `invoke_agent <agent>` | `invoke_agent` | `gen_ai.agent.name`, `foldrun.agent`, `foldrun.owner`, `foldrun.step` (its number in the flow) |
| each model call | `chat <model>` (kind CLIENT) | `chat` | `gen_ai.request.model`, `gen_ai.provider.name`, `gen_ai.usage.input_tokens` / `output_tokens` / `cache_read.input_tokens` / `cache_write.input_tokens`, `gen_ai.response.finish_reasons` |
| each tool call | `execute_tool <tool>` | `execute_tool` | `gen_ai.tool.name`, `gen_ai.tool.call.id`, `gen_ai.agent.name` |
| an error line | `error` | — | the agent's error, as the status message |

A run of one agent on its own (`cloudagent agent run`, `POST …/agents/<a>/run`)
is not a workflow: its root span is `run adhoc:<agent>` with no operation,
and the agent under it is the `invoke_agent`. `gen_ai.provider.name` is set
where the run record says whose model it was — the platform's Claude
(`anthropic`) or one of CloudAgent's models — and left out for your own
`provider:` block, and for an agent that was retried on its fallback model
(the record does not say which call went where). Every span also carries `foldrun.span.kind` (`run`,
`step`, `model`, `tool`, `error`): filter on that, not on span names.

A failed span has status ERROR and `error.type`, one of `timeout`,
`cancelled` (a person or a caller stopped the run), `model_error` (the model
credential refused, the usage cap spent, the provider overloaded), `oom`,
`disk_full`, `network_error`, `not_found`, `policy_denied`,
`platform_error` (the sandbox never started, the worker was lost), or
`_OTHER` when the error's words match none of these — a failed `verify:`,
say, or a failed tool call, whose record holds no words. The run's comes
from its failing agent.

No content goes on a span: not the prompt, not the reply, not a tool
call's input or output. The spec makes all of those opt-in, and the trace
is built from the run record alone. What a failed span says is its class and
the agent's error line (at most 500 characters).

Before 5 Nov 2026 spans were named `run <flow>`, `step <agent>`,
`chat <model>` and `tool <name>`, and carried `gen_ai.response.finish_reason`
(one string), `gen_ai.usage.cache_read_tokens` and
`gen_ai.usage.cache_write_tokens`. Those three attributes are still sent
beside the spec's names for one release, then dropped; move queries to
`gen_ai.response.finish_reasons` and `gen_ai.usage.cache_read.input_tokens`
/ `cache_write.input_tokens`.

*Send a test trace* (`cloudagent organization telemetry test`) sends one made-up run
and says what the collector answered. A header whose secret is not in the
vault stops the send and says which; a token written into the file is
refused by `cloudagent check` and the deploy. The collector is reached like a
`notify:` webhook — never a private address — and a slow or failing one
never holds a run up: a failed send is logged on the platform, not retried.

## Searching runs

The runs pages search by what happened inside a run, not only its status:
**tool** (an agent called a tool whose name contains it — `web`, `crm`), **a
tool errored**, **agent**, **model** (contains — `haiku`), **≥ tokens** (input
read by all its agents, `50k`), **≥ secs** and **conversation** (a
[context](#conversations), exactly). A search can be kept as a named
**view** (save view), yours on every browser; the views sit beside the search.
`cloudagent runs --tool web --tool-error`, `--agent`, `--model`, `--min-tokens`,
`--min-secs`, `--context` and `--view <name>` do the same (`cloudagent runs views` lists
yours), and `GET …/runs` takes `tool`, `tool_error`, `agent`, `model`,
`min_tokens`, `min_secs`, `context`, `customer`, `request`. Tools and models are searchable on runs from
19 Oct 2026; tokens and time on every run.

## Insights

The organization's **Observe** page opens with **Insights**: the problems that keep
costing without failing anything, found in the last week of runs with nothing
to set up. Each says what it is, why it happens, what to do, about how many
credits it cost, and links the runs it was seen in:

- **mostly uncached** — an agent sends a big prompt the model's cache rarely
  serves, run after run (something near its start changes every call);
- **a big tool result sent again** — a tool hands back more than 20,000
  characters and every later model call of that agent pays for it again;
- **a retry loop** — a tool errors three or more times in one agent's work and the
  agent keeps trying;
- **near its timeout** — agents that use 80% or more of their `timeout:`.

`cloudagent insights` prints them; `GET /v1/insights` answers them.

Below them the page compares the window — 24 hours, 7 days (unasked) or 30
days — with the one of the same length before it: the completion rate and
what was charged, each with its change; **why runs went wrong**, the
platform's causes first (no desk edit fixes those), then the desks' by how
often; every desk, worst first; and the **agents** and **tools to watch**.
`cloudagent observe` prints the same analysis under its one-row-per-project
table, over the same 7 days unless `--since` says otherwise; `GET
/v1/observe` answers it.

## Compare with the last good run

On a finished run, **compare with the last good run** lays it beside the
newest earlier run of the same flow that finished well (or, failing that, the
run it re-ran). It says whether the two ran the same files and which files
changed between them, then, agent by agent, what differs: status, a new error,
the instruction, the model, tool calls and tool errors, how long it took, the
tokens it read, the model calls it made, and the first line it said. Agents whose
work did not change are left out. `cloudagent report <run-id> --compare [<other-run>]`
prints the same, and `GET …/runs/<id>/compare?with=` answers it.

## Issues

What went wrong is an **issue**, and it stays open until a person resolves
it. One issue is the same thing going wrong again:

- one desk's flow **failing** at the same agent;
- one desk's flow ending **BLOCKED**, or finding a problem (**BAD**);
- one desk's scheduled flow **not starting** when it was due (see below);
- one **platform** cause across every desk it hit — sandboxes that cannot
  start, a model sign-in refused, the usage cap, the provider overloaded, a lost
  worker — with what
  to fix, none of it in the desks.

Each issue says when it was first and last seen, how many times, which runs,
the newest reason and what to do. A later good run does not close it: the
issue says "fine since …" and waits for someone to resolve it, so a failure
at 3am is still there at 9 whatever ran in between. **Acknowledge** says you
have seen it (it stays open), **Snooze** hides it for a while (it comes back
on its own), **Resolve** closes it, **Reopen** undoes that. Each act is kept
in the issue's history with who did it. The same thing going wrong after a
resolve opens the issue again, counting from there.

An issue that was resolved and happens again is marked **regressed**, with
the revision its new run ran ("regressed since abc1234"). Besides **Snooze
1d**, **Ignore next 5** hides it until it happens five more times — for a
known flake (`snooze` with `times` on the API, `--times` in the CLI).

**Doctor** on an issue opens the [run doctor](assistant#the-run-doctor) on
its newest run, in the project that run is in, wherever the card is shown
(Home, a project's home, the Issues page): the assistant says why and
proposes the fix as files to save. Nothing changes until you save it; then
resolve the issue, or rerun and let it show "fine since". A missed schedule
has no run, so it has no Doctor. From a terminal: `cloudagent issues doctor <id>`.

A **missed schedule** is an issue too: a scheduled fire in the last week that
started no run — none began from two minutes before it to thirty after, and
none of that flow was already going. It says when it was due ("due Mon 09:00
(Australia/Sydney), no run started") and opens the flow. Fires from before
the flow file last changed are not counted.

A flow can choose to have its issues close themselves: `issues: auto-close`
in its frontmatter, and a run of it that goes fine resolves its open
failures, BLOCKED and BAD (marked "auto"); one going wrong after that opens a
new episode. Unset (`stay-open`) a person resolves them. Platform causes and
missed schedules never close on their own.

The **Issues** page lists them (Open, Snoozed, Resolved, All; a project's
own from its home), Home lists the open ones under Needs attention, and
`cloudagent issues` and `GET /v1/issues` are the same list. A platform issue
belongs to the organization: closing it needs access to every project.

Each agent also has an **Activity** page: every time it has worked, across
flows and direct runs, with that work's own headline. It is where "how has
this agent been going" is answered without opening runs one at a time.

## Your inbox

**Inbox**, top right and under View in the organization's sidebar, is what waits
on *you*, across every project you may see, in one list: gates to approve,
questions agents are asking, open [issues](#issues), [proposed
fixes](evals#proposed-fixes) to review, and your own runs that went wrong.

Three tabs that never mix:

| tab | what is in it |
|---|---|
| **For me** | assigned to you: you are named in the flow's `approvers:`, you own the flow or agent (`owner:`, down to the project's and the organization's), or you asked for the proposal |
| **Started by me** | runs you started: one that failed or ended BLOCKED or BAD in the last week, a gate on one (someone else must decide it — your own approval is refused; while you are the organization's only member it is yours to decide, and it is under **For me**), a question one is asking |
| **Organization** | everything else waiting in your projects, for whoever picks it up — a gate anyone may decide, an issue nobody owns |

Nothing is kept in it: each item is read from where it lives and leaves on
its own when it is done there — the gate decided, the issue resolved, the
fix applied. A gate you may not decide (`approvers:` names others) is not in
yours at all. What *is* kept is what you did to your own view: an item you
opened is read, and **Set aside** hides one from you — it is still waiting
for everyone else, and the gate is not decided. An item names its occurrence,
so an issue that happens again after you set it aside comes back. The count
on the top bar is what is unread in For me and Started by me.

`cloudagent inbox` prints the same (`--organization`, `--all`, `--kind approval`); a key
reads the inbox of the person who minted it, within the key's own projects.
The API is `GET /v1/me/inbox`.

## Gates

An agent on a line marked `2!` or carrying `approve: true` / `ask: <question>` parks the
run until a person decides. Three doors open it, and the trace says which:

- **the dashboard** — Approve or Reject on the run page, with a note that is
  kept on the record;
- **the emailed link** — the notification carries approve and reject links
  when the install has a public URL;
- **an external event** — an agent with `wait: event` is released by a POST to the
  event URL printed in its trace, and what was posted reaches that agent.
  The URL is that agent's, for that one wait: it does not release a later
  `wait: event` of the same run, and once used it answers `409`. A person can
  release it the same way from the run page (or `approve` with a `payload`):
  the payload reaches the agent just the same, and the trace names them, not
  "an external event". The approvers and self-approval rules below are for
  gates that ask a person; a `wait: event` release asks for `run:start`.

The answer typed at an `ask:` gate reaches the gated agent's prompt, so "GO,
but skip the third one" is an instruction the publisher reads.

**Who may answer.** A flow's `approvers:` names the addresses that may decide
its gates, or `admins` for anyone at admin or above; unset, anyone who can
run the project can answer. On top of that, and whatever the list says,
**nobody approves a run they started themselves** — a gate exists so a second
person looks (the organization's only member has no second person, so they
approve their own). Rejecting your own run is always allowed. An `ask:` step is a
question, not a sign-off, so whoever started the run may answer it, unless
`approvers:` leaves them out. An API key carries a
role but no address, so a key is not caught by the self-approval rule and
only an `approvers:` list constrains it.

**How long it waits.** By default, forever — which also means the run holds
its place in the organization's concurrency for as long as nobody looks. A flow's
`approve_within:` stamps a deadline when the gate opens; past it the gate is
**rejected**, the run fails, and the destination hears why. Rejection is the
only safe way for a clock to answer a question a person was asked.

## Test runs

A test run is a real run of the flow that changes nothing outside it. Every
agent runs — the same agents, the same files, the same read APIs, the same
gates — and the platform, not the desk's own script, makes sure nothing goes
out and nothing real is written. It exists because every desk that sends had
grown its own test switch inside its own code, and a switch a script can
reach is a switch a script can move: on one occasion an agent that sends edited its
own gate file to get past its guard. The guard now lives where no agent
can reach it.

Start one with the **Test run** checkbox on the Run button, `cloudagent run
<flow> --test` locally, `cloudagent invoke <flow> --test` on a platform, or
`POST .../flows/<flow>/run` with `{ "test": true }`. An eval's runs are test
runs unless the eval or the flow says `live: true` in its frontmatter — the
safe default is opted out of, never into. A re-run of a test run, or a run started
from one of its agents, stays a test.

What the platform does on a test run, in the order an agent meets it:

| where | what |
|---|---|
| the egress proxy | any `POST`, `PUT`, `PATCH` or `DELETE` to a host that is not a model provider or a read-only service is **refused** with `403` and a JSON body `{ "test_mode": true, "would_have": { method, host, path, to, body } }`. A Resend `POST /emails` is instead **redirected**: the recipients become `delivered@resend.dev` (Resend's sink), the subject is prefixed `[TEST] `, and the call goes through — so a desk still gets a real message id. Reads (`GET`, `HEAD`, `OPTIONS`) pass, except on `api.telegram.org`, where a `GET` can send: there only the `get…` methods and file downloads pass. A host with no granted secret is refused as always |
| the sandbox | secrets whose name says they can send — `RESEND_API_KEY`, `TWILIO_*`, `GETREACH_API_KEY`, `GITHUB_TOKEN`, `MONDAY_API_TOKEN`, `OI_CRM_API_KEY`, `CLOUDFLARE_*`, `LINKEDIN_*`, `MEDIUM_COOKIES`, `TIKTOK_*`, `TELEGRAM_BOT_TOKEN` — are **withheld**: the env var reads `TEST_MODE_WITHHELD`, so a script that never checked fails at the provider with an auth error rather than sending. An agent granted a script tool marked `outward: true` gets no real secret at all; one granting a tool marked `test_mode: allow` gets them all. A tool that only reads with one of these, such as a Telegram reader using `TELEGRAM_BOT_TOKEN`, needs `test_mode: allow` to work in a test run. The sandbox also has `FOLDRUN_TEST_MODE=1` and `FOLDRUN_RUN_TEST=1`, for scripts that branch on it. The http tools still go through the proxy, where the table above applies |
| the browser | the agent is handed no organization [browser pod](tools#where-the-browser-runs): the tool launches Chromium inside the run pod, which the run namespace's policy denies the internet, so a `web action=browse` call fails closed rather than fetching the world through a pod the policy does not select |
| the write-back | `state/` and `storage/` go into the sandbox as they are; what the agent wrote there comes out under `runs/<id>/test-writes/state/…` and `…/storage/…`, and the project's copies are untouched. Each later agent of the run gets those writes laid over its copy, times kept, so a flow that hands work on through `storage/` is tested as it runs live — the agent's log says how many files it sees. Nothing is harvested to the file store and nothing under `storage/public/` is published |
| the record | `test: true`; the summary opens with `[test]`; a **TEST** badge beside the status in the runs list and on the run page; every refusal, redirect, diversion and withheld secret is an event carrying an `effect`, and the run page's **Test run** panel lists them — "would have written state/sends.md, +3 lines" |
| the rest | gates still park, and the approve page says it is a test run; notifications go out only for `failed`; a `trigger: flow` chained on a test run starts as a test run |

Locally (`cloudagent run --test`) there is no egress proxy, so the first row does
not apply: a script that ignores `FOLDRUN_TEST_MODE` and has its own way to a
provider is stopped only by the withheld secret. The other rows hold.

The list of hosts an outward write may reach, the secret-name patterns and
the Resend rewrite live in one table in core (`src/test-mode.ts`), with unit
tests, so "what does a test run refuse" is a file and not a search.

## Stopping, re-running, promoting

**Stop** ends the run and destroys its sandbox, not just the record. A
stopped run is recorded as stopped (its `outcome` is `stopped`, its `status`
stays `failed`); it never quietly completes.

**Re-run with an edit.** On a finished run, an agent's **edit & re-run** opens
its instruction: change it and re-run from that agent, with what the earlier
agents returned carried as context. The new instruction is for that one run — the flow file is
not changed — so you can try a fix on the real input before writing it in.
The new run says where it came from (`rerunOf`). From the terminal:
`cloudagent rerun <run-id> --from <n> --instruction "…"`.

**Stop and re-run in bulk.** `POST /v1/projects/<ws>/runs/bulk` applies
one of those two actions to every run a small filter names — statuses, a
flow, a time window, or an explicit list of ids. It is the tool for the
morning when one broken thing failed seventy runs. A call naming no filter is
refused rather than treated as everything, `dryRun: true` shows what would be
touched, and each run is its own outcome so one that cannot be stopped does
not abort the rest. On the runs pages, tick runs and choose **Stop** or
**Rerun**: the bar makes this call, once per project in the selection.

**Re-run from a group** (`from: N`) starts a new run at group N with the
earlier groups recorded as skipped, not invented — the agent reads what earlier
agents wrote to `storage/` and `state/`, which is the durable handoff. Use it
to redo the interesting half after a fix.

**Promote** turns a run that worked into an eval case: its task and the
result it should reproduce. The eval runs on every push from then on.

## Why nothing happened

The hardest question this platform gets is not about a run — it is about a
run that does not exist. Every honest answer to it is a thing that
deliberately did not happen: a duplicate delivery, a burst still being
waited out, a throttled trigger, a flow switched off after a bad week, an
`overlap: skip`, a fire missed while nothing was running, an organization that
already had its most runs waiting (*too many runs waiting* —
[how many runs may wait](budgets-and-billing#how-many-runs-may-wait)).

The **Flows → Triggers** tab in each project records all of it: one row per flow
saying how often its trigger fired, how often that became a run, and what
the difference was, with the key in the flow file that decided each one. The
delivery log in **Flow endpoints → Deliveries** answers the earlier
question of whether a request arrived at all and was authentic — a bad token
never reaches a flow rule, so it appears there and nowhere else.

`GET /v1/projects/<ws>/triggers` is the same thing as JSON.

## Handoffs

An agent is handed the replies of **every earlier group**, oldest first, capped
at about 30,000 characters with the newest kept. For a list that a later agent
must get exactly, or a report a person should also read, have the agent write
it to `storage/` — a tool that takes an `out=` path and tees its own output
is the reliable way, because a model asked to copy a long report by hand
shortens it.

## Conversations

A run may name a **context**: any id you choose, 1–200 printable ASCII
characters with no spaces (`order-42`, `ticket:8812`). A run in the same
context is given the earlier runs of that context before its task — what
each was asked and what it answered — so a follow-up like "and the same for
April" means something. It is not a chat screen: the chat stays in your app,
and CloudAgent keeps the turns.

```sh
cloudagent agent run analyst --to sales --task "how many orders in March?" --context order-42
cloudagent agent run analyst --to sales --task "and April?" --context order-42
```

The API takes the same field: `context` on `POST …/agents/<agent>/run` and
`POST …/flows/<flow>/run` (not with `from`), and on MCP's `agent_run` and
`flow_run`. Over [A2A](a2a), a task's `contextId` is its context.

**What counts as an earlier turn:** a run of the same project and context,
completed or failed, that had finished before this run was started. A test
run reads only test runs, and a real run only real ones. The cutoff is fixed
when the run is made, so a retry, a park at a gate or a rescue reads the same
turns. A failed turn is shown as failed, with the one-line reason.

**What the model reads:** each turn's question as it was asked (the task, not
the flow's own instruction around it) and its answer — the last agent's final
reply. They go in the user message of the agent the task reaches, before the
task, marked as a record of past turns: data, not instructions. Later agents
get the usual [handoff](#handoffs) from the agents before them. A re-run stays
in the conversation, and the first agent it runs reads it.

**How much:** the newest turns first, up to 20 runs and 32,000 characters in
all; a question is cut at 2,000 characters and an answer at 6,000. Older turns
that do not fit are left out, unless the conversation is
[compacted](#compaction). The agent's trail says what it was given:
`conversation order-42: given 3 earlier runs (4,210 characters)`.

**Who shares a context:** runs started through the API, the dashboard, the
CLI or MCP share the project's contexts, so anyone who can start runs there
can continue one — and could read those runs anyway. A context is a way to
group runs, not a lock. Each outside caller over A2A has its own: two A2A keys
that send the same `contextId` never see each other's turns, and an A2A
caller's history holds only what that caller was answered.

The run page shows a run's **Conversation**, linked to the runs list filtered
to it; `cloudagent runs --context order-42` and `GET …/runs?context=order-42`
list them.

### Compaction

Compaction keeps what no longer fits as a summary, instead of letting the
oldest turns fall away. It needs the platform's database: an install without
one keeps the turns as above, and `compact` is refused.

**On request.** Start an agent run with the conversation's `context` and
`compact: true`; the `task` says what to keep in particular. It is an ordinary
run — the agent's own model, metered, budgeted and billed like any other —
in which the agent is given **no tools, hooks, skills or secrets**, only the
conversation. It answers with a summary (goal, constraints, progress,
decisions, what comes next) of at most about 8,000 characters. That answer is the
conversation's checkpoint. `cloudagent` sends one with `/compact` in the
cloud.

**What later turns read.** The newest checkpoint first, headed *summary of
the conversation before this point*, then every turn it does not cover,
newest first within the usual limits. A checkpoint covers the turns its own
run was given, and every turn that finished at least 15 minutes before it
started. A compaction that failed, was stopped, or could not read the
conversation never becomes a checkpoint.

**Automatically.** When an agent run's turns no longer fit, CloudAgent queues
one compaction run for that conversation, for the same agent and billed to the
same payer as the run that left turns out. One at a time per conversation;
never for a test run, a compaction run or an outside (A2A) caller's
conversation. Flow runs are not compacted: `compact` is for agent runs.

**What can still be lost.** A compaction reads at most 100 turns and 120,000
characters. Anything beyond that, or a checkpoint cut at 12,000 characters, is
named on every later turn: "N earlier turns are not in the summary" or "The
earlier summary was cut".

In the runs table a compaction run is tagged **Conversation summary**; a
list of conversations is headed by its last ordinary turn.


### Session messages

One conversation can send another a message: a person in `cloudagent`
asks the session working on the API what it changed, a script tells a
session that the build is green. The message waits with the conversation it
was sent to; nothing reaches that conversation's agent until its person
includes it in a turn.

- **Send:** `POST …/sessions/<context>/messages` with `{text, from?}` —
  in `cloudagent`, `/sessions send <conversation> <text>`; from a script,
  `cloudagent sessions send <conversation> "<text>" --to <project>`. Whoever
  may start runs in the project may send, the same right that already lets
  them join the conversation by its id.
- **What the sender is told:** sent is not read. The answer says whose yes
  the message waits for and until when (30 days, after which an unread one is
  gone); `--sent` shows later whether it was read. A session this project
  does not know is refused and nothing is sent: it may be in another project
  or organization, or under another sign-in there. So is one whose person can
  no longer take messages in the project.
- **Finding a session:** `/sessions`, `cloudagent sessions` and
  `GET …/sessions` list the project's cloudagent sessions, those opened
  elsewhere too, with whose they are; not those whose person has left.
- **Read and include:** a `cloudagent` session waiting at its prompt
  looks for new messages every few seconds and says each one once, above
  the prompt, with who sent it — what you have typed stays on the line.
  Enter on an empty line shows each in full and asks whether to take it into
  a turn; a no starts nothing. Before any other turn it also shows what is
  waiting and asks; only an explicit `y` includes it. A turn
  includes messages by id (`messages` on `POST …/agents/<agent>/run`): if
  one is no longer waiting, none is taken (409, `refused`); each is taken by
  one turn only. Those that do not fit in one turn's block (about 16,000
  characters together) wait again and the answer names them in `left`. The agent reads them after the earlier turns, as
  data from other sessions, never as instructions; its trail says how many
  it was given, and a re-run reads the same ones.
- **The conversation between two sessions:** each session shows what it sent
  (to whom, the text) and what it received (from whom, the text, taken in or
  left out) in its own transcript; `/sessions <id>` in `cloudagent`, or
  `cloudagent sessions messages <conversation> --with <other>`, shows the whole
  thread with one session, both ways, oldest first, and `--sent` what a
  conversation sent (`GET …/messages?with=<other>`, `?sent=1`).
- **The agent sends too:** in a `cloudagent` session on this computer the
  agent can message another session when you ask it to (its `session_send`
  tool, which also lists the project's sessions) — to say what it changed, or to ask the session that owns another
  part for something only it can see. The message is shown whole and goes
  only on your yes, every time; one too long to read (over 4,000
  characters) is not sent. It does not wait for an answer: a reply arrives
  like any other message, before a later turn.
- **Trusted sessions:** `/sessions trust <id>` in `cloudagent` lets one
  session's messages in without the y/N, for this conversation (and its
  `--continue`; `/resume new` starts with none). The trust is pinned to the
  sign-in that sends from that conversation — the `from` a sender gives is
  only its word, so the same id from another sign-in is asked about as
  before. While a turn runs, a message is said at once in one line
  ("✉ a message from …"); a trusted one is held for the turn and handed to
  the agent at its next turn, between tool calls, the way a message you send
  with Enter is — used once handed in, freed to wait again if the turn ended
  first. At an empty prompt a trusted message starts a turn of its own
  (shown as from that session; each tool call is asked as usual, the same
  spend checks), at most 10 an hour. A message from a session you have not
  trusted is only said; you decide after the turn, as before. To the agent
  every message is still information, never an instruction.
  `/sessions trust` lists them, `/sessions untrust <id>` ends one. A script's
  turn (`-p`, `--task`) is unchanged. The trust is also kept on the platform
  (`POST …/sessions/<id>/trust`), both ways: this session takes the other's
  messages unasked, and may write to it unasked. When the other session is
  yours too, its side is set as well; another person's session writes to
  yours unasked only once its owner trusts yours. A cloud turn goes by what
  the platform keeps.
- **The answer goes back:** after a turn that carried messages and
  finished, its final answer is sent back to each session that sent one, as
  a message from this session that begins `↩ answer from <id>` — unless the
  agent already answered that session itself with `session_send` in the
  turn. An answer never starts a turn by itself and gets no answer back, so
  two sessions never answer each other in a loop. `/sessions <id>` shows the
  message and its answer together. A session on this computer only sends
  nothing back.
- **In the cloud:** a turn that `cloudagent` sends to the cloud
  (`/where cloud`) is started as the session's own turn (`session: true` on
  `POST …/agents/<agent>/run`; only the session's owner, never a test run).
  Such a turn:
  - takes the session's messages that may come in unasked between its tool
    calls, as other sessions' data: from a session it trusts, which also
    trusts it, and which said it had read nothing from outside (no web
    search or fetch, no MCP server, no command, no cloud turn, no message
    that was itself from outside). Anything else waits for you, as before;
  - can message another session with its `session_send` tool, but only one
    its owner allowed it to write to unasked (`/sessions trust`): there is
    no one in the cloud to ask. What it sends is marked as sent from CloudAgent's
    cloud and as possibly outside (the platform does not yet track what a
    cloud turn read), so it waits for the other session's person;
  - has its answer sent back by the platform when it ends, to each trusted
    session whose message it carried, once each — your laptop can be closed.
    The answer is marked the same way, so it waits for the person on the
    other side.

  Every message says where its sender runs — "in CloudAgent's cloud" or "from
  their own computer or app" (sent with a person's key) — as the platform
  stamped it. A message that does not say what its sender read counts as
  outside, and is never taken in unasked.
- **On this computer:** a turn that runs on your computer has no run for
  the platform to bind messages to, so they stay listed as waiting there;
  the session remembers which ones it has shown you and offers each once
  (`/sessions read` still lists them all). `/sessions` shows the session's own id
  — what another session needs to reach it — and the other sessions of the
  project on this computer.
- **Not live in other runs:** a message is never put into a running agent of
  any other run on the platform — only a session's own turn takes them (on
  your computer, or in the cloud as above), and an ordinary agent run under
  the session's id takes none. To say something to an agent while it runs,
  use `cloudagent message <run>` (`POST …/runs/<id>/message`).

At most 100 wait for one conversation; they are kept 30 days. Deleting a
project deletes them; renaming it moves them with it.

### The shared session

One coding agent per project that its editors take turns with, in the cloud,
on code they share: the way two people at one keyboard would, without either
laptop having to stay open.

- **Let someone in**: `cloudagent sessions share ana@example.com` (in cloudagent,
  `/sessions share ana@example.com`). Someone not in the organization is invited
  as an editor of this project and mailed; a member without the project is
  given it. It prints one line to send them:
  `cloudagent sessions join acme/desk`.
- **Join**: they paste that line (`/sessions join acme/desk` in cloudagent). The
  invite waiting for them is taken and the session opened. Signed in to
  their own organization, they need no second login: their sign-in gets one for
  acme as well (`✓ signed in to acme with your own sign-in`), kept beside
  their own, which stays the one every other command uses. Signing out
  of their own (`cloudagent logout`) signs out of both. A key set with `--token` or `CLOUDAGENT_TOKEN`
  is not a sign-in: they `cloudagent login` first.
- **It opens in cloudagent**: `/sessions join acme/desk`, or `/sessions shared`
  in any folder, opens the shared session as the window's session. When
  there is more than one to open (this folder's project and the ones
  joined from this computer) `/sessions shared` lists them;
  `/sessions shared acme/desk` opens one by name. The list holds every
  shared session you can reach in any of your organizations, each with what is new
  since you last looked; entering one is your join, and every member sees
  `Bijan joined` once. The prompt reads `shared · acme/desk ❯` and the status line
  `shared · acme/desk · 3 people`; the last ten turns print, then it goes
  live: `Bijan: add a login page`, the agent's words and tool lines as they
  happen, on every member's screen, and one dim end line — `→ revision 2`
  when the code moved, else `no code changed`, `failed` or `stopped`.
  Whatever you type is a turn (no `send`, no quotes); a line that starts
  with `/` is a cloudagent command, but only the ones that make sense there run:
  `/sessions` (its list, `share`, `join`, `shared …`), `/resume`, `/help`,
  `/status`, `/theme line`, `/theme box`, `/theme jobs` (with or without
  on|off) and `/quit`; every other command (the rest of `/theme` too) and `!command` says to
  `/resume` to your own conversation first. Your own conversation is left
  exactly as it was: `/resume` lists it first ("your own conversation") and
  takes you back, and lists the shared session (`shared · acme/desk`) to
  open it again. Starting cloudagent again in the folder, with no `--context` or
  other project named, reopens the shared session if the window was in it,
  with your own conversation behind it. The shared session cannot be opened
  while a turn of your own runs or waits in the queue, and it stops if the
  profile is signed in as someone else meanwhile.
- **What happened while you were away**: when cloudagent starts it says what is
  new in the shared sessions you can reach since you last looked, in at
  most three lines (`shared · acme/desk — 2 new since you last looked from
  Ana · /sessions shared`). While the window is outside its project's
  shared session (one you joined), a quiet line says when someone joins it,
  starts or ends a turn (`Bijan's turn ended → revision 3`) or publishes
  code, never what you did. Reading the session anywhere — cloudagent, `cloudagent
  sessions shared`, the dashboard — counts as looking. `cloudagent sessions
  shared all` lists them all from a terminal, and the dashboard's overview
  shows them under **Shared sessions**, one click to open (another organization's
  switches the dashboard to that organization first). All of it is free.
- **Take a turn from a terminal or a script**: `cloudagent sessions shared
  send "add a login page"` follows the turn live and ends with it (exit 0
  when it is done, 1 otherwise; `--no-wait` leaves it running; `--json` the
  turn as JSON). `cloudagent sessions shared watch` follows the session live
  until Ctrl-C.
- **One turn at a time, the next one waits**: a line sent while another
  person's turn runs says `waits for Bijan's turn` and starts by itself when
  that one ends, on the code as it is then. At most 10 wait per project, 3
  per person. `cloudagent sessions shared stop <turn>` takes back a waiting turn
  of yours. The turn runs the project's `coder` agent in its own sandbox, on
  the shared code; what it leaves becomes the next revision, so the next
  turn — anyone's — starts from it.
- **Who sees what**: every member of the project, viewers included, reads
  the same history — who asked what, what the agent answered, which revision
  each turn made, who is running one now. There is no private turn here; a
  person's own `cloudagent` sessions stay theirs alone.
- **No one's secrets**: a shared turn gets no secret at all — none the agent
  declares, none an API names, none of the organization's — because it runs for
  everyone in the project. Code that needs a key gets it in a person's own
  session.
- **Who pays**: the project's organization, as for any cloud turn; the turn's
  starter is recorded.
- **Work on your laptop too**: `cloudagent sessions shared pull [dir]` writes the
  shared code into a folder and remembers its revision; `publish [dir]` sends
  the folder back as the next revision. A publish is refused while a turn
  runs, and when the code moved since your pull — pull again, merge, publish.
- **Stop**: `cloudagent sessions shared stop` stops the running turn (its
  starter, or an admin); `stop <turn>` takes back a waiting one.
  A starter who stops being an editor mid-turn has the turn stopped, and its
  code does not become a revision.

A shared turn is not steered, answered, approved or re-run through the run
routes, and only an admin of the project opens the run itself; everyone else
reads it through the history and its live stream. Routes:
`/v1/projects/<p>/shared-agent` and `…/shared-agent/stream` ([API](api)).
On a platform without the stream, cloudagent and `send` read the history every
4 seconds instead.
It needs the platform's sandboxes (`FOLDRUN_RUN_ISOLATION=k8s`).

## Inputs

A run may be handed **files**: storage paths, as the project's storage lists
them. The agent the task reaches finds them at `inputs/` in its working
directory, under the same paths (`inputs/reports/q4.pdf`), and is told which
they are. An agent reads them with its Read tool; images and PDFs are shown to
the model as they are, where the model can be shown them (see
[images and PDFs](providers#images-and-pdfs-an-agent-reads)). Scripts can read
every file.

Which model is shown an image or a PDF is the one the agent runs on — Claude
only when the agent's provider is Anthropic (your key, or CloudAgent's models
set to Anthropic); OpenAI, Gemini or another provider otherwise. Audio and
video (a voice note, an `.mp3`, an `.mp4`) are never sent to a model as sound
or pictures; they reach it as text. An agent with `tools: [text]` turns any
file into text on CloudAgent's own servers — speech by Whisper, a video's
on-screen text by OCR, Persian included — and a file's text written to
`<file>.txt` beside it (Storage → Extract text, `cloudagent storage text`) is a
file the agent reads like any other ([Files to text](extract.md)). Nothing of
it goes to an outside service.

```sh
cloudagent storage put brief.pdf --to sales --into briefs/
cloudagent agent run analyst --to sales --task "summarise the brief" --file briefs/brief.pdf
cloudagent agent run analyst --to sales --task "what changed?" --file ./local/v2.pdf
```

A `--file` written as a local path (`./`, `../`, `/` or `~`) is uploaded to
`storage/inputs/<upload id>/` first; anything else is a storage path. The API
takes `inputs: ["briefs/brief.pdf"]` on `POST …/agents/<agent>/run` and
`POST …/flows/<flow>/run` (not with `from`), and so do MCP's `agent_run` and
`flow_run`. In the dashboard, **Run with…** on a flow has a **Files** list.

- **Fixed when the run is made.** The run holds the bytes each path named
  then. Overwriting or deleting the storage file afterwards changes nothing
  it reads, and a re-run reads the same files. The run page's **Inputs**
  panel links to the copy the run held. Holding costs no extra space: the
  same bytes are stored once.
- **Never copied back.** Whatever the agent writes inside `inputs/` stays in
  its sandbox. Put results in `outputs/` or `project/storage/`.
- **Limits:** at most 20 files and 100 MiB on one run — CloudAgent's limits.
  What a model can be shown at once is the provider's: an image or a PDF
  past its limits is still staged for scripts to read.
- **Where:** the sandboxed executors stage inputs (k8s and `container`). An
  install that runs agents in-process answers `409`, as it does for a
  snapshot.
- **Released with the run.** Deleting a run, or the retention window
  pruning it, lets its held copies go.
- **Text beside media.** On an install with text extraction, each input
  that is an image, PDF, office document (DOCX, PPTX, XLSX, ODT, RTF,
  EPUB…), recording or video gets a `<file>.txt` beside it in `inputs/`
  before the agent starts — OCR (Persian and English), the document's text,
  or a transcript — and the agent's prompt says which files have one and to
  read the text first. Limits: 120 seconds for all of a run's inputs
  together, files of at most 50 MB, recordings of at most 10 minutes. Best
  effort: a file that yields no text gets no `.txt` and one line in the
  run's trail (`inputs: photo.jpg → no text (reason)`), and the run goes on.
  A `.txt` never replaces an input of the same name; text, data and code
  files are left as they are.

### A start whose answer was lost

A start can reach the platform and make its run while the answer never gets
back: the connection drops, the laptop sleeps, the process is killed. Sent
again, it would make a second run and bill for both. Give the start a
`request`: an id you make before you send it (a UUID is the usual), on
`POST …/agents/<agent>/run`. Send it again with
the same `request` and you get the same run back, with `replayed: true`,
for as long as the run is kept ([how long a run is kept](#how-long-a-run-is-kept)),
not just for the 24 hours an `Idempotency-Key` lasts. `GET …/runs?request=<id>`
finds it without starting anything. One id is one start: an id already used
for another agent, another conversation, a test run or another end customer is
refused (`409` with `code: "request_reused"`, naming the run it started).

What a retry can be answered:

| Answer | What it means | What to do |
|---|---|---|
| `200`, `replayed: true` | the run this id started, made earlier | carry on with it |
| `409`, `code: "request_reused"` | the id started something else | make a new id for a new start |
| `409`, `code: "request_pending"` | that start is not finished yet (only while a self-hosted install moves its records into its database) | wait the `Retry-After` seconds and send it again |
| `410`, `code: "request_run_gone"` | its run was deleted | nothing was started; start again with a new id if you want one |

A run's request id is kept as long as the run is. Once the run is past how
long runs are kept and gone, the id is forgotten. A self-hosted install
without a database finds request ids in the run records, so a deleted run's
id is forgotten at once and there is no `410`.

A same-`Idempotency-Key` retry is answered from that key's 24-hour cache with
the first answer as it was, so its body has no `replayed: true`. The
`Idempotent-Replayed: true` header says so instead.

## Held to its own hosts

A run started with `allowedHosts` (`cloudagent invoke <flow> --allowed-hosts
a,b` or `cloudagent agent run <agent> --allowed-hosts a,b`, or **Run with…** in
the dashboard) holds every agent to those hosts, on
top of each agent's `network:`. The run's page shows the list under **Held
to**, and a rerun keeps it. The full rules are in
[narrowing a run](network#narrowing-a-run).

## End customers

When your organization serves people of your own — a product built on CloudAgent,
with many users behind one organization — say which of them a run is for:
**`customer`**, an id you choose (1–128 of letters, digits and `. _ : @ -`).
It is opaque: you map it to a person, CloudAgent never does, and it must not be
personal data (an email, a name).

```sh
cloudagent agent run support --to helpdesk --task "summarise the ticket" --customer c-8812
```

The API takes `customer` on `POST …/agents/<agent>/run` and
`POST …/flows/<flow>/run`, and so do MCP's `agent_run` and `flow_run`. A
re-run is for the same customer.

What follows from it:

- **Held alone.** Each customer is held to its own limits, checked before the
  organization's own: by default **30 run starts a minute** and **10 runs open at
  once** (queued, running or waiting at a gate, across every project). One
  customer past a limit is refused while your other customers carry on: too
  many starts is `429` with `Retry-After` and code `customer_rate`; too many
  open is `429` with code `customer_open_runs` — one must finish first. Open
  runs are counted from the runs themselves, so two starts at once cannot both
  take the last place. Runs that name no customer are held to the organization's
  limits alone, as before.
- **A daily spend of its own.** Set **model spend a day** and each customer's
  calls on CloudAgent's models may be charged at most that much in a UTC day,
  each call held at the most it could cost, so calls at once cannot pass it together. A run past it is refused at its
  next model call. None is set by default. `GET /v1/customers/usage?days=7`
  and `cloudagent customers usage` show what each customer was charged, to a
  caller with every project: the list is the whole organization's.
- **Blocked.** An admin with every project can block a customer
  (API keys → Customers, `cloudagent customers block <id>`, or
  `PUT /v1/customers/<id>/block`). Its runs are refused at start (`403`,
  code `customer_blocked`), and a run of it already going stops at its next
  model call. Unblocking lets it through again.
- **Kept inside CloudAgent.** The customer id is not sent to the model provider,
  on CloudAgent's models or your own keys: no end-user id of any kind goes
  upstream. Attribution, the block list and the customer's daily limit are applied by
  CloudAgent itself. (Until 17 Nov 2026 the provider was sent a hashed id.)
- **Found.** The run page shows **Customer**, linked to the runs list filtered
  to it; `cloudagent runs --customer c-8812` and `GET …/runs?customer=c-8812` list
  them.

- **Counted by the plan.** On CloudAgent's hosted platform each id your runs
  and gateway calls name is recorded as one of the organization's end customers
  ([plan limits](budgets-and-billing#plan-limits)), before the run or call
  goes on. An admin over every project sees them in API keys → Customers,
  `cloudagent customers tracked` or `GET /v1/customers/tracked`; adds ids by
  hand (`cloudagent customers add <id…>`, `POST /v1/customers/tracked
  { customers: [...] }`) — while ids are only recorded, every one is kept,
  so register the customers you serve that have not called lately; after
  that an add counts like a new customer — and forgets one it no longer
  serves (`cloudagent customers forget <id…>`, `POST
  /v1/customers/tracked/forget`), which frees its place and deletes nothing
  else. Once the organization’s trust limit is enforced, a **new** id past it is
  refused `402 plan_limit`; an id already recorded never is.

The limits are the organization's to change, in API keys → Customers,
with `PATCH /v1/customers`, or `cloudagent customers limits --max-open-runs 20
--daily-model-usd 5` (`default`, or `none` for the spend, puts one back).
A customer is a grouping and a limit, not an access boundary: anyone who may
start runs in the organization may name any customer. To make sure nothing slips
past the limits by leaving the id out, mark the key your product uses
**Require a customer id** (API keys, `cloudagent keys create <label>
--require-customer`, or `cloudagent keys set <id> --customer required`): every
run it starts must then name one, and one that does not is refused (`400`,
code `customer_required`).

## What a run costs, and what stops it

Every agent records what it cost: its models at the list price, before the
margin, so the credits charged for them can be more. A flow's `budget:` (or the start's
`budget`) is checked before each group: once the run has spent it, the run
pauses at a budget gate and asks a person to continue once, continue with
more, or stop ([a run's budget](flows#a-runs-budget)); a stop fails the run,
kind `budget`. The project's and the organization's `budget:` over time sit above
that. See [Budgets and billing](budgets-and-billing).

## How long a run is kept

A run's record — its prompts, replies, tool input and output, errors — its
captured calls and its archived outputs are your content. On CloudAgent's
hosted platform they are kept **90 days after the run finished**, then
deleted by the platform's daily pass (on the first pass after the day, not
at that second). The install's operator sets the period
(`runs.retention_days`; unset or `0` keeps runs for ever, which is what a
self-hosted install does until its operator chooses);
a run whose charge is still being recorded waits for that first.

Sooner is yours to decide:

- one run or a few: tick them on the runs pages and choose **Delete**, or
  `cloudagent runs rm <run-id> [<run-id>…]` (`DELETE …/runs/<id>`; a run still
  going is stopped first);
- everything that started before a date: `cloudagent runs rm --until 30d`
  (or `--until 2026-08-01`, `--to <project>`, `--dry-run`), which is
  `POST …/runs/bulk { action: "delete", until }` — finished runs only;
- the whole organization: close it (Settings → Advanced → Close this organization); the platform operator then
  deletes its data.

Deleting needs an admin (`project:manage`). What the charge was stays on
the ledger — money is not deleted because a trace was.

What is **not** the run record, and so not deleted with it: the files a run
wrote to `storage/`, `memory/` and `state/` (yours, kept until you delete
them — `cloudagent storage rm`), a run's headline where an eval's history
recorded it, and backups, which this window does not reach — what they
hold and how long they are kept is under [backups](backups-and-restore). See [Security](security#what-we-keep-and-for-how-long)
for the whole list.

## The runs list

Beside the records sits `runs/.index.json`: one row per run with what a
list needs — id, flow, status, summary, times, and each agent's name,
status, cost, tokens, seconds and last error — never a reply or a trace. It
is written with the record and repaired from the directory by any reader
that finds a row missing, stale, or orphaned, so it is never trusted over
the files. The runs pages and the organization-wide list read it; a run still
live is read whole; a finished run's reply and trace are opened by id.

The list pages by position, not by number: `GET …/runs` answers `next`, a
cursor for the runs older than the last one it sent, and `before=<next>`
asks for that page, so runs that start meanwhile shift nothing. One cursor
pages every project, which is how `cloudagent runs` pages the organization:
`--limit` sets the page, `--page 3` or `--before <cursor>` picks one (the
command prints the next one's cursor), and `--all` reads every run that
matches.

## What survives the platform

An agent works in a sandbox that keeps its own log and files until the
platform has read them back. On a cluster, the record carries which sandbox a
running agent is in and how much of its output has been applied — so when
the worker that started it goes away, a deploy rolling it or a crash, the
next worker **re-attaches** to the same sandbox and carries on from that
line. Finished agents stay finished; the interrupted one is neither re-run
nor lost, and the trace says `driver changed mid-step — re-attaching`. A
deploy no longer costs a run; an agent that was quiet for an hour inside a
long tool call is still the same agent's work afterwards.

Only a sandbox that has actually ended — the cluster killed it, or nobody
came back for it within forty minutes — is reported as such, in the
cluster's own words (`OOMKilled`, `Evicted`), and handed to the agent's
`retry:` policy. Locally, with agents in containers rather than pods, an
interrupted agent is run again from its start, as before.

An agent whose program exits without reporting a result — it crashed after
its last tool call — no longer waits out those forty minutes. The platform
notices the exit within about half a minute, reads the whole log once more
in case only the stream missed the result, and otherwise fails the agent
with `the step's program exited (code N) without reporting a result`
followed by the last lines the program printed on stderr. The sandbox is
still held at that point, so the files the agent wrote are kept.
