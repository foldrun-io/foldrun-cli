---
title: Ways in
description: Every door an outside caller reaches foldrun's agents and flows by — REST, MCP, A2A, webhooks, email — and what each does to start, follow, read, cancel and retry a run.
---

<!-- Generated from foldrun-core/src/door-capabilities.ts by
     `node scripts/doors-doc.mjs` in foldrun-core. Edit the list, not this page. -->

# Ways in

Anything outside foldrun can start your agents and flows. Each door below
does five things, or says why it does not:

- **Start** a run of a flow, or of one agent.
- **Follow live**: watch the run as it goes, without asking again and again.
- **Result**: read what the run answered, or why it failed.
- **Cancel**: stop a run that is going.
- **Sent twice, one run**: a retried request starts no second run.

Each *Yes* is proven by tests that run on every change. *—* means the door
is not for that. `/v1/messages` is a model door: it answers one model call
and never runs an agent.

## In and Out in the dashboard

Direction is who starts the call. **In** is something outside calling
foldrun; **Out** is foldrun calling something outside. The organization and each
project have the same two sections:

- **Organization → In**: *API keys* (personal keys), *Connected apps* (apps you
  approved by signing in) and *API endpoints* (the shared addresses: REST,
  MCP, the run socket and the model API).
- **Project → In**: *Flow endpoints*, every flow's own webhook, email or A2A
  address, with the token that opens it, the checks at its door and the
  deliveries that reached it.
