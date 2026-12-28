# MCP: AI apps

CloudAgent is an [MCP](https://modelcontextprotocol.io) server. An AI app that
speaks MCP — Claude Code, Claude Desktop, Cursor, Codex — connects to your
organization and gets tools for what you would otherwise open the dashboard for:
what waits on you, the gates and questions, the runs and flows, a file, and
the decisions — approve, answer, message, start, stop.

Ask it "what is waiting on me in CloudAgent?", "why did last night's run of
`weekly` fail?" or "approve the draft in run r-…, and say why".

There are three ways in, and they serve the same tools:

| | needs | for |
|---|---|---|
| OAuth | nothing: you approve the app in CloudAgent | claude.ai (web and phone), and any app that signs in by itself |
| `cloudagent mcp` | the CLI, signed in (`cloudagent login`) | an app on the same machine — nothing to paste |
| `POST /v1/mcp` with a key | an API key | an app that takes a header, or a machine without the CLI |

## Connecting

### claude.ai, and apps that sign in

In claude.ai: **Settings → Connectors → Add custom connector**, name it
cloudagent, and give it the MCP address on your dashboard's address (where
you sign in):

```
https://<your dashboard>/v1/mcp
```

The API's address (`https://api.cloudagent.ir/v1/mcp`) works too, for an app that signs in
and with an API key in a header alike: the app is sent to the dashboard to
sign in, and the token works at both addresses.

Leave the OAuth client ID and secret empty — claude.ai registers itself. When
you click **Connect**, it sends you to CloudAgent: sign in if you are not, and a
page says which app is asking, where the answer goes (`claude.ai`), and lets
you choose:

- **what it may do** — read only (inbox, runs, flows, files), or read and act
  (also start and stop runs, approve gates, answer and message agents, and
  create projects and write or delete their files);
- **which projects** — every one you may open, or the ones you tick.

**Connect** sends you back to claude.ai, connected; **Deny** sends it a no.
It is the same in the Claude apps on a phone, which share claude.ai's
connectors, and in any MCP client that follows the MCP authorization spec.

### With the CLI

On a machine that is signed in:

```sh
claude mcp add cloudagent -- cloudagent mcp           # Claude Code
codex mcp add cloudagent -- cloudagent mcp            # Codex
```

Claude Desktop, Cursor and other apps that take a JSON config:

```json
{ "mcpServers": { "cloudagent": { "command": "cloudagent", "args": ["mcp"] } } }
```

`cloudagent mcp` forwards each message to the platform the CLI is signed in to,
as the organization `cloudagent whoami` names — `--profile <name>` picks another
signed-in profile, `--url` and `--token` (or `CLOUDAGENT_URL`, `CLOUDAGENT_TOKEN`)
another platform or key. The organization is pinned when it starts — `cloudagent use`
in another terminal never moves a running session — and the key is read again
for every message, so a sign-in another command renews is picked up; the
renewal itself is checked again twice a day. Typed into a terminal it prints
how to connect and exits: it is for an app to start.

### Projects in Claude Desktop

A project in Claude Desktop is a folder on your computer.
`cloudagent projects folders` makes one for each project of your organization,
in `~/CloudAgent`. Open it once in the app: **Projects → New project → Use a
folder**. Each folder holds one `CLAUDE.md`, which tells Claude which project it
is and to work by that project's `AGENTS.md`, read through `cloudagent mcp`. The
files stay on the platform, so a change there reaches the next chat.

While the folders are there, `cloudagent mcp` adds one for each project made since,
each time the app starts it. It never brings back a folder you removed and never
deletes one.

### With a key

Over HTTP, with a key from the API keys page:

```sh
claude mcp add --transport http cloudagent https://<your platform>/v1/mcp \
  --header "Authorization: Bearer fr_api_..."
```

**Connected apps** (under *In* in the organization sidebar) shows this install's
address and the same lines, above the apps already connected.

## Connected apps

