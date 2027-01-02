# The agent file

`agents/<name>/agent.md` is the only required file an agent has. Frontmatter
for the machine, body for the model — and the body is the prompt, so write it
as instructions to a colleague rather than as documentation about one.

```markdown
---
name: competitor-watcher
description: Watches competitor sites and drafts a weekly digest.
model: sonnet
effort: high
tools:
  - web
  - write
  - [[price-tracker]]
secrets: [SLACK_WEBHOOK_TOKEN]
---

You watch our competitors and produce a weekly digest.

Check each site listed in [[competitors]]. Note pricing changes, new features
and new posts. Write the digest to outputs/digest.md.
```

## Identity

| field | |
|---|---|
| `name` | kebab-case, unique in the organization. The agent's identity — the folder must match |
| `description` | what it does *and when to use it*. Other agents read this when consulting; people read it in the dashboard |
| `owner` | the person who answers for it — an email or a name. Unset, it is the project `AGENTS.md`'s `owner:`, then the organization's. Shown on the agent list, the agent's page and `cloudagent agent ls` |

The shared header has four fields. `name` defaults to the file or folder
name, and `cloudagent check` warns if a declared name differs. `description`
says what it does and when to use it. `owner` defaults to the project’s
owner, then the organization’s. `metadata` is a YAML map of your own keys. File
views and API responses can show it, and the runner ignores it.

### Who owns it, and whether anyone still uses it