- **Out**: *Event subscriptions* (the organization's own events) or *Flow
  notifications* (a project's `notify:`), then *MCP servers*, *Remote
  agents* and *APIs & services*, what the agents call.

**Add MCP server** and **Add API** save a tool for one project or for the
entire organization. Organization tools appear once in the organization's
list. For MCP, enter a sandbox command with pinned package versions or a
remote URL. For a remote server that needs OAuth, set **Sign-in** to
**OAuth connection** and choose an existing vault connection or select
**Connect a new one…**. See [Connect a service](oauth#connect-a-service).

In **Organization → Out → Event subscriptions**, enter an HTTPS receiver
and pick the events to send. Leave **Projects** empty to receive events
from all projects.

What starts a flow on its own (a schedule, a watch) is not an outside
caller: it is in the project's **Flows → Triggers** tab.

| Door | Start | Follow live | Result | Cancel | Sent twice, one run |
|---|---|---|---|---|---|
| REST API | Yes | Yes | Yes | Yes | Yes |
| MCP | Yes | No | Yes | Yes | Yes |
| A2A | flows: Yes, agents: No | flows: Yes, agents: No | flows: Yes, agents: No | flows: Yes, agents: No | flows: Yes, agents: No |
| Webhook | flows: Yes, agents: No | No | flows: Yes, agents: No | No | flows: Yes, agents: No |
| Email | flows: Yes, agents: No | No | flows: Yes, agents: No | No | flows: Yes, agents: No |
| Run socket | Yes | Yes | Yes | Yes | Yes |
| `/v1/messages` | — | — | — | — | — |

## REST API

`/v1/projects/<ws>/…`, an API key or an OAuth app's token. HTTP, OpenAPI 3.1 (`/v1/openapi.json`). The whole platform; every other door is a view on these routes.

| | Flows | Agents | How, or why not |
|---|---|---|---|
| Start | Yes | Yes | `POST …/flows/<flow>/run` and `POST …/agents/<agent>/run`, with `task`, `context`, `inputs`, `customer`, `test`. |
| Follow live | Yes | Yes | `GET …/runs/<id>/stream`: server-sent events, the whole record then (`?delta=1`) only what changed; `Last-Event-ID` resumes. |
| Result | Yes | Yes | `GET …/runs/<id>`, or `?wait=true` on the start or the run: the result, or a failure as `ok: false`. |
| Cancel | Yes | Yes | `POST …/runs/<id>/stop`: the run ends and its sandbox is destroyed. |
| Sent twice, one run | Yes | Yes | An `Idempotency-Key` header replays the first answer for a day; an agent run also takes a `request` id that finds its run again. |

## MCP

`POST /v1/mcp` (Streamable HTTP), or `foldrun mcp` over stdio; an API key or an AI app's OAuth sign-in. Model Context Protocol 2025-11-25. For AI apps: Claude Desktop, Claude Code, Cursor, Codex.

| | Flows | Agents | How, or why not |
|---|---|---|---|
| Start | Yes | Yes | Each flow and agent the key may run is a tool of its own, `flow__<ws>__<flow>` and `agent__<ws>__<agent>`, with its input schema (a flow's `a2a: input:` when it has one), 100 to a page. Left out: a name past 64 characters or not made of letters, digits, `-` and `_`, and anything past the first 2,000 in the organization; `run_flow` and `run_agent` take any by name. |
| Follow live | No | No | foldrun's MCP endpoint is stateless (one JSON answer per request, no session), so a tool call cannot stream progress. Follow the run with `get_run`, or with the REST stream. |
| Result | Yes | Yes | `get_run`: the run, its result and why it failed, cut at 100,000 characters; `GET …/runs/<id>` over REST has it whole. |
| Cancel | Yes | Yes | `stop_run`. |
| Sent twice, one run | Yes | Yes | The `Idempotency-Key` header of the MCP request reaches the run route: a retried tool call starts one run. |

## A2A

`/v1/inbound/<id>`, an A2A key. A2A 1.0 (JSON-RPC binding). For other agents. Serves flows published with `a2a:`.

| | Flows | Agents | How, or why not |
|---|---|---|---|
| Start | Yes | No | `SendMessage` on a published flow (`a2a: publish: true`), text and JSON in. A2A starts a flow. To run one agent this way, give it a flow of one agent (`1. [[agent]] — …`). |
| Follow live | Yes | No | `SendStreamingMessage` and `SubscribeToTask`: server-sent events, the Task first, then the task's state and result as the stream reads them (two changes between reads arrive as the later one), closing at the end (`capabilities.streaming: true`). Access is checked again on every read: a revoked key or an unpublished flow ends the stream. |
| Result | Yes | No | `GetTask`, or a blocking `SendMessage`: the result as an artifact (text, and JSON when the last agent answers `output: json`). |
| Cancel | Yes | No | `CancelTask` stops the run; cancelling twice is the same answer. |
| Sent twice, one run | Yes | No | The message's `messageId`: the same message again is the same task, one run; another message under it is refused. |

## Webhook

`POST /v1/inbound/<id>`, the flow's hook token. Standard Webhooks (signatures), HTTP. For a system that sends events: GitHub, Stripe, a form. A flow with `trigger: webhook`.

| | Flows | Agents | How, or why not |
|---|---|---|---|
| Start | Yes | No | A delivery starts the flow (after its `filter:`, signature and webhook.before hooks) and is answered `{ runId }`. A webhook starts a flow. To run one agent this way, give it a flow of one agent (`1. [[agent]] — …`). |
| Follow live | No | No | The hook token opens nothing but the hook. Follow the run it answers with the REST stream, with an API key. |
| Result | Yes | No | `GET …/runs/<id>` with an API key has the whole run. The flow's `notify:` can tell your URL as well: a summary and the run id, on the events it names (failed and awaiting approval unless it lists `completed`), signed when a signing secret is set (Standard Webhooks). |
| Cancel | No | No | The hook token cannot stop a run; `POST …/runs/<id>/stop` with an API key can. |
| Sent twice, one run | Yes | No | `idempotency: <header>` or `body:<field>` on the flow: a delivery sent twice starts one run. |

## Email

`POST /v1/inbound/<id>` from a mail provider's inbound parse, the flow's token. JSON or inbound-parse form. A flow with `trigger: email`.

| | Flows | Agents | How, or why not |
|---|---|---|---|
| Start | Yes | No | A message starts the flow, its sender, subject and text as the task, and is answered `{ runId }`. An email starts a flow. To run one agent this way, give it a flow of one agent (`1. [[agent]] — …`). |
| Follow live | No | No | Mail has no live channel back. Follow the run with the REST stream, with an API key. |
| Result | Yes | No | `GET …/runs/<id>` with an API key has the whole run. The flow's `notify:` can tell a URL or an address too: a summary and the run id, on the events it names (failed and awaiting approval unless it lists `completed`). |
| Cancel | No | No | Nothing in a mail can stop a run; `POST …/runs/<id>/stop` with an API key can. |
| Sent twice, one run | Yes | No | `idempotency: body:message_id` on the flow: a message delivered twice starts one run. |

## Run socket

`/v1/projects/<ws>/socket` (subprotocol `foldrun.runs.v1`), an API key or an OAuth app's token. WebSocket (RFC 6455). For a program that keeps one connection open: start, follow, answer, approve and stop runs over it; each frame is the REST route it names, with that route's checks.

| | Flows | Agents | How, or why not |
|---|---|---|---|
| Start | Yes | Yes | A `start` frame names a flow or an agent; it is the REST run route, and the run is followed at once. |
| Follow live | Yes | Yes | A `follow` frame sends the run's events as they happen; `after` picks up from the last cursor after a reconnect. |
| Result | Yes | Yes | The followed run ends with `done`; a `get` frame reads the run's record at any time. |
| Cancel | Yes | Yes | A `stop` frame stops the run, as `POST …/runs/<id>/stop` does. |
| Sent twice, one run | Yes | Yes | Every frame that changes something carries an `idempotencyKey`, sent as the route's `Idempotency-Key`: the same start twice is one run. |

## `/v1/messages`

`POST /v1/messages`, an API key. Anthropic Messages API. A model door, not an agent door (owner, 2 Dec 2026): an agent run is long, may wait on a person and runs tools in a sandbox, which one model reply cannot say honestly. Call agents through REST, MCP or A2A.

| | Flows | Agents | How, or why not |
|---|---|---|---|
| Start | — | — | `/v1/messages` is a model door: it answers one model call, never an agent or a flow run. |
| Follow live | — | — | `/v1/messages` is a model door: it answers one model call, never an agent or a flow run. |
| Result | — | — | `/v1/messages` is a model door: it answers one model call, never an agent or a flow run. |
| Cancel | — | — | `/v1/messages` is a model door: it answers one model call, never an agent or a flow run. |
| Sent twice, one run | — | — | `/v1/messages` is a model door: it answers one model call, never an agent or a flow run. |