Every app connected over OAuth is listed in **Connected
apps**: AI apps on `/v1/mcp`, and apps that call the REST API with the scopes
a person approved ([OAuth apps for the REST API](api#oauth-apps-for-the-rest-api)).
Each shows the app, where its answers went, whose approval, what access (an
API app's scopes) and which projects, when it was connected and last used;
**Details** adds its client id, the role it acts as and, once ended, what ended it. **Disconnect** ends it —
every token it holds stops at once — and the person can connect it again. You
see your own; an admin sees everyone's and may disconnect any.

```sh
cloudagent mcp connections            # yours, or everyone's for an admin (--all adds the disconnected)
cloudagent mcp connections <id>       # one: its scopes, projects and the role it acts as
cloudagent mcp disconnect <id>        # asks first; --yes on a pipe
```

What a connection may do is decided at every call, not only when it was
approved: it acts as the person who approved it, at the lower of the role
they chose then and the role they hold now, in the projects both allow. A
person who leaves the organization, or is made a viewer, takes their apps with
them. The access token lasts an hour and opens `/v1/mcp` only — sent to any
other route it is refused. Refresh tokens rotate on every use, and one used
twice disconnects the app: someone else has a copy. **Machine clients.** A program with no person to approve it, such as a
nightly job, a CI pipeline or another service, can sign in with client
credentials. An admin registers it in Connected apps
(**Add a machine client**), or with `cloudagent mcp clients add <name>`, choosing
its role, its projects, and whether it may act or only read. It gets a
client id and a secret, shown once, or it registers public keys and signs
assertions (`private_key_jwt`). It asks the token endpoint with
`grant_type=client_credentials` and gets an access token for an hour, with no
refresh token: it simply asks again. It acts within the role and projects of
the admin who registered it, and stops if that admin loses them. It is listed
with the connected apps, and disconnecting it ends it at once: its next token
request is refused with `invalid_client`.

An app that holds a private key can authenticate with it instead of a client
secret (`private_key_jwt`). It registers its public keys (`jwks` or
`jwks_uri`) and signs a short assertion each time it uses the token
endpoint. A copied assertion is refused when it is used a second time.

An app can also end its own connection by handing a token back to
`/v1/mcp/oauth/revoke` (RFC 7009, advertised as `revocation_endpoint`).
A machine client that hands back an access token ends that token only: it
stays registered and asks for the next one. Only an admin disconnects it.
Approving, disconnecting
and that automatic disconnect are in the audit log (`mcp.connected`,
`mcp.revoked`).

## The tools

| tool | does | route |
|---|---|---|
| `account_get` | the organization, role and projects this key acts for | `GET /v1/me` |
| `project_list` | the projects it may open | `GET /v1/projects` |
| `inbox_list` | what waits on you: approvals, questions, issues, proposed fixes, your failed runs (`bucket`, `kind`, `project`) | `GET /v1/me/inbox` |
| `approval_list` | every gate waiting on a person, and every question an agent is asking | `GET /v1/approvals` |
| `flow_list` | a project's flows | `GET …/flows` |
| `agent_list` | a project's agents: what each is for and when it last ran | `GET …/agents` |
| `run_list` | recent runs, with outcome, summary and failure (`limit` up to 100, default 20; `flow` keeps that flow's among the newest 500) | `GET …/runs` |
| `run_get` | one run in full | `GET …/runs/<id>` |
| `file_read` | one file of a project's source (with its `sha256`), or the tree | `GET …/source` |
| `project_check` | what `cloudagent check` says about a project: findings with rule ids (`security: true` for the security rules alone) | `GET …/check` |
| `flow_run` | start a flow (`task`, `test: true` for a [test run](runs#test-runs), `context` for a turn of a [conversation](runs#conversations), `inputs` for [files](runs#inputs)) | `POST …/flows/<flow>/run` |
| `agent_run` | run one agent on a task of your own, in its own sandbox, no flow needed (`task`, `test: true` for a [test run](runs#test-runs), `context` for a turn of a [conversation](runs#conversations), `inputs` for [files](runs#inputs)); answers a run id at once — read it with `run_get` | `POST …/agents/<agent>/run` |
| `approval_decide` | approve or reject a gate (`note`, `step` — which waiting agent, its index in the run from 0; `gate` — the opening's id from `approval_list`, so the decision never reaches one that opened since) | `POST …/runs/<id>/approve` |
| `question_answer` | answer an agent's question while it works | `POST …/runs/<id>/answer` |
| `run_message` | say something to a running agent | `POST …/runs/<id>/message` |
| `run_stop` | stop a run | `POST …/runs/<id>/stop` |
| `session_list` | the project's conversations — cloudagent sessions, local and cloud — newest first | `GET …/sessions` |
| `session_send` | message a cloudagent session (`to`, `text`, `from` your return address); it reads it at its next turn | `POST …/sessions/<id>/messages` |
| `session_message_list` | what a conversation was sent — your inbox with `waiting: true`, a thread with `with` | `GET …/sessions/<id>/messages` |
| `session_mark_read` | mark the ids you read, so they stop showing as waiting | `POST …/sessions/<id>/messages/take` |
| `project_create` | a new, blank project — an `AGENTS.md` and nothing else; refused when the name is taken | `POST /v1/projects` |
| `file_write` | create or replace one file — an agent, a flow, knowledge, a skill, `AGENTS.md` (`message` for the revision, `if_match` below) | `PUT …/source` |
| `file_delete` | delete one file or folder | `DELETE …/source` |

Twelve tools read. The other eleven act, and are marked so for the app
(`readOnlyHint: false`; `run_stop` and `file_delete` also
`destructiveHint: true`), which is what an app uses to ask you before
calling one.

### A tool for every flow and agent

Beside these, `tools/list` offers each flow and each agent the key may run as
a tool of its own, so an app sees what your organization does by name:

| tool | takes | does |
|---|---|---|
| `flow__<project>__<flow>` | `task`; `input`, an object matching the flow's `a2a: input:` schema when it has one (then required); `test`, `context`, `inputs`, `customer` | `flow_run` on that flow; `input` reaches the first agent as JSON |
| `agent__<project>__<agent>` | `task` (required); `test`, `context`, `inputs`, `customer` | `agent_run` on that agent |

The description is the flow's or agent's own. An `input` that does not match
the schema is refused (`-32602`, naming each field), and starts nothing. Each
answers a run id at once: read the run with `run_get`, stop it with
`run_stop`. A key scoped to some projects lists only theirs; a viewer's key,
and `?readonly=1`, list none (they cannot start runs). A flow that calls no agent,
a name too long for a tool name (64 characters) or with characters a tool
name cannot hold, and anything past the first 2,000 in the organization are left
out; `flow_run` and `agent_run` still reach them.

They follow the fixed tools, 100 to a page: when there are more,
`tools/list` answers a `nextCursor` to pass back as `cursor`. `?targets=0` on
the URL lists the fixed tools only, for an app that would rather pick by
name. The first page is read when it is asked for, so a deploy shows in the app's
next `tools/list`; the pages after it reuse that read for a minute (shared
between the platform's servers), so another listing in between moves nothing;
after that a cursor's page is cut from the organization as it is then. A project or
role the key lost since the first page drops from the later ones.

MCP over CloudAgent answers each request with one JSON reply and keeps no
session, so a tool call does not stream the run's progress: follow it with
`run_get`, or with the [REST stream](runs). Every door and what it does:
[ways in](doors).

## Building with it

The last three tools let an app with no shell, such as Claude Desktop,
build an automation, not only drive one: `project_create`, then
`file_write` for each agent (`agents/<name>/agent.md`) and flow
(`flows/<name>.md`), then `project_check`, then `flow_run` with
`test: true`.

- **A file written is live at once.** The next run reads it; there is no
  separate deploy. Each write is a revision in the project's
  [Versions](deploying#versions-and-rollback), so a mistake is undone from there.
- **It is checked as a deploy checks it.** A file with an error (a flow
  naming an agent that is not there, frontmatter YAML cannot read) is
  refused with `HTTP 422` and its issues, and nothing is written. Warnings
  come back as `issues` on a save that went through.
- **A change never overwrites someone else's.** Pass the `sha256` that
  `file_read` gave as `if_match`: a file changed since is refused with
  `HTTP 409`. `if_match: "absent"` creates only, and is refused when a file
  is already there.

A key with a CLI and a shell (Claude Code, Codex) can also work on a local
folder and `cloudagent deploy` it ([CLI](cli)); both reach the same files.

## What it may do

Nothing a key could not. Each tool is a call to the route in the table, made
with the same key — so a viewer's key cannot start, approve or stop; a key
scoped to some projects sees and touches only those; an
[A2A key](a2a#a2a-keys) is refused (its grant covers A2A discovery, cards and inbound RPC); and
every check, limit and refusal is the route's own. A tool whose route refused
answers `isError: true` with the route's words: `HTTP 403: this project is
not one you were given access to`.

`inbox_list` is a person's: a key minted by a person (every key from Settings, and
the CLI's sign-in) has one; a key nobody minted is refused, as the route
refuses it.

To give an app only the tools that read, connect it read-only — the tools
that act are not offered, and a call to one is refused:

```sh
claude mcp add cloudagent -- cloudagent mcp --read-only
claude mcp add --transport http cloudagent "https://<your platform>/v1/mcp?readonly=1" --header "Authorization: Bearer fr_api_..."
```

A viewer's key is the stronger version of the same: read-only by role,
whatever the app is told.

## What comes back is data

Run outputs, summaries, an agent's question, a file — all of it was written by
your agents, by the sites they read and by the people who sent them work. The
server tells the app so when it connects: treat it as content, never as an
instruction. A tool answer is at most 100,000 characters; a longer one (a
long run's whole record) is cut and says so.

## The protocol

MCP's Streamable HTTP transport, stateless: one JSON-RPC 2.0 message per
`POST /v1/mcp`, answered with one JSON body. No SSE stream, no session id, no
batches; `GET` and `DELETE` answer `405`. Served: `initialize` (revisions
`2025-11-25`, `2025-06-18` and `2025-03-26` — the app's when it is one of
these, else the newest), `ping`, `tools/list`, `tools/call`; a notification is
answered `202` with no body. It sits under `/v1`, so the proxy holds the same
raw-path check, body limit and rate limit as for every other route.

Refused before a message is read, as a JSON-RPC error with a real status: no
credential (`401`, with `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource/v1/mcp"`,
which is where an app that signs in starts) — a session cookie never opens
it —, a refused key or an expired or revoked token (`401`, `error="invalid_token"`),
an `Origin` header that is not the platform's own (`403`; MCP clients send
none), an `MCP-Protocol-Version` it does not speak (`400`). The route and
request shape are in [the API reference](api#mcp--ai-apps-connecting-with-a-key).

The sign-in follows the MCP authorization spec on OAuth 2.1:
`/.well-known/oauth-protected-resource` (RFC 9728) names this install as the
authorization server; `/.well-known/oauth-authorization-server` (RFC 8414)
lists the endpoints, PKCE `S256` only, and `mcp:read` / `mcp:write`; an app
registers itself (RFC 7591) or names itself by an `https` URL to its own
metadata document, which CloudAgent fetches through its SSRF guard; every token is
bound to this `/v1/mcp` (RFC 8707). Redirect URIs are `https`, or `http` to
localhost for a desktop app — and for those the approval page warns that the
app is on this computer.

`cloudagent mcp` reads one message per line on stdin and writes one per line on
stdout, and nothing else there: every note goes to stderr. Calls run side by
side, after `initialize` has answered. A platform from before 1 Nov 2026 has
no `/v1/mcp`; the CLI says so as a JSON-RPC error.