`owner:` names the person who answers for the agent. The agent list shows it
beside **last run** — when it last started work in a run — so an agent nobody has
used in months is visible, and `alerts: stale_days` in `AGENTS.md` tells
`notify:` about one ([Notifications](notifications#thresholds-alerts)).
An idle agent still holds every tool and secret it was granted: retire it
by deleting its folder and redeploying.

The agent’s instructions go in the body.

### Grouped by job

The fields that govern an agent or guard it may be grouped under the job
they do. `governance:` holds `owner` and `budget`; `guardrail:` holds
`limits`, `network`, `hooks`, `disallowedTools`, `permissionMode`,
`secrets`, `sandbox` and `compute`:

```yaml
---
name: researcher
tools: [web, read]
governance:
  owner: ana@acme.io
guardrail:
  network: [api.example.com]
  limits: {web.search: 40, repeat: 5}
---
```

It reads exactly as the same fields at the top. A field written both ways is
refused. See [The four jobs](four-jobs).

## Which model, and how hard it thinks

| field | values | |
|---|---|---|
| `model` | `fable` \| `opus` \| `sonnet` \| `haiku`, a pinned version (`opus-5.5`), a full ID, `ergo`, or `provider/model` such as `bedrock/us.amazon.ergo-1.0` or `openai/gpt-6-luna` | a family name is **that family's latest**, so agents don't rot when a new model ships; a version pins one. An unset model uses the flow's default, then the project's, then the organization's, then CloudAgent's default. The old words `fast`, `default` and `max` are no longer model names: `cloudagent check` and the deploy refuse them and name the family to write (`haiku`, `sonnet`, `opus`); a project already stored with one keeps running on that family, and the run's trail says which to write. The dashboard editor offers Claude families and the catalogue models the organization can use in cloud steps. Catalogue suggestions use `provider/model` and show the provider, price and payer. Organizations on the operator's Claude credential can use non-Claude catalogue models in cloud steps when the hosted deployment enables the model door (`FOLDRUN_MODEL_DOOR=1`). Non-Claude catalogue calls use CloudAgent's provider supply and are paid from wallet top-ups. For organizations and projects using their own provider, suggestions depend on an available provider catalogue or configured model mappings. |
| `effort` | `low` \| `medium` \| `high` \| `xhigh` \| `max` | how long it thinks before answering. An unset effort uses the flow's default, then the project's, then the organization's, then the model's own default. In a `cloudagent` session, `/model effort` changes it; the same line runs on this computer and in the cloud |
| `second_model` | `provider/model` of another provider than `model:` — `openai/gpt-5.5` | the model that answers the `debate` and `review` tools ([below](#a-second-opinion-debate-and-review)). Only with one of them in `tools:`; in `cloudagent` on [CloudAgent's models](providers#foldruns-models), and in cloud runs. In a `cloudagent` session, `/model second` sets it and the tools in one save |
| `budget` | a number in USD | the most this agent may spend in **one run**, across every place it has in the flow. It stops mid-turn at what is left; a later turn of its own in the same run is refused before it starts. Unset is no limit. Per run only — a cap over a day, week or month belongs in `AGENTS.md` |
| `timeout` | seconds or a duration such as `5m` | maximum time per attempt. A lower organization, project, flow, step, or launch cap still applies |
| `max_turns` | a positive whole number | maximum model turns per attempt. The lowest applicable cap wins |

The two are orthogonal — the model is which brain, effort is how long it
thinks — and `haiku` + `effort: max` is a real pairing: the cheap model, told
to take its time.

To change an agent's model without opening its file: **Edit agent
definition…** on its card in the [flow page](flows#the-flow-page) (the
deployed copy), or `cloudagent agent link <agent> --model opus` (this folder,
shipped by `cloudagent deploy`; `--to <project>` edits the deployed copy). Both
rewrite only the `model:` line. The agent's own model and effort each take precedence over the flow's defaults. A `retry:` mapping can change either setting after the first attempt ([model resolution](flows#model-resolution)).

Match the model to the work, not to the importance of the desk. An agent that
orders findings other agents produced is a `haiku` agent even when its output is
the point of the week; one that weighs two arguments and picks one is not.

The editor offers project names inside both `subagents: [` and a block list. See [Frontmatter in your editor](checks.md#frontmatter-in-your-editor) for the local vocabulary and YAML schema.

## What it may do

| field | |
|---|---|
| `tools` | the one grant list — built-in groups, exact SDK names, and your own tools |
| `disallowedTools` | subtract from what it would otherwise have, read the way `tools:` grants: a group by its name takes away what that group adds (`code` Bash and BashJob; `write` Write, Edit and MultiEdit, reading stays; `read` Read, Glob and Grep; `search`, `history`, `desks`, `ask`, `peers`, `text`, `symbols`, `install` the whole group); one of your own tools by its name or `[[link]]`, and it is never set up, so its secrets are not loaded; an exact SDK name (`Bash`) as written |
| `tool_search` | By default the engine defers `MultiEdit`, `BashJob` and `Symbols` even on short lists. Other searchable tools (including MCP and API tools) are deferred when there are more than 20 of them. SDK steps use a threshold of 10% of context. Script tools stay loaded. Search loads matches on the next model call for the rest of the step and respects `disallowedTools`. Set `false` to load all granted tools up front. |
| `skills` | an allowlist. **Absent inherits every skill in scope**; `[]` withholds all of them. The platform's [gallery skills](tools#the-gallery--platform-maintained-tools-and-skills) (`modern-website`, `xlsx`, `pdf`, `data-analysis`, … — `cloudagent gallery` lists them) come only by name |
| `agents` | colleagues it may consult mid-run — an answer, no tools |
| `subagents` | colleagues it may delegate a whole job to — own context, own tools, never more than its own ([below](#delegating-to-a-sub-agent)) |
| `sandbox` | `own` \| `parent` (default) — delegated to as a sub-agent, run each job in a sandbox of its own, with its own tools, secrets and network ([below](#isolated-sub-agents-sandbox-own)). In a `.claude/agents/<name>.md` that is a sub-agent of a `cloudagent` session on your computer it means the same: its own sandbox on a private copy of the folder, its changes back as one patch you are asked about ([CLI](cli), `/setup agents`) |
| `hooks` | your own code at every tool call, and when the agent starts and ends — refuse, rewrite, add context — the same on every model ([Hooks](hooks)). Also in a project's or the organization's `AGENTS.md` for every agent under it |
| `apis` | an HTTP API declared inline, as one tool |
| `mcpServers` | an MCP server declared inline. The same block in a `.claude/agents/<name>.md` also holds when that file is a sub-agent of a `cloudagent` session on your computer: the server is the sub-agent's own, started for its job with your yes ([CLI](cli), `/setup agents`) |
| `remotes` | outside agents it may call over A2A — `[{name, card, secret?, description?}]`: the four `a2a_*` tools, and each card's own site added to its network ([below](#calling-an-outside-agent-remotes)) |
| `secrets` | vault entries its tools may use — names only, never values. The names the agent's own model process reads (every `ANTHROPIC_*` and `CLAUDE_*` name, `CLAUDECODE`, the `OTEL_*` exporters, `BETA_TRACING_ENDPOINT`, `AWS_BEARER_TOKEN_BEDROCK`, `VERTEX_REGION_*`, `MAX_THINKING_TOKENS`, the prompt-caching, tool-search and telemetry switches, `API_TIMEOUT_MS`, and `FOLDRUN_MODEL_KEY`) never replace the model's own settings, and `cloudagent check` warns: script and API tools and `verify:` get the declared value under that name, but the agent's own shell sees the model's — give it another name (`MY_ANTHROPIC_KEY`), or run the model on it with `provider:` |
| `limits` | the most calls the agent may make each time it works in a run — per tool, per web action, or in all: `limits: {web.search: 40, crm: 20, calls: 300, repeat: 5}` (`repeat`: the same call with the same input). A call past a limit is refused, never run; every agent has `calls: 1000, repeat: 25` unless set, and one refused 20 times is stopped ([Tools](tools#limits--how-many-calls-an-agent-may-make)) |
| `network` | which sites its sandbox may reach: `open`, `trusted` or `none`, or a list of sites added to the trusted list — `network: [api.hubapi.com]`. Unset, an agent that may fetch or browse the web is `open` and every other `trusted`. Also in a project's or the organization's `AGENTS.md` ([Network](network)) |
| `permissionMode` | `plan` makes the run read-only, whatever else was granted |
| `web` | the `web` tool's settings: `actions:` — which of its eight it may use (all when absent) — and who does each, `web: {search: brave, fetch: jina, browse: browserbase, crawl: firecrawl}`, with the key named in the vault. Unset is CloudAgent's own. `search:` also takes a block of the own engine's settings — engines, categories, safesearch, plugins ([Tools](tools#tuning-the-organizations-own-engine)); `browse:` a block of the browser's ([below](#webbrowse--which-browser-and-how-it-presents-itself)), and `browse:` alone cascades from `AGENTS.md`. The providers and their keys: [Tools](tools#reaching-the-web). A per-action key outside the block is not read — `check` errors on it |

The built-ins, by what they reach. **Web** is the one whose outside vendor
you choose, so it is the one with a provider setting (debate and review name
their other model in `second_model:`). The gallery adds `docs` and `video`
([tools](tools#the-gallery--platform-maintained-tools-and-skills)):

| category | grant | gives | provider |
|---|---|---|---|
| **Web** | `web` | eight actions — search, fetch, browse, crawl, map, extract, answer, monitor | one per action under `web:` — unset is ours |
| **Files** | `read` | Read, Glob, Grep — inspect but never modify; Read shows an image (PNG, JPEG, GIF, WebP, up to 3.75 MB: a screenshot, a design, a chart) to a model that takes images, and a model that does not is told it was left out | — |
| | `write` | Read, Write, Edit, Glob, Grep and MultiEdit. Read an existing file before changing it. Use [MultiEdit](tools#engine-tool-inputs) for ordered replacements in one file. Syntax warnings follow the save. | — |
| | `generate` | [Generate a file](generate) in project storage · `limits: {generate.pdf: 3}` | — |
| | `text` | `extract_text(path, lang?, ocr?, save?)` — a file it can reach as text: images and scanned PDFs (Persian and English OCR), text PDFs, DOCX, PPTX, XLSX, EPUB, HTML, and the speech in audio and video, read by CloudAgent's own extraction service ([Files to text](extract)). `lang` is `fa`, `en` or `auto` (default); `save: true` also writes `<path>.txt` beside the file (or under `outputs/` where it cannot write, or where that file already exists — it never overwrites). Text over 200 KB returns its start; `save: true` keeps all of it in the file (a second call is answered from the cache); files over 200 MB are refused; a long recording may take minutes. Platform runs only — on `cloudagent run` it says so and sends nothing. Named `text`, not `extract`, because `extract` is one of `web`'s actions. Platform limits: files up to the install's extraction limit (100 MB by default), 30 files a minute per agent in a run, 3 extractions at once per organization (shared with the dashboard and API) — past one the tool says when to try again; the same file with the same options is answered from the organization's earlier result. `limits: {text: 20}` caps it each time the agent works in a run | — |
| | `symbols` | `symbols(action, file_path, line, symbol?, column?)` — where a name is defined (`definition`) or every place it is used (`references`), by a language server: TypeScript and JavaScript, Python, Go. It follows imports and types as the compiler does, which a text search cannot. The server runs in the agent's own sandbox, is installed there on its first call (some seconds), and shows only files the file tools may read. The same tool is `Symbols` in `cloudagent` |
| **Code** | `code` | Bash — runs anything in the sandbox: Python and Node (packages via `runtime:`), Debian programs (`runtime: system:`), or a binary you ship. `run_in_background: true` starts a server, a watcher or a long build and answers with a job id (`b1`); use [BashJob](tools#engine-tool-inputs) with that `job` and `action` set to `wait`, `input` (with `stdin`, checked like a command) or `stop`. At most 8 at once; they end when the agent's work ends | — |
| **Memory** | `search` | `search_files(query)` over knowledge, memory, state and storage at every scope | — |
| | `history` | `recall_runs()` and `read_run(id)` — the project's last thirty finished runs | — |
| | `desks` | `recall_desk_runs()` and `read_desk_run(id)` — the same, across the organization's *other* projects: ten recent runs each, named per line, up to 100 runs in all. Run records, not files: the way a digest agent reads what every desk concluded this week | — |
| **Second opinion** | `debate` · `review` | `debate(topic, position?, context?)` — another provider's model argues an idea back; `review(diff | diff_path, paths?, instructions?)` — it reviews a change and lists what is wrong. Answered by `second_model:` ([below](#a-second-opinion-debate-and-review)) | the model in `second_model:` |
| **People** | `ask` | `ask_person(question, options?, browser?)` — asks the person running the desk while it works and waits for the answer ([below](#asking-a-person-while-it-works)) | — |
| | `peers` | `peers_list()` and `peers_message(to, text)` — the other agents running beside it in its parallel group, and a message to one of them (or all), which reaches that agent after its next tool call ([below](#asking-a-colleague-beside-you)) | — |
| **Installing** | `install` — every agent has it | `install(manager, packages)` — installs a missing program or library while it works: Debian packages (`apt`), Python (`pip`), Node (`npm`) ([below](#installing-what-an-agent-needs)) | `disallowedTools: [install]` removes it |
| **Colleagues** | `agents:` · `subagents:` | not in `tools:` — their own fields: consult a colleague for an answer, or delegate a job to one that works with its own tools ([consult](#consulting-colleagues), [delegate](#delegating-to-a-sub-agent)) | — |

### A second opinion: `debate` and `review`

`tools: [debate]`, `tools: [review]` or both give the agent a second
opinion from a model of **another provider** than its own — Claude's work
argued over or reviewed by GPT, and the other way round. `second_model:`
names that model, written `provider/model`:

```markdown
---
name: coder
model: anthropic/claude-opus-5-5
tools: [read, write, code, review]
second_model: openai/gpt-5.5
---
```

- **What leaves.** Only what the agent puts in the call, and all of it:
  for `debate` the topic, its position and any context it adds; for
  `review` the diff, the whole contents of each file it attaches, and its
  instructions. In a cloud run `review` may name files instead of pasting
  them (`diff_path`, `paths`): they are read in the sandbox, under the same
  rules as the file tools. Nothing is attached for it: not the conversation, not the
  agent's instructions, not the project's files it did not include. It all
  goes to the provider in `second_model:`.
- **What it costs.** That model's tokens, at its listed price, on the same
  meter as every model call: your organization's credits. No
  separate charge. In a cloud run each call is on the run's record with
  its cost. The run includes that cost when it checks the flow’s budget before
  the next group. If a call could exceed the agent’s own remaining budget,
  the runner refuses it before sending it.
  An agent asks one at a time; a second call while one is still out is
  refused, and asked again once the first answers. An agent that is retried
  after a debate or review answered (a busy or refused model) is not run
  again, so the second opinion is never paid for twice.
- **Where it works.** In `cloudagent` on your computer, on
  [CloudAgent's models](providers#foldruns-models) (on your own model key there
  is no second opinion there), and in cloud runs, whichever key the agent's
  own model is on, as long as CloudAgent can tell which provider that is (a
  `provider/model` name, or CloudAgent's models); when it cannot, or it is the
  `second_model:`'s own provider, the agent runs without them and says why.
  An agent that falls back to its `fallback:` provider runs that attempt
  without them. A local `cloudagent run` has no platform to ask: the tools
  say so and send nothing. Only the agent that lists them has them: a
  colleague it consults, a `verify: judge:`, a sub-agent that does not
  list them or names another `second_model:`, and `permissionMode: plan`
  cannot call them. `limits: {debate: 3}` caps the calls, held by the
  platform, not the sandbox.
- **What is checked.** They are offered only as the file grants them
  (`disallowedTools:` takes one away; in `cloudagent` also its project's
  or the organization's `AGENTS.md`), answered only by `second_model:`, and
  `{review: ask}` is not a grant: write `tools: [review]`. A missing or
  malformed `second_model:`, one of the same provider as `model:`, or one
  with neither tool, is a [check warning](checks).
- `[[review]]` is still your own tool named `review`, if you have one; the
  bare word is the built-in. `disallowedTools: [review]` takes it away.

The same tools are on `/v1/messages` for your own app
([API usage](api-usage#server-tool-a-second-opinion-from-another-providers-model)).

### Asking a person while it works

**Ask before the agent starts when you can.** A question you know before the work
starts goes on the agent's flow line as `ask: <question>`: the run parks with no
sandbox until someone answers, costs nothing while it waits, and the answer
reaches the agent's prompt. `ask_person` is for the rare question that only
comes up halfway through the work, and its wait is paid (below);
`cloudagent check` warns (`config/ask-paid-wait`) about an agent that may wait
long that way with no `ask:` on its flow line first.

`tools: [ask]` gives the agent `ask_person`. It posts a question — with up to
ten `options` when the answer is one of a few — and waits. The question shows
on the run page, in the dashboard's banner, in `cloudagent approvals`, and goes
wherever the project's `notify:` sends approvals. A person answers with a
click, a sentence, `cloudagent answer <run-id> "…"` or `POST
…/runs/<id>/answer`; the agent gets the answer within a second or two and
carries on where it was. Nobody answering in time is an answer too: the
agent is told to decide if that is safe, or stop and reply BLOCKED.

```yaml
tools: [read, write, ask]
ask:
  timeout: 2h        # how long it may wait — default 30m, at most 24h
```

**It costs while it waits.** The agent's sandbox stays up, so the wait is
charged as the agent's seconds like any other. A wait does not use up the
agent's `timeout:` (the work does), but it is capped: all the waits of one
agent's work in a run, every question and every retry of it, share one
allowance — the `timeout:` on its flow line, or 30 minutes without one. A question waits its `ask.timeout` or
what is left of that, whichever is less; once it is used up, a new question
gets the "nobody answered" outcome at once. The run page says what is left
when a question opens ("up to N min of paid waiting left for this step"), and
an agent asks at most three questions per try. An `ask:` on the flow line and an approval
gate (`!`) park the run and cost nothing while parked — use `ask_person` for a
question that only comes up halfway through, the flow line's `ask:` for one you
know about before the agent starts.

**Paid help in the browser.** Grant `tools: [web, ask]` and open one eligible cloud page with `live: true`. When the agent reaches a choice it cannot make, it can call `ask_person` with this input.

```json
{"question":"Please choose the delivery slot on the page, then hand it back.","browser":true}
```

The run stays active. **Needs you** and the inbox link to the waiting step. You can answer with recorded guidance before anyone takes control. After that only the holder can resolve it. Never put passwords or codes in an answer. The shared page stays visible. Waiting and driving share up to 300 paid seconds by default, subject to the remaining ask, funding and run limits. Expiry returns no answer. Inspect the page on handback. Approvals still use their own gate.

**Messages into a running agent.** On the platform, a person can also say
something to any running agent — the run page's box, `cloudagent message
<run-id> "…"`, or `POST …/runs/<id>/message`. It reaches the model after its
next tool call, as context; it never changes the agent's tools or what it may
do. A model writing without calling tools hears it at the next call it makes.
Every question, answer and delivered message is on the agent's trace and its
record. A local `cloudagent run` has no inbox; there `ask_person` asks on the
terminal when there is one. A `cloudagent` session on this computer gives its agent
the same `ask_person`: the question is shown at the keyboard, the choices as a
list (↑/↓, Enter, or a number) with "type my own answer" last, and Enter on an
empty answer says none was given. In a turn run from a script (`-p`), or for a
sub-agent, it is refused and the agent is told to decide or say what it needs.

### Asking a colleague beside you

`tools: [peers]` gives the agent `peers_list` and `peers_message`. Agents that
share a number in a flow run in parallel, and until this they ran blind to
each other: a writer that needed the image-maker's file name guessed it, and
an image-maker that found the plan's subject unusable had no one to tell.
Now an agent can ask the colleague beside it for what it has, in the moment,
instead of guessing, failing, or stopping for a person.

```yaml
tools: [read, write, peers]
```

`peers_list()` names the other agents of the group — each agent, its
number in the flow and the first line of its instruction — as they were when the group
launched. `peers_message(to, text)` leaves a message in that colleague's own
inbox, the same inbox a person's message uses, signed with the sender's
agent name; `to: all` reaches every sibling. It reaches the colleague after
its next tool call, as context, and the colleague answers the same way, so
nothing waits: the sender keeps working and reads what arrives after its own
next call. A message is a request or a fact, never a hand-over — the
receiving agent's tools and instruction do not change. A model writing
without calling tools hears a message at the next call it makes; a sibling
that has already finished reads nothing, and the sender is told nobody
received it.

The prompt tells the agent who runs beside it this run, so an agent that
happens to run alone knows not to wait for anyone. Each colleague has an
address, `agent#step` (the agent's name and its number in the flow), and a message is
signed with the sender's; a fan-out's instances share one agent name, so the
bare name reaches every instance and the address reaches one. A sibling
without `peers` of its own still receives: the inbox is every agent's, only
the sending is the tool's.

Every message, sent or received, is on the agent's trace and on its record
(`messages`, with `from` or `to`), and the run page shows the conversation
under the agent beside the person's own. A local `cloudagent run` has the same
line between siblings, in process; only a person cannot write in there.

**Retired**, still granted so a deployed agent keeps running, and each an
error in `cloudagent check` naming what to write instead: `files` and `bash`
(now `write` and `code`). The web is `web` alone; Anthropic's `WebSearch` and
`WebFetch` are not names to grant — a model provider's own search is chosen
under `web:` (`web: {search: zai}`), and anything else is an unknown tool.

Anything in `tools:` that no built-in claims is one of your own tools,
resolved against the project's `tools/` and then the organization library. A
`[[link]]` makes that explicit and is the only way to grant a tool whose name
a built-in would otherwise shadow:

```yaml
tools:
  - read              # the built-in group
  - [[search]]        # your tools/search.md, not the platform's search group
```

`{bash: ask}` is accepted for per-call approval in Claude Code; platform runs
disable ask-mode and log that they did.

## Calling an outside agent: `remotes:`

An agent can hand a request to an agent somebody else runs, over the
Agent2Agent protocol (A2A 1.0, JSON-RPC). You name the remote; the agent
calls it by that name and never sees a URL or a token.

```yaml
remotes:
  - name: invoice-checker
    card: https://agents.example.com/.well-known/agent-card.json
    secret: INVOICE_AGENT_TOKEN     # optional: a vault NAME, sent as a bearer token
    description: Checks an invoice against its purchase order.
```

| key | |
|---|---|
| `name` | kebab-case — what the agent calls it by |
| `card` | the https URL of the remote's agent card. Plain http, to `localhost` only, is for a laptop (or an install whose operator set `FOLDRUN_EGRESS_ALLOW_PRIVATE=1`); a hosted install calls https cards only, and never a private or internal address |
| `secret` | optional — the NAME of a vault secret, sent as `Authorization: Bearer …` to the card's origin and nowhere else |
| `description` | your words for it, the only text about the remote in the agent's prompt (the card's own text is the remote's, and is not trusted) |

It gives the agent four tools:

| tool | |
|---|---|
| `a2a_send(remote, text, data?, wait_seconds?)` | sends one request (text, and JSON as a data part) and waits, at most `wait_seconds` (default 60, at most 300), for the answer. Returns a handle with the answer or where the remote got to |
| `a2a_status(handle, wait_seconds?)` | where it got to, and the answer once it is done |
| `a2a_reply(handle, text, data?)` | answers a remote that asked for more (`input-required`) |
| `a2a_cancel(handle)` | asks the remote to stop; safe to repeat |

A slow remote is never sent the request twice. The remote's task id is kept
(in `project/state/a2a/<agent>/`) before any waiting starts, so a wait that
runs out says "still running" with the handle, and `a2a_status` picks it up —
in the same turn, a retry of it, or a later turn of the same agent in the
same run. The same request asked again in a run returns its handle. A request that ended without
success may be sent again on purpose.

What it may reach and send:

- **Network.** Each card's own site joins the agent's [network](network), and
  nothing the card says does: a card whose JSON-RPC interface is at another
  origin is refused, and a redirect is never followed.
- **The secret** is granted to the card's origin at the egress proxy, which
  fills it on the way out; it never enters the sandbox, even for an agent whose
  scripts get their secrets as values. On a laptop (`cloudagent run`) it reaches
  the four tools alone: no script, shell or consulted colleague sees it. Name
  it under the agent's own `secrets:` too only if a script really needs it. A secret the vault binds to other sites
  is not sent to a remote outside them — that remote is not called.
- **Size.** A card is read to 64 KiB and an answer to 1 MiB. Text and JSON
  only: a file part in an answer is named, never fetched.
- **Untrusted.** What a remote answers reaches the model fenced as data from
  another organisation's system, with invisible characters removed. An agent
  with `remotes:` counts as reading untrusted content in the
  [lethal-trifecta check](checks#security-lethal-trifecta).
- **Limits.** `limits: {a2a: 10}` caps the messages an agent sends (`a2a_send`
  and `a2a_reply`); `a2a.status`, `a2a.send`, `a2a.reply` and `a2a.cancel` cap
  each tool alone, so polling is capped apart from sending. An agent sends at
  most 50 messages and polls at most 600 times whatever `limits:` says.
- **Test runs** send nothing: `a2a_send`, `a2a_reply` and `a2a_cancel` say
  what they would have sent.
- **Retries.** An agent with `remotes:` acts outside the project, like one
  holding an `outward: true` tool: an agent that called a tool and then failed
  its `verify:` or `output:` check is not run again on its own, so the work is
  not asked for twice in other words.

`permissionMode: plan` withholds the four tools.

remotes: are not available to shared-sandbox sub-agents yet; give the
sub-agent `sandbox: own` or call the remote from the parent. A sub-agent
delegated to inside its parent's sandbox (the default, `sandbox: parent`) never
gets the `a2a_*` tools — they are the parent's, with the parent's remotes and
credentials — and a call to one is refused; the parent's trace and the
sub-agent's prompt say so when it declares `remotes:`. A `sandbox: own`
sub-agent runs each job in a sandbox of its own and gets its own `remotes:`, from
its own file, with its own secrets and network.

## Consulting colleagues

```yaml
agents:
  - [[fact-checker]]
```

Each name becomes a `consult_<name>(question)` tool. The colleague's persona
answers one self-contained question as a **toolless** call, inline, with the
spend landing on the consulting agent. Depth is one — consultants cannot
consult further. It is deliberately weak: a consult asks a specialist what
they think; it does not hand over the task.

## Delegating to a sub-agent

```yaml
subagents:
  - [[researcher]]
```

A sub-agent takes a whole job — read these forty pages, check these links,
work through this folder — in **its own context, with its own tools**, and
hands back what it found. The delegating agent's context stays on its own
work. It is the Agent SDK's own sub-agent (the model gets an `Agent` tool,
the way Claude Code delegates), fed from the named agents' files.

| | `agents:` — consult | `subagents:` — delegate |
|---|---|---|
| context | its own | its own |
| tools | none | its own `tools:`, cut to the delegating agent's |
| gives back | one answer to one question | the result of a job, in its reply |
| cost | on the consulting agent | on the delegating agent |

What keeps it inside the parent's work:

- **Never more than its parent.** A sub-agent's tools are its own `tools:`,
  resolved as they would be if it ran on its own, then **cut to what the delegating
  agent holds** — a sub-agent with `tools: [read, code]` under a parent with
  `tools: [read]` gets `read` only. Its `disallowedTools:` apply too.
- **Same sandbox.** Same files, same secrets and leases, the same path
  confinement and the same approval gates: the SDK runs a sub-agent's tool
  calls through the parent's own checks, and CloudAgent also refuses anything
  outside the sub-agent's list there.
- **One level deep.** A sub-agent never gets the `Agent` tool, so it cannot
  delegate again.
- **Its `description:` is required.** The model picks a sub-agent by it; a
  sub-agent without one is not delegated to, and `cloudagent check` says so.
- **Its `model:`** takes precedence, followed by the flow, project and organization
  defaults in that order. If none is set, it uses the parent's model. The
  parent's provider resolves the model for the shared sandbox.
- **Inside the parent.** Flows still decide what runs next — a sub-agent is a helper
  inside the agent that called it, never a place in the flow of its own. Its spend lands on
  that agent; the run trace shows its tool calls marked with its name, and a
  `delegating to <name>` line for each job it was given.

It works wherever the parent works: `cloudagent run` on your machine and a run on the
platform alike. `cloudagent check` errors on a name that is not an agent and on a
sub-agent with no description, and warns when a sub-agent would hold none of
its tools inside the delegating agent's.

### Isolated sub-agents: `sandbox: own`

A sub-agent shares its parent's sandbox: whatever it reads, it reads where the
parent's secrets are. For a sub-agent that reads untrusted content — web
pages, mail, uploads — put it in a sandbox of its own instead. The sub-agent
says so in its own file:

```yaml
---
name: reader
description: Reads the pages it is given and summarises them.
tools: [web]
sandbox: own
---
```

The parent is unchanged (`subagents: [reader]`). Its model gets a
`delegate_reader(job)` tool in place of the SDK's `Agent` tool for this one.

| | `subagents:` | `subagents:` + `sandbox: own` |
|---|---|---|
| where it runs | inside the parent's sandbox | a sandbox of its own, started for the job |
| tools | its own, cut to the parent's | its own — the parent may hold less |
| secrets, network, compute, runtime | the parent's | its own file's |
| gives back | its reply | its reply, and the files it changed, copied into the parent's sandbox |
| on the run | lines in the parent's trace | an entry of its own after the parent's, marked `subagentOf` |
| cost | on the parent | on its own entry, in the run's total |

What holds:

- **Its file decides what it holds.** Its `tools:`, `secrets:`, `network:`,
  `limits:`, `hooks:`, `runtime:`, `compute:` and `model:` are read exactly as
  if it ran on its own flow line. So a reader with `tools: [web]` and no secrets can
  serve a writer with secrets and no web: a page that tells the reader to
  send something finds nothing to send, and the writer never read the page.
  `cloudagent check` names what it holds that the parent does not
  ([`security/subagent-own-sandbox`](checks#security-subagent-own-sandbox)).
- **Only the reply comes back.** The reply is still text the parent reads —
  it can carry an instruction — but it reaches a model whose sandbox never
  held the page.
- **Files.** What it writes reaches the project when its job ends, and is
  copied into the parent's sandbox at the same paths before the reply comes
  back — so the parent's model, its `verify: file:` and the next agent all see
  it. The reply lists the paths. Up to 4 MiB and 100 files a job are copied
  back; what is larger is listed as not in the parent's sandbox and reaches
  the project for the next agent only. A file the parent had already
  changed in its own sandbox is not overwritten: the job's version is put
  beside it as `<name>.from-<agent><ext>`, and the reply says so. If both
  write one path, the parent, finishing later, wins — as between two agents of
  a parallel group.
- **One level deep.** Its own `subagents:` are not offered to it.
- **Time and spend.** A job runs within its parent’s `timeout:`. The parent
  waits for its jobs to finish, and stopping the run stops them too.
  If the sub-agent has its own `budget:`, the job reserves what remains of
  that agent’s per-run allowance. A second job for the same agent fails
  before starting if the first has reserved or spent the rest.
  In a flow, the job runs in its parent’s group and counts toward the
  [run’s budget](flows#a-runs-budget). The budget check lets the group finish.
  Once the run has spent that budget, a person decides before the next group
  whether to continue once, add more, or stop.
  When you launch the parent agent directly with a budget, each job can use
  only the unspent, unreserved launch budget. If none remains, the job is
  refused before it starts, even if the sub-agent has no budget of its own.
- **Out of memory or disk.** A job whose sandbox the platform ends for want
  of memory or disk comes back as failed, and its reply says so first: the
  size it ran at, and that anything it had already done outside still
  stands. It is not run again by itself, because its tools may already have
  acted. When the parent hands the same sub-agent a job again in that run,
  the job asks for one [size](#where-it-runs) class up (small to large, large
  to heavy), as do the jobs after it in that run; the job's record says so,
  and the organization's limits still decide. That is a rescue, not a setting:
  give the sub-agent the `compute:` it needs in its own file.
- **Needs a run.** On the platform each job starts a sandbox of its own.
  With `cloudagent run` on your machine no agent has a sandbox, so a job runs in
  the same process: its own context, tools and secrets, but the same files
  and network as the agent that asked — the agent's trace says so. Where
  nothing can start a job from inside an agent's sandbox (an install without the egress
  proxy), or nothing can stop one job's sandbox on its own (the local docker
  executor), the tool is not offered and the agent says so: a job whose parent
  stopped waiting must not run on. A sub-agent of `cloudagent` on your
  computer is the exception: there `sandbox: own` gets walls of its own on a
  private copy of the folder, which cannot read the folder itself, and its
  changes come back as a patch you are asked about once nothing it started
  is left running ([CLI](cli), `/setup agents`).

`cloudagent agent link <parent> --subagent <reader> --isolated` writes
`sandbox: own` on the reader along with the link.

## Where it runs

| field | |
|---|---|
| `compute` | `{vcpu, memory, disk}` caps one sandbox. Omitted figures use the install’s defaults. |
| `media` | `text` (default) \| `as-is` — what an image handed to it becomes. `text`: read on CloudAgent's servers (OCR) and given as text, no image tokens. `as-is`: it looks at the image itself (a UI, a chart, a design) with Read; the text stays beside it. Recordings and documents are always read into text. A read is charged at the `extract` tool's prices (per page, per page read by OCR, per minute of audio or video; [Files to text](extract#what-it-costs)); a failed read and a file read before are free. In `cloudagent` it is where the list for a named image starts |
| `runtime` | language runtimes, packages and Debian system packages the agent's own scripts need |

### `compute:` — sandbox limits

```yaml
compute: {vcpu: 1, memory: 6Gi, disk: 30Gi}
```

Cloud sandboxes accept `vcpu` of 0.25 or more, including fractional cores.
Use positive quantities in `Mi` or `Gi` for memory and disk. You can
leave out any dimension. By default the sandbox starts with 2 vCPU, 2Gi
of memory, and 8Gi of disk. An install can configure those defaults
([environment](environment)).

For each dimension the tightest limit applies across the agent, flow,
project, organization, and plan. The run page shows what the sandbox actually
held for billing. Kubernetes enforces all three limits on the sandbox.
The disk limit is for scratch space, including the sandbox's project copy.
A retry after memory or disk exhaustion can grow omitted figures within
the same ceilings. You can also write `compute:` inside `guardrail:`.

With resource limits enabled, `cloudagent --local` reads `vcpu` and
`memory` from top-level `compute:` or from `guardrail.compute`. Use at
least 0.5 vCPU in half-core increments and at least 256Mi of memory.
The disk limit applies to Kubernetes scratch space.

#### Ready sizes

On CloudAgent's cloud these ready sizes each fill one server, so they are the
sizes the editor offers first. `cloudagent usage rates` and the Usage page show
what an hour of each costs:

| `compute:` | vCPU | memory |
|---|---:|---:|
| `{vcpu: 2, memory: 6Gi}` | 2 | 6 GiB |
| `{vcpu: 4, memory: 6Gi}` | 4 | 6 GiB |
| `{vcpu: 4, memory: 13Gi}` | 4 | 13 GiB |
| `{vcpu: 8, memory: 13Gi}` | 8 | 13 GiB |
| `{vcpu: 8, memory: 28Gi}` | 8 | 28 GiB |

Any other size works too, and small agents share a server. The server always
has at least the cores you asked for, up to 16. Your plan's limit still applies: a size
over it is brought down to it.

On CloudAgent's cloud, an agent with more than 13 GiB of memory runs with at
least 4 vCPU, because that much memory takes a big server. Ask for fewer and
it runs, and is charged, with 4; the run's log says so.

#### Agents from before `compute:`

When upgrading an old agent, remove `size:` and `resources:`.
`cloudagent check` reports `config/removed-field` with the replacement
`compute:` line. The previous default figures were:

| old class | vCPU | memory | disk |
|---|---:|---:|---:|
| `small` | 1 | 1Gi | 2Gi |
| `large` | 2 | 2Gi | 8Gi |
| `heavy` | 4 | 8Gi | 20Gi |

Old `resources:` values override these figures in the conversion.
`resources.cpu` becomes `compute.vcpu`.

One command that grows without end does not cost the agent its work. While
an agent runs, CloudAgent watches its sandbox's memory, and when it passes 90%
of what the sandbox holds it stops the largest command the agent started
(TERM, then KILL), never the agent itself or its MCP servers. The agent goes on: the
command's result says it was stopped, and the run's trail says why
(`stopped <command>: the sandbox held … MiB of its … MiB`). Give the agent
more memory with `compute:` when its work needs it. Each
command may also run up to 10 minutes; a `timeout:` over that on the agent's flow line raises
it to that.

Your organization's plan may also cap what one sandbox can hold, and how much all of
an organization's running sandboxes hold together
([budgets and billing](budgets-and-billing)).

```yaml
runtime:
  python: "3.12"            # optional pin — fetched when the image lacks it
  packages: [pandas]        # pip, installed with uv
  node: true
  npm: [cheerio]
  system: [ffmpeg, libcairo2-dev]   # Debian packages, installed with apt
```

`system:` takes Debian (trixie) package names — a program (`ffmpeg`), a
library's headers for a pip package that compiles (`libcairo2-dev`,
`python3-dev`), a compiler (`build-essential`), `pkg-config`. They are
installed by the run container's start-up, as root, **before** anything the
model directs runs, and the agent then runs as the unprivileged agent user as
always. A name is checked against Debian's own naming rule, so it can never
become an apt option. The first sandbox that needs a set installs it with apt and
saves the result as a snapshot in the organization's runtime cache; every later
one restores the snapshot instead, in about a second (154 packages, 432 MB:
30 s through apt, under 1 s from the snapshot). A snapshot belongs to the
runner image it was built on: it is restored only onto an image whose
installed packages are exactly the same, because the files in it were built
against those packages. On the hosted platform the runner's operating system,
its Debian packages and its browsers are a base image of their own, which
changes only when it is refreshed: once a week, and at once when a critical
security fix is out for something in it. A release that changes only
CloudAgent's own code is built on the same base, so your snapshots keep working
after it. After a refresh, the first sandbox that needs a set builds a new
snapshot beside the old one — the run log then says
`(apt, 30s, 1 snapshot did not fit this image)` — and every sandbox after it
restores that one. A snapshot is also rebuilt 14 days after it was made, so
the packages in it pick up Debian's fixes. The run log says `system packages ready: … (snapshot, 1s)` or
`(apt, 30s)`, or fails the agent with apt's own reason.

A snapshot is written into the organization's runtime cache, which agents can
write — and it is restored as root. So it is **sealed**: the platform keeps a
key for each organization that agents never see, and a snapshot is restored only if
its seal, made with that key when the start-up built it, matches the package
set, the image and every byte of the file. A snapshot an agent rewrote, or one
whose seal does not match, is not restored; the sandbox installs with apt and the
run log says why on the next line — `snapshot refused: its contents do not
match its seal`. Even a sealed snapshot can only put package files where
packages go (`/etc`, `/usr`, `/var`, `/opt`), never a setuid file, a device,
or anything through a link or a folder an agent could change. A package set
that installs a setuid program is installed with apt every time
(`no snapshot kept: … is setuid or setgid`). On a laptop (`cloudagent run` with no container) there is nothing to
install into: the list is reported as assumed present.

Manim, for one, needs all four of its kinds at once:

```yaml
runtime:
  system: [build-essential, pkg-config, python3-dev, libcairo2-dev, libpango1.0-dev]
  packages: [manim]
```

A package that fails to install says why on the first line of the run log —
`` `pycairo` has to be compiled and this runner has no C compiler — add
`system: [build-essential]` … `` — with the installer's last lines under it.

An agent's own runtime and the runtimes of the tools it grants merge into one
environment for each agent's sandbox, so a tool carries its own dependencies and the agent
does not repeat them.

The image an agent runs in is small on purpose: an interpreter, `uv`, `npm`,
and none of the world's packages — no compiler, no media tools. What an agent needs arrives through
`runtime:` — built once per distinct declaration, kept in the organization's
cache, and reused by every later run and every agent that declares the same
thing. The environment comes first on `PATH`, so a tool file that says
`interpreter: python3`, a `#!/usr/bin/env python3` shebang and a bare
`python3` in Bash all find the packages. A cached environment is checked
before it is used, and rebuilt when it no longer holds what it promised (an
interrupted build, an image whose python changed). One nobody has used for
30 days is pruned.

Agents that need the same environment at once build it once: the others
wait. A build that fails leaves a `.failed` marker with its error for 60
seconds, and an agent waiting on it stops at once with that error instead of
waiting out the clock. `python: false` and `node: false` mean the agent wants
none — no environment is built for them.

On a platform, a deploy builds the environments its agents need before any
agent does: `cloudagent deploy` waits for them and prints each one, ready or
failed with the installer's own error, and `cloudagent runtimes` asks again
later — as does the **Runtimes** panel on the project's overview page. A package that will not install is heard at deploy, not from the
first scheduled run.

## Installing what an agent needs

An agent does not have to know in advance what it will need. Every agent has
`install`, and when a command says `ffmpeg: command not found` or a script
says `No module named manim`, the agent installs it and carries on:

```
install(manager: "apt", packages: ["ffmpeg"])         # Debian programs and libraries
install(manager: "pip", packages: ["manim>=0.19"])    # Python packages
install(manager: "npm", packages: ["sharp"])          # Node packages
```

What it installs is usable by its next command — on `PATH`, importable — and
lasts for the agent's work in this run: its container, and everything
installed in it, is destroyed when that work ends.

The agent is never root. A Debian package is installed by a small helper the
container's root start-up leaves running before it drops to the agent user;
the agent can only ask it, by name, and each name is checked against Debian's
naming rule, so nothing but a package name reaches apt. It restores the same
snapshots as `runtime: system:`, so a set the organization's agents declare is back
in about a second; it never saves one, because it runs beside the agent's own
code, and only a sandbox's start-up, before any of that code exists, seals a
snapshot. Declare a package in `runtime: system:` to have it from a snapshot.
pip and npm packages need no root
and are installed as the agent, into a directory of the sandbox's own.

A pip or npm package runs none of its own code on the way in. npm installs
with `--ignore-scripts` — no `preinstall` or `postinstall` — and pip takes
built wheels only (`--only-binary :all:`), because building a source package
runs its `setup.py`. Debian packages are different: apt runs their
maintainer scripts as root, which is why only the start-up's helper installs
them, and only by a checked package name from Debian's own archive. A package that exists only as source is refused with the line
to add instead: `runtime: packages:` builds it before the agent starts, where the
build is declared and cached.

Each install is in the run log with the line that would have it ready before
the agent starts — `install: apt ffmpeg — ready (snapshot, 1s). To have it
before the step starts: runtime: system: [ffmpeg]`. Moving it into `runtime:`
is a speed-up, never a requirement. `disallowedTools: [install]` takes the
tool away; `permissionMode: plan` has no `install`, being read-only. On a
laptop (`cloudagent run`, no container) pip and npm work and apt says it can't.

## Its own model credential

```yaml
provider:
  name: groq
  token: ${GROQ_API_KEY}
  models: { haiku: llama-3.3-70b-versatile }
```

A name resolves to the endpoint, its wire format and where the key goes;
`base_url:`, `format:` (`anthropic` | `openai` | `responses`) and `auth:` (`bearer` |
`x-api-key`) spell the same thing out for an endpoint no preset covers.
`params:` passes anything else the provider accepts — `temperature`, `seed`,
`response_format` — merged into the request verbatim, with a `null` value
*removing* a field rather than setting it. See [Providers](providers).

## Running on a clock

An agent has no clock of its own — only a **flow** runs on a schedule. Put
`schedule:` (5-field cron, or `@hourly`/`@daily`/`@weekly`/`@monthly`) on the
flow that runs this agent; a single-agent job is a flow of one agent. A `schedule:`
written in an `agent.md` fires nothing, so `check` and `deploy` refuse it
rather than let it deploy dead. See [Writing a flow](flows).

### `timezone:` — the calendar this agent works to

`timezone:` is also what "today" means to the agent while it works: its `TZ`
and the date it is told in its prompt, the same date its scripts and its
`verify:` shell see as `$FOLDRUN_DATE`.

It resolves nearest-wins, and each level inherits the one above it unless it
says otherwise:

```
agent frontmatter → the flow's timezone: → project AGENTS.md →
organization AGENTS.md → FOLDRUN_TIMEZONE → UTC
```

So an agent that must file against a US business day says so on its own file
even when its flow runs on Sydney time. Every agent's trace names the zone it
worked to and the level that set it.

Either an IANA name (`Australia/Sydney`) or a plain fixed offset —
`UTC+10`, `GMT-5`, `+10:00`, `-05:30`, or a bare `UTC` — is accepted at
every level:

```yaml
timezone: UTC+10
```

A value that is neither is refused by `cloudagent check` and by a deploy. If one
reaches a run anyway it never fails the agent: the agent falls through to the
next level and says, once, what it could not read and what it used instead.

## Everything beside the file

```
agents/reporter/
├── agent.md          # required
├── skills/           # one capability per folder
├── knowledge/        # given to it; it may read, never write
├── memory/           # what it learned; it writes here
```

`memory/` writes are the only writes an agent may make outside `outputs/`
without an explicit `write` grant. `knowledge/` is denied outright — through
the file tools and through bash.

### Where files live, from the agent's point of view

An agent's working directory is its own folder, `agents/<name>/`, and every
path is relative to it. Scratch left in that folder is discarded after the step.
Use `outputs/` for work the next step needs and `project/state/` for later runs.
A step with source-edit approval can update a file it was handed or add a recognized
project definition or its supporting files. The project root is `project/` (the older `workspace/` still works) — write that,
everywhere: in the agent's prose, in a flow's options, in a script's
arguments and in a shell command.

| place | write it as |
|---|---|
| a deliverable for a person | `project/storage/report.md` |
| what the next run needs | `project/state/history.md` |
| this run's scratch | `outputs/draft.md` |
| the organization library (read-only) | `account/knowledge/prices.md` |

`project/` resolves the same in the file tools (Read, Write, Edit, MultiEdit, Glob,
Grep), in Bash and the scripts it runs, in folder tools, and
in a shell `verify:` — while the agent works its folder links `project` (and the older
`workspace`) to the project root, removed when its work ends. Existing `../../storage/…` paths still reach the same place.
`cloudagent check` suggests the `project/…` spelling.

A program started through the link is its own main module, as it would be
anywhere else. `node project/tools/check/run.mjs` loads the file by its
real path while `process.argv[1]` holds the path as typed, so the usual
`import.meta.url === pathToFileURL(process.argv[1]).href` check was false
and the program exited 0 having done nothing — a `verify:` that ran it
passed on every input. Every child an agent starts (Bash, a shell `verify:`,
folder tools, the Test button) now has `process.argv[1]`
set to the real path when it goes through the link, by a preload in
`NODE_OPTIONS`; nothing else about module resolution changes, and a
`node_modules/.bin` command runs as before. Python needs nothing:
`python3 workspace/x.py` is `__main__` either way. The Test button stands in
an agent's folder with the same link, so a tool that reads
`project/state/…` tests as it runs.

There is no `/tmp` for an agent, and no absolute path is inside its
project. A directory a tool made outside the project — a repository it
cloned, say — is reached only through that tool's own read or find action.
A path outside the project is refused with a message naming the path the
agent probably meant; the run page and the agent's Activity page count those
refusals for each agent in each run, because each one is a wasted turn and a prompt that names
the exact path brings the count to zero.

### Handing work to a later agent

An agent is handed the replies of every earlier group. When the reply is a
report a person should also read, or a list a later agent must get exactly,
write it to `project/storage/` as well — a tool that takes an `out=` path
and tees its own output there is the reliable way, because a model asked to
copy a long report by hand shortens it. Reply with one line saying what you
concluded; the file is the record.

## AGENTS.md — context above the agent

Two scopes, both optional, both inherited: `<organization>/AGENTS.md` for everyone,
`<project>/AGENTS.md` for one project. Set `model:` and `effort:` in
either file to supply defaults for agents and flows that leave them unset.
The project wins over the organization for each field. The values are the same as
in `agent.md`, and the console's enabled model list still applies. See
[Settings order](projects#settings-order).
### `language:` — the language this agent works in

```yaml
language: fa-IR        # a BCP-47 tag: en, en-AU, fa, pt-BR
```

Prose in AGENTS.md reaches the model and nothing else. A search engine
asked in English answers in English whatever the agent was told; a browser
reports `en-US` to every page; a fetch sends no `Accept-Language`.
`language:` is what those read. It never decides how a person is answered:
an agent answers someone in the language they wrote in, whatever is set
here. When a language is set, the agent a person's message reaches (a turn
of a conversation: `cloudagent`, the dashboard) gets one line ahead of
the message, `Reply language: English (en)`, read from the message itself —
by its letters (Persian, Arabic and Urdu by their own; a word all three
share by the setting), then a few common words for languages written in
Latin letters, English unless two signs say another. Code, paths and links
do not count; an ask in so many words ("reply in Persian", "به انگلیسی
جواب بده") wins; a message too short to tell gets no line. A later agent in the flow,
and an agent with no language set, get none. Set it and three things happen: the prompt
gains a sentence naming the language for what the agent produces on its own, `web action=search` asks the engine in it
(and for its region, when the tag has one), `web action=browse` reports it as the
page's locale, and `web action=fetch` requests it. A `language=` argument on
`web action=search`, or `locale=` on `web action=browse`, overrides it for one call.

It cascades like the clock: agent frontmatter → project `AGENTS.md` →
organization `AGENTS.md` → `FOLDRUN_LANGUAGE` → English. Leave it out to
inherit. A value that is not a tag — `Persian` where `fa` was meant — is
refused by `check` and by the deploy, in one sentence, rather than being
read as English by every tool.

### `web.browse:` — which browser, and how it presents itself

The browser's identity is part of the agent, not of each call:

```yaml
web:
  browse:
    engine: firefox
    user_agent: "Mozilla/5.0 (Macintosh; …) Chrome/153.0.0.0 Safari/537.36"
```

Cloud browsing defaults to Google Chrome stable (`chrome`). The standalone
tool defaults to `chromium`. You can also set `engine` to `firefox`, `safari`,
`lightpanda`, `obscura`, or `edge` where Microsoft Edge is installed (not in
the cloud). A call names the same setting `browser=` or
`engine=`. See [Engines](tools#engines) for what each can do and which
combinations `check` refuses. `version` picks a build (`stable`/`beta`/`dev`
for Chrome, or a binary installed in the image). `live: true` keeps the page
open between calls so you can fill in a multi-page form one page per call.
`user_agent`,
`cookies` (a vault name, never the cookies), `cookie_domain`, `storage` and
`storage_origin` (the same, for a login kept in localStorage or IndexedDB
rather than a cookie), `device`, `locale` and `timezone` complete the picture. `headless: false`
runs the same browser with a window (on a virtual screen where the machine
has none); unset is the usual no-window browser. The same key still
takes a vendor name on its own (`web: {browse: browserbase}`), and inside a
block that is `via:`. It cascades like the clock — agent, project, organization
— and a call argument overrides it for one call. Full table and the reasons:
[Tools](tools#how-this-agents-browser-presents-itself).

The environment a page is tested in goes in the same block, and in
`identities:`: `screen`, `scale`, `mobile`, `touch`, `cores`,
`reduced_motion`, `contrast`, `forced_colors`, `media`, `network`,
`cpu_slowdown`, `clock`, `javascript`, `text_size`, `vision`, `posture`,
`sensors`, `idle`, `client_certificate` (a vault name) with
`client_certificate_origin`, `camera: test`, `microphone: test` and `fonts`
(the project's own font files). `check` refuses one the engine cannot do. See
[The environment a page is tested in](tools#the-environment-a-page-is-tested-in).

The same block says what the agent may do with its browser, and those keys
are locks, not defaults: `allowed_domains:` (the only hosts it can reach — a
call may narrow the list, never widen it) and `deny:` (actions it may never
take, like `eval` or `download`; a misspelt one is refused by `check`).
Beside them: `boundaries: true` marks the page's words in every reply,
`init:` runs project scripts before each page's own, `extensions:` loads
unpacked Chrome extensions, `webgpu: true`, `ignore_https_errors: true`, and
`state_key:` names a secret that encrypts saved logins; `state:` names a saved login every call uses (beside `cookies:` it needs `state_key:`, and the secret then seeds it once — see tools.md); `video: true`
records every call for the run page to play, and `live_view: false` stops
the page being shown live there. See
[What this agent's browser may do](tools#what-this-agents-browser-may-do).

What a call reads is not in the block: `mode`, `interactive`, `within`,
`delta`, and the numbered elements an action names as `"@e4"` are per call.
The numbers come from the last `mode=aria` (or annotated screenshot) in the
same `session` and are kept in the run's
`outputs/.browser/refs.json`, not in any file you write — see
[Numbered elements](tools#the-browser-in-full).

### `region:` — the country this agent works for

```yaml
region: au             # ISO 3166: au, ir, de, us
```

A language is not a country. `pt` says nothing about whether the customer
pays in reais or euros, `ar` nothing about whether the weekend is Friday
or Saturday, `en` nothing about miles. `region:` is the one key that says
which country, and the runtime derives the rest rather than asking for it:

| derived | from | example for `region: ir` + `language: fa` |
|---|---|---|
| currency | a table by country | `IRR` |
| units | metric, or imperial for the US | `metric` |
| calendar, and today's date in it | the locale's first calendar | `persian — today is ۲۶ شهریور ۱۴۰۵` |
| week start and weekend | the locale's week rules | starts Saturday; weekend Friday |
| date order, 12/24-hour | the locale's formats | `۲۶ شهریور ۱۴۰۵`, 24-hour |
| text direction | the script | right to left — `dir="rtl"` on anything rendered |

Set it and the prompt gains a `# Locale` block stating exactly those facts,
`web action=search` asks the engine for that country, and the sandbox carries
`FOLDRUN_REGION`, `FOLDRUN_CURRENCY`, `FOLDRUN_UNITS`, `FOLDRUN_CALENDAR`,
`FOLDRUN_DATE_LOCAL` (only when the calendar is not Gregorian) and
`FOLDRUN_RTL` for scripts. Three overrides exist for the cases where a
derivation is wrong for a business — `currency: usd` for an Iranian firm
that invoices in dollars, `calendar: gregory` for one that files to a
Gregorian regulator, `units: imperial` — and nothing else is a key.

It cascades like `language:`: agent → project `AGENTS.md` → organization
`AGENTS.md` → `FOLDRUN_REGION` → the region in the language tag (`en-AU`
says AU) → none. With none, nothing is invented: no currency, metric,
Gregorian. `region: Australia`, `currency: dollars`, `units: both` and a
calendar the runtime does not know are refused by `check` and the deploy.

`provider:`, `runtime:`, `timezone:` (see above — the clock cascades down
from here), `notify:`, `budget:` (a cap in USD over
a month — `60` — or a day or week — `60/day`, `60/week`; unset is no limit),
`concurrency:` (in the organization's file: how many of its runs go at once — the
next one waits its turn; see [Budgets and billing](budgets-and-billing)),
`deploy_block:` (`none`, the default, `secrets` or `security` — what the
scanner's findings do to a deploy; see [Checks](checks#blocking-a-deploy)),
`limits:` (call limits for each agent's work in a run, as defaults — the one key that merges: an
agent’s `limits: {web.search: 40}` can lower that key and inherits the rest),
`web.browse:` (see above),
`foldrun_version:` — and the body is context every agent works under.

Nearest wins, but a **key** replaces the whole value rather than merging into
it: an agent's `notify:` replaces the organization's, it does not add to it.

## Checking it

`cloudagent check` validates all of this offline, before any model is called —
a tool, skill or colleague that names nothing, a flow line that names a missing
agent, a broken script path. Run it the way you would run a typecheck.
